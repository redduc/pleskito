#!/usr/bin/env python3
"""Collect bounded, read-only host metrics for the Pleskito administrator."""
import ipaddress
import json
import os
from pathlib import Path
import platform
import re
import shutil
import subprocess
import time

ROOT = Path('/var/lib/pleskito-monitor')
VOLUMES = Path('/srv/pleskito/volumes')


def command(*args, timeout=4):
    try:
        return subprocess.check_output(args, text=True, timeout=timeout).strip()
    except (OSError, subprocess.SubprocessError):
        return None


def read_json(file):
    try:
        return json.loads(file.read_text())
    except (OSError, ValueError):
        return {}


def save(file, value):
    temp = file.with_suffix('.tmp')
    temp.write_text(json.dumps(value, separators=(',', ':'), allow_nan=False))
    temp.chmod(0o644)
    temp.replace(file)


def jail(name):
    result = command('fail2ban-client', 'status', name)
    if not result:
        return None
    def count(field):
        match = re.search(field + r':\s*(\d+)', result)
        return int(match[1]) if match else None
    ips = []
    for value in result.partition('Banned IP list:')[2].split():
        try:
            ips.append(str(ipaddress.ip_address(value)))
        except ValueError:
            continue
    return dict(failed=count('Total failed'), total=count('Total banned'),
                banned=count('Currently banned'), ips=ips[:100])


def cpu_ticks():
    # Guest times are already included in user and nice.
    fields = list(map(int, Path('/proc/stat').read_text().splitlines()[0].split()[1:9]))
    return sum(fields), fields[3] + fields[4]


def network():
    # Avoid counting loopback and the same packet again on Docker bridges.
    rx = tx = 0
    try:
        for line in Path('/proc/net/dev').read_text().splitlines()[2:]:
            name, values = line.split(':', 1)
            if name.strip().startswith(('lo', 'docker', 'veth', 'br-', 'virbr')):
                continue
            fields = values.split()
            rx += int(fields[0])
            tx += int(fields[8])
        return rx, tx
    except (OSError, ValueError, IndexError):
        return None, None


def size(text):
    match = re.fullmatch(r'([0-9.]+)\s*([KMGT]?)i?B', text.strip())
    if match:
        return round(float(match[1]) * 1024 ** (' KMGT'.index(match[2]) if match[2] else 0))
    return None


def storage():
    data = dict(volumes={}, layers={}, databases={}, measured=int(time.time()))
    # Refresh expensive size queries less frequently than live counters.
    paths = [str(p) for p in VOLUMES.glob('*') if re.fullmatch('[0-9a-f-]{36}', p.name)
             and not p.is_symlink() and p.is_dir()]
    if paths:
        amounts = command('du', '-sx', '-B1', '--', *paths, timeout=10)
        for row in (amounts or '').splitlines():
            amount, path = row.split('\t', 1)
            data['volumes'][Path(path).name] = int(amount)
    sql = """SELECT datname, pg_database_size(datname) FROM pg_database
             WHERE datname='pleskito' OR datname ~ '^pl_[0-9a-f]{32}$'"""
    amounts = command('runuser', '-u', 'postgres', '--', 'psql', '-XAt', '-c', sql)
    for row in (amounts or '').splitlines():
        name, amount = row.split('|')
        data['databases'][name] = int(amount)
    ids = command('docker', 'ps', '-aq', '--filter', 'label=pleskito.role')
    if ids:
        sizes = command('docker', 'inspect', '--type=container', '--size', '--format',
                        '{{.Id}} {{.SizeRw}}', *ids.split(), timeout=10)
        for row in (sizes or '').splitlines():
            cid, amount = row.split()
            if amount.isdigit():
                data['layers'][cid[:12]] = int(amount)
    return data


def containers(layers):
    raw = command('docker', 'stats', '--no-stream', '--format', '{{json .}}', timeout=10)
    if raw is None:
        return None
    result = []
    for line in raw.splitlines():
        item = json.loads(line)
        name = item['Name']
        if name != 'pleskito-admin' and not name.startswith('pleskito-app-'):
            continue
        cpu = item['CPUPerc'].rstrip('%')
        result.append(dict(name=name.removeprefix('pleskito-app-'),
                           admin=name == 'pleskito-admin',
                           cpu=float(cpu) if re.fullmatch(r'\d+(\.\d+)?', cpu) else None,
                           ram=size(item['MemUsage'].split('/')[0]),
                           layer=layers.get(item['ID'][:12])))
    return result


def collect():
    file = ROOT / 'metrics.json'
    old = read_json(file)
    now = int(time.time())
    boot = Path('/proc/sys/kernel/random/boot_id').read_text().strip()
    if old.get('boot') != boot or now < old.get('time', 0):
        old = {}
    prev = old.get('ticks')
    if not prev:
        prev = cpu_ticks()
        time.sleep(.3)
    ticks = cpu_ticks()
    usage = 100 * (1 - (ticks[1] - prev[1]) / max(1, ticks[0] - prev[0]))
    cpu = round(max(0, min(100, usage)), 1)
    memory = {k: int(v.split()[0])*1024 for k, v in
              (line.split(':', 1) for line in Path('/proc/meminfo').read_text().splitlines())}
    total = memory['MemTotal']
    used = total - memory['MemAvailable']
    disk = shutil.disk_usage('/')
    net = network()
    elapsed = now - old.get('time', now)
    rates = [round(max(0, x-y)/elapsed) if 0 < elapsed < 120 and x is not None and y is not None else None
             for x, y in zip(net, old.get('net', net))]
    history = [h for h in old.get('history', []) if h[0] > now-3600][-119:]
    history.append([now, cpu, round(100*used/total, 1), *rates])
    sizes = old.get('storage', {})
    if now - sizes.get('measured', 0) >= 300:
        sizes = storage()
    save(file, dict(time=now, boot=boot, ticks=ticks, net=net, history=history,
                    host=platform.node(), kernel=platform.release(), cores=os.cpu_count(),
                    os=platform.freedesktop_os_release()['PRETTY_NAME'],
                    uptime=int(float(Path('/proc/uptime').read_text().split()[0])),
                    cpu=cpu, ram=used, total=total, disk=disk.used, capacity=disk.total,
                    free=disk.free, storage=sizes, containers=containers(sizes['layers']),
                    jails={key: jail(key) for key in ('sshd', 'pleskito')}))


if __name__ == '__main__':
    collect()

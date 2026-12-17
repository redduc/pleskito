"""Unit tests for host counters and the read-only snapshot."""
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase, main
from unittest.mock import patch
import monitor


class Metrics(TestCase):
    def test_sizes(self):
        self.assertEqual(monitor.size('1.5GiB'), 1610612736)
        self.assertEqual(monitor.size('240MiB'), 240 * 1024**2)
        self.assertIsNone(monitor.size('--'))

    def test_samples(self):
        def fixture(*args, **kwargs):
            if args[0] == 'fail2ban-client':
                return ('Total failed: 12\nCurrently banned: 2\nTotal banned: 7\n'
                        'Banned IP list: 192.0.2.1 2001:db8::1')
            if args[:2] == ('docker', 'stats'):
                return ('{"ID":"123","Name":"pleskito-app-demo","CPUPerc":"4.2%",'
                        '"MemUsage":"3MiB / 4GiB"}')
            if args[:2] == ('docker', 'ps'):
                return '123'
            if args[:2] == ('docker', 'inspect'):
                return '123 1000'
            if args[0] == 'runuser':
                return 'pleskito|5000'
            return None

        with TemporaryDirectory() as tmp, patch.object(monitor, 'ROOT', Path(tmp)), \
                patch.object(monitor, 'VOLUMES', Path(tmp)), patch.object(monitor, 'command', fixture):
            monitor.collect()
            monitor.collect()
            data = monitor.read_json(Path(tmp) / 'metrics.json')
            self.assertEqual(len(data['history']), 2)
            self.assertEqual(data['jails']['sshd']['ips'], ['192.0.2.1', '2001:db8::1'])
            self.assertEqual(data['containers'][0]['layer'], 1000)
            self.assertEqual(data['storage']['databases']['pleskito'], 5000)
            self.assertGreater(data['total'], 0)
            self.assertGreater(data['capacity'], 0)


if __name__ == '__main__':
    main()

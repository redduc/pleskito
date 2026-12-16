# ADR-007 · Persistente Daten

**Status** Vereinbartes Zielbild · 16. Dezember 2026

## Wie bleiben Daten beim Austausch eines Containers erhalten?

Pro Container ist höchstens ein Volume vorgesehen. Es ist optional und bleibt der Applikation zugeordnet, wenn Pleskito den Container ersetzt.

## Begründung

Ein einziger Mount-Pfad hält die Konfiguration einfach. Die Applikation kann ihre Daten innerhalb dieses Verzeichnisses in Unterordnern organisieren.

## Folgen für die Umsetzung

Der Benutzer gibt nur den Zielpfad im Container an. Pleskito erstellt das Host-Verzeichnis und bindet es als Docker Bind Mount ein.

| Applikation | Host-Verzeichnis | Ziel im Container |
|---|---|---|
| `wandalf` | `/srv/pleskito/volumes/wandalf/` | `/app/data` |

Beim Redeployment bindet Pleskito dasselbe Verzeichnis wieder ein. Auch beim Löschen des Containers bleiben die Daten standardmässig erhalten.

Die Daten von [PostgreSQL](ADR-008-server-postgresql.md) liegen ausserhalb der App-Volumes. Eine App kann daher auch ohne Volume eine Datenbank nutzen.

[Alle Architekturkarten](README.md)

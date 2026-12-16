# Pleskito

Pleskito ist der Arbeitsname einer selbst gehosteten Plattform für Docker-Anwendungen. Betreiber wählen ein fertiges Image und legen fest, ob die App intern bleibt oder unter einer eigenen Adresse erreichbar ist. Bei Bedarf erhält sie ein Volume und eine PostgreSQL-Datenbank.

**Projektstand** – Die Basisinstallation wurde auf Ubuntu geprüft. Die Verwaltung für einzelne Container ist implementiert und mit einer Docker-Simulation getestet. Der Live-Test der Containerfunktionen steht noch aus.

- [Interaktive Architekturübersicht](docs/architektur.html) – Die HTML-Datei herunterladen und lokal im Browser öffnen.
- [VM einrichten, App bereitstellen und prüfen](scripts/README.md)

## Umsetzung in Etappen

1. **Basisbetrieb auf einer VM.** Docker, Nginx, PostgreSQL und Certbot auf dem Linux-Host bereitstellen. PostgreSQL läuft als Systemdienst. Die Next.js-Verwaltungsapp lädt serverseitig ein fertiges Image aus einer öffentlichen Registry und startet den Container. Der erste Durchlauf ist abgeschlossen, wenn die intern erreichbare Oberfläche den gestarteten Container anzeigen kann. Vor der öffentlichen Freischaltung gilt [ADR-012 zur Authentisierung](docs/architektur/ADR-012-authentisierung.md).
2. **Konfiguration und Secrets.** Umgebungsvariablen, verschlüsselte Secrets und automatisch erzeugte Systemvariablen gemäss [ADR-010](docs/architektur/ADR-010-konfiguration-und-secrets.md) umsetzen.

## Aufbau

| Verzeichnis | Aufgabe |
|---|---|
| [admin](admin/) | Next.js-Verwaltungsapp mit Oberfläche und serverseitiger API |
| [scripts](scripts/) | Bash-Skripte für Einrichtung, Prüfung und Wartung |
| [infrastructure](infrastructure/) | Einrichtung und Betrieb des Linux-Hosts |
| [docs/architektur](docs/architektur/) | Architekturentscheide und offene Fragen |

## Leitidee

Eine Applikation behält ihre Konfiguration, auch wenn ihr Container ersetzt wird. [ADR-009](docs/architektur/ADR-009-applikationsmodell.md) beschreibt, welche Daten Pleskito dafür speichert.

[Alle Architekturkarten lesen](docs/architektur/README.md)

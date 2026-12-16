# Pleskito

Pleskito ist der Arbeitsname einer selbst gehosteten Plattform für Docker-Anwendungen. Betreiber wählen ein fertiges Image und legen fest, ob die App intern bleibt oder unter einer eigenen Adresse erreichbar ist. Bei Bedarf erhält sie ein Volume und eine PostgreSQL-Datenbank.

**Projektstand** – HTTP-Hosting wurde auf der VM getestet. Das Upgrade ergänzt die Anmeldung mit TOTP, PostgreSQL-Konfiguration, App-Datenbanken, Volumes, verschlüsselte Secrets sowie Updates mit Rollback. Die Live-Prüfung des Upgrades steht aus.

- [Interaktive Architekturübersicht](docs/architektur.html) – Die HTML-Datei herunterladen und lokal im Browser öffnen.
- [VM einrichten, App bereitstellen und prüfen](scripts/README.md)

## Einstieg

Die [Upgrade-Anleitung](scripts/README.md#upgrade-und-erste-anmeldung) beschreibt den gemeinsamen Aufruf für Installation und Prüfung. Die erste Einrichtung des Administratorkontos erfolgt über den SSH-Tunnel. Die öffentliche Anmeldung unter der Basisdomain setzt HTTPS und das eingerichtete Konto voraus.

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

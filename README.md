# Pleskito

Pleskito ist der Arbeitsname einer selbst gehosteten Plattform für Docker-Anwendungen. Betreiber wählen ein fertiges Image und legen fest, ob die App intern bleibt oder unter einer eigenen Adresse erreichbar ist. Bei Bedarf erhält sie ein Volume und eine PostgreSQL-Datenbank.

**Projektstand** – Architektur und Projektstruktur. Es gibt noch keine ausführbare Installation.

## Umsetzung in Etappen

1. **Basisbetrieb auf einer VM.** Docker, Nginx, PostgreSQL und Certbot auf dem Linux-Host bereitstellen. PostgreSQL läuft als Systemdienst. Die Verwaltungsoberfläche nutzt den Core, um ein fertiges Image aus einer öffentlichen Registry zu laden und den Container zu starten. Der erste Durchlauf ist abgeschlossen, wenn die Oberfläche erreichbar ist und den gestarteten Container anzeigen kann.
2. **Konfiguration und Secrets.** Umgebungsvariablen, verschlüsselte Secrets und automatisch erzeugte Systemvariablen gemäss [ADR-010](docs/architektur/ADR-010-konfiguration-und-secrets.md) umsetzen.

## Aufbau

| Verzeichnis | Aufgabe |
|---|---|
| [admin](admin/) | Verwaltungsoberfläche mit Next.js |
| [core](core/) | Fastify-API und Steuerung der Applikationen |
| [infrastructure](infrastructure/) | Einrichtung und Betrieb des Linux-Hosts |
| [docs/architektur](docs/architektur/) | Architekturentscheide und offene Fragen |

## Leitidee

Eine Applikation behält ihre Konfiguration, auch wenn ihr Container ersetzt wird. [ADR-009](docs/architektur/ADR-009-applikationsmodell.md) beschreibt, welche Daten Pleskito dafür speichert.

[Alle Architekturkarten lesen](docs/architektur/README.md)

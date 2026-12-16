# Pleskito

Pleskito ist der Arbeitsname einer selbst gehosteten Plattform für Docker-Anwendungen. Betreiber wählen ein fertiges Image und legen fest, ob die App intern bleibt oder unter einer eigenen Adresse erreichbar ist. Bei Bedarf erhält sie ein Volume und eine PostgreSQL-Datenbank.

**Projektstand** – Architektur und Projektstruktur. Es gibt noch keine ausführbare Installation.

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

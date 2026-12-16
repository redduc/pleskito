# ADR-004 · Wildcard-DNS und Nginx für Webanfragen

**Status** Vereinbartes Zielbild · 16. Dezember 2026

## Wie erreicht eine Anfrage den richtigen Container?

Der Betreiber richtet beim DNS-Anbieter einen Wildcard-Eintrag für die Basisdomain ein. Pleskito konfiguriert Nginx als Reverse Proxy und ordnet jeden freigegebenen Hostnamen dem passenden Container und internen Port zu.

## Begründung

Ein DNS-Eintrag genügt für die üblichen App-Subdomains. Mehrere Container können intern denselben Port verwenden.

## Folgen für die Umsetzung

Für die Basisdomain `pleskito.clip.ch` zeigt der A-Eintrag `*.pleskito.clip.ch` auf die öffentliche IPv4-Adresse des Servers.

| Hostname | Internes Ziel im Beispiel |
|---|---|
| `app1.pleskito.clip.ch` | `app1:3000` |
| `app2.pleskito.clip.ch` | `app2:3000` |

Die Zielnamen setzen ein für Nginx erreichbares Docker-Netzwerk mit Namensauflösung voraus. Unbekannte Hostnamen sollen keine Anwendung ausliefern. Für die Basisdomain selbst braucht es bei Bedarf einen separaten DNS-Eintrag.

[Alle Architekturkarten](README.md)

# ADR-010 · Konfiguration und Secrets

**Status** Vereinbartes Zielbild · Umsetzung in Etappe 2

## Entscheid

Umgebungsvariablen und Secrets gehören zu einer Applikation. Änderungen werden beim nächsten Redeployment wirksam.

| Typ | Verwaltung | Beispiel |
|---|---|---|
| Umgebungsvariable | Lesbar und editierbar | `NODE_ENV=production` |
| Secret | Verschlüsselt gespeichert und in der Oberfläche maskiert | `API_KEY` |
| Systemvariable | Von Pleskito erzeugt und als reservierter Schlüssel geführt | `DATABASE_URL` |

## Speicherung

Die Next.js-App speichert serverseitig die Konfiguration in der PostgreSQL-Verwaltungsdatenbank. Den Schlüssel zur Verschlüsselung der Secrets hält der Host ausserhalb der Datenbank. Generierte Werte mit Zugangsdaten werden wie Secrets behandelt.

## Umfang

Für die erste Umsetzung dieser Karte sind Variablen und Secrets pro App vorgesehen. Eine gemeinsame Verwaltung über mehrere Apps kann später ergänzt werden.

[Alle Architekturkarten](README.md)

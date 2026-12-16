# ADR-009 · Applikationsmodell und Persistenz

**Status** Vereinbartes Zielbild · 16. Dezember 2026

## Was bleibt bei einem Redeployment erhalten?

Die Applikation ist das zentrale Verwaltungsobjekt. Sie hat eine stabile ID und bleibt bestehen, wenn Docker ihren Container ersetzt. Die Next.js-App speichert serverseitig die gewünschte Konfiguration in einer eigenen PostgreSQL-Datenbank namens `pleskito` auf dem [Host](ADR-008-server-postgresql.md).

| Ressource | Zuordnung zur Applikation |
|---|---|
| Deployment | Image-Referenz, optionaler Registry-Zugang und interner Port bei Bedarf |
| Netzwerk | Intern oder öffentlich, Standardadresse und optionale eigene Domains |
| Daten | Höchstens ein Volume mit Mount-Pfad |
| PostgreSQL | Optional eine eigene Datenbank mit eigenem Benutzer |
| Konfiguration | Umgebungsvariablen und Verweise auf Secrets |

## Begründung

Docker liefert den aktuellen Laufzeitstatus. Die gespeicherte Konfiguration bleibt auch dann verfügbar, wenn der Container fehlt. Die Verwaltungsdatenbank ist von den Datenbanken der gehosteten Apps getrennt.

## Beispiel

Beim Wechsel von `app1:1.0` auf `app1:1.1` erhält der neue Container die bisherigen Zuordnungen. Die Container-ID kann sich ändern. Domain, Volume und Datenbank bleiben der gleichen App zugeordnet.

## Grenzen

Ein erneutes Deployment setzt voraus, dass Image und Zugangsdaten verfügbar sind. Die Verwaltungsdatenbank enthält weder die Dateien des Volumes noch die Inhalte der App-Datenbank. Diese Daten brauchen eigene Sicherungen.

[Alle Architekturkarten](README.md)

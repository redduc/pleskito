# Pleskito – Architekturkarten

**Stand 16. Dezember 2026**

Die Karten beschreiben das vereinbarte Zielbild.

## Entscheide

- [ADR-001 · Docker-Container als Grundlage](ADR-001-container-hosting.md)
- [ADR-002 · Fertige Images aus Registries beziehen](ADR-002-image-bezug.md)
- [ADR-003 · Basisdomain frei konfigurieren](ADR-003-basisdomain.md)
- [ADR-004 · Wildcard-DNS und Nginx für Webanfragen](ADR-004-dns-routing.md)
- [ADR-005 · Öffentliche und interne Dienste unterscheiden](ADR-005-erreichbarkeit.md)
- [ADR-006 · HTTPS-Zertifikate automatisch verwalten](ADR-006-https.md)
- [ADR-007 · Persistente Daten](ADR-007-persistente-daten.md)
- [ADR-008 · Serveraufbau und PostgreSQL](ADR-008-server-postgresql.md)
- [ADR-009 · Applikationsmodell und Persistenz](ADR-009-applikationsmodell.md)
- [ADR-010 · Konfiguration und Secrets](ADR-010-konfiguration-und-secrets.md)
- [ADR-011 · Eine Next.js-Verwaltungsapp](ADR-011-nextjs-verwaltungsapp.md)

## Vorschläge

- [ADR-012 · Authentisierung der Verwaltung](ADR-012-authentisierung.md)

## Offene Entscheide

- **Serververwaltung** – Bleibt es bei einem Server oder verwaltet eine zentrale Oberfläche mehrere unabhängige Hosts?
- **Updates** – Wer löst ein neues Deployment aus? Ein Webhook aus der CI-Pipeline ist eine Option.
- **Domains und Zertifikate** – Welchen DNS-Anbieter binden wir an und wie prüfen wir die Kontrolle über eigene Domains vor der Freischaltung?
- **Zugriff** – Wann brauchen wir neben dem ersten Administratorkonto weitere Konten und Rollen?
- **Betrieb** – Wie erkennen wir fehlgeschlagene Deployments und kehren zur letzten funktionierenden Version zurück?
- **Datensicherung** – Wie sichern und restaurieren wir App-Konfiguration, Volume und Datenbank?
- **Ressourcen** – Welche CPU-, RAM- und Speicherlimits können pro App gesetzt werden?
- **Installation und Wartung** – Wie wird Pleskito installiert und aktualisiert?

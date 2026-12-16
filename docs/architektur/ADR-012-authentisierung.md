# ADR-012 · Authentisierung der Verwaltung

**Status** Vereinbartes Zielbild · 16. Dezember 2026

## Anmeldung

Für die erste Version ist ein lokal eingerichtetes Administratorkonto vorgesehen. Pleskito speichert in PostgreSQL einen mit Argon2id und individuellem Salt erzeugten Passwort-Hash.

Als zweiter Faktor ist TOTP mit einer Authenticator-App vorgesehen. Pleskito stellt die Sitzung erst aus, sobald beide Faktoren geprüft sind. Beim Einrichten erhält der Administrator einmalig verwendbare Wiederherstellungscodes. Der TOTP-Schlüssel wird verschlüsselt abgelegt und die Wiederherstellungscodes werden gehasht gespeichert.

## Zugriff auf die Verwaltung

Next.js prüft die Sitzung serverseitig für die Verwaltungsseiten und für jeden geschützten API-Aufruf. Fehlversuche beim Passwort und beim zweiten Faktor werden begrenzt. Die öffentliche Verwaltungsoberfläche setzt HTTPS und eine vollständig eingerichtete Anmeldung voraus.

## Zeitpunkt

Der erste VM-Test für Image-Pull und Containerstart kann mit intern erreichbarer Verwaltung erfolgen. Die Authentisierung wird vor der öffentlichen Freischaltung umgesetzt. Die Verwaltung von App-Secrets ist separat in [ADR-010](ADR-010-konfiguration-und-secrets.md) beschrieben.

## Quellen

- [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
- [OWASP Multifactor Authentication Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html)

[Alle Architekturkarten](README.md)

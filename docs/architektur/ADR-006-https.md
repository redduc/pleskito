# ADR-006 · HTTPS-Zertifikate automatisch verwalten

**Status** Vereinbartes Zielbild · 16. Dezember 2026

## Wie erhalten öffentliche Adressen gültige Zertifikate?

Pleskito soll die Ausstellung und Erneuerung der Zertifikate über Let’s Encrypt automatisieren. Nginx übernimmt HTTPS. Für die Standardadressen ist ein Wildcard-Zertifikat mit DNS-01-Validierung vorgesehen.

## Begründung

Damit kann eine neue Webanwendung unter der Basisdomain sofort ein bereits gültiges Zertifikat verwenden.

## Folgen für die Umsetzung

Das Zertifikat für `*.pleskito.clip.ch` deckt `app1.pleskito.clip.ch` und `admin.pleskito.clip.ch` ab. Für `pleskito.clip.ch`, tiefere Namen wie `api.app1.pleskito.clip.ch` und eigene Domains wie `example.com` braucht es zusätzliche Zertifikatseinträge oder separate Zertifikate.

Für die automatische DNS-01-Validierung muss ein Dienst die erforderlichen TXT-Einträge setzen und entfernen können. Die konkrete DNS-Anbindung ist offen.

[Alle Architekturkarten](README.md)

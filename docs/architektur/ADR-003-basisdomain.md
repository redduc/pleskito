# ADR-003 · Basisdomain frei konfigurieren

**Status** Vereinbartes Zielbild · 16. Dezember 2026

## Wie erhält eine Webanwendung ihre Standardadresse?

Der Betreiber legt eine Basisdomain für die Installation fest. Sie kann selbst eine Subdomain sein. Für öffentlich erreichbare Webanwendungen schlägt Pleskito aus dem Containernamen eine editierbare Subdomain vor.

## Begründung

Damit bleibt die Installation unabhängig vom Produktnamen und von einer bestimmten Domain.

## Folgen für die Umsetzung

| Einstellung | Beispiel |
|---|---|
| Basisdomain | `pleskito.clip.ch` |
| Verwaltung | `admin.pleskito.clip.ch` |
| Containername | `app1` |
| Vorschlag | `app1.pleskito.clip.ch` |
| Manuell angepasst | `shop.pleskito.clip.ch` |

Jeder Hostname darf nur einem Ziel zugeordnet sein. Die Adresse der Verwaltung bleibt reserviert. Die Beispiele setzen keine Registrierung der genannten Domains voraus.

[Alle Architekturkarten](README.md)

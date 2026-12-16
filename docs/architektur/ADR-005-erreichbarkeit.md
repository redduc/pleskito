# ADR-005 · Öffentliche und interne Dienste unterscheiden

**Status** Vereinbartes Zielbild · 16. Dezember 2026

## Welche Container brauchen eine öffentliche Adresse?

Pro Container lässt sich festlegen, ob er über Nginx öffentlich erreichbar ist oder nur intern genutzt wird. Eine öffentliche Webanwendung kann zusätzlich zur Standardadresse mehrere eigene Domains erhalten.

## Begründung

Webanwendungen brauchen häufig eine eigene Kundenadresse. Interne Dienste sollen nur für die vorgesehenen Anwendungen erreichbar sein.

## Folgen für die Umsetzung

| Container | Erreichbarkeit |
|---|---|
| `app1` | `app1.pleskito.clip.ch` und `example.com` |
| `api` | Intern im Docker-Netzwerk über `api:8080` |

Für jede eigene Domain richtet der Domaininhaber einen passenden DNS-Eintrag ein. Interne Dienste erhalten weder eine öffentliche Route noch eine öffentliche Portfreigabe. Der Wildcard-Eintrag kann auch für einen internen Namen auf die Server-IP zeigen. Erst die Netzwerkkonfiguration bestimmt den Zugriff.

[Alle Architekturkarten](README.md)

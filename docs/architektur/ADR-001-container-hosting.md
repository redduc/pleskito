# ADR-001 · Docker-Container als Grundlage

**Status** Vereinbartes Zielbild · 16. Dezember 2026

## Welche Anwendungen soll Pleskito hosten?

Pleskito ist der Arbeitsname einer selbst gehosteten Verwaltung für Docker-Container. Der Betreiber stellt einen eigenen oder gemieteten Linux-Server bereit. Pleskito verwaltet darauf Webanwendungen, APIs und interne Dienste.

## Begründung

Ein gemeinsames Betriebsmodell hält die Oberfläche einfach. Die Programmiersprache und das Framework einer Anwendung spielen für die Verwaltung keine Rolle.

## Folgen für die Umsetzung

Die Plattform verwaltet Container unabhängig von der eingesetzten Software. Eine Webanwendung und ein interner Dienst können beispielsweise als zwei separate Container laufen. PostgreSQL läuft als fest installierter Dienst auf dem Host. Siehe [ADR-008](ADR-008-server-postgresql.md).

[Alle Architekturkarten](README.md)

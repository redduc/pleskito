# ADR-011 · Eine Next.js-Verwaltungsapp

**Status** Vereinbartes Zielbild

## Entscheid

Pleskito besteht aus einer Next.js-App im Verzeichnis `admin/`. Die App enthält die Oberfläche und die Verwaltungs-API. Route Handler in der Node.js-Laufzeit rufen serverseitige Module für Docker und PostgreSQL auf.

## Begründung

Ein gemeinsames Deployment vereinfacht den Betrieb auf einer VM. Oberfläche, API und Verwaltungslogik bleiben im Code getrennt und können gemeinsam ausgeliefert werden.

## Erste Etappe

Die App lädt ein öffentliches Image, startet daraus einen Container und zeigt seinen Status an. Nginx, Certbot, Docker und PostgreSQL übernehmen weiterhin ihre Aufgaben auf der VM.

[Alle Architekturkarten](README.md)

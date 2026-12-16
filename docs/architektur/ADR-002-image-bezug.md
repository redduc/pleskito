# ADR-002 · Fertige Images aus Registries beziehen

**Status** Vereinbartes Zielbild · 16. Dezember 2026

## Wo entsteht das Image einer Anwendung?

Pleskito bezieht fertige Images aus einer Container Registry. Bei eigenen Anwendungen übernimmt eine externe CI-Pipeline den Build und veröffentlicht das Image. Pleskito lädt das Image und erstellt daraus einen Container.

## Begründung

So braucht der Hosting-Server weder den Quellcode noch die Build-Werkzeuge der einzelnen Projekte.

## Folgen für die Umsetzung

Im Formular steht eine Image-Referenz wie `nginx:alpine` oder `ghcr.io/redduc/wandalf:1.0`. Ohne Registry-Host verwendet Docker standardmässig Docker Hub. Eine URL zur Webseite des Images ist hier ungeeignet.

Für private Images hinterlegt der Betreiber die Zugangsdaten zentral unter **Registries**. Beim Deployment wählt er den passenden Eintrag aus. GitHub Actions und GHCR sind mögliche Anbieter.

[Alle Architekturkarten](README.md)

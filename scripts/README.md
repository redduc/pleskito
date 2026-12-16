# Pleskito auf einer Test-VM

Die Skripte laufen vom Mac im Repo-Stamm aus. Vorgesehen ist eine frische Ubuntu-Server-VM (24.04 LTS) mit systemd, Internetzugang, SSH-Schlüssel und einem Benutzer mit passwortlosem sudo. Ein Alias aus der SSH-Konfiguration funktioniert ebenfalls. Die VM braucht Platz und Arbeitsspeicher für den Next.js-Build.

```bash
VM=ubuntu@deine-vm
./scripts/setup-vm.sh "$VM"
./scripts/deploy-pleskito.sh "$VM"
./scripts/verify-vm.sh "$VM"
ssh -N -L 8080:127.0.0.1:8080 "$VM"
```

Den Tunnel geöffnet lassen und [Pleskito öffnen](http://127.0.0.1:8080). Mit Ctrl+C schliesst du den Tunnel.

Mit einer eigenen Schlüsseldatei gibst du `-i` vor dem Ziel an. Der Schlüssel bleibt auf dem Mac.

```bash
VM=ubuntu@deine-vm
KEY=~/.ssh/pleskito.pem
./scripts/setup-vm.sh -i "$KEY" "$VM"
./scripts/deploy-pleskito.sh -i "$KEY" "$VM"
./scripts/verify-vm.sh -i "$KEY" "$VM"
ssh -i "$KEY" -N -L 8080:127.0.0.1:8080 "$VM"
```

## Was passiert auf der VM?

- Setup installiert Docker mit Buildx, Nginx, PostgreSQL, Certbot und curl. Es legt die Verwaltungsdatenbank `pleskito` an und verwaltet `/etc/nginx/conf.d/pleskito.conf`. Nginx nimmt die Verwaltung lokal auf Port 8080 entgegen. Die Ubuntu-Standardseite kann separat auf Port 80 erreichbar sein.
- Deployment überträgt die Build-Dateien aus `admin/` per SSH, baut das Image auf der VM und startet `pleskito-admin` auf dem lokalen Port 3000. Beim Aktualisieren gibt es eine kurze Unterbrechung. Bei fehlgeschlagener Startprüfung versucht das Skript, den vorherigen Container wieder zu starten.
- Die Prüfung kontrolliert die Dienste, die Datenbank und beide HTTP-Endpunkte. Bei einem Fehler liefert sie Exitcode 1. Alle drei Skripte können erneut ausgeführt werden.

Certbot ist für die spätere HTTPS-Einrichtung vorbereitet. Für die öffentliche Freigabe sind eine Domain, Zertifikate und die [Anmeldung](../docs/architektur/ADR-012-authentisierung.md) vorgesehen. Die Verwaltung liest den Zustand direkt aus Docker. PostgreSQL wird dafür noch nicht verwendet.

## Container auf der Test-VM

Bei einer älteren Installation ohne Buildx zuerst setup-vm.sh erneut ausführen. Das Skript überschreibt die verwaltete pleskito.conf. Für spätere App-Updates reichen Deployment und Prüfung. Das Deployment bindet den Docker-Socket in den Verwaltungscontainer ein und legt ein separates Docker-Netz für die Verwaltung an. Der Node-Prozess erhält die Gruppe des Sockets. Der Zugriff auf Docker entspricht weitreichenden Root-Rechten auf der VM. Die Verwaltung hat noch keine Anmeldung. Nur über den SSH-Tunnel nutzen, niemals öffentlich weiterleiten. Ausschliesslich vertrauenswürdige Images auf dieser Test-VM starten.

1. Im Formular die Vorgaben nginx-test, nginx:alpine und TCP-Port 80 übernehmen. «Erstellen & starten» lädt das Image und startet die App. Auch öffentliche Images von ghcr.io sind möglich. Ohne Tag wird latest verwendet.
2. Die Liste zeigt nur Container mit dem Präfix pleskito-app- und dem Label pleskito.role=app. Den angezeigten Port auf der VM mit curl testen, beispielsweise `curl http://127.0.0.1:32768/`. Den tatsächlichen Port aus der Übersicht einsetzen. Er kann sich bei einem Neustart ändern.
3. Über «Logs» die letzten 200 Zeilen prüfen, stoppen, erneut starten und aktualisieren. Zum Löschen zuerst stoppen. Beim Löschen gehen Daten in der beschreibbaren Container-Schicht verloren. Volumes und Images werden nicht gelöscht.

Für grosse Images kann das Zeitlimit von Nginx ablaufen. Vor einem erneuten Versuch aktualisieren. Der Pull kann im Hintergrund weiterlaufen.

Für den lokalen API-Test im Verzeichnis admin nach npm ci und npm run build den Befehl `node --test tests/containers.mjs` ausführen. Er startet Next.js mit einer simulierten Docker-API.

## HTTP-Routing für Webanwendungen

Für diese Version einmal das Setup wiederholen, anschliessend deployen und prüfen. Setup ersetzt die von Pleskito verwaltete Nginx-Datei. Die Basisdomain steht in `scripts/domain.bash`. Der DNS-Eintrag `*.pleskito.clip.ch` muss auf die VM zeigen und TCP-Port 80 erreichbar sein. Der Eintrag für die Basisdomain allein reicht nicht.

- «Intern» ist voreingestellt. Bestehende Container bleiben intern. Die Auswahl gilt beim Erstellen.
- Für den ersten Test `web-test` mit `nginx:alpine`, Port 80 und «Öffentlich · HTTP» starten. Unter `http://web-test.pleskito.clip.ch/` sollte die Nginx-Startseite erscheinen. Nur für Tests ohne vertrauliche Daten verwenden. HTTPS folgt separat.
- Nach dem Stoppen muss dieselbe Adresse HTTP 404 liefern. Nach dem Start soll die Seite wieder erscheinen. Nach dem Löschen bleibt keine Route zurück. Die Verwaltung bleibt hinter dem SSH-Tunnel.

Nginx fragt vor jeder Weiterleitung über einen internen Subrequest die Next.js-Route /api/routing ab. Nur für genau einen laufenden, verwalteten Container mit passendem Host-Label liefert sie den aktuellen TCP-Port auf 127.0.0.1. Die Basisdomain und admin sind reserviert. Es gibt keine Konfigurationsdateien pro App. Ein Portwechsel erfordert keinen Reload. Dafür sind öffentliche Apps während eines Ausfalls der Verwaltung oder der Docker-API nicht erreichbar. Der Check HTTP-Routing prüft die reservierte Adresse direkt auf der VM, unabhängig vom externen DNS.

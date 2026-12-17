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

## Upgrade und erste Anmeldung

Nach einem Pull reicht im Repo-Stamm ein Aufruf. Einen alten SSH-Tunnel auf Port 8080 vorher beenden.

```bash
./scripts/upgrade.sh -i ~/.ssh/pleskito.pem ubuntu@deine-vm
```

Das Skript führt Setup, Deployment, lokale Prüfung und bei eingerichtetem Zertifikat eine externe TLS-Prüfung aus. Es hält anschliessend den lokalen Tunnel offen. Es ändert die Nginx-Datei von Pleskito und ergänzt die PostgreSQL-Zugriffsregeln. Vor dem ersten Upgrade eine VM-Sicherung erstellen, falls bereits wichtige Daten gespeichert sind.

1. [Einrichtung öffnen](http://127.0.0.1:8080). Den angezeigten Schlüssel in einer Authenticator-App als zeitbasierten Code eintragen. Passwort mit mindestens 14 Zeichen und den aktuellen Code eingeben.
2. Die acht Wiederherstellungscodes getrennt vom Passwort sichern. Jeder ersetzt genau einmal den zweiten Faktor. Ein bereits verwendeter TOTP-Code ist gesperrt.
3. Mit eingerichtetem TLS-Zertifikat ist die Verwaltung nun unter der HTTPS-Basisdomain erreichbar. Vor der Einrichtung antwortet sie dort mit 404. Ohne Zertifikat bleibt der SSH-Tunnel erforderlich. Die Sitzung gilt acht Stunden. Nach sechs fehlgeschlagenen Versuchen pro Adresse gilt eine Sperre bis zum Ende des zehnminütigen Fensters.

Das Upgrade prüft die Datenbankverbindung und Docker, die Ablehnung nicht angemeldeter API-Aufrufe, den PostgreSQL-Zugriff über die Docker-Bridge und die TLS-Weiterleitung. Ein erfolgreicher Test ersetzt keine vollständige Prüfung mit der eigenen Anwendung.

## Daten, Updates und Wiederherstellung

Die erste angemeldete Abfrage übernimmt vorhandene, von Pleskito erstellte Container mit Image, Sichtbarkeit und Port. Dafür müssen keine Container neu gestartet werden. Die Verwaltung speichert die Konfiguration in PostgreSQL. Fehlt später ein Container, kann er aus der gespeicherten Konfiguration neu bereitgestellt werden.

Unter «Bearbeiten & Update» das gewünschte Image eintragen oder denselben Tag erneut laden. Variablen und Secrets sind zeilenweise als NAME=WERT zu erfassen. Ein leeres Secret-Feld behält die gespeicherten Werte, NAME= entfernt den betreffenden Schlüssel. Die Oberfläche zeigt bestehende Secret-Namen an. Werte und Datenbankkennwörter werden in der Verwaltungsdatenbank mit AES-256-GCM verschlüsselt. Im laufenden Container sind sie als Umgebungsvariablen zugänglich. Nur vertrauenswürdige Images verwenden.

- Ein optionaler Bind Mount verbindet `/srv/pleskito/volumes/<App-ID>` mit dem gewählten Zielpfad. Bei nicht privilegierten Images die Schreibrechte für die Container-UID prüfen.
- PostgreSQL pro App erzeugt eine eigene Rolle, eine eigene Datenbank und die reservierte Variable DATABASE_URL. Ein systemd-Socket lauscht nur an docker0 auf 15432 und leitet an die lokale PostgreSQL-Instanz weiter. Die Anwendung benötigt die Standard-Bridge und die Host-Gateway-Funktion von Docker. Die Verwaltungsapp verwendet den PostgreSQL-Unix-Socket. Die Verwaltungsrolle besitzt CREATEDB und CREATEROLE.
- Beim Bereitstellen wird die alte Version erst nach dem Image-Download gestoppt. Die neue Version muss ihren Docker-Healthcheck innerhalb von 30 Sekunden bestehen. Ohne Healthcheck prüft Pleskito lediglich drei Sekunden lang den Prozesszustand. Bei einem Startfehler versucht es, den vorherigen Container wiederherzustellen. Die Umschaltung verursacht eine kurze Unterbrechung.
- Rollback wechselt auf den letzten zurückbehaltenen Container und seine Konfiguration. Volume und Datenbank bleiben unverändert. Migrationen müssen zur vorherigen Version kompatibel sein. Bei einem Abbruch der VM während des Wechsels kann eine manuelle Prüfung der Container nötig sein.
- Archivieren entfernt die Container einer gestoppten App. Konfiguration, Name, Datenbank und Volume bleiben erhalten. Für eine Archivwiederherstellung gibt es noch keine Oberfläche.

Für eine vollständige Sicherung werden die Verwaltungsdatenbank, die App-Datenbanken und Rollen, die Volume-Verzeichnisse und die Dateien in `/etc/pleskito` benötigt. Den Host-Schlüssel getrennt und geschützt sichern. Ohne ihn sind Secrets und TOTP-Schlüssel nicht wiederherstellbar. Automatische Backups sind noch nicht enthalten.

## Integrationstest

Mit Node 24.10 oder neuer aus der 24er-Reihe, PostgreSQL 16 (initdb und pg_ctl im PATH), OpenSSL und einem normalen Benutzer im Repo-Stamm ausführen. Port 57329 muss frei sein.

```bash
(cd admin && npm ci && npm run build)
./scripts/test-admin.sh
```

Der Test startet eine separate temporäre PostgreSQL-Instanz und Next.js mit einer simulierten Docker-API. Die Datenbank wird nach dem Test entfernt.

## Was passiert auf der VM?

- Setup installiert Docker mit Buildx, Nginx, PostgreSQL, Certbot und curl. Es legt die Verwaltungsdatenbank `pleskito` an und verwaltet `/etc/nginx/conf.d/pleskito.conf`. Nginx nimmt die Verwaltung lokal auf Port 8080 entgegen. Die Ubuntu-Standardseite kann separat auf Port 80 erreichbar sein.
- Deployment überträgt die Build-Dateien aus `admin/` per SSH, baut das Image auf der VM und startet `pleskito-admin` auf dem lokalen Port 3000. Beim Aktualisieren gibt es eine kurze Unterbrechung. Bei fehlgeschlagener Startprüfung versucht das Skript, den vorherigen Container wieder zu starten.
- Die Prüfung kontrolliert die Dienste, die Datenbank und beide HTTP-Endpunkte. Bei einem Fehler liefert sie Exitcode 1. Alle drei Skripte können erneut ausgeführt werden.


## Container auf der Test-VM

Bei einer älteren Installation ohne Buildx zuerst setup-vm.sh erneut ausführen. Das Skript überschreibt die verwaltete pleskito.conf. Für spätere App-Updates reichen Deployment und Prüfung. Das Deployment bindet den Docker-Socket in den Verwaltungscontainer ein und legt ein separates Docker-Netz für die Verwaltung an. Der Node-Prozess erhält die Gruppe des Sockets. Der Zugriff auf Docker entspricht weitreichenden Root-Rechten auf der VM. Ausschliesslich vertrauenswürdige Images auf dieser Test-VM starten.

1. Im Formular die Vorgaben nginx-test, nginx:alpine und TCP-Port 80 übernehmen. «Erstellen & starten» lädt das Image und startet die App. Auch öffentliche Images von ghcr.io sind möglich. Ohne Tag wird latest verwendet.
2. Die Liste zeigt nur Container mit dem Präfix pleskito-app- und dem Label pleskito.role=app. Den angezeigten Port auf der VM mit curl testen, beispielsweise `curl http://127.0.0.1:32768/`. Den tatsächlichen Port aus der Übersicht einsetzen. Er kann sich bei einem Neustart ändern.
3. Über «Logs» die letzten 200 Zeilen prüfen, stoppen, erneut starten und aktualisieren. Zum Archivieren zuerst stoppen. Beim Löschen gehen Daten in der beschreibbaren Container-Schicht verloren. Volumes und Images werden nicht gelöscht.

Für grosse Images kann das Zeitlimit von Nginx ablaufen. Vor einem erneuten Versuch aktualisieren. Der Pull kann im Hintergrund weiterlaufen.


## HTTP- und HTTPS-Routing für Webanwendungen

Für diese Version einmal das Setup wiederholen, anschliessend deployen und prüfen. Setup ersetzt die von Pleskito verwaltete Nginx-Datei. Die Basisdomain steht in `scripts/domain.bash`. Der DNS-Eintrag `*.pleskito.clip.ch` muss auf die VM zeigen und TCP-Port 80 erreichbar sein. Der Eintrag für die Basisdomain allein reicht nicht.

- «Intern» ist voreingestellt. Bestehende Container bleiben intern. Die Auswahl gilt beim Erstellen.
- Für den ersten Test `web-test` mit `nginx:alpine`, Port 80 und «Öffentlich» starten. Unter `http://web-test.pleskito.clip.ch/` sollte die Nginx-Startseite erscheinen. Ohne Zertifikat nur für Tests ohne vertrauliche Daten verwenden.
- Nach dem Stoppen muss dieselbe Adresse HTTP 404 liefern. Nach dem Start soll die Seite wieder erscheinen. Nach dem Löschen bleibt keine Route zurück. Die Verwaltung ist zusätzlich über den SSH-Tunnel erreichbar.

Nginx fragt vor jeder Weiterleitung über einen internen Subrequest die Next.js-Route /api/routing ab. Nur für genau einen laufenden, verwalteten Container mit passendem Host-Label liefert sie den aktuellen TCP-Port auf 127.0.0.1. Die Basisdomain und admin sind reserviert. Es gibt keine Konfigurationsdateien pro App. Ein Portwechsel erfordert keinen Reload. Dafür sind öffentliche Apps während eines Ausfalls der Verwaltung oder der Docker-API nicht erreichbar. Der Routing-Test prüft die reservierte Adresse direkt auf der VM, unabhängig vom externen DNS.

## Wildcard-Zertifikat einrichten und erneuern

Das Setup erkennt `fullchain.pem` und `privkey.pem` unter `/etc/letsencrypt/live/<Basisdomain>/`. Beide Namen, die Basisdomain und der Wildcard-Name, müssen im Zertifikat enthalten sein. TCP-Port 443 in der Firewall für öffentliche Apps freigeben. Der SSH-Tunnel zur Verwaltung bleibt verfügbar. Der private Schlüssel bleibt auf der VM.

Bei einer neuen VM ohne Zertifikat bleibt HTTP aktiv. Bei fehlenden Dateien einer bestehenden HTTPS-Installation, abgelaufenem Zertifikat oder fehlendem Domainnamen bricht das Setup ab. Bei gültiger Konfiguration leitet Nginx die App-Subdomains per HTTP 308 auf HTTPS um.

Für die manuelle DNS-Prüfung auf der VM diesen Befehl bei der Ausstellung und vor Ablauf erneut ausführen. Bei einer anderen Basisdomain beide Namen anpassen.

```bash
sudo certbot certonly --manual --preferred-challenges dns \
  -d 'pleskito.clip.ch' -d '*.pleskito.clip.ch'
```

Die angeforderten TXT-Werte unter `_acme-challenge.pleskito.clip.ch` bis zum Abschluss der Prüfung parallel stehen lassen. Anschliessend auf dem Mac `setup-vm.sh` erneut ausführen, damit Nginx das Zertifikat neu lädt und das Ablaufdatum aktualisiert. Mit `verify-vm.sh` die Weiterleitung und die TLS-Verbindung lokal auf der VM prüfen. Die externe Erreichbarkeit separat im Browser testen.

Das Dashboard meldet beim Laden und Aktualisieren ab 30 Tagen Restlaufzeit eine Warnung. Der Certbot-Timer allein erneuert manuell validierte Zertifikate ohne Hook nicht.

## Dashboard, Monitoring und Fail2ban

Auf einer bestehenden Installation einmal das vollständige Upgrade ausführen. Das Administratorkonto und die TOTP-Konfiguration bleiben erhalten. Für dieses Upgrade eine bestehende SSH-Sitzung offen lassen, bis ein zweiter SSH-Login und die HTTPS-Anmeldung funktionieren. Port 8080 für den Tunnel des Upgrade-Skripts freihalten.

Die Navigation führt zu Übersicht, Applikationen, Datenbanken, Speicher, Server, Sicherheit und Einstellungen. «Neue App» öffnet das Erstellformular. Die Ansicht «Server» zeigt CPU, RAM und Netzwerk für die letzten 15 oder 60 Minuten. Beim ersten Start baut sich der Verlauf mit den Messungen auf. Unter «Einstellungen» lässt sich die Aktualisierung im Browser ändern.

Der systemd-Timer pleskito-monitor.timer startet alle 30 Sekunden das Python-Skript auf der VM. Es sammelt Messwerte des Hosts und der laufenden Pleskito-Container. PostgreSQL-Grössen, Volumes und die beschreibbare Docker-Schicht werden alle fünf Minuten neu erfasst. Die Schreibschicht enthält weder die gemeinsam genutzten Image-Schichten noch die separat gezählten Volumes. RAM pro Container stammt aus docker stats. 100 % CPU beim Container entsprechen einem logischen Kern, beim Host der gesamten CPU-Kapazität.

Die Verwaltung liest die Datei /var/lib/pleskito-monitor/metrics.json über einen schreibgeschützten Mount. Der Zugriff über /api/metrics setzt eine gültige Sitzung voraus. Der Verlauf bleibt auf eine Stunde begrenzt. Nach einem Neustart beginnt er neu. Fehlende Messungen erscheinen als Strich, veraltete Daten erhalten eine Warnung.

### Schutz bei Fehlanmeldungen

| Fail2ban-Regel | Quelle | Schwelle in 10 Minuten | Sperre |
|---|---|---|---|
| sshd | Systemjournal des SSH-Dienstes | 5 Treffer | 15 Minuten auf dem SSH-Port |
| pleskito | Öffentliche POST-Anfragen auf /api/auth mit 401 oder 429 | 7 Treffer | 10 Minuten auf TCP 443 |

Bei einer HTTPS-Sperre sind für dieselbe Quell-IP auch die gehosteten HTTPS-Anwendungen betroffen. Bei einem gemeinsamen Internetzugang kann das mehrere Personen betreffen. Der SSH-Tunnel bleibt von der HTTPS-Regel ausgenommen. Das anwendungsinterne Limit gilt weiterhin. Das Setup geht von einem direkt erreichbaren Nginx aus. Vor einem vorgeschalteten Proxy muss die Ermittlung der Client-IP angepasst werden.

Das separate Protokoll /var/log/nginx/pleskito-auth.log enthält Zeitpunkt, Quell-IP, Ereignis und Statuscode. Das Dashboard zeigt Zähler seit dem Start der jeweiligen Regel und höchstens 100 gesperrte IPs je Dienst.

Prüfung auf der VM und gezielte Freigabe einer irrtümlichen Sperre mit der tatsächlichen Adresse anstelle der Beispiel-IP:

```bash
sudo fail2ban-client status sshd
sudo fail2ban-client status pleskito
sudo fail2ban-client set pleskito unbanip 192.0.2.10
sudo journalctl -u pleskito-monitor.service -n 30 --no-pager
```

Die Auswertung der Messdaten lässt sich im Repo mit `python3 scripts/test-monitor.py` testen. Der Test arbeitet in einem temporären Verzeichnis und simuliert externe Dienste.

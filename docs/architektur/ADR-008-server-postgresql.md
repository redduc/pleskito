# ADR-008 · Serveraufbau und PostgreSQL

**Status** Vereinbartes Zielbild · 16. Dezember 2026

## Was läuft auf dem Server?

| Komponente | Aufgabe |
|---|---|
| Nginx | Nimmt HTTPS-Anfragen entgegen und leitet sie an Pleskito oder die jeweilige Webanwendung weiter. |
| Pleskito | Verwaltet über die Oberfläche und die serverseitige API der Next.js-App die Container und deren Datenbankzugänge. |
| Docker | Führt die Anwendungscontainer aus. |
| PostgreSQL | Läuft fest installiert als Systemdienst auf dem Linux-Host, ausserhalb von Docker. |

## Begründung

Die Anwendungen nutzen bei Bedarf den zentralen PostgreSQL-Dienst. Beim Austausch eines Containers bleiben Datenbank und Benutzer erhalten. PostgreSQL benötigt kein [App-Volume](ADR-007-persistente-daten.md).

## Datenbankzugang für eine Anwendung

1. Der Administrator öffnet in der Containerverwaltung den Bereich **Datenbank**.
2. Er aktiviert die Datenbankoption. Pleskito erstellt für diese App eine eigene PostgreSQL-Datenbank und einen eigenen Benutzer. Dessen Rechte sind auf die benötigten Zugriffe in dieser Datenbank beschränkt.
3. Pleskito hinterlegt die Verbindung bei der App und stellt ihr Host, Port, Datenbankname, Benutzer und Passwort bereit.

Als mögliche Umsetzung erhält die App eine Verbindungszeichenfolge über `DATABASE_URL`. Der Hostname muss aus dem Container zum PostgreSQL-Dienst auf dem Server führen. Im üblichen Docker-Bridge-Netz bezeichnet `localhost` den Container selbst.

## Betriebsgrenzen

Die Datenbankverbindung läuft intern und benötigt keine öffentliche Domain oder Nginx-Route. PostgreSQL-Zugangsdaten der Administration verbleiben bei Pleskito. Die App erhält nur ihren eigenen Zugang. Datenbanksicherungen sind unabhängig von Volume-Sicherungen zu planen.

[Alle Architekturkarten](README.md)

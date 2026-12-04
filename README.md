# Mein Dienstplan

Persönlicher Dienstplan für Pflegekräfte, die in wechselnden Einrichtungen arbeiten.
Läuft komplett im Browser – ohne Server, ohne Installation.

## Starten

- **Download-Version:** `dist/Dienstplan.html` – die ganze App in einer Datei. Herunterladen und im Browser öffnen,
  funktioniert ohne Internet. Neu bauen mit `./build.sh`.
- **Entwicklung:** `index.html` im Browser öffnen (lädt `style.css` und `app.js`).

## Als App aufs Handy installieren (PWA)

Die App ist eine installierbare Web-App (Manifest `manifest.webmanifest`, Service Worker `sw.js`, Icons in `icons/`).
Dazu muss der Ordner über **HTTPS** erreichbar sein (z. B. GitHub Pages, Netlify, Cloudflare Pages). Dann:

- **Android (Chrome):** Seite öffnen → Menü ⋮ → „App installieren“ bzw. „Zum Startbildschirm hinzufügen“.
- **iPhone (Safari):** Seite öffnen → Teilen-Symbol → „Zum Home-Bildschirm“.

Danach startet die App mit eigenem Symbol im Vollbild und funktioniert offline.
Nach Änderungen an der App `VERSION` in `sw.js` **und** die `?v=`-Nummer bei `style.css`/`app.js` in `index.html` erhöhen, damit installierte Apps das Update laden.

## So funktioniert's

- **Links** stehen deine Einrichtungen (scrollbar), jeweils mit Stunden und Anzahl der Dienste im Monat –
  sortiert nach Anzahl der Dienste (meiste oben), bei Gleichstand alphabetisch.
  Darunter die **Gesamtstunden** über alle Einrichtungen.
- **Rechts** ist ein normaler Monatskalender (Mo–So). Wischen oder Pfeile wechseln den Monat.
- **Tag antippen** → Einrichtung wählen → Dienst wählen → *Eintragen*.
  Fehlt die Einrichtung oder der Dienst, direkt im Fenster mit „+ Neue Einrichtung“ / „+ Neuer Dienst“ anlegen
  (Bezeichnung, Kürzel, Zeiten, Pause, Farbe, Schriftfarbe). Optional den **Wohnbereich** angeben (z. B. „A“ oder „2“) –
  er erscheint als kleines Kästchen im Kalender. Vorhandene Einträge eines Tages lassen sich dort ändern oder löschen.
- **Einrichtung links antippen** → ihre Dienste im Kalender leuchten auf, alle anderen verblassen.
  Nochmal antippen oder „Alle anzeigen“ hebt die Auswahl auf.
- Unter **Dienste** und **Einrichtungen** kannst du alles verwalten (bearbeiten, sortieren, löschen,
  einem Dienst mehrere Einrichtungen zuordnen).

## Weitere Funktionen

- Nachtdienste über Mitternacht werden korrekt berechnet
- Krank zählt immer 6 Stunden, Urlaub 6 Stunden nur an Werktagen (Mo–Fr ohne Feiertage), Frei 0 Stunden
  (pro Dienst einstellbar: „Stunden ohne Uhrzeit“ und „nur an Werktagen“)
- Feiertage je Bundesland (Einstellungen) werden im Kalender angezeigt
- Rote Markierung am Tag, wenn mehrere Dienste eingetragen sind
- Drucken (Querformat), CSV-Export als Dienstliste (Datum, Einrichtung, Dienst, Zeiten, Stunden)
- **Mehrere Tage auf einmal** eintragen (z. B. Urlaub als Zeitraum, Wochenenden/Feiertage auslassen)
- **Teilen:** Monat als Bild oder Liste (WhatsApp) oder als Kalenderdatei (.ics) für Google-/Samsung-Kalender mit Erinnerung
- **Stundenkonto:** Sollstunden pro Monat, Differenz und laufendes Plus/Minus (Einstellungen)
- **Jahresübersicht:** Stunden pro Monat, pro Einrichtung, Urlaubs- und Krankheitstage
- **Adresse pro Einrichtung** mit Route-Link zu Google Maps
- Monat wechseln per Wischen, heutiger Tag hervorgehoben
- Hell/Dunkel/Automatisch einstellbar
- JSON-Backup und -Import, Teilen des Backups, Erinnerung nach 14 Tagen ohne Backup

## Daten

Alle Daten liegen im `localStorage` dieses Browsers. Für ein Backup oder den Umzug auf ein anderes Gerät: Tab **Daten**.

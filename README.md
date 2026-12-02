# Dienstplan

Eine schlanke Dienstplan-App, die komplett im Browser läuft – ohne Server, ohne Installation.

## Starten

`index.html` im Browser öffnen. Fertig.

## Funktionen

- **Monatsplan**: Mitarbeiter × Tage, Wochenenden und heutiger Tag markiert
- **Schichten eintragen**: Schicht oben auswählen, dann in Zellen klicken (oder mit gedrückter Maus über mehrere Tage ziehen)
- **Stundenkonto**: Ist-Stunden vs. Soll-Stunden pro Monat (Soll = Wochenstunden ÷ 5 × Werktage)
- **Besetzung pro Tag**: wie viele Personen in welcher Schicht eingeteilt sind
- **Mitarbeiter** anlegen, umbenennen, sortieren, löschen
- **Schichten** frei definieren (Name, Kürzel, Zeiten, Pause, Farbe) – Nachtschichten über Mitternacht werden korrekt berechnet
- **Export**: Drucken (Querformat), CSV für Excel, JSON-Backup und -Import

## Daten

Alle Daten liegen im `localStorage` des Browsers. Sie sind also nur auf diesem Gerät und in diesem Browser sichtbar. Für ein Backup oder den Umzug auf ein anderes Gerät: Tab **Daten** → Backup herunterladen / einspielen.

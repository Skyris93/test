# Mein Dienstplan

Persönlicher Dienstplan für Pflegekräfte, die in wechselnden Einrichtungen arbeiten.
Läuft komplett im Browser – ohne Server, ohne Installation.

## Starten

`index.html` im Browser öffnen.

## So funktioniert's

1. **Einrichtungen** anlegen (Name, optional Station/Adresse, Farbe).
2. **Dienste** anlegen: Bezeichnung, Kürzel, Beginn, Ende, Pause, Farbe und die Einrichtungen, in denen es diesen Dienst gibt.
   Dienste ohne Einrichtung (z. B. Frei, Urlaub, Krank) landen in der Zeile „Sonstiges“.
3. Im **Plan** eine Einrichtung wählen (oben oder per Klick auf den Zeilennamen):
   die Zeile wird hervorgehoben und nur die Dienste dieser Einrichtung leuchten auf.
   Dienst wählen und auf die Tage klicken (oder mit gedrückter Maus ziehen).

## Weitere Funktionen

- Stunden und Anzahl Dienste pro Einrichtung und gesamt im Monat
- Nachtdienste über Mitternacht werden korrekt berechnet
- Warnung im Tageskopf, wenn an einem Tag mehrere Dienste eingetragen sind
- Drucken (Querformat), CSV-Export als chronologische Liste (Datum, Einrichtung, Dienst, Zeiten, Stunden)
- JSON-Backup und -Import

## Daten

Alle Daten liegen im `localStorage` dieses Browsers. Für ein Backup oder den Umzug auf ein anderes Gerät: Tab **Daten**.

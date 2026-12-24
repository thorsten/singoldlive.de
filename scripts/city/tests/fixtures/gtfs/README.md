# Selbst gebautes GTFS (Beispiel)

Kleiner, von Hand geschriebener Fahrplan im Aufbau des AVV-Feeds (`data/raw/avv/GTFS_AVV.zip`), **kein Auszug** aus
echten Daten. Haltestellennummern, Namen und Abkürzungen folgen dem echten Feed, Lage und Fahrten sind erfunden.

- `de:09772:7203` Krankenhaus (zwei Steige), `de:09772:7200` Bahnhof, `de:09772:7299` Teststraße (nur Ausstieg)
- Linie 704: drei Fahrten zum Bahnhof (werktags), eine nach Gessertshausen (nur Samstag)
- Linie 702: nur an Schultagen (`+ss`), Herbstferien 3. bis 7. November 2025 per `calendar_dates.txt` ausgenommen
- Linie 799: hält an der Teststraße nur zum Aussteigen (`pickup_type` 1), zählt dort also nicht
- Gültigkeit: 15. September bis 13. Dezember 2025, dazu ein zusätzlicher Tag am 14. Dezember 2025

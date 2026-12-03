# Pune Metro Geospatial Data Sources & Assumptions

- **Retrieval Date:** `2026-12-03`
- **Coordinate System:** WGS84 (`EPSG:4326`)
- **GeoJSON Ordering:** `[longitude, latitude]` for `LineString` and `Polygon` geometries.

## Sources

1. Official Pune Metro station lists & route alignments: `https://www.punemetrorail.org/`
2. Wikipedia Pune Metro Purple Line & Aqua Line station articles (Vanaz, Ramwadi, Chhatrapati Sambhaji Udyan, Mangalwar Peth, Pune Railway Station, District Court, Swargate).
3. Public OpenStreetMap-derived transit locators (`mapcarta.com`, `bharatmetrolocator.com`, `wikimedia.org`).

## Precision & Assumptions

- **Station Coordinates:** Recorded to 4–5 decimal places (~1.1 m to ~11 m precision).
- **Station Geofence Radius:** Default `250 m` (`275 m` at `District Court` interchange) to cover station entry gates, ticketing concourses, and platforms while avoiding false rejections from urban GPS multipath drift.
- **Corridor Buffer:** `300 m` buffer along station-to-station `LineString` corridors to accommodate elevated track curves and slight road-alignment offsets between consecutive station nodes.
- **Field Tuning:** Update station radii or add detailed GeoJSON `Polygon` boundaries directly in `pune-metro.geodata.json` without changing verification business logic.

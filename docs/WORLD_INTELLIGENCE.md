# World intelligence — integration candidate

Open **World intelligence** in the existing browser viewer sidebar. The Rust bridge, Python world server, terrain protocol and game mod remain unchanged. Load a layer explicitly, inspect records, or import an authorized GeoJSON FeatureCollection. Points and line/polygon outlines share the existing minimap; nearby points also appear as approximate elevated markers in the 3D viewer, not physical models or terrain-corrected positions. World clocks use browser IANA time-zone data.

- All 118 requested websites are catalogued (17 initial and 101 supplied). These are reference links, not licensed API connections or embedded clones.
- Native adapter candidates: USGS recent earthquakes, NASA EONET open event points, Radio Browser station directory (HTTPS audio), Open-Meteo weather/time zone and CAMS/Open-Meteo air quality at map centre. Live connectivity, streaming and rendering have not been qualified.
- Authorized GeoJSON can represent aviation, maritime, railway, infrastructure, space, history and other domains. Supports points, multipoints, lines, multilines and polygon outlines, not live tracking, raster imagery, filled polygons or orbital propagation.
- Commercial feeds are not scraped or represented as connected. Provider contracts, authentication, schema-specific adapters, automatic refresh, time-series playback, raster/WMTS, 3D globe overlays and native in-game integration remain outstanding.

Sources: https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php ; https://eonet.gsfc.nasa.gov/docs/v3 ; https://docs.radio-browser.info/ ; https://open-meteo.com/en/docs ; https://open-meteo.com/en/docs/air-quality-api . Verify provider terms before distribution; Open-Meteo free endpoint is non-commercial; attribute Open-Meteo and CAMS. Radio click-count integration remains outstanding.

External requests are opt-in, may fail because of CORS or network changes, and are limited to 15 seconds and 5 MiB. The map centre is shared only on weather/air queries. Local imports stay local, maximum 3,000 features, 40,000 coordinates and 10 layers. Links and streams require HTTPS. No fake data or automatic refresh. Source text is rendered without HTML injection. Do not redistribute sensitive locations.

Tests: `node --test native/viewer/tests/intelligence.test.mjs` from the repository root. Fixture tests do not prove provider connectivity. Browser smoke tests, game runtime, licensing and CI are still release gates.

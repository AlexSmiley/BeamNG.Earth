# World intelligence — integration candidate

Open **World intelligence** in the existing browser viewer sidebar. The Rust bridge, Python world server, terrain protocol and game mod remain unchanged. Load a layer explicitly, inspect records, or import an authorized GeoJSON FeatureCollection. Points and line/polygon outlines share the existing minimap; nearby points also appear as approximate elevated markers in the 3D viewer, not physical models or terrain-corrected positions. World clocks use browser IANA time-zone data.

- All 118 requested websites are catalogued (17 initial and 101 supplied). These are reference links, not licensed API connections or embedded clones.
- Native adapter candidates: USGS recent earthquakes, NASA EONET open event points, Radio Browser station directory (HTTPS audio), Open-Meteo weather/time zone and CAMS/Open-Meteo air quality at map centre. Live connectivity, streaming and rendering have not been qualified.
- Authorized GeoJSON can represent aviation, maritime, railway, infrastructure, space, history and other domains. Supports points, multipoints, lines, multilines and polygon outlines, not live tracking, raster imagery, filled polygons or orbital propagation.
- Commercial feeds are not scraped or represented as connected. Provider contracts, authentication, schema-specific adapters, automatic refresh, time-series playback, raster/WMTS, 3D globe overlays and native in-game integration remain outstanding.

Sources: https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php ; https://eonet.gsfc.nasa.gov/docs/v3 ; https://docs.radio-browser.info/ ; https://open-meteo.com/en/docs ; https://open-meteo.com/en/docs/air-quality-api . Verify provider terms before distribution; Open-Meteo free endpoint is non-commercial; attribute Open-Meteo and CAMS. Radio click-count integration remains outstanding.

External requests are opt-in, may fail because of CORS or network changes, and JSON requests are limited to 15 seconds and 5 MiB. Weather, air, aircraft and wind queries may share the map centre; GIBS shares requested tile coordinates. Local imports stay local, maximum 3,000 features, 40,000 coordinates and 10 layers. Links and streams require HTTPS. No fake data; see the later milestone for opt-in refresh. Source text is rendered without HTML injection. Do not redistribute sensitive locations.

Tests: `node --test native/viewer/tests/intelligence.test.mjs` from the repository root. Fixture tests do not prove provider connectivity. Browser smoke tests, game runtime, licensing and CI are still release gates.

## WI-03–WI-09 — transport, weather and orbital candidate

- WI-03: regional anonymous OpenSky state vectors (10×16 degree window, clipped at antimeridian/poles). Source timestamps, aircraft identity, heading and geometric altitude; no interpolation or coverage guarantee. 60-second per-page request cooldown; OAuth and fleet-scale coverage not included. Check OpenSky terms before operational use.
- WI-04: authorized local AIS snapshot schema: `{"vessels":[{"mmsi":"123456789","name":"Example","lat":41,"lon":21,"course":90,"speedKnots":12,"timestamp":1760000000}]}`. Unix timestamps seconds. No AIS provider connection or invented ships.
- WI-05: decoded GTFS-Realtime JSON FeedMessage import (vehicle.position latitude/longitude, bearing, speed, optional timestamp, trip ID/route ID). Not raw protobuf or automatic train tracking. Rail infrastructure and routes can be imported as existing GeoJSON; no global rail dataset bundled.
- WI-06: existing IANA clock and weather-based local time zone. Legal time-zone polygons remain outstanding.
- WI-07: nine regional Open-Meteo model wind samples, arrows point downwind (not a continuous animated wind field); 600-second cooldown. Existing weather adapter remains available.
- WI-08: NASA GIBS Terra/MODIS daily true-color imagery, user-selected date, opacity 0.8, zoom 0–9, bounded tile cache. Requests only after opt-in; map tile coordinates are shared with GIBS. Missing tiles are not treated as observations. Not continuous live imagery or a game-world texture replacement.
- WI-09: ISS calculated position plus ten-point future ground track via Where the ISS at?; altitude in metres for nearby 3D markers, no local SGP4 engine or all-satellite catalog yet.

External requests return timestamped snapshots; opt-in refresh is available for aircraft, ISS and wind, paused for hidden layers/tabs, with one background request at a time and provider-specific cooldowns. Commercial credential handling, direct AIS feeds, GTFS protobuf, historical playback, global 3D orbital visualization and game integration remain acceptance gaps. Snapshot import is local and bounded by existing file limits. No claim of verified data-provider connectivity or gameplay performance.

Documentation: https://openskynetwork.github.io/opensky-api/rest.html ; https://gtfs.org/documentation/realtime/reference/ ; https://docs.wheretheiss.at/w/developer ; https://nasa-gibs.github.io/gibs-api-docs/access-basics/ ; https://open-meteo.com/en/docs .

Nine additional fixture tests extend the existing Node quality gate. Runtime execution and browser smoke tests require CI or a local checkout.

Refresh remains off by default and is not persisted across page reloads. Provider quotas, CORS and licensing may still restrict usage; disabling refresh or removing a layer discards a pending background response. Failures leave the previous snapshot with its original timestamp.

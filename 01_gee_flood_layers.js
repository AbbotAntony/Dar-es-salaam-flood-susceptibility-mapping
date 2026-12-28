// Dar es Salaam 2026 flood susceptibility: Earth Engine layers.
// Paste into code.earthengine.google.com, upload your ward shapefile as an asset,
// set WARDS below, Run, then start the exports in the Tasks tab.
// Same data, dates and thresholds as the analysis. There the layers were
// pulled in tiles and masked with a simplified outline, so re-exports can
// differ slightly along the region edge.

var WARDS = ee.FeatureCollection('users/YOUR_NAME/TANZANIA_2022PHC_WARDS');   // <-- edit
var dar   = WARDS.filter(ee.Filter.stringContains('reg_name', 'Dar es')).geometry();
var rg    = dar.bounds();
var land  = ee.Image('JRC/GSW1_4/GlobalSurfaceWater').select('occurrence').unmask(0).lt(25);

// ---------- 1. Flood water seen by satellite ----------
// Sentinel-1: December 2026 passes against the July-October 2026 median of the same orbit.
// Flooded = VV < -13 dB, VV drop >= 3 dB and VH drop >= 2 dB.
var s1 = ee.ImageCollection('COPERNICUS/S1_GRD_FLOAT').filterBounds(rg).select(['VV', 'VH']);
function db30(img) {
  return img.setDefaultProjection('EPSG:32737', null, 10)
    .reduceResolution({reducer: ee.Reducer.mean(), maxPixels: 64})
    .reproject('EPSG:32737', null, 30).log10().multiply(10);
}
function radarFlood(day, orbit) {
  var c = s1.filter(ee.Filter.eq('relativeOrbitNumber_start', orbit));
  var event = db30(c.filterDate(day, ee.Date(day).advance(1, 'day')).mosaic());
  var base  = db30(c.filterDate('2026-07-01', '2026-10-31').median());
  var d = event.subtract(base);
  return event.select('VV').lt(-13).and(d.select('VV').lte(-3)).and(d.select('VH').lte(-2))
    .and(land).unmask(0).rename('flood');
}
var radarDates = radarFlood('2026-12-15', 6)
  .add(radarFlood('2026-12-22', 108))
  .add(radarFlood('2026-12-24', 57)).rename('radar_dates');   // 2 or more = used

// Sentinel-2: water index (B3, B11) on 20 and 25 December against July-September.
// Flooded = index >= 0, rise >= 0.2, and dry-season index < -0.05.
var cs = ee.ImageCollection('GOOGLE/CLOUD_SCORE_PLUS/V1/S2_HARMONIZED');
var s2 = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED').filterBounds(rg).linkCollection(cs, ['cs_cdf']);
function clear(t) { return function (i) { return i.updateMask(i.select('cs_cdf').gt(t)); }; }
function wi(i) { return i.normalizedDifference(['B3', 'B11']); }
var dry = wi(s2.filterDate('2026-07-01', '2026-10-01')
  .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 40)).map(clear(0.6)).median());
function opticalFlood(day) {
  var e = wi(s2.filterDate(day, ee.Date(day).advance(1, 'day')).map(clear(0.6)).mosaic());
  return e.gte(0).and(e.subtract(dry).gte(0.2)).and(dry.lt(-0.05)).and(land).unmask(0);
}
var opticalDec = opticalFlood('2026-12-20').or(opticalFlood('2026-12-25')).rename('optical_dec');

// Sentinel-2: temporary water on any clear date in the 2026 rains.
var rains = ee.Filter.or(ee.Filter.date('2026-03-13', '2026-05-16'), ee.Filter.date('2026-12-13', '2026-12-29'));
var dryLong = s2.filterDate('2026-06-01', '2026-10-31').map(clear(0.6)).median();
var opticalYear = s2.filter(rains).map(clear(0.65)).map(function (i) {
  return wi(i).gt(0.1).and(i.normalizedDifference(['B3', 'B8']).gt(0))
    .and(wi(dryLong).lt(-0.1)).toByte();
}).sum().gte(1).and(land).unmask(0).rename('optical_2026');

// ---------- 2. Predictors ----------
var fab = ee.ImageCollection('projects/sat-io/open-datasets/FABDEM').filterBounds(rg.buffer(10000));
var dem = fab.mosaic().setDefaultProjection(fab.first().projection()).resample('bilinear').rename('altitude');

// Curve number: 2026 land cover (Dynamic World) x hydrologic soil group from topsoil clay (iSDAsoil).
var names = ['water', 'trees', 'grass', 'flooded_vegetation', 'crops', 'shrub_and_scrub', 'built', 'bare'];
var dw = ee.ImageCollection('GOOGLE/DYNAMICWORLD/V1').filterBounds(rg).select(names);
function top(a, b) { return dw.filterDate(a, b).mean().toArray().arrayArgmax().arrayGet([0]); }
var lc = top('2026-01-01', '2026-12-13').unmask(top('2025-07-01', '2026-01-01'));
var clay = ee.Image('ISDASOIL/Africa/v1/clay_content').select('mean_0_20').unmask(20);
var hsg = ee.Image(1).where(clay.gte(10), 2).where(clay.gte(20), 3).where(clay.gte(40), 4);
var table = [[98, 98, 98, 98], [36, 60, 73, 79], [49, 69, 79, 84], [85, 85, 85, 85],
             [67, 78, 85, 89], [35, 56, 70, 77], [77, 85, 90, 92], [77, 86, 91, 94]];
var cn = ee.Image(0);
table.forEach(function (row, i) {
  row.forEach(function (v, j) { cn = cn.where(lc.eq(i).and(hsg.eq(j + 1)), v); });
});

// Rainfall climate from CHIRPS v3, 1999-2025.
var ch = ee.ImageCollection('UCSB-CHC/CHIRPS/V3/DAILY_SAT').select(0);
var rainMax = ee.ImageCollection(ee.List.sequence(1999, 2025).map(function (y) {
  return ch.filter(ee.Filter.calendarRange(y, y, 'year')).max();
})).mean().setDefaultProjection(ch.first().projection()).resample('bilinear').rename('rain_max');
var rainFreq = ch.filterDate('1999-01-01', '2026-01-01').map(function (i) { return i.gte(50); })
  .sum().divide(27).setDefaultProjection(ch.first().projection()).resample('bilinear').rename('rain_freq');

var roads = ee.FeatureCollection('projects/sat-io/open-datasets/GRIP4/Africa').filterBounds(rg);
var roadCells = ee.Image(0).byte().paint(roads, 1).rename('roads');

// ---------- 3. Look and export ----------
Map.centerObject(dar, 11);
Map.addLayer(dem.clip(dar), {min: 0, max: 200}, 'Elevation (m)', false);
Map.addLayer(cn.clip(dar), {min: 50, max: 95}, 'Curve number', false);
Map.addLayer(radarDates.gte(2).selfMask().clip(dar), {palette: 'purple'}, 'Radar flood, 2+ dates');
Map.addLayer(opticalDec.or(opticalYear).selfMask().clip(dar), {palette: 'blue'}, 'Optical flood water');

function save(img, name) {
  Export.image.toDrive({image: img.toFloat(), description: name, region: rg.buffer(4000),
    scale: 30, crs: 'EPSG:32737', maxPixels: 1e9});
}
save(dem, 'dar_dem');
save(ee.Image.cat([cn.rename('curve_number'), rainMax, rainFreq, roadCells]), 'dar_predictors');
save(ee.Image.cat([radarDates, opticalDec, opticalYear]), 'dar_flood_2026');

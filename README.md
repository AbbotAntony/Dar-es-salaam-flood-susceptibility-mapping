# Flood susceptibility mapping of Dar es Salaam, Tanzania (2026)

**Random forest-based** flood susceptibility assessment of Dar es Salaam, using satellite-derived predictors at 30 m resolution.

The map shows where the land is most prone to flooding. Random forest is a **machine learning** method: here it learns from places that flooded in 2026, using eight predictors such as altitude, slope and height above the nearest channel. The final map is made in QGIS.

[![Flood susceptibility map of Dar es Salaam, 2026](figures/preview.jpg)](figures/Flood_susceptibility_map_DSM_2026.png)

*Click the map for the full-size A4 version.*

## Main results

- About 196 km², or 12% of the land, has high or very high flood susceptibility.
- The wards with the largest share at high or very high are Manzese (84%), Minazi Mirefu (83%) and Kijitonyama (81%).
- Somangila in Kigamboni has the most built-up land at high or very high, about 21 km².

All 102 wards are ranked in [`Ward_flood_susceptibility_DSM_2026.csv`](Ward_flood_susceptibility_DSM_2026.csv).

## Machine learning

The model is a random forest. It was trained on 1,056 cells of 30 m: half flooded, half not.

| Test | AUC (0.5 = guessing, 1 = perfect) |
|---|---|
| Random split | 0.82 |
| 5 km areas the model had not seen | **0.72** |

**0.72 is the realistic figure for a new area.** With their own area held out, 20 of the 22 places reported flooded still ranked in the upper half of built-up land. Luguruni and Salasala did not.

![Model checks: ROC curves, importance of each predictor, and rank of the reported places](figures/Model_checks_DSM_2026.png)

## Method

1. **Flooded places:** 22 places named in news reports of the December 2026 floods, plus temporary water seen by Sentinel-1 and Sentinel-2 during the 2026 rains.
2. **Eight predictors:** altitude, slope, aspect, curvature, wetness index, distance to river, height above the nearest channel, and curve number (how much rain runs off).
3. **Model:** a random forest, averaged over ten random draws of the training cells.
4. **Classes:** the score from 0 to 1 is cut into five equal steps.
5. **Map:** styled and laid out in QGIS.

The method is based on Omar Seleem's [random forest tutorial for Berlin](https://medium.com/hydroinformatics/towards-urban-flood-susceptibility-mapping-using-machine-and-deep-learning-models-3-random-9fe4e1279f3b).

## Files

| File | What it is |
|---|---|
| `Flood_map_DSM_2026.qgz` | QGIS project with the A4 layout. Keep it in the same folder as the data |
| `Flood_susceptibility_DSM_2026.tif` | Susceptibility score, 0 to 1 |
| `Flood_susceptibility_classes_DSM_2026.tif` | The five classes, 1 (very low) to 5 (very high) |
| `Ward_flood_susceptibility_DSM_2026.csv` | Results by ward |
| `Flood_inventory_DSM_2026.gpkg` | Reported places with their news sources, and the training cells |
| `Predictors_DSM_2026.tif` | The predictors at 30 m |
| `Map_layers_DSM_2026.gpkg` | Wards, districts and labels for the map |
| `01_gee_flood_layers.js` | Google Earth Engine: flood water and predictors |
| `02_random_forest_DSM_2026.py` | Trains and tests the model |
| `figures/` | The map and the model checks |

## Run it again

Run `pip install -r requirements.txt`, then `python 02_random_forest_DSM_2026.py`. It takes about a minute and prints the scores above. The new map can differ slightly from the published one with other package versions: in a rerun, scores differed by 0.1 at most.

## Limits

- This shows where flooding is more likely, not flood depth or timing. Use it to compare areas, not to judge a single plot.
- News locations are approximate, to about 150 m.
- Most satellite flood points are in rural Kigamboni, because satellites miss short floods between buildings.
- Storm drains are not included, because no public map of them was found.

## Data sources

- Elevation: FABDEM (University of Bristol and Fathom), CC BY-NC-SA 4.0
- Flood water: contains modified Copernicus Sentinel-1 and Sentinel-2 data (2026)
- Land cover: Dynamic World (Google and World Resources Institute), CC BY 4.0
- Soil clay: iSDAsoil, CC BY 4.0
- Permanent water: JRC Global Surface Water (European Commission, JRC and Google)
- Rainfall and roads, tested but not used in the final model: CHIRPS v3 and GRIP4
- Boundaries: National Bureau of Statistics, Tanzania, 2022 census
- Reported places: news outlets named in `Flood_inventory_DSM_2026.gpkg`

## Licence

- **Code:** MIT, see [`LICENSE`](LICENSE).
- **Map, figures and data:** [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/), because they are built from FABDEM. Credit Abbot Antony and the data sources above. Commercial use is not allowed.

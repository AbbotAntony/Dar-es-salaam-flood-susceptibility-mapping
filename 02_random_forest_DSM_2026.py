"""Flood susceptibility of Dar es Salaam 2026 with a random forest.

Trains the model on ten random draws of the training cells and tests it twice:
on a random split, and on whole 5 km blocks that the model has not seen.

Needs, in the same folder: Predictors_DSM_2026.tif and Flood_inventory_DSM_2026.gpkg
pip install numpy pandas geopandas rasterio scikit-learn matplotlib
"""
from pathlib import Path
import geopandas as gpd, numpy as np, pandas as pd, rasterio, matplotlib.pyplot as plt
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import cohen_kappa_score, roc_auc_score, roc_curve
from sklearn.model_selection import GroupKFold, train_test_split

HERE = Path(__file__).resolve().parent
PREDICTORS = ["altitude", "slope", "aspect", "curvature", "twi", "dist_river", "hand", "curve_number"]
# These were tested too. They mostly encode where news was reported from,
# so they are left out. Uncomment to compare:
# PREDICTORS += ["dist_road", "rain_max", "rain_freq"]

with rasterio.open(HERE / "Predictors_DSM_2026.tif") as src:
    layers = {name: src.read(i) for i, name in enumerate(src.descriptions, 1) if name in PREDICTORS}
    profile, nodata = src.profile, src.nodata
stack = np.dstack([layers[k] for k in PREDICTORS])
land = stack[..., 0] != nodata

points = gpd.read_file(HERE / "Flood_inventory_DSM_2026.gpkg", layer="training_points_10_draws")
col = ((points.easting - profile["transform"].c) // 30).astype(int)
row = ((profile["transform"].f - points.northing) // 30).astype(int)
X_all = pd.DataFrame(stack[row, col], columns=PREDICTORS)

scores, importance, total = [], [], np.zeros(land.sum())
for draw in sorted(points.draw.unique()):
    use = (points.draw == draw).values
    X, y = X_all[use].reset_index(drop=True), points.Label[use].reset_index(drop=True)
    blocks = points.block_5km[use].reset_index(drop=True)

    # 60 / 20 / 20 split
    X_rest, X_test, y_rest, y_test = train_test_split(X, y, test_size=0.2, random_state=42)
    X_train, X_val, y_train, y_val = train_test_split(X_rest, y_rest, test_size=0.25, random_state=42)
    rf = RandomForestClassifier(random_state=42, n_jobs=-1).fit(X_train, y_train)
    p = rf.predict_proba(X_test)[:, 1]
    if draw == 0:
        fpr, tpr, _ = roc_curve(y_test, p)

    # stricter test: whole 5 km blocks held out
    held_out = np.zeros(len(y))
    for train, test in GroupKFold(5, shuffle=True, random_state=1).split(X, y, blocks):
        m = RandomForestClassifier(random_state=42, n_jobs=-1).fit(X.iloc[train], y.iloc[train])
        held_out[test] = m.predict_proba(X.iloc[test])[:, 1]

    scores.append({"AUC_random": roc_auc_score(y_test, p), "kappa": cohen_kappa_score(y_test, p > 0.5),
                   "AUC_unseen_blocks": roc_auc_score(y, held_out)})
    full = RandomForestClassifier(random_state=42, n_jobs=-1).fit(X, y)
    importance.append(full.feature_importances_)
    total += full.predict_proba(pd.DataFrame(stack[land], columns=PREDICTORS))[:, 1]

print(pd.DataFrame(scores).agg(["mean", "std"]).round(3))
print(pd.Series(np.mean(importance, axis=0), PREDICTORS).sort_values(ascending=False).round(3))

fsm = np.full(land.shape, -9999, "float32")
fsm[land] = total / points.draw.nunique()
profile.update(count=1, dtype="float32")
with rasterio.open(HERE / "Flood_susceptibility_rerun.tif", "w", **profile) as dst:
    dst.write(fsm, 1)

fig, ax = plt.subplots(1, 2, figsize=(12, 6))
ax[0].plot(fpr, tpr); ax[0].plot([0, 1], [0, 1], "k--", lw=0.8)
ax[0].set(xlabel="False positive rate", ylabel="True positive rate", title="ROC, first draw")
im = ax[1].imshow(np.where(land, fsm, np.nan), cmap="YlGnBu", vmin=0, vmax=1)
ax[1].set_axis_off(); fig.colorbar(im, ax=ax[1], label="Flood susceptibility")
fig.savefig(HERE / "rerun_check.png", dpi=150, bbox_inches="tight")

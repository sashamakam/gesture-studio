"""Train, evaluate, and export a fixed gesture Random Forest."""

from pathlib import Path
import hashlib
import json

import joblib
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score, f1_score, confusion_matrix, ConfusionMatrixDisplay
from sklearn.model_selection import train_test_split


CSV_PATH = Path(__file__).resolve().parent / "data" / "gestures.csv"
OUTPUT_DIR = Path(__file__).resolve().parent / "output"


def main():
    OUTPUT_DIR.mkdir(exist_ok=True)
    original_sha256 = hashlib.sha256(CSV_PATH.read_bytes()).hexdigest()
    df = pd.read_csv(CSV_PATH)

    # Keep the 63 coordinates in their original order; label is the target.
    X = df.drop(columns="label")
    y = df["label"]
    expected_features = [f"{axis}{i}" for i in range(21) for axis in "xyz"]
    if X.columns.tolist() != expected_features:
        raise ValueError("Expected 63 landmark features in x0, y0, z0, ... order.")

    X_train, X_test, y_train, y_test = train_test_split(
        X,
        y,
        test_size=0.20,
        stratify=y,
        random_state=42,
    )

    print(f"X_train shape: {X_train.shape}")
    print(f"X_test shape:  {X_test.shape}")
    print(f"y_train shape: {y_train.shape}")
    print(f"y_test shape:  {y_test.shape}")
    print("\nExamples per label:")
    print(pd.DataFrame({
        "train": y_train.value_counts(),
        "test": y_test.value_counts(),
    }).sort_index().to_string())

    model = RandomForestClassifier(n_estimators=100, random_state=42)
    model.fit(X_train, y_train)

    print(f"\nTrained Random Forest: {len(model.estimators_)} trees")
    print(f"Training examples: {len(X_train)}")
    print(f"Input features: {model.n_features_in_}")
    print(f"Learned labels: {', '.join(model.classes_)}")
    print("Only X_train and y_train were used for fitting; test data is held out.")

    # Evaluate once using the fixed settings; do not tune on test results.
    predictions = model.predict(X_test)
    accuracy = accuracy_score(y_test, predictions)
    macro_f1 = f1_score(y_test, predictions, average="macro", zero_division=0)
    print(f"\nHeld-out accuracy: {accuracy:.6f} ({accuracy:.2%})")
    print(f"Held-out macro F1-score: {macro_f1:.6f}")
    print(f"Correct predictions: {int((predictions == y_test.to_numpy()).sum())}/{len(y_test)}")
    labels = model.classes_.tolist()
    matrix = confusion_matrix(y_test, predictions, labels=labels)
    print("\nConfusion matrix (rows = actual, columns = predicted):")
    print(pd.DataFrame(matrix, index=labels, columns=labels).to_string())
    fig, ax = plt.subplots(figsize=(6, 5))
    ConfusionMatrixDisplay(matrix, display_labels=labels).plot(
        ax=ax, cmap="Blues", values_format="d", colorbar=False
    )
    ax.set_title("Held-out test confusion matrix (held-out examples)")
    fig.tight_layout()
    fig.savefig(OUTPUT_DIR / "gestures_confusion_matrix.png", dpi=150, bbox_inches="tight")
    plt.close(fig)

    model_path = OUTPUT_DIR / "gesture_model.joblib"
    features_path = OUTPUT_DIR / "feature_columns.json"
    # The browser walks these arrays directly, with no Python runtime.
    forest = {"labels": labels, "features": X.columns.tolist(), "trees": []}
    for estimator in model.estimators_:
        tree = estimator.tree_
        weights = tree.value[:, 0, :]
        forest["trees"].append({
            "left": tree.children_left.tolist(),
            "right": tree.children_right.tolist(),
            "feature": tree.feature.tolist(),
            "threshold": tree.threshold.tolist(),
            "value": (weights / weights.sum(axis=1, keepdims=True)).tolist(),
        })
    (OUTPUT_DIR / "forest.json").write_text(json.dumps(forest, separators=(",", ":")))
    joblib.dump(model, model_path)
    features_path.write_text(json.dumps(X.columns.tolist(), indent=2) + "\n")
    loaded_model = joblib.load(model_path)
    loaded_features = json.loads(features_path.read_text())
    assert loaded_features == X.columns.tolist()
    assert loaded_features == loaded_model.feature_names_in_.tolist()
    test_example = X_test.loc[:, loaded_features].iloc[[0]]
    before = model.predict(test_example)[0]
    after = loaded_model.predict(test_example)[0]
    assert before == after
    np.testing.assert_array_equal(
        predictions, loaded_model.predict(X_test.loc[:, loaded_features])
    )
    print(f"\nReload check: first test prediction {before!r} -> {after!r} (matches)")
    print(f"First test example actual label: {y_test.iloc[0]}")
    print("All test predictions match after reload; feature order matches exactly.")
    print(f"Saved model: {model_path}")
    print(f"Saved feature order: {features_path}")
    assert hashlib.sha256(CSV_PATH.read_bytes()).hexdigest() == original_sha256
    print("CSV unchanged: SHA-256 matches before and after execution.")
    return model


if __name__ == "__main__":
    model = main()

# Gesture Studio

Control a workshop presentation or solve an observatory puzzle with four hand gestures. MediaPipe extracts 21 landmarks from each frame. A 100-tree random forest classifies their 63 coordinates in the browser. A hold-and-release rule keeps one gesture from skipping several slides.

[Gesture recognition](gestures.mjs) · [Model training](training/train.py) · [Data and asset credits](THIRD_PARTY.md)

## Open the app

From the repository root, run `python3 -m http.server 8765 --bind 127.0.0.1` and open [localhost](http://127.0.0.1:8765) in Chrome. Use the keyboard to try either experience without camera permission.

Click **Enable camera** and allow camera access. Show one complete hand and hold the symbol until the progress line fills. Change symbols or lower your hand before repeating the same one. Video and classifier inference stay on the device. The app works offline.

| Symbol | Key | Workshop |
| --- | --- | --- |
| Thumbs up | 1 | Next slide |
| Two fingers | 2 | Previous slide |
| Open palm | 3 | Show the live classifier |
| Fist | 4 | Show and start the challenge |

## Workshop

- **Edit workshop** adds slide images and lets you reorder or remove slides. Give each slide its own demo notes, challenge prompt, and countdown.
- **Present** opens the current stage in full screen. Use the arrow keys or keys 1–4 for manual controls.
- Press **G** or click the gesture switch to arm camera actions. Lower your hand before the first command. The switch starts paused and pauses when you leave the workshop or hide the tab.
- The browser saves slides and workshop settings on this device. Use the same browser profile and app location to open a saved deck.

## Escape room

Open **Escape room** and inspect the star chart, orrery, and vault. Use the hints if you get stuck. The camera panel shows the predicted symbol and the classifier score. Accepted symbols show up in the game feedback. Use keys 1–4 or the on-screen symbols with the camera off.

## Check the implementation

Run `node --test tests/*.mjs` with Node 24 to test inference and gesture controls. To build a standalone folder, run `python3 build_offline.py offline` and open its `index.html` in Chrome.

### Evaluation

On the Workshop 3 dataset, the model classified **229 of 240** held-out samples correctly (95.42% accuracy, 0.954 macro F1) after training on 960 samples. Rebuilding with the configuration below reproduced the trees, thresholds and class probabilities in the browser export.

## Train a compatible classifier

The included model works without retraining. To train another, install `python3 -m pip install -r training/requirements.txt` in a virtual environment. Supply your own permitted dataset in `training/data/gestures.csv`. Columns must follow `x0,y0,z0` through `x20,y20,z20`, then `label`. The four classes are `like`, `peace`, `palm` and `fist`. Use the coordinates before mirroring the preview.

Run `python3 training/train.py`. The script uses a stratified 80/20 split with seed 42, reports accuracy and macro F1, and writes a confusion matrix, a model and a browser export to `training/output/`. Review the results before replacing `assets/forest.json`. A random row split can include similar frames on both sides, so it cannot establish performance on unseen people.

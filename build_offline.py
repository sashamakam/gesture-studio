"""Build a double-clickable Chrome app without a web server or package installs."""

import base64
from pathlib import Path
import re
import shutil
import sys


ROOT = Path(__file__).resolve().parent
ASSETS = ROOT / "assets"


def bundle_app(destination: Path) -> None:
    modules = {
        "gestures": ("SYMBOLS", "HeldGesture", "GestureCamera"),
        "workshop": ("createWorkshop",),
        "observatory": ("createObservatory",),
        "studio": (),
    }
    sections = ["'use strict';"]
    for name, exports in modules.items():
        source = (ROOT / f"{name}.mjs").read_text()
        source = re.sub(r"^import \{ (.+) \} from '\./(\w+)\.mjs';$", r"const { \1 } = \2;", source, flags=re.M)
        source = re.sub(r"^export ", "", source, flags=re.M)
        closing = "\nreturn { " + ", ".join(exports) + " };\n" if exports else "\n"
        sections.append(f"const {name} = (() => {{\n{source}{closing}}})();")
    (destination / "studio.bundle.js").write_text("\n\n".join(sections))


def encode_asset(source: Path, target: Path) -> None:
    encoded = base64.b64encode(source.read_bytes()).decode("ascii")
    target.write_text(f"window.gestureAsset = '{encoded}';\n")


def main() -> None:
    destination = Path(sys.argv[1]).resolve()
    media = destination / "assets"
    media.mkdir(parents=True, exist_ok=True)
    html = (ROOT / "index.html").read_text().replace(
        '<script type="module" src="studio.mjs"></script>',
        '<script defer src="studio.bundle.js"></script>',
    )
    (destination / "index.html").write_text(html)
    for name in ("studio.css", "README.md", "THIRD_PARTY.md"):
        shutil.copy2(ROOT / name, destination / name)
    shutil.copy2(ASSETS / "observatory.jpg", media / "observatory.jpg")
    bundle_app(destination)
    encode_asset(ASSETS / "forest.json", media / "vision_forest.js")
    encode_asset(ASSETS / "hand_landmarker.task", media / "vision_hand_model.js")
    encode_asset(ASSETS / "mediapipe/vision_bundle.mjs", media / "vision_runtime.js")
    for runtime in ("vision_wasm_internal", "vision_wasm_nosimd_internal"):
        for extension, suffix in (("js", "loader"), ("wasm", "bytes")):
            source = ASSETS / "mediapipe/wasm" / f"{runtime}.{extension}"
            encode_asset(source, media / f"{runtime}_{suffix}.js")


if __name__ == "__main__":
    main()

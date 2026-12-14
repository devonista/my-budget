"""Build the public site from an explicit allowlist; never publish local backups."""
from pathlib import Path
import shutil
ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "_site"
if SITE.is_symlink():
    raise SystemExit("Refusing to replace a symbolic-link build directory")
if SITE.exists():
    shutil.rmtree(SITE)
SITE.mkdir()
for name in ("index.html", ".nojekyll"):
    shutil.copy2(ROOT / name, SITE / name)
shutil.copytree(ROOT / "assets", SITE / "assets")
print("Built _site/ from index.html, .nojekyll and assets/ only.")

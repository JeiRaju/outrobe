"""Folders and settings.

Settings come from environment variables, or from a file called ``.env`` next to the README.
See ``.env.example`` for what can be set. Everything has a default that works.
"""

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def read_settings(path):
    """Reads NAME=value lines. Blank lines and lines starting with # are skipped."""
    settings = {}
    if path.is_file():
        for line in path.read_text("utf-8-sig").splitlines():
            name, separator, value = line.partition("=")
            if separator and not name.strip().startswith("#"):
                settings[name.strip()] = value.strip().strip("\"'")
    return settings


_file = read_settings(ROOT / ".env")


def setting(name, default):
    """A real environment variable wins over the file."""
    return os.environ.get(name) or _file.get(name) or default


def folder_setting(name, default):
    """A folder. One without a full path is looked for next to the README."""
    return (ROOT / Path(setting(name, default)).expanduser()).resolve()


PORT = int(setting("OUTROBE_PORT", "8791"))
URL = f"http://127.0.0.1:{PORT}/"

# Comes with the app
WEB = ROOT / "web"
DEMO = folder_setting("OUTROBE_DEMO", "demo")
MODEL = ROOT / "models" / "isnet-general-use.onnx"

# Belongs to the owner. Neither folder is ever part of the repository.
HOME = folder_setting("OUTROBE_HOME", ".")
PHOTOS = HOME / "photos"
DATA = HOME / "data"
FOLDERS = {
    "top": PHOTOS / "tops",
    "bot": PHOTOS / "bottoms",
    "hat": PHOTOS / "headwear",
    "shoe": PHOTOS / "shoes",
}
REMOVED = PHOTOS / "removed"
CUTOUTS = DATA / "cutouts"
STATE = DATA / "closet.json"

GRACE = 20  # seconds without an open tab before stopping, so a refresh doesn't stop the app
STARTUP = 180  # seconds to wait for the first tab


def make_folders():
    for folder in (*FOLDERS.values(), REMOVED, CUTOUTS):
        folder.mkdir(parents=True, exist_ok=True)

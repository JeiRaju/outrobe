"""Sets Outrobe up inside its own folder. Nothing is installed anywhere else.

Packages go in .venv and the background-removal model in models. Safe to run again: whatever
is already there is kept.
"""

import hashlib
import os
import subprocess
import sys
import urllib.request

from outrobe.config import MODEL, ROOT

OLDEST_PYTHON = (3, 12)
VENV = ROOT / ".venv"
PYTHON = VENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
MODEL_URL = "https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx"
# The download is only used if it is exactly this file.
MODEL_SHA256 = "60920e99c45464f2ba57bee2ad08c919a52bbf852739e96947fbb4358c0d964a"


def is_model(path):
    if not path.is_file():
        return False
    with open(path, "rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest() == MODEL_SHA256


def install_packages():
    if not PYTHON.exists():
        print("Creating .venv ...")
        subprocess.check_call([sys.executable, "-m", "venv", str(VENV)])
    print("Installing packages ...")
    pip = [str(PYTHON), "-m", "pip", "install", "--disable-pip-version-check", "--quiet"]
    subprocess.check_call([*pip, "--requirement", str(ROOT / "requirements.txt")])


def download_model():
    if is_model(MODEL):
        return
    print("Downloading the background-removal model (about 180 MB) ...")
    MODEL.parent.mkdir(exist_ok=True)
    partial = MODEL.with_suffix(".part")
    urllib.request.urlretrieve(MODEL_URL, partial)
    if not is_model(partial):
        partial.unlink()
        sys.exit("The model did not download correctly. Run this again.")
    partial.replace(MODEL)


if __name__ == "__main__":
    if sys.version_info < OLDEST_PYTHON:
        sys.exit("Outrobe needs Python {}.{} or newer.".format(*OLDEST_PYTHON))
    install_packages()
    download_model()
    print("Ready.")

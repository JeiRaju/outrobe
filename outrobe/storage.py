"""Everything on disk: the saved state, the cut-outs and the photo folders.

Files are always written to a temporary name first and then swapped in, so a crash or power
cut can't leave half a file behind.

Callers must hold LOCK. Requests run in separate threads, and two of them must not change the
same files at once.
"""

import hashlib
import json
import os
import re
import threading
import time
from pathlib import Path

from outrobe import config

LOCK = threading.RLock()
IMAGES = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".avif", ".heic", ".heif"}

_ids = {}  # (path, size, time) -> id, so a photo is only read in full once
_sizes = {}  # path -> (size, when that size was first seen)


class Conflict(Exception):
    """Another tab saved first."""


def write(path, data):
    temporary = path.with_name(path.name + ".tmp")
    temporary.write_bytes(data)
    os.replace(temporary, path)


# ── The saved state ──────────────────────────────────────────────────────


def read_state():
    """{"rev": number of saves, "state": everything the page remembers, or None at first}."""
    if not config.STATE.exists():
        return {"rev": 0, "state": None}
    return json.loads(config.STATE.read_text("utf-8"))


def save_state(revision, state):
    """Saves the state and returns its new revision.

    ``revision`` is the one the page loaded. If it isn't the latest, another tab has saved
    since, and saving would undo that tab's changes.
    """
    latest = read_state()["rev"]
    if revision != latest:
        raise Conflict
    content = json.dumps({"rev": latest + 1, "state": state}, ensure_ascii=False, indent=1)
    if config.STATE.exists():
        write(config.STATE.with_suffix(".backup.json"), config.STATE.read_bytes())
    write(config.STATE, content.encode())
    return latest + 1


def read_demo():
    path = config.DEMO / "demo.json"
    return json.loads(path.read_text("utf-8")) if path.is_file() else []


# ── Photos ───────────────────────────────────────────────────────────────


def id_of(content):
    """A photo's id comes from its content, so renaming or copying it never adds it twice."""
    return "u-" + hashlib.sha256(content).hexdigest()[:10]


def _photo_id(path):
    info = path.stat()
    key = (str(path), info.st_size, info.st_mtime_ns)
    if key not in _ids:
        _ids[key] = id_of(path.read_bytes())
    return _ids[key]


def _has_arrived(path):
    """False while a photo is still being copied in, over Bluetooth for example."""
    info = path.stat()
    now = time.time()
    size, since = _sizes.get(path, (None, now))
    if size != info.st_size:
        since = now
        _sizes[path] = (info.st_size, since)
    unchanged = now - since > 2 or now - max(info.st_mtime, info.st_ctime) > 10
    return info.st_size > 0 and unchanged


def photos():
    """Every complete photo in the folders, as (id, category, path)."""
    found = []
    for kind, folder in config.FOLDERS.items():
        for path in sorted(folder.iterdir()):
            if not path.is_file() or path.suffix.lower() not in IMAGES:
                continue
            try:
                if _has_arrived(path):
                    found.append((_photo_id(path), kind, path))
            except OSError:
                pass  # locked by the program that is copying it: the next look will find it
    return found


def find_photo(photo_id):
    return next((path for other, _, path in photos() if other == photo_id), None)


def _free_name(folder, name):
    """The name itself, or "name (2)" and so on when it is taken."""
    path = folder / name
    number = 2
    while path.exists():
        path = folder / f"{Path(name).stem} ({number}){Path(name).suffix}"
        number += 1
    return path


def add_photo(kind, name, content):
    """Puts a photo in its category's folder, unless it is there already. Returns its id."""
    # The name comes from the browser: drop any folders in it, and what Windows doesn't allow.
    name = re.split(r"[/\\]", name)[-1]
    name = re.sub(r'[<>:"|?*\x00-\x1f]', "_", name).strip(". ")[-100:]
    if kind not in config.FOLDERS or Path(name).suffix.lower() not in IMAGES:
        raise ValueError("photo")
    photo_id = id_of(content)
    if not any(other == photo_id for other, _, _ in photos()):
        path = _free_name(config.FOLDERS[kind], name)
        write(path, content)
        _sizes[path] = (len(content), 0)  # it arrived whole, so there is no need to wait
    return photo_id


# ── Cut-outs ─────────────────────────────────────────────────────────────


def cutout_type(content):
    """The type of a picture the page may save. Browsers send WebP, except Safari: PNG."""
    if content[:4] == b"RIFF" and content[8:12] == b"WEBP":
        return "image/webp"
    if content[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    return None


def cutout_path(piece_id):
    """Always called .webp, whatever is inside. ``cutout_type`` tells."""
    return config.CUTOUTS / f"{piece_id}.webp"


def save_cutout(piece_id, content):
    if cutout_type(content) is None:
        raise ValueError("picture")
    write(cutout_path(piece_id), content)


def remove_piece(piece_id):
    """Takes a piece out. Nothing of the owner's is deleted: it moves to photos/removed."""
    cutout = cutout_path(piece_id)
    if piece_id.startswith("d-"):  # an edited demo piece goes back to its original picture
        cutout.unlink(missing_ok=True)
        return
    originals = [path for other, _, path in photos() if other == piece_id]
    for path in originals:
        os.replace(path, _free_name(config.REMOVED, path.name))
    if not cutout.exists():
        return
    if originals:
        cutout.unlink()  # it can be made again from the photo
    else:
        os.replace(cutout, _free_name(config.REMOVED, cutout.name))

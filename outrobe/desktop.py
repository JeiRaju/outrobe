"""Opening folders in the file manager, which every system does differently."""

import os
import subprocess
import sys


def open_folder(folder):
    folder.mkdir(parents=True, exist_ok=True)
    if os.name == "nt":
        os.startfile(folder)
    else:
        subprocess.Popen(["open" if sys.platform == "darwin" else "xdg-open", str(folder)])

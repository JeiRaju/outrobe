"""Outrobe: a wardrobe app that runs entirely on your own computer.

Start it with ``python -m outrobe``. The modules, from the outside in:

app        starts the server, opens the browser, stops when the last tab closes
handler    answers every request: which addresses exist, and who may use them
storage    the saved state, the cut-outs and the photo folders
remover    background removal on this computer's processor
weather    the only outgoing connection: towns and forecasts from Open-Meteo
config     folders, port and other settings
"""

__version__ = "1.0.0"

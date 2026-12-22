"""The only outgoing connection: town search and forecasts from Open-Meteo.

Open-Meteo is free for non-commercial use and needs no account. It is sent the name typed in
the town search, or a position rounded to about a kilometre. Never anything about the clothes.
"""

import json
import time
import urllib.parse
import urllib.request

PLACES = "https://geocoding-api.open-meteo.com/v1/search"
FORECAST = "https://api.open-meteo.com/v1/forecast"
HOURLY = "temperature_2m,apparent_temperature,precipitation_probability,weather_code,uv_index"

DAY = 24 * 60 * 60
TWENTY_MINUTES = 20 * 60
MOST_BYTES = 2 * 1024 * 1024
MOST_ANSWERS = 50

_answers = {}  # address -> (time, answer), so the same question isn't asked again and again


def find_places(name):
    return _ask(PLACES, {"name": name[:60], "count": 6, "language": "en"}, keep=DAY)


def forecast(latitude, longitude):
    if not (-90 <= latitude <= 90 and -180 <= longitude <= 180):
        raise ValueError("place")
    question = {
        "latitude": f"{latitude:.2f}",
        "longitude": f"{longitude:.2f}",
        "timezone": "auto",
        "forecast_days": 2,
        "current": "temperature_2m",
        "daily": "temperature_2m_max",
        "hourly": HOURLY,
    }
    return _ask(FORECAST, question, keep=TWENTY_MINUTES)


def _ask(address, question, keep):
    """Fetches JSON and remembers it for ``keep`` seconds. Raises OSError when offline."""
    url = f"{address}?{urllib.parse.urlencode(question)}"
    asked, answer = _answers.get(url, (0, None))
    if answer is not None and time.time() - asked < keep:
        return answer
    request = urllib.request.Request(url, headers={"User-Agent": "outrobe"})
    with urllib.request.urlopen(request, timeout=12) as response:
        answer = json.loads(response.read(MOST_BYTES))
    if len(_answers) >= MOST_ANSWERS:
        _answers.clear()
    _answers[url] = (time.time(), answer)
    return answer

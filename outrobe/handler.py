"""Answers requests from the page.

Only Outrobe's own page may use this server, although other websites in the same browser
could try to reach it. What stops them:

* It listens on 127.0.0.1, so nothing outside this computer can connect.
* The Host header has to be ours. That stops DNS rebinding, where a website points its own
  name at 127.0.0.1.
* Every request to /api/ needs the X-Outrobe header. A browser won't let another website add
  it. The one exception is /api/alive, which can't send headers and checks its origin instead.
* The content security policy only allows files from here, so nothing on the page can send
  data out.
* Only listed files are served, and ids are checked before they become file names.
"""

import json
import re
import select
import urllib.parse
from http.server import BaseHTTPRequestHandler

from outrobe import __version__, config, remover, storage, weather
from outrobe.desktop import open_folder
from outrobe.tabs import TABS

MB = 1024 * 1024
MOST_PHOTO = 80 * MB
MOST_CUTOUT = 12 * MB
MOST_STATE = 4 * MB
HEARTBEAT = 15  # seconds

WEB_FILES = re.compile(
    r"index\.html|style\.css|outrobe\.ico|js/[\w-]+\.js|vendor/[\w-]+\.(js|woff2)"
)
DEMO_FILES = re.compile(r"demo/([\w-]+\.webp)")
CUTOUT = re.compile(r"cutouts/([^/]+)\.webp")
# u-…: a photo of the owner's, named after its content. d-…: a demo piece.
PIECE_ID = re.compile(r"u-[0-9a-f]{10}|d-[a-z0-9-]{2,32}")

TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".ico": "image/x-icon",
    ".webp": "image/webp",
    ".woff2": "font/woff2",
}
CONTENT_POLICY = "; ".join(
    [
        "default-src 'none'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",  # sizes and colours are set on elements
        "img-src 'self' blob: data:",
        "connect-src 'self'",
        "font-src 'self'",
        "base-uri 'none'",
        "form-action 'none'",
        "frame-ancestors 'none'",
    ]
)
HEADERS = {
    "Cache-Control": "no-store",
    "Content-Security-Policy": CONTENT_POLICY,
    "Cross-Origin-Resource-Policy": "same-origin",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
}


class NotFound(Exception):
    pass


def check_id(piece_id):
    if not PIECE_ID.fullmatch(piece_id):
        raise NotFound
    return piece_id


def read_outline(text):
    """ "0.1,0.2;0.5,0.2;…" as a list of points, or None when there is no outline."""
    if not text:
        return None
    outline = [tuple(map(float, point.split(","))) for point in text.split(";")]
    remover.check_outline(outline)
    return outline


class Handler(BaseHTTPRequestHandler):
    server_version = f"Outrobe/{__version__}"
    sys_version = ""

    def log_message(self, *_):
        """Stays quiet. The window is for people, not for request logs."""

    # ── Replies ──────────────────────────────────────────────────────────

    def send(self, status, content, content_type):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(content)))
        for name, value in HEADERS.items():
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(content)

    def send_json(self, content, status=200):
        self.send(status, json.dumps(content).encode(), "application/json")

    def refuse(self, status, reason):
        self.close_connection = True  # what was sent along may not have been read
        self.send_json({"error": reason}, status)

    def read_body(self, most):
        length = int(self.headers.get("Content-Length") or 0)
        if not 0 < length <= most:
            raise ValueError("size")
        return self.rfile.read(length)

    # ── Every request starts here ────────────────────────────────────────

    def handle_request(self):
        address = urllib.parse.urlsplit(self.path)
        self.query = {k: v[0] for k, v in urllib.parse.parse_qs(address.query).items()}
        path = urllib.parse.unquote(address.path).lstrip("/")
        try:
            if self.headers.get("Host") not in (
                f"127.0.0.1:{config.PORT}",
                f"localhost:{config.PORT}",
            ):
                return self.refuse(403, "host")
            if path == "api/alive" and self.command == "GET":
                return self.keep_alive()
            if path.startswith("api/"):
                if self.headers.get("X-Outrobe") != "1":
                    return self.refuse(403, "header")
                return self.answer_api(path.removeprefix("api/"))
            if self.command != "GET":
                raise NotFound
            return self.send_file(path or "index.html")
        except (ConnectionError, TimeoutError):
            pass  # the tab was closed halfway through
        except NotFound:
            self.refuse(404, "not found")
        except ValueError as error:  # includes broken JSON and numbers
            self.refuse(400, str(error))
        except Exception as error:
            print("Problem:", repr(error))
            self.refuse(500, "server")

    do_GET = do_PUT = do_POST = do_DELETE = handle_request

    def send_file(self, path):
        if WEB_FILES.fullmatch(path):
            file = config.WEB / path
        elif match := DEMO_FILES.fullmatch(path):
            file = config.DEMO / match[1]
        elif match := CUTOUT.fullmatch(path):
            file = storage.cutout_path(check_id(match[1]))
        else:
            raise NotFound
        if not file.is_file():
            raise NotFound
        content = file.read_bytes()
        self.send(200, content, storage.cutout_type(content) or TYPES[file.suffix])

    def answer_api(self, path):
        """Finds the method for an address like "photo/u-0123456789"."""
        name, _, piece_id = path.partition("/")
        routes = {
            ("GET", "ping", False): self.get_ping,
            ("GET", "state", False): self.get_state,
            ("PUT", "state", False): self.put_state,
            ("GET", "demo", False): self.get_demo,
            ("GET", "photos", False): self.get_photos,
            ("POST", "photos", False): self.post_photo,
            ("GET", "photo", True): self.get_photo,
            ("POST", "cutout", False): self.post_cutout,
            ("PUT", "cut", True): self.put_cut,
            ("DELETE", "piece", True): self.delete_piece,
            ("POST", "open", False): self.post_open,
            ("GET", "places", False): self.get_places,
            ("GET", "weather", False): self.get_weather,
        }
        method = routes.get((self.command, name, bool(piece_id)))
        if method is None:
            raise NotFound
        if piece_id:
            method(check_id(piece_id))
        else:
            method()

    # ── The saved state ──────────────────────────────────────────────────

    def get_ping(self):
        self.send_json({"app": "outrobe", "version": __version__, "ai": remover.available()})

    def get_state(self):
        with storage.LOCK:
            self.send_json(storage.read_state())

    def put_state(self):
        sent = json.loads(self.read_body(MOST_STATE))
        if not isinstance(sent, dict) or not isinstance(sent.get("state"), dict):
            raise ValueError("state")
        try:
            with storage.LOCK:
                revision = storage.save_state(sent.get("rev"), sent["state"])
        except storage.Conflict:
            return self.refuse(409, "saved elsewhere")
        self.send_json({"rev": revision})

    def get_demo(self):
        self.send_json(storage.read_demo())

    # ── Photos and cut-outs ──────────────────────────────────────────────

    def get_photos(self):
        with storage.LOCK:
            found = storage.photos()
        self.send_json([{"id": i, "kind": kind, "name": path.name} for i, kind, path in found])

    def get_photo(self, piece_id):
        """The original photo, for cutting it out."""
        with storage.LOCK:
            if piece_id.startswith("d-"):
                path = config.DEMO / f"{piece_id[2:]}.webp"
            else:
                path = storage.find_photo(piece_id)
            if path is None or not path.is_file():
                raise NotFound
            content = path.read_bytes()
        if path.suffix.lower() in (".heic", ".heif") and remover.available():
            content = remover.as_jpeg(content)
        self.send(200, content, "application/octet-stream")

    def post_photo(self):
        content = self.read_body(MOST_PHOTO)
        with storage.LOCK:
            photo_id = storage.add_photo(
                self.query.get("kind", ""), self.query.get("name", ""), content
            )
        self.send_json({"id": photo_id})

    def post_cutout(self):
        """Removes a background. Slow, so it doesn't hold the lock."""
        content = self.read_body(MOST_PHOTO)
        outline = read_outline(self.query.get("area"))
        picture = remover.remove_background(content, outline) if remover.available() else None
        if picture is None:
            return self.refuse(422, "nothing stood out")
        self.send(200, picture, "image/png")

    def put_cut(self, piece_id):
        content = self.read_body(MOST_CUTOUT)
        with storage.LOCK:
            storage.save_cutout(piece_id, content)
        self.send_json({})

    def delete_piece(self, piece_id):
        with storage.LOCK:
            storage.remove_piece(piece_id)
        self.send_json({})

    def post_open(self):
        """Opens a photo folder in the file manager. Only the app's own folders."""
        open_folder(config.FOLDERS.get(self.query.get("kind"), config.PHOTOS))
        self.send_json({})

    # ── Weather ──────────────────────────────────────────────────────────

    def get_places(self):
        self.send_outside(lambda: weather.find_places(self.query.get("q", "")))

    def get_weather(self):
        latitude = float(self.query.get("lat", ""))
        longitude = float(self.query.get("lon", ""))
        self.send_outside(lambda: weather.forecast(latitude, longitude))

    def send_outside(self, ask):
        try:
            answer = ask()
        except OSError:
            return self.refuse(502, "offline")
        self.send_json(answer)

    # ── Knowing when to stop ─────────────────────────────────────────────

    def keep_alive(self):
        """Stays open as long as a tab does. The browser drops it when the tab closes."""
        if self.headers.get("Sec-Fetch-Site", "same-origin") != "same-origin":
            return self.refuse(403, "site")
        self.close_connection = True
        with TABS.opened():
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(b": connected\n\n")
            while True:
                readable, _, _ = select.select([self.connection], [], [], HEARTBEAT)
                if readable and not self.connection.recv(1024):
                    return  # the browser hung up
                if not readable:
                    self.wfile.write(b": still here\n\n")

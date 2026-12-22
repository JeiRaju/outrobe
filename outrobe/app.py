"""Starts the server and opens the browser."""

import json
import os
import sys
import threading
import urllib.request
import webbrowser
from http.server import ThreadingHTTPServer

from outrobe import config
from outrobe.handler import Handler
from outrobe.tabs import TABS


class Server(ThreadingHTTPServer):
    # Linux and macOS hold a port for about a minute after closing, which would stop a quick
    # restart. Windows doesn't, and there this setting would let two copies share the port.
    allow_reuse_address = os.name != "nt"
    daemon_threads = True
    request_queue_size = 128  # the page asks for many small files at once; 5 is the default


def already_running():
    """Whether it is Outrobe that has the port, and not some other program."""
    request = urllib.request.Request(config.URL + "api/ping", headers={"X-Outrobe": "1"})
    direct = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with direct.open(request, timeout=3) as response:
            return json.load(response).get("app") == "outrobe"
    except (OSError, ValueError):
        return False


def main():
    show = "--no-browser" not in sys.argv
    config.make_folders()
    try:
        server = Server(("127.0.0.1", config.PORT), Handler)
    except OSError:
        if not already_running():
            sys.exit(
                f"Port {config.PORT} is being used by another program. "
                "Choose another one with OUTROBE_PORT in a .env file (see .env.example)."
            )
        print("Outrobe is already running.")
        if show:
            webbrowser.open(config.URL)
        return

    print(f"Outrobe is running at {config.URL}")
    print(f"Photos go in: {config.PHOTOS}")
    print(f"It stops by itself about {config.GRACE} seconds after you close the tab.")
    TABS.watch(server.shutdown)
    if show:
        # The port is open already, so the browser can connect before serve_forever starts.
        threading.Thread(target=webbrowser.open, args=(config.URL,), daemon=True).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("Closing: stopped by you")
    finally:
        server.server_close()

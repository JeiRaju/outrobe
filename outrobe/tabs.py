"""Counts open tabs, and stops the server a little after the last one closes.

That is what frees the port, without anyone having to close a window or press a button.
"""

import contextlib
import threading

from outrobe import config, storage


class Tabs:
    def __init__(self):
        self._lock = threading.Lock()
        self._open = 0
        self._timer = None
        self._stop_server = None

    def watch(self, stop_server):
        """Starts counting. ``stop_server`` is called once there has been no tab for a while."""
        self._stop_server = stop_server
        with self._lock:
            self._stop_in(config.STARTUP, "no tab was opened")

    @contextlib.contextmanager
    def opened(self):
        """Counts one tab for as long as the ``with`` block runs."""
        with self._lock:
            self._open += 1
            if self._timer:
                self._timer.cancel()
        try:
            yield
        finally:
            with self._lock:
                self._open -= 1
                if not self._open:
                    self._stop_in(config.GRACE, "the last tab was closed")

    def _stop_in(self, seconds, reason):
        if self._timer:
            self._timer.cancel()
        self._timer = threading.Timer(seconds, self._stop, (reason,))
        self._timer.daemon = True
        self._timer.start()

    def _stop(self, reason):
        with self._lock:
            if self._open or not self._stop_server:
                return  # a tab came back just in time
        print("Closing:", reason)
        with storage.LOCK:  # lets a save finish first
            self._stop_server()


TABS = Tabs()

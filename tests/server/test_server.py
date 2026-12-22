"""Tests for the server, with nothing but Python's standard library.

Run with ``python -m unittest discover tests/server``. They use a temporary closet and a free
port, so they never touch real clothes.
"""

import json
import os
import socket
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest import mock

with socket.socket() as probe:
    probe.bind(("127.0.0.1", 0))
    PORT = probe.getsockname()[1]
HOME = tempfile.TemporaryDirectory(prefix="outrobe-test-", ignore_cleanup_errors=True)
os.environ.update(OUTROBE_PORT=str(PORT), OUTROBE_HOME=HOME.name)

from outrobe import config, remover, storage, weather  # noqa: E402 (needs the settings above)
from outrobe.app import Server  # noqa: E402
from outrobe.handler import Handler, read_outline  # noqa: E402

OURS = {"X-Outrobe": "1"}
WEBP = b"RIFF\x00\x00\x00\x00WEBP" + b"\x00" * 20
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 20


def ask(method, path, body=None, headers=OURS):
    """Returns (status, headers, content). Refusals are answers too, not errors."""
    request = urllib.request.Request(config.URL + path, body, headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=10) as answer:
            return answer.status, answer.headers, answer.read()
    except urllib.error.HTTPError as answer:
        with answer:
            return answer.code, answer.headers, answer.read()


def status(*args, **more):
    return ask(*args, **more)[0]


class ServerTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        config.make_folders()
        cls.server = Server(("127.0.0.1", PORT), Handler)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def tearDown(self):
        for path in config.HOME.rglob("*"):
            if path.is_file():
                path.unlink()


class WhoMayAsk(ServerTest):
    def test_other_host_names_are_refused(self):
        self.assertEqual(status("GET", "", headers={"Host": "evil.example"}), 403)
        self.assertEqual(status("GET", "", headers={"Host": f"localhost:{PORT}"}), 200)

    def test_every_api_address_needs_the_header(self):
        for method, path in [
            ("GET", "api/state"),
            ("GET", "api/photos"),
            ("PUT", "api/state"),
            ("POST", "api/open"),
            ("DELETE", "api/piece/u-0123456789"),
            ("GET", "api/weather?lat=1&lon=1"),
        ]:
            with self.subTest(path=path):
                self.assertEqual(status(method, path, b"{}", headers={}), 403)

    def test_another_website_cannot_keep_the_server_open(self):
        self.assertEqual(status("GET", "api/alive", headers={"Sec-Fetch-Site": "cross-site"}), 403)

    def test_the_page_may_only_talk_to_this_server(self):
        _, headers, content = ask("GET", "", headers={})
        self.assertIn("default-src 'none'", headers["Content-Security-Policy"])
        self.assertIn("connect-src 'self'", headers["Content-Security-Policy"])
        self.assertIn(b"<title>Outrobe</title>", content)


class Files(ServerTest):
    def test_only_the_apps_own_files_are_served(self):
        for path in [
            "README.md",
            "outrobe/config.py",
            "data/closet.json",
            "../README.md",
            "js/..%2f..%2fREADME.md",
            "js/..%5C..%5CREADME.md",
            "cutouts/..%2f..%2fcloset.webp",
            "demo/demo.json",
            ".env",
        ]:
            with self.subTest(path=path):
                self.assertEqual(status("GET", path), 404)

    def test_every_script_is_served(self):
        for script in (config.WEB / "js").glob("*.js"):
            code, headers, _ = ask("GET", f"js/{script.name}", headers={})
            self.assertEqual((code, headers.get_content_type()), (200, "text/javascript"))

    def test_strange_ids_are_not_found(self):
        for piece_id in ["u-xyz", "u-0123456789a", "..", "d-A", "d-" + "a" * 40]:
            with self.subTest(piece_id=piece_id):
                self.assertEqual(status("GET", f"api/photo/{piece_id}"), 404)
                self.assertEqual(status("PUT", f"api/cut/{piece_id}", WEBP), 404)


class Load(ServerTest):
    def test_many_requests_at_once_are_all_answered(self):
        with ThreadPoolExecutor(60) as pool:
            codes = list(pool.map(lambda _: status("GET", "js/main.js"), range(240)))
        self.assertEqual(codes, [200] * 240)


class SavedState(ServerTest):
    def save(self, revision, **state):
        content = json.dumps({"rev": revision, "state": state}).encode()
        return status("PUT", "api/state", content)

    def test_starts_empty_and_remembers(self):
        self.assertEqual(json.loads(ask("GET", "api/state")[2]), {"rev": 0, "state": None})
        self.assertEqual(self.save(0, occ="work"), 200)
        saved = json.loads(ask("GET", "api/state")[2])
        self.assertEqual(saved, {"rev": 1, "state": {"occ": "work"}})

    def test_an_old_tab_cannot_overwrite_a_newer_save(self):
        self.save(0, occ="work")
        self.assertEqual(self.save(0, occ="beach"), 409)
        self.assertEqual(storage.read_state()["state"], {"occ": "work"})

    def test_keeps_one_older_copy(self):
        self.save(0, occ="work")
        self.save(1, occ="beach")
        backup = json.loads(config.STATE.with_suffix(".backup.json").read_text("utf-8"))
        self.assertEqual(backup["state"], {"occ": "work"})

    def test_nonsense_is_refused(self):
        for content in [b"not json", b"[]", b'{"rev":0}', b'{"rev":0,"state":[]}', b""]:
            with self.subTest(content=content):
                self.assertEqual(status("PUT", "api/state", content), 400)
        self.assertFalse(config.STATE.exists())


class Photos(ServerTest):
    def add(self, content=b"photo", name="tee.jpg", kind="top"):
        return ask("POST", f"api/photos?kind={kind}&name={name}", content)

    def test_a_photo_lands_in_its_folder_once(self):
        first = json.loads(self.add()[2])["id"]
        again = json.loads(self.add(name="copy.jpg")[2])["id"]
        self.assertEqual(first, again)
        listed = json.loads(ask("GET", "api/photos")[2])
        self.assertEqual(listed, [{"id": first, "kind": "top", "name": "tee.jpg"}])
        self.assertEqual(ask("GET", f"api/photo/{first}")[2], b"photo")

    def test_two_photos_with_one_name_are_both_kept(self):
        self.add(b"one")
        self.add(b"two")
        names = sorted(path.name for path in config.FOLDERS["top"].iterdir())
        self.assertEqual(names, ["tee (2).jpg", "tee.jpg"])

    def test_names_cannot_leave_the_folder(self):
        for name in ["..%2F..%2Fx.jpg", "..%5C..%5Cx.jpg", "C%3A%5Cx.jpg", "%2Fetc%2Fx.jpg"]:
            self.add(name.encode(), name)
        inside = list(config.FOLDERS["top"].iterdir())
        everywhere = [path for path in config.HOME.rglob("*") if path.is_file()]
        self.assertEqual(len(inside), 4)
        self.assertCountEqual(inside, everywhere)

    def test_only_photos_in_known_categories(self):
        self.assertEqual(self.add(name="virus.exe")[0], 400)
        self.assertEqual(self.add(kind="secrets")[0], 400)
        self.assertEqual(self.add(b"")[0], 400)

    def test_a_photo_that_is_still_arriving_waits(self):
        (config.FOLDERS["top"] / "new.jpg").write_bytes(b"half")
        self.assertEqual(json.loads(ask("GET", "api/photos")[2]), [])

    def test_removing_keeps_the_photo(self):
        piece = json.loads(self.add()[2])["id"]
        self.assertEqual(status("PUT", f"api/cut/{piece}", WEBP), 200)
        self.assertEqual(status("DELETE", f"api/piece/{piece}"), 200)
        self.assertEqual((config.REMOVED / "tee.jpg").read_bytes(), b"photo")
        self.assertEqual(status("GET", f"cutouts/{piece}.webp"), 404)


class Cutouts(ServerTest):
    def test_webp_and_png_come_back_with_the_right_type(self):
        for content, kind in [(WEBP, "image/webp"), (PNG, "image/png")]:
            status("PUT", "api/cut/u-0123456789", content)
            _, headers, back = ask("GET", "cutouts/u-0123456789.webp")
            self.assertEqual((headers.get_content_type(), back), (kind, content))

    def test_anything_else_is_refused(self):
        self.assertEqual(status("PUT", "api/cut/u-0123456789", b"<svg onload=x>"), 400)

    def test_undoing_a_demo_edit_deletes_only_the_edit(self):
        status("PUT", "api/cut/d-tee", WEBP)
        self.assertEqual(status("DELETE", "api/piece/d-tee"), 200)
        self.assertEqual(status("GET", "cutouts/d-tee.webp"), 404)

    def test_outlines_are_checked(self):
        self.assertIsNone(read_outline(None))
        self.assertEqual(read_outline("0,0;1,0;1,1"), [(0, 0), (1, 0), (1, 1)])
        for text in ["0,0;1,1", "0,0;1,0;2,1", "0,0;1;1,1", "a,b;c,d;e,f", "0,0;1,0;nan,1"]:
            with self.subTest(text=text), self.assertRaises(ValueError):
                read_outline(text)
        with self.assertRaises(ValueError):
            read_outline(";".join(["0,0"] * 401))

    def test_without_the_model_it_says_nothing_was_found(self):
        with mock.patch.object(remover, "available", return_value=False):
            self.assertEqual(status("POST", "api/cutout", b"photo"), 422)


class Weather(ServerTest):
    def test_only_a_rounded_position_goes_out(self):
        with mock.patch.object(weather, "_ask", return_value={"ok": 1}) as asked:
            self.assertEqual(status("GET", "api/weather?lat=12.345678&lon=65.432109"), 200)
        address, question = asked.call_args.args
        self.assertTrue(address.startswith("https://api.open-meteo.com/"))
        self.assertEqual((question["latitude"], question["longitude"]), ("12.35", "65.43"))

    def test_impossible_positions_are_refused(self):
        for query in ["lat=91&lon=0", "lat=nan&lon=0", "lat=x&lon=0", ""]:
            with self.subTest(query=query):
                self.assertEqual(status("GET", f"api/weather?{query}"), 400)

    def test_offline_is_not_a_crash(self):
        with mock.patch.object(weather, "_ask", side_effect=OSError):
            self.assertEqual(status("GET", "api/places?q=perth"), 502)


class Settings(unittest.TestCase):
    def test_env_file(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / ".env"
            path.write_text(
                '# note\n\nOUTROBE_PORT = 9000\nOUTROBE_HOME="D:/My clothes"\n', "utf-8"
            )
            expected = {"OUTROBE_PORT": "9000", "OUTROBE_HOME": "D:/My clothes"}
            self.assertEqual(config.read_settings(path), expected)
            self.assertEqual(config.read_settings(Path(folder) / "missing"), {})


if __name__ == "__main__":
    unittest.main()

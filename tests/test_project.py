"""No third-party dependencies. All temporary progress lives outside the project."""
from pathlib import Path
from http.client import HTTPConnection
import json
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from build import read_groups, safe_json, validate_group, CATEGORIES
from progress import Progress
from serve import server, private_ipv4
import words


class Catalog(unittest.TestCase):
    def test_group_checks(self):
        groups, first = read_groups()
        keys = [w["word"] for g in groups for w in g["words"]]
        self.assertGreater(len(keys), 0)
        self.assertEqual(len(set(keys)), len(keys))
        self.assertTrue(set(first).issubset(keys))
        sample = groups[0]
        with self.assertRaises(ValueError):
            validate_group(sample, sample["category"], set(), set(keys))

    def test_script_safety(self):
        text = "</script><strong>book</strong>"
        self.assertNotIn("<", safe_json(text))
        self.assertEqual(json.loads(safe_json(text)), text)

    def test_preview_and_remove(self):
        with tempfile.TemporaryDirectory() as td:
            data = Path(td) / "data"
            original = next(g for g in read_groups()[0] if len(g["words"]) >= 3)
            category = next(k for k, v in CATEGORIES.items() if v == original["category"])
            p = data / category / "example.json"
            p.parent.mkdir(parents=True)
            p.write_text(json.dumps(original))
            key = original["words"][0]["word"]
            file = Path(td) / "new.json"
            file.write_text(json.dumps(original["words"][0]))
            with patch.object(words, "ROOT", Path(td)), patch.object(words, "DATA", data):
                def run(*args):
                    with patch.object(sys, "argv", ["words.py", *args]):
                        words.main()
                run("remove", key)
                self.assertEqual(json.loads(p.read_text()), original)
                run("remove", key, "--apply")
                self.assertEqual(len(json.loads(p.read_text(encoding="utf8"))["words"]), len(original["words"])-1)
                run("add", original["id"], str(file), "--apply")
                self.assertEqual(words.find(key)[2],original["words"][0])


class LocalServer(unittest.TestCase):
    def test_addresses(self):
        self.assertTrue(private_ipv4("192.168.1.25"))
        for ip in ("0.0.0.0", "8.8.8.8", "127.0.0.1", "172.32.0.2"):
            self.assertFalse(private_ipv4(ip))

    def test_sharing(self):
        with tempfile.TemporaryDirectory() as directory:
            srv = server("127.0.0.1", 0, "lan", Path(directory))
            threading.Thread(target=srv.serve_forever, daemon=True).start()
            try:
                def request(path, data=None, bad_origin=False):
                    with_connection = HTTPConnection(srv.host_port, timeout=6)
                    headers = {"Content-Type": "application/json",
                               "Origin": "http://" + ("example.invalid" if bad_origin else srv.host_port)}
                    with_connection.request("GET" if data is None else "POST", path,
                                            None if data is None else json.dumps(data), headers)
                    reply = with_connection.getresponse()
                    out = reply.status, reply.read()
                    with_connection.close()
                    return out

                self.assertEqual(request("/")[0], 200)
                self.assertEqual(request("/../local-data/progress.json")[0], 404)
                self.assertEqual(request("/tools/serve.py")[0], 404)
                self.assertEqual(request("/progress", {}, True)[0], 403)
                word = sorted(srv.db.words)[0]
                self.assertEqual(request("/progress", {word: {"stage": 8}})[0], 400)
                d = dict(status="learning", first=5, updated=10, reviews=1, stage=0, due=50)
                self.assertEqual(request("/progress", {word:d})[0], 200)
                request("/progress", {word:dict(d, status="seen", updated=11, due=0)})
                self.assertEqual(json.loads(request("/progress")[1])["records"][word], d)
                backup = Progress(Path(directory)/"progress.json", {word}).snapshot()
                self.assertEqual(backup[word], d)
            finally:
                srv.shutdown()
                srv.server_close()


if __name__ == "__main__":
    unittest.main()

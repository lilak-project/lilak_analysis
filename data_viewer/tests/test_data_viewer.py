"""data_viewer: byte ranges of an allowed .root, and nothing else.

    service_manager/.venv/bin/python lilak_analysis/data_viewer/tests/test_data_viewer.py
"""
import importlib.util
import os
import tempfile
import time
import unittest
from pathlib import Path

TMP = Path(tempfile.mkdtemp()).resolve()   # /var → /private/var on macOS: in_roots compares real paths
os.environ["PORTAL_SECRET_KEY"] = "test-secret"
os.environ["PORTAL_DATA_ROOT"] = str(TMP / "data")
os.environ["ROOT_VIEW_DATA_DIR"] = str(TMP / "store")
os.environ["ROOT_VIEW_DIST_DIR"] = str(TMP / "dist")
os.environ.pop("PORTAL_PORT", None)          # no portal: every path counts as approved, the roots decide

from fastapi.testclient import TestClient    # noqa: E402
from jose import jwt                         # noqa: E402


def auth(role="manager"):
    claims = {"sub": "1", "username": "kim", "email": "kim@x", "role": role, "portal": True, "exp": time.time() + 600}
    return {"Authorization": f"Bearer {jwt.encode(claims, 'test-secret', algorithm='HS256')}"}


class RootView(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        (TMP / "data" / "_portal").mkdir(parents=True)
        (TMP / "data" / "_portal" / "secret.key").write_text("test-secret")
        (TMP / "dist").mkdir()
        (TMP / "dist" / "index.html").write_text("<html></html>")
        cls.files = TMP / "files"
        cls.files.mkdir()
        cls.body = bytes(range(256)) * 40                     # 10240 bytes
        (cls.files / "a.root").write_bytes(cls.body)
        (cls.files / "a.txt").write_text("not root")
        (TMP / "out.root").write_bytes(b"secret")
        (cls.files / "link.root").symlink_to(TMP / "out.root")
        spec = importlib.util.spec_from_file_location(
            "data_viewer_main", Path(__file__).parents[1] / "backend" / "main.py")
        m = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(m)
        d = m.DOC.read()
        d["settings"] = {"roots": [str(cls.files)]}
        m.DOC.write(d)
        cls.c = TestClient(m.app)

    def get(self, name, rng=None, role="manager"):
        h = auth(role)
        if rng:
            h["Range"] = rng
        return self.c.get("/api/root", params={"path": str(name)}, headers=h)

    def test_info(self):
        r = self.c.get("/api/root/info", params={"path": str(self.files / "a.root")}, headers=auth())
        self.assertEqual(r.json()["size"], len(self.body))

    def test_one_range(self):
        r = self.get(self.files / "a.root", "bytes=100-199")
        self.assertEqual(r.status_code, 206)
        self.assertEqual(r.headers["content-range"], f"bytes 100-199/{len(self.body)}")
        self.assertEqual(r.content, self.body[100:200])

    def test_several_ranges_multipart(self):
        r = self.get(self.files / "a.root", "bytes=5000-5009,0-3")
        self.assertEqual(r.status_code, 206)
        self.assertTrue(r.headers["content-type"].startswith("multipart/byteranges; boundary="))
        # each part carries its own Content-Range (sorted by the server), the bytes after a blank line
        parts = {}
        for chunk in r.content.split(b"--" + r.headers["content-type"].split("boundary=")[1].encode())[1:-1]:
            head, _, data = chunk.partition(b"\r\n\r\n")
            rng = [ln for ln in head.decode().split("\r\n") if ln.lower().startswith("content-range")][0]
            a = int(rng.split(" ")[-1].split("-")[0])
            parts[a] = data[:-2]                              # the part's trailing CRLF
        self.assertEqual(parts, {0: self.body[0:4], 5000: self.body[5000:5010]})

    def test_refused(self):
        self.assertEqual(self.get(TMP / "out.root").status_code, 403)                # outside the roots
        self.assertEqual(self.get(self.files / "link.root").status_code, 403)        # a link leading out
        self.assertEqual(self.get(self.files / "../out.root").status_code, 403)      # climbing out
        self.assertEqual(self.get(self.files / "a.txt").status_code, 400)            # not a .root
        self.assertEqual(self.get(self.files / "none.root").status_code, 404)
        self.assertEqual(self.get(self.files / "a.root", role="user").status_code, 403)   # a host read: a manager's
        self.assertEqual(self.c.get("/api/root", params={"path": str(self.files / "a.root")}).status_code, 401)


    def test_templates(self):
        # Viewer templates: kept by name, a bad name or no layout refused, a person who is no manager kept out.
        put = lambda n, b, role="manager": self.c.put(f"/api/templates/{n}", json=b, headers=auth(role))
        r = put("atomx", {"layout": {"grid": {}, "panels": {}}})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertIn(put("Bad Name", {"layout": {}}).status_code, (400, 404))
        self.assertEqual(put("x", {"layout": "no"}).status_code, 400)
        self.assertEqual(put("y", {"layout": {}}, role="user").status_code, 403)
        self.assertIn("atomx", self.c.get("/api/templates", headers=auth()).json())


if __name__ == "__main__":
    unittest.main()


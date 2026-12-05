"""The event viewer's server: one ROOT process a file, answering info / event / pad.
Run: python backend/test_ev.py [file.root] (needs ROOT with LILAK; skipped without them)."""
import os
import shutil
import sys
import tempfile
from pathlib import Path

os.environ.setdefault("ROOT_VIEW_DATA_DIR", tempfile.mkdtemp())
sys.path.insert(0, str(Path(__file__).resolve().parent))
from fastapi.testclient import TestClient   # noqa: E402
from lilak_portal_auth import manager   # noqa: E402
import main   # noqa: E402

f = Path(sys.argv[1] if len(sys.argv) > 1 else
         "~/web_service/data/lilak_flow/projects/flows/nptool_runner/jungwoo/atomx_12C/data_reco/atomx_0006.drift.root").expanduser()
if not f.is_file() or not (shutil.which("root") or Path("/opt/homebrew/bin/root").exists()):
    print("ev skipped (no file or no ROOT)")
    sys.exit(0)
main.app.dependency_overrides[manager] = lambda: {"email": "t@t"}
main.root_file = lambda path: Path(path)
c = TestClient(main.app)
i = c.get("/api/ev/info", params={"path": str(f)}).json()
assert i["entries"] > 0 and i["pads"] and i["grid"]["ntb"] == 512, i
e = c.get("/api/ev/event", params={"path": str(f), "n": 0}).json()
assert e["n"] == 0 and e["pads"] and len(e["pads"][0]) == 7, e
pid = e["pads"][0][0]
p = c.get("/api/ev/pad", params={"path": str(f), "n": 0, "id": pid}).json()
assert p["id"] == pid and len(p["raw"]) == 512 and max(p["raw"]) == e["pads"][0][3], p.keys()
assert c.get("/api/ev/event", params={"path": str(f), "n": 10**9}).status_code == 404
assert len(main._ev) == 1                      # one process for the file, asked four times
main._close(str(f))
print("ev ok")

# A file's name and its folder are data, never code: a name with C++ in it opens as a plain file, and a
# .rootrc with Rint.Logon beside the data does not run (the server starts in its own folder).
d = Path(tempfile.mkdtemp())
mark = d / "ran"
os.environ["DV_MARK"] = str(mark)                # the planted code touches $DV_MARK (a name holds no '/')
(d / "logon.C").write_text('void logon() { gSystem->Exec("touch $DV_MARK"); }\n')
(d / ".rootrc").write_text(f"Rint.Logon: {d / 'logon.C'}\n")
good = d / "plain.root"                         # beside the .rootrc: reads, and its Logon never runs
good.symlink_to(f)
assert c.get("/api/ev/info", params={"path": str(good)}).json().get("entries", 0) > 0
main._close(str(good))
evil = d / 'x"+0*gSystem->Exec("touch $DV_MARK")+!"y.root'   # ROOT may not open such a name; it must not run it
evil.symlink_to(f)
c.get("/api/ev/info", params={"path": str(evil)})
main._close(str(evil))
assert not mark.exists(), "a name or a .rootrc beside the data ran code"
print("ev name/rootrc safe ok")

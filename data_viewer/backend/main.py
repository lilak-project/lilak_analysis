"""data_viewer backend — ROOT files on the host, read in the browser by JSROOT; LILAK events.

The page is NEON (src-lilak/DataViewer.jsx; lilak_analysis since 2026-12-04, before that a rack
service in lilak_rack). The rack store stays as storage only: settings.roots (the folders it may
read). Files are picked in the NEON FileDialog (/api/files, lilak_daq.files): Recent and Favorites
per person under DATA/files; the rack list's `files` is the old recent, kept, no longer written.

The server never opens a .root itself (no ROOT, no PyROOT): it hands out byte ranges and
JSROOT in the page reads keys, histograms and trees from them, LILAK classes included
(the streamers are in the file).

    GET /api/root/info?path=   {path, name, size, mtime}
    GET /api/root?path=        the file; `Range: bytes=a-b[,c-d…]` → 206, several → multipart/byteranges
    GET /api/ev/info?path=     the event viewer: entries, branches, the pad plane's grid
    GET /api/ev/event?path=&n= one event's pads with a signal: [[id, z, x, max, tb, sum, nsim], …]
    GET /api/ev/pad?path=&n=&id=  one pad's buffers (raw, shaped) and its MC hits

The event viewer is the one place this service runs ROOT: event_server.C, one process a file
(LILAK's classes, as LILAK wrote them), kept while it is used and closed after EV_IDLE seconds.

Where: the browsing tab's folders (settings.roots ∩ what the portal approved), checked by
rackstore.browse.in_roots on every request. A host read, so a portal manager's, like browsing.
"""
import json
import os
import re
import shutil
import subprocess
import threading
import time
from pathlib import Path

from fastapi import Body, Depends, FastAPI, HTTPException
from fastapi.responses import FileResponse
from lilak_portal_auth import manager

from lilak_daq.files import make_router
from rackstore.browse import in_roots, mount_browse, roots as approved_roots
from rackstore.lang import say
from rackstore.store import Document, mount_spa

DATA = Path(os.environ.get("ROOT_VIEW_DATA_DIR", "./data"))
PROJECT = os.environ.get("PORTAL_PROJECT", "")
DIST = Path(os.environ.get("ROOT_VIEW_DIST_DIR", "./dist"))
WHY = "ROOT 파일 보기 (.root를 브라우저 JSROOT로 읽기) / reading .root files in the browser"

DOC = Document(DATA / "data.json", keys=("files", "settings"), keep_days=30)

app = FastAPI(title="data_viewer")
DOC.mount(app, project=PROJECT)
mount_browse(app, DOC, why=WHY)
# The NEON FileDialog's server (lilak_daq.files): the folders as set and approved by the portal,
# each person's Recent and Favorites under DATA/files.
app.include_router(make_router(roots=lambda: [str(r) for r in approved_roots(DOC, WHY)], store=DATA / "files"))


# Viewer templates: an Event mode arrangement kept under a name (atomx, …), so another service can open a
# file in its detector's pictures (lilak flow: `#open=event@atomx:<file>`). Shared by everyone here.
TPL_NAME = re.compile(r"[a-z0-9_-]{1,40}")


@app.get("/api/templates")
def get_templates(_: dict = Depends(manager)) -> dict:
    return (DOC.read().get("settings") or {}).get("templates") or {}


@app.put("/api/templates/{name}")
def put_template(name: str, body: dict = Body(...), me: dict = Depends(manager)) -> dict:
    layout = body.get("layout")
    if not TPL_NAME.fullmatch(name) or not isinstance(layout, dict) or len(json.dumps(layout)) > 200_000:
        raise HTTPException(400, say("템플릿 이름은 소문자·숫자·_-, 배치는 한 개입니다.", "A template is a lowercase name and one layout."))
    with DOC.lock:
        cur = DOC.read()
        settings = dict(cur.get("settings") or {})
        settings["templates"] = {**(settings.get("templates") or {}), name: layout}
        DOC.write({**cur, "settings": settings}, me.get("email") or me.get("username") or "", replaces=cur)
    return settings["templates"]


def root_file(path: str) -> Path:
    """An allowed, existing .root file — or the reason it is not."""
    q = in_roots(DOC, path, WHY)
    if q.suffix.lower() != ".root":
        raise HTTPException(400, say(f".root 파일만 열 수 있습니다: {q.name}", f"Only .root files open here: {q.name}"))
    if not q.is_file():
        raise HTTPException(404, say(f"파일이 없습니다: {q}", f"No such file: {q}"))
    return q


@app.get("/api/root/info")
def info(path: str, _: dict = Depends(manager)) -> dict:
    q = root_file(path)
    st = q.stat()
    return {"path": str(q), "name": q.name, "size": st.st_size, "mtime": st.st_mtime}


@app.get("/api/root")
def read(path: str, _: dict = Depends(manager)):
    # Starlette answers Range itself: one range → 206, several → multipart/byteranges
    # (sorted and merged, so the page finds each block by its Content-Range, not its order).
    return FileResponse(root_file(path), media_type="application/octet-stream")


# ── the event viewer: a ROOT process a file ──────────────────────────────────────────────
SERVER_C = Path(__file__).resolve().parent / "event_server.C"
EV_IDLE = 600                    # seconds a file's process stays without being asked
EV_MAX = 4                       # files open at once; the least recently asked goes first
SECRET_RX = re.compile(r"^PORTAL_|KEY|SECRET|TOKEN|PASSWORD|PASSWD|CREDENTIAL", re.IGNORECASE)
_ev: dict = {}                   # path → {proc, lock, used}
_ev_lock = threading.Lock()


def _root_cmd() -> list:
    """root as a run here finds it: on this service's PATH, else a login shell's (as lilak flow)."""
    if shutil.which("root"):
        return ["root"]
    try:
        found = subprocess.run(["/bin/zsh", "-lc", "command -v root"], capture_output=True, text=True, timeout=15).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        found = ""
    if not found:
        raise HTTPException(503, say("ROOT를 찾지 못했습니다.", "ROOT is not found on this host."))
    return [found]


def _close(path: str) -> None:
    s = _ev.pop(path, None)
    if s:
        try:
            s["proc"].stdin.write("quit\n")
            s["proc"].stdin.flush()
            s["proc"].wait(timeout=5)
        except Exception:
            s["proc"].kill()


def _session(q: Path) -> dict:
    """The file's ROOT process, started when first asked; idle and surplus ones closed."""
    key = str(q)
    with _ev_lock:
        now = time.time()
        for k in [k for k, s in _ev.items() if now - s["used"] > EV_IDLE or s["proc"].poll() is not None]:
            _close(k)
        s = _ev.get(key)
        if s is None:
            while len(_ev) >= EV_MAX:
                _close(min(_ev, key=lambda k: _ev[k]["used"]))
            # The path goes in the environment, not into the C++ call (a file's name is never code), and
            # ROOT starts in this service's folder, not the data's (no .rootrc / Rint.Logon of theirs runs).
            env = {k: v for k, v in os.environ.items() if not SECRET_RX.search(k)} | {"DV_FILE": key}
            proc = subprocess.Popen([*_root_cmd(), "-l", "-b", "-q", str(SERVER_C)], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                    stderr=subprocess.DEVNULL, text=True, bufsize=1, env=env, cwd=str(SERVER_C.parent))
            s = _ev[key] = {"proc": proc, "lock": threading.Lock(), "used": now}
            first = _answer(s, None)                 # {"ready": true}, or why the file could not be read
            if first.get("error"):
                _close(key)
                raise HTTPException(400, first["error"])
        s["used"] = now
        return s


def _answer(s: dict, cmd) -> dict:
    """Send a command (None: only read) and take the next `@@ ` line."""
    p = s["proc"]
    with s["lock"]:
        if cmd is not None:
            p.stdin.write(cmd + "\n")
            p.stdin.flush()
        while True:
            line = p.stdout.readline()
            if not line:
                raise HTTPException(500, say("이벤트 서버가 멈췄습니다.", "The event server stopped."))
            if line.startswith("@@ "):
                return json.loads(line[3:])


def _ask(path: str, cmd: str) -> dict:
    q = root_file(path)
    got = _answer(_session(q), cmd)
    if got.get("error"):
        raise HTTPException(404, got["error"])
    return got


@app.get("/api/ev/info")
def ev_info(path: str, _: dict = Depends(manager)) -> dict:
    return _ask(path, "info")


@app.get("/api/ev/event")
def ev_event(path: str, n: int, _: dict = Depends(manager)) -> dict:
    return _ask(path, f"event {int(n)}")


@app.get("/api/ev/pad")
def ev_pad(path: str, n: int, id: int, _: dict = Depends(manager)) -> dict:
    return _ask(path, f"pad {int(n)} {int(id)}")


# Must stay last: the catch-all would shadow /api/*.
mount_spa(app, DIST, name="data_viewer")

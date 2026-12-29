"""si_mapping backend — silicon-detector mappings, one shared document per portal project.

Besides the rack document:

    POST /api/new {name?, files?: {file name: text}, dir?, detector?}   a mapping made: empty (LILAK's
         default tables), from a mapping folder's texts, from one of /api/found's folders, or from the
         text of an nptool .detector file (its X6 on their faces, with their CsI) → {id, name}
    POST /api/build {mapping}    what it works out to (simapping.build); nothing is stored
    GET  /api/zip?id=            its folder, mapping_<name>/, as a zip
    GET  /api/found              the mapping folders under $LILAK_PATH (read only; once the portal's manager
         has approved that path for this service: lilak_portal_auth.reach)
"""
import copy
import io
import os
import uuid
import zipfile
from datetime import datetime, timezone
from pathlib import Path

from fastapi import Body, Depends, FastAPI, HTTPException, Response
from lilak_portal_auth import reach, signed_in

import simapping
from rackstore.lang import mount_lang, say
from rackstore.store import Document, mount_spa

DATA = Path(os.environ.get("SI_MAPPING_DATA_DIR", "./data"))
DIST = Path(os.environ.get("SI_MAPPING_DIST_DIR", "./dist"))
LILAK_PATH = Path(os.environ.get("LILAK_PATH") or Path.home() / "Research" / "lilak").expanduser()
LILAK_WHY = "LILAK 소스 폴더: 매핑 폴더(si_mapping.conf) 찾기와 가져오기, 읽기만"
FILE_CAP = 4 * 1024 * 1024
SKIP = {"build", "node_modules", "data"}       # nothing of a mapping's in these, and they are big

DOC = Document(DATA / "data.json", keys=("mappings", "settings"), keep_days=30)
app = FastAPI(title="si_mapping")
mount_lang(app)
DOC.mount(app, project=os.environ.get("PORTAL_PROJECT", ""))


def _found() -> list:
    if not reach(LILAK_PATH, LILAK_WHY):       # not require_reach: it names the host's path, and anyone signed in asks here
        raise HTTPException(403, say(
            "$LILAK_PATH 폴더는 아직 포털에서 승인되지 않았습니다. 매니저가 계정 메뉴의 '바깥 경로'에서 승인하면 쓸 수 있습니다.",
            "The $LILAK_PATH folder is not approved by the portal yet. A manager can approve it under Outside paths in the account menu."))
    out = []
    for root, dirs, files in os.walk(LILAK_PATH):
        if "si_mapping.conf" in files:
            out.append(str(Path(root).relative_to(LILAK_PATH)))
        depth = len(Path(root).relative_to(LILAK_PATH).parts)
        dirs[:] = [d for d in sorted(dirs) if depth < 5 and d not in SKIP and not d.startswith(".")]
    return sorted(out)


@app.get("/api/found")
def found(_: dict = Depends(signed_in)) -> dict:
    return {"root": "$LILAK_PATH", "dirs": _found()}


def _texts(folder: Path) -> dict:
    return {p.name: p.read_text(encoding="utf-8", errors="replace") for p in folder.iterdir()
            if p.is_file() and (p.suffix in (".conf", ".par") or p.name == "detector_mapping.txt") and p.stat().st_size <= FILE_CAP}


@app.post("/api/new")
def new(body: dict = Body(...), me: dict = Depends(signed_in)) -> dict:
    files, where = body.get("files"), str(body.get("dir") or "")
    if where:
        if where not in _found():              # only a folder the list gave: never a path of the caller's
            raise HTTPException(404, "그 매핑 폴더가 없습니다.")
        files = _texts(LILAK_PATH / where)
    if files:
        if not isinstance(files, dict) or not all(isinstance(v, str) and len(v) <= FILE_CAP for v in files.values()):
            raise HTTPException(400, "파일을 읽을 수 없습니다.")
        try:
            rec = simapping.from_files(files)
        except (ValueError, KeyError, TypeError, IndexError, AttributeError, OverflowError) as e:
            raise HTTPException(400, f"매핑 폴더로 읽을 수 없습니다 (si_mapping.conf를 확인하세요): {e}")
        rec["origin"] = where or str(body.get("name") or "")
    elif body.get("detector"):
        text = body["detector"]
        if not isinstance(text, str) or len(text) > FILE_CAP:
            raise HTTPException(400, "파일을 읽을 수 없습니다.")
        name = str(body.get("name") or "mapping")
        try:
            rec = {**simapping.from_detector(text, name.removesuffix(".detector")), "origin": name}
        except ValueError as e:
            raise HTTPException(400, f"nptool .detector 파일로 읽을 수 없습니다: {e}")
    else:
        rec = simapping.blank(str(body.get("name") or "mapping"))
    who = me.get("email") or me.get("username") or ""
    now = datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
    rec = {"id": str(uuid.uuid4()), "createdAt": now, "updatedAt": now, "tags": [], "note": "", **rec}
    with DOC.lock:
        cur = DOC.read()
        doc = copy.deepcopy(cur)
        doc["mappings"] = [rec] + list(doc.get("mappings") or [])
        DOC.write(doc, who, replaces=cur)
    return {"id": rec["id"], "name": rec["name"], "placed": bool(rec.get("placed"))}


def _build(rec: dict) -> dict:
    try:
        return simapping.build(rec)
    except (ValueError, KeyError, TypeError, OverflowError) as e:     # a cell that is no number, or far too big: said, not a 500
        raise HTTPException(400, f"숫자가 아니거나 너무 큰 값이 있습니다: {e}")


@app.post("/api/build")
def build(body: dict = Body(...), _: dict = Depends(signed_in)) -> dict:
    return _build(body.get("mapping") or {})


@app.get("/api/zip")
def as_zip(id: str, _: dict = Depends(signed_in)) -> Response:
    rec = next((r for r in DOC.read().get("mappings") or [] if str(r.get("id")) == id), None)
    if rec is None:
        raise HTTPException(404, "그 매핑이 없습니다.")
    files = _build(rec)["files"]
    if not files:
        raise HTTPException(409, "고칠 곳이 남아 있어 내보낼 수 없습니다.")
    folder = f"mapping_{simapping.safe_experiment_name(rec.get('name'))}"
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name, text in files.items():
            z.writestr(f"{folder}/{name}", text)
    return Response(buf.getvalue(), media_type="application/zip")


# Must stay last: the catch-all would shadow /api/*.
mount_spa(app, DIST, name="si_mapping", idle=True)

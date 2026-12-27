"""nptool_runner backend — nptool runs as the projects' own run scripts start them.

A project (a folder under the projects root, e.g. nptool_cens/Projects/nptool_atomx/atomx_34Ar)
starts every run with one of its scripts (flat_…sh, batch_…sh), which ask ../common/run_manager.py
for a run number and seed, keep the inputs in data/run_configs/run_NNNN/, write a line in
<project>_runs.tsv and run npsimulation. This service only ever runs those scripts — never
npsimulation itself — so a run started here is recorded and kept exactly as one started by hand.

The items are the scripts (found on each load; what a script cannot say about itself, tags and a
note, is kept by id). The detector and reaction files a script names can be edited here: the run
keeps its own copy, so a change only reaches the runs that start after it.
"""
import json
import os
import re
import shlex
import signal
import subprocess
from datetime import datetime, timezone
from pathlib import Path

from fastapi import Body, Depends, FastAPI, HTTPException
from fastapi.responses import JSONResponse
from lilak_portal_auth import manager, reach_status, require_reach
from rackstore.store import Document, mount_spa
from rackstore.lang import mount_lang, say

DATA = Path(os.environ.get("NPTOOL_RUNNER_DATA_DIR", "./data"))
PROJECT = os.environ.get("PORTAL_PROJECT", "")
DIST = Path(os.environ.get("NPTOOL_RUNNER_DIST_DIR", "./dist"))
PROJECTS = Path(os.environ.get("NPTOOL_PROJECTS") or Path.home() / "Research" / "nptool_cens" / "Projects").expanduser()
# Sourced before a run, in order (Geant4, then nptool). ':' between them; a missing one is skipped.
_ENV_DEFAULT = ["/usr/local/bin/geant4.sh", str(PROJECTS.parent / "nptool.sh")]
ENV_SCRIPTS = [p for p in (os.environ.get("NPTOOL_ENV").split(":") if os.environ.get("NPTOOL_ENV") else _ENV_DEFAULT) if p]
DEPTH = 3                                  # how deep under the projects root a project may sit
EDITABLE = ("detector", "reaction")
MAX_TEXT = 2_000_000
KEPT = ("tags", "note", "linked")

PROJECTS_WHY = "nptool 프로젝트 폴더: 실행 스크립트 읽기·실행, 검출기·반응 파일 고치기, 런 기록 읽기"
ENV_WHY = "nptool·Geant4 환경 스크립트: 실행 전에 불러오기"

# The manager's command line in a script: `run_manager.py) … run --label X --detector D …`.
RUN_RX = re.compile(r"\brun\s+(--label\s.*)$", re.MULTILINE)
REPLAY_RX = re.compile(r"\breplay\b.*--expected-label\s+(\S+)(?:.*--expected-kind\s+(\S+))?")


def _opt(line: str, name: str) -> str:
    m = re.search(rf"--{name}\s+([^\s)\"']+)", line)     # `--mode handle "$@")`: not the ) after it
    return m.group(1) if m else ""


# A script that runs a setup several ways (run_<name>.sh MODE): one `MODE) run=(--label …);` line per mode.
MODE_RX = re.compile(r"^\s*(batch|flat|viewer|handle)\)\s*run=\((--label[^)]*)\)", re.MULTILINE)
# viewer and handle open Geant4's window or prompt: nothing a service can show, so only from a terminal
SERVICE_MODES = ("batch", "flat")


def _mode(name: str, line: str) -> dict:
    events = _opt(line, "events")
    return {"mode": name, "label": _opt(line, "label"), "kind": "flat" if re.search(r"--flat\b", line) else "sim",
            "events": int(events) if events.isdigit() else None, "runnable": name in SERVICE_MODES,
            "detector": _opt(line, "detector"), "reaction": _opt(line, "reaction")}


def _default(modes: list) -> dict:
    """The mode a script runs in unless told otherwise: flat, else the first that runs here."""
    return next((m for m in modes if m["mode"] == "flat" and m["runnable"]), None) \
        or next((m for m in modes if m["runnable"]), modes[0])


def script_info(p: Path) -> dict | None:
    """What a run script starts, read from its run_manager line(s); None for any other script.
    `modes` lists the ways it runs; `multi` means the mode goes first on its command line."""
    text = p.read_text(encoding="utf-8", errors="replace")
    if "run_manager.py" not in text:
        return None
    modes = [_mode(n, ln) for n, ln in MODE_RX.findall(text)]
    multi = bool(modes)
    if not multi:
        m = RUN_RX.search(text)
        if not m:
            return None
        line = m.group(1)
        mode = _opt(line, "mode") or ("flat" if re.search(r"--flat\b", line) else "batch")
        modes = [_mode(mode, line)]
    first = _default(modes)
    return {"label": first["label"], "detector": first["detector"], "reaction": first["reaction"],
            "mode": first["mode"], "kind": " ".join(m["mode"] for m in modes), "events": first["events"],
            "modes": modes, "multi": multi, "runnable": any(m["runnable"] for m in modes),
            "replay": bool(REPLAY_RX.search(text)) or (multi and "replay" in text)}


def _day(t: float) -> str:
    return datetime.fromtimestamp(t).strftime("%Y-%m-%d %H:%M")


def project_dirs() -> list[Path]:
    """Folders that keep a run ledger (<folder>_runs.tsv) or hold a script calling run_manager.py."""
    base = PROJECTS.resolve()
    out = []
    for folder, dirs, files in os.walk(base):
        d = Path(folder)
        depth = len(d.relative_to(base).parts)
        dirs[:] = sorted(x for x in dirs if not x.startswith(".") and x not in ("data", "talys", "__pycache__", "build")
                         and depth < DEPTH)
        if f"{d.name}_runs.tsv" in files or any(f.endswith(".sh") and "run_manager.py" in _head(d / f) for f in files):
            out.append(d)
    return out


def _head(p: Path) -> str:
    try:
        return p.read_text(encoding="utf-8", errors="replace")[:20000]
    except OSError:
        return ""


def scan() -> list:
    require_reach(PROJECTS, PROJECTS_WHY)
    base = PROJECTS.resolve()
    out = []
    for d in project_dirs():
        for p in sorted(d.glob("*.sh")):
            if p.is_symlink():
                continue
            info = script_info(p)
            if not info or not info["multi"]:     # only run_<name>.sh MODE: one script for every way of running
                continue
            rel = p.relative_to(base).as_posix()
            out.append({"id": rel, "name": p.stem, "project": d.relative_to(base).as_posix(), "path": str(p),
                        "updated": _day(p.stat().st_mtime), **info})
    return out


def script_path(item_id: str) -> Path:
    """The script an id (its path under the projects root) names; refuses anything else."""
    require_reach(PROJECTS, PROJECTS_WHY)
    base = PROJECTS.resolve()
    p = (base / str(item_id)).resolve()
    if base not in p.parents or p.suffix != ".sh" or not p.is_file():
        raise HTTPException(404, say("모르는 스크립트입니다.", "Unknown script."))
    if p.parent not in project_dirs() or not (script_info(p) or {}).get("multi"):
        raise HTTPException(400, say("run_<이름>.sh MODE 꼴(방식마다 한 줄, run_manager.py로 시작)의 스크립트만 다룹니다.", "Only run_<name>.sh MODE scripts (a line a mode, started through run_manager.py) are handled here."))
    return p


def project_path(rel: str) -> Path:
    require_reach(PROJECTS, PROJECTS_WHY)
    base = PROJECTS.resolve()
    d = (base / str(rel)).resolve()
    if d not in project_dirs():
        raise HTTPException(404, say("모르는 프로젝트입니다.", "Unknown project."))
    return d


def input_path(item_id: str, which: str) -> Path:
    """The detector or reaction file a script names, inside its project folder."""
    if which not in EDITABLE:
        raise HTTPException(400, say("detector나 reaction만 됩니다.", "Only detector or reaction."))
    s = script_path(item_id)
    rel = script_info(s)[which]
    d = s.parent.resolve()
    p = (d / rel).resolve()
    if not rel or d not in p.parents or "data" in p.relative_to(d).parts:
        raise HTTPException(400, say(f"프로젝트 폴더 안의 파일이 아닙니다: {rel}", f"Not a file in the project folder: {rel}"))
    return p


DOC = Document(DATA / "data.json", keys=("kept", "settings"), keep_days=30)
app = FastAPI(title="nptool_runner")
DOC.mount(app, project=PROJECT)
mount_lang(app)


def items() -> dict:
    doc = DOC.read()
    kept = {r.get("id"): r for r in doc.get("kept") or []}
    scripts = [{**s, **{k: kept.get(s["id"], {}).get(k) or ("" if k == "note" else []) for k in KEPT}} for s in scan()]
    return {"scripts": scripts, "settings": doc.get("settings") or {}, "version": doc.get("version"),
            "root": str(PROJECTS)}


@app.get("/api/np/items")
def get_items(_: dict = Depends(manager)) -> dict:
    return items()


@app.put("/api/np/items")
def put_items(body: dict = Body(...), me: dict = Depends(manager)):
    """Keep what the page changed about the scripts: {version, scripts: [{id, tags, note}]}."""
    cur = DOC.read()
    if body.get("version") != cur.get("version"):
        return JSONResponse(status_code=409, content=items())
    known = {s["id"] for s in scan()}
    kept = {r.get("id"): r for r in cur.get("kept") or []}
    for s in body.get("scripts") or []:
        if not isinstance(s, dict) or s.get("id") not in known:
            continue
        rec = {"id": s["id"], "tags": [str(t) for t in s.get("tags") or []], "note": str(s.get("note") or ""),
               # links to other services' records (racklist linked.js); a page from before them sends none: kept
               "linked": [{k: str(l.get(k) or "") for k in ("svc", "proj", "id", "label")}
                          for l in s.get("linked", (kept.get(s["id"]) or {}).get("linked")) or []
                          if isinstance(l, dict) and l.get("svc") and l.get("id")]}
        if rec["tags"] or rec["note"] or rec["linked"]:
            kept[rec["id"]] = rec
        else:
            kept.pop(rec["id"], None)
    settings = dict(cur.get("settings") or {})
    if isinstance(body.get("record_favs"), list):          # the starred run records: project folders that keep one
        have = {d.relative_to(PROJECTS.resolve()).as_posix() for d in project_dirs()}
        settings["record_favs"] = sorted({str(p) for p in body["record_favs"] if str(p) in have})
    DOC.write({**cur, "kept": list(kept.values()), "settings": settings}, me.get("email") or me.get("username") or "", replaces=cur)
    return items()


def _version(p: Path) -> str:
    return str(p.stat().st_mtime_ns)


def _file(p: Path) -> dict:
    return {"path": str(p), "name": p.name, "text": p.read_text(encoding="utf-8", errors="replace"), "version": _version(p)}


@app.get("/api/np/file")
def get_file(id: str, which: str, _: dict = Depends(manager)) -> dict:
    p = input_path(id, which)
    if not p.is_file():
        raise HTTPException(404, say(f"파일이 없습니다: {p.name}", f"No such file: {p.name}"))
    return _file(p)


@app.put("/api/np/file")
def put_file(body: dict = Body(...), _: dict = Depends(manager)):
    """Save {id, which, version, text}; 409 with the file as it is now if it changed since `version`.
    The text before goes to this service's own backups (the project folder gets nothing new)."""
    p = input_path(str(body.get("id") or ""), str(body.get("which") or ""))
    text = body.get("text")
    if not isinstance(text, str) or len(text) > MAX_TEXT:
        raise HTTPException(400, say("text가 필요합니다.", "text is needed."))
    if str(body.get("version")) != _version(p):
        return JSONResponse(status_code=409, content=_file(p))
    old = p.read_text(encoding="utf-8", errors="replace")
    if text != old:
        keep = DATA / "backups" / p.relative_to(PROJECTS.resolve()).parent
        keep.mkdir(parents=True, exist_ok=True)
        (keep / f"{p.name}.{datetime.now().strftime('%Y%m%d-%H%M%S')}").write_text(old, encoding="utf-8")
        tmp = p.with_name(f".{p.name}.saving")
        tmp.write_text(text, encoding="utf-8")
        tmp.replace(p)
    return _file(p)


# ── runs ─────────────────────────────────────────────────────────────────────────────
RUNS = DATA / "runs"
_procs: dict = {}                          # rid → Popen, while this process lives


def _meta(rid: str) -> dict:
    try:
        return json.loads((RUNS / f"{rid}.json").read_text())
    except (OSError, ValueError):
        return {}


@app.post("/api/np/exec")
def exec_start(body: dict = Body(...), me: dict = Depends(manager)) -> dict:
    """Start a script: {id, events?, seed?} for a new run, {id, replay: N} to run run N again.
    Its arguments are only the ones the script itself takes."""
    s = script_path(str(body.get("id") or ""))
    info = script_info(s)
    want = str(body.get("mode") or "")
    mode = next((m for m in info["modes"] if m["mode"] == want), None) if want else \
        _default(info["modes"])
    if not mode:
        raise HTTPException(400, say(f"이 스크립트에 없는 방식입니다: {want}", f"This script has no mode {want}."))
    if not mode["runnable"]:
        raise HTTPException(400, say("viewer·handle은 Geant4 창이나 프롬프트가 필요해 여기서 돌릴 수 없습니다. 터미널에서 실행하세요.",
                                     "viewer and handle need Geant4's window or prompt: run them from a terminal."))
    args: list = [mode["mode"]] if info["multi"] else []
    if body.get("replay") not in (None, ""):
        if not info["replay"]:
            raise HTTPException(400, say("이 스크립트는 replay를 받지 않습니다.", "This script takes no replay."))
        args += ["--replay", "--run", str(_int(body["replay"], "run"))]
    else:
        if body.get("events") not in (None, ""):
            n = _int(body["events"], "events")
            if n < 1:
                raise HTTPException(400, say("이벤트 수는 1 이상입니다.", "Events must be 1 or more."))
            args += ["--events", str(n)]
        if body.get("seed") not in (None, ""):
            args += ["--seed", str(_int(body["seed"], "seed"))]
    envs = [e for e in ENV_SCRIPTS if Path(e).is_file()]
    # Asked all at once (each left waiting on the portal's Outside paths), not one per press.
    # A path outside the home folder (/usr/local/bin/geant4.sh) is never asked for: a manager adds it by hand.
    st = {e: reach_status(e, ENV_WHY) for e in envs}
    waiting = [e for e, v in st.items() if v not in ("approved", "outside")]
    outside = [e for e, v in st.items() if v == "outside"]
    if waiting or outside:
        ko = ([f"승인을 기다리는 환경 스크립트: {', '.join(waiting)} — 계정 메뉴의 '바깥 경로'에서 승인하면 실행됩니다."] if waiting else []) + \
             ([f"홈 폴더 밖이라 요청이 저절로 생기지 않는 환경 스크립트: {', '.join(outside)} — 매니저가 '바깥 경로'에서 서비스 nptool_runner에 직접 추가해야 합니다."] if outside else [])
        en = ([f"Environment scripts waiting for approval: {', '.join(waiting)} — approve them under Outside paths in the account menu."] if waiting else []) + \
             ([f"Environment scripts outside the home folder, never asked for by themselves: {', '.join(outside)} — a manager adds them by hand under Outside paths, for the service nptool_runner."] if outside else [])
        raise HTTPException(403, say(" ".join(ko), " ".join(en)))
    rid = datetime.now().strftime("%Y%m%d-%H%M%S-") + os.urandom(3).hex()
    RUNS.mkdir(parents=True, exist_ok=True)
    log, rc = RUNS / f"{rid}.log", RUNS / f"{rid}.rc"
    # The script's own folder, its own file: `set -e` and its `cd "$(dirname "$0")"` work as by hand.
    line = "".join(f". {shlex.quote(e)} >/dev/null 2>&1; " for e in envs)
    line += f"cd {shlex.quote(str(s.parent))} && ./{shlex.quote(s.name)} {' '.join(shlex.quote(a) for a in args)}"
    wrapped = f"( {line} ); echo $? > {shlex.quote(str(rc))}"
    meta = {"rid": rid, "id": body.get("id"), "project": s.parent.relative_to(PROJECTS.resolve()).as_posix(),
            "label": mode["label"], "kind": mode["kind"], "mode": mode["mode"], "args": args, "by": me.get("email") or me.get("username") or "",
            "start": datetime.now(timezone.utc).isoformat(timespec="seconds")}
    (RUNS / f"{rid}.json").write_text(json.dumps(meta))
    # The portal's secrets stay here: the script and its log never see them.
    _procs[rid] = subprocess.Popen(["bash", "-c", wrapped], stdout=log.open("w"), stderr=subprocess.STDOUT,
                                   stdin=subprocess.DEVNULL, start_new_session=True, env=run_env())
    meta["pid"] = _procs[rid].pid
    (RUNS / f"{rid}.json").write_text(json.dumps(meta))
    return {"rid": rid}


SECRET_RX = re.compile(r"^PORTAL_|KEY|SECRET|TOKEN|PASSWORD|PASSWD|CREDENTIAL", re.IGNORECASE)


def run_env(env=None) -> dict:
    """This service's environment without the portal's settings and anything named like a secret."""
    return {k: v for k, v in (os.environ if env is None else env).items() if not SECRET_RX.search(k)}


RUNNO_RX = re.compile(r"^run (\d+), seed (\d+): ", re.MULTILINE)
EVENT_RX = re.compile(r"Event:?\s+(\d+)", re.IGNORECASE)
# NPSimulation's progress line, rewritten in place with \r: " Event: 1200 | Progress:  12.0% | Rate: … | Remain: …"
PROGRESS_RX = re.compile(r"Progress:\s*([\d.]+)%.*?Remain:\s*([^*\x1b\n]*?)\s*(?:\*|$)", re.MULTILINE)   # Linux builds frame it in *******
ANSI_RX = re.compile(r"\x1b\[[0-9;]*[A-Za-z]")


def screen(text: str) -> str:
    """The log as a terminal shows it: colours dropped, a line rewritten with \r only as it ended."""
    return "\n".join(ln.rstrip("\r").split("\r")[-1].rstrip() for ln in ANSI_RX.sub("", text).split("\n"))


def run_state(rid: str, full: bool = True) -> dict:
    m = _meta(rid)
    if not m:
        raise HTTPException(404, say("모르는 실행입니다.", "Unknown run."))
    log, rcf = RUNS / f"{rid}.log", RUNS / f"{rid}.rc"
    text = log.read_text(errors="replace") if log.exists() else ""
    rc = None
    if rcf.exists():
        try:
            rc = int(rcf.read_text().strip() or 1)
        except ValueError:
            rc = 1
    p = _procs.get(rid)
    alive = p is not None and p.poll() is None
    done = rc is not None or (not alive and p is not None)
    if rc is None and not alive and p is None:      # started by a process gone (a restart): still that run?
        done = not _ours(m)
    text = screen(text)
    run = RUNNO_RX.findall(text)
    ev = EVENT_RX.findall(text)
    prog = PROGRESS_RX.findall(text)
    lines = [ln for ln in text.splitlines() if ln.strip()]
    out = lines[-1] if done and rc == 0 and lines and lines[-1].endswith(".root") else ""
    start = datetime.fromisoformat(m["start"])
    end = datetime.fromtimestamp(rcf.stat().st_mtime, timezone.utc) if rcf.exists() else datetime.now(timezone.utc)
    st = {**{k: m.get(k) for k in ("rid", "id", "project", "label", "kind", "mode", "args", "by", "start")},
          "done": done, "returncode": rc, "ok": done and rc == 0, "stopped": bool(m.get("stopped")),
          "run": int(run[-1][0]) if run else None, "seed": int(run[-1][1]) if run else None,
          "events": int(ev[-1]) if ev else None, "output": out,
          "progress": float(prog[-1][0]) if prog else None, "remain": prog[-1][1].strip() if prog else "", "seconds": round((end - start).total_seconds())}
    if full:
        st["tail"] = text[-60000:]
    return st


def _ours(m: dict) -> bool:
    """Is the process numbered in a run's record still that run (started by a runner now gone)?
    A number alone is not enough — after it ends the system gives it to another process — so it
    must lead its own group (start_new_session) and have started when the run did."""
    try:
        pid = int(m.get("pid"))
        if pid <= 1 or os.getpgid(pid) != pid:
            return False
        out = subprocess.run(["ps", "-o", "lstart=", "-p", str(pid)], capture_output=True, text=True, timeout=5).stdout.strip()
        began = datetime.strptime(" ".join(out.split()), "%a %b %d %H:%M:%S %Y").astimezone()
        return abs((began - datetime.fromisoformat(m["start"])).total_seconds()) < 10
    except (TypeError, ValueError, KeyError, OSError, subprocess.SubprocessError):
        return False


@app.get("/api/np/exec/{rid}")
def exec_state(rid: str, _: dict = Depends(manager)) -> dict:
    return run_state(_rid(rid))


@app.post("/api/np/exec/{rid}/stop")
def exec_stop(rid: str, _: dict = Depends(manager)) -> dict:
    """Stop a run: the script and everything it started (npsimulation), as one process group.
    run_manager marks the run failed itself when its npsimulation ends badly."""
    rid = _rid(rid)
    m = _meta(rid)
    st = run_state(rid, full=False)
    if st["done"]:
        return run_state(rid)
    p = _procs.get(rid)
    # Only a process known to be this run: our own handle, else one that passes _ours (never a bare
    # number from a file — after a restart it may be someone else's group; 2026-11-30).
    pid = p.pid if p is not None and p.poll() is None else (int(m["pid"]) if _ours(m) else None)
    if pid is None:
        raise HTTPException(409, say("이 실행의 프로세스를 확인할 수 없어 멈추지 않았습니다.",
                                     "Could not make sure which process is this run: not stopped."))
    try:
        os.killpg(pid, signal.SIGTERM)
    except OSError:
        pass
    if p is not None:
        try:
            p.wait(timeout=10)
        except subprocess.TimeoutExpired:
            pass
    # The wrapper that writes .rc went down with its group: write it here, or the run stays "running".
    rcf = RUNS / f"{rid}.rc"
    if not rcf.exists():
        rcf.write_text(str(128 + signal.SIGTERM))
    m["stopped"] = True
    (RUNS / f"{rid}.json").write_text(json.dumps(m))
    return run_state(rid)


def _int(v, what: str) -> int:
    try:
        return int(str(v).strip())
    except ValueError:
        raise HTTPException(400, say(f"{what}는 정수입니다.", f"{what} is a whole number."))


def _rid(rid: str) -> str:
    if not re.fullmatch(r"\d{8}-\d{6}-[0-9a-f]{6}", str(rid)):
        raise HTTPException(404, say("모르는 실행입니다.", "Unknown run."))
    return rid


@app.get("/api/np/execs")
def exec_list(_: dict = Depends(manager)) -> list:
    """The runs started here, the last first."""
    if not RUNS.is_dir():
        return []
    return [run_state(p.stem, full=False) for p in sorted(RUNS.glob("*.json"), reverse=True)[:300]]


# ── the projects' own records ──────────────────────────────────────────────────────────
def ledger(d: Path) -> list:
    """<project>_runs.tsv, one row a run: its first line's time, its last line's status (and the rest)."""
    f = d / f"{d.name}_runs.tsv"
    if not f.is_file():
        return []
    lines = f.read_text(encoding="utf-8", errors="replace").splitlines()
    if not lines:
        return []
    head = lines[0].split("\t")
    runs: dict = {}
    for ln in lines[1:]:
        row = dict(zip(head, ln.split("\t")))
        if not row.get("run"):
            continue                               # a generator's seed, not a run
        key = (row["run"], row.get("kind", ""))
        first = runs.get(key, {}).get("time_utc") or row.get("time_utc", "")
        runs[key] = {**row, "time_utc": first}
    rel = d.relative_to(PROJECTS.resolve()).as_posix()
    out = []
    for r in runs.values():
        o = (d / r.get("output", "")).resolve() if r.get("output") else None
        out.append({**r, "run": int(r["run"]), "project": rel,
                    "output_path": str(o) if o else "", "exists": bool(o and o.is_file()),
                    "size": o.stat().st_size if o and o.is_file() else None,
                    "config": (d / "data" / "run_configs" / f"run_{int(r['run']):04d}").is_dir()})
    return sorted(out, key=lambda r: r["run"], reverse=True)


@app.get("/api/np/runs")
def get_runs(project: str = "", _: dict = Depends(manager)) -> list:
    require_reach(PROJECTS, PROJECTS_WHY)     # every project too, not only the one asked for
    dirs = [project_path(project)] if project else project_dirs()
    return [r for d in dirs for r in ledger(d)]


@app.get("/api/np/config")
def get_config(project: str, run: int, _: dict = Depends(manager)) -> dict:
    """The inputs run_manager kept for a run (data/run_configs/run_NNNN/): every file, the text ones whole."""
    d = project_path(project)
    c = (d / "data" / "run_configs" / f"run_{int(run):04d}").resolve()
    if not c.is_dir():
        raise HTTPException(404, say("이 런의 보관 설정이 없습니다 (보관 기능 전의 런일 수 있습니다).",
                                     "No kept inputs for this run (it may be older than the keeping)."))
    files = []
    for p in sorted(c.rglob("*")):
        if p.is_file() and not p.is_symlink():
            size = p.stat().st_size
            files.append({"name": p.relative_to(c).as_posix(), "size": size,
                          "text": p.read_text(encoding="utf-8", errors="replace") if size <= 400_000 else None})
    return {"path": str(c), "files": files}


# Must stay last: the catch-all would shadow /api/*.
mount_spa(app, DIST, name="nptool_runner")

"""A run is the project's own script, started as by hand. Run: python backend/test_runner.py"""
import os
import sys
import tempfile
import time
from pathlib import Path

root = Path(tempfile.mkdtemp()).resolve()
proj = root / "Projects" / "set" / "demo"
(proj / "input").mkdir(parents=True)
(proj.parent / "common").mkdir()
(root / "out").mkdir()
(proj / "data").symlink_to(root / "out")
os.environ["NPTOOL_PROJECTS"] = str(root / "Projects")
os.environ["NPTOOL_RUNNER_DATA_DIR"] = tempfile.mkdtemp()
bin_ = root / "bin"
bin_.mkdir()
(root / "env.sh").write_text(f"export PATH={bin_}:$PATH\n")
os.environ["NPTOOL_ENV"] = str(root / "env.sh")
sys.path.insert(0, str(Path(__file__).resolve().parent))

# A run manager standing in for run_manager.py: the next number, a ledger line, the inputs kept, an output.
(proj.parent / "common" / "run_manager.py").write_text('''
import sys, pathlib, time
a = sys.argv[1:]
p = pathlib.Path(".").resolve(); led = p / f"{p.name}_runs.tsv"
rows = led.read_text().splitlines()[1:] if led.exists() else []
n = 1 + max([int(r.split("\\t")[1]) for r in rows] or [0])
if a[0] == "replay":
    n_old = a[a.index("--run") + 1]
ev = a[len(a) - 1 - a[::-1].index("--events") + 1] if "--events" in a else "1"   # the last one wins, as argparse
if not led.exists(): led.write_text("time_utc\\trun\\tlabel\\tkind\\tseed\\tstatus\\toutput\\tdetector\\treaction\\tevents\\tcommand\\n")
out = f"data/{p.name}_{n:04d}.flat.root"
with led.open("a") as f: f.write(f"t\\t{n}\\tL\\tflat\\t7\\treserved\\t{out}\\tinput/d.detector\\tinput/r.reaction\\t{ev}\\t\\n")
(p / "data" / "run_configs" / f"run_{n:04d}" / "input").mkdir(parents=True)
(p / "data" / "run_configs" / f"run_{n:04d}" / "input" / "d.detector").write_text((p / "input/d.detector").read_text())
print(f"run {n:04d}, seed 7: npsimulation ...", file=sys.stderr)
for i in range(3): print(f"Event: {(i+1)*10}", file=sys.stderr); time.sleep(0.2)
if ev == "999": time.sleep(30)
(p / out).write_text("x")
with led.open("a") as f: f.write(f"t\\t{n}\\tL\\tflat\\t7\\tcomplete\\t{out}\\tinput/d.detector\\tinput/r.reaction\\t{ev}\\tnpsimulation\\n")
print(out)
''')
script = '''#!/bin/bash
set -e
cd "$(dirname "$0")"
manager=(python3 ../common/run_manager.py)
if [[ "${1:-}" == "--replay" ]]; then
    shift
    result=$("${manager[@]}" replay --project-output --snapshot --expected-label L --expected-kind flat "$@")
else
    result=$("${manager[@]}" run --label L --detector input/d.detector --reaction input/r.reaction --snapshot --events 100 --record-track --flat "$@")
fi
printf "%s\\n" "$result"
'''
(proj / "flat_demo.sh").write_text(script)
(proj / "viewer_demo.sh").write_text(script.replace("--events 100 --record-track --flat", "--mode viewer"))
(proj / "clean.sh").write_text("rm -f data/*.root\n")
multi = '''#!/bin/bash
set -e
cd "$(dirname "$0")"
manager=(python3 ../common/run_manager.py)
mode="${1:-}"
case "$mode" in
    batch) run=(--label L --detector input/d.detector --reaction input/r.reaction --snapshot --events 100 --record-track); label=L; kind=sim ;;
    flat) run=(--label L --detector input/d.detector --reaction input/r.reaction --snapshot --events 100 --record-track --flat); label=L; kind=flat ;;
    viewer) run=(--label L.viewer --detector input/d.detector --reaction input/r.reaction --snapshot --mode viewer); label=L.viewer; kind=sim ;;
    *) exit 1 ;;
esac
shift
if [[ "${1:-}" == "--replay" ]]; then
    shift
    result=$("${manager[@]}" replay --project-output --snapshot --expected-label "$label" --expected-kind "$kind" "$@")
else
    result=$("${manager[@]}" run "${run[@]}" "$@")
fi
printf "%s\\n" "$result"
'''
(proj / "run_demo.sh").write_text(multi)
for s in ("flat_demo.sh", "viewer_demo.sh", "clean.sh", "run_demo.sh"):
    (proj / s).chmod(0o755)
(proj / "input" / "d.detector").write_text("ATOMX\n  Gas_Pressure = 0.3 bar\n")
(proj / "input" / "r.reaction").write_text("Beam\n  Energy= 120 MeV\n")

from fastapi.testclient import TestClient   # noqa: E402
from lilak_portal_auth import manager   # noqa: E402
import main   # noqa: E402

main.app.dependency_overrides[manager] = lambda: {"email": "t@t"}
c = TestClient(main.app)

# The items: only run_<name>.sh MODE scripts (one for every way of running); the one-mode scripts
# (flat_demo, viewer_demo) and anything else are left out. Unless told, a script runs flat.
items = c.get("/api/np/items").json()["scripts"]
got = {s["name"]: s for s in items}
assert sorted(got) == ["run_demo"], sorted(got)
f = got["run_demo"]
assert (f["project"], f["label"], f["mode"], f["events"], f["runnable"], f["replay"], f["multi"]) == \
    ("set/demo", "L", "flat", 100, True, True, True), f
assert c.post("/api/np/exec", json={"id": "set/demo/flat_demo.sh"}).status_code == 400
assert main.script_info(proj / "viewer_demo.sh")["modes"][0]["mode"] == "viewer"
assert main._opt('run --label L --mode handle "$@")', "mode") == "handle"
print("scan ok")

# Detector and reaction: read and saved in place, only inside the project, with a backup kept here.
r = c.get("/api/np/file", params={"id": f["id"], "which": "detector"}).json()
assert "Gas_Pressure" in r["text"]
assert c.put("/api/np/file", json={"id": f["id"], "which": "detector", "version": "0", "text": "x"}).status_code == 409
s = c.put("/api/np/file", json={"id": f["id"], "which": "detector", "version": r["version"],
                                "text": r["text"].replace("0.3", "0.4")}).json()
assert "0.4" in (proj / "input/d.detector").read_text() and "0.4" in s["text"]
assert list((Path(os.environ["NPTOOL_RUNNER_DATA_DIR"]) / "backups").rglob("d.detector.*"))
assert c.get("/api/np/file", params={"id": f["id"], "which": "project"}).status_code == 400
for bad in ("../x.sh", "set/demo/clean.sh", "set/demo/../../../etc/passwd"):
    assert c.get("/api/np/file", params={"id": bad, "which": "detector"}).status_code in (400, 404), bad
print("files ok")


def wait(rid, t=15):
    for _ in range(t * 10):
        st = c.get(f"/api/np/exec/{rid}").json()
        if st["done"]:
            return st
        time.sleep(0.1)
    raise AssertionError("never ended")


# A run: the script with only its own arguments, the run number and output from what it printed.
rid = c.post("/api/np/exec", json={"id": f["id"], "events": 5}).json()["rid"]
st = wait(rid)
assert st["ok"] and st["run"] == 1 and st["events"] == 30 and st["output"] == "data/demo_0001.flat.root", st
assert c.post("/api/np/exec", json={"id": f["id"], "mode": "viewer"}).status_code == 400
assert c.post("/api/np/exec", json={"id": f["id"], "events": 0}).status_code == 400
assert c.post("/api/np/exec", json={"id": f["id"], "events": "1; rm -rf /"}).status_code in (400, 422, 500)
# A replay gets a new number, as run_manager gives it.
st = wait(c.post("/api/np/exec", json={"id": f["id"], "replay": 1}).json()["rid"])
assert st["ok"] and st["run"] == 2 and st["args"] == ["flat", "--replay", "--run", "1"], st
print("run ok")

# Stop: the script and what it started end together.
rid = c.post("/api/np/exec", json={"id": f["id"], "events": 999}).json()["rid"]
time.sleep(1)
st = c.post(f"/api/np/exec/{rid}/stop").json()
st = wait(rid)
assert st["done"] and not st["ok"] and st["stopped"], st
print("stop ok")
# Stop writes the end itself (the wrapper that would went down with the group): not "running" forever.
assert (main.RUNS / f"{rid}.rc").read_text() == "143"
# A run whose runner is gone (a restart): its number in the file now belongs to another process —
# never killed, and the run is not taken for running.
import subprocess as sp   # noqa: E402
other = sp.Popen(["sleep", "30"], start_new_session=True)
try:
    rid = c.post("/api/np/exec", json={"id": f["id"], "events": 999}).json()["rid"]
    p = main._procs.pop(rid)
    meta = main._meta(rid)
    meta["pid"] = other.pid
    meta["start"] = "2020-01-01T00:00:00+00:00"
    (main.RUNS / f"{rid}.json").write_text(main.json.dumps(meta))
    assert c.get(f"/api/np/exec/{rid}").json()["done"] is True
    assert c.post(f"/api/np/exec/{rid}/stop").status_code in (200, 409)
    assert other.poll() is None, "killed a process that was not the run"
    os.killpg(p.pid, 15); p.wait(10)
    # Its own process, found again after a restart, is stopped (it leads its group, started then).
    rid = c.post("/api/np/exec", json={"id": f["id"], "events": 999}).json()["rid"]
    time.sleep(0.5)
    p = main._procs.pop(rid)
    assert main._ours(main._meta(rid)) and not c.get(f"/api/np/exec/{rid}").json()["done"]
    assert c.post(f"/api/np/exec/{rid}/stop").json()["done"]
    p.wait(10)
finally:
    other.kill()
print("stop by number ok")

# The portal's secrets are not handed to a run (nor written into its log).
assert main.run_env({"PORTAL_SERVICE_KEY": "a", "PORTAL_SECRET_KEY": "b", "ELOG_SECRET_KEY": "c", "GITHUB_TOKEN": "d",
                     "DB_PASSWORD": "e", "PATH": "/bin", "G4LEDATA": "/g4", "HOME": "/h"}) == {"PATH": "/bin", "G4LEDATA": "/g4", "HOME": "/h"}
print("env ok")

# The ledger, one row a run (its last status), and the inputs kept for a run.
runs = c.get("/api/np/runs").json()
assert [r["run"] for r in runs][:2] == [3, 2] or [r["run"] for r in runs][-2:] == [2, 1], runs
one = next(r for r in runs if r["run"] == 1)
assert one["status"] == "complete" and one["exists"] and one["config"], one
cfg = c.get("/api/np/config", params={"project": "set/demo", "run": 1}).json()
assert [x["name"] for x in cfg["files"]] == ["input/d.detector"], cfg
assert c.get("/api/np/config", params={"project": "../x", "run": 1}).status_code == 404
assert len(c.get("/api/np/execs").json()) == 5
# A starred run record is kept in settings, and only a project folder that is one.
v = c.get("/api/np/items").json()["version"]
link = {"svc": "note", "proj": "n", "id": "a b", "label": "A"}
for sent, kept_ in (({"linked": [{**link, "x": 1}]}, [link]), ({"tags": []}, [link]), ({"linked": []}, [])):
    d = c.put("/api/np/items", json={"version": v, "scripts": [{"id": f["id"], **sent}]}).json()
    assert next(s for s in d["scripts"] if s["id"] == f["id"])["linked"] == kept_, (sent, kept_)
    v = d["version"]
d = c.put("/api/np/items", json={"version": v, "scripts": [], "record_favs": ["set/demo", "../etc", "nope"]}).json()
assert d["settings"]["record_favs"] == ["set/demo"], d["settings"]
print("ledger ok")

# One script for every way of running a setup (run_<name>.sh MODE …): one item, a mode per press.
(proj / "run_demo.sh").write_text('''#!/bin/bash
set -e
cd "$(dirname "$0")"
manager=(python3 ../common/run_manager.py)
mode="${1:-}"
case "$mode" in
    batch) run=(--label L --detector input/d.detector --reaction input/r.reaction --snapshot --events 100 --record-track); label=L; kind=sim ;;
    flat) run=(--label L --detector input/d.detector --reaction input/r.reaction --snapshot --events 100 --record-track --flat); label=L; kind=flat ;;
    viewer) run=(--label L.viewer --detector input/d.detector --reaction input/r.reaction --snapshot --mode viewer); label=L.viewer; kind=sim ;;
    *) exit 1 ;;
esac
shift
if [[ "${1:-}" == "--replay" ]]; then
    shift
    result=$("${manager[@]}" replay --project-output --snapshot --expected-label "$label" --expected-kind "$kind" "$@")
else
    result=$("${manager[@]}" run "${run[@]}" "$@")
fi
printf "%s\\n" "$result"
''')
(proj / "run_demo.sh").chmod(0o755)
m = next(s for s in c.get("/api/np/items").json()["scripts"] if s["name"] == "run_demo")
assert [(x["mode"], x["label"], x["kind"], x["runnable"]) for x in m["modes"]] == \
    [("batch", "L", "sim", True), ("flat", "L", "flat", True), ("viewer", "L.viewer", "sim", False)], m["modes"]
assert m["multi"] and m["replay"] and m["detector"] == "input/d.detector", m
st = wait(c.post("/api/np/exec", json={"id": m["id"], "mode": "flat", "events": 5}).json()["rid"])
assert st["ok"] and st["mode"] == "flat" and st["args"] == ["flat", "--events", "5"], st
st = wait(c.post("/api/np/exec", json={"id": m["id"], "mode": "flat", "replay": 1}).json()["rid"])
assert st["ok"] and st["args"] == ["flat", "--replay", "--run", "1"], st
assert c.post("/api/np/exec", json={"id": m["id"], "mode": "viewer"}).status_code == 400
assert c.post("/api/np/exec", json={"id": m["id"], "mode": "handle"}).status_code == 400
assert c.get("/api/np/file", params={"id": m["id"], "which": "reaction"}).json()["text"].startswith("Beam")
print("modes ok")

# NPSimulation's progress line, rewritten in place: only its last state shows, and it is read.
t = main.screen("start\n\r \x1b[1;32m Event: 100 | Progress:  10.0% | Rate: 1.0k evt/s | Remain: 9s \x1b[0m   \r \x1b[1;32m Event: 200 | Progress:  20.0% | Rate: 1.0k evt/s | Remain: 8s \x1b[0m   \nend")
assert t.splitlines()[1].strip().startswith("Event: 200") and "\x1b" not in t, t
assert main.PROGRESS_RX.findall(t)[-1] == ("20.0", "8s"), main.PROGRESS_RX.findall(t)
assert main.PROGRESS_RX.findall(main.screen("  ******* Event: 10 | Progress:  100.0% | Rate: 130.6 evt/s | Remain: 0s *******   "))[-1] == ("100.0", "0s")
print("progress ok")

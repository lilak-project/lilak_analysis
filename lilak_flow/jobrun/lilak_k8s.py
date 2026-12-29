#!/usr/bin/env python3
"""lilak flow's other runner: one LILAK parameter file as a Kubernetes job (2026-12-27).
Called like jobrun/lilak_run.py:

    lilak_k8s.py FILE.mac init|run [--env RUN=273] [--cpu 1] [--memory 4Gi] [--node node-b]
                 [--label k=v] [--note k=v]          labels / annotations on the job
    lilak_k8s.py --attach JOB                         follow a job made before (after a restart)

It runs in the file's folder and leaves its output there. The log comes out on stdout, the exit
code is the job's. SIGINT deletes the job; SIGTERM only ends this follower and leaves the job going,
because a restart of the portal sends it to everything it started (--attach finds the job again).
Once a job is over the log's last line is "[k8s] end CODE" (lilak flow reads a run's end from it).
Set on the server, not in the code: LILAK_K8S_NAMESPACE (the namespace; unset = no Kubernetes) and
LILAK_K8S_HOME_NODE (the server a file outside /data runs on, since only /data is on every server).
Where the NAS is mounted at /nas (on every server alike), a job gets it too: data_raw may link there.
Python 3.8, the standard library only.
"""
import argparse, json, os, re, signal, subprocess, sys, time

NS = os.environ.get("LILAK_K8S_NAMESPACE", "")
HOME_NODE = os.environ.get("LILAK_K8S_HOME_NODE", "")
IMAGE = "docker.io/library/ubuntu@sha256:8feb4d8ca5354def3d8fce243717141ce31e2c428701f6682bd2fafe15388214"  # ubuntu:20.04 by digest (a server may hold it without the tag); the programs are the server's /usr and /data/software
SETUP = "/data/software/setup.sh"
NAS = "/nas"
KEY_RX = re.compile(r"(?:[a-z0-9.-]+/)?[A-Za-z0-9][A-Za-z0-9_.-]{0,62}")


def nas_here(table="/proc/mounts"):
    """Is the NAS mounted here? From the mount table: a look at the folder itself would hang with a NAS that is away."""
    try:
        with open(table) as f:
            return any(ln.split()[1] == NAS for ln in f)
    except OSError:
        return False


def k(*a, **kw):
    return subprocess.run(["kubectl", "-n", NS, *a], stdout=subprocess.PIPE, stderr=subprocess.PIPE, universal_newlines=True, **kw)


def job(path, mode, env, cpu, memory, node, labels=None, notes=None):
    if not re.fullmatch(r"/[A-Za-z0-9_./+-]+\.mac", path) or ".." in path:
        raise ValueError("not a parameter file path: %r" % path)
    if mode not in ("init", "run"):
        raise ValueError("mode is init or run")
    for n in env:
        if not re.fullmatch(r"[A-Za-z_]\w*", n):
            raise ValueError("bad name: %r" % n)
    if not re.fullmatch(r"\d+(\.\d+)?m?", cpu) or not re.fullmatch(r"\d+(Mi|Gi)", memory):
        raise ValueError("cpu is like 1 or 500m, memory like 4Gi or 512Mi")
    labels, notes = dict(labels or {}), dict(notes or {})
    for kk, v in labels.items():
        if not KEY_RX.fullmatch(kk) or not re.fullmatch(r"[A-Za-z0-9]([A-Za-z0-9_.-]{0,61}[A-Za-z0-9])?", v):
            raise ValueError("bad label: %s=%s" % (kk, v))
    for kk in notes:
        if not KEY_RX.fullmatch(kk):
            raise ValueError("bad note name: %s" % kk)
    folder = os.path.dirname(path)
    base = re.sub(r"[^a-z0-9]+", "-", os.path.basename(path)[:-4].lower()).strip("-")[:30] or "run"
    # cd here, not workingDir: that is entered as root, which the shared /data refuses in a private folder
    line = 'cd %s && source %s >/dev/null; root -l -b -q "$LILAK_PATH/macros/run_lilak.C(\\"%s\\",0,%d)"' % (folder, SETUP, path, mode == "run")
    mounts = [("/usr", True), ("/etc/alternatives", True), ("/etc/fonts", True), ("/etc/passwd", True), ("/etc/group", True), ("/data", False)]
    if nas_here():
        mounts.append((NAS, False))
    if not folder.startswith("/data/"):
        mounts.append((folder, False))
    vols = [{"name": "v%d" % i, "hostPath": {"path": p}} for i, (p, _) in enumerate(mounts)]
    vm = [{"name": "v%d" % i, "mountPath": p, "readOnly": ro} for i, (p, ro) in enumerate(mounts)]
    meta_labels = {"app": "lilak", **labels}
    return {"apiVersion": "batch/v1", "kind": "Job",
            "metadata": {"generateName": "lilak-%s-" % base, "labels": meta_labels,
                         "annotations": {"lilak/file": path, "lilak/mode": mode, **{a: str(b)[:1000] for a, b in notes.items()}}},
            "spec": {"backoffLimit": 0, "ttlSecondsAfterFinished": 86400, "template": {"metadata": {"labels": meta_labels}, "spec": {
                "restartPolicy": "Never", "enableServiceLinks": False, "automountServiceAccountToken": False, "nodeSelector": {"kubernetes.io/hostname": node} if node else {},
                "tolerations": [{"key": "node-role.kubernetes.io/control-plane", "operator": "Exists", "effect": "NoSchedule"}],
                "securityContext": {"runAsUser": os.getuid(), "runAsGroup": os.getgid(), "supplementalGroups": sorted(os.getgroups())},
                "volumes": vols,
                "containers": [{"name": "lilak", "image": IMAGE, "imagePullPolicy": "IfNotPresent", "command": ["bash", "-c", line],
                                "env": [{"name": a, "value": b} for a, b in {"HOME": "/tmp", **env}.items()],
                                "securityContext": {"allowPrivilegeEscalation": False},
                                "resources": {"requests": {"cpu": cpu, "memory": memory}, "limits": {"cpu": cpu, "memory": memory}},
                                "volumeMounts": vm}]}}}}


def follow(name):
    """The job's log on stdout until it ends; its exit code. SIGINT deletes it, SIGTERM only stops following."""
    def stop(*_):
        k("delete", "job", name, "--wait=false"); print("\n[k8s] stopped, job %s deleted\n[k8s] end 130" % name, flush=True); os._exit(130)
    signal.signal(signal.SIGINT, stop); signal.signal(signal.SIGTERM, lambda *_: os._exit(143))
    said, pod = "", None
    while True:                       # until it has a place to run
        got = k("get", "pods", "-l", "job-name=" + name, "-o", "json")
        items = got.returncode == 0 and _json(got.stdout).get("items") or []
        if not items and got.returncode == 0 and gone(k("get", "job", name)):
            print("[k8s] job %s is gone" % name, flush=True); return 1
        if items:
            pod = items[0]; st = pod.get("status") or {}
            if st.get("phase") in ("Running", "Succeeded", "Failed"):
                break
            why = [c.get("message") for c in st.get("conditions", []) if c.get("status") == "False" and c.get("reason") == "Unschedulable"]
            why += [(c["state"].get("waiting") or {}).get("reason", "") for c in st.get("containerStatuses", [])]
            msg = "; ".join(x for x in why if x and x != "ContainerCreating")
            if msg and msg != said:
                print("[k8s] waiting: " + msg, flush=True); said = msg
        time.sleep(1)
    pn = pod["metadata"]["name"]
    print("[k8s] running on " + pod["spec"].get("nodeName", "?"), flush=True)
    since = []
    while True:                       # a kubectl that fails (the API away a while) is asked again, not taken for an end
        subprocess.run(["kubectl", "-n", NS, "logs", "-f", pn, *since])
        since = ["--since=10s"]       # ponytail: back on the log, up to 10 s of lines may come twice
        while True:
            got = k("get", "pod", pn, "-o", "json")
            if got.returncode == 0 or gone(got):
                break
            time.sleep(2)
        if got.returncode:
            print("[k8s] the pod is gone", flush=True); return 1
        s = _json(got.stdout).get("status") or {}
        if s.get("phase") in ("Succeeded", "Failed"):
            t = (s.get("containerStatuses") or [{"state": {}}])[0]["state"].get("terminated") or {}
            code = t.get("exitCode") if t.get("exitCode") is not None else 1
            print("[k8s] %s, exit code %s" % (t.get("reason") or s.get("reason") or s["phase"], code), flush=True)
            return code
        time.sleep(2)                 # still running (or pending again): follow its log again


def gone(r):
    """A kubectl get that failed because the thing is not there (not because the API did not answer)."""
    return r.returncode != 0 and "NotFound" in (r.stderr or "")


def _json(text):
    try:
        return json.loads(text or "{}")
    except ValueError:
        return {}


def end(code):
    print("[k8s] end %d" % code, flush=True)
    sys.exit(code)


def pairs(xs):
    return dict(x.split("=", 1) for x in xs if "=" in x)


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("file", nargs="?"); a.add_argument("mode", nargs="?", default="run")
    a.add_argument("--env", action="append", default=[]); a.add_argument("--cpu", default="1"); a.add_argument("--memory", default="4Gi")
    a.add_argument("--node", default="", help="empty: any server (LILAK_K8S_HOME_NODE for a file outside /data)")
    a.add_argument("--label", action="append", default=[]); a.add_argument("--note", action="append", default=[])
    a.add_argument("--attach", default="", help="follow this job (made before) instead of making one")
    o = a.parse_args()
    if not NS:
        sys.exit("lilak-k8s: LILAK_K8S_NAMESPACE is not set")
    if o.attach:
        if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,62}", o.attach):
            sys.exit("lilak-k8s: bad job name")
        print("[k8s] attached to job %s in %s" % (o.attach, NS), flush=True)
        end(follow(o.attach))
    if not o.file:
        a.error("FILE.mac is needed")
    path = os.path.realpath(o.file)
    if not path.startswith("/data/"):
        if not HOME_NODE:
            sys.exit("lilak-k8s: a file outside /data needs LILAK_K8S_HOME_NODE (only /data is on every server)")
        o.node = HOME_NODE
    if not os.path.isfile(path):
        sys.exit("lilak-k8s: no such file: " + o.file)
    try:
        spec = job(path, o.mode, pairs(o.env), o.cpu, o.memory, o.node, pairs(o.label), pairs(o.note))
    except ValueError as e:
        sys.exit("lilak-k8s: %s" % e)
    # The first line as lilak_run.py's (lilak flow's run list reads the file and the mode from it).
    print('$ [k8s %s cpu %s memory %s] run_lilak.C("%s",0,%d)' % (NS, o.cpu, o.memory, path, o.mode == "run"), flush=True)
    r = k("create", "-f", "-", "-o", "name", input=json.dumps(spec))
    if r.returncode:
        sys.exit("lilak-k8s: " + r.stderr)
    name = r.stdout.strip().split("/")[1]
    print("[k8s] job %s in %s (%s)" % (name, NS, path), flush=True)
    end(follow(name))


def check():
    j = job("/data/x/A_b.mac", "run", {"RUN": "3"}, "1", "4Gi", "node-a", {"lilak/from": "lilak-flow"}, {"lilak/user": "a b"})
    c = j["spec"]["template"]["spec"]["containers"][0]
    assert c["command"][2].startswith("cd /data/x && ") and c["command"][2].endswith('(\\"/data/x/A_b.mac\\",0,1)"') and j["metadata"]["generateName"] == "lilak-a-b-"
    assert j["metadata"]["labels"] == {"app": "lilak", "lilak/from": "lilak-flow"} and j["metadata"]["annotations"]["lilak/user"] == "a b"
    assert {"name": "RUN", "value": "3"} in c["env"] and c["resources"]["requests"]["memory"] == "4Gi"
    assert j["spec"]["template"]["metadata"]["labels"]["lilak/from"] == "lilak-flow"
    assert job("/data/x/a.mac", "run", {}, "1", "4Gi", "")["spec"]["template"]["spec"]["nodeSelector"] == {}
    global nas_here
    real_nas = nas_here
    assert not real_nas("/no/such/table") and not real_nas(os.devnull)
    for there, more in ((False, []), (True, [NAS])):
        nas_here = lambda: there
        for f, own in (("/home/u/a.mac", ["/home/u"]), ("/data/x/a.mac", [])):
            s = job(f, "init", {}, "1", "4Gi", "n")["spec"]["template"]["spec"]
            assert [v["hostPath"]["path"] for v in s["volumes"]][5:] == ["/data"] + more + own
            assert [m["mountPath"] for m in s["containers"][0]["volumeMounts"]][5:] == ["/data"] + more + own
    nas_here = real_nas
    for bad in (("/a/../b.mac", "run", {}), ('/a/b".mac', "run", {}), ("/a/b.mac;ls", "run", {}), ("/a/b.mac", "x", {}), ("/a/b.mac", "run", {"A B": "1"})):
        try:
            job(*bad, "1", "4Gi", "n")
        except ValueError:
            continue
        raise AssertionError(bad)
    for cpu, mem, lab in (("1;x", "4Gi", {}), ("1", "4G", {}), ("1", "4Gi", {"a": "b c"}), ("1", "4Gi", {"a b": "c"})):
        try:
            job("/a/b.mac", "run", {}, cpu, mem, "n", lab)
        except ValueError:
            continue
        raise AssertionError((cpu, mem, lab))
    assert re.search(r'run_lilak\.C\("([^"]+)",\d+,(\d)\)', '$ [k8s ns-example cpu 1 memory 4Gi] run_lilak.C("/data/x/a.mac",0,1)')
    global k
    R = subprocess.CompletedProcess
    down, nf = R([], 1, "", "Unable to connect to the server"), R([], 1, "", 'Error from server (NotFound): pods "p" not found')
    run = {"phase": "Running"}
    pod = lambda st: R([], 0, json.dumps({"items": [{"metadata": {"name": "p"}, "spec": {"nodeName": "n"}, "status": st}]}), "")
    one = lambda st: R([], 0, json.dumps({"metadata": {"name": "p"}, "status": st}), "")
    done = one({"phase": "Succeeded", "containerStatuses": [{"state": {"terminated": {"exitCode": 0, "reason": "Completed"}}}]})
    real_k, real_run, real_sleep = k, subprocess.run, time.sleep
    subprocess.run, time.sleep = (lambda *a, **kw: None), (lambda s: None)
    try:
        # the API away while it waits, then while it runs (logs -f ended early): followed again, its own code
        said = iter([down, down, pod(run), down, one(run), done])
        k = lambda *a, **kw: next(said)
        assert follow("j") == 0
        # gone only when kubectl says NotFound
        said = iter([R([], 0, '{"items": []}', ""), nf])
        k = lambda *a, **kw: next(said)
        assert follow("j") == 1
        said = iter([pod(run), nf])
        k = lambda *a, **kw: next(said)
        assert follow("j") == 1
    finally:
        k, subprocess.run, time.sleep = real_k, real_run, real_sleep
        signal.signal(signal.SIGINT, signal.default_int_handler); signal.signal(signal.SIGTERM, signal.SIG_DFL)
    print("lilak-k8s: ok")


if __name__ == "__main__":
    check() if sys.argv[1:] == ["--check"] else main()

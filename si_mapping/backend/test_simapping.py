"""python test_simapping.py — this service against LILAK's own editor, on the real mappings.

For each mapping folder found: the three .txt files made here are byte for byte the editor's (its
export_experiment run on the same folder), and the folder made here, opened by the editor, gives them again."""
import importlib.util
import os
import sys
import tempfile
from pathlib import Path

import simapping as sm

LILAK = Path(os.environ.get("LILAK_PATH") or Path.home() / "Research" / "lilak")
TXT = ("detector_mapping.txt", "channel_mapping.txt", "board_mapping.txt")


def small():
    """Without LILAK: wires, FPN channels, errors, there and back."""
    rec = sm.blank("t 1")
    rec["boards"] = [{"id": "m", "kind": "merging", "type": "X6", "number": 7, "to": "z", "port": "PIN3"},
                     {"id": "z", "kind": "zap", "type": "X6", "number": 2, "asad": 3, "to": "c", "port": "IN3"},
                     {"id": "c", "kind": "cobo", "number": 0}]
    rec["detectors"] = [{"id": "a", "type": "X6", "number": 14, "group": 0, "ring_type": "Ring-16", "ring_number": 1, "dee": "E", "phi_number": 3, "mg": "m", "slot": "A"},
                        {"id": "b", "type": "X6", "number": 0, "group": 0, "ring_type": "Ring-16", "ring_number": 1, "dee": "E", "phi_number": 2, "mg": "m", "slot": "B"}]
    got = sm.build(rec)
    assert not got["errors"] and len(got["channels"]) == 40
    assert got["channels"][0] == [0, 3, 1, 0, 0, 1, 1] and got["channels"][11][3] == 12      # 11 is an FPN channel
    assert got["dets"][0]["phi"] == 67.5
    back = sm.from_files(got["files"])
    again = sm.build(back)["files"]
    assert [again[k] for k in TXT] == [got["files"][k] for k in TXT]
    assert sm.build(sm.from_files(again))["files"] == again
    rec["detectors"][1].update(slot="A", phi_number=3, number=999)
    assert {e["code"] for e in sm.build(rec)["errors"]} == {"dup_ch", "dup_phi", "no_db"}
    rec["detectors"][1]["mg"] = rec["boards"][1]["to"] = None
    bad = sm.build(rec)
    assert {"no_mg", "no_cobo"} <= {e["code"] for e in bad["errors"]} and bad["files"] == {}


def faces():
    """Detectors on faces: an nptool .detector file in, each CsI matched to its X6, there and back."""
    block = "%% X6 (side_{0})\nSTARK\n    Type = X6\n    POS = {1} mm\n    RotateXYZ = {2} deg\n    CsI = {3}\n\n"
    rec = sm.from_detector("%% Gas\nATOMX\n    TPC_Pos = 0 0 0 mm\n" + block.format("0_0", "145.0 40.35 -81.75", "180 270 0", 1)
                           + block.format("0_1", "145.0 -40.35 -81.75", "0 90 0", 1) + block.format("0_2", "14.5 0 0", "0 90 0", 0).replace("14.5 0 0 mm", "14.5 0 0 cm"), "x")
    assert [(d["type"], d["name"]) for d in rec["detectors"]] == [("X6", "side_0_0"), ("X6", "side_0_1"), ("X6", "side_0_2")] + [("CsI", f"side_0_{i}-{s}") for i in (0, 1) for s in (1, 2)]
    got = {d["id"]: d for d in sm.build(rec)["dets"]}
    assert got["detector_2"]["pos"] == [145, 0, 0] and got["detector_0"]["n"] == [1, 0, 0] == got["detector_1"]["n"]
    assert got["detector_0"]["up"] == [0, -1, 0] and got["detector_1"]["up"] == [0, 1, 0]          # connectors away from the beam plane
    assert got["csi_0_1"]["pos"] == [161.75, 23.0, -81.75] and got["csi_0_2"]["pos"] == [161.75, 63.8, -81.75]
    assert abs(got["detector_0"]["phi"] - 15.5514) < 1e-3 and got["detector_0"]["phi1"] < got["csi_0_1"]["phi"] < got["csi_0_2"]["phi"] < got["detector_0"]["phi2"]
    rec["boards"] = [{"id": "m", "kind": "merging", "type": "X6", "number": 0, "to": "z", "port": "PIN1"}, {"id": "z", "kind": "zap", "type": "X6", "number": 0, "to": "c", "port": "IN0"},
                     {"id": "n", "kind": "merging", "type": "CsI", "number": 0, "to": "y", "port": "PIN1"}, {"id": "y", "kind": "zap", "type": "CsI", "number": 1, "to": "c", "port": "IN1"},
                     {"id": "c", "kind": "cobo", "number": 0}]
    for i, d in enumerate(rec["detectors"]):
        d.update({"mg": "m", "slot": "ABC"[i]} if i < 3 else {"mg": "n", "slot": str(i - 2)})
    out = sm.build(rec)
    assert not out["errors"] and len(out["channels"]) == 64
    rows = [r.split("\t") for r in out["files"][TXT[0]].splitlines()[1:]]
    assert len({len(r) for r in rows}) == 1 and rows[0][15:] == "x y z rot_x rot_y rot_z si_idx csi name".split()
    assert [r[-3:] for r in rows[1:]] == [["-1", "0", f"side_0_{i}"] for i in range(3)] + [[str(i), str(s), f"side_0_{i}-{s}"] for i in (0, 1) for s in (1, 2)]
    assert rows[4][3:6] == ["25500", "43.8", "40.8"]
    back = sm.from_files(out["files"])
    again = sm.build(back)["files"]
    assert [again[k] for k in TXT] == [out["files"][k] for k in TXT] and not any(d.get("extra") for d in back["detectors"])
    assert sm.build(sm.from_files(again))["files"] == again
    rec["detectors"][4]["seat"] = 1
    rec["detectors"][5]["of"] = "gone"
    rec["detectors"][2]["pos"] = None
    assert {e["code"] for e in sm.build(rec)["errors"]} == {"dup_seat", "no_si", "no_pos"}
    for text in ("", "STARK\n Type = X6\n POS = 1 2 mm\n", block.format("0", "1 2 3", "0 0 0", 2)):
        try:
            sm.from_detector(text)
        except ValueError:
            continue
        raise AssertionError(text)
    return out["files"]


def real(on_faces):
    src = LILAK / "macros" / "lilak_si_mapping_editor.py"
    if not src.is_file():
        return print("no LILAK here: the real mappings were not compared")
    sys.dont_write_bytecode = True
    spec = importlib.util.spec_from_file_location("ed", src)
    ed = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(ed)

    def theirs(conf: Path):
        """The editor's own export of a folder (None: it refuses, with its reason)."""
        got = ed.load_experiment_bundle_payload(conf)
        exp = got.get("experiment") or got["payload"]["experiment"]
        with tempfile.TemporaryDirectory() as t:
            try:
                r = ed.export_experiment({"experiments": [exp]}, got["detector_db"], got["group_db"], got["placeholder_db"], exp["id"], Path(t), got.get("board_configs"))
            except ed.ExportError as e:
                return None, str(e)
            return [Path(r[k]).read_text() for k in ("detector_file", "channel_file", "board_file")], ""

    with tempfile.TemporaryDirectory() as t:           # detectors on faces: opened there too, its columns the first 15 of ours
        for k, v in on_faces.items():
            (Path(t) / k).write_text(v)
        got, why = theirs(Path(t) / "si_mapping.conf")
        assert got, why
        cut = [r.split("\t")[:15] for r in on_faces[TXT[0]].splitlines()]
        assert all(sm._same(x, y) for a, b in zip(cut, got[0].splitlines(), strict=True) for i, (x, y) in enumerate(zip(a, b.split("\t"), strict=True))
                   if not (a[0] == "CsI" and i in (3, 4, 5)))          # a crystal's size, which that editor does not know
        assert got[1] == on_faces[TXT[1]]
    n = 0
    for conf in sorted(p for d in ("stark", "examples", "common") for p in (LILAK / d).rglob("si_mapping.conf")):
        rec = sm.from_files({p.name: p.read_text() for p in conf.parent.iterdir() if p.suffix in (".conf", ".par")})
        mine = sm.build(rec)
        want, why = theirs(conf)
        name = conf.parent.relative_to(LILAK)
        if want is None:
            assert mine["errors"] or not mine["dets"], (name, why)
            print("both refuse  ", name, "|", why)
            continue
        assert not mine["errors"], (name, mine["errors"][:3])
        assert [mine["files"][k] for k in TXT] == want, name
        with tempfile.TemporaryDirectory() as t:
            for k, v in mine["files"].items():
                (Path(t) / k).write_text(v)
            assert theirs(Path(t) / "si_mapping.conf")[0] == want, ("back", name)
        n += 1
        same = all((conf.parent / k).is_file() and (conf.parent / k).read_text() == mine["files"][k] for k in TXT)
        lying = conf.parent / TXT[0]
        if not same and lying.is_file():       # edited by hand since: its rings and angles are taken
            p = sm.from_files({**{p.name: p.read_text() for p in conf.parent.iterdir() if p.suffix in (".conf", ".par")}, TXT[0]: lying.read_text()})
            got = sm._cells(sm.build(p)["files"][TXT[0]])
            assert p["placed"] and all(sm._same(x, y) for a, b in zip(got, sm._cells(lying.read_text()), strict=True) for x, y in zip(a, b)), name
        print("same as editor", name, len(mine["dets"]), "detectors", len(mine["channels"]), "channels",
              "" if same else "(the .txt lying there differ: edited since)")
    print(n, "mappings compared")


def no(call, kind=ValueError):
    try:
        call()
    except kind as e:
        return e
    raise AssertionError("taken")


def bounds():
    """One request cannot make it fill the memory: a far list index, a strip count, types times pins."""
    no(lambda: sm.parse_parameter_bundle("x/99999999999 1"))
    no(lambda: sm.parse_parameter_bundle("experiment/groups/0/nodes/5000000/id 1"))
    assert sm.parse_parameter_bundle("x/2 1")["payload"] == {"x": [None, None, 1]}      # a few lines taken out by hand
    rec = sm.blank("t")
    rec["boards"] = [{"id": "m", "kind": "merging", "type": "X6", "number": 0, "to": "z", "port": "PIN1"},
                     {"id": "z", "kind": "zap", "type": "X6", "number": 0, "to": "c", "port": "IN0"}, {"id": "c", "kind": "cobo", "number": 0}]
    rec["detectors"] = [{"id": "a", "type": "X6", "mg": "m", "slot": "A"}]
    assert sm.build(rec)["files"]
    x6 = next(t for t in rec["types"] if t["name"] == "X6")
    for side in ("junction", "ohmic"):
        was, x6[side] = x6[side], 10 ** 11
        no(lambda: sm.build(rec))
        x6[side] = was
    no(lambda: sm.build({**rec, "types": rec["types"] * 1000, "pins": rec["pins"] * 1000}))


def outside():
    """$LILAK_PATH is read only once the portal has approved it, and its place on the host is not told."""
    with tempfile.TemporaryDirectory() as t:
        os.environ["SI_MAPPING_DATA_DIR"] = t
        import main
        (Path(t) / "lilak" / "a").mkdir(parents=True)
        (Path(t) / "lilak" / "a" / "si_mapping.conf").write_text("experiment/name \"a\"\n")
        main.LILAK_PATH, asked = Path(t) / "lilak", []
        main.reach = lambda path, why="": asked.append(path) or False
        for call in (lambda: main.found({}), lambda: main.new({"dir": "a"}, {})):
            e = no(call, main.HTTPException)
            assert e.status_code == 403 and t not in e.detail
        assert asked == [main.LILAK_PATH] * 2 and not main.DOC.read().get("mappings")
        main.reach = lambda path, why="": True
        assert main.found({}) == {"root": "$LILAK_PATH", "dirs": ["a"]}


if __name__ == "__main__":
    small()
    bounds()
    outside()
    real(faces())
    print("ok")

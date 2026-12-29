"""A silicon-detector mapping: LILAK's own files <-> one record of this service.

The files are those of LILAK's `lilak si_mapping` (macros/lilak_si_mapping_editor.py) and what
LKSiliconMapping reads; the formats, the board types and the channel rule below are that editor's,
taken over as they are, so a folder written here opens there and the other way round
(test_simapping.py compares the two on the real mappings).

A record keeps each wire on the thing it leaves:

    detectors  id, type, number, group, gname, ring_type, ring_number, dee, phi_number, phi_center,
               phi_half, det_r, det_z, mg + slot (the merging board's id and slot)
               or, where the detectors stand on faces instead of rings (AToM-X): name, pos [x, y, z] mm of
               the wafer's centre and rot [rx, ry, rz]°, turned about x, y, z in that order (nptool's
               RotateXYZ); a CsI has no place of its own but `of` (the X6 it stands behind) and seat 1 | 2
    boards     id, kind merging|zap|cobo, type, number, asad (zap), to + port (the next board and its
               pin or input), off [ports not to be used]
    rings, db, types, pins    the mapping's own tables: a ring's radius, z and phi; a detector's
               thickness and size; a board type's strips; a ZAP pin's AGETs
    placeholders, `extra`, `x`, `y`    the old editor's drawing, kept so nothing is lost
"""
import json
import math
import re

DEFAULT_DETECTOR_DB = {
    "detectors": [
        {
            "number": index,
            "thickness_um": 1000,
            "bias_voltage_v": 0,
            "active_width_mm": 40.3,
            "active_height_mm": 75.0,
            "note": "",
        }
        for index in range(1, 101)
    ]
}

DEFAULT_PLACEHOLDER_DB = {
    "groups": [
        {"name": "Ring-12 (dE)", "placeholder_type": "Ring", "capacity": 12, "radius_mm": 109.2, "z_mm": 150.0, "phi_offset_deg": -15.0, "half_opening_deg": 10.45483508},
        {"name": "Ring-12 (E)", "placeholder_type": "Ring", "capacity": 12, "radius_mm": 129.2, "z_mm": 170.0, "phi_offset_deg": -15.0, "half_opening_deg": 10.45483508},
        {"name": "Ring-16", "placeholder_type": "Ring", "capacity": 16, "radius_mm": 150.0, "z_mm": 200.0, "phi_offset_deg": 0.0, "half_opening_deg": 8.0},
        {"name": "QQQ5 plane", "placeholder_type": "Circular", "capacity": 4, "radius_mm": 95.0, "z_mm": 120.0, "phi_offset_deg": 45.0, "half_opening_deg": 20.0},
        {"name": "Free", "placeholder_type": "Ring", "capacity": 0, "radius_mm": 0.0, "z_mm": 0.0, "phi_offset_deg": 0.0, "half_opening_deg": 10.0},
    ]
}

GROUP_PRESET_ALIASES = {
    "R12-I": "Ring-12 (dE)",
    "R12-O": "Ring-12 (E)",
    "R16": "Ring-16",
    "PQ": "QQQ5 plane",
    "U": "Free",
}

DEFAULT_BOARD_CONFIGS = {
    "board_types": [
        {
            "key": "X6",
            "detector_label": "X6",
            "merging_label": "X6 Merging",
            "zap_label": "X6/QQQ5 ZAP/AsAd",
            "junction_strip_count": 16,
            "ohmic_strip_count": 4,
            "merging_slots": [
                {"id": "A", "label": "A"},
                {"id": "B", "label": "B"},
                {"id": "C", "label": "C"},
                {"id": "D", "label": "D"},
            ],
            "zap_pins": [
                {"id": "PIN1", "label": "Pin 1 > AGET#3, AGET#0 (0-15)", "junction_aget": 3, "junction_first_channel": 0, "ohmic_aget": 0, "ohmic_first_channel": 0},
                {"id": "PIN2", "label": "Pin 2 > AGET#2, AGET#0 (16-31)", "junction_aget": 2, "junction_first_channel": 0, "ohmic_aget": 0, "ohmic_first_channel": 16},
                {"id": "PIN3", "label": "Pin 3 > AGET#1, AGET#0 (32-47)", "junction_aget": 1, "junction_first_channel": 0, "ohmic_aget": 0, "ohmic_first_channel": 32},
            ],
        },
        {
            "key": "BB10",
            "detector_label": "BB10",
            "merging_label": "BB10 Merging",
            "zap_label": "BB10 ZAP/AsAd",
            "junction_strip_count": 8,
            "ohmic_strip_count": 1,
            "merging_slots": [
                {"id": "A", "label": "A"},
                {"id": "B", "label": "B"},
                {"id": "C", "label": "C"},
                {"id": "D", "label": "D"},
            ],
            "zap_pins": [
                {"id": "PIN1_1", "label": "Pin 1-1 > AGET#3 (0-31), AGET#0 (0-3)", "junction_aget": 3, "junction_first_channel": 0, "ohmic_aget": 0, "ohmic_first_channel": 0},
                {"id": "PIN1_2", "label": "Pin 1-2 > AGET#3 (32-63), AGET#0 (4-7)", "junction_aget": 3, "junction_first_channel": 32, "ohmic_aget": 0, "ohmic_first_channel": 4},
                {"id": "PIN2_1", "label": "Pin 2-1 > AGET#2 (0-31), AGET#0 (8-11)", "junction_aget": 2, "junction_first_channel": 0, "ohmic_aget": 0, "ohmic_first_channel": 8},
                {"id": "PIN2_2", "label": "Pin 2-2 > AGET#2 (32-63), AGET#0 (12-15)", "junction_aget": 2, "junction_first_channel": 32, "ohmic_aget": 0, "ohmic_first_channel": 12},
                {"id": "PIN3_1", "label": "Pin 3-1 > AGET#1 (0-31), AGET#0 (16-19)", "junction_aget": 1, "junction_first_channel": 0, "ohmic_aget": 0, "ohmic_first_channel": 16},
                {"id": "PIN3_2", "label": "Pin 3-2 > AGET#1 (32-63), AGET#0 (20-23)", "junction_aget": 1, "junction_first_channel": 32, "ohmic_aget": 0, "ohmic_first_channel": 20},
            ],
        },
        {
            "key": "QQQ5",
            "detector_label": "QQQ5",
            "merging_label": "QQQ5 Merging",
            "zap_label": "X6/QQQ5 ZAP/AsAd",
            "junction_strip_count": 32,
            "ohmic_strip_count": 4,
            "merging_slots": [
                {"id": "A", "label": "A"},
                {"id": "B", "label": "B"},
            ],
            "zap_pins": [
                {"id": "PIN1", "label": "Pin 1 > AGET#3 (0-63), AGET#0 (0-7)", "junction_aget": 3, "junction_first_channel": 0, "ohmic_aget": 0, "ohmic_first_channel": 0},
                {"id": "PIN2", "label": "Pin 2 > AGET#2 (0-63), AGET#0 (16-23)", "junction_aget": 2, "junction_first_channel": 0, "ohmic_aget": 0, "ohmic_first_channel": 16},
                {"id": "PIN3", "label": "Pin 3 > AGET#1 (0-63), AGET#0 (33-40)", "junction_aget": 1, "junction_first_channel": 0, "ohmic_aget": 0, "ohmic_first_channel": 33},
            ],
        },
    ]
}


def quote_parameter_value(value: str) -> str:
    return json.dumps(value)


def should_insert_list_spacing(prefix: str) -> bool:
    return prefix in {
        "board_types",
        "detector_db/detectors",
        "group_db/groups",
        "placeholder_db/groups",
        "rings/groups",
    }


def flatten_parameter_payload(lines: list[str], prefix: str, value):
    if isinstance(value, dict):
        if not value:
            lines.append(f"{prefix} {json.dumps({})}")
            return
        items = list(value.items())
        for index, (key, item) in enumerate(items):
            if prefix == "" and index > 0 and lines and lines[-1] != "":
                lines.append("")
            flatten_parameter_payload(lines, f"{prefix}/{key}" if prefix else str(key), item)
        return
    if isinstance(value, list):
        if not value:
            lines.append(f"{prefix} {json.dumps([])}")
            return
        for index, item in enumerate(value):
            if index > 0 and should_insert_list_spacing(prefix) and lines and lines[-1] != "":
                lines.append("")
            flatten_parameter_payload(lines, f"{prefix}/{index}" if prefix else str(index), item)
        return
    lines.append(f"{prefix} {json.dumps(value)}")


def serialize_parameter_bundle(bundle_type: str, payload: dict) -> str:
    lines = [
        '# silicon mapping parameter file',
        f'si_mapping/type {json.dumps(bundle_type)}',
    ]
    flatten_parameter_payload(lines, "", payload)
    return "\n".join(lines) + "\n"


MAX_GAP = 16              # items a file's list may skip: a longer jump would only fill memory with nothing
MAX_ROWS = 100_000        # channels, and lines of the board tables, one mapping may come to (a real one: under 2,000)


def assign_nested_value(container, segments: list[str], value):
    current = container
    for index, segment in enumerate(segments):
        last = index == len(segments) - 1
        is_list_index = segment.isdigit()
        next_is_list_index = (index + 1 < len(segments) and segments[index + 1].isdigit())

        if is_list_index:
            list_index = int(segment)
            if list_index > len(current) + MAX_GAP:
                raise ValueError(f"{'/'.join(segments)[:80]}: list index too far ahead")
            while len(current) <= list_index:
                current.append(None)
            if last:
                current[list_index] = value
            else:
                if current[list_index] is None:
                    current[list_index] = [] if next_is_list_index else {}
                current = current[list_index]
            continue

        if last:
            current[segment] = value
        else:
            if segment not in current or current[segment] is None:
                current[segment] = [] if next_is_list_index else {}
            current = current[segment]


def parse_parameter_bundle(content: str) -> dict:
    bundle_type = ""
    payload = {}
    pending_lines = list(content.splitlines())
    embedded_key_pattern = re.compile(r"^(.*?)\s+([A-Za-z0-9_]+(?:/[A-Za-z0-9_]+)+)\s+(.+)$")
    embedded_key_roots = {"experiment", "detector_db", "group_db", "placeholder_db", "board_types", "rings", "state"}
    line_index = 0
    while line_index < len(pending_lines):
        raw = pending_lines[line_index]
        line_index += 1
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        parts = line.split(None, 1)
        if len(parts) != 2:
            continue
        key, raw_value = parts
        try:
            value = json.loads(raw_value)
        except json.JSONDecodeError:
            value = raw_value.strip().strip('"')

        if isinstance(value, str):
            match = embedded_key_pattern.match(value)
            if match is not None:
                first_value = match.group(1).strip()
                embedded_key = match.group(2).strip()
                embedded_value = match.group(3).strip()
                key_root = embedded_key.split("/", 1)[0]
                if key_root in embedded_key_roots:
                    if first_value:
                        try:
                            value = json.loads(first_value)
                        except json.JSONDecodeError:
                            value = first_value.strip('"')
                    else:
                        value = ""
                    pending_lines.insert(line_index, f"{embedded_key} {embedded_value}")

        if key == "si_mapping/type":
            bundle_type = str(value)
            continue
        if key == "si_mapping/payload":
            try:
                payload = json.loads(value)
            except Exception as error:
                raise ValueError(f"Cannot parse legacy mapping payload: {error}") from error
            continue

        assign_nested_value(payload, [segment for segment in key.split("/") if segment], value)

    return {"type": bundle_type, "payload": payload}



def safe_experiment_name(name: str) -> str:
    return "".join(ch if ch.isalnum() else "_" for ch in str(name or "")).strip("_") or "mapping"


FPN_CHANNELS = (11, 22, 45, 56)


def signal_channel_to_aget_channel(signal_channel):
    """Convert logical signal-channel index to physical AGET channel, skipping FPN channels."""
    base_channel = int(signal_channel)
    channel = base_channel
    while True:
        shifted = base_channel + sum(1 for fpn_channel in FPN_CHANNELS if fpn_channel <= channel)
        if shifted == channel:
            return channel
        channel = shifted



# ── files → record ──────────────────────────────────────────────────────────
KINDS = ("merging", "zap", "cobo")
# detector data: the editor's name ↔ the record's, with the value a missing one means
DET = (("detector_type", "type", "X6"), ("det_number", "number", 0), ("ring_type", "ring_type", "Free"),
       ("ring_number", "ring_number", 0), ("dee", "dee", "E"), ("phi_number", "phi_number", 0),
       ("phi_center_deg", "phi_center", 0), ("phi_half_opening_deg", "phi_half", None),
       ("det_r_mm", "det_r", 0), ("det_z_mm", "det_z", 0),
       ("telescope", "name", None), ("pos_mm", "pos", None), ("rot_deg", "rot", None), ("behind", "of", None), ("seat", "seat", None))
RING = (("name", "name", ""), ("placeholder_type", "shape", "Ring"), ("capacity", "capacity", 0), ("radius_mm", "radius", 0),
        ("z_mm", "z", 0), ("phi_offset_deg", "offset", 0), ("half_opening_deg", "half", 10))
DB = (("number", "number", 0), ("thickness_um", "thickness", 0), ("bias_voltage_v", "bias", 0),
      ("active_width_mm", "width", 0), ("active_height_mm", "height", 0), ("note", "note", ""))
TYPE = (("key", "name", ""), ("detector_label", "label", ""), ("merging_label", "merging", ""), ("zap_label", "zap", ""),
        ("junction_strip_count", "junction", 0), ("ohmic_strip_count", "ohmic", 0))
PIN = (("id", "pin", ""), ("label", "label", ""), ("junction_aget", "jaget", 0), ("junction_first_channel", "jch", 0),
       ("ohmic_aget", "oaget", 0), ("ohmic_first_channel", "och", 0))


def _take(src: dict, names) -> dict:
    return {b: src.get(a, d) for a, b, d in names if src.get(a, d) is not None}


def _give(src: dict, names) -> dict:
    return {a: src[b] for a, b, _ in names if src.get(b) not in (None, "")}


def tables(placeholder_db=None, detector_db=None, board_configs=None) -> dict:
    """The record's tables, from the editor's (its defaults where one is not given)."""
    out = {"rings": [_take(g, RING) for g in (placeholder_db or DEFAULT_PLACEHOLDER_DB).get("groups") or []],
           "db": [_take(d, DB) for d in (detector_db or DEFAULT_DETECTOR_DB).get("detectors") or []],
           "types": [], "pins": []}
    for t in (board_configs or DEFAULT_BOARD_CONFIGS)["board_types"]:
        out["types"].append({**_take(t, TYPE), "slots": ",".join(s["id"] for s in t.get("merging_slots") or [])})
        out["pins"] += [{"type": t["key"], **_take(p, PIN)} for p in t.get("zap_pins") or []]
    return out


def blank(name: str = "") -> dict:
    return {"name": name, "detectors": [], "boards": [], "placeholders": [], **tables()}


def from_files(files: dict) -> dict:
    """A mapping folder's texts {file name: text} → a record. The folder's si_mapping.conf is the
    mapping; its .par files are told apart by what they say they are, whatever their names."""
    got = {}
    for name in sorted(files, key=lambda n: n != "si_mapping.conf"):
        if not name.endswith((".conf", ".par")):
            continue
        b = parse_parameter_bundle(files[name])
        got.setdefault("experiment" if "experiment" in b["payload"] else b["type"], b["payload"])
    exp = (got.get("experiment") or {}).get("experiment")
    if not isinstance(exp, dict):
        raise ValueError("si_mapping.conf")
    ph = got.get("placeholder_db", {}).get("placeholder_db") or got.get("rings", {}).get("rings")
    if ph is None and any(g.get("name") not in ("Free", "U") for g in got.get("group_db", {}).get("group_db", {}).get("groups") or []):
        ph = got["group_db"]["group_db"]           # from before the rings had a file of their own
    types = got.get("board_types", {}).get("board_types")
    if isinstance(types, dict):
        types = types.get("board_types")
    rec = {**blank(str(exp.get("name") or "")),
           **tables(ph, got.get("detector_db", {}).get("detector_db"), {"board_types": types} if types else None),
           "placeholders": exp.get("placeholders") or []}
    for r in rec["rings"]:
        r["name"] = GROUP_PRESET_ALIASES.get(r["name"], r["name"])

    groups = [(i, g.get("name") or "", g) for i, g in enumerate(exp.get("groups") or [])]
    if exp.get("loose_nodes"):
        groups.append((len(groups), "", {"nodes": exp["loose_nodes"]}))
    nodes, wires = {}, {}
    for i, gname, g in groups:
        for n in g.get("nodes") or []:
            nodes[n["id"]] = n
            d = dict(n.get("data") or {})
            at = {k: n[k] for k in ("x", "y") if k in n}
            if n.get("kind") == "detector":
                known = {a for a, _, _ in DET} | {"group_number", "det_index", "detector_loaded", "new_group_selected", "disabled_ports"}
                det = {"id": n["id"], **_take(d, DET), "group": int(d.get("group_number", i)), "gname": gname, **at}
                det["ring_type"] = GROUP_PRESET_ALIASES.get(det["ring_type"], det["ring_type"])
                if "pos" in det or "of" in det:            # its ring values were worked out (stand)
                    known |= {"ring_radius_mm", "ring_z_mm"}
                extra = {k: v for k, v in d.items() if k not in known}
                rec["detectors"].append({**det, **({"extra": extra} if extra else {})})
            elif n.get("kind") in KINDS:
                b = {"id": n["id"], "kind": n["kind"], "number": int(d.get("board_number", 0)), **at}
                if n["kind"] != "cobo":
                    b["type"] = d.get("board_type", "X6")
                if n["kind"] == "zap":
                    b["asad"] = int(d.get("asad_number", b["number"]))
                if d.get("disabled_ports"):
                    b["off"] = d["disabled_ports"]
                rec["boards"].append(b)
        for c in g.get("connections") or []:
            wires[c["from"]["node_id"]] = c["to"]
    for c in exp.get("board_connections") or []:
        wires[c["from"]["node_id"]] = c["to"]
    for d in rec["detectors"]:
        to = wires.get(d["id"])
        if to and nodes.get(to["node_id"], {}).get("kind") == "merging":
            d["mg"], d["slot"] = to["node_id"], to["port"]
    for b in rec["boards"]:
        to = wires.get(b["id"])
        n = nodes.get(to["node_id"]) if to else None
        if n and n.get("kind") == "asad" and b["kind"] == "zap":     # an AsAd drawn as a board of its own (old files)
            b["asad"] = int((n.get("data") or {}).get("board_number", 0))
            to = wires.get(n["id"])
            n = nodes.get(to["node_id"]) if to else None
        if n and n.get("kind") == {"merging": "zap", "zap": "cobo"}.get(b["kind"]):
            b["to"], b["port"] = to["node_id"], to["port"]
    if "detector_mapping.txt" in files:
        _placed(rec, files["detector_mapping.txt"])
    return rec


def _cells(text: str) -> list:
    return [line.split("\t") for line in text.splitlines() if line.count("\t") == 14][1:]


def _same(a: str, b: str) -> bool:
    try:
        return abs(float(a) - float(b)) < 1e-6
    except ValueError:
        return a == b


def _placed(rec: dict, text: str) -> None:
    """The rings and angles of a detector_mapping.txt changed by hand after it was exported (KO2520's,
    on site): what the run was analysed with, where the .conf still says Free. Taken only when its lines
    are this mapping's detectors, one for one, and say something else; `placed` says so."""
    dets, theirs = ordered(rec), _cells(text)
    mine = _cells(build(rec)["files"].get("detector_mapping.txt", ""))
    if len(mine) != len(theirs) or any(a[:3] != b[:3] for a, b in zip(mine, theirs)) \
            or all(_same(x, y) for a, b in zip(mine, theirs) for x, y in zip(a, b)):
        return
    rings = {}
    for d, c in zip(dets, theirs):
        name, phi, half = c[7], float(c[12]), round((float(c[14]) - float(c[13])) / 2, 8)
        ring = rings.setdefault(name, {"name": name, "shape": "Ring", "capacity": 0, "radius": float(c[8]), "z": float(c[9]), "offset": 0, "half": half})
        d.update(ring_number=int(c[6]), ring_type=name, dee=c[10], phi_number=int(c[11]), phi_center=phi, phi_half=half)
        d.pop("extra", None)
        if (ring["radius"], ring["z"]) != (float(c[8]), float(c[9])):      # one name, two places: said on the detector
            d["extra"] = {"ring_radius_mm": float(c[8]), "ring_z_mm": float(c[9])}
    rec["rings"] = [r for r in rec["rings"] if r["name"] not in rings] + list(rings.values())
    rec["placed"] = True


# ── detectors on faces ──────────────────────────────────────────────────────
# Sizes in mm as the AToM-X viewer has them (nptool STARK.cc): half the active wafer of an X6, half a CsI
# block, and where the two blocks stand in the wafer's own frame: 1 away from the connector, 2 at it.
X6_HALF, CSI_HALF = (20.15, 37.5), (21.9, 20.4)
# ponytail: one y for every CsI; the viewer has the bottom ones 0.8 mm further. A field on the X6 if it matters.
CSI_Y, CSI_Z = {1: 17.35, 2: -23.45}, 16.75
CSI_SIZE = {"thickness": 25500, "width": 43.8, "height": 40.8}
# How a CsI is read is not settled: one channel each, sixteen to a board, a board to an AGET, till it is.
CSI_TYPE = {"name": "CsI", "label": "CsI", "merging": "CsI Merging", "zap": "CsI ZAP/AsAd", "junction": 1, "ohmic": 0,
            "slots": ",".join(str(i) for i in range(1, 17))}
CSI_PINS = [{"type": "CsI", "pin": f"PIN{i + 1}", "label": f"provisional: AGET#{i} (0-15)", "jaget": i, "jch": 0, "oaget": 0, "och": 0} for i in range(4)]


def _turn(rot) -> list:
    """The matrix of a turn about x, then y, then z; its columns are where the wafer's own axes point."""
    (sa, ca), (sb, cb), (sc, cc) = ((math.sin(math.radians(v)), math.cos(math.radians(v))) for v in rot)
    return [[cc * cb, cc * sb * sa - sc * ca, cc * sb * ca + sc * sa],
            [sc * cb, sc * sb * sa + cc * ca, sc * sb * ca - cc * sa],
            [-sb, cb * sa, cb * ca]]


def _three(v) -> list:
    v = [float(_num(x)) for x in v or (0, 0, 0)]
    if len(v) != 3:
        raise ValueError("x, y, z")
    return v


def stand(d: dict, by_id: dict):
    """Where a detector on a face is: its centre, turn, outward normal `n` and long axis `up`, and the
    r, z and φ LILAK's file asks for, seen from the beam. None: it has no place."""
    host = by_id.get(d.get("of")) if d.get("of") else d
    if not host or not host.get("pos"):
        return None
    rot, half = _three(host.get("rot")), CSI_HALF if d.get("of") else X6_HALF
    m, at = _turn(rot), _three(host["pos"])

    def go(x, y, z):
        return [at[i] + m[i][0] * x + m[i][1] * y + m[i][2] * z for i in range(3)]
    y, z = (CSI_Y[int(_num(d.get("seat"), 1))], CSI_Z) if d.get("of") else (0, 0)
    pos = go(0, y, z)
    phi = math.degrees(math.atan2(pos[1], pos[0]))
    seen = [math.degrees(math.atan2(c[1], c[0])) for c in (go(a * half[0], y + b * half[1], z) for a in (-1, 1) for b in (-1, 1))]
    return {"pos": [round(v, 4) + 0.0 for v in pos], "rot": rot, "n": [round(r[2], 6) + 0.0 for r in m], "up": [round(r[1], 6) + 0.0 for r in m],
            "phi": round(phi, 4), "half": round(max(abs((s - phi + 180) % 360 - 180) for s in seen), 4),
            "radius": round(math.hypot(pos[0], pos[1]), 4), "z": round(pos[2], 4) + 0.0}


def from_detector(text: str, name: str = "") -> dict:
    """The X6 of an nptool .detector file, each with its two CsI where the file says so → a record.
    An X6 goes by the name in the comment over it; its group is that name less its numbers."""
    unit = {"mm": 1.0, "cm": 10.0, "m": 1000.0, "deg": 1.0, "rad": 180 / math.pi}
    found, said, cur = [], "", None
    for line in text.splitlines():
        t = line.strip()
        if t.startswith("%"):
            m = re.search(r"\bX6\s*\(([^)]+)\)", t)
            said, cur = (m[1].strip() if m else said), None
        elif "=" in t and cur is not None:
            k, v = t.split("=", 1)
            cur[k.strip()] = v.split()
        elif t:
            cur = {"said": said} if t == "STARK" else None
            said = ""
            if cur:
                found.append(cur)

    def vec(b, key):
        v = b.get(key) or []
        if len(v) != 4 or v[3] not in unit:
            raise ValueError(f"{key} = {' '.join(v)}")
        return [round(float(x) * unit[v[3]], 6) for x in v[:3]]
    x6 = [b for b in found if b.get("Type") == ["X6"]]
    if not x6:
        raise ValueError("STARK, Type = X6")
    rec, crystals, groups = blank(name), [], {}
    rec["types"].append(dict(CSI_TYPE))
    rec["pins"] += [dict(p) for p in CSI_PINS]
    # A layer for LILAK's pictures: the X6 whose z differ by less than 10 mm from one to the next.
    zs = sorted({vec(b, "POS")[2] for b in x6})
    layer = {z: sum(b - a >= 10 for a, b in zip(zs, zs[1:]) if b <= z) for z in zs}
    for i, b in enumerate(x6):
        tel = b["said"] or f"X6_{i}"
        face = re.sub(r"(_\d+)+$", "", tel)
        g = groups.setdefault(face, {"group": len(groups), "n": 0})
        pos, csi = vec(b, "POS"), (b.get("CsI") or ["0"])[0]
        if csi not in ("0", "1"):
            raise ValueError(f"CsI = {csi}")
        d = {"id": f"detector_{i}", "type": "X6", "name": tel, "number": 0, "group": g["group"], "gname": face, "ring_type": face,
             "ring_number": layer[pos[2]], "dee": "dE", "phi_number": g["n"], "pos": pos, "rot": vec(b, "RotateXYZ")}
        g["n"] += 1
        rec["detectors"].append(d)
        if csi == "1":
            crystals += [{"id": f"csi_{i}_{s}", "type": "CsI", "name": f"{tel}-{s}", "of": d["id"], "seat": s, "number": 0, "gname": f"{face} CsI", "ring_type": f"{face} CsI",
                          "ring_number": layer[pos[2]] + max(layer.values()) + 1, "dee": "E", "phi_number": 2 * d["phi_number"] + s - 1, "group": g["group"]} for s in (1, 2)]
    for c in crystals:                          # numbered after the X6: theirs stay 0, 1, 2 … as in the file
        c["group"] += len(groups)
    rec["detectors"] += crystals
    return rec


# ── record → what it works out to, and the files ────────────────────────────
def _num(v, d=0):
    """The number a cell holds; an empty one is `d`. Kept as it is written (150 or 150.0)."""
    if v in (None, ""):
        return d
    return v if isinstance(v, (int, float)) else float(v)


def ordered(rec: dict) -> list:
    """The detectors in the order they are numbered: group by group, as each first appears."""
    first = {}
    for d in rec.get("detectors") or []:
        first.setdefault(int(_num(d.get("group"))), len(first))
    return sorted(rec.get("detectors") or [], key=lambda d: first[int(_num(d.get("group")))])


def build(rec: dict) -> dict:
    """{dets: [each detector's index, phi, ring, electronics], channels: [[cobo, asad, aget, ch,
    detector index, side 1 junction 0 ohmic, strip]], errors: [{code, ids, …}], files: {name: text}}.
    `files` only when nothing is wrong: LILAK is never handed half a mapping."""
    boards = {b["id"]: b for b in rec.get("boards") or []}
    rings = {r.get("name"): r for r in rec.get("rings") or []}
    db = {int(_num(d.get("number"), -1)): d for d in rec.get("db") or []}
    types = {t.get("name"): t for t in rec.get("types") or []}
    pins = {(p.get("type"), p.get("pin")): p for p in rec.get("pins") or []}
    by_id = {d["id"]: d for d in rec.get("detectors") or []}
    faced = any(d.get("pos") for d in by_id.values())       # on faces: more columns, after those LILAK reads
    errors, dets, channels, owner, phis = [], [], [], {}, {}
    det_rows = ["detector mapping", "det_type\tdet_idx\tdet_number\tdet_thickness\tdet_width\tdet_height\tring_number\tring_type\tring_radius\tring_z\tdEE\tphi_number\tphi\tphi1\tphi2"]
    ch_rows = ["channel mapping", "ch_idx\tcobo\tasad\taget\tch\tdet_idx\tphi_number\tside\tstrip"]
    board_rows = ["det_group\tdet_idx\tdet_type\tdet_number\tring_number\tring_type\tring_radius\tring_z\tdet_r\tdet_z\tphi_number\tmg\tslot\tzap\tpin\tasad\tcobo"]

    if faced:
        det_rows[1] += "\tx\ty\tz\trot_x\trot_y\trot_z\tsi_idx\tcsi\tname"
        at = {d["id"]: i for i, d in enumerate(ordered(rec))}

    for idx, d in enumerate(ordered(rec)):
        typ, number, group = str(d.get("type") or "X6"), int(_num(d.get("number"))), int(_num(d.get("group")))
        rtype, rnum, phi_n = d.get("ring_type") or "Free", int(_num(d.get("ring_number"))), int(_num(d.get("phi_number")))
        ring = rings.get(rtype)
        extra = d.get("extra") or {}

        def bad(code, *ids, **kw):
            errors.append({"code": code, "ids": [d["id"], *ids], "idx": idx, **kw})

        cap = int(_num((ring or {}).get("capacity")))
        phi = float(_num(ring.get("offset"))) + phi_n * 360.0 / cap if ring and cap > 0 and rtype != "Free" else float(_num(d.get("phi_center")))
        half = float(_num(d.get("phi_half"), _num((ring or {}).get("half"), 10)))
        radius = float(extra.get("ring_radius_mm", _num((ring or {}).get("radius"))))
        z = float(extra.get("ring_z_mm", _num((ring or {}).get("z"))))
        out = {"id": d["id"], "idx": idx, "phi": phi, "phi1": phi - half, "phi2": phi + half, "radius": radius, "z": z}
        dets.append(out)

        where = stand(d, by_id) if faced else None
        if where:
            phi, half, radius, z = where["phi"], where.pop("half"), where["radius"], where["z"]
            out.update(where, phi1=phi - half, phi2=phi + half)
        elif faced:
            bad("no_si" if d.get("of") else "no_pos")
        other = phis.setdefault((d["of"], d.get("seat")) if d.get("of") else d["id"] if faced else (group, rnum, rtype, phi_n), d["id"])
        if other != d["id"]:
            bad("dup_seat" if faced else "dup_phi", other, phi=phi_n)
        entry = db.get(number)
        if d.get("of"):                         # a crystal: the table is of silicon
            entry = CSI_SIZE
        elif number == 0:
            entry = {}
        elif number < 0 or entry is None:
            bad("no_db", number=number)
            entry = {}

        t = types.get(typ)
        mg = boards.get(d.get("mg"))
        zap = boards.get((mg or {}).get("to"))
        cobo = boards.get((zap or {}).get("to"))
        if t is None:
            bad("no_type", type=typ)
            continue
        if not mg:
            bad("no_mg")
            continue
        if not zap:
            bad("no_zap", mg["id"])
            continue
        if not cobo:
            bad("no_cobo", zap["id"])
            continue
        slots = [s.strip() for s in str(t.get("slots") or "").split(",") if s.strip()]
        slot, pin = d.get("slot"), pins.get((typ, mg.get("port")))
        if slot not in slots:
            bad("bad_slot", mg["id"], slot=slot)
            continue
        if pin is None:
            bad("bad_pin", mg["id"], pin=mg.get("port"))
            continue
        co, asad = int(_num(cobo.get("number"))), int(_num(zap.get("asad"), _num(zap.get("number"))))
        out.update(cobo=co, asad=asad, mg=mg.get("number"), zap=zap.get("number"), pin=mg.get("port"))

        rt = rtype.replace(" ", "_")
        det_rows.append("\t".join(str(v) for v in (
            typ, idx, number, _num(entry.get("thickness")), _num(entry.get("width")), _num(entry.get("height")), rnum, rt, radius, z,
            d.get("dee") or "E", phi_n, f"{phi:.8f}", f"{phi - half:.8f}", f"{phi + half:.8f}",
            *((*(where or {}).get("pos", (0, 0, 0)), *(where or {}).get("rot", (0, 0, 0)), at.get(d.get("of"), -1), int(_num(d.get("seat"))),
               re.sub(r"\s+", "_", str(d.get("name") or "-"))) if faced else ()))))
        board_rows.append("\t".join(str(v) for v in (
            group, idx, typ, number, rnum, rt, radius, z, _num(d.get("det_r")), _num(d.get("det_z")), phi_n,
            int(_num(mg.get("number"))), slot, int(_num(zap.get("number"))), mg.get("port"), asad, co)))
        clash = set()
        for side, count, aget, base in ((1, "junction", "jaget", "jch"), (0, "ohmic", "oaget", "och")):
            n = int(_num(t.get(count)))
            if len(channels) + n > MAX_ROWS:
                raise ValueError(f"{typ} {count} {n}: more than {MAX_ROWS} channels")
            for strip in range(n):
                ch = signal_channel_to_aget_channel(int(_num(pin.get(base))) + slots.index(slot) * n + strip)
                key = (co, asad, int(_num(pin.get(aget))), ch)
                if owner.setdefault(key, d["id"]) != d["id"]:
                    clash.add(owner[key])
                ch_rows.append("\t".join(str(v) for v in (len(channels), *key, idx, phi_n, side, strip + 1)))
                channels.append([*key, idx, side, strip + 1])
        for who in sorted(clash):
            bad("dup_ch", who, cobo=co, asad=asad)

    files = {}
    if dets and not errors:
        texts = {"detector_mapping.txt": det_rows, "channel_mapping.txt": ch_rows, "board_mapping.txt": board_rows}
        files = {**{k: "\n".join(v) + "\n" for k, v in texts.items()}, **bundle(rec, {d["id"]: d for d in dets} if faced else {})}
    return {"dets": dets, "channels": channels, "errors": errors, "files": files}


def bundle(rec: dict, stood: dict = {}) -> dict:
    """The parameter files `lilak si_mapping` opens. `stood`: the detectors on faces as worked out, whose
    r, z and φ that editor is given as each one's own."""
    if len(rec.get("types") or []) * len(rec.get("pins") or []) > MAX_ROWS:     # each type goes out with its pins
        raise ValueError("too many board types and pins")
    types = {t.get("name"): t for t in rec.get("types") or []}
    groups, wires = {}, []

    def node(n, kind, label, i, x, data):
        return {"id": n["id"], "kind": kind, "label": label, "x": n.get("x", x), "y": n.get("y", 56 + i * 42), "z_order": i + 1, "data": data}

    def wire(n, to, port):
        return {"id": f"wire_{n['id']}", "from": {"node_id": n["id"], "port": "OUT"}, "to": {"node_id": to, "port": port}}

    ids = {b["id"] for b in rec.get("boards") or []}
    for i, d in enumerate(ordered(rec)):
        num = int(_num(d.get("group")))
        g = groups.setdefault(num, {"id": f"group_{num}", "name": d.get("gname") or f"Group {num + 1}", "group_preset": "Free", "nodes": [], "connections": []})
        g["nodes"].append(node(d, "detector", f"Detector {i}", i, 24, {
            **_give(d, DET), "group_number": num, "det_index": i, "detector_loaded": bool(_num(d.get("number"))), **(d.get("extra") or {}),
            **({"phi_center_deg": s["phi"], "phi_half_opening_deg": round(s["phi2"] - s["phi"], 4), "ring_radius_mm": s["radius"], "ring_z_mm": s["z"]} if (s := stood.get(d["id"])) else {})}))
        if d.get("mg") in ids:
            g["connections"].append(wire(d, d["mg"], d.get("slot")))
    home = next(iter(groups.values()), None)
    if home is None:
        home = groups[0] = {"id": "group_0", "name": "Group 1", "group_preset": "Free", "nodes": [], "connections": []}
    # A board stands in the group of a detector wired to it, else with the first.
    where = {d["mg"]: groups[int(_num(d.get("group")))] for d in reversed(ordered(rec)) if d.get("mg") in ids}
    for kind in KINDS:
        for b in rec.get("boards") or []:
            if b["kind"] == kind and b.get("to") in ids:
                where.setdefault(b["to"], where.get(b["id"], home))
    for i, b in enumerate(rec.get("boards") or []):
        t, n = types.get(b.get("type")) or {}, int(_num(b.get("number")))
        label = {"merging": t.get("merging") or f"{b.get('type')} Merging", "zap": t.get("zap") or f"{b.get('type')} ZAP/AsAd", "cobo": "COBO"}[b["kind"]]
        data = {**({} if b["kind"] == "cobo" else {"board_type": b.get("type")}), "board_number": n,
                **({"asad_number": int(_num(b.get("asad"), n))} if b["kind"] == "zap" else {}),
                **({"disabled_ports": b["off"]} if b.get("off") else {})}
        where.get(b["id"], home)["nodes"].append(node(b, b["kind"], f"{label} {n}", i, 360, data))
        if b.get("to") in ids:
            wires.append(wire(b, b["to"], b.get("port")))
    exp = {"id": "exp_1", "name": rec.get("name") or "mapping", "groups": list(groups.values()),
           "placeholders": rec.get("placeholders") or [], "loose_nodes": [], "board_connections": wires}
    boards = [{**{a: t.get(b, d) for a, b, d in TYPE},
               "merging_slots": [{"id": s.strip(), "label": s.strip()} for s in str(t.get("slots") or "").split(",") if s.strip()],
               "zap_pins": [{a: p.get(b, d) for a, b, d in PIN} for p in rec.get("pins") or [] if p.get("type") == t.get("name")]}
              for t in rec.get("types") or []]
    return {
        "si_mapping.conf": serialize_parameter_bundle("experiment", {"experiment": exp}),
        "detector_db.par": serialize_parameter_bundle("detector_db", {"detector_db": {"detectors": [{a: r.get(b, d) for a, b, d in DB} for r in rec.get("db") or []]}}),
        "placeholder_db.par": serialize_parameter_bundle("placeholder_db", {"placeholder_db": {"groups": [{a: r.get(b, d) for a, b, d in RING} for r in rec.get("rings") or []]}}),
        "group_db.par": serialize_parameter_bundle("group_db", {"group_db": {"groups": [
            {"name": "Free", "capacity": 0, "radius_mm": 0.0, "z_mm": 0.0, "phi_offset_deg": 0.0, "half_opening_deg": 10.0}]}}),
        "board_types.par": serialize_parameter_bundle("board_types", {"board_types": boards}),
    }

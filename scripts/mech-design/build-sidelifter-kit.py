"""Pack the approved Sidelifter assemblies into one body and three alternate fittings."""
import argparse
from hashlib import sha256
from importlib import import_module
from pathlib import Path

glb = import_module("modular-export")
ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "design/mechs/assets/sidelifter"
# Torso-local pivots, in metres. The side packs were modelled in torso space.
SOCKETS = [
    ("left-roof", [.151, .31, .076]),
    ("right-rack", [-.375, .264, -.073]),
    ("left-cheek", [.132, .082, .414]),
    ("right-cheek", [-.132, .082, .414]),
]


def extract_mesh(source, target, name):
    """Copy one rigid fitting, including its paint mask, without the duplicate hull."""
    doc, data = source
    out, binary = target
    mesh = next(m for m in doc["meshes"] if m["name"] == name)

    def copy(index):
        accessor = doc["accessors"][index]
        view = doc["bufferViews"][accessor["bufferView"]]
        start = view["byteOffset"]
        out["accessors"].append(dict(accessor, bufferView=len(out["bufferViews"])))
        out["bufferViews"].append(dict(view, byteOffset=len(binary)))
        binary.extend(data[start:start + view["byteLength"]])
        binary.extend(bytes(-len(binary) % 4))
        return len(out["accessors"]) - 1

    for part in mesh["primitives"]:
        part["indices"] = copy(part["indices"])
        part["attributes"] = {key: copy(index) for key, index in part["attributes"].items()}
    out["meshes"].append(mesh)
    return len(out["meshes"]) - 1


def cartridge(doc, slot, mesh, muzzle, columns=(), rows=()):
    nodes = doc["nodes"]
    socket, pivot = SOCKETS[slot]
    name = doc["meshes"][mesh]["name"]
    root = len(nodes)
    children = [root + 1, root + 2]
    nodes.append({"name": name, "children": children, "extras": {
        "socket": "rig_mount_" + socket, "tubeCount": len(columns) * len(rows)}})
    offset = [-v for v in pivot] if slot == 1 else [0, 0, 0]
    nodes.append({"name": name + "_plates", "mesh": mesh, "translation": offset})
    nodes.append({"name": name + "_muzzle", "translation": muzzle})
    for col in columns:
        for row in rows:
            pos = [muzzle[0] + col, muzzle[1] + row, muzzle[2]]
            children.append(len(nodes))
            nodes.append({"name": f"{name}_tube_{len(children)-3}", "translation": pos})
    return root


def pack(folder):
    base, data = glb.read_glb(SOURCE / "Sidelifter-A.glb")
    # Retain source joint indices and clips. Replace fitted nodes with sockets.
    nodes = base["nodes"]
    torso = nodes[7]
    assert torso["name"] == "rig_torso"
    del nodes[19:]
    torso["children"] = [18, 10, 19, 9, 8]
    nodes.append({})
    for slot, ((socket, pivot), mesh, index) in enumerate(zip(SOCKETS, [10, 9, 11, 8], [10, 19, 9, 8], strict=True)):
        if slot == 1:
            part = cartridge(base, slot, mesh, [0, .002, .215], [-.058, 0, .058], [-.03, .03])
        else:
            part = cartridge(base, slot, mesh, [0, .01, .333] if slot == 0 else [0, 0, .141])
        nodes[index] = {"name": "rig_mount_" + socket, "translation": pivot,
                        "extras": {"mountSlot": slot}, "children": [part]}
    cheeks = ["left_cheek", "right_cheek"]
    base["scenes"][0]["extras"] = {"fit_a": ["AC38", "missile_6", *cheeks]}
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / "pixel.glb"
    glb.write_glb(path, base, data)

    layout = {"fit_b": ["stream_6", "missile_6", *cheeks], "fit_c": ["Tempest", "rocket_4", *cheeks],
              "baseSha256": sha256(path.read_bytes()).hexdigest()}
    roots = []
    modules = {"asset": base["asset"], "scene": 0, "scenes": [{"nodes": roots, "extras": layout}],
               "materials": base["materials"], "meshes": [], "nodes": [], "bufferViews": [], "accessors": []}
    target = modules, bytearray()
    b = glb.read_glb(SOURCE / "Sidelifter-B.glb")
    c = glb.read_glb(SOURCE / "Sidelifter-C.glb")
    roots.append(cartridge(modules, 0, extract_mesh(b, target, "stream_6"), [0, .094, .22],
                           [-.035, .035], [-.068, 0, .068]))
    roots.append(cartridge(modules, 0, extract_mesh(c, target, "Tempest"), [0, .036, .51]))
    roots.append(cartridge(modules, 1, extract_mesh(c, target, "rocket_4"), [.022, -.001, .217],
                           [-.033, .033], [-.033, .033]))
    glb.write_glb(folder / "variants.glb", *target)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", required=True, type=Path)
    pack(parser.parse_args().out)

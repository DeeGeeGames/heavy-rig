"""Build Blackstep's split feet in ankle space for the fitted-body packer."""

import json
from itertools import chain

from pixel_mechs.export import Buffers, primitive, read_rows
from pixel_mechs.geometry import PlateMesh

AXLE = 140
PALETTE = {
    "sand": "e1c399", "khaki": "b79e7e", "hub": "da843d",
    "steel": "535259", "joint": "34343b",
}
PAINT = {"sand": [255, 255, 0, 255], "khaki": [255, 204, 0, 255]}


def values(buffers, index):
    return list(chain.from_iterable(read_rows(buffers, index)))


def split_foot(s):
    m = PlateMesh([], PALETTE)
    m.section = "foot"
    # The reverse knee loads a three-point base. A single rear spur leaves
    # daylight beneath the axle, opposite the two splayed forward pads.
    m.cylinder((-93, AXLE, 0), (93, AXLE, 0), 68, "joint", 12)
    m.cylinder((s * 91, AXLE, 0), (s * 104, AXLE, 0), 48, "steel", 12)
    m.cylinder((s * 102, AXLE, 0), (s * 111, AXLE, 0), 31, "hub", 10)
    m.hull_z([
        (-193, 0, 0, 43, 121, 17, 8), (-144, 0, 0, 67, 146, 18, 11),
        (-84, 0, 0, 87, 133, 19, 13), (-23, 0, 83, 155, 100, 16, 15),
    ], "joint")
    m.hull_z([
        (-190, 0, 32, 51, 117, 14, 6), (-148, 0, 43, 84, 142, 21, 9),
        (-77, 0, 59, 111, 116, 14, 13), (-52, 0, 79, 126, 86, 15, 9),
    ], "khaki", ("khaki", "steel"))
    for d in (-1, 1):
        # On the 158 mm axle, the sole starts at the 110 mm hinge and
        # rolls off at 239 mm, matching the original running contact.
        m.hull_z([
            (2, d * 45, 79, 157, 71, 12, 10),
            (72, d * 53, 16, 112, 93, 13, 13),
            (97, d * 58, 0, 75, 99, 17, 12),
            (184, d * 78, 0, 45, 92, 14, 9),
            (212, d * 81, 0, 33, 78, 12, 8),
        ], "joint")
        m.hull_z([
            (31, d * 49, 98, 149, 74, 13, 13),
            (79, d * 56, 51, 135, 97, 17, 18),
            (165, d * 73, 32, 87, 95, 15, 12),
            (211, d * 81, 25, 52, 74, 12, 8),
        ], lambda i, j: "khaki" if j in (0, 1, 7) else "sand", ("khaki", "khaki"))

    # The fitted-body packer batches surfaces by swatch. Normalize to one
    # ankle height so the source rig determines the size and floor contact.
    parts = []
    for name in PALETTE:
        color = m.colors[name]
        faces = [face for face in m.sections["foot"][0] if face[2] == color]
        buffers = Buffers()
        part = primitive(buffers, faces, 0, (0, AXLE, 0))

        parts.append({
            "color": color,
            "paint": PAINT.get(name, [0, 0, 0, 255]),
            "position": [coordinate * 1000 / AXLE for coordinate in values(buffers, part["attributes"]["POSITION"])],
            "normal": values(buffers, part["attributes"]["NORMAL"]),
            "index": values(buffers, part["indices"]),
        })
    return parts


if __name__ == "__main__":
    print(json.dumps({"rig_leg_left_foot": split_foot(1), "rig_leg_right_foot": split_foot(-1)}))

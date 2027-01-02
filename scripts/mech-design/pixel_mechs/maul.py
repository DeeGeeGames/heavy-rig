"""Maul breacher plates, fitted to the shared articulated source rig."""

from copy import deepcopy

from .maul_forearm import LAUNCHER, build as forearm, frame, polygon_z, recess
from .geometry import PlateMesh, clipped_rect
from .kestrel import barrel_ring
from .strike_foot import strike_foot

PALETTE = {
    "oxide": "bb605b",
    "redshade": "854748",
    "coal": "40414a",
    "porcelain": "d2d3cc",
    "silver": "b4b5b4",
    "steel": "77777a",
    "hot": "faad54",
    "optic": "4fd6d2",
    "plasma": "9b82d5",
}
VISOR_EMISSIVE = [0.44, 0.15, 0.015]
GUN_TIP = 154


def inboard_center(sign):
    # Pivot at the port lip so a tracking emitter clears the folded chest.
    return sign * 188, 870, 68


def prepare_source(source):
    """Keep the original joint hierarchy, clip indices and physical exit names."""
    source = deepcopy(source)
    nodes = source["nodes"]
    mesh = PlateMesh(nodes, PALETTE)
    torso_index = mesh.by_name["rig_torso"]
    origin = mesh.anchor("rig_torso")
    for side, sign in (("left", 1), ("right", -1)):
        # Open the stance and splay the gauntlets clear of the hips.
        nodes[mesh.by_name[f"rig_leg_{side}_shin"]]["translation"] = [sign * .047, -.165, .097]
        nodes[mesh.by_name[f"rig_leg_{side}_foot"]]["translation"] = [sign * .060, -.250, -.047]
        pod = nodes[mesh.by_name[f"rig_mount_{side}-pod"]]
        pod["translation"] = [sign * .356, .041, .085]
        exit_reach = (LAUNCHER - mesh.anchor(pod["name"])[2]) * .001
        for index in pod["children"]:
            child = nodes[index]
            if child["name"].startswith(("muzzle_", "physical_exit_")):
                child["translation"][2] = exit_reach
        pivot = inboard_center(sign)
        mount_index = len(nodes)
        geometry_index, muzzle_index = mount_index + 1, mount_index + 2
        nodes[torso_index]["children"].append(mount_index)
        nodes.extend([
            {"name": f"rig_mount_{side}-inboard", "translation": [(a - b) * .001 for a, b in zip(pivot, origin)],
             "children": [geometry_index, muzzle_index]},
            {"name": f"geometry_maul_mount_{side}-inboard", "mesh": 0},
            {"name": f"muzzle_{side}-inboard", "translation": [0, 0, (GUN_TIP - pivot[2]) * .001]},
        ])
    return source


def inboard_receiver(mesh, sign):
    x, y, pivot = inboard_center(sign)
    mesh.hull_z(
        [(pivot - 16, x, y - 31, y + 31, 62, 10, 10),
         (63, x, y - 31, y + 31, 62, 10, 10),
         (85, x, y - 28, y + 28, 58, 9, 9)],
        "coal", ("cast", "joint"),
    )
    return x, y, 85


def inboard_gun(mesh, side, sign):
    mesh.section = f"geometry_maul_mount_{side}-inboard"
    x, y, front = inboard_receiver(mesh, sign)
    mesh.cylinder((x, y, front - 1), (x, y, front + 16), 32, "joint", 10)
    # The center barrel carries the firing origin in this five-barrel cluster.
    for dx, dy in ((0, 0), (-15, 15), (15, 15), (-15, -15), (15, -15)):
        x1, y1 = x + dx, y + dy
        end = barrel_ring(x1, y1, GUN_TIP, 10)
        mesh.join([barrel_ring(x1, y1, front + 15, 10), end], "cast", (None, None))
        hole = barrel_ring(x1, y1, GUN_TIP, 6.8)
        frame(mesh, end, hole, "steel")
        recess(mesh, hole, barrel_ring(x1, y1, GUN_TIP - 17, 6.8), "bore")


def cab(mesh):
    # The forward brow leaves only the gold strip of armoured glass exposed.
    mesh.hull_z([
        (-243, 0, 825, 920, 146, 19, 16),
        (-156, 0, 820, 966, 170, 25, 19),
        (-11, 0, 815, 951, 166, 21, 21),
        (95, 0, 819, 928, 144, 19, 13),
        (120, 0, 839, 903, 130, 14, 12),
    ], "coal", ("joint", "shadow"))
    mesh.hull_z([
        (117, 0, 850, 888, 104, 10, 10),
        (126, 0, 853, 884, 96, 10, 8),
    ], "hot")
    mesh.hull_z([
        (-48, 0, 911, 963, 168, 19, 10),
        (110, 0, 892, 929, 148, 14, 9),
        (142, 0, 888, 907, 122, 9, 5),
    ], "coal", ("cast", "joint"))


def breastplate(mesh):
    # The top edge forms a recessed sill beneath the canopy. Fold the front
    # into a continuous V, carrying both tips up to the two inboard receivers.
    for sign in (-1, 1):
        def cheek(x, z, low, high, sill, lip):
            return [(sign * x, low + 26, -43), (sign * x, low, z - 27),
                    (sign * x, low + 9, z), (sign * x, high, z),
                    (sign * x, sill, lip), (sign * x, sill + 6, -43)]
        mesh.join([
            cheek(0, 163, 660, 744, 823, 98),
            cheek(63, 138, 697, 780, 823, 100),
            cheek(109, 120, 736, 808, 882, 51),
            cheek(147, 88, 747, 806, 879, 43),
            cheek(154, 54, 757, 797, 843, 23),
        ], "porcelain", (None, "porcelain"))
        mesh.hull_z([
            (-166, sign * 112, 805, 924, 76, 12, 12),
            (-21, sign * 111, 802, 914, 75, 12, 13),
            (61, sign * 106, 786, 881, 64, 12, 17),
            (103, sign * 92, 783, 835, 50, 11, 9),
        ], "porcelain")


def shoulder(mesh, sign):
    # The high trailing corners of these guards are the highest points in
    # the silhouette. The front lips stop above the exposed ram cylinder.
    mesh.cylinder((sign * 123, 833, -121), (sign * 326, 833, -121), 72, "joint", 10)
    mesh.hull_z([
        (-291, sign * 346, 913, 980, 104, 19, 16),
        (-248, sign * 343, 858, 1000, 158, 27, 23),
        (-108, sign * 324, 843, 968, 175, 27, 21),
        (12, sign * 315, 767, 919, 168, 19, 20),
        (77, sign * 294, 788, 862, 124, 15, 11),
    ], lambda i, j: "redshade" if j in (0, 1, 7) else "oxide")
    mesh.beam((sign * 287, 823, -150), (sign * 354, 664, -50), 102, 118, "joint")
    mesh.beam((sign * 308, 820, -77), (sign * 352, 749, -17), 88, 94, "cast")
    mesh.cylinder((sign * 356, 823, -56), (sign * 356, 771, 2), 46, "joint")
    mesh.cylinder((sign * 290, 691, -45), (sign * 449, 691, -45), 75, "joint", 12)
    mesh.cylinder((sign * 447, 691, -45), (sign * 464, 691, -45), 53, "cast", 12)
    # A dark recess belongs to the body, even when no cartridge is installed.
    x, y, _ = inboard_center(sign)
    mesh.hull_z([
        (-166, x, y - 87, y + 33, 114, 18, 18),
        (-38, x, y - 78, y + 51, 106, 17, 17),
        (68, x, y - 64, y + 46, 95, 15, 16),
    ], "coal", ("cast", None))
    outer = polygon_z(clipped_rect(x, y - 9, 95, 110, 15, 16), 68)
    inner = polygon_z(clipped_rect(x, y, 72, 72, 11, 11), 68)
    frame(mesh, outer, inner, "cast")
    recess(mesh, inner, polygon_z(clipped_rect(x, y, 68, 68, 11, 11), 49), "shadow")


def torso(mesh):
    mesh.section = "geometry_maul_torso"
    mesh.cylinder((0, 623, -130), (0, 704, -130), 103, "joint", 14)
    mesh.hull_y([
        (657, 0, -101, 206, 232, 39, 28),
        (693, 0, -76, 271, 306, 37, 42),
        (754, 0, -69, 384, 350, 62, 56),
        (833, 0, -89, 340, 356, 56, 44),
        (903, 0, -109, 264, 286, 41, 41),
    ], "coal")
    cab(mesh)
    breastplate(mesh)
    # Rear cooling block between the swept-back shoulder tips.
    mesh.hull_z([
        (-328, 0, 753, 872, 190, 18, 17),
        (-280, 0, 724, 933, 228, 32, 29),
        (-205, 0, 725, 941, 216, 24, 27),
    ], "redshade", ("joint", "redshade"))
    for y in (779, 810, 841):
        mesh.hull_z([(-327, 0, y - 5, y + 10, 148, 6, 4),
                     (-343, 0, y - 10, y + 2, 138, 5, 4)], "cast")
    for sign in (-1, 1):
        shoulder(mesh, sign)


def pelvis(mesh):
    mesh.section = "geometry_maul_pelvis"
    mesh.cylinder((0, 586, -130), (0, 637, -130), 129, "cast", 14)
    mesh.hull_y([
        (479, 0, -122, 140, 186, 24, 29),
        (520, 0, -126, 191, 245, 26, 33),
        (577, 0, -126, 236, 261, 34, 39),
        (618, 0, -129, 211, 253, 30, 42),
    ], "joint")
    mesh.hull_y([
        (492, 0, -37, 88, 114, 17, 19),
        (544, 0, -23, 138, 137, 23, 26),
        (595, 0, -31, 154, 144, 27, 25),
        (618, 0, -49, 124, 112, 18, 18),
    ], "coal")


def leg(mesh, side, sign):
    hx, hy, hz = mesh.anchor(f"rig_leg_{side}_thigh")
    kx, ky, kz = mesh.anchor(f"rig_leg_{side}_shin")
    ax, ay, az = mesh.anchor(f"rig_leg_{side}_foot")
    mesh.section = f"geometry_maul_leg_{side}_thigh"
    mesh.cylinder((hx - sign * 104, hy, hz), (hx + sign * 45, hy, hz), 61, "joint", 10)
    mesh.hull_y([
        (394, kx, -47, 129, 134, 17, 21),
        (441, kx, -66, 149, 159, 19, 23),
        (516, hx + sign * 7, -121, 152, 172, 24, 26),
        (563, hx, -138, 111, 136, 20, 22),
    ], lambda i, j: "steel" if j in (3, 4, 5) else "coal")
    mesh.section = f"geometry_maul_leg_{side}_shin"
    # Large, exposed circular bearings set off the folded knee guards.
    mesh.cylinder((kx - sign * 79, ky, kz), (kx + sign * 83, ky, kz), 68, "joint", 12)
    mesh.cylinder((kx + sign * 80, ky, kz), (kx + sign * 94, ky, kz), 49, "cast", 12)
    mesh.cylinder((kx - sign * 78, ky, kz), (kx - sign * 86, ky, kz), 46, "cast", 12)
    mesh.hull_z([
        (-69, kx, 300, 430, 104, 15, 17),
        (-3, kx, 288, 441, 127, 20, 20),
        (61, kx, 332, 412, 95, 13, 13),
    ], "oxide")
    mesh.beam((kx, ky, kz), (ax, ay, az), 106, 113, "joint")
    # The greave has a dark central notch between its two red side rails.
    mesh.hull_y([
        (115, ax, -86, 174, 162, 18, 23),
        (165, ax, -78, 203, 206, 29, 31),
        (219, ax - sign * 10, -95, 182, 172, 29, 25),
        (289, kx, -109, 162, 151, 23, 22),
        (321, kx, -102, 133, 101, 17, 17),
    ], "oxide")
    for dx in (-1, 1):
        mesh.hull_y([
            (160, ax + dx * 60, -49, 54, 91, 10, 12),
            (236, kx + sign * 21 + dx * 62, -55, 47, 117, 10, 15),
            (298, kx + dx * 58, -66, 40, 100, 9, 13),
        ], "oxide")
    mesh.section = f"geometry_maul_leg_{side}_foot"
    strike_foot(mesh, (ax, ay, az), sign, size=1, armor="oxide", shade="redshade", frame="coal")


def build(mesh):
    torso(mesh)
    pelvis(mesh)
    for side, sign in (("left", 1), ("right", -1)):
        mesh.section = f"geometry_maul_mount_{side}-pod"
        forearm(mesh, side, "launcher")
        inboard_gun(mesh, side, sign)
        leg(mesh, side, sign)

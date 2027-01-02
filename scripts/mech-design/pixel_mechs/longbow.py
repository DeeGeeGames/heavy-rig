"""Longbow. A swept radiator balances a shoulder-braced precision gun."""

from .geometry import average, clipped_rect, minus, ring_z
from .kestrel import tube

PALETTE = {
    "plum": "69456b",
    "berry": "553759",
    "umber": "3d2c42",
    "bone": "ebd9be",
    "joint": "35323f",
    "rail": "55525e",
    "silver": "b2aca6",
    "glass": "ff9c1d",
    "ceramic": "b05cc7",
    "aqua": "82c7bc",
}
PAINT = {"plum": (1, 1), "berry": (1, 0.81), "umber": (1, 0.63), "bone": (2, 1)}
PELVIS = (0, 547, -9)
TORSO = (0, 605, -9)
HIP = (114, 547, -9)
KNEE = (214, 373, 94)
ANKLE = (298, 105, -9)
SOCKETS = (
    ("rig_mount_left-accelerator", (279, 725, -81)),
    ("rig_mount_right-compact-offhand", (-247, 636, 71)),
)
SLOTS = (1, 2, 2)


def plum_shell(segment, edge):
    return "umber" if edge in (0, 1, 7) else "plum"


def nacelle(m):
    # Keep the three graphite cooling plates on a continuous, climbing spine.
    m.hull_z(
        [
            (-447, 0, 915, 1050, 228, 36, 34),
            (-405, 0, 877, 1095, 284, 45, 41),
            (-283, 0, 862, 1050, 302, 48, 38),
            (-104, 0, 805, 983, 296, 40, 34),
            (-18, 0, 787, 954, 281, 38, 31),
            (92, 0, 774, 910, 222, 30, 27),
            (207, 0, 769, 855, 144, 19, 16),
            (265, 0, 779, 809, 95, 13, 9),
        ],
        plum_shell,
        ("berry", "berry"),
    )
    for z, y in ((-404, 1095), (-295, 1054), (-186, 1014)):
        m.hull_z(
            [
                (z, 0, y - 21, y + 17, 190, 20, 10),
                (z + 18, 0, y - 26, y + 36, 211, 27, 15),
                (z + 77, 0, y - 46, y + 10, 211, 27, 15),
                (z + 103, 0, y - 51, y - 25, 191, 19, 9),
            ],
            "rail",
            ("joint", "joint"),
        )
    m.hull_z(
        [(-445, 0, 930, 1035, 205, 20, 18), (-452, 0, 934, 1031, 196, 19, 17)],
        "joint", ("joint", "shadow"),
    )
    for y in (952, 983, 1014):
        m.beam((-87, y, -453), (87, y, -453), 13, 19, "rail")

    # The pilot's brow overhangs the wraparound windscreen and ivory nose.
    m.hull_z(
        [
            (74, 0, 886, 925, 141, 17, 10),
            (151, 0, 844, 898, 125, 13, 12),
            (210, 0, 806, 859, 91, 10, 12),
            (269, 0, 782, 813, 54, 8, 8),
        ],
        "bone",
    )
    m.hull_z(
        [
            (-63, 0, 935, 997, 115, 15, 12),
            (22, 0, 921, 989, 154, 19, 14),
            (133, 0, 885, 938, 150, 17, 10),
            (172, 0, 875, 919, 96, 11, 9),
        ],
        "joint",
    )
    m.hull_z(
        [
            (64, 0, 909, 961, 154, 17, 9),
            (136, 0, 885, 940, 159, 14, 7),
            (186, 0, 866, 924, 103, 8, 6),
        ],
        "glass",
    )
    m.hull_z(
        [
            (-76, 0, 951, 980, 91, 11, 9),
            (-44, 0, 947, 1013, 142, 20, 14),
            (4, 0, 949, 1006, 166, 21, 15),
            (136, 0, 928, 958, 168, 15, 8),
            (183, 0, 918, 937, 111, 9, 5),
        ],
        "bone",
    )


def torso(m):
    m.section = "rig_torso"
    m.cylinder((0, 595, -9), (0, 665, -9), 70, "joint", 12)
    m.cylinder((0, 611, -9), (0, 631, -9), 84, "rail", 12)
    m.hull_y(
        [
            (627, 0, -10, 132, 143, 27, 23),
            (687, 0, -17, 202, 207, 36, 40),
            (792, 0, -33, 231, 291, 40, 52),
            (893, 0, -97, 245, 318, 47, 56),
        ],
        "joint",
    )
    for s in (-1, 1):
        m.beam((s * 74, 685, -58), (s * 77, 926, -351), 65, 86, "berry")
        m.cylinder((s * 85, 823, -37), (s * 232, 823, -37), 59, "joint", 12)
        m.cylinder((s * 131, 823, -37), (s * 187, 823, -37), 72, "bone", 10)
        m.cylinder((s * 185, 823, -37), (s * 205, 823, -37), 55, "rail", 12)
    nacelle(m)

    # The main trunnion and the return arm remain when the gun is removed.
    m.beam((218, 826, -34), (252, 748, -92), 73, 81, "plum")
    m.cylinder((206, 725, -81), (294, 725, -81), 75, "joint", 12)
    m.cylinder((220, 725, -81), (249, 725, -81), 83, "bone", 10)
    m.cylinder((289, 725, -81), (304, 725, -81), 49, "rail", 12)

    # The unarmed right service clamp sits inside B/C's offhand adapter.
    m.beam((-213, 826, -37), (-226, 721, 6), 68, 76, "joint")
    m.cylinder((-262, 728, 4), (-187, 728, 4), 43, "rail", 10)
    m.hull_y(
        [
            (640, -245, 62, 63, 79, 11, 11),
            (675, -244, 56, 86, 97, 15, 15),
            (739, -224, 4, 77, 89, 12, 13),
        ],
        "plum",
    )
    m.hull_z(
        [(50, -247, 599, 654, 65, 9, 11), (93, -247, 585, 654, 76, 12, 11),
         (127, -247, 588, 637, 63, 9, 10)],
        "joint",
    )
    m.hull_z(
        [(78, -247, 626, 665, 58, 8, 7), (117, -247, 611, 664, 67, 8, 9),
         (140, -247, 602, 643, 51, 7, 7)],
        "bone",
    )


def leg(m, side, s):
    hx, hy, hz = HIP
    kx, ky, kz = KNEE
    ax, ay, az = ANKLE
    m.section = f"rig_leg_{side}_thigh"
    m.cylinder((s * (hx - 46), hy, hz), (s * (hx + 35), hy, hz), 45, "joint", 12)
    m.beam((s * hx, hy, hz), (s * kx, ky, kz), 73, 79, "joint")
    m.hull_y(
        [
            (388, s * 208, 81, 92, 109, 16, 19),
            (437, s * 196, 68, 123, 138, 22, 24),
            (546, s * 154, -2, 123, 159, 22, 26),
            (592, s * 142, -21, 83, 113, 14, 17),
        ],
        plum_shell,
    )
    m.section = f"rig_leg_{side}_shin"
    m.cylinder((s * (kx - 53), ky, kz), (s * (kx + 64), ky, kz), 57, "joint", 12)
    m.cylinder((s * (kx + 63), ky, kz), (s * (kx + 76), ky, kz), 42, "rail", 12)
    m.beam((s * kx, ky, kz), (s * ax, ay, az), 61, 66, "joint")
    m.hull_y(
        [
            (106, s * 296, -11, 80, 87, 15, 15),
            (192, s * 270, 3, 99, 119, 19, 21),
            (307, s * 243, 18, 124, 138, 23, 21),
            (357, s * 224, 31, 95, 99, 17, 18),
        ],
        plum_shell,
    )
    # Separate the shorter porcelain greave from the knee to expose the piston.
    m.cylinder((s * 268, 207, 71), (s * 218, 355, 124), 19, "silver", 10)
    m.hull_y(
        [
            (114, s * 296, 39, 68, 67, 12, 10),
            (152, s * 285, 51, 85, 78, 15, 13),
            (247, s * 256, 83, 87, 77, 13, 12),
            (263, s * 254, 79, 68, 61, 11, 10),
        ],
        "bone",
    )
    m.hull_y(
        [
            (327, s * 222, 140, 69, 65, 11, 10),
            (356, s * 215, 146, 94, 82, 14, 14),
            (416, s * 200, 131, 98, 78, 16, 14),
            (443, s * 195, 105, 78, 60, 12, 10),
        ],
        "bone",
    )

    m.section = f"rig_leg_{side}_foot"
    m.cylinder((s * (ax - 49), ay, az), (s * (ax + 55), ay, az), 49, "joint", 10)
    m.cylinder((s * (ax + 53), ay, az), (s * (ax + 63), ay, az), 34, "rail", 10)
    m.hull_z(
        [
            (-162, s * ax, 0, 51, 127, 17, 10),
            (-127, s * ax, 0, 81, 163, 23, 13),
            (-43, s * ax, 0, 87, 177, 26, 15),
            (33, s * ax, 0, 65, 159, 20, 13),
            (150, s * ax, 0, 32, 162, 17, 7),
        ],
        lambda i, j: "rail" if i == 3 else plum_shell(i, j),
        ("berry", "joint"),
    )
    for shift in (-56, 56):
        x = s * ax + shift
        m.hull_z(
            [(12, x, 0, 69, 57, 7, 11), (48, x, 0, 84, 65, 10, 13),
             (143, x, 0, 46, 64, 10, 7), (167, x, 0, 23, 63, 8, 5)],
            lambda i, j: "joint" if j in (0, 1, 7) else "bone",
            ("berry", "bone"),
        )


def body(m):
    torso(m)
    m.section = "rig_pelvis"
    m.cylinder((0, 538, -9), (0, 609, -9), 69, "joint", 12)
    m.cylinder((-137, 547, -9), (137, 547, -9), 42, "rail", 12)
    m.hull_y(
        [
            (495, 0, 11, 73, 89, 11, 14),
            (532, 0, 10, 101, 111, 16, 19),
            (568, 0, 1, 111, 114, 17, 19),
            (584, 0, -7, 95, 99, 13, 15),
        ],
        "bone",
    )
    for side, s in (("left", 1), ("right", -1)):
        leg(m, side, s)


def brace(m, variant):
    if variant == "a":
        return
    m.beam((-240, 746, 4), (-290, 681, 47), 35, 38, "rail")
    m.beam((-290, 681, 47), (-288, 629, 88), 27, 33, "joint")
    m.hull_z(
        [
            (41, -247, 587, 654, 85, 12, 11),
            (87, -247, 577, 681, 104, 17, 17),
            (137, -247, 587, 663, 96, 14, 15),
            (149, -247, 601, 658, 84, 13, 12),
        ],
        "berry",
        ("rail", "joint"),
    )
    m.cylinder((-309, 636, 82), (-294, 636, 82), 32, "rail", 10)


def cradle(m, x, y):
    # Both primary cartridges pivot about the outboard pin. The triangular
    # brace belongs to the cartridge so it tracks a laser's changing elevation.
    m.hull_z(
        [
            (-260, x, y - 38, y + 47, 81, 13, 14),
            (-221, x, y - 61, y + 74, 117, 19, 23),
            (-133, x, y - 64, y + 78, 127, 19, 23),
            (-88, x, y - 57, y + 79, 119, 17, 18),
        ],
        "plum", ("berry", "joint"),
    )
    m.hull_z(
        [
            (-160, x, y - 61, y + 61, 132, 21, 20),
            (-112, x, y - 71, y + 79, 141, 22, 25),
            (-72, x, y - 61, y + 75, 139, 22, 22),
        ],
        "bone",
    )
    m.hull_z(
        [
            (-95, x, y - 51, y + 68, 129, 17, 17),
            (3, x, y - 46, y + 76, 117, 14, 16),
            (88, x, y - 46, y + 43, 107, 12, 12),
        ],
        "joint",
    )
    for z in (-27, 0, 27):
        m.beam((x + 57, y + 7, z), (x + 57, y + 53, z), 13, 16, "rail")
    m.beam((x + 66, y, -81), (x + 55, y - 104, -23), 29, 32, "rail")
    m.beam((x + 55, y - 104, -23), (x + 35, y - 31, 113), 30, 31, "rail")
    m.cylinder((x + 37, y - 104, -23), (x + 77, y - 104, -23), 25, "joint", 10)
    m.cylinder((x + 74, y - 104, -23), (x + 81, y - 104, -23), 15, "rail", 10)
    m.cylinder((x + 50, y, -81), (x + 84, y, -81), 46, "joint", 12)
    m.cylinder((x + 81, y, -81), (x + 96, y, -81), 34, "rail", 12)
    m.beam((x + 61, y, -79), (x + 54, y - 17, 117), 30, 21, "bone")


def particle(m, x, y):
    # 420 mm of exposed rail between the cradle shoulder and ceramic window.
    lip = 35 + 420
    m.hull_z(
        [
            (35, x, y - 50, y + 52, 109, 14, 15),
            (138, x, y - 45, y + 48, 98, 13, 12),
            (lip - 54, x, y - 41, y + 41, 82, 12, 10),
            (lip - 16, x, y - 41, y + 41, 82, 12, 10),
        ],
        lambda i, j: "berry" if i == 2 else "joint",
        ("joint", "joint"),
    )
    for s in (-1, 1):
        m.hull_z(
            [
                (19, x, y + s * 44 - 12, y + s * 44 + 12, 113, 9, 5),
                (117, x, y + s * 40 - 14, y + s * 40 + 14, 110, 10, 6),
                (lip - 31, x, y + s * 39 - 12, y + s * 39 + 12, 96, 9, 5),
                (lip - 14, x, y + s * 38 - 11, y + s * 38 + 11, 94, 9, 5),
            ],
            "bone",
        )
    rim = ring_z((lip, x, y - 49, y + 49, 94, 15, 15))
    m.join([ring_z((lip - 19, x, y - 52, y + 52, 98, 12, 12)), rim], "bone", ("bone", None))
    opening = [(*p, lip + 2) for p in clipped_rect(x, y, 70, 70, 9, 9)]
    bed = [(*p, lip - 7) for p in clipped_rect(x, y, 66, 66, 8, 8)]
    for j in range(8):
        k = (j + 1) % 8
        m.face([rim[j], rim[k], opening[k], opening[j]], (0, 0, 1), "bone")
        wall = [opening[j], opening[k], bed[k], bed[j]]
        m.face(wall, minus((x, y, lip), average(wall)), "joint")
    m.face(bed, (0, 0, 1), "ceramic")
    return (x, y, lip + 2), ()


def rifle(m, x, y):
    # Measure the rifle barrel from the end of the longer ballistic housing.
    lip = 249 + 268.5
    m.hull_z(
        [
            (45, x, y - 39, y + 49, 105, 16, 14),
            (135, x, y - 41, y + 44, 95, 14, 15),
            (208, x, y - 32, y + 38, 80, 13, 12),
            (249, x, y - 30, y + 30, 75, 12, 11),
        ],
        "plum", ("joint", "rail"),
    )
    m.hull_z(
        [(69, x, y + 39, y + 58, 79, 8, 4), (176, x, y + 32, y + 51, 79, 8, 4),
         (222, x, y + 27, y + 39, 69, 8, 3)],
        "bone",
    )
    m.cylinder((x, y, 234), (x, y, lip - 45), 22, "rail", 12)
    m.cylinder((x, y, 238), (x, y, 304), 32, "joint", 12)
    tube(m, x, y, lip - 58, lip, 31, 12)
    return (x, y, lip), ()


def cartridge(m, variant, slot):
    x, y, z = SOCKETS[slot][1]
    if slot == 0:
        cradle(m, x, y)
        return rifle(m, x, y) if variant == "b" else particle(m, x, y)
    if variant == "b":
        m.hull_z(
            [
                (z + 49, x, y - 28, y + 23, 61, 8, 9),
                (z + 79, x, y - 37, y + 36, 83, 12, 11),
                (z + 132, x, y - 30, y + 29, 69, 10, 11),
                (z + 165, x, y - 25, y + 22, 57, 9, 9),
            ],
            lambda i, j: "bone" if i == 2 and j in (3, 4, 5) else plum_shell(i, j),
            ("joint", "rail"),
        )
        m.hull_z([(235, x, y - 17, y + 16, 44, 6, 6), (243, x, y - 14, y + 14, 38, 5, 4)], "joint", ("rail", "aqua"))
        return (x, y, 243), ()
    m.hull_z(
        [
            (z + 47, x, y - 26, y + 34, 81, 11, 9),
            (z + 81, x, y - 41, y + 48, 121, 17, 15),
            (z + 139, x, y - 41, y + 49, 129, 18, 15),
        ],
        plum_shell, ("joint", "joint"),
    )
    for dx in (-29, 29):
        tube(m, x + dx, y, 209, 237, 22, 10)
    m.hull_z(
        [
            (159, x, y + 38, y + 51, 93, 9, 4),
            (204, x, y + 33, y + 50, 96, 10, 4),
            (226, x, y + 22, y + 35, 88, 9, 4),
        ],
        "bone",
    )
    return (x, y, 237), ((x - 29, y, 237), (x + 29, y, 237))

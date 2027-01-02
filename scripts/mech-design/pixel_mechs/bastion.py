"""Bastion. Two armored casemates and a raised central cab on braced legs."""

from .geometry import average, clipped_rect, minus, ring_z
from .kestrel import barrel_ring, tube
from .strike_foot import strike_foot

PALETTE = {
    "tide": "507e77", "deep": "385e5e", "foam": "e5d9c5", "steel": "666771",
    "cast": "454650", "joint": "32313b", "shadow": "1e202a", "bore": "10101a",
    "silver": "909198", "glass": "ffa325", "shine": "ffcf69", "lens": "54c8c0",
}
PAINT = {"tide": (1, 1), "deep": (1, .70), "foam": (2, 1)}
PELVIS = (0, 409, -23)
TORSO = (0, 504, -23)
HIP = (168, 424, -23)
KNEE = (189, 259, 61)
ANKLE = (213, 84, -23)
BATTERY = 239
SOCKETS = (("rig_mount_left-battery", (BATTERY, 660, 138)), ("rig_mount_right-battery", (-BATTERY, 660, 138)))
SLOTS = (2, 2, 2)


def recess(m, outer, inner, depth, sill):
    """The lip stays on the hull when its cartridge is removed."""
    back = [(x, y, z - depth) for x, y, z in inner]
    m.join([outer, inner], lambda i, j: sill if j == 0 else "joint", (None, None))
    center = average(inner + back)
    for j, point in enumerate(inner):
        k = (j + 1) % len(inner)
        wall = [point, inner[k], back[k], back[j]]
        m.face(wall, minus(center, average(wall)), "shadow")
    m.face(back, (0, 0, 1), "bore")


def shield(m, s):
    # Each rising back plate overlaps a lower hood. The break in the slope
    # between them should be readable even from the overhead camera.
    x = s * BATTERY
    paint = "foam" if s > 0 else "tide"
    outer = [
        (-166, x, 611, 780, 152, 26, 23),
        (-108, x, 587, 827, 179, 36, 37),
        (-32, x, 578, 832, 197, 38, 37),
        (38, x, 579, 804, 199, 35, 33),
        (50, x, 582, 787, 186, 32, 31),
        (72, x, 582, 766, 178, 31, 34),
    ]
    m.hull_z(outer, lambda i, j: "deep" if j == 0 else "cast" if i == 4 else paint, ("deep", "joint"))
    hood = [
        (58, x, 578, 788, 189, 32, 32),
        (92, x, 573, 786, 202, 34, 38),
        (151, x, 568, 769, 207, 32, 37),
        (169, x, 568, 753, 199, 30, 34),
    ]
    m.hull_z(hood, lambda i, j: "tide" if j == 0 else paint, ("joint", None))
    recess(m, ring_z(hood[-1]), ring_z((169, x, 584, 737, 170, 23, 27)), 80, "tide")

    # Smaller inner ports accept either the paired Rattlers or C's lasers.
    inner = [
        (-125, s * 105, 592, 755, 107, 15, 27),
        (34, s * 102, 586, 774, 88, 12, 24),
        (129, s * 101, 590, 748, 84, 10, 22),
        (166, s * 101, 596, 723, 78, 10, 14),
    ]
    m.hull_z(inner, "cast", ("joint", None))
    recess(m, ring_z(inner[-1]), ring_z((166, s * 101, 612, 708, 64, 7, 9)), 113, "joint")
    # Louvered covers break up the paired rear armor faces.
    m.hull_z([(-160, x, 622, 775, 143, 21, 23), (-180, x, 632, 765, 130, 17, 14)],
             "joint", ("joint", "shadow"))
    for y in (660, 700, 740):
        m.hull_z([(-177, x, y - 9, y + 10, 109, 9, 4), (-189, x, y - 10, y + 3, 101, 7, 4)], "cast")


def torso(m):
    m.section = "rig_torso"
    m.cylinder((0, 482, -23), (0, 569, -23), 83, "joint", 14)
    m.cylinder((0, 502, -23), (0, 536, -23), 91, "cast", 14)
    m.hull_z([
        (-171, 0, 597, 774, 242, 42, 37),
        (-91, 0, 540, 790, 340, 53, 53),
        (31, 0, 533, 757, 314, 47, 53),
        (128, 0, 551, 735, 135, 22, 37),
        (161, 0, 568, 712, 114, 25, 29),
    ], "joint", ("deep", "shadow"))
    for s in (1, -1):
        shield(m, s)
        m.hull_z([
            (-141, 74 * s, 724, 803, 68, 11, 15),
            (-77, 76 * s, 749, 839, 60, 13, 19),
            (20, 75 * s, 744, 839, 52, 12, 14),
            (111, 67 * s, 737, 801, 46, 8, 11),
            (158, 65 * s, 738, 783, 39, 8, 9),
        ], "tide", ("deep", "deep"))
    # The keel flares over the recessed inboard guns to protect the cockpit.
    m.hull_y([
        (553, 0, 130, 44, 116, 8, 18), (610, 0, 139, 69, 120, 12, 16),
        (686, 0, 135, 96, 140, 12, 22), (743, 0, 140, 146, 140, 19, 32),
        (781, 0, 131, 166, 153, 20, 33), (806, 0, 108, 160, 119, 17, 23),
    ], lambda i, j: "deep" if i == 0 or j == 0 else "tide", ("deep", "tide"))
    # The amber pane slopes forward under a short, dark visor.
    m.hull_z([
        (-153, 0, 758, 863, 106, 19, 25), (-95, 0, 769, 910, 118, 21, 30),
        (27, 0, 789, 905, 119, 20, 30), (91, 0, 785, 867, 114, 16, 18),
    ], "tide", ("deep", "joint"))
    m.hull_z([
        (15, 0, 760, 887, 109, 17, 15), (100, 0, 757, 877, 110, 16, 17),
        (142, 0, 781, 848, 104, 13, 10), (160, 0, 782, 840, 101, 12, 10),
    ], "cast", ("joint", "shadow"))
    m.hull_z([(117, 0, 806, 849, 98, 9, 5), (166, 0, 805, 840, 74, 5, 5)],
             "joint", ("shadow", "glass"))
    m.patch([(-30, 835, 167), (29, 835, 167), (25, 839, 167), (-26, 839, 167)], "shine")
    m.hull_z([(34, 0, 840, 891, 104, 19, 14), (140, 0, 842, 878, 109, 16, 11),
              (176, 0, 841, 861, 104, 11, 8)], "cast", ("joint", "joint"))


def leg(m, side, s):
    prefix = f"rig_leg_{side}_"
    hx, hy, hz = HIP
    kx, ky, kz = KNEE
    ax, ay, az = ANKLE
    hip, knee, ankle = (s * hx, hy, hz), (s * kx, ky, kz), (s * ax, ay, az)
    m.section = prefix + "thigh"
    m.cylinder((s * 79, hy, hz), (s * 230, hy, hz), 54, "cast", 12)
    m.cylinder((s * 227, hy, hz), (s * 248, hy, hz), 46, "steel", 12)
    m.cylinder((s * 245, hy, hz), (s * 252, hy, hz), 32, "cast", 12)
    m.beam(hip, knee, 69, 79, "cast")
    m.hull_z([
        (-118, s * hx, 394, 449, 91, 12, 13), (-61, s * hx, 385, 490, 112, 12, 20),
        (36, s * 172, 359, 489, 111, 13, 21), (117, s * 173, 355, 413, 113, 16, 17),
        (124, s * 177, 357, 396, 104, 15, 12),
    ], "tide", ("deep", "tide"))

    m.section = prefix + "shin"
    m.cylinder((s * (kx - 54), ky, kz), (s * (kx + 77), ky, kz), 47, "joint", 12)
    m.cylinder((s * (kx + 63), ky, kz), (s * (kx + 85), ky, kz), 43, "steel", 12)
    m.cylinder((s * (kx + 84), ky, kz), (s * (kx + 90), ky, kz), 29, "cast", 12)
    m.beam(knee, ankle, 79, 75, "cast")
    m.hull_y([
        (129, s * ax, 21, 91, 93, 15, 15), (153, s * 210, 29, 110, 111, 20, 18),
        (259, s * kx, 68, 148, 154, 28, 27), (292, s * kx, 70, 140, 148, 29, 28),
        (310, s * kx, 65, 117, 122, 24, 26),
    ], lambda i, j: "deep" if j == 0 else "tide", ("deep", "deep"))

    m.section = prefix + "foot"
    strike_foot(m, ankle, s, size=.8, armor="tide", shade="deep", frame="cast")


def body(m):
    torso(m)
    m.section = "rig_pelvis"
    m.cylinder((0, 437, -23), (0, 507, -23), 77, "joint", 14)
    m.cylinder((0, 475, -23), (0, 495, -23), 85, "steel", 14)
    m.hull_y([
        (339, 0, -8, 136, 146, 24, 22), (368, 0, -7, 184, 187, 30, 30),
        (446, 0, -9, 191, 193, 29, 28), (470, 0, -16, 152, 159, 24, 25),
    ], lambda i, j: "deep" if i == 0 or j == 0 else "tide", ("deep", "deep"))
    for s in (-1, 1):
        m.cylinder((s * 65, 410, -23), (s * 165, 410, -23), 54, "joint", 12)
    for side, s in (("left", 1), ("right", -1)):
        leg(m, side, s)


def autocannon(m, x, y, lip):
    # Each vent sits flat on a side facet of the wider, hollow brake.
    m.cylinder((x, y, 210), (x, y, lip - 65), 23, "steel", 10)
    tube(m, x, y, lip - 68, lip, 28, 10)
    rim = barrel_ring(0, 0, 0, 28, 10)
    for side in (-1, 1):
        for height in (-1, 1):
            points = []
            for z, t in clipped_rect(lip - 35, .5, 36, .58, 4, .12):
                dx, dy = (rim[0][i] * (1 - t) + rim[1][i] * t for i in (0, 1))
                points.append((x + side * (dx + 1), y + height * dy, z))
            m.patch(points, "bore", (side, height, 0))


def cartridge(m, variant, slot):
    _, (x, y, pivot) = SOCKETS[slot]
    # A shared recoil block seats at the back of the recess. The socket is
    # near the lip so the Gatekeeper's narrow emitter can traverse its port.
    m.hull_z([
        (74, x, y - 42, y + 39, 91, 13, 10), (pivot, x, y - 52, y + 53, 118, 18, 15),
        (183, x, y - 48, y + 51, 108, 16, 14),
    ], "cast", ("joint", "joint"))
    if variant == "b" and slot == 0:
        rows = [(166, 49, 33), (206, 55, 40), (243, 64, 38), (261, 57, 32), (261, 40, 20), (245, 38, 18)]
        rings = [[(x + (a - x) * w, y + (b - y) * h, z) for a, b, _ in barrel_ring(x, y, z, 1)]
                 for z, w, h in rows]
        m.join(rings[:4], lambda i, j: "foam" if i == 1 else "deep", ("deep", None))
        m.join(rings[3:5], "silver", (None, None))
        for j, outer in enumerate(rings[4]):
            k = (j + 1) % len(rings[4])
            wall = [outer, rings[4][k], rings[5][k], rings[5][j]]
            m.face(wall, minus((x, y, 252), average(wall)), "joint")
        m.face(rings[-1], (0, 0, 1), "lens")
        return (x, y, 261), ()
    if variant != "a" and slot == 1:
        guided = variant == "c"
        lip = 272 if guided else 248
        radius = 32 if guided else 21
        back = lip - 1.45 * radius - 5
        m.hull_z([(128, x, y - 36, y + 38, 134, 16, 11),
                  (177, x, y - 51, y + 53, 160, 21, 13),
                  (back, x, y - 48, y + 49, 151, 16, 13)],
                 lambda i, j: "foam" if guided and j in (3, 4, 5) else "deep", ("cast", "joint"))
        centers = [(x - 36, y), (x + 36, y)] if guided else [(x + dx, y + dy) for dy in (22, -22) for dx in (-33, 33)]
        for bx, by in centers:
            tube(m, bx, by, back - 3, lip, radius)
        exits = tuple((bx, by, lip) for bx, by in centers)
        return average(exits), exits
    m.cylinder((x, y, 173), (x, y, 206), 47, "steel", 10)
    m.cylinder((x, y, 205), (x, y, 217), 35, "joint", 10)
    if variant == "c":
        lip = 405
        m.cylinder((x, y, 211), (x, y, 261), 32, "foam", 10)
        tube(m, x, y, 246, lip, 23, 10)
    else:
        lip = 370
        autocannon(m, x, y, lip)
    return (x, y, lip), ()

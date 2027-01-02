"""Maul's hydraulic gauntlets. Source-rig coordinates in millimetres, +Z forward."""

from .geometry import average, clipped_rect, minus, ring_z
from .kestrel import barrel_ring

# Shared sleeve, front shoulder of the ivory frame and launcher well plane.
SLEEVE = 184
RIM = 208
LAUNCHER = 205


def polygon_z(points, z):
    return [(x, y, z) for x, y in points]


def frame(mesh, outer, inner, paint):
    for i, corner in enumerate(outer):
        j = (i + 1) % len(outer)
        mesh.face([corner, outer[j], inner[j], inner[i]], (0, 0, 1), paint)


def recess(mesh, hole, bottom, color):
    center = average(hole + bottom)
    for i, point in enumerate(hole):
        j = (i + 1) % len(hole)
        wall = [point, hole[j], bottom[j], bottom[i]]
        mesh.face(wall, minus(center, average(wall)), "joint")
    mesh.face(bottom, (0, 0, 1), color)


def launcher_grid(mesh, side, cx, cy, rim):
    # Retain all 16 native firing centers, including the six indexed in play.
    size = 31
    outer_cells = {2: (3, 0), 3: (3, 3), 6: (0, 3), 7: (0, 0)}
    edge = polygon_z(clipped_rect(cx, cy, 4 * size, 4 * size, 5, 5), LAUNCHER)
    frame(mesh, rim, edge, "joint")
    for row in range(4):
        for column in range(4):
            x, y, z = mesh.anchor(f"physical_exit_{side}_{row}_{column}")
            # Clip only the four outer corners so the grid is continuous.
            corners = clipped_rect(x, y, size, size, 5, 5)
            for i, cell in outer_cells.items():
                if (column, row) != cell:
                    corners[i] = (corners[i][0], y + size * (.5 if i in (3, 6) else -.5))
            mouth = polygon_z(clipped_rect(x, y, 26, 26, 6, 6), z)
            frame(mesh, polygon_z(corners, z), mouth, "cast")
            recess(mesh, mouth, polygon_z(clipped_rect(x, y, 25, 25, 5, 5), z - 20), "bore")


def sleeve(mesh, x, y):
    # The load path runs from the elbow spindle through a steel tie rod
    # between the split rear cheeks of the red housing.
    mesh.hull_z([
        (-142, x, y + 10, y + 107, 132, 26, 25),
        (-89, x, y, y + 132, 165, 28, 31),
        (35, x, y - 4, y + 65, 155, 23, 24),
    ], "joint")
    mesh.cylinder((x, y + 211, -47), (x, y + 99, 78), 27, "silver", 10)
    mesh.cylinder((x, y + 121, 53), (x, y + 88, 94), 37, "joint", 10)
    for sign in (-1, 1):
        sx = x + sign * 66
        mesh.hull_z([
            (-75, sx, y + 11, y + 66, 45, 8, 12),
            (8, sx, y + 9, y + 119, 68, 12, 16),
            (95, sx, y - 17, y + 106, 67, 11, 19),
        ], "oxide")
    # Rake the underside up behind the rim so the raised knee can pass
    # under the gauntlet during a sprint with the torso turned.
    rows = [
        (-90, x, y - 2, y + 46, 154, 32, 11),
        (3, x, y - 9, y + 66, 209, 37, 20),
        (84, x, y - 22, y + 109, 215, 36, 30),
        (120, x, y - 51, y + 107, 212, 36, 35),
        (SLEEVE, x, y - 102, y + 102, 204, 35, 35),
    ]
    mesh.hull_z(rows, lambda i, j: "redshade" if j == 0 else "oxide", ("redshade", None))
    lip = (RIM, x, y - 97, y + 97, 194, 34, 34)
    mesh.hull_z([rows[-1], lip], "porcelain", (None, None))
    inside = polygon_z(clipped_rect(x, y, 154, 154, 25, 25), RIM)
    frame(mesh, ring_z(lip), inside, "porcelain")
    return inside


def ballistic(mesh, x, y):
    # A thick, single square-bore breech inside the shared gauntlet frame.
    lip = RIM + 86
    rows = [
        (RIM - 3, x, y - 68, y + 68, 136, 24, 24),
        (RIM + 24, x, y - 61, y + 61, 122, 22, 22),
        (RIM + 40, x, y - 44, y + 44, 88, 15, 15),
        (lip, x, y - 42, y + 42, 84, 15, 15),
    ]
    mesh.hull_z(rows, "cast", ("joint", None))
    hole = polygon_z(clipped_rect(x, y, 58, 58, 8, 8), lip)
    frame(mesh, ring_z(rows[-1]), hole, "coal")
    recess(mesh, hole, polygon_z(clipped_rect(x, y, 58, 58, 8, 8), lip - 29), "bore")
    return lip


def energy(mesh, x, y):
    lip = RIM + 54
    rings = [barrel_ring(x, y, z, radius) for z, radius in
             [(RIM - 2, 75), (RIM + 36, 75), (lip, 67)]]
    mesh.join(rings, "joint", (None, None))
    for z in (RIM + 5, RIM + 26):
        mesh.cylinder((x, y, z), (x, y, z + 9), 81, "cast")
    window = barrel_ring(x, y, lip, 55)
    frame(mesh, rings[-1], window, "silver")
    recess(mesh, window, barrel_ring(x, y, lip - 12, 54), "plasma")
    return lip


def build(mesh, side, family):
    """Use the fitted A grid as the reference for every swappable insert."""
    x, y, _ = average([mesh.anchor(f"physical_exit_{side}_{index}_{index}") for index in (0, 3)])
    aperture = sleeve(mesh, x, y)
    if family == "launcher":
        launcher_grid(mesh, side, x, y, aperture)
        return (x, y, LAUNCHER), ()
    mesh.face(aperture, (0, 0, 1), "joint")
    lip = {"ballistic": ballistic, "energy": energy}[family](mesh, x, y)
    return (x, y, lip), ()

"""Shared Maul and Bastion strike foot, in millimetres about the ankle."""


def strike_foot(mesh, ankle, sign, *, size, armor, shade, frame):
    x, axle, z = ankle

    # Horizontal stations follow the ankle. Measure pad heights from the
    # ground so the tread stays planted even on Bastion's lower axle.
    def pad(height, forward, width, depth, cut, bevel):
        return height * size, x, z + forward * size, width * size, depth * size, cut * size, bevel * size

    def edge(forward, bottom, top, width, cut, bevel):
        return z + forward * size, x, bottom * size, top * size, width * size, cut * size, bevel * size

    def pin(offset):
        return x + sign * offset * size, axle, z

    mesh.cylinder(pin(-105), pin(105), 55 * size, "joint", 12)
    mesh.cylinder(pin(102), pin(116), 39 * size, "steel", 10)
    mesh.cylinder(pin(114), pin(121), 26 * size, frame, 10)
    mesh.hull_y([
        pad(0, -103, 180, 122, 24, 16), pad(32, -101, 184, 126, 22, 17),
        pad(54, -92, 166, 109, 21, 14),
    ], "joint")
    mesh.hull_z([
        edge(-143, 33, 67, 143, 18, 9), edge(-99, 41, 100, 154, 16, 12),
        edge(-5, 80, 140, 120, 19, 12),
    ], "cast")

    # Leave daylight under the axle. Both stays land behind the toe hinge
    # at 145 mm on Maul and 116 mm on Bastion.
    for side in (-1, 1):
        mesh.beam((x + side * 74 * size, axle - 14 * size, z),
                  (x + side * 77 * size, 50 * size, z + 117 * size), 45 * size, 54 * size, frame)
        piston = x + side * 48 * size
        mesh.cylinder((piston, axle - 30 * size, z),
                      (piston, 69 * size, z + 117 * size), 17 * size, "steel")
    mesh.hull_y([
        pad(0, 163, 251, 178, 36, 29), pad(27, 164, 255, 176, 38, 27),
        pad(53, 159, 240, 158, 35, 24),
    ], "joint")
    mesh.hull_y([
        pad(39, 142, 241, 127, 33, 26), pad(62, 143, 235, 122, 32, 26),
        pad(87, 135, 173, 94, 22, 19),
    ], lambda i, j: shade if i == 0 else armor, (frame, armor))
    # One continuous steel wear plate wraps around the leading edge.
    mesh.hull_z([
        edge(159, 44, 76, 190, 18, 6), edge(199, 33, 83, 212, 21, 11),
        edge(241, 15, 61, 210, 20, 9), edge(254, 9, 40, 201, 16, 7),
    ], lambda i, j: "steel" if i == 2 and j in (3, 4, 5) else "cast", (frame, frame))

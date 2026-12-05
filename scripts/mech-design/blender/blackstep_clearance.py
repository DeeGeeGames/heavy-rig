"""Complementary torso/waist split for the approved Blackstep A armature.

Leave the original neutral envelope and pivots intact. Apply after the palette so
inherited surface assignments persist, and before sharing the hull across fits.
The source pose and axis must still be Blender +Z up and -Y forward.
"""
import math

import bmesh
import bpy
from mathutils import Vector


ARTICULATION_SHA = "c3f36441b8915fdf97050a0c55a331dd571a297e949ead83b249713625e05f66"
TORSO = "geometry_blackstep_torso"
WAIST = "geometry_blackstep_clearance_waist"
CENTER = (0.0, 0.094, 0.626)
INNER = 0.109
OUTER = 0.278
BOTTOM = 0.605
TOP = 0.735
SECTORS = 144
NORMAL_SPLIT_WELD = 2e-8


def _close_check(mesh, name, *, weld=False):
    bm = bmesh.new()
    try:
        bm.from_mesh(mesh)
        if weld:
            # glTF splits shader normals/materials onto duplicate positions. This
            # tolerance is the established imported candidate-07 topology check.
            bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=NORMAL_SPLIT_WELD)
        if not bm.faces or not all(edge.is_manifold for edge in bm.edges):
            raise ValueError(f"{name} is not a closed mesh")
        if weld:
            bm.to_mesh(mesh)
    finally:
        bm.free()


def _cutter(material):
    x, y, _ = CENTER
    # Divisibility by 24 keeps the same polygonal envelope at each live 15° bin.
    vertices = [
        (x + r*math.cos(math.tau*i/SECTORS), y + r*math.sin(math.tau*i/SECTORS), z)
        for r in (INNER, OUTER)
        for z in (BOTTOM, TOP)
        for i in range(SECTORS)
    ]
    faces = [
        (a*SECTORS+i, b*SECTORS+i, b*SECTORS+(i+1)%SECTORS, a*SECTORS+(i+1)%SECTORS)
        for a, b in ((0, 1), (1, 3), (3, 2), (2, 0))
        for i in range(SECTORS)
    ]
    mesh = bpy.data.meshes.new("Blackstep clearance annulus")
    mesh.from_pydata(vertices, [], faces)
    mesh.materials.append(material)
    bm = bmesh.new()
    try:
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        bm.to_mesh(mesh)
    finally:
        bm.free()
    cutter = bpy.data.objects.new("Blackstep clearance annulus", mesh)
    bpy.context.collection.objects.link(cutter)
    return cutter


def _evaluate(obj, cutter, operation):
    modifier = obj.modifiers.new("Blackstep waist split", "BOOLEAN")
    try:
        modifier.operation = operation
        modifier.object = cutter
        modifier.solver = "EXACT"
        modifier.material_mode = "TRANSFER"
        bpy.context.view_layer.update()
        graph = bpy.context.evaluated_depsgraph_get()
        return bpy.data.meshes.new_from_object(obj.evaluated_get(graph),
                                             preserve_all_data_layers=True, depsgraph=graph)
    finally:
        obj.modifiers.remove(modifier)


def apply_clearance_split():
    """Return (mesh-group additions, split report) for the existing rig contract.

    Map keys are the unprefixed source/contract names. Scene mesh object names
    remain the Blender import naming convention prefixed with `geometry_`.
    """
    obj = bpy.data.objects.get(TORSO)
    torso = bpy.data.objects.get("rig_torso")
    pelvis = bpy.data.objects.get("rig_pelvis")
    if not obj or obj.type != "MESH" or not torso or not pelvis or obj.parent != torso:
        raise ValueError("Expected the approved Blackstep torso mesh and rigid hierarchy")
    if torso.parent != pelvis or (torso.matrix_world.translation-Vector(CENTER)).length > 2e-6:
        raise ValueError("Blackstep torso is not at its approved waist rest position")
    if bpy.data.objects.get(WAIST) or obj.modifiers or obj.data.shape_keys:
        raise ValueError("Use a fresh Blackstep neutral scene")
    cap = bpy.data.materials.get("Blackstep Graphite") or bpy.data.materials.get("Blackstep internal interfaces")
    if cap is None:
        raise ValueError("Missing Blackstep graphite interface material")
    original = obj.data
    world = obj.matrix_world.copy()
    work = original.copy()
    cutter = None
    upper = None
    lower = None
    waist = None
    success = False
    try:
        _close_check(work, "Approved torso reference", weld=True)
        obj.data = work
        cutter = _cutter(cap)
        upper = _evaluate(obj, cutter, "DIFFERENCE")
        lower = _evaluate(obj, cutter, "INTERSECT")
        _close_check(upper, "Rotating torso complement")
        _close_check(lower, "Fixed lower waist")
        upper.name = "Blackstep rotating torso shell"
        lower.name = "Blackstep fixed waist shell"
        waist = bpy.data.objects.new(WAIST, lower)
        bpy.context.collection.objects.link(waist)
        waist.parent = pelvis
        waist.matrix_world = world
        obj.data = upper
        bpy.context.view_layer.update()
        if max(abs(waist.matrix_world[i][j]-world[i][j]) for i in range(4) for j in range(4)) > 2e-6:
            raise ValueError("Lower waist changed world coordinates on reparent")
        report = {
            "sourceArticulationSha256": ARTICULATION_SHA,
            "method": "Complementary exact Booleans preserve the neutral exterior. The cleared shell stays on the original torso pivot; the unchanged lower-waist surfaces stay with the pelvis.",
            "centerWorld": list(CENTER),
            "innerRadius": INNER,
            "outerRadius": OUTER,
            "zBounds": [BOTTOM, TOP],
            "sectors": SECTORS,
            "capMaterial": cap.name,
            "stillRequires": "Combined authored gait, torso sway, recoil and laser traversal validation.",
            "owners": {obj.name: torso.name, waist.name: pelvis.name},
        }
        success = True
        return {"blackstep_torso": torso.name, "blackstep_clearance_waist": pelvis.name}, report
    finally:
        if not success:
            obj.data = original
            if waist is not None:
                bpy.data.objects.remove(waist, do_unlink=True)
            for mesh in (upper, lower):
                if mesh is not None and mesh.users == 0:
                    bpy.data.meshes.remove(mesh)
        if cutter is not None:
            mesh = cutter.data
            bpy.data.objects.remove(cutter, do_unlink=True)
            bpy.data.meshes.remove(mesh)
        if work.users == 0:
            bpy.data.meshes.remove(work)

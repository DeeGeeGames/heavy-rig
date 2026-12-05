"""World-space plate paint for the approved Blackstep A mechanical source.

Call apply_palette() on a freshly imported A articulation GLB, then replace
front cartridges for the alternates. Do not apply the A optic masks to B/C.
The deck is Blender +Z up, -Y forward, and the owner-approved height is 1.0.
"""
import argparse
from array import array
from collections import Counter
import hashlib
import json
from pathlib import Path
import struct
import sys

import bpy
from mathutils import Vector


ARTICULATION_SHA = "c3f36441b8915fdf97050a0c55a331dd571a297e949ead83b249713625e05f66"
INPUT_ARMOR = "Blackstep neutral armor"
INPUT_MECHANISM = "Blackstep internal interfaces"

PALETTE = {
    "olive": {"name": "Blackstep Olive Armor", "srgb": "#827D56", "roughness": .76, "metallic": .11},
    "sand": {"name": "Blackstep Sand Panels", "srgb": "#DCB98B", "roughness": .71, "metallic": .09},
    "graphite": {"name": "Blackstep Graphite", "srgb": "#56514B", "roughness": .78, "metallic": .24},
    "aperture": {"name": "Blackstep Apertures", "srgb": "#292922", "roughness": .84, "metallic": .08},
    "amber": {"name": "Blackstep Amber Optics", "srgb": "#FFBC42", "roughness": .27, "metallic": .04, "emissionStrength": .70},
}

# Side projection in exact source (Y, Z). These large color islands follow the
# approved side-view cheeks and bumper, rather than tracing triangle lighting.
PROW_CHEEK = (
    (-.425,.695), (-.385,.736), (-.333,.744), (-.281,.766),
    (-.205,.795), (-.121,.788), (-.100,.753), (-.109,.713),
    (-.180,.689), (-.249,.688), (-.294,.663), (-.383,.663), (-.407,.677),
)
REAR_BUMPER = (
    (.239,.869), (.311,.885), (.348,.873), (.370,.836), (.362,.788),
    (.337,.745), (.323,.699), (.285,.667), (.241,.683), (.249,.738), (.235,.808),
)


def _inside(x, y, points):
    inside = False
    x0,y0 = points[-1]
    for x1,y1 in points:
        if (y0 > y) != (y1 > y) and x < x0 + (y-y0)*(x1-x0)/(y1-y0):
            inside = not inside
        x0,y0 = x1,y1
    return inside


def _chamfer_rect(x, y, center_x, center_y, half_x, half_y, corner):
    xx, yy = abs(x-center_x), abs(y-center_y)
    return xx < half_x and yy < half_y and xx+yy < half_x+half_y-corner


def _srgb_to_linear(hex_color):
    values = [int(hex_color[i:i+2],16)/255 for i in (1,3,5)]
    return tuple(n/12.92 if n<=.04045 else ((n+.055)/1.055)**2.4 for n in values)


def create_palette_materials():
    mats = {}
    for key, spec in PALETTE.items():
        color = (*_srgb_to_linear(spec["srgb"]),1)
        material = bpy.data.materials.get(spec["name"])
        if material is None:
            material = bpy.data.materials.new(spec["name"])
        material.diffuse_color = color
        material.roughness = spec["roughness"]
        material.metallic = spec["metallic"]
        material.use_nodes = True
        principled = material.node_tree.nodes.get("Principled BSDF")
        principled.inputs["Base Color"].default_value = color
        principled.inputs["Roughness"].default_value = spec["roughness"]
        principled.inputs["Metallic"].default_value = spec["metallic"]
        if "emissionStrength" in spec:
            principled.inputs["Emission Color"].default_value = color
            principled.inputs["Emission Strength"].default_value = spec["emissionStrength"]
            # Workbench deliberately does not implement emission.
            material.diffuse_color = (1,.62,.12,1)
        mats[key] = material
    return mats


def _owner(obj):
    owner = obj.parent
    while owner and not owner.name.startswith("rig_"):
        owner = owner.parent
    if owner is None:
        raise ValueError("Missing rigid body owner for "+obj.name)
    return owner.name


def _shape_fingerprint(objects):
    """Fingerprint the complete scene graph and mesh data, excluding materials."""
    d = hashlib.sha256()
    for o in sorted(objects,key=lambda x:x.name):
        d.update(json.dumps([o.name,o.type,o.parent.name if o.parent else None]).encode())
        d.update(struct.pack("<16d", *(v for row in o.matrix_world for v in row)))
        d.update(struct.pack("<16d", *(v for row in o.matrix_local for v in row)))
        if o.type == "MESH":
            m = o.data
            for seq, name, width, fmt in (
                (m.vertices,"co",3,"f"),(m.edges,"vertices",2,"i"),
                (m.loops,"vertex_index",1,"i"),(m.polygons,"loop_total",1,"i"),
                (m.polygons,"use_smooth",1,"b"),
            ):
                d.update(struct.pack("<I",len(seq)))
                if fmt=="b":
                    d.update(bytes(getattr(elem,name) for elem in seq))
                else:
                    values=array(fmt,[0])*(len(seq)*width)
                    seq.foreach_get(name,values)
                    d.update(values.tobytes())
    return d.hexdigest()


def _torso_role(x,y,z,nx,ny,nz):
    xx = abs(x)
    # Two inset optical panes and their narrow divider. Do not brighten the
    # bar above them or the chin intake below.
    if y < -.344 and .737 < z < .782 and xx < .091:
        if (_chamfer_rect(xx,z,.047,.757,.037,.016,.003) and
                y > -.434+.565*xx and nz < .82):
            return "amber"
        return "graphite"
    if y < -.319 and _chamfer_rect(xx,z,0,.657,.045,.018,.006):
        return "aperture"
    if _inside(y,z,PROW_CHEEK) and xx > .062 + .10*(y+.40) and nz > -.79:
        return "sand"
    if xx > .274 and _inside(y,z,REAR_BUMPER):
        return "sand"
    # Cooling slats retain the same source relief; only their recess color.
    if xx>.249 and abs(nx)>.20 and _chamfer_rect(y,z,.099,.811,.056,.031,.009):
        return "aperture"
    if y<-.131 and ny<-.24 and _chamfer_rect(xx,z,.269,.806,.030,.029,.007):
        return "aperture"
    if y>.323 and ny>.22 and _chamfer_rect(xx,z,.183,.828,.068,.031,.009):
        return "aperture"
    if (z<.707 and y>-.135) or (nz<-.64 and z<.746):
        return "graphite"
    if z>.893 and xx<.176 and -.131<y<.278:
        return "graphite"
    return "olive"


def _role(owner,x,y,z,nx,ny,nz):
    xx=abs(x)
    if owner=="rig_torso":
        return _torso_role(x,y,z,nx,ny,nz)
    if owner=="rig_pelvis" or owner.endswith("_thigh"):
        return "graphite"
    if owner.endswith("_shin"):
        # The leading armor ridge is distinct from the bare knee and ankle.
        if z>.447 or z<.186:
            return "graphite"
        center=.239-.11*(z-.30)
        if y<1.10*z-.269 and _chamfer_rect(xx,z,center,.329,.044,.051,.011):
            return "sand"
        return "olive"
    if owner.endswith("_foot"):
        return "olive" if y<-.012 and .019<z<.115 else "graphite"
    if owner=="rig_mount_roof":
        if y<-.381 and xx<.025 and .915<z<.961 and ny<-.10:
            return "aperture"
        if z>.941 and -.015<y<.24:
            return "olive"
        return "graphite"
    if owner.startswith("rig_mount_") and owner.endswith("-arm"):
        if y < -.330 and _chamfer_rect(xx,z,.350,.549,.030,.025,.004):
            return "amber"
        if y < -.335 and _chamfer_rect(xx,z,.350,.549,.042,.038,.007):
            return "aperture"
        if .599<z<.653 and -.350<y<-.178 and .274<xx<.413 and nz>-.25:
            return "sand"
        return "graphite"
    raise ValueError("Unexpected A assembly in palette pass: "+owner)


def _tidy_palette_edges(mesh, roles):
    """Remove exposed one-face paint tips within a continuous armor surface.

    Split normals and actual edges stay pinned. Amber and interior caps never
    borrow another material. Use synchronous passes so traversal order has no
    effect on the region boundary.
    """
    faces=list(mesh.polygons)
    owners={}
    links=[[] for _ in faces]
    for face in faces:
        if roles[face.index] in (None,"amber"):
            continue
        for edge in face.edge_keys:
            previous=owners.get(edge)
            if previous is None:
                owners[edge]=face.index
                continue
            neighbor=faces[previous]
            if face.normal.dot(neighbor.normal) > .87:
                weight=(mesh.vertices[edge[0]].co-mesh.vertices[edge[1]].co).length
                links[face.index].append((previous,weight))
                links[previous].append((face.index,weight))
    for _ in range(2):
        revised=roles.copy()
        for i, neighbors in enumerate(links):
            if len(neighbors)<3 or roles[i] in (None,"amber"):
                continue
            votes=Counter()
            for j,weight in neighbors:
                votes[roles[j]]+=weight
            best,length=votes.most_common(1)[0]
            if (best!=roles[i] and length>.64*sum(votes.values()) and
                    sum(roles[j]==best for j,_ in neighbors)>=2):
                revised[i]=best
        roles=revised
    return roles


def apply_palette():
    """Paint only the imported neutral A armor and return auditable provenance."""
    bpy.context.view_layer.update()
    objects = list(bpy.context.scene.objects)
    meshes = [o for o in objects if o.type=="MESH"]
    if not meshes or not all(o.name.startswith("geometry_blackstep_") for o in meshes):
        raise ValueError("Palette requires a fresh approved neutral Blackstep A scene")
    before = _shape_fingerprint(objects)
    mats = create_palette_materials()
    counts = Counter()
    by_owner = {}
    for obj in meshes:
        mesh = obj.data
        owner = _owner(obj)
        per_owner = by_owner.setdefault(owner, Counter())
        source_materials = [m.name if m else None for m in mesh.materials]
        if not source_materials or any(n not in {INPUT_ARMOR,INPUT_MECHANISM} for n in source_materials):
            raise ValueError(f"Unexpected input palette on {obj.name}: {source_materials}")
        world = obj.matrix_world
        normal_basis = world.to_3x3().inverted().transposed()
        roles=[]
        for face in mesh.polygons:
            if source_materials[face.material_index]==INPUT_MECHANISM:
                roles.append(None)
                continue
            x,y,z = world@face.center
            nx,ny,nz = (normal_basis@face.normal).normalized()
            roles.append(_role(owner,x,y,z,nx,ny,nz))
        roles=_tidy_palette_edges(mesh,roles)
        slots = {}
        for face, role in zip(mesh.polygons,roles):
            if role is None:
                counts["preserved-internal"] += 1
                per_owner["preserved-internal"] += 1
                continue
            if role not in slots:
                slots[role] = len(mesh.materials)
                mesh.materials.append(mats[role])
            face.material_index=slots[role]
            counts[role] += 1
            per_owner[role] += 1
    after = _shape_fingerprint(objects)
    if before != after:
        raise ValueError("Material application altered the neutral rig geometry or transforms")
    return {
        "method":"Hard-surface per-face paint using measured world-space plate regions and approved cardinal-view colors. No geometry, matrices, pivots, normals, weights or names changed.",
        "shapeFingerprintBefore":before,
        "shapeFingerprintAfter":after,
        "paintedMeshes":len(meshes),
        "palette":PALETTE,
        "counts":dict(counts),
        "countsByOwner":{name:dict(roles) for name,roles in sorted(by_owner.items())},
    }


def _preview(output,views):
    scene=bpy.context.scene
    camera_data=bpy.data.cameras.new("Palette review orthographic camera")
    camera=bpy.data.objects.new("Palette review camera",camera_data)
    scene.collection.objects.link(camera)
    scene.camera=camera
    camera_data.type="ORTHO"
    scene.render.engine="BLENDER_WORKBENCH"
    scene.render.film_transparent=True
    scene.render.image_settings.file_format="PNG"
    scene.render.image_settings.color_mode="RGBA"
    scene.render.resolution_percentage=100
    scene.view_settings.view_transform="Standard"
    shade=scene.display.shading
    shade.light="STUDIO"
    shade.color_type="MATERIAL"
    shade.show_shadows=True
    shade.show_cavity=True
    shade.cavity_type="BOTH"
    shade.cavity_ridge_factor=.23
    shade.cavity_valley_factor=.56
    shade.curvature_ridge_factor=.29
    shade.curvature_valley_factor=.44
    shade.show_object_outline=False
    source_points=[o.matrix_world@v.co for o in scene.objects if o.type=="MESH" for v in o.data.vertices]
    vectors={"hero":Vector((.79,-.61,.15)),"front":Vector((0,-1,0)),"side":Vector((1,0,0)),"rear":Vector((0,1,0))}
    for view in views:
        vector=vectors[view].normalized()
        rot=(-vector).to_track_quat("-Z","Y")
        x=rot@Vector((1,0,0))
        y=rot@Vector((0,1,0))
        px=[v.dot(x) for v in source_points]
        py=[v.dot(y) for v in source_points]
        x0,x1,y0,y1=min(px),max(px),min(py),max(py)
        width,height=(1152,768) if view=="hero" else (940,940)
        camera.rotation_euler=rot.to_euler()
        camera.location=x*((x0+x1)/2)+y*((y0+y1)/2)+vector*3.75
        camera_data.ortho_scale=max((x1-x0)/.95,(y1-y0)*width/height/.90)
        scene.render.resolution_x=width
        scene.render.resolution_y=height
        scene.render.filepath=str(output/(view+".png"))
        bpy.ops.render.render(write_still=True)


def _main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--rig",type=Path,required=True)
    p.add_argument("--out",type=Path,required=True)
    p.add_argument("--views",nargs="+",choices=["hero","front","side","rear"],default=["hero","front","side"])
    options=p.parse_args(sys.argv[sys.argv.index("--")+1:])
    digest=hashlib.sha256(options.rig.read_bytes()).hexdigest()
    if digest!=ARTICULATION_SHA:
        raise ValueError("Palette source differs from the exact approved A articulation")
    options.out.mkdir(parents=True,exist_ok=False)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(options.rig))
    report=apply_palette()
    report["sourceSha256"]=digest
    (options.out/"palette-review.json").write_text(json.dumps(report,indent=2)+"\n")
    if options.views:
        _preview(options.out,options.views)


if __name__=="__main__":
    _main()

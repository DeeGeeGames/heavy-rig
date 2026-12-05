"""Source-specific Blackstep A separation and neutral rig. The approved Tripo GLB is read-only."""
import argparse
import gzip
import hashlib
import json
import math
from pathlib import Path
import sys

import bpy
import bmesh
from mathutils import Vector

parser = argparse.ArgumentParser()
parser.add_argument("--repo", type=Path, required=True)
parser.add_argument("--recipe", type=Path, required=True)
parser.add_argument("--out", type=Path, required=True)
args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
sys.path.insert(0,str(args.repo/"scripts/mech-design/blender"))
from source_inventory import inventory_meshes, verify_inventory_equivalence, verify_ownership
from rigid_packaging import read_glb, write_glb, package_neutral_rig
from build_kestrel_repair import clean_exported_triangles

def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()

recipe = json.loads(args.recipe.read_text())
for key,e in recipe["inputs"].items():
    p=args.repo/e["path"]
    if sha(p)!=e["sha256"]:
        raise ValueError("Changed input: "+key)
    e["absolute"]=p
out=args.out
if out.exists():
    raise FileExistsError(out)
out.mkdir(parents=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(recipe["inputs"]["raw"]["absolute"]))
meshes=[o for o in bpy.context.scene.objects if o.type=="MESH"]
assert len(meshes)==1
raw=meshes[0]
frozen=json.loads(gzip.decompress(recipe["inputs"]["inventory"]["absolute"].read_bytes()))
verify_inventory_equivalence(inventory_meshes(meshes),frozen)
ownership=json.loads(recipe["inputs"]["ownership"]["absolute"].read_text())
assert len(verify_ownership(frozen,ownership,recipe["inputs"]["raw"]["sha256"]))==1

def material(name, color):
    m=bpy.data.materials.new(name)
    m.diffuse_color=(*color,1)
    m.use_nodes=True
    shader=m.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value=(*color,1)
    shader.inputs["Roughness"].default_value=.73
    shader.inputs["Metallic"].default_value=.1
    return m

armor=material("Blackstep neutral armor",(.42,.455,.51))
machinery=material("Blackstep internal interfaces",(.16,.183,.218))
mesh=raw.data
transform=raw.matrix_world.copy()
mesh.transform(transform)
raw.parent=None
from mathutils import Matrix
raw.matrix_world=Matrix.Identity(4)
mesh.materials.clear()
mesh.materials.append(armor)
mesh.materials.append(machinery)
for poly in mesh.polygons:
    poly.material_index=0
raw.name="blackstep_unassigned_source"
reports={}

def bounds(obj):
    coords=[v.co for v in obj.data.vertices]
    assert coords
    return [[round(min(p[a] for p in coords),6) for a in range(3)],
            [round(max(p[a] for p in coords),6) for a in range(3)]]

def cutter(name,points,faces):
    m=bpy.data.meshes.new(name)
    m.from_pydata(points,[],faces)
    m.materials.append(armor)
    m.materials.append(machinery)
    b=bmesh.new()
    try:
        b.from_mesh(m)
        bmesh.ops.recalc_face_normals(b,faces=list(b.faces))
        for face in b.faces:
            face.material_index=1
        if any(not e.is_manifold for e in b.edges):
            raise ValueError("Cutter not closed: "+name)
        b.to_mesh(m)
    finally:
        b.free()
    o=bpy.data.objects.new(name,m)
    bpy.context.collection.objects.link(o)
    return o

def x_prism(name, x0, x1, yz, axis_side=0, slope=0):
    n=len(yz)
    points=[(x+(axis_side*slope*z if ((i==0 and axis_side==1) or (i==1 and axis_side==-1)) else 0),y,z) for i,x in enumerate((x0,x1)) for y,z in yz]
    faces=[tuple(range(n)),tuple(reversed(range(n,n*2)))]
    faces.extend((i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n))
    return cutter(name,points,faces)

def box(name,mn,mx):
    x0,y0,z0=mn
    x1,y1,z1=mx
    return x_prism(name,x0,x1,[(y0,z0),(y1,z0),(y1,z1),(y0,z1)])

def apply_boolean(source, tool, mode):
    mod=source.modifiers.new(mode+" source-specific cutter","BOOLEAN")
    mod.operation=mode
    mod.solver="EXACT"
    mod.object=tool
    mod.material_mode="TRANSFER"
    bpy.context.view_layer.update()
    deps=bpy.context.evaluated_depsgraph_get()
    data=bpy.data.meshes.new_from_object(source.evaluated_get(deps),preserve_all_data_layers=True,depsgraph=deps)
    source.modifiers.remove(mod)
    if not data.polygons:
        raise ValueError("Empty boolean "+source.name+" "+mode+" "+tool.name)
    return data

def cut_region(source,tool,name):
    taken=apply_boolean(source,tool,"INTERSECT")
    remaining=apply_boolean(source,tool,"DIFFERENCE")
    previous=source.data
    source.data=remaining
    if previous.users==0:
        bpy.data.meshes.remove(previous)
    obj=bpy.data.objects.new(name,taken)
    bpy.context.collection.objects.link(obj)
    bpy.data.objects.remove(tool,do_unlink=True)
    print("CUT",name,len(taken.polygons),bounds(obj),flush=True)
    return obj

def split_mesh(source, name, origin, normal):
    """Place seam exactly at the recorded plane, giving both rigid sides closed faces."""
    axis=Vector(normal).normalized()
    plane=Vector(origin)
    built=[]
    for positive in (False,True):
        b=bmesh.new()
        try:
            b.from_mesh(source.data)
            bmesh.ops.bisect_plane(b,geom=list(b.verts)+list(b.edges)+list(b.faces),
                dist=1e-7,plane_co=plane,plane_no=axis,clear_inner=positive,clear_outer=not positive)
            edges=[e for e in b.edges if e.is_boundary and all(abs((v.co-plane).dot(axis))<2e-6 for v in e.verts)]
            caps=bmesh.ops.holes_fill(b,edges=edges,sides=0)["faces"] if edges else []
            b.normal_update()
            for face in caps:
                face.material_index=1
                if face.normal.dot(-axis if positive else axis)<0:
                    face.normal_flip()
            if not b.faces or not caps:
                raise ValueError("Missing bisection cap: "+name)
            data=bpy.data.meshes.new(name+(" positive" if positive else " negative"))
            for material_slot in source.data.materials:
                data.materials.append(material_slot)
            b.to_mesh(data)
            built.append(data)
        finally:
            b.free()
    rem=source.data
    source.data=built[0]
    if rem.users==0:
        bpy.data.meshes.remove(rem)
    obj=bpy.data.objects.new(name,built[1])
    bpy.context.collection.objects.link(obj)
    print("SECTION",name,len(obj.data.polygons),bounds(obj),flush=True)
    return obj

def localized_relax(obj, region):
    """Take the edge off local noise without replaning the accepted exterior."""
    b=bmesh.new()
    try:
        b.from_mesh(obj.data)
        b.normal_update()
        selection=[]
        for v in b.verts:
            x,y,z=v.co
            if region=="prow":
                include=abs(x)>.031 and abs(x)<.151 and -.417<y<-.235 and .653<z<.823
            else:
                include=-.065<y<.191 and .220<z<.362
            if not include or len(v.link_edges)<4 or any(f.material_index!=0 for f in v.link_faces):
                continue
            if any(not e.is_manifold or e.calc_face_angle(0)>.55 for e in v.link_edges):
                continue
            selection.append(v)
        motions=[]
        for v in selection:
            delta=sum((e.other_vert(v).co-v.co for e in v.link_edges),Vector())/len(v.link_edges)
            normal_delta=delta.dot(v.normal)*.30
            amount=max(-.00085,min(.00085,normal_delta))
            motions.append((v,v.normal*amount))
        maximum=max((move.length for _,move in motions),default=0)
        for v,move in motions:
            v.co+=move
        b.to_mesh(obj.data)
        return {"vertices":len(selection),"maxSourceSpaceDisplacement":maximum,"sharpSeamsPinned":True}
    finally:
        b.free()

def yaw_bearing(pelvis, settings):
    for v in pelvis.data.vertices:
        if abs(v.co.z-settings["cutZ"])<2e-6:
            v.co.z-=.002
    pelvis.data.update()
    z=settings["cutZ"]
    bpy.ops.mesh.primitive_cylinder_add(vertices=40,radius=.082,depth=.025,location=(0,settings["torsoPivot"][1],z-.003))
    o=bpy.context.object
    o.name="blackstep_waist_bearing"
    o.data.materials.append(machinery)
    for p in o.data.polygons:
        p.use_smooth=len(p.vertices)==4
    return o



def audit(obj):
    b=bmesh.new()
    try:
        b.from_mesh(obj.data)
        b.normal_update()
        visited=set()
        islands=[]
        for start in list(b.verts):
            if not start.is_valid:
                continue
            if start in visited:
                continue
            stack=[start]
            visited.add(start)
            count=0
            cluster=[]
            box0=list(start.co)
            box1=list(start.co)
            while stack:
                v=stack.pop()
                count+=1
                cluster.append(v)
                for index in range(3):
                    box0[index]=min(box0[index],v.co[index])
                    box1[index]=max(box1[index],v.co[index])
                for edge in v.link_edges:
                    other=edge.other_vert(v)
                    if other not in visited:
                        visited.add(other)
                        stack.append(other)
            extent=max(hi-lo for lo,hi in zip(box0,box1))
            if "shin" in obj.name and count<=8 and extent<=recipe["clearance"]["tinyAnkleOffcutMaxExtent"]:
                bmesh.ops.delete(b,geom=cluster,context="VERTS")
                islands.append({"vertices":count,"bounds":[box0,box1],"disposition":"removed floating ankle cut sliver"})
            else:
                islands.append({"vertices":count,"bounds":[box0,box1]})
        loose=[v for v in b.verts if not v.link_faces]
        if loose:
            bmesh.ops.delete(b,geom=loose,context="VERTS")
        nonmanifold=sum(not edge.is_manifold for edge in b.edges)
        tiny=sum(f.calc_area()<=1e-13 for f in b.faces)
        for face in b.faces:
            # Preserve the source edge profiles but remove raw triangulation lighting noise.
            face.smooth=face.material_index==0
        for edge in b.edges:
            edge.smooth=(edge.is_manifold and all(f.material_index==0 for f in edge.link_faces)
                         and edge.calc_face_angle(0.0) < math.radians(39))
        b.to_mesh(obj.data)
        obj.data.update()
        obj.data.calc_loop_triangles()
        return {"vertices":len(obj.data.vertices),"triangles":len(obj.data.loop_triangles),
                "bounds":bounds(obj),"nonManifoldEdges":nonmanifold,"tinyFaces":tiny,
                "islands":sorted(islands,key=lambda x:-x["vertices"])}
    finally:
        b.free()

pieces={}
groups=[]
anchors=[]
def bind(key,obj,parent,pivot):
    obj.name="blackstep_"+key.removeprefix("rig_")
    pieces[key]=obj
    groups.append({"name":key,"parent":parent,"pivot":pivot})
    return obj

for side,sgn in [("left",1),("right",-1)]:
    mask=recipe["arms"]
    xs=sorted((sgn*mask["inboardX"],sgn*.53))
    module=cut_region(raw,box("arm mask "+side,(xs[0],-.56,.40),(xs[1],mask["backY"],mask["cutZ"])),
                      "arm_module_"+side)
    key="rig_mount_"+side+"-arm"
    bind(key,module,"rig_torso",[sgn*mask["pivot"][0],*mask["pivot"][1:]])
    anchors.append({"name":"muzzle_"+side+"-arm","parent":key,
                    "worldPosition":[sgn*mask["muzzle"][0],*mask["muzzle"][1:]],"direction":[0,-1,0]})
roof=recipe["roof"]
cannon=cut_region(raw,x_prism("roof module mask",-roof["halfWidth"],roof["halfWidth"],roof["profile"]),"roof_module")
bind("rig_mount_roof",cannon,"rig_torso",roof["pivot"])
anchors.append({"name":"muzzle_roof","parent":"rig_mount_roof","worldPosition":roof["muzzle"],"direction":[0,-1,0]})
if recipe.get("recesses"):
    for name,recess in recipe["recesses"].items():
        obj=pieces[name]
        cut=box("front recess cutter",recess["min"],recess["max"])
        saved=obj.data
        obj.data=apply_boolean(obj,cut,"DIFFERENCE")
        bpy.data.objects.remove(cut,do_unlink=True)
        if saved.users==0:
            bpy.data.meshes.remove(saved)
for side,sgn in [("left",1),("right",-1)]:
    values=recipe["legs"]
    xs=sorted((sgn*values["inboardX"],sgn*.54))
    thigh=cut_region(raw,x_prism("leg and hip mask "+side,xs[0],xs[1],values["sideProfile"],sgn,values["medialSlope"]),"leg assembly "+side)
    knee=Vector((sgn*values["knee"][0],*values["knee"][1:]))
    ankle=Vector((sgn*values["ankle"][0],*values["ankle"][1:]))
    slope=.710/.704
    intercept=knee.z+slope*knee.y-values["kneeCutOffset"]/.704
    climb=(intercept-values["kneeLimitZ"])/slope
    if not values["kneeFrontY"]<climb:
        raise ValueError("Knee cage front relief crosses the oblique cut")
    profile=[(-.55,-.04),(.55,-.04),(.55,intercept-slope*.55),
             (climb,values["kneeLimitZ"]),(values["kneeFrontY"],values["kneeLimitZ"]),
             (values["kneeFrontY"],values["kneeFrontLimitZ"]),(-.55,values["kneeFrontLimitZ"])]
    shin=cut_region(thigh,x_prism("bounded knee seam "+side,-.55,.55,profile),"shin "+side)
    foot=split_mesh(shin,"foot "+side,(0,0,values["ankleCutZ"]),(0,values["ankleCutSlope"],-1))
    tkey="rig_leg_"+side+"_thigh"
    skey="rig_leg_"+side+"_shin"
    bind(tkey,thigh,"rig_pelvis",[sgn*values["hip"][0],*values["hip"][1:]])
    bind(skey,shin,tkey,list(knee))
    bind("rig_leg_"+side+"_foot",foot,skey,list(ankle))
waist=recipe["waist"]
pelvis=cut_region(raw,box("center waist cut",waist["cutMin"],waist["cutMax"]),"pelvis")
bind("rig_pelvis",pelvis,None,waist["pelvisPivot"])
bind("rig_torso",raw,"rig_pelvis",waist["torsoPivot"])

def split_connected_satellites(obj):
    """Separate disjoint closed islands created by cut masks without discarding source faces."""
    b=bmesh.new()
    try:
        b.from_mesh(obj.data)
        seen=set()
        clusters=[]
        for v in b.verts:
            if v in seen: continue
            found={v}
            seen.add(v)
            frontier=[v]
            while frontier:
                k=frontier.pop()
                for edge in k.link_edges:
                    other=edge.other_vert(k)
                    if other not in seen:
                        found.add(other)
                        seen.add(other)
                        frontier.append(other)
            clusters.append(found)
        if len(clusters)==1: return []
        b.verts.index_update()
        clusters.sort(key=len,reverse=True)
        material_slots=list(obj.data.materials)
        separated=[]
        for idx,cluster in enumerate(clusters[1:]):
            vs=sorted(cluster,key=lambda v:v.index)
            remap={v:i for i,v in enumerate(vs)}
            fs=sorted({f for v in vs for f in v.link_faces},key=lambda f:f.index)
            m=bpy.data.meshes.new("owned source offcut")
            m.from_pydata([tuple(v.co) for v in vs],[],[tuple(remap[v] for v in f.verts) for f in fs])
            for slot in material_slots:
                m.materials.append(slot)
            for old,new in zip(fs,m.polygons):
                new.material_index=old.material_index
            o=bpy.data.objects.new("source offcut "+obj.name+" "+str(idx),m)
            bpy.context.collection.objects.link(o)
            separated.append(o)
        bmesh.ops.delete(b,geom=list(seen-clusters[0]),context="VERTS")
        b.to_mesh(obj.data)
        obj.data.update()
        return separated
    finally:
        b.free()

def recover_source_satellites():
    torso=pieces["rig_torso"]
    recovered=[]
    pending=[]
    for extra in split_connected_satellites(torso):
        low,high=bounds(extra)
        if not (.142<min(abs(low[0]),abs(high[0]))<=.235 and .009<low[1]<high[1]<.211 and .595<low[2]<high[2]<.689):
            raise ValueError("Unexpected torso offcut "+str([low,high]))
        side="left" if low[0]>0 else "right"
        pending.append((extra,"rig_leg_"+side+"_thigh","hip-drum skin to the corresponding thigh"))
    for side in ("left","right"):
        t="rig_leg_"+side+"_thigh"
        s="rig_leg_"+side+"_shin"
        for extra in split_connected_satellites(pieces[t]):
            low,high=bounds(extra)
            if not (.129<low[1]<.159 and .425<low[2]<high[2]<.453):
                raise ValueError("Unexpected thigh offcut "+str([low,high]))
            pending.append((extra,s,"shin cheek originally clipped by the front relief"))
        for extra in split_connected_satellites(pieces[s]):
            low,high=bounds(extra)
            size=max(hi-lo for lo,hi in zip(low,high))
            if size<=.0025 and len(extra.data.vertices)<=8 and .16<low[2]<.188:
                recovered.append({"decision":"removed disconnected sub-2.5 mm equivalent ankle-cut speck","bounds":[low,high]})
                bpy.data.objects.remove(extra,do_unlink=True)
                continue
            if not (.15<low[1]<high[1]<.171 and .465<low[2]<high[2]<.480):
                raise ValueError("Unexpected shin offcut "+str([low,high]))
            pending.append((extra,t,"upper-link skin originally clipped by the knee guard"))
    details={}
    for index,(extra,target,decision) in enumerate(pending):
        extra.name="blackstep_"+target.removeprefix("rig_")+"_trim_"+str(index)
        details[extra.name]=(target,extra)
        recovered.append({"decision":decision,"mesh":extra.name,"owner":target,
                          "polygons":len(extra.data.polygons),"bounds":bounds(extra)})
    return recovered,details



recovered,owned_details=recover_source_satellites()
relax={"prow":localized_relax(pieces["rig_torso"],"prow")}
for side in ("left","right"):
    key="rig_leg_"+side+"_shin"
    relax[key]=localized_relax(pieces[key],"shin")
bearing=yaw_bearing(pelvis,waist)
for key,obj in pieces.items():
    reports[key]=audit(obj)
    print("AUDIT",key,reports[key]["triangles"],len(reports[key]["islands"]),reports[key]["nonManifoldEdges"],reports[key]["tinyFaces"],flush=True)
detail_reports={name:audit(obj) for name,(_,obj) in owned_details.items()}
if any(r["nonManifoldEdges"] for r in [*reports.values(),*detail_reports.values()]):
    raise ValueError("Candidate contains a non-manifold rigid part or fitted trim")
contract={"groups":groups,"meshGroups":{**{obj.name:key for key,obj in pieces.items()},bearing.name:"rig_pelvis",**{name:owner for name,(owner,_) in owned_details.items()}},"anchors":anchors,"axis":"Blender +Z up and -Y forward"}
(out/"rig-contract.json").write_text(json.dumps(contract,indent=2)+"\n")
(out/"partition.json").write_text(json.dumps({"sourceSha256":recipe["inputs"]["raw"]["sha256"],"parts":reports,"trimParts":detail_reports,"sourceSpaceSurfaceCleanup":relax,"reassignedOffcuts":recovered,"bearing":{"parent":"rig_pelvis","radius":.082,"waistRelief":.002}},indent=2)+"\n")
geometry=out/"geometry.glb"
bpy.ops.export_scene.gltf(filepath=str(geometry),export_format="GLB",export_animations=False,export_extras=True)
document,binary=read_glb(geometry)
binary,cleanup=clean_exported_triangles(document,binary)
(out/"triangle-cleanup.json").write_text(json.dumps(cleanup,indent=2)+"\n")
document,indices,groups,pivots,owned,bindings=package_neutral_rig(document,contract,
      scene_name="Blackstep A neutral repair",generator="Heavy Rig Blackstep source-specific separation")
document["extras"]={"chassisId":"blackstep","scope":"neutral articulation candidate","sourceSha256":recipe["inputs"]["raw"]["sha256"]}
write_glb(out/"blackstep-a-rig.glb",document,binary)

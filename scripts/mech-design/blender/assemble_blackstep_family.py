"""Assemble Blackstep A/B/C from the exact approved neutral rig and three front cartridge designs."""
import argparse
import copy
import hashlib
import importlib.util
import json
import math
from pathlib import Path
import sys
import struct

import bmesh
import bpy
from mathutils import Vector

p=argparse.ArgumentParser()
p.add_argument("--repo",type=Path,required=True)
p.add_argument("--output",type=Path,required=True)
p.add_argument("--palette",type=Path)
p.add_argument("--clearance",type=Path)
a=p.parse_args(sys.argv[sys.argv.index("--")+1:])
sys.path.insert(0,str(a.repo/"scripts/mech-design/blender"))
from rigid_packaging import read_glb,write_glb,package_neutral_rig,accessor_values

art=a.repo/"design/mechs/assets/blackstep/articulation"
source=art/"blackstep-a-rig.glb"
contract_source=art/"rig-contract.json"
approval=json.loads((art/"approval.json").read_text())
SHA="c3f36441b8915fdf97050a0c55a331dd571a297e949ead83b249713625e05f66"
def pack_valid_triangle_lists(document,source_data):
    """Clean only float-rounding degeneracy, without modifying shared index accessors."""
    data=bytearray(source_data)
    report=[]
    cache={}
    for mesh in document["meshes"]:
        kept_primitives=[]
        for primitive in mesh["primitives"]:
            idx=primitive["indices"]
            pos=primitive["attributes"]["POSITION"]
            assert primitive.get("mode",4)==4
            key=(pos,idx)
            if key not in cache:
                vertices=accessor_values(document,source_data,pos)
                indices=[i for i, in accessor_values(document,source_data,idx)]
                assert len(indices)%3==0
                kept=[]
                for i in range(0,len(indices),3):
                    tri=indices[i:i+3]
                    p0,p1,p2=[vertices[j] for j in tri]
                    ab=tuple(v-u for u,v in zip(p0,p1))
                    ac=tuple(v-u for u,v in zip(p0,p2))
                    area=(ab[1]*ac[2]-ab[2]*ac[1],ab[2]*ac[0]-ab[0]*ac[2],ab[0]*ac[1]-ab[1]*ac[0])
                    if any(area): kept.extend(tri)
                dropped=(len(indices)-len(kept))//3
                if dropped:
                    report.append({"mesh":mesh.get("name"),"zeroAreaTriangles":dropped})
                    if kept:
                        data.extend(b"\0"*(-len(data)%4))
                        offset=len(data)
                        component=document["accessors"][idx]["componentType"]
                        size={5121:"B",5123:"H",5125:"I"}[component]
                        packed=struct.pack("<"+size*len(kept),*kept)
                        data.extend(packed)
                        view=len(document["bufferViews"])
                        document["bufferViews"].append({"buffer":0,"byteOffset":offset,"byteLength":len(packed),"target":34963})
                        new=len(document["accessors"])
                        document["accessors"].append({"bufferView":view,"componentType":component,"count":len(kept),"type":"SCALAR","min":[min(kept)],"max":[max(kept)]})
                        cache[key]=new
                    else:
                        cache[key]=None
                else:
                    cache[key]=idx
            if cache[key] is not None:
                primitive["indices"]=cache[key]
                kept_primitives.append(primitive)
        if not kept_primitives:
            raise ValueError("GLB triangle cleanup removed an entire valued mesh")
        mesh["primitives"]=kept_primitives
    return data,report



def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()
assert sha(source)==approval["ownerArticulationApproval"]["sha256"]==SHA
assert approval["status"]=="owner-approved-neutral-articulation"
out=a.output
out.mkdir(parents=True,exist_ok=False)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(source))
bpy.context.view_layer.update()
contract=json.loads(contract_source.read_text())
palette_info=None
if a.palette:
    spec=importlib.util.spec_from_file_location("blackstep_palette",a.palette)
    library=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(library)
    palette_info=library.apply_palette()
    palette_info={"producerSha256":sha(a.palette),"report":palette_info}

clearance_info=None
clearance_owners={}
if a.clearance:
    spec=importlib.util.spec_from_file_location("blackstep_clearance",a.clearance)
    library=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(library)
    clearance_owners, report=library.apply_clearance_split()
    contract["meshGroups"].update(clearance_owners)
    clearance_info={"producerSha256":sha(a.clearance),"report":report}
cut_y=-.318
common={}
modobjs={}
sockets={}
mounts={}
pristine={
    "A":{"roof":"autocannon","left-arm":"ppc","right-arm":"ppc"},
    "B":{"roof":"autocannon","left-arm":"cluster-rockets-6","right-arm":"cluster-rockets-6"},
    "C":{"roof":"autocannon","left-arm":"laser","right-arm":"machine-gun"},
}
def material(name,color,metallic=.13,emission=0):
    m=bpy.data.materials.new(name)
    m.diffuse_color=(*color,1)
    m.use_nodes=True
    node=m.node_tree.nodes.get("Principled BSDF")
    node.inputs["Base Color"].default_value=(*color,1)
    node.inputs["Roughness"].default_value=.65
    node.inputs["Metallic"].default_value=metallic
    if emission:
        node.inputs["Emission Color"].default_value=(*color,1)
        node.inputs["Emission Strength"].default_value=emission
    return m
liner=material("Socket · graphite",(.078,.091,.100),.20)
gunmetal=material("Cartridge · hardened steel",(.155,.185,.204),.38)
chamfer=material("Cartridge · collar",(.255,.295,.304),.29)
pale=material("Cartridge · sand alloy",(.43,.322,.178),.19)
inset=material("Cartridge · recessed surfaces",(.024,.031,.038),.11)
optic=material("ARC · recessed teal glass",(.029,.44,.37),.16,.4)
optic_rim=material("ARC · ceramic bezel",(.139,.286,.254),.14)
coolcap=material("HAILSTORM · primer copper",(.369,.197,.079),.34)

def mesh(name,verts,faces,materials,indices):
    data=bpy.data.meshes.new(name)
    data.from_pydata(verts,[],faces)
    for m in materials:
        data.materials.append(m)
    b=bmesh.new()
    try:
        b.from_mesh(data)
        b.faces.ensure_lookup_table()
        for index,f in enumerate(b.faces):
            f.material_index=indices[index]
        bmesh.ops.recalc_face_normals(b,faces=list(b.faces))
        if any(not e.is_manifold for e in b.edges): raise ValueError("Uncapped cartridge "+name)
        b.to_mesh(data)
    finally:
        b.free()
    o=bpy.data.objects.new(name,data)
    bpy.context.collection.objects.link(o)
    return o

def flatten(o):
    world=o.matrix_world.copy()
    o.parent=None
    o.matrix_world=world

def slice_arm(o,name,keep_front):
    """Only cut the approved forearm at the measured common cartridge plane."""
    b=bmesh.new()
    try:
        b.from_mesh(o.data)
        bmesh.ops.remove_doubles(b,verts=list(b.verts),dist=2e-8)
        bmesh.ops.transform(b,matrix=o.matrix_world,verts=list(b.verts))
        bmesh.ops.bisect_plane(b,geom=list(b.verts)+list(b.edges)+list(b.faces),
            plane_co=Vector((0,cut_y,0)),plane_no=Vector((0,1,0)),dist=1e-7,
            clear_inner=not keep_front,clear_outer=keep_front)
        rim=[e for e in b.edges if e.is_boundary and all(abs(v.co.y-cut_y)<4e-6 for v in e.verts)]
        if not rim: raise ValueError("Missing cartridge perimeter")
        cap=bmesh.ops.holes_fill(b,edges=rim,sides=0)["faces"]
        if len(cap)!=1: raise ValueError(f"Socket {name} has {len(cap)} boundary loops")
        b.normal_update()
        surface=cap[0]
        coords=[(v.co.x,v.co.z) for v in surface.verts]
        if surface.normal.y*(1 if keep_front else -1)<0:
            surface.normal_flip()
        data=bpy.data.meshes.new(name)
        for m in o.data.materials: data.materials.append(m)
        data.materials.append(liner)
        surface.material_index=len(data.materials)-1
        b.to_mesh(data)
        obj=bpy.data.objects.new(name,data)
        bpy.context.collection.objects.link(obj)
        return obj,coords
    finally:
        b.free()

def rings(name,levels,materials,wall_slots,cap_slots):
    """Watertight section loft. Each level is (Y, perimeter[X,Z])."""
    n=len(levels[0][1])
    assert n>=3 and all(len(pts)==n for _,pts in levels)
    verts=[(x,y,z) for y,pts in levels for x,z in pts]
    faces=[tuple(reversed(range(n)))]
    indices=[cap_slots[0]]
    for k in range(len(levels)-1):
        base=k*n
        for i in range(n):
            j=(i+1)%n
            faces.append((base+i,base+j,base+n+j,base+n+i))
            indices.append(wall_slots[k])
    base=(len(levels)-1)*n
    faces.append(tuple(range(base,base+n)))
    indices.append(cap_slots[1])
    return mesh(name,verts,faces,materials,indices)

def circle(cx,cz,wx,wz,count,angle=0):
    return [(cx+wx*math.cos(th+angle),cz+wz*math.sin(th+angle)) for th in (i*math.tau/count for i in range(count))]

def tube(name,cx,cz,yfront,yback,outer,bore,material_rim,segments=16):
    # Blind axial recess with actual rim, walls and closed back.
    inside=min(.019,(yback-yfront)*.75)
    profiles=[
        (yback,circle(cx,cz,outer*.88,outer*.88,segments)),
        (yfront+.004,circle(cx,cz,outer,outer,segments)),
        (yfront,circle(cx,cz,outer*.91,outer*.91,segments)),
        (yfront,circle(cx,cz,bore,bore,segments)),
        (yfront+inside,circle(cx,cz,bore*.96,bore*.96,segments)),
    ]
    return rings(name,profiles,[gunmetal,material_rim,inset],[0,0,1,2],[0,2])

def shell(name,rim,cx,cz,front,trim):
    def size(scale):
        return [(cx+(x-cx)*scale,cz+(z-cz)*scale) for x,z in rim]
    return rings(name,[
        (cut_y+.001,size(.997)),(cut_y-.009,size(.994)),(front+.005,size(.942)),
        (front,size(.892)),(front,size(.752)),(front+.007,size(.725)),(cut_y-.010,size(.715))
    ],[gunmetal,trim,inset],[0,0,1,1,2,2],[0,2])

def register(side,key,objs,origin,exits):
    assert key not in modobjs.setdefault(side,{})
    modobjs[side][key]=[o.name for o in objs]
    mounts.setdefault(side,{})[key]={"muzzle":origin,"physicalExits":exits}

for mesh_name,key in contract["meshGroups"].items():
    o=bpy.data.objects["geometry_"+mesh_name]
    if key not in ("rig_mount_left-arm","rig_mount_right-arm"):
        common[o.name]=key
        flatten(o)
for side,sgn in [("left-arm",1),("right-arm",-1)]:
    k="rig_mount_"+side
    o=bpy.data.objects["geometry_blackstep_mount_"+side]
    receiver,rim=slice_arm(o,"blackstep_receiver_"+side,False)
    ppc,_=slice_arm(o,"blackstep_insert_ppc_"+side,True)
    bpy.data.objects.remove(o,do_unlink=True)
    common[receiver.name]=k
    x0,x1=min(pt[0] for pt in rim),max(pt[0] for pt in rim)
    z0,z1=min(pt[1] for pt in rim),max(pt[1] for pt in rim)
    cx,cz=(x0+x1)/2,(z0+z1)/2
    sockets[side]={
        "parent":k,"interfacePlaneY":cut_y,"worldCenter":[cx,cut_y,cz],"axis":[0,-1,0],
        "outlineBounds":[[x0,z0],[x1,z1]],"outline":[list(pt) for pt in rim],
        "compatibleModels":["ppc","cluster-rockets-6","laser" if sgn==1 else "machine-gun"],
        "sharedReceiver":receiver.name,
    }
    register(side,"ppc",[ppc],[sgn*.35,-.383,.549],[])
    front=-.373
    body=shell("blackstep_insert_hailstorm_"+side,rim,cx,cz,front,pale)
    exits=[]
    tubes=[]
    for row in range(2):
        for col in range(3):
            x=cx+.0283*(col-1)
            z=cz+.029*(row-.5)
            y=front-.002
            if not (abs(x-cx)+.013<.46*(x1-x0) and abs(z-cz)+.013<.41*(z1-z0)):
                raise ValueError("Launcher tube outside socket aperture")
            t=tube("blackstep_hailstorm_"+side+"_"+str(row*3+col),x,z,y,cut_y-.023,
                  .0136,.0093,coolcap,16)
            tubes.append(t)
            exits.append([x,y-.0009,z])
    register(side,"cluster-rockets-6",[body,*tubes],min(exits,key=lambda x:abs(x[0]-cx)+abs(x[2]-cz)),exits)
    if sgn==1:
        front=-.373
        body=shell("blackstep_insert_arc_"+side,rim,cx,cz,front,chamfer)
        shape=lambda scale:circle(cx,cz,.047*scale,.042*scale,8,math.pi/8)
        emitter=rings("blackstep_arc_bezel_"+side,[
            (cut_y-.017,shape(.98)),(front+.004,shape(1)),(front-.002,shape(.92)),
            (front-.002,shape(.77)),(front+.009,shape(.72)),(front+.019,shape(.72)),
        ],[gunmetal,optic_rim,inset],[0,1,1,0,2],[0,2])
        lens=rings("blackstep_arc_optic_"+side,[
            (front+.018,shape(.716)),(front+.010,shape(.716)),(front+.008,shape(.645)),
        ],[optic_rim,optic],[0,1],[0,1])
        register(side,"laser",[body,emitter,lens],[cx,front-.006,cz],[])
    else:
        front=-.361
        body=shell("blackstep_insert_rattler_"+side,rim,cx,cz,front,chamfer)
        wedge=lambda scale:circle(cx,cz,.046*scale,.042*scale,8,math.pi/8)
        block=rings("blackstep_rattler_receiver_"+side,[
            (cut_y-.016,wedge(.97)),(front-.003,wedge(.97)),
            (front-.016,wedge(.87)),(front-.021,wedge(.72)),
        ],[gunmetal,chamfer],[0,1,0],[0,0])
        exits=[]
        tubes=[]
        for k in range(3):
            th=math.pi/2+math.tau*k/3
            x,z=cx+.016*math.cos(th),cz+.016*math.sin(th)
            y=-.422
            tubes.append(tube("blackstep_rattler_barrel_"+str(k),x,z,y,front-.017,
                .0114,.0061,chamfer,16))
            exits.append([x,y-.001,z])
        register(side,"machine-gun",[body,block,*tubes],exits[0],exits)

# Every as-exported variant reuses identical buffer resources and body placements.
# Only the selected insert mesh nodes and emitter origins are included in its scene.
contract["anchors"]=[item for item in contract["anchors"] if item["parent"]=="rig_mount_roof"]
bpy.context.view_layer.update()
bpy.ops.object.select_all(action="DESELECT")
for obj in bpy.context.scene.objects:
    if obj.type=="MESH":
        obj.select_set(True)
library_path=out/"library.glb"
bpy.ops.export_scene.gltf(filepath=str(library_path),export_format="GLB",use_selection=True,
                         export_animations=False,export_extras=False)
library,binary=read_glb(library_path)
binary,cleanup=pack_valid_triangle_lists(library,binary)
assert {node["name"] for node in library["nodes"] if "mesh" in node}==set(common)|{name for data in modobjs.values() for parts in data.values() for name in parts}
records={}
for variant,loadout in pristine.items():
    assignment=dict(common)
    used=list(contract["anchors"])
    for key in ("left-arm","right-arm"):
        weapon=loadout[key]
        part_names=modobjs[key][weapon]
        parent=sockets[key]["parent"]
        by_type=mounts[key][weapon]
        assignment.update({name:parent for name in part_names})
        used.append({"name":"muzzle_"+key,"parent":parent,"worldPosition":by_type["muzzle"],"direction":[0,-1,0]})
        for i,origin in enumerate(by_type["physicalExits"]):
            used.append({"name":"physical_exit_"+key+"_"+str(i),"parent":parent,"worldPosition":origin,"direction":[0,-1,0]})
    standalone=copy.deepcopy(library)
    standalone["nodes"]=[node for node in standalone["nodes"] if node.get("name") in assignment]
    assert all(not node.get("children") for node in standalone["nodes"])
    standalone["scenes"]=[{"nodes":list(range(len(standalone["nodes"])))}]
    standalone["scene"]=0
    assembly={"groups":contract["groups"],"meshGroups":assignment,"anchors":used}
    completed,indices,groups,pivots,owned,bindings=package_neutral_rig(standalone,assembly,
        scene_name="Blackstep "+variant+" fitted assembly",generator="Heavy Rig Blackstep modular cartridges")
    completed["extras"]={"chassisId":"blackstep","variant":variant,"approvedRigSha256":SHA,"scope":"visual assembly draft"}
    target=out/("blackstep-"+variant.lower()+".glb")
    write_glb(target,completed,binary)
    records[variant]={"loadout":loadout,"glb":target.name,"sha256":sha(target),"assembly":assembly}
(out/"family.json").write_text(json.dumps({"status":"pending-variant-visual-approval","approvedRigSha256":SHA,
    "fits":records,"sharedMeshNames":list(common),"sockets":sockets,"modules":modobjs,"mounts":mounts,
    "palette":palette_info,"clearance":clearance_info,"exportTriangleCleanup":cleanup},indent=2,allow_nan=False)+"\n")
print("Shared mesh nodes",len(common),"variant count",len(records))

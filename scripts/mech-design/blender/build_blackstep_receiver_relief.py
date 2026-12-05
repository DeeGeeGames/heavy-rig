"""Cut runtime clearance pockets into the two shared Blackstep receivers.

Only the two mount-local replacement meshes are exported. The approved fitted
source remains read-only. Run Blender with -- <fitted A GLB> <new output GLB>.
"""
import hashlib
import json
from pathlib import Path
import sys

import bmesh
import bpy
from mathutils import Matrix

src, out = map(Path, sys.argv[sys.argv.index("--") + 1:])
if out.suffix != ".glb" or out.exists() or out.with_suffix(".json").exists():
    raise ValueError("Choose a new GLB output path")
out.parent.mkdir(parents=True, exist_ok=True)
fit_hash = "6aca25884d4350cc432e01158bc7b4977d17f569b98c02bf8e1506f5a7a57de4"
assert hashlib.sha256(src.read_bytes()).hexdigest() == fit_hash, "Require exact approved Blackstep A fit"
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(src), merge_vertices=True)
# Open a recess above the high hip when the torso crosses the running stride.
# The narrower outboard section keeps the external elbow shell and front seam.
profile = [(-.181,.480),(.009,.480),(.009,.605),(-.002,.645),(-.028,.654),(-.080,.650),(-.136,.622),(-.180,.554)]
outboard = [(-.149,.487),(.004,.487),(.004,.547),(-.014,.603),(-.049,.620),(-.090,.618),(-.130,.584),(-.149,.535)]
xmax = .357
loft = [(.225, profile), (.330, profile), (xmax, outboard)]
mode = "loft"
SIDES=('left','right')
PROOF = {'inputSha256':fit_hash,'profileYZ':profile,'XworldMaxAbs':xmax,'loftProfiles':loft,'mode':mode,
    'scope':'Blackstep runtime receiver pocket','receivers':{}}
def topo(m, weld=False):
    B=bmesh.new();B.from_mesh(m)
    if weld:
        bmesh.ops.remove_doubles(B,verts=list(B.verts),dist=2e-8); B.to_mesh(m)
    non=sum(not e.is_manifold for e in B.edges)
    nfaces=len(B.faces); B.free()
    return non,nfaces
objs=[]
for s,side in zip(SIDES,(1,-1)):
    n=f'geometry_blackstep_receiver_{s}-arm'
    name=f'connection_rig_mount_{s}-arm_receiver'
    owner=bpy.data.objects[f'rig_mount_{s}-arm']
    o=bpy.data.objects[n]
    assert o and o.type=='MESH'
    print(n,'world translation',o.matrix_world.translation,'attrs',[(v.name,v.data_type,v.domain) for v in o.data.attributes],flush=True)
    orig=topo(o.data,True)
    assert orig[0]==0,(n,orig)
    N=len(profile)
    points=[(side*x,y,z) for x,section in loft for y,z in section]
    end=N*(len(loft)-1)
    faces=[tuple(range(N)),tuple(range(end,end+N))]
    for start in range(0,end,N):
        for i in range(N):
            a,b=start+i,start+(i+1)%N
            if start>0:faces.extend([(a,b,b+N),(a,b+N,a+N)])
            else:faces.append((a,b,b+N,a+N))
    mesh=bpy.data.meshes.new("receiver-relief cutter")
    mesh.from_pydata(points,[],faces)
    for mat in o.data.materials:mesh.materials.append(mat)
    print(name,'materials',[mat.name for mat in o.data.materials],flush=True)
    cap='Blackstep Graphite'
    dark=next(i for i,mat in enumerate(o.data.materials) if mat.name==cap)
    for poly in mesh.polygons:poly.material_index=dark
    B=bmesh.new();B.from_mesh(mesh);bmesh.ops.recalc_face_normals(B,faces=list(B.faces));B.to_mesh(mesh);B.free()
    for a in o.data.attributes:
        if a.name=='position' or a.is_required or a.name in mesh.attributes or a.name.startswith('.'):continue
        if a.domain not in ('POINT','CORNER','FACE') or a.data_type not in ('FLOAT','FLOAT2','FLOAT_VECTOR','FLOAT_COLOR','BYTE_COLOR'):continue
        x=mesh.attributes.new(a.name,a.data_type,a.domain)
        for p in x.data:
            if a.data_type in ('FLOAT_COLOR','BYTE_COLOR'):
                p.color=(.062,.057,.051,1) if a.name.lower().startswith('color') else (0,0,0,1)
            elif a.data_type=='FLOAT':
                p.value=0
            else:
                p.vector=tuple(0 for k in range(2 if a.data_type=='FLOAT2' else 3))
    cut=bpy.data.objects.new("receiver relief proof cutter",mesh)
    bpy.context.collection.objects.link(cut)
    mod=o.modifiers.new('proof pocket','BOOLEAN');mod.operation='DIFFERENCE';mod.solver='EXACT';mod.object=cut
    bpy.context.view_layer.update()
    dg=bpy.context.evaluated_depsgraph_get()
    new=bpy.data.meshes.new_from_object(o.evaluated_get(dg),preserve_all_data_layers=True,depsgraph=dg)
    o.modifiers.remove(mod)
    o.data=new
    r=topo(new,True)
    print(n,'closed',r,'input',orig,flush=True)
    assert r[0]==0 and r[1]>0 and r!=orig,(n,r,orig)
    # At output, bake world geometry minus the packed owner translation to an
    # identity node. The owning receiver subnode in the kit does not rotate.
    offset=Matrix.Translation(-owner.matrix_world.translation)@o.matrix_world
    o.data.transform(offset)
    o.parent=None;o.matrix_world=Matrix.Identity(4);o.name=name
    PROOF['receivers'][name]={'sourceNode':n,'owner':owner.name,'worldPivot':list(owner.matrix_world.translation),
                              'beforeTriangles':orig[1],'closedFaces':r[1]}
    bpy.data.objects.remove(cut,do_unlink=True)
    objs.append(o)
bpy.ops.object.select_all(action='DESELECT')
for o in objs:o.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(out),export_format='GLB',export_yup=True,
    export_animations=False,use_selection=True,export_extras=False)
PROOF['outputSha256']=hashlib.sha256(out.read_bytes()).hexdigest()
out.with_suffix('.json').write_text(json.dumps(PROOF,indent=2)+'\n')

import { Box3, BoxGeometry, CylinderGeometry, Group, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, Raycaster, Vector3 } from 'three';
import type { FrameId } from './frames';
import { floodOffsets, floodSplay, HEADLIGHT_OPTICS, headlightMounts, type HeadlightKind } from './headlight-optics';

export interface RigHeadlightEmitter {
	readonly kind: HeadlightKind;
	/** The glass centre and its local +X axis define the optical origin and direction. */
	readonly lens: Object3D;
}

interface RigHeadlights {
	readonly emitters: readonly RigHeadlightEmitter[];
	setEnabled: (on: boolean) => void;
	dispose: () => void;
}

export const createRigHeadlights = function (root: Group, frame: FrameId): RigHeadlights {
	const { flood: [floodOffset, floodHeight], search: [searchOffset, searchHeight] } = headlightMounts(frame);
	const casing = new MeshStandardMaterial({ color: '#414c50', metalness: .35, roughness: .65 });
	const dark = new MeshBasicMaterial({ color: '#253238' });
	const lit = {
		flood: new MeshBasicMaterial({ color: '#ffe2a3', toneMapped: false }),
		search: new MeshBasicMaterial({ color: '#e3f5ff', toneMapped: false }),
	};
	const box = new BoxGeometry(1, 1, 1);
	const drum = new CylinderGeometry(.5, .5, 1, 10).rotateZ(-Math.PI / 2);
	const holders: Group[] = [];
	const emitters: { kind: RigHeadlightEmitter['kind']; lens: Mesh<BoxGeometry | CylinderGeometry, MeshBasicMaterial> }[] = [];
	const fit = function (kind: RigHeadlightEmitter['kind'], offsets: readonly number[], height: number) {
		const part = kind === 'flood' ? 'pelvis' : 'torso';
		const authored = root.getObjectByName(`rig_${part}`);
		const joint = authored ?? root.getObjectByName(kind === 'flood' ? 'hull' : 'turret');
		if (!joint) return;
		const plates = joint.children.filter(function (child) {
			return authored ? child.name.endsWith(`_${part}`) && /^(geometry|plates)_/.test(child.name) : child instanceof Mesh;
		});
		if (!plates.length) return;
		// Fit once in the joint's own forward/up/right axes. Native GLBs face +Z;
		// the procedural fallback faces +X. Subsequent movement comes from parenting.
		const holder = new Group();
		holder.name = `headlight-${part}`;
		joint.updateWorldMatrix(true, true);
		const relative = new Matrix4().copy(root.matrixWorld).invert().multiply(joint.matrixWorld);
		holder.scale.setScalar(1 / new Vector3().setFromMatrixScale(relative).x);
		if (authored) holder.rotation.y = -Math.PI / 2;
		joint.add(holder); holders.push(holder);
		holder.updateWorldMatrix(false, false);
		const inverse = holder.matrixWorld.clone().invert();
		const bounds = new Box3(), localBox = new Box3();
		for (const plate of plates) plate.traverse(function (mesh) {
			if (!(mesh instanceof Mesh)) return;
			const geometry = mesh.geometry;
			if (!geometry.boundingBox) geometry.computeBoundingBox();
			if (geometry.boundingBox) bounds.union(localBox.copy(geometry.boundingBox).applyMatrix4(relative.multiplyMatrices(inverse, mesh.matrixWorld)));
		});
		if (bounds.isEmpty()) return;
		const ray = new Raycaster();
		const direction = new Vector3(-1, 0, 0).transformDirection(holder.matrixWorld);
		for (const side of offsets) {
			// Cast onto the actual armour surface so the casing sits flush on either model.
			const from = new Vector3(bounds.max.x + 8, bounds.min.y + height * (bounds.max.y - bounds.min.y), side);
			ray.set(holder.localToWorld(from), direction);
			const hit = ray.intersectObjects(plates)[0];
			if (!hit) continue;
			const fixture = new Group(); fixture.name = `rig-${kind}-light`;
			fixture.position.copy(holder.worldToLocal(hit.point));
			const splay = kind === 'flood' ? floodSplay(side) : 0;
			fixture.rotation.set(0, -splay, -HEADLIGHT_OPTICS[kind].tilt, 'YXZ');
			holder.add(fixture);
			const geometry = kind === 'flood' ? box : drum;
			const housing = new Mesh(geometry, casing);
			housing.scale.set(5, kind === 'flood' ? 4.5 : 6, kind === 'flood' ? 7 : 6);
			housing.position.x = 1; housing.receiveShadow = true;
			const lens = new Mesh(geometry, dark); lens.name = `${kind}-lens`;
			lens.scale.set(.6, housing.scale.y * .72, housing.scale.z * .78); lens.position.x = 3.7;
			fixture.add(housing, lens); emitters.push({ kind, lens });
		}
	};
	fit('flood', floodOffsets(floodOffset), floodHeight);
	fit('search', [searchOffset], searchHeight);
	return {
		emitters,
		setEnabled: function (on: boolean) {
			for (const emitter of emitters) emitter.lens.material = on ? lit[emitter.kind] : dark;
		},
		dispose: function () {
			for (const holder of holders) holder.removeFromParent();
			box.dispose(); drum.dispose(); casing.dispose(); dark.dispose(); lit.flood.dispose(); lit.search.dispose();
		},
	};
};

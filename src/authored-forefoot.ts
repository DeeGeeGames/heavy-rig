import { BufferGeometry, Float32BufferAttribute, Group, Mesh, Vector3, type Object3D } from 'three';
import type { ChassisId } from './frames';
import { named } from './mech-cartridges';

// Measured on the playable plates, in ankle-local metres along +Z. Place
// the break just beyond the instep, across all claws of a split toe.
const ballStation = {
	warden: .091, kestrel: .09, maul: .145, longbow: .07, morrow: .052,
	rook: .07, bastion: .116, harrow: .083, specter: .037, blackstep: .11, sidelifter: .11,
} satisfies Record<ChassisId, number>;

// Some shoes have one continuous tread from heel to toe. Cut the crossing
// triangles at the hinge so both rigid parts retain the original silhouette,
// plate colours and paint mask. Keep coordinates local to the original mesh
// so patterned finishes also meet at the seam.
const splitShoe = function (source: BufferGeometry, station: number) {
	const indices = source.index;
	if (!indices) throw new Error('Expected indexed foot plates');
	const position = source.getAttribute('position');
	const distances = Array.from({ length: position.count }, function (_, i) { return position.getZ(i) - Math.fround(station); });
	const section = function (side: number) {
		const attributes = Object.entries(source.attributes).map(function ([name, input]) { return { name, input, values: new Array<number>() }; });
		const triangles: number[] = [];
		const vertices = new Map<number, number>();
		const vertex = function (a: number, b = a, t = 0) {
			const key = a * position.count + b;
			const found = vertices.get(key);
			if (found !== undefined) return found;
			const index = vertices.size;
			vertices.set(key, index);
			for (const { input, values } of attributes) for (let c = 0; c < input.itemSize; c++) {
				const start = input.getComponent(a, c);
				values.push(start + t * (input.getComponent(b, c) - start));
			}
			return index;
		};
		for (let i = 0; i < indices.count; i += 3) {
			const polygon: number[] = [];
			for (let edge = 0; edge < 3; edge++) {
				const a = indices.getX(i + edge), b = indices.getX(i + (edge + 1) % 3);
				const da = distances[a], db = distances[b];
				if (da === undefined || db === undefined) throw new Error('Invalid foot plate index');
				if (side * da >= 0) polygon.push(vertex(a));
				if (da * db < 0) polygon.push(da < 0 ? vertex(a, b, da / (da - db)) : vertex(b, a, db / (db - da)));
			}
			const [a, b, c, d] = polygon;
			if (a === undefined || b === undefined || c === undefined) continue;
			triangles.push(a, b, c);
			if (d !== undefined) triangles.push(a, c, d);
		}
		if (!triangles.length) throw new Error('Foot hinge outside shoe');
		const geometry = new BufferGeometry().setIndex(triangles);
		for (const { name, input, values } of attributes) geometry.setAttribute(name, new Float32BufferAttribute(values, input.itemSize));
		return geometry;
	};
	source.computeBoundingBox();
	if (!source.boundingBox) throw new Error('Missing foot plate bounds');
	return { heel: section(-1), toe: section(1), pivot: new Vector3(0, source.boundingBox.min.y, station) };
};

export const prepareForefeet = function (scene: Object3D, chassis: ChassisId) {
	const shoes = (['left', 'right'] as const).map(function (side) {
		const foot = named(scene, `rig_leg_${side}_foot`);
		const mesh = foot.children[0];
		if (!(mesh instanceof Mesh) || foot.children.length !== 1 || Array.isArray(mesh.material)
			|| !mesh.material.name.endsWith(' plate colors')) return undefined;
		return splitShoe(mesh.geometry, ballStation[chassis]);
	});
	return {
		fit: function (foot: Object3D, index: number) {
			const shoe = shoes[index];
			if (!shoe) return undefined;
			const mesh = foot.children[0];
			if (!(mesh instanceof Mesh)) throw new Error('Missing foot plates');
			mesh.geometry = shoe.heel;
			const hinge = new Group(); hinge.name = 'toe-hinge'; hinge.position.copy(shoe.pivot);
			const toe = new Mesh(shoe.toe, mesh.material); toe.name = mesh.name + '_toe';
			toe.position.copy(shoe.pivot).negate();
			hinge.add(toe); foot.add(hinge);
			return hinge;
		},
		dispose: function () {
			for (const shoe of shoes) { shoe?.heel.dispose(); shoe?.toe.dispose(); }
		},
	};
};

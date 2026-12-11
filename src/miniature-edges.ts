import { BufferAttribute, MathUtils, Triangle, Vector3, type BufferGeometry, type Mesh } from 'three';

// Weld positions across split normals and UV seams for the angle calculation
// only. Coplanar triangles must never pick up a painted diagonal.
const weldedVertices = function (source: BufferGeometry) {
	const vertices = source.getAttribute('position');
	const ids = new BufferAttribute(new Uint32Array(vertices.count), 1);
	const welded = new Map<number | string, number>();
	for (let i = 0; i < vertices.count; i++) {
		const x = Math.round(vertices.getX(i) * 1e5), y = Math.round(vertices.getY(i) * 1e5), z = Math.round(vertices.getZ(i) * 1e5);
		// Pack three signed 17-bit coordinates into one exact integer for
		// native rig models. Larger procedural parts can exceed that range.
		const span = 2 ** 17;
		const key = Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) < span / 2
			? (x * span + y) * span + z : `${x},${y},${z}`;
		const id = welded.get(key) ?? i;
		if (id === i) welded.set(key, id);
		ids.setX(i, id);
	}
	return ids;
};

// Each of the three weights describes the edge opposite that triangle corner.
const edgeWeights = function (source: BufferGeometry, geometry: BufferGeometry) {
	const ids = weldedVertices(source);
	const vertex = function (corner: number) { return ids.getX(source.index?.getX(corner) ?? corner); };

	// Link matching corners by index. This avoids allocating a list and
	// several objects for every edge on high-detail assets like Blackstep.
	const position = geometry.getAttribute('position');
	const edges = new Map<number, number>();
	const previous = new Int32Array(position.count);
	const edge = function (a: number, b: number, corner: number) {
		const key = Math.min(a, b) * ids.count + Math.max(a, b);
		previous[corner] = edges.get(key) ?? -1;
		edges.set(key, corner);
	};
	const normals = new BufferAttribute(new Float64Array(position.count), 3);
	const a = new Vector3(), b = new Vector3(), c = new Vector3(), normal = new Vector3();
	for (let i = 0; i < position.count; i += 3) {
		const x = vertex(i), y = vertex(i + 1), z = vertex(i + 2);
		edge(y, z, i);
		edge(z, x, i + 1);
		edge(x, y, i + 2);
		a.fromBufferAttribute(position, i);
		b.fromBufferAttribute(position, i + 1);
		c.fromBufferAttribute(position, i + 2);
		Triangle.getNormal(a, b, c, normal);
		normals.setXYZ(i / 3, normal.x, normal.y, normal.z);
	}
	// Overlapping castings can have three or more faces at one edge. Keep
	// the sharpest angle for each face, independent of triangle order.
	const weights = new Uint8Array(position.count * 3);
	for (const last of edges.values()) {
		for (let i = last; i >= 0; i = previous[i] ?? -1) {
			const channel = i % 3, face = i - channel;
			let weight = .6;
			if (previous[last] !== -1) {
				a.fromBufferAttribute(normals, face / 3);
				let cosine = 1;
				for (let j = last; j >= 0; j = previous[j] ?? -1) {
					if (i !== j) cosine = Math.min(cosine, a.dot(b.fromBufferAttribute(normals, Math.floor(j / 3))));
				}
				weight = MathUtils.clamp((1 - cosine) * 3.3 - .06, 0, 1);
			}
			// Repeat the weight at all three corners so interpolation stays flat.
			const off = face * 3 + channel;
			weights[off] = weights[off + 3] = weights[off + 6] = Math.round(weight * 255);
		}
	}
	return new BufferAttribute(weights, 3, true);
};

// A pair of worn recognition stripes wraps over the top of the Warden's
// left shoulder casting. The coordinates travel with the fitted part.
const stripeCoordinates = function (geometry: BufferGeometry, shoulder: boolean) {
	const position = geometry.getAttribute('position');
	const stripe = new BufferAttribute(new Uint8Array(position.count * 2), 2, true);
	if (!shoulder) return stripe;
	geometry.computeBoundingBox();
	const box = geometry.boundingBox;
	if (!box || box.min.x >= box.max.x || box.min.y >= box.max.y || box.min.z >= box.max.z) return stripe;
	const p = new Vector3();
	for (let i = 0; i < position.count; i++) {
		box.getParameter(p.fromBufferAttribute(position, i), p);
		stripe.setXY(i, (p.z + .19 * p.x) / 1.19, p.y);
	}
	return stripe;
};

const expanded = new WeakMap<BufferGeometry, BufferGeometry>();
export const prepareMiniatureEdges = function (mesh: Mesh) {
	const source: BufferGeometry = mesh.geometry;
	if (source.hasAttribute('paintEdges')) return;
	const cached = expanded.get(source);
	if (cached) { mesh.geometry = cached; return; }
	// Batched procedural parts already have independent triangle corners.
	// Expand an indexed asset once and release it with its shared source.
	const geometry = source.index ? source.toNonIndexed() : source;
	if (geometry !== source) {
		geometry.setDrawRange(source.drawRange.start, source.drawRange.count);
		expanded.set(source, geometry);
		const release = function () {
			source.removeEventListener('dispose', release);
			expanded.delete(source);
			geometry.dispose();
		};
		source.addEventListener('dispose', release);
		mesh.geometry = geometry;
	}
	const shoulder = 'geometry_rig_mount_left-shoulder';
	const striped = mesh.name.startsWith(shoulder) || mesh.parent?.name.startsWith(shoulder) === true;
	geometry.setAttribute('paintEdges', edgeWeights(source, geometry));
	geometry.setAttribute('paintStripe', stripeCoordinates(geometry, striped));
};

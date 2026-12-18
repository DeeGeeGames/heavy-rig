import { Mesh, Vector3, type Object3D } from 'three';

// Follow the actual plate that owns each vertex. A point frozen in the
// ankle frame would follow the heel even when the toe stays planted.
export const soleVertices = function (shoe: Object3D) {
	const vertices: { mesh: Mesh; point: Vector3 }[] = [];
	shoe.traverse(function (mesh) {
		if (!(mesh instanceof Mesh)) return;
		const positions = mesh.geometry.getAttribute('position');
		for (let i = 0; i < positions.count; i++) vertices.push({ mesh, point: new Vector3().fromBufferAttribute(positions, i) });
	});
	if (!vertices.length) throw new Error(`Missing sole geometry on ${shoe.name}`);
	return vertices;
};

export const soleContacts = function (shoe: Object3D) {
	const vertices = soleVertices(shoe);
	const samples = vertices.map(function ({ mesh, point }) {
		const world = function () { return point.clone().applyMatrix4(mesh.matrixWorld); };
		return { rest: world(), world };
	});
	const floor = samples.reduce(function (low, point) { return Math.min(low, point.rest.y); }, Infinity);
	const tread = samples.filter(function (point) { return point.rest.y <= floor + 1e-5; });
	const toe = tread.reduce(function (front, point) { return point.rest.x > front.rest.x ? point : front; });
	const heel = tread.reduce(function (back, point) { return point.rest.x < back.rest.x ? point : back; });
	return { toe: toe.world, heel: heel.world, vertices };
};

// Find the contact on a tilted sole, including boots with a bevelled tip.
export const supportVertex = function (vertices: ReturnType<typeof soleVertices>, slope: number) {
	const world = new Vector3();
	const height = function ({ mesh, point }: typeof vertices[number]) {
		world.copy(point).applyMatrix4(mesh.matrixWorld);
		return world.y - slope * world.x;
	};
	const tip = vertices.reduce(function (best, vertex) { return height(vertex) < height(best) ? vertex : best; });
	return function () { return tip.point.clone().applyMatrix4(tip.mesh.matrixWorld); };
};

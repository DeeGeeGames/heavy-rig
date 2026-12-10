import { Mesh, Vector3, type Object3D } from 'three';

// Mark the ends of the actual standing tread before the model moves. Both
// points stay attached to the rigid shoe as it rolls onto the front edge.
export const soleContacts = function (shoe: Object3D) {
	const vertices: Vector3[] = [];
	shoe.traverse(function (mesh) {
		if (!(mesh instanceof Mesh)) return;
		const positions = mesh.geometry.getAttribute('position');
		for (let i = 0; i < positions.count; i++) vertices.push(mesh.localToWorld(new Vector3().fromBufferAttribute(positions, i)));
	});
	if (!vertices.length) throw new Error(`Missing sole geometry on ${shoe.name}`);
	const floor = vertices.reduce(function (low, point) { return Math.min(low, point.y); }, Infinity);
	const tread = vertices.filter(function (point) { return point.y <= floor + 1e-5; });
	const toe = tread.reduce(function (front, point) { return point.x > front.x ? point : front; });
	const heel = tread.reduce(function (back, point) { return point.x < back.x ? point : back; });
	const local = shoe.matrixWorld.clone().invert();
	return { toe: toe.clone().applyMatrix4(local), heel: heel.clone().applyMatrix4(local), vertices: vertices.map(function (point) { return point.applyMatrix4(local); }) };
};

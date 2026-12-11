import { expect, test } from 'bun:test';
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial } from 'three';
import { finishMiniature } from '../src/painted-miniature';

test('paint ignores a split in a flat panel but catches every face when a third plate meets the seam', function () {
	for (const raised of [false, true]) {
		const geometry = new BufferGeometry();
		// Two coplanar triangles have duplicate vertices at the seam. As on
		// Blackstep, the intersecting plate comes between them in draw order.
		geometry.setAttribute('position', new Float32BufferAttribute([
			0, 0, 0, 1, 0, 0, 0, 1, 0,
			1, 0, 0, 0, 0, 0, 0, -1, 0,
			0, 0, 1,
		], 3));
		geometry.setIndex(raised ? [0, 1, 2, 0, 1, 6, 3, 4, 5] : [0, 1, 2, 3, 4, 5]);
		const mesh = new Mesh(geometry, new MeshStandardMaterial());
		try {
			finishMiniature(mesh, 'armor');
			const edges = mesh.geometry.getAttribute('paintEdges');
			// The seam is opposite the third corner on each triangle.
			for (let i = 0; i < edges.count; i++) expect(edges.getZ(i)).toBe(raised ? 1 : 0);
		} finally { geometry.dispose(); mesh.material.dispose(); }
	}
});

test('rig instances share expanded paint geometry until the source asset is released', function () {
	const source = new BoxGeometry();
	const a = new Mesh(source, new MeshStandardMaterial()), b = new Mesh(source, new MeshStandardMaterial());
	finishMiniature(a, 'armor');
	finishMiniature(b, 'armor');
	expect(a.geometry).toBe(b.geometry);
	expect(source.index).not.toBeNull();
	let releases = 0;
	a.geometry.addEventListener('dispose', function () { releases++; });
	a.material.dispose();
	b.material.dispose();
	expect(releases).toBe(0);
	source.dispose();
	expect(releases).toBe(1);
});

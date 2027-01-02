import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { BufferGeometry, Float32BufferAttribute, CylinderGeometry } from 'three';

// All armor is authored in joint-local space. Cartridges stay removable at their sockets.
export const splitDeck = function (materials) {
	const parts = new Map();
	const muzzles = new Map();
	const tubes = new Map();
	const amber = materials.find((m) => m.name === 'Blackstep Amber Optics');
	const teal = materials.find((m) => m.name === 'ARC · recessed teal glass');
	const olive = [54, 56, 23],
		sand = [183, 124, 65],
		metal = [23, 21, 19],
		dark = [6, 6, 6],
		edge = [42, 39, 35],
		light = null;

	function shape(id, geo, c, x, y, z, angle = 0) {
		const p = geo.index ? geo.toNonIndexed() : geo;
		p.rotateX(angle).translate(x, y, z);
		p.computeVertexNormals();
		const position = Array.from(p.attributes.position.array, (v) => v / 1000);
		const count = position.length / 3;
		if (!parts.has(id)) parts.set(id, []);
		parts.get(id).push({
			position,
			normal: p.attributes.normal.array,
			index: Array.from({ length: count }, (_, i) => i),
			sourceCount: count / 3,
			sourceLocks: 0,
			error: 0,
			emissive: !c,
			material: id === 'kit_c_1' ? teal : amber,
			color: c && [...c, 255],
			paint: [c === olive ? 128 : c === sand ? 255 : 0, c === olive || c === sand ? 255 : 0, 0, 255],
		});
	}
	// Dimensions in thousandths of a native unit, forward +Z.
	function box(id, c, x, y, z, w, h, d, r = 6, angle = 0) {
		shape(id, new RoundedBoxGeometry(w, h, d, 1, r * 1.45), c, x, y, z, angle);
	}
	function tube(id, c, x, y, z, r, d) {
		shape(id, new CylinderGeometry(r, r, d, 10), c, x, y, z, Math.PI / 2);
	}
	// Sections run rear to front. Each row gives Z, half width, bottom, shoulder height, top and top half width.
	function hull(c, sections) {
		const verts = [];
		const rings = sections.map(([z, w, b, e, t, k]) => [
			[-w * 0.74, b, z],
			[w * 0.74, b, z],
			[w, b + 24, z],
			[w, e, z],
			[k, t, z],
			[-k, t, z],
			[-w, e, z],
			[-w, b + 24, z],
		]);
		for (let i = 1; i < rings.length; i++) {
			const a = rings[i - 1],
				b = rings[i];
			for (let j = 0; j < 8; j++) {
				const n = (j + 1) % 8;
				verts.push(...a[j], ...a[n], ...b[n], ...a[j], ...b[n], ...b[j]);
			}
		}
		const f = rings.at(-1),
			r = rings[0];
		for (let j = 1; j < 7; j++) verts.push(...f[0], ...f[j], ...f[j + 1], ...r[0], ...r[j + 1], ...r[j]);
		shape('rig_torso', new BufferGeometry().setAttribute('position', new Float32BufferAttribute(verts, 3)), c, 0, 0, 0);
	}
	hull(metal, [
		[-192, 190, 34, 119, 155, 105],
		[30, 164, 31, 115, 154, 91],
		[242, 98, 32, 95, 132, 70],
	]);
	hull(olive, [
		[-205, 174, 102, 178, 258, 92],
		[-116, 211, 86, 178, 290, 91],
		[65, 155, 90, 171, 273, 78],
		[256, 92, 95, 160, 234, 66],
	]);
	// Ridged gun cradle and tapered fairing down to the brow.
	hull(metal, [
		[-194, 102, 196, 260, 308, 72],
		[103, 88, 199, 256, 294, 63],
		[255, 72, 170, 226, 242, 48],
	]);
	hull(olive, [
		[-216, 89, 222, 283, 350, 43],
		[-98, 97, 229, 301, 374, 54],
		[-42, 91, 224, 279, 321, 58],
		[57, 86, 214, 268, 287, 51],
		[251, 68, 190, 223, 244, 40],
	]);
	for (const side of [-1, 1]) {
		shape('rig_torso', new RoundedBoxGeometry(37, 83, 244, 1, 11).rotateY(-side * 0.08), olive, side * 89, 290, -30, 0.19);
	}
	// Sloped chin and overhanging brow.
	box('rig_torso', sand, 0, 87, 305, 201, 118, 217, 29, -0.25);
	box('rig_torso', metal, 0, 166, 305, 185, 77, 179, 15);
	box('rig_torso', light, 0, 166, 401, 153, 39, 32, 7);
	box('rig_torso', sand, 0, 215, 296, 212, 52, 227, 14, 0.11);
	box('rig_torso', dark, 0, 157, -206, 310, 93, 31, 9);
	for (let i = -1; i <= 1; i++) box('rig_torso', edge, 0, 157 + i * 23, -225, 282, 10, 12, 2);
	for (const s of [-1, 1]) {
		const x = s * 337;
		box('rig_torso', metal, s * 133, 99, 249, 86, 95, 163, 19);
		shape(
			'rig_torso',
			new RoundedBoxGeometry(69, 100, 191, 1, 17).rotateZ(-s * 0.32).rotateY(-s * 0.29),
			olive,
			s * 134,
			133,
			183,
			0.23,
		);
		// Exposed transverse trunnion, dark bearing rings and sloping outer armor.
		function axle(c, offset, radius, width) {
			shape('rig_torso', new CylinderGeometry(radius, radius, width, 12).rotateZ(Math.PI / 2), c, s * offset, 122, -53);
		}
		axle(metal, 239, 54, 184);
		axle(edge, 207, 65, 25);
		axle(dark, 263, 64, 34);
		axle(edge, 285, 69, 16);
		box('rig_torso', metal, x, 88, 31, 111, 122, 257, 24);
		shape('rig_torso', new RoundedBoxGeometry(135, 103, 249, 1, 24).rotateZ(-s * 0.49), olive, x, 139, 16, 0.29);
		shape('rig_torso', new RoundedBoxGeometry(106, 69, 113, 1, 19).rotateZ(-s * 0.37), olive, x, 91, 149, 0.65);
		function fin(c, dx, y, z, w, h, d, r) {
			const a = -0.18;
			box(
				'rig_torso',
				c,
				x + s * dx,
				280 + y * Math.cos(a) - z * Math.sin(a),
				-123 + y * Math.sin(a) + z * Math.cos(a),
				w,
				h,
				d,
				r,
				a,
			);
		}
		fin(olive, 0, 0, 0, 101, 401, 201, 22);
		fin(sand, 0, 174, 46, 84, 78, 120, 15);
		fin(dark, 0, 39, 99, 65, 148, 15, 6);
		for (let i = -2; i <= 2; i++) fin(edge, 0, 39 + i * 25, 108, 55, 11, 9, 2);
		fin(metal, 0, 12, -100, 66, 207, 16, 6);
		for (let i = -3; i <= 3; i++) fin(edge, 0, 12 + i * 24, -109, 56, 10, 9, 2);
		fin(sand, 50, 61, -36, 8, 108, 65, 4);
		fin(metal, 50, 9, 40, 9, 96, 53, 4);
		for (let i = -1; i <= 1; i++) fin(edge, 55, 9 + i * 21, 40, 5, 9, 43, 2);
		const arm = s === 1 ? 'rig_mount_left-arm' : 'rig_mount_right-arm',
			gun = s === 1 ? 'kit_a_1' : 'kit_a_2';
		box(arm, metal, 0, 32, 55, 124, 181, 162, 25);
		box(arm, olive, 0, -10, 163, 164, 245, 210, 29);
		box(arm, sand, 0, 84, 199, 166, 73, 151, 17);
		box(arm, metal, 0, -16, 266, 145, 220, 28, 12);
		box(gun, edge, 0, -18, 291, 138, 229, 55, 18);
		box(gun, dark, 0, -18, 317, 91, 184, 24, 10);
		box(gun, light, 0, -18, 329, 53, 151, 12, 6);
		for (let i = -2; i <= 2; i++) box(arm, metal, s * 82, -19 + i * 26, 190, 11, 13, 107, 2);
	}
	box('kit_a_0', metal, 0, 8, -11, 163, 84, 251, 19);
	box('kit_a_0', olive, 0, 26, -23, 144, 81, 207, 21);
	tube('kit_a_0', edge, 0, 10, 122, 53, 110);
	tube('kit_a_0', metal, 0, 10, 236, 38, 169);
	tube('kit_a_0', edge, 0, 10, 306, 46, 49);
	tube('kit_a_0', dark, 0, 10, 331, 32, 3);

	// Retain the original roof bore height and bring the muzzle back to the shorter barrel.
	muzzles.set('kit_a_0', [0, 0.010000073350965977, 0.333]);
	for (const id of ['kit_a_1', 'kit_a_2']) muzzles.set(id, [0, -0.018, 0.335]);
	// Fit the tall Split Deck arm receivers. Use existing cartridge keys and tube order.
	for (const id of ['kit_b_1', 'kit_b_2']) {
		tubes.set(id, []);
		box(id, olive, 0, -18, 296, 161, 227, 55, 16);
		box(id, sand, 0, -18, 322, 158, 132, 25, 11);
		box(id, dark, 0, -18, 334, 141, 100, 14, 7);
		for (let i = 0; i < 6; i++) {
			const x = 45 * ((i % 3) - 1),
				y = -41 + 46 * Math.floor(i / 3);
			tube(id, edge, x, y, 345, 21, 18);
			tube(id, dark, x, y, 354, 16, 3);
			tube(id, metal, x, y, 356, 9, 2);
			tubes.get(id).push([x / 1000, y / 1000, 0.358]);
		}
		for (const y of [-101, 65]) box(id, metal, 0, y, 325, 95, 11, 9, 3);
		muzzles.set(id, [0, -0.018, 0.358]);
	}
	// Fireguard: recessed laser optic and a jacketed single ballistic barrel.
	box('kit_c_1', edge, 0, -18, 293, 138, 224, 54, 15);
	box('kit_c_1', olive, 0, -18, 321, 124, 168, 34, 13);
	tube('kit_c_1', metal, 0, -18, 341, 59, 37);
	tube('kit_c_1', dark, 0, -18, 358, 47, 13);
	tube('kit_c_1', light, 0, -18, 364, 36, 6);
	muzzles.set('kit_c_1', [0, -0.018, 0.368]);
	box('kit_c_2', olive, 0, -18, 291, 142, 218, 51, 17);
	box('kit_c_2', metal, 0, -18, 315, 121, 139, 37, 14);
	tube('kit_c_2', edge, 0, -18, 343, 53, 35);
	tube('kit_c_2', metal, 0, -18, 387, 32, 77);
	tube('kit_c_2', edge, 0, -18, 419, 40, 32);
	tube('kit_c_2', dark, 0, -18, 435, 25, 3);
	for (const y of [-103, 67]) box('kit_c_2', sand, 0, y, 317, 92, 18, 12, 4);
	muzzles.set('kit_c_2', [0, -0.018, 0.437]);

	return { parts, muzzles, tubes };
};

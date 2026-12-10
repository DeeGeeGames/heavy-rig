import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshStandardMaterial, Vector3 } from 'three';

export const forestTriangles = function () {
	const positions: number[] = [], colors: number[] = [];
	const pigment = new Color();
	const tri = function (a: Vector3, b: Vector3, c: Vector3, hex: number) {
		pigment.setHex(hex);
		for (const vertex of [a, b, c]) {
			positions.push(vertex.x, vertex.y, vertex.z);
			colors.push(pigment.r, pigment.g, pigment.b);
		}
	};
	const geometry = function () {
		const geometry = new BufferGeometry();
		geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
		geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
		geometry.computeVertexNormals();
		return geometry;
	};
	const mesh = function (name: string) {
		const result = new Mesh(geometry(), new MeshStandardMaterial({ vertexColors: true, roughness: .94,
			flatShading: true, side: DoubleSide, emissive: 0x0e0e08 }));
		result.name = name; result.receiveShadow = true;
		return result;
	};
	return { tri, mesh, geometry };
};

type Triangles = ReturnType<typeof forestTriangles>;

export const timber = function (art: Triangles, from: Vector3, to: Vector3, r0: number, r1: number, fresh: boolean) {
	const axis = to.clone().sub(from).normalize();
	const reference = Math.abs(axis.y) < .85 ? new Vector3(0, 1, 0) : new Vector3(0, 0, 1);
	const across = reference.addScaledVector(axis, -reference.dot(axis)).normalize();
	const side = new Vector3().crossVectors(axis, across);
	const n = 11;
	const ring = function (center: Vector3, radius: number, angle: number) {
		return center.clone().addScaledVector(across, radius * Math.cos(angle)).addScaledVector(side, radius * Math.sin(angle));
	};
	const bark = [0x5f4836, 0x90704e, 0x756044, 0x624b39, 0x826243, 0x64503c] as const;
	const ages = fresh
		? [[.85, 0x60483a], [.64, 0xdbad72], [.60, 0xa77950], [.34, 0xd8a76b], [.30, 0xac8359], [0, 0xc69762]] as const
		: [[.83, 0x5f4938], [.54, 0xa18c65], [.47, 0x7d6c50], [0, 0x9a805d]] as const;
	for (let i = 0; i < n; i++) {
		const a = i * 2 * Math.PI / n + .35, b = (i + 1) * 2 * Math.PI / n + .35;
		const p = ring(from, r0, a), q = ring(from, r0, b), u = ring(to, r1, a), v = ring(to, r1, b);
		const color = bark[i % bark.length] ?? bark[0];
		art.tri(p, q, v, color); art.tri(p, v, u, color);
		for (const [center, radius] of [[from, r0], [to, r1]] as const) {
			let outer = 1;
			for (const [inner, shade] of ages) {
				const oa = ring(center, radius * outer, a), ob = ring(center, radius * outer, b);
				const ia = ring(center, radius * inner, a), ib = ring(center, radius * inner, b);
				art.tri(oa, ob, ia, shade);
				if (inner > 0) art.tri(ob, ib, ia, shade);
				outer = inner;
			}
		}
	}
};

export const fernGeometry = function (random: () => number, golden: boolean) {
	const art = forestTriangles(), origin = new Vector3(), spread = 24, height = 14;
	const phase = random() * 2 * Math.PI, fronds = 6 + Math.floor(random() * 4);
	const dark = golden ? 0x806e38 : 0x3c633d;
	const mid = golden ? 0xb49956 : 0x6f954c;
	const light = golden ? 0xcbad66 : 0xa9bd65;
	for (let i = 0; i < fronds; i++) {
		const angle = phase + (i + (random() - .5) * .43) * 2 * Math.PI / fronds;
		const dx = Math.cos(angle), dz = Math.sin(angle), reach = spread * (.67 + random() * .39);
		const lift = height * (.74 + random() * .40), curl = (random() - .5) * reach * .45;
		const at = function (t: number, side = 0, up = 0) {
			const shift = side + curl * t * t;
			return new Vector3(origin.x + reach * t * dx - shift * dz,
				origin.y + lift * (Math.sin(2.45 * t) + .13 * t) + up,
				origin.z + reach * t * dz + shift * dx);
		};
		for (let j = 0; j < 6; j++) {
			const t = .10 + j * .126, next = t + .126;
			const waist = (.57 - t * .31) * Math.max(.85, spread / 21);
			art.tri(at(t, -waist), at(t, waist), at(next, waist), mid);
			art.tri(at(t, -waist), at(next, waist), at(next, -waist), mid);
			for (const sign of [-1, 1]) {
				const length = reach * (.060 + .205 * Math.sin(Math.PI * (.13 + .92 * t)));
				const base = at(t - .015), heel = at(t + .095), tip = at(t + .087, sign * length, -.8);
				const ridge = at(t + .071, sign * length * .48, lift * .04);
				art.tri(base, ridge, tip, i % 3 ? mid : dark);
				art.tri(heel, tip, ridge, (j + i) % 4 ? mid : light);
				art.tri(base, heel, ridge, mid);
			}
		}
		art.tri(at(.82, -.7), at(.82, .7), at(1), light);
	}
	return art.geometry();
};

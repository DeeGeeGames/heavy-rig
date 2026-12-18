import { plateTemplates, type PlateTemplate } from './low-poly-parts';
import type { FrameId } from './frames';
import { getMechAssetBinding } from './mech-asset-registry';
import { BufferAttribute, BufferGeometry, Color, type Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from 'three';

// A neutral Warden is one model unit tall. Other chassis keep the
// same sampling pitch in their authored space.
export const stackDensity = 160;

const paint = new Map([
	[0x2a3542, 0x242b3c], [0x405672, 0x3d5277], [0x7798b0, 0x7896b9],
	[0x849dac, 0x95afc6], [0x495560, 0x455166], [0xb5c5c4, 0xccd8d9],
	[0x536373, 0x5c6e87], [0x0d1622, 0x101623], [0xe1a449, 0xff9c29],
	[0xa97740, 0xb6642e], [0x161c2a, 0x141a29], [0x2ac3bd, 0x2cf3e3], [0x80e0c9, 0xc7ffff],
]);

// Warden stripes, louvers and lamps. Sample them once in
// the neutral torso frame so they stay fixed on each independently moving part.
const marking = function (p: Vector3, n: Vector3, base: number) {
	const x = Math.floor(Math.abs(p.x) * 160), y = Math.floor((p.y + .61) * 160), z = Math.floor((p.z + .5) * 160);
	if (y >= 136 && x > 20) {
		const d = x - 42;
		if (y >= 158 && z >= 36 && z <= 44 && Math.abs(d) < 12 && z % 3) return z % 3 === 1 ? 0x3d5277 : 0x242b3c;
		if (y >= 138 && n.y >= 0 && (z === 55 || z === 56)) return z === 55 ? 0x3d5277 : 0xccd8d9;
		if (z >= 59 && z <= 69 && n.y >= .3 && (d === 9 || d === 10 || d === 13)) return 0xfff4ce;
		if (x >= 61 && y >= 146 && y <= 151 && z >= 43 && z < 51) return y >= 147 && y <= 149 && z >= 45 && z < 49 ? 0xfff4ce : 0x3d5277;
		if (z < 35 && n.z < -.55 && y > 145 && y < 149 && Math.abs(d) < 9) return 0xff592a;
		if (y === 155 && n.z > .5 && Math.abs(d) < 14) return 0xfff4ce;
	} else if (y >= 89 && y <= 117 && x >= 40) {
		if (z >= 63 && z <= 72 && n.y > .58 && Math.abs(x - 56) < 7 && z % 3) return z % 3 === 1 ? 0x455166 : 0x242b3c;
		if (z >= 86 && z <= 90 && n.y >= -.1 || z >= 143 && z <= 147) return 0xff9c29;
		if (z === 142 || z === 148) return 0x242b3c;
		if (x > 67 && y > 101 && y < 105 && z > 81 && z < 87) return 0xfff4ce;
	} else if (x < 21 && n.y > .3 && y > 117) {
		if (z >= 60 && z <= 72 && x >= 3 && x <= 8 && z % 3 !== 1) return z % 3 === 2 ? 0x3d5277 : 0x242b3c;
		if (z >= 92 && z <= 95 && x < 7) return z >= 94 ? 0xc7ffff : 0x2cf3e3;
		if (z >= 96 && z <= 97 && x < 8) return 0x242b3c;
		if (z >= 101 && z <= 109 && x <= 2) return 0xff9c29;
	}
	return base;
};

// Project each facet along its dominant normal, including the vertical sides
// of barrels. Write horizontal XZ sprites, keeping the outermost paint when
// a panel and a decal occupy the same texel. Bake once per shared part.
interface StackPlate {
	readonly geometry: BufferGeometry;
	readonly unit: number;
	readonly warden: Matrix4 | undefined;
}

const slicePlate = function ({ geometry, unit, warden }: StackPlate) {
	const density = new Vector3().setScalar(stackDensity / unit);
	const cell = new Vector3(1, 1, 1).divide(density);
	const position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal'), tint = geometry.getAttribute('color');
	const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3(), p = new Vector3(), color = new Color();
	const read = function (target: Vector3, corner: number) {
		return target.fromBufferAttribute(position, geometry.index?.getX(corner) ?? corner).multiply(density);
	};
	geometry.computeBoundingBox();
	const bounds = geometry.boundingBox;
	if (!bounds) throw new Error('Missing plate bounds');
	const start = bounds.min.clone().multiply(density).floor().subScalar(1);
	const span = bounds.max.clone().multiply(density).ceil().sub(start).addScalar(1);
	const area = span.x * span.z;
	// Reject oversized or malformed inputs before allocating a volume. The
	// original mesh is still renderable if a future part exceeds the budget.
	const volume = area * span.y;
	if (!Number.isSafeInteger(volume) || volume <= 0 || volume > 8_000_000) return;
	const scores = new Float32Array(volume).fill(-Infinity);
	const corners = new Int32Array(scores.length);
	let count = 0;
	for (let i = 0; i < (geometry.index?.count ?? position.count); i += 3) {
		read(a, i); read(b, i + 1); read(c, i + 2);
		const corner = geometry.index?.getX(i) ?? i;
		n.fromBufferAttribute(normal, corner);
		const major = Math.abs(n.x) > Math.abs(n.y) ? 0 : 1;
		const w = Math.abs(n.z) > Math.abs(n.getComponent(major)) ? 2 : major;
		const u = (w + 1) % 3, v = (w + 2) % 3;
		const ax = a.getComponent(u), ay = a.getComponent(v);
		const bx = b.getComponent(u) - ax, by = b.getComponent(v) - ay;
		const cx = c.getComponent(u) - ax, cy = c.getComponent(v) - ay;
		const det = bx * cy - by * cx;
		if (Math.abs(det) < 1e-8) continue;
		const x0 = Math.floor(ax + Math.min(0, bx, cx)), x1 = Math.ceil(ax + Math.max(0, bx, cx));
		const y0 = Math.floor(ay + Math.min(0, by, cy)), y1 = Math.ceil(ay + Math.max(0, by, cy));
		for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
			const dx = x + .5 - ax, dy = y + .5 - ay;
			const s = (dx * cy - dy * cx) / det, t = (bx * dy - by * dx) / det;
			if (s < -.00001 || t < -.00001 || s + t > 1.00001) continue;
			const z = a.getComponent(w) * (1 - s - t) + b.getComponent(w) * s + c.getComponent(w) * t;
			p.setComponent(u, x).setComponent(v, y).setComponent(w, Math.floor(z)).sub(start);
			const index = p.y * area + p.z * span.x + p.x;
			const score = (z - Math.floor(z) - .5) * Math.sign(n.getComponent(w)) + Math.abs(n.getComponent(w)) * .15;
			if (score < (scores[index] ?? Infinity)) continue;
			if (!corners[index]) count++;
			scores[index] = score; corners[index] = corner + 1;
		}
	}

	// Sparse sprite storage: each nontransparent texel is (u, v, layer).
	// Submit all layers together as square point sprites, with no pose frames.
	if (!count) return;
	const pixels = new Int16Array(count * 3), normals = new Int8Array(count * 3);
	const colors = new Uint8Array(count * 3), source = new Uint8Array(count * 3);
	// Convert a flat panel's paint to display color once per corner.
	const swatches = new Uint32Array(position.count);
	// Liveries select panels by their original face stations and linear
	// swatches. The sampled texel position can straddle those boundaries.
	const mask = geometry.getAttribute('_mech_paint');
	const stations = unit === 1 || mask ? new Float32Array(count * 3) : undefined;
	const masks = mask ? new Uint8Array(count * 2) : undefined;
	let next = 0;
	for (let index = 0; index < corners.length; index++) {
		const slot = corners[index];
		if (!slot) continue;
		const corner = slot - 1;
		p.set(index % span.x, Math.floor(index / area), Math.floor(index / span.x) % span.z).add(start);
		const offset = next * 3;
		pixels[offset] = p.x; pixels[offset + 1] = p.z; pixels[offset + 2] = p.y;
		n.fromBufferAttribute(normal, corner);
		normals[offset] = Math.round(n.x * 127); normals[offset + 1] = Math.round(n.y * 127); normals[offset + 2] = Math.round(n.z * 127);
		if (stations) a.fromBufferAttribute(position, corner).toArray(stations, offset);
		if (masks) {
			masks[next * 2] = Math.round(mask.getX(corner) * 255);
			masks[next * 2 + 1] = Math.round(mask.getY(corner) * 255);
		}
		color.fromBufferAttribute(tint, corner);
		source[offset] = Math.round(color.r * 255); source[offset + 1] = Math.round(color.g * 255); source[offset + 2] = Math.round(color.b * 255);
		let base = swatches[corner];
		if (!base) {
			const hex = color.getHex();
			base = paint.get(hex) ?? hex;
			swatches[corner] = base;
		}
		const rgb = warden ? marking(p.addScalar(.5).multiply(cell).applyMatrix4(warden), n, base) : base;
		colors[offset] = rgb >> 16; colors[offset + 1] = rgb >> 8 & 255; colors[offset + 2] = rgb & 255;
		next++;
	}
	const attributes: Record<string, BufferAttribute> = {
		position: new BufferAttribute(pixels, 3),
		normal: new BufferAttribute(normals, 3, true),
		pigment: new BufferAttribute(colors, 3, true),
		sourceColor: new BufferAttribute(source, 3, true),
	};
	if (stations) attributes['plateCorner'] = new BufferAttribute(stations, 3);
	if (masks) attributes['_mech_paint'] = new BufferAttribute(masks, 2, true);
	const boundingBox = bounds.clone();
	geometry.computeBoundingSphere();
	const boundingSphere = geometry.boundingSphere?.clone() ?? null;
	if (unit !== 1) {
		boundingBox.min.divideScalar(unit);
		boundingBox.max.divideScalar(unit);
		if (boundingSphere) {
			boundingSphere.center.divideScalar(unit);
			boundingSphere.radius /= unit;
		}
	}
	return { attributes, boundingBox, boundingSphere };
};

interface RigidPart extends StackPlate { source: Mesh; finish: MeshStandardMaterial }

const parts = function (root: Group) {
	const torso = root.getObjectByName('rig_torso');
	root.updateMatrixWorld(true);
	const inverse = torso && root.name.startsWith('authored-warden-') ? torso.matrixWorld.clone().invert() : undefined;
	const plates: RigidPart[] = [];
	root.traverse(function (source) {
		// Lamps, hydraulics and instanced legs keep their own animation.
		// Thin launch markings share the deck plane, below the hulls.
		if (source.parent?.name === 'flight-deck' || source.parent?.name === 'berth-fixtures') return;
		if (!(source instanceof Mesh) || source instanceof InstancedMesh || !(source.material instanceof MeshStandardMaterial)) return;
		const geometry: BufferGeometry = source.geometry;
		const finish = source.material;
		if (!finish.vertexColors || finish.transparent || !geometry.hasAttribute('color') || !geometry.hasAttribute('normal')
			|| source.parent?.name.startsWith('hydraulic-')) return;
		// Auxiliary cartridges are authored in the socket's own uniform
		// scale. Match the hull's pitch without changing the firing transform.
		// Vehicles and procedural rigs use 100 world units per model unit.
		const unit = torso ? 1 / (source.parent?.scale.x ?? 1) : plateTemplates.get(geometry)?.unit ?? 100;
		const warden = inverse && new Matrix4().multiplyMatrices(inverse, source.matrixWorld);
		plates.push({ source, geometry, finish, unit, warden });
	});
	return plates;
};

// The turntables and battlefield can share immutable samples, while each
// WebGL context owns (and disposes) its own geometry and GPU bindings.
type PlateKey = BufferGeometry | PlateTemplate;
export type PlateSamples = WeakMap<PlateKey, NonNullable<ReturnType<typeof slicePlate>>>;
export const createPlateCache = function (samples: PlateSamples = new WeakMap()) {
	const cache = new Map<PlateKey, { plate: BufferGeometry; release: () => void }>();
	const get = function (input: StackPlate) {
		const { geometry } = input;
		// Shared templates live for the renderer's lifetime. Disposable model
		// geometry still releases its GPU buffer when the asset is retired.
		const key = plateTemplates.get(geometry) ?? geometry;
		const cached = cache.get(key);
		if (cached) return cached.plate;
		const sample = samples.get(key) ?? slicePlate(input);
		if (!sample) return;
		samples.set(key, sample);
		const plate = Object.assign(new BufferGeometry(), sample);
		const release = function () {
			cache.delete(key);
			if (key instanceof BufferGeometry) key.removeEventListener('dispose', release);
			plate.dispose();
		};
		cache.set(key, { plate, release });
		if (key instanceof BufferGeometry) key.addEventListener('dispose', release);
		return plate;
	};
	// Use idle time during descent and the approach to prepare the mission's
	// actual roster. Never create an actor or expose a contact to do this.
	const requested = new Set<FrameId>();
	const frames: FrameId[] = [];
	const pending: StackPlate[] = [];
	let idle: number | undefined;
	const warm = function (deadline: IdleDeadline) {
		idle = undefined;
		if (!pending.length) {
			const frame = frames.shift();
			const model = frame && getMechAssetBinding(frame)?.create();
			if (model) {
				try {
					for (const { geometry, unit, warden } of parts(model.root)) {
						if (!cache.has(geometry)) pending.push({ geometry, unit, warden });
					}
				} finally { model.dispose(); }
			}
		}
		while (pending.length && deadline.timeRemaining() > 2) {
			const part = pending.pop();
			if (part) get(part);
		}
		if (frames.length || pending.length) idle = requestIdleCallback(warm);
	};
	const clear = function () {
		if (idle !== undefined) cancelIdleCallback(idle);
		idle = undefined;
		requested.clear();
		frames.length = pending.length = 0;
		for (const { release } of cache.values()) release();
	};
	return {
		parts, get, clear,
		preload: function (frame: FrameId) {
			if (requested.has(frame) || typeof requestIdleCallback !== 'function') return;
			requested.add(frame);
			frames.push(frame);
			if (idle === undefined) idle = requestIdleCallback(warm);
		},
		dispose: clear,
	};
};

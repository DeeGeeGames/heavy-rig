/**
 * Pack the fitted Blackstep exports with split feet for the rigid cartridge loader.
 * Requires Python 3 for the shared plate geometry tools.
 *
 * bun scripts/mech-design/build-blackstep-kit.mjs --out design/mechs/generated/blackstep-kit
 * Use --input-directory to read the same approved files from a different location.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { dirname, resolve, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const inputHashes = {
	a: '6aca25884d4350cc432e01158bc7b4977d17f569b98c02bf8e1506f5a7a57de4',
	b: 'c66b61a0bf1908cc415b3fee2422d4cf997ffb5f0b4e93adb38051ab009f151f',
	c: 'c983b32e2a6dc540d0081cd6a1edf7fb78bb8797e48e8496798154213977db50',
};
const receiverRelief = {
	path: 'design/mechs/assets/blackstep/runtime-receiver/relief.glb',
	sha256: '02822773285b9e10e0cfe5a2295a042800ccb01624bf042291b045ab63d4a9ea',
};
const mounts = ['roof', 'left-arm', 'right-arm'];
const layout = {
	a: ['kit_a_0', 'kit_a_1', 'kit_a_2'],
	b: ['kit_a_0', 'kit_b_1', 'kit_b_2'],
	c: ['kit_a_0', 'kit_c_1', 'kit_c_2'],
};
const sockets = mounts.map(key => 'rig_mount_' + key);
const packStyle = {
	name: 'Blackstep plate colors',
	doubleSided: true,
	pbrMetallicRoughness: { metallicFactor: .13, roughnessFactor: .76 },
};
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const shading = {
	'Blackstep Olive Armor': [128, 255, 0, 255],
	'Blackstep Sand Panels': [255, 255, 0, 255],
};
const blankPaint = [0, 0, 0, 255];

const parseArguments = function (args) {
	const options = { inputDirectory: resolve(root, 'design/mechs/assets/blackstep/fitted'), output: null };
	for (let i = 0; i < args.length; i += 2) {
		const flag = args[i], value = args[i + 1];
		if (!value || value.startsWith('--')) throw Error('Missing value for '+flag);
		if (flag === '--out') options.output = resolve(root, value);
		else if (flag === '--input-directory') options.inputDirectory = resolve(root, value);
		else throw Error('Unknown flag '+flag);
	}
	if (!options.output) throw Error('Specify a new --out directory under design/mechs/generated.');
	return options;
};

const openFit = async function (path, expected) {
	const raw = await readFile(path);
	assert.equal(digest(raw), expected, path+' does not match the pinned GLB');
	assert.equal(raw.readUInt32LE(0), 0x46546c67);
	assert.equal(raw.readUInt32LE(4), 2);
	assert.equal(raw.readUInt32LE(8), raw.length);
	assert.equal(raw.readUInt32LE(16), 0x4e4f534a);
	const chunk = raw.readUInt32LE(12);
	const document = JSON.parse(raw.toString('utf8', 20, 20 + chunk));
	const offset = 20 + chunk;
	assert.equal(raw.readUInt32LE(offset + 4), 0x004e4942);
	assert.equal(document.buffers.length, 1);
	assert.equal(document.images?.length ?? 0, 0);
	const byteLength = document.buffers[0].byteLength;
	assert(byteLength <= raw.readUInt32LE(offset));
	const binary = raw.subarray(offset + 8, offset + 8 + byteLength);
	const nodes = new Map(document.nodes.map((node, i) => [node.name, i]));
	const parents = new Map();
	assert.equal(nodes.size, document.nodes.length, 'Duplicate source node');
	for (const [i, node] of document.nodes.entries()) {
		for (const child of node.children ?? []) {
			assert(!parents.has(child), 'Child has two parents');
			parents.set(child, i);
		}
	}
	const local = function (i) {
		const n = document.nodes[i];
		if (n.matrix) return new Matrix4().fromArray(n.matrix);
		return new Matrix4().compose(
			new Vector3(...(n.translation ?? [0, 0, 0])),
			new Quaternion(...(n.rotation ?? [0, 0, 0, 1])),
			new Vector3(...(n.scale ?? [1, 1, 1])),
		);
	};
	const world = function (i) {
		return parents.has(i) ? world(parents.get(i)).multiply(local(i)) : local(i);
	};
	return { document, binary, nodes, parents, local, world };
};

const widths = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const accessor = function ({ document, binary }, i, expected) {
	const a = document.accessors[i], v = document.bufferViews[a.bufferView];
	assert(!a.sparse && !a.normalized && v.buffer === 0);
	assert.equal(a.type, expected);
	const w = widths[a.type], size = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 }[a.componentType];
	assert(size);
	const read = { 5121: 'readUInt8', 5123: 'readUInt16LE', 5125: 'readUInt32LE', 5126: 'readFloatLE' }[a.componentType];
	const stride = v.byteStride ?? w * size;
	assert(stride >= w * size);
	const start = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
	const result = expected === 'SCALAR' ? new Uint32Array(a.count) : new Float32Array(a.count * w);
	for (let i = 0; i < a.count; i++) for (let j = 0; j < w; j++) {
		result[i * w + j] = binary[read](start + i * stride + j * size);
	}
	return result;
};

const relatedPrimitives = function (fit, name) {
	const match = fit.document.nodes[fit.nodes.get(name)];
	assert(match?.mesh !== undefined, 'Missing geometry node '+name);
	return fit.document.meshes[match.mesh].primitives;
};

const vectorBetween = function (fit, start, parent) {
	return new Vector3().setFromMatrixPosition(fit.world(fit.nodes.get(start))).applyMatrix4(fit.world(fit.nodes.get(parent)).invert());
};

const nativeOrigin = new Vector3();
const v = new Vector3();
const protection = function (name, p) {
	// Keep fitted seams and bore rims as original triangles through the final
	// receiving surfaces. A bolt-on nose does not share the leg budget.
	if (name.includes('_receiver_') && p.z >= .307) return true;
	// Preserve the visible elbow caps and the concentric outboard hip drums.
	if (name.includes('_receiver_') && Math.abs(p.x) > .403 && p.z < .16) return true;
	if (name.endsWith('_thigh') && Math.abs(p.x) > .225 && Math.hypot(p.y - .625, p.z + .109) < .098) return true;
	if (name.includes('_insert_ppc_') && p.z >= .337) return true;
	if (name.includes('_mount_roof') && p.z > .395) return true;
	if (name.endsWith('_torso') && Math.abs(p.y - .735) < .0025 && Math.hypot(p.x, p.z + .094) < .282) return true;
	if (name.endsWith('_clearance_waist') && Math.abs(p.y - .735) < .0025) return true;
	return false;
};

const budget = function (name, part) {
	if (/hailstorm.*_\d$/.test(name) || name.includes('arc_bezel') || name.includes('arc_optic') || name.includes('rattler_barrel')
		|| name.includes('_trim_') || name.endsWith('_waist_bearing') || part.emissive) return { ratio: 1, limit: 0 };
	if (name.includes('_insert_') && !name.includes('_ppc_')) return { ratio: .21, limit: .0014 };
	if (name.endsWith('_torso')) return { ratio: .075, limit: .0027 };
	if (name.endsWith('_clearance_waist')) return { ratio: .105, limit: .00195 };
	if (name.includes('_receiver_') || name.includes('_insert_ppc_')) return { ratio: .17, limit: .0016 };
	if (name.endsWith('_mount_roof')) return { ratio: .19, limit: .0016 };
	return { ratio: .11, limit: .00215 };
};

const simplify = function (fit, name, atPoint, sourceName = name, protectionOrigin) {
	const from = fit.world(fit.nodes.get(name));
	const translation = from.clone().premultiply(new Matrix4().makeTranslation(-atPoint.x, -atPoint.y, -atPoint.z));
	const rotation = new Quaternion().setFromRotationMatrix(from);
	const parts = [];
	for (const prim of relatedPrimitives(fit, name)) {
		assert.equal(prim.mode ?? 4, 4);
		assert(prim.indices !== undefined);
		const sourceMaterial = fit.document.materials[prim.material];
		const colour = sourceMaterial.pbrMetallicRoughness?.baseColorFactor ?? [1, 1, 1, 1];
		const emissive = sourceMaterial.emissiveFactor?.some(x => x > 0) ?? false;
		const part = { name, material: sourceMaterial, emissive, position: [], normal: [], index: [], sourceCount: 0, error: 0, sourceLocks: 0 };
		const indices = accessor(fit, prim.indices, 'SCALAR');
		const p = accessor(fit, prim.attributes.POSITION, 'VEC3');
		const normal = accessor(fit, prim.attributes.NORMAL, 'VEC3');
		assert.equal(p.length, normal.length);
		assert(p.every(Number.isFinite) && normal.every(Number.isFinite));
		assert.equal(indices.length % 3, 0);
		assert(indices.every(i => i < p.length / 3));
		// Retain extremes even when an otherwise coplanar patch simplifies.
		let lo = Infinity, hi = -Infinity, minIndex = 0, maxIndex = 0;
		const locks = new Uint8Array(p.length / 3);
		for (let k = 0; k < p.length; k += 3) {
			const world = v.fromArray(p, k).applyMatrix4(from);
			if (world.y < lo) { lo = world.y; minIndex = k / 3; }
			if (world.y > hi) { hi = world.y; maxIndex = k / 3; }
			if (protectionOrigin) world.add(protectionOrigin);
			locks[k / 3] = Number(protection(sourceName, world));
		}
		locks[minIndex] = 1; locks[maxIndex] = 1;
		const { ratio, limit } = budget(sourceName, part);
		const target = Math.round(indices.length / 3 * ratio) * 3;
		// Treat normal changes across armor ridges as meaningful error.
		const [out, error] = target >= indices.length || target < 24 ? [indices, 0] : MeshoptSimplifier.simplifyWithAttributes(
			indices, p, 3, normal, 3, [.15, .15, .15], locks,
			target, limit, ['LockBorder', 'ErrorAbsolute', 'Permissive'],
		);
		assert(out.length % 3 === 0 && out.length > 0 && error <= limit + .000001, 'Simplification outside target error envelope');
		const used = new Map();
		for (const index of out) {
			let n = used.get(index);
			if (n === undefined) {
				n = part.position.length / 3;
				used.set(index, n);
				const point = v.fromArray(p, index * 3).applyMatrix4(translation);
				part.position.push(point.x, point.y, point.z);
				const norm = v.fromArray(normal, index * 3).applyQuaternion(rotation).normalize();
				part.normal.push(norm.x, norm.y, norm.z);
			}
			part.index.push(n);
		}
		part.sourceCount = indices.length / 3;
		part.error = error;
		part.sourceLocks = locks.reduce((a, b) => a + b, 0);
		part.color = colour.map(x => Math.round(Math.min(1, Math.max(0, x)) * 255));
		if (sourceMaterial.name === 'Blackstep Olive Armor' && part.color[0] >= part.color[1]) {
			// Warm olive otherwise falls in the field shader's sand band.
			// Balance the packed red/green channels to select its moss ramp.
			const sum = part.color[0] + part.color[1];
			part.color[0] = Math.floor((sum - 1) / 2);
			part.color[1] = sum - part.color[0];
		}
		part.paint = shading[sourceMaterial.name] ?? blankPaint;
		parts.push(part);
	}
	return parts;
};

const splitFeet = function (fit) {
	const script = resolve(root, 'scripts/mech-design/build-blackstep-feet.py');
	const feet = JSON.parse(execFileSync('python3', [script], { encoding: 'utf8' }));
	return new Map(['rig_leg_left_foot', 'rig_leg_right_foot'].map(owner => {
		// The source is in ankle heights. Fit it to the original pivot and floor.
		const height = new Vector3().setFromMatrixPosition(fit.world(fit.nodes.get(owner))).y;
		const parts = feet[owner].map(part => ({
			...part, position: part.position.map(value => value * height),
			sourceCount: part.index.length / 3, sourceLocks: 0, error: 0, emissive: false,
		}));
		return [owner, parts];
	}));
};

class Container {
	document = {
		asset: { version: '2.0', generator: 'Heavy Rig Blackstep approved-fit kit' },
		scene: 0, scenes: [{ name: 'Blackstep', nodes: [], extras: {} }], nodes: [], meshes: [],
		materials: [packStyle], bufferViews: [], accessors: [],
	};
	pieces = [];
	length = 0;
	constructor() { this.names = new Map(); }
	node(name, parent, t = [0, 0, 0], extras) {
		assert(!this.names.has(name), 'Duplicate output node '+name);
		const id = this.document.nodes.length;
		this.names.set(name, id);
		this.document.nodes.push({ name, translation: t, ...(extras ? { extras } : {}) });
		if (parent === null) this.document.scenes[0].nodes.push(id);
		else {
			const node = this.document.nodes[this.names.get(parent)];
			assert(node, 'Missing packed parent '+parent);
			(node.children ??= []).push(id);
		}
		return id;
	}
	attr(doc, array, type, componentType, target, minMax, normalized = false) {
		const id = doc.accessors.length;
		const w = widths[type];
		const offset = Math.ceil(this.length / 4) * 4;
		const bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength);
		this.pieces.push(Buffer.alloc(offset - this.length), bytes);
		this.length = offset + bytes.length;
		const view = doc.bufferViews.length;
		doc.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, ...(target ? { target } : {}) });
		const a = { bufferView: view, componentType, count: array.length / w, type, ...(normalized ? { normalized: true } : {}) };
		if (minMax) {
			a.min = Array(w).fill(Infinity); a.max = Array(w).fill(-Infinity);
			for (let i = 0; i < array.length; i++) {
				a.min[i % w] = Math.min(a.min[i % w], array[i]);
				a.max[i % w] = Math.max(a.max[i % w], array[i]);
			}
		}
		doc.accessors.push(a);
		return id;
	}
	geometry(name, parent, parts, extras) {
		const id = this.node(name, parent, [0, 0, 0], extras);
		const doc = this.document;
		doc.nodes[id].mesh = doc.meshes.length;
		const surfaces = new Map();
		for (const p of parts) {
			const key = p.emissive ? p.material.name : 'matte';
			if (!surfaces.has(key)) surfaces.set(key, { pos: [], normal: [], index: [], color: [], paint: [], emissive: p.emissive, material: p.material });
			const cur = surfaces.get(key), offset = cur.pos.length / 3;
			for (const i of p.index) cur.index.push(i + offset);
			for (let i = 0; i < p.position.length; i += 3) {
				cur.pos.push(p.position[i], p.position[i + 1], p.position[i + 2]);
				cur.normal.push(p.normal[i], p.normal[i + 1], p.normal[i + 2]);
				if (!p.emissive) { cur.color.push(...p.color); cur.paint.push(...p.paint); }
			}
		}
		const primitives = [];
		for (const s of surfaces.values()) {
			let material = 0;
			if (s.emissive) {
				material = doc.materials.findIndex(m => m.name === s.material.name);
				if (material < 0) {
					material = doc.materials.length;
					doc.materials.push(s.material);
				}
			}
			const attributes = {
				POSITION: this.attr(doc, Float32Array.from(s.pos), 'VEC3', 5126, 34962, true),
				NORMAL: this.attr(doc, Float32Array.from(s.normal), 'VEC3', 5126, 34962, false),
			};
			if (!s.emissive) {
				attributes.COLOR_0 = this.attr(doc, Uint8Array.from(s.color), 'VEC4', 5121, 34962, false, true);
				attributes._MECH_PAINT = this.attr(doc, Uint8Array.from(s.paint), 'VEC4', 5121, 34962, false, true);
			}
			const wide = s.pos.length / 3 > 65535;
			const made = this.attr(doc, wide ? Uint32Array.from(s.index) : Uint16Array.from(s.index), 'SCALAR', wide ? 5125 : 5123, 34963, false);
			primitives.push({ attributes, indices: made, material });
		}
		doc.meshes.push({ name, primitives });
	}
	motion() {
		// In play, the measured contact solver poses these exact source pivots.
		// Portable timing tracks follow the same format as the other rigid kits.
		const doc = this.document;
		doc.animations = [];
		for (const [name, duration, stride, angle] of [['walk', 1.08, .37, .17], ['run', 1.02, .62, .24], ['backward', 1.20, -.31, -.135]]) {
			const count = 16;
			const time = this.attr(doc, Float32Array.from({ length: count + 1 }, (_, i) => i * duration / count), 'SCALAR', 5126, undefined, true);
			const samplers = [], channels = [];
			for (const [side, offset] of [['left', 0], ['right', Math.PI]]) for (const joint of ['thigh', 'shin', 'foot']) {
				const turns = [];
				for (let i = 0; i <= count; i++) {
					const phase = Math.PI * 2 * (i % count) / count + offset;
					const thigh = angle * Math.sin(phase), shin = -Math.abs(angle) * Math.max(0, Math.cos(phase)) * 1.33;
					const rotation = joint === 'thigh' ? thigh : joint === 'shin' ? shin : -thigh - shin;
					turns.push(Math.sin(rotation / 2), 0, 0, Math.cos(rotation / 2));
				}
				channels.push({ sampler: samplers.length, target: { node: this.names.get('rig_leg_' + side + '_' + joint), path: 'rotation' } });
				samplers.push({ input: time, output: this.attr(doc, Float32Array.from(turns), 'VEC4', 5126, undefined, false), interpolation: 'LINEAR' });
			}
			doc.animations.push({ name, samplers, channels, extras: { nativeUnitsPerSecond: stride / duration } });
		}
	}
	async save(path) {
		const d = this.document;
		d.buffers = [{ byteLength: this.length }];
		const json = Buffer.from(JSON.stringify(d)), jsonLength = Math.ceil(json.length / 4) * 4;
		const binLength = Math.ceil(this.length / 4) * 4;
		const head = Buffer.alloc(20), bin = Buffer.alloc(8);
		for (const [i, n] of [0x46546c67, 2, 28 + jsonLength + binLength, jsonLength, 0x4e4f534a].entries()) head.writeUInt32LE(n, 4 * i);
		bin.writeUInt32LE(binLength, 0); bin.writeUInt32LE(0x004e4942, 4);
		const bytes = Buffer.concat([head, json, Buffer.alloc(jsonLength - json.length, 0x20), bin, ...this.pieces, Buffer.alloc(binLength - this.length)]);
		await writeFile(path, bytes, { flag: 'wx' });
		return { bytes: bytes.length, sha256: digest(bytes) };
	}
}

const stats = function (parts) {
	return {
		originalTriangles: parts.reduce((a, p) => a + p.sourceCount, 0),
		triangles: parts.reduce((a, p) => a + p.index.length / 3, 0),
		maxSimplifierError: Math.max(...parts.map(p => p.error)),
		lockedSourceVertices: parts.reduce((a, p) => a + p.sourceLocks, 0),
	};
};

const socketMembership = function (name, owner) {
	return owner === 'rig_mount_roof' || (sockets.includes(owner) && !name.includes('_receiver_'));
};

const maintainNeutral = function (reference, fit, name, i) {
	const baseline = reference.document.nodes[reference.nodes.get(name)];
	const actual = fit.document.nodes[i];
	assert(baseline, 'Missing shared source part '+name);
	assert.deepEqual(reference.world(reference.nodes.get(name)).elements, fit.world(i).elements, 'Shared transform changed '+name);
	assert.deepEqual(actual.mesh, baseline.mesh, 'Shared source mesh changed '+name);
};

const createOutputDirectory = async function (out) {
	// Do not overwrite or create results through a symlink to a tracked path.
	const generated = resolve(root, 'design/mechs/generated');
	assert.equal(await realpath(dirname(generated)), dirname(generated));
	await mkdir(generated, { recursive: true });
	assert.equal(await realpath(generated), generated);
	const parent = await realpath(dirname(out));
	const rel = relative(generated, parent);
	assert(!isAbsolute(rel) && rel !== '..' && !rel.startsWith('../'));
	assert.equal(dirname(out), parent);
	await mkdir(out);
};

const main = async function () {
	const { inputDirectory, output } = parseArguments(process.argv.slice(2));
	const examples = Object.fromEntries(await Promise.all(Object.entries(inputHashes).map(async ([key, hash]) => [
		key, await openFit(resolve(inputDirectory, 'blackstep-'+key+'.glb'), hash),
	])));
	assert.equal(digest(examples.a.binary), digest(examples.b.binary));
	assert.equal(digest(examples.a.binary), digest(examples.c.binary));
	for (const example of Object.values(examples)) {
		assert.deepEqual(example.document.meshes, examples.a.document.meshes);
		assert.deepEqual(example.document.materials, examples.a.document.materials);
		assert.deepEqual(example.document.accessors, examples.a.document.accessors);
		assert.deepEqual(example.document.bufferViews, examples.a.document.bufferViews);
		for (const [name, i] of example.nodes) {
			if (!name.startsWith('rig_')) continue;
			assert.deepEqual(example.world(i).elements, examples.a.world(examples.a.nodes.get(name)).elements);
		}
	}
	await MeshoptSimplifier.ready;
	assert(MeshoptSimplifier.supported);
	const clearance = await openFit(resolve(root, receiverRelief.path), receiverRelief.sha256);
	const receivers = sockets.slice(1).map(owner => 'connection_'+owner+'_receiver');
	assert.deepEqual([...clearance.nodes.keys()].sort(), [...receivers].sort());
	for (const receiver of receivers) {
		assert.deepEqual(clearance.world(clearance.nodes.get(receiver)).elements, new Matrix4().elements);
	}
	await createOutputDirectory(output);
	const base = new Container(), variants = new Container();
	base.document.scenes[0].extras.fit_a = layout.a;
	const a = examples.a;
	const attachGroups = function (i, parent) {
		const n = a.document.nodes[i];
		if (!n.name.startsWith('rig_')) return;
		const slot = sockets.indexOf(n.name);
		base.node(n.name, parent, n.translation ?? [0, 0, 0], slot === -1 ? undefined : { mountSlot: slot });
		for (const c of n.children ?? []) attachGroups(c, n.name);
	};
	for (const i of a.document.scenes[a.document.scene].nodes) attachGroups(i, null);
	const checks = {};
	const shared = [];
	const feet = splitFeet(a);
	for (const [name, i] of a.nodes) {
		if (a.document.nodes[i].mesh === undefined) continue;
		const owner = a.document.nodes[a.parents.get(i)].name;
		if (socketMembership(name, owner)) continue;
		for (const fit of Object.values(examples)) maintainNeutral(a, fit, name, fit.nodes.get(name));
		const receiver = name.includes('_receiver_');
		const outName = receiver ? 'connection_'+owner+'_receiver' : 'plate_'+name;
		const rest = nativeOrigin.setFromMatrixPosition(a.world(a.nodes.get(owner)));
		// The closed inboard pockets clear the high hips during planted gait.
		const parts = feet.get(owner) ?? (receiver
			? simplify(clearance, outName, new Vector3(), name, rest)
			: simplify(a, name, rest));
		shared.push({ owner, name, outName, parts });
		checks[outName] = stats(parts);
	}
	// Consolidate co-rigid surfaces. Body groups and fixed socket receivers remain
	// distinct from removable parts and no variant owns a second hull.
	for (const owner of [...base.names.keys()]) {
		const rows = shared.filter(p => p.owner === owner);
		if (rows.length) base.geometry(sockets.includes(owner) ? rows[0].outName : 'plates_'+owner, owner,
			rows.flatMap(p => p.parts), sockets.includes(owner) ? { aimWithCartridge: true } : undefined);
	}
	const fits = {};
	for (const [variant, fit] of Object.entries(examples)) {
		const container = variant === 'a' ? base : variants;
		if (variant !== 'a') variants.document.scenes[0].extras['fit_'+variant] = layout[variant];
		fits[variant] = [];
		for (const [slot, owner] of sockets.entries()) {
			const kit = layout[variant][slot];
			if (slot === 0 && variant !== 'a') {
				maintainNeutral(a, fit, 'geometry_geometry_blackstep_mount_roof', fit.nodes.get('geometry_geometry_blackstep_mount_roof'));
				fits[variant].push(fits.a[0]);
				continue;
			}
			const parent = fit.document.nodes[fit.nodes.get(owner)];
			const chosen = [];
			const origin = nativeOrigin.setFromMatrixPosition(fit.world(fit.nodes.get(owner)));
			for (const child of parent.children) {
				const n = fit.document.nodes[child];
				if (n.mesh === undefined || !socketMembership(n.name, owner)) continue;
				chosen.push(...simplify(fit, n.name, origin));
			}
			assert(chosen.length > 0, 'Missing source weapon module '+kit);
			const tubeCount = variant === 'b' && slot > 0 ? 6 : 0;
			container.node(kit, variant === 'a' ? owner : null, [0, 0, 0], { socket: owner, tubeCount });
			container.geometry(kit+'_plates', kit, chosen);
			const muzzle = vectorBetween(fit, 'muzzle_'+mounts[slot], owner).toArray();
			assert(muzzle[2] > 0 && muzzle.every(Number.isFinite));
			container.node(kit+'_muzzle', kit, muzzle);
			const exits = [];
			for (let i = 0; i < tubeCount; i++) {
				const exit = vectorBetween(fit, 'physical_exit_'+mounts[slot]+'_'+i, owner).toArray();
				assert(exit[2] > 0 && exit.every(Number.isFinite));
				container.node(kit+'_tube_'+i, kit, exit);
				exits.push(exit);
			}
			fits[variant].push({ kit, muzzle, exits, ...stats(chosen) });
		}
	}
	base.motion();
	const primary = await base.save(resolve(output, 'pixel.glb'));
	variants.document.scenes[0].extras.baseSha256 = primary.sha256;
	const secondary = await variants.save(resolve(output, 'variants.glb'));
	const sharedTriangles = shared.reduce((a, p) => a + stats(p.parts).triangles, 0);
	const reports = Object.fromEntries(Object.entries(fits).map(([k, fit]) => [
		k, { triangles: sharedTriangles + fit.reduce((a, row) => a + row.triangles, 0), modules: fit },
	]));
	await writeFile(resolve(output, 'build.json'), JSON.stringify({
		inputHashes, receiverRelief, base: primary, variants: secondary, body: { triangles: sharedTriangles, sections: checks },
		reports, scope: 'Neutral geometry and portable timing clips. Live gait and firing tests are separate.',
	}, null, 2)+'\n', { flag: 'wx' });
	console.log(JSON.stringify({ base: primary, variants: secondary, equippedTriangles: Object.fromEntries(Object.entries(reports).map(([k, v]) => [k, v.triangles])) }, null, 2));
};
await main();

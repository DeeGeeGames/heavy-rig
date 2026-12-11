import { BufferGeometry, Group, IcosahedronGeometry, InstancedMesh, Mesh, MeshPhysicalMaterial, Object3D, Quaternion, Sphere, Vector3, type MeshStandardMaterial } from 'three';
import { BROOD_VOLUMES, type BroodKind } from './combat-spatial';
import type { FieldTerrain } from './field-terrain';
import { createLowPolyParts } from './low-poly-parts';
import { finishMiniature } from './painted-miniature';
import type { Unit } from './simulation';
import { groundHeight } from './terrain-elevation';

type Section = readonly [x: number, y: number, z: number, height: number, width: number];

// Elliptical sections perpendicular to the spine let a single faceted shell
// taper around a corner. Local +X faces forward and +Y is up.
const cuticle = function (sections: readonly Section[]) {
	const points: Vector3[] = [];
	const faces: number[] = [];
	const centers = sections.map(function ([x, y, z]) { return new Vector3(x, y, z); });
	const up = new Vector3(0, 1, 0);
	const sides = 8;
	for (const [i, center] of centers.entries()) {
		const section = sections[i];
		if (!section) continue;
		const axis = new Vector3().subVectors(centers[i + 1] ?? center, centers[i - 1] ?? center).normalize();
		const right = new Vector3().crossVectors(axis, up).normalize();
		const normal = new Vector3().crossVectors(right, axis);
		for (let corner = 0; corner < sides; corner++) {
			const angle = corner * 2 * Math.PI / sides;
			points.push(center.clone().addScaledVector(normal, section[3] * Math.cos(angle)).addScaledVector(right, section[4] * Math.sin(angle)));
			if (!i) continue;
			const a = (i - 1) * sides + corner, b = (i - 1) * sides + (corner + 1) % sides;
			faces.push(a, b, b + sides, a, b + sides, a + sides);
		}
	}
	const end = points.length - sides;
	for (let i = 1; i < sides - 1; i++) faces.push(0, i + 1, i, end, end + i, end + i + 1);
	const geometry = new BufferGeometry().setFromPoints(points).setIndex(faces);
	geometry.computeVertexNormals();
	return geometry;
};

const sides = [-1, 1] as const;
const forward = new Vector3(1, 0, 0);
const legAnchors = sides.flatMap(function (side) {
	return [1, 0, -1].map(function (row) {
		return { side, row, offset: (side === 1) === (row === 0) ? .5 : 0 };
	});
});

interface Motion {
	x: number; y: number; time: number; phase: number; pace: number;
	hp: number; hitAt: number; cooldown: number; spitAt: number;
}

// One set of castings per caste per scene. Individual creatures own only
// their transforms and the two instance buffers for their six jointed legs.
export const createBroodAssets = function (kind: BroodKind) {
	const queen = kind === 'matriarch';
	const size = BROOD_VOLUMES[kind].radius / 20;
	const height = BROOD_VOLUMES[kind].halfHeight / size - 1;
	const parts = createLowPolyParts(queen
		? { steel: '#8b44a9', accent: '#ee8346', trim: '#ffdea5', glass: '#daff50' }
		: { steel: '#218888', accent: '#8153b3', trim: '#f6ce8c', glass: '#b5fe43' });
	const { group, steel, dark, recess, accent, trim, glass } = parts;
	glass.emissiveIntensity = 1.15;
	const template = new Group();
	const thorax = group(template, 'thorax');
	const abdomen = group(template, 'abdomen');
	const upper = group(template, 'femur');
	const lower = group(template, 'tibia');
	const husk = group(template, 'collapsed-carapace');
	const gem = parts.own(new IcosahedronGeometry(1, 1));
	const plate = function (parent: Group, pigment: MeshStandardMaterial, x: number, y: number, z: number, length: number, height: number, width: number) {
		const value = parts.mesh(parent, 'plate', gem, pigment, x, y, z);
		value.scale.set(length, height, width);
		return value;
	};
	const spine = function (parent: Group, pigment: MeshStandardMaterial, ...sections: Section[]) {
		parts.mesh(parent, 'cuticle', parts.own(cuticle(sections)), pigment);
	};

	// A dark waist separates the three body masses at tactical zoom.
	plate(thorax, recess, 2, 0, 0, 15, 7, 8);
	plate(thorax, steel, 2, 3, 0, 10, 7, 10);
	plate(thorax, dark, 14, -.5, 0, 7, 6, 8);
	plate(thorax, steel, 14, 2.5, 0, 6, 4, 7);
	spine(thorax, accent, [-9, 9, 0, .2, .3], [1, 9, 0, 3, 4], [11, 5, 0, 1, 2]);
	plate(abdomen, recess, -11, 0, 0, 14, 10, 11);
	plate(abdomen, glass, -12, 2, 0, 13, 9, 10);
	for (const x of [-19, -12, -5]) {
		const scale = x === -12 ? 1 : .85;
		plate(abdomen, x === -12 ? accent : steel, x, 1, 0, 2.35, 12 * scale, 12 * scale);
	}
	plate(abdomen, steel, -23, 1, 0, 4, 7, 7);
	spine(abdomen, trim, [-31, 3, 0, .1, .1], [-25, 3, 0, 3, 3], [-23, 2, 0, 2, 2]);

	const jaws = sides.map(function (side) {
		plate(thorax, accent, 6, 3, side * 7, 8, 5, 4).rotation.y = side * .38;
		plate(thorax, glass, 17, 2, side * 5.5, 3, 2.8, 2);
		plate(thorax, glass, 14, 5, side * 3.5, 1.5, 1.2, 1.5);
		spine(thorax, trim, [16, 4, side * 5, 1, 1], [21, 9, side * 9, .8, .8], [24, 10, side * 14, .1, .1]);
		// Split elytra flare out from the matriarch's much larger brood sac.
		if (queen) {
			spine(abdomen, steel, [-28, 14, side * 17, .2, .2], [-19, 12, side * 13, 3.5, 6], [-9, 8, side * 9, 4, 5], [-2, 3, side * 5, 1, 2]);
			spine(abdomen, trim, [-28, 14, side * 17, .2, .2], [-22, 15, side * 15, 1.5, 2], [-17, 15, side * 12, .2, .4]);
			plate(abdomen, accent, -14, 13.5, side * 11, 2.1, 1.6, 2);
			spine(thorax, accent, [8, 5, side * 6, 3, 3], [6, 14, side * 13, 4, 4], [0, 21, side * 18, .2, .2]);
			spine(thorax, trim, [11, 4, side * 5, 2, 2], [14, 15, side * 9, 3, 3], [13, 23, side * 8, .2, .2]);
		}
		const jaw = group(template, 'mandible');
		spine(jaw, steel, [0, 0, 0, 3, 2.5], [5, -1, side * 4, 3, 2.5], [9, -1, side * 4, 2, 2]);
		spine(jaw, trim, [7, -1, side * 4, 2.3, 2.5], [12, 0, side * 2, 1.8, 1.7], [15, 2, side * -3.5, .1, .1]);
		jaw.position.set(17, -2, side * 4);
		return { side, jaw };
	});
	if (queen) spine(thorax, accent, [12, 4, 0, 3, 3], [16, 15, 0, 4, 4], [19, 27, 0, .15, .15]);

	// Model each limb along +X. Its two sections are posed independently.
	spine(upper, dark, [0, 0, 0, 2.4, 2.4], [.45, 0, 0, 1.7, 1.7], [1, 0, 0, 2.3, 2.3]);
	spine(upper, steel, [.2, 0, 0, 1.9, 1.9], [.75, 0, 0, 3.2, 3.2], [1.09, 0, 0, 1.8, 1.8]);
	spine(lower, accent, [0, 0, 0, 2.8, 2.8], [.25, 0, 0, 2.5, 2.5], [.5, 0, 0, 1.65, 1.65]);
	spine(lower, dark, [.44, 0, 0, 1.9, 1.9], [.87, 0, 0, 1.5, 1.5], [1, 0, 0, .15, .15]);
	spine(lower, trim, [.08, 0, 0, 2.9, 2.9], [.17, 0, 0, 2.8, 2.8]);

	// A spent husk is a single rigid batch without live luminous organs.
	plate(husk, dark, -8, 6, 0, 17, 7, 10);
	plate(husk, steel, -13, 7, -3, 12, 7, 8).rotation.z = .23;
	plate(husk, recess, 8, 5, 0, 13, 6, 8);
	for (const { row, side } of legAnchors) {
		spine(husk, dark, [row * 6, 4, side * 4, 2, 2], [row * 16, 3, side * 17, 2.5, 2.5], [row * 21, 9, side * 11, .3, .3]);
	}
	parts.batch(template);
	const shell = new MeshPhysicalMaterial({ vertexColors: true, flatShading: true, roughness: .36, metalness: .32,
		iridescence: 1, iridescenceIOR: 1.42, iridescenceThicknessRange: [140, 390] });
	template.traverse(function (node) { if (node instanceof Mesh && node.material === parts.solid) node.material = shell; });
	finishMiniature(template, 'armor');
	const legs = function (source: Group) {
		const part = source.children[0];
		if (!(part instanceof Mesh)) throw new Error('Missing brood leg assembly');
		const limbs = new InstancedMesh(part.geometry, shell, legAnchors.length);
		limbs.name = source.name;
		// All steps fit within this local bound, even on a bank.
		limbs.boundingSphere = new Sphere(new Vector3(0, 15, 0), 52);
		limbs.castShadow = limbs.receiveShadow = true;
		return limbs;
	};

	// Preserve gait phase by actor, not by its transient slot in the view pool.
	const tracks = new WeakMap<Unit, Motion>();
	const track = function (enemy: Unit, time: number): Motion {
		const prior = tracks.get(enemy);
		if (!prior || prior.time > time || time - prior.time > .5) {
			const initial = { x: enemy.x, y: enemy.y, time, phase: enemy.id * .37 % 1, pace: 0,
				hp: enemy.hp, hitAt: -Infinity, cooldown: enemy.cooldown, spitAt: -Infinity };
			tracks.set(enemy, initial);
			return initial;
		}
		const elapsed = time - prior.time;
		if (elapsed === 0) return prior;
		const distance = Math.hypot(prior.x - enemy.x, prior.y - enemy.y) / size;
		prior.phase = (prior.phase + distance / 36) % 1;
		prior.pace += (Math.min(1, distance / elapsed / 30) - prior.pace) * (1 - Math.exp(-24 * elapsed));
		if (enemy.hp < prior.hp) prior.hitAt = time;
		if (enemy.cooldown > prior.cooldown) prior.spitAt = time;
		prior.x = enemy.x; prior.y = enemy.y; prior.time = time; prior.hp = enemy.hp; prior.cooldown = enemy.cooldown;
		return prior;
	};
	const from = new Vector3(), foot = new Vector3(), knee = new Vector3(), ground = new Vector3();
	const axis = new Vector3(), joint = new Object3D(), inverse = new Quaternion();
	const limb = function (mesh: InstancedMesh, index: number, a: Vector3, b: Vector3) {
		joint.position.copy(a);
		joint.scale.x = axis.subVectors(b, a).length();
		joint.quaternion.setFromUnitVectors(forward, axis.normalize());
		joint.updateMatrix();
		mesh.setMatrixAt(index, joint.matrix);
	};
	const create = function () {
		const root = new Group(); root.name = `brood-${kind}`;
		const anatomy = group(root, 'anatomy'); anatomy.scale.setScalar(size);
		const body = thorax.clone(), sac = abdomen.clone();
		const thighs = legs(upper), shins = legs(lower);
		anatomy.add(body, thighs, shins); body.add(sac);
		const mandibles = jaws.map(function ({ side, jaw }) {
			const moving = jaw.clone(); body.add(moving); return { side, moving };
		});
		const pose = function (enemy: Unit, time: number, terrain: FieldTerrain | undefined) {
			const state = track(enemy, time);
			const pulse = time * (queen && enemy.hp >= enemy.maxHp / 2 ? 2.2 : 3.9) + enemy.id;
			const hit = Math.max(0, 1 - (time - state.hitAt) / .17);
			const attack = Math.max(0, 1 - (time - state.spitAt) / .25);
			const charge = enemy.spitting ? 1 - enemy.spitting.remaining / .7 : 0;
			body.position.set(attack * 3 - hit * 2, height + Math.sin(pulse) * .6 + state.pace * Math.sin(state.phase * 4 * Math.PI) - 2 * hit, 0);
			body.rotation.z = .06 * Math.sin(pulse) - .15 * attack + .18 * hit + charge * .23;
			sac.position.set(-5, queen ? 3 : 0, 0);
			sac.rotation.z = -.16 + .07 * Math.sin(pulse + 1);
			sac.scale.setScalar((queen ? 1.15 : 1) + .04 * Math.cos(pulse) - attack * .08 + charge * .16);
			for (const { side, moving } of mandibles) moving.rotation.y = -side * (.18 + .13 * Math.sin(pulse * 2) + charge * .65 - attack * .15);

			if (terrain?.elevation) inverse.copy(root.quaternion).invert();
			for (const [index, { row, side, offset }] of legAnchors.entries()) {
				// Opposite tripods alternate. The stance half travels back exactly
				// as far as the body moves. Only the return half lifts off the soil.
				const phase = (state.phase + offset) % 1;
				const swing = Math.max(0, phase * 2 - 1);
				const step = phase < .5 ? 9 - 36 * phase : -9 + 18 * swing * swing * (3 - 2 * swing);
				from.set(row * 7, -1, side * 6).applyQuaternion(body.quaternion).add(body.position);
				foot.set(row * 23 + step * state.pace, 0, side * (row ? 21 : 30));
				if (terrain?.elevation) {
					ground.copy(foot).multiplyScalar(size).applyQuaternion(root.quaternion).add(root.position);
					ground.y = groundHeight(terrain, { x: ground.x, y: ground.z });
					foot.copy(ground).sub(root.position).applyQuaternion(inverse).divideScalar(size);
				}
				foot.y += Math.sin(swing * Math.PI) * 6 * state.pace;
				// Solve a two-link leg with the knee above the hip-to-foot line.
				const reach = axis.subVectors(foot, from).length();
				axis.normalize();
				const along = (16 ** 2 - 25 ** 2 + reach ** 2) / (2 * reach);
				const lift = Math.sqrt(Math.max(0, 16 ** 2 - along ** 2));
				knee.set(0, 1, 0).addScaledVector(axis, -axis.y).normalize().multiplyScalar(lift).addScaledVector(axis, along).add(from);
				limb(thighs, index, from, knee);
				limb(shins, index, knee, foot);
			}
			thighs.instanceMatrix.needsUpdate = shins.instanceMatrix.needsUpdate = true;
		};
		return { root, pose, dispose: function () { thighs.dispose(); shins.dispose(); } };
	};
	const remains = function () {
		const root = new Group(); root.name = `brood-${kind}-husk`;
		const shell = husk.clone(); root.add(shell);
		return { root, settle: function (elapsed: number) {
			const fall = Math.max(0, 1 - elapsed / .45) ** 2;
			shell.position.y = size * fall * 10;
			shell.rotation.x = fall * .63;
			shell.scale.set(size, size * (.75 + fall * .4), size);
		} };
	};
	const living: ReturnType<typeof create>[] = [], fallen: ReturnType<typeof remains>[] = [];
	return { create, remains, living, fallen, dispose: function () {
		for (const view of living) view.dispose();
		shell.dispose();
		parts.dispose();
	} };
};

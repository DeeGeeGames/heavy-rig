import { BoxGeometry, CircleGeometry, Color, ConeGeometry, Group, PlaneGeometry, RingGeometry, Vector3, type Object3D } from 'three';
import { dashProgress, type DuelPilot } from './duel-maneuver';
import { enemySpotted } from './battlefield-intel';
import type { WalkerGait } from './gait';
import type { CombatStateView, Effect, Point } from './simulation';
import type { WeaponCue } from './weapon-feedback';
import { createWeaponParticleBatch } from './weapon-particle-batch';
import { groundHeight, groundNormal } from './terrain-elevation';
import type { FieldTerrain } from './field-terrain';

const up = new Vector3(0, 1, 0), localZ = new Vector3(0, 0, 1);
const tint = {
	jet: new Color('#ff7620'),
	scatter: new Color('#ff4816'),
	flame: new Color('#ff9c42'), ember: new Color('#fff3cc'), exhaust: new Color('#ffb16a'),
	brass: new Color('#cb9c53'), oldBrass: new Color('#957443'), metal: new Color('#65717a'),
	hotMetal: new Color('#fff1a9'), coldMetal: new Color('#616976'), stone: new Color('#8f8879'),
	brightStone: new Color('#d2c9b1'), coldStone: new Color('#827b6c'), pock: new Color('#786c59'),
	soil: new Color('#aa987d'), dust: new Color('#c7bba1'), muzzleSmoke: new Color('#afb0a4'),
	blastSmoke: new Color('#85827b'), cannonSmoke: new Color('#a9a08b'), fireball: new Color('#ff8438'),
	blast: new Color('#ffa259'), wave: new Color('#e4b988'), pressureDust: new Color('#a79c83'),
};
const debris = {
	metal: { bright: tint.hotMetal, base: tint.metal, cold: tint.coldMetal },
	stone: { bright: tint.brightStone, base: tint.stone, cold: tint.coldStone },
	brass: { bright: tint.brass, base: tint.brass, cold: tint.oldBrass },
	wood: { bright: new Color('#be9970'), base: new Color('#8e7858'), cold: new Color('#635742') },
};
interface Particle { born: number; life: number; origin: Vector3; color: Color }
interface Puff extends Particle { velocity: Vector3; size: number; growth: number; opacity: number; roll: number }
interface Flame extends Particle { axis: Vector3; length: number; radius: number; drift?: Vector3 }
interface Chip extends Particle { velocity: Vector3; size: number; stretch: number; spin: number; cold: Color }
interface Mark extends Particle { normal: Vector3; roll: number; radius: number }
interface Wave extends Particle { radius: number; normal: Vector3 }

export const createWeaponContactVfx = function () {
	const root = new Group(); root.name = 'weapon-contacts';
	let terrain: FieldTerrain | undefined;
	const flames = createWeaponParticleBatch<Flame>('flame', new ConeGeometry(1, 1, 8), 192, function (p, age, progress, transform) {
		transform.quaternion.setFromUnitVectors(up, p.axis);
		if (p.drift) {
			// Armor flecks share the flame batch, but move away from the contact.
			transform.position.copy(p.origin).addScaledVector(p.drift, (1 - Math.exp(-age * 5)) / 5);
			transform.position.y -= 55 * age * age;
			const radius = p.radius * (1 - progress * 0.62);
			transform.scale.set(radius, p.length * (1 - progress * 0.52), radius);
			return 0.88 * (1 - progress) ** 1.6;
		}
		const length = p.length * (1 - 0.78 * progress); const radius = p.radius * (1 - 0.5 * progress);
		transform.position.copy(p.origin).addScaledVector(p.axis, length / 2);
		transform.scale.set(radius, length, radius);
		return (1 - progress) ** 2;
	});
	const chips = createWeaponParticleBatch<Chip>('solid', new BoxGeometry(1, 1, 1), 768, function (p, age, progress, transform, color) {
		transform.position.copy(p.origin).addScaledVector(p.velocity, age);
		const floor = groundHeight(terrain, { x: transform.position.x, y: transform.position.z });
		transform.position.y = Math.max(floor + .5, transform.position.y - 135 * age * age);
		transform.rotation.set(age * p.spin, age * p.spin * 1.6, age * p.spin * 0.8);
		const scale = p.size * Math.min(1, (1 - progress) * 6);
		transform.scale.set(scale * p.stretch, scale * 0.72, scale);
		color.lerp(p.cold, Math.min(1, progress * 2)); return 1;
	});
	const puffPose = function (p: Puff, travel: number, progress: number, transform: Object3D) {
		transform.position.copy(p.origin).addScaledVector(p.velocity, travel);
		transform.rotation.z = p.roll; transform.scale.setScalar(p.size + p.growth * Math.sqrt(progress));
	};
	const smoke = createWeaponParticleBatch<Puff>('smoke', new PlaneGeometry(), 512, function (p, age, progress, transform) {
		puffPose(p, (1 - Math.exp(-age * 3)) / 3, progress, transform);
		return p.opacity * (1 - progress) ** 1.6 * Math.min(1, 0.22 + age * 16);
	});
	const glow = createWeaponParticleBatch<Puff>('glow', new PlaneGeometry(), 256, function (p, age, progress, transform) {
		puffPose(p, age, progress, transform); return p.opacity * (1 - progress) ** 2;
	});
	const waves = createWeaponParticleBatch<Wave>('wave', new RingGeometry(0.93, 1, 44), 64, function (p, _age, progress, transform) {
		transform.position.copy(p.origin); transform.quaternion.setFromUnitVectors(localZ, p.normal);
		transform.scale.setScalar(p.radius * (0.14 + 0.86 * (1 - (1 - progress) ** 2)));
		return 0.72 * (1 - progress) ** 2;
	});
	const scuffs = createWeaponParticleBatch<Mark>('scuff', new CircleGeometry(1, 9), 48, function (p, _age, progress, transform) {
		transform.position.copy(p.origin); transform.quaternion.setFromUnitVectors(localZ, p.normal);
		transform.rotateZ(p.roll); transform.scale.set(p.radius, p.radius * 0.8, 1);
		return 0.86 * Math.min(1, (1 - progress) * 4);
	});
	const batches = [chips, scuffs, waves, smoke, flames, glow];
	for (const batch of batches) root.add(batch.mesh);
	// Transparent instance groups sort as one object. Composite dust before the
	// hot center, which tests against the same world depth as the fragments.
	scuffs.mesh.renderOrder = 0; waves.mesh.renderOrder = 1; smoke.mesh.renderOrder = 2;
	flames.mesh.renderOrder = 3; glow.mesh.renderOrder = 4;

	let seen = new WeakSet<WeaponCue>(); let previous: CombatStateView | undefined; let previousTime = 0;
	let seed = 8917;
	const random = function () { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
	const cloud = function (kind: 'smoke' | 'glow', born: number, origin: Vector3, velocity: Vector3, life: number, size: number, growth: number, color: Color, opacity: number) {
		const batch = kind === 'smoke' ? smoke : glow;
		batch.add({ born, origin, velocity, life, size, growth, color, opacity, roll: random() * Math.PI * 2 });
	};
	const flake = function (born: number, origin: Vector3, axis: Vector3, small: boolean, material: keyof typeof debris) {
		const stone = material === 'stone'; const bright = random() > 0.5;
		const palette = debris[material];
		const velocity = axis.multiplyScalar(25 + random() * (small ? 58 : 115));
		velocity.y += 15 + random() * (small ? 29 : 58);
		chips.add({ born, origin, velocity, life: small ? 0.24 + random() * 0.16 : 0.4 + random() * 0.28,
			color: bright ? palette.bright : palette.base, cold: palette.cold, size: (small ? 0.55 : 1.3) * (1 + random()) * (stone ? 1.5 : 1),
			stretch: material === 'wood' ? 3 : bright && !stone ? 2.4 : 1.45, spin: 4 + random() * 8 });
	};
	const flame = function (born: number, origin: Vector3, axis: Vector3, length: number, radius: number, life: number, color: Color) {
		flames.add({ born, origin, axis, length, radius, life, color });
	};
	// Each lifted foot vents downward. The hot core follows the sole while the
	// dust expands from the contact point and stays behind as the rig moves.
	const dashExhaust = function (time: number, rig: DuelPilot & Point, gait: WalkerGait | undefined) {
		const progress = dashProgress(rig, time);
		const motion = rig.boostMotion;
		if (!motion || progress === undefined || progress >= 1) return;
		const power = Math.sin(progress * Math.PI) ** .55;
		const back = new Vector3(-motion.x, 0, -motion.y).normalize();
		const tick = Math.floor(time * 60);
		for (const foot of gait?.feet ?? [{ x: rig.x, y: rig.y, lift: 10 }]) {
			const floor = groundHeight(terrain, foot);
			const port = new Vector3(foot.x, floor + foot.lift + 2, foot.y);
			const blast = port.clone().addScaledVector(back, 18 * power);
			blast.y = floor + 2;
			const axis = blast.clone().sub(port);
			const length = axis.length();
			flame(time, port, axis.normalize(), length, 5 * power, .022, tint.ember);
			cloud('glow', time, port, back, .025, 25 * power, 4, tint.exhaust, .7 * power);
			cloud('glow', time, blast, back, .04, 52 * power, 10, tint.jet, .6 * power);
			for (let i = 0; i < 6; i++) {
				const angle = tick * 2.4 + i * Math.PI / 3;
				const radial = new Vector3(Math.cos(angle), .08, Math.sin(angle));
				const edge = blast.clone().addScaledVector(radial, (6 + random() * 9) * power);
				cloud('glow', time, edge, radial, .045, 22 * power, 6, tint.jet, .45 * power);
				if (i < 2) cloud('smoke', time, edge, radial.clone().multiplyScalar(105).addScaledVector(back, 42), .38, 24, 52, tint.pressureDust, .8 * power);
			}
		}
	};
	const scatterFlash = function (time: number, origin: Vector3, direction: Vector3, side: Vector3) {
		cloud('glow', time, origin, new Vector3(), .11, 42, 9, tint.scatter, 1.1);
		for (let i = -2; i <= 2; i++) {
			const axis = direction.clone().addScaledVector(side, i * .26).normalize();
			flame(time, origin, axis, 36 - Math.abs(i) * 6, 4.2, .09, tint.scatter);
			flame(time, origin, axis, 18 - Math.abs(i) * 3, 2.7, .055, tint.ember);
			const drift = axis.clone().multiplyScalar(170 + random() * 170);
			drift.y += 80 * (random() - .5);
			flames.add({ born: time, origin, axis, drift, length: 10, radius: .86, life: .19, color: tint.flame });
			cloud('smoke', time, origin, axis.clone().multiplyScalar(104).addScaledVector(up, 22), .36, 9, 20, tint.muzzleSmoke, .38);
		}
	};
	const muzzle = function (cue: WeaponCue, origin: Vector3, direction: Vector3, side: Vector3) {
		const time = cue.time; const scale = cue.heavy ? 1.25 : 1; const light = cue.family === 'bullet';
		if (cue.family === 'rocket' || cue.family === 'missile') {
			const back = direction.clone().negate(); const vent = origin.clone().addScaledVector(back, 14);
			flame(time, vent, back, 19 * scale, 5, 0.10, tint.exhaust);
			for (let i = 0; i < 3; i++) {
				const velocity = back.clone().multiplyScalar(24 + random() * 34).addScaledVector(side, (random() - 0.5) * 15);
				velocity.y += 9 + random() * 14;
				cloud('smoke', time, vent, velocity, 0.36 + random() * 0.22, 8, 21 * scale, tint.muzzleSmoke, 0.45);
			}
			return;
		}
		flame(time, origin, direction, (light ? 12 : 39) * scale, light ? 2.6 : 9, light ? 0.043 : 0.083, tint.flame);
		flame(time, origin, direction, (light ? 8 : 21) * scale, light ? 1.6 : 5.4, light ? 0.032 : 0.061, tint.ember);
		if (light) {
			const breech = origin.clone().addScaledVector(direction, -15).addScaledVector(side, 10);
			const velocity = side.clone().multiplyScalar(111 + 22 * random()).addScaledVector(direction, -49 - 16 * random());
			velocity.y += 38 + 11 * random();
			chips.add({ born: time + 0.013, life: 0.54, origin: breech, velocity, size: 2.36, stretch: 2.6, spin: 11 + random() * 5,
				color: tint.hotMetal, cold: tint.oldBrass });
			const vapor = direction.clone().multiplyScalar(8).addScaledVector(side, 22).addScaledVector(up, 30);
			cloud('smoke', time + 0.032, origin, vapor, 0.55, 7, 23, tint.muzzleSmoke, 0.43);
			return;
		}
		for (const sign of [-1, 1]) flame(time, origin, side.clone().multiplyScalar(sign).addScaledVector(direction, 0.28).normalize(), 16 * scale, 4.4, 0.072, tint.exhaust);
		for (let i = 0; i < 4; i++) {
			const velocity = direction.clone().multiplyScalar(47 + i * 16).addScaledVector(side, (i - 1.5) * 19);
			velocity.y += 9 + random() * 22;
			cloud('smoke', time, origin, velocity, 0.43 + random() * 0.23, 8, 23 * scale, tint.muzzleSmoke, 0.48);
		}
		const breech = origin.clone().addScaledVector(direction, -24);
		flake(time, breech, side.clone().addScaledVector(up, 0.7), true, 'brass');
	};
	const impact = function (cue: Extract<WeaponCue, { type: 'impact' }>, origin: Vector3, direction: Vector3, side: Vector3, size: number) {
		const time = cue.time; const light = cue.family === 'bullet';
		const explosive = cue.family === 'missile' || cue.family === 'rocket' || cue.family === 'artillery';
		const splash = explosive && cue.heavy;
		const stone = cue.surface === 'concrete' || cue.surface === 'ground'; const scale = cue.heavy ? 1.25 : 1;
		const normal = new Vector3();
		if (cue.normal) normal.set(cue.normal.x, cue.normal.elevation, cue.normal.y).normalize();
		if (normal.lengthSq() === 0) {
			if (cue.surface === 'ground') normal.copy(up); else normal.copy(direction).negate();
		}
		const contact = origin.clone().addScaledVector(normal, 0.8);
		if (light && cue.surface === 'armor') {
			cloud('glow', time, contact, new Vector3(0, 4, 0), 0.065, 12, 1, tint.ember, 1.14);
			const sparkOrigin = contact.clone().addScaledVector(normal, 2);
			for (let i = 0; i < 3; i++) {
				const drift = normal.clone().multiplyScalar(86 + random() * 42)
					.addScaledVector(side, (i - 1) * 63 + (random() - 0.5) * 25).addScaledVector(up, 38 + i * 40);
				flames.add({ born: time, life: 0.113 + i * 0.018, origin: sparkOrigin, axis: drift.clone().normalize(), drift,
					length: 6.5 + i * 2.6, radius: i === 0 ? 1.47 : 1.04, color: i === 0 ? tint.ember : tint.flame });
			}
			return;
		}
		// Flat fire fans back from the surface. A steep or overhead shell
		// spreads its debris across both axes of the ground plane.
		const cross = new Vector3(side.z, 0, -side.x).multiplyScalar(Math.abs(direction.y));
		const scatter = function (width: number) {
			return side.clone().multiplyScalar((random() - 0.5) * width).addScaledVector(cross, (random() - 0.5) * width);
		};
		if (cue.surface === 'armor' || explosive) cloud('glow', time, contact, new Vector3(0, 8, 0), 0.16, (explosive ? 39 : 31) * scale, 18, explosive ? tint.blast : tint.ember, 1.4);
		if (stone) {
			if (cue.scuff) scuffs.add({ born: time, life: 8, origin: origin.clone().addScaledVector(normal, 0.32), normal, roll: random() * Math.PI,
				radius: light ? 2.3 : explosive ? 5 : 6, color: tint.pock });
			for (let i = 0; i < (light ? 2 : 5); i++) {
				const dust = scatter(53).addScaledVector(normal, 15 + random() * 51);
				dust.y += 9 + random() * 31;
				cloud('smoke', time, contact, dust, (light ? 0.29 : 0.53) + random() * 0.17, light ? 5 : 10, (light ? 13 : 36) * scale, cue.surface === 'ground' ? tint.soil : tint.dust, light ? 0.61 : 0.85);
			}
		}
		for (let i = 0; i < (light ? 3 : explosive ? 7 : 9); i++) {
			const velocity = scatter(1.9).addScaledVector(direction, -0.22 - random() * 0.6).addScaledVector(normal, 0.25 + random() * 0.4);
			velocity.y += 0.1 + random() * 0.7;
			flake(time, contact, velocity.normalize(), light, stone ? 'stone' : cue.surface === 'wood' ? 'wood' : 'metal');
		}
		if (light || cue.surface === 'wood' && !explosive) return;
		for (let i = 0; i < (splash ? 5 : 3); i++) {
			const velocity = scatter(68).addScaledVector(direction, (random() - 0.46) * 34);
			velocity.y += 18 + random() * 34;
			const birth = contact.clone().addScaledVector(side, (random() - 0.5) * 11);
			if (explosive && (splash || i === 0)) cloud('glow', time, birth, velocity, 0.17 + random() * 0.16, 18, 22 * scale, tint.fireball, 0.93);
			cloud('smoke', time, birth, velocity, (splash ? 0.65 : 0.47) + random() * 0.19, 9, (splash ? 48 : 27) * scale, explosive ? tint.blastSmoke : tint.cannonSmoke, splash ? 0.67 : 0.46);
		}
		if (!splash) return;
		const reach = cue.family === 'artillery' ? size * 0.65 : 67 * scale;
		// A ground pressure front can only reach the portion of the floor
		// within this blast. High aircraft keep their fireball in the air.
		const point = { x: origin.x, y: origin.z };
		const floor = groundHeight(terrain, point), clearance = Math.max(0, origin.y - floor);
		if (clearance >= reach) return;
		const radius = Math.sqrt(reach * reach - clearance * clearance), slope = groundNormal(terrain, point);
		waves.add({ born: time, origin: new Vector3(origin.x, floor + .8, origin.z), normal: new Vector3(slope.x, slope.elevation, slope.y), color: tint.wave, life: 0.49, radius });
		for (let i = 0; i < 6; i++) {
			const angle = random() * Math.PI * 2;
			const velocity = new Vector3(Math.cos(angle) * 56, 7 + random() * 10, Math.sin(angle) * 56).multiplyScalar(radius / reach);
			const x = origin.x + velocity.x * .19, y = origin.z + velocity.z * .19;
			cloud('smoke', time, new Vector3(x, groundHeight(terrain, { x, y }) + 2, y), velocity, 0.48 + random() * 0.17, 7, 22, tint.pressureDust, 0.53);
		}
	};
	const emit = function (effect: Effect, cue: WeaponCue) {
		const origin = new Vector3(effect.x, effect.elevation ?? groundHeight(terrain, effect) + 36, effect.y);
		const direction = new Vector3(cue.direction.x, cue.direction.elevation, cue.direction.y).normalize();
		const side = new Vector3(-direction.z, 0, direction.x);
		if (side.lengthSq() < 0.0001) side.set(1, 0, 0); else side.normalize();
		if (cue.type === 'fire' && effect.modelId === 'scattergun') scatterFlash(cue.time, origin, direction, side);
		else if (cue.type === 'fire') muzzle(cue, origin, direction, side);
		else impact(cue, origin, direction, side, effect.size);
	};
	return {
		root,
		update: function (state: CombatStateView, effects: readonly Effect[] = state.effects, inSight?: (x: number, y: number) => boolean) {
			terrain = state.mission?.map.terrain;
			let changed = previous !== state || state.time < previousTime;
			if (changed) {
				for (const batch of batches) batch.clear();
				seen = new WeakSet(); seed = 8917;
			}
			for (const effect of effects) {
				const cue = effect.feedback;
				if (!cue || seen.has(cue)) continue;
				seen.add(cue); emit(effect, cue); changed = true;
			}
			if (state.mission?.contract.duel && (changed || state.time !== previousTime)) {
				if (state.player.hp > 0 && state.player.boostMotion) dashExhaust(state.time, state.player, state.authoredPose?.gait);
				for (const enemy of state.enemies) {
					if (enemy.hp > 0 && enemy.boostMotion && enemySpotted(state, enemy)) dashExhaust(state.time, enemy, enemy.catalog?.authoredPose?.gait);
				}
			}
			if (changed || state.time !== previousTime) for (const batch of batches) batch.update(state.time, inSight);
			previous = state; previousTime = state.time;
		},
		dispose: function () { for (const batch of batches) batch.dispose(); root.removeFromParent(); previous = undefined; },
	};
};

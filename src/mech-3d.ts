import { rigStats } from './rig-stats';
import type { RigBuild } from './rigs';
import type { AuthoredPoseContext } from './authored-pose';
import { Box3, Group, Matrix4, Mesh, Quaternion, Vector3, type Plane } from 'three';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { getFrame, type FrameId } from './frames';
import { mountInterval } from './frame-tactics';
import { reloadingBelt } from './combat-resources';
import { BELT_RELOAD, getWeapon, type WeaponFamily, type WeaponId, type WeaponMount } from './arsenal';
import { ankleJoint, footPose, solveLegToAnkle, mechScale, posedLegRig, STANDARD_LEG_RIG, type GaitSurface, type WalkerGait } from './gait';
import { FRAME_RIGS } from './frame-rig';
import { createLowPolyParts } from './low-poly-parts';
import { buildLowPolyChassis } from './low-poly-chassis';
import type { EnemyKind } from './simulation';
import { articulateWeapons, defeatWeaponJoints } from './weapon-articulation';
import { getEnemyWeaponRig, getPlayerWeaponRig, type MountDirections, type SpatialPoint } from './weapon-rig';
import { createEnemyVehicle, isVehicleKind } from './enemy-vehicles';
import { createArtilleryEmplacement } from './artillery-emplacement';
import { createSiloTurret } from './silo-turret-model';
import { getMechAssetBinding, type MechAssetModel } from './mech-asset-registry';
import { beginRigDefeat } from './rig-defeat-bursts';
import { registerProceduralRigGeometry } from './rig-collapse-geometry';
import { camoPodPaint, SKIN_PALETTES, supportsMechSkin, type MechFinish } from './mech-skin';
import { applyMechSkinMaterial } from './mech-skin-material';
import { createMechResponseRig, type MechResponse } from './mech-response';
import { groundHeight, groundNormal } from './terrain-elevation';
import { finishMiniature } from './painted-miniature';

export interface MechFeedback { recoil: number; hit: number; heat: number; time: number; response?: MechResponse; target?: SpatialPoint; mountDirections?: MountDirections; aimSlope?: number; terrain?: GaitSurface; authoredPose?: AuthoredPoseContext; equippedSlots?: readonly number[]; siloDeployment?: number }

// Recover the shot envelope from simulation-owned cooldowns, so firing freezes
// with combat and works for every equipped family, including purchased armaments.
export const weaponRecoil = function (loadout: readonly WeaponMount[], family?: WeaponFamily, frame?: FrameId, build?: RigBuild): number {
	const { fireRate, recoil } = rigStats(build);
	return recoil * loadout.reduce(function (largest, mount, index) {
		const weapon = getWeapon(mount.weapon);
		if (family && weapon.family !== family) return largest;
		if (weapon.kind === 'laser') return Math.max(largest, mount.firing ? 0.12 : 0);
		const interval = frame ? mountInterval(frame, mount.slot ?? index, weapon) : weapon.interval;
		const duration = Math.min(0.22, interval * 0.8);
		const elapsed = (reloadingBelt(mount) ? BELT_RELOAD : interval) / fireRate - mount.cooldown;
		const impulse = Math.max(0, 1 - elapsed / duration);
		const weight = weapon.kind === 'bullet' ? 0.35 : weapon.kind === 'missile' ? 0.65 : 1;
		return Math.max(largest, Math.min(1, impulse) * weight);
	}, 0);
};

// Weapon geometry shares its stable rig with combat. Suspension and leg motion
// remain presentation data; every view uses this same production factory.
const makeMech = function (kind?: EnemyKind, commander = false, frame: FrameId = 'warden', skin: MechFinish = 'original', entryPlanes?: Plane[], siloWeapon: WeaponId = 'autocannon'): MechAssetModel {
	if (kind === 'silo-turret') return createSiloTurret(siloWeapon);
	if (kind === 'artillery') return createArtilleryEmplacement(entryPlanes);
	if (kind && isVehicleKind(kind)) return createEnemyVehicle(kind, { entryPlanes });
	const authored = kind ? undefined : getMechAssetBinding(frame);
	const finish = kind || supportsMechSkin(frame) ? skin : 'original';
	if (authored) return authored.create(finish);
	const definition = getFrame(frame); const chassis = definition.chassisId; const size = kind ? mechScale(kind) : definition.size;
	const heavyReverse = !kind && (chassis === 'blackstep' || chassis === 'sidelifter');
	const rig = kind ? STANDARD_LEG_RIG : FRAME_RIGS[frame]; const suspension = kind ? 1 : definition.suspension;
	const root = new Group(); root.name = kind ? `${commander ? 'commander' : kind}-frame` : `${frame}-frame`;
	const anatomy = new Group(); anatomy.name = 'anatomy'; anatomy.scale.setScalar(size); root.add(anatomy);
	const enemyColors = { scout: '#9c6f4e', striker: '#8d5350', siege: '#6b5f60' };
	const frameColors = { warden: '#738986', kestrel: '#597a73', maul: '#896650', longbow: '#6b6b89', morrow: '#6a7961', rook: '#667a8a', bastion: '#408885', harrow: '#995c40', specter: '#537b76', blackstep: '#827d56', sidelifter: '#7f8056' };
	const camouflage = typeof finish === 'string' && finish !== 'original' ? SKIN_PALETTES[finish] : undefined;
	const solidPaint = typeof finish === 'object' ? finish : undefined;
	const base = solidPaint ? { steel: '#6c7376', accent: '#738086', trim: '#adb7b2' } : {
		steel: camouflage?.primary[1] ?? (commander ? '#772f2d' : kind ? enemyColors[kind] : frameColors[chassis]),
		accent: camouflage?.secondary[1] ?? (commander ? '#bdb6a0' : kind ? '#aa7454' : definition.color),
		trim: camouflage?.secondary[1] ?? (heavyReverse ? definition.color : kind ? '#c3b6a0' : '#c8cec0'),
	};
	const podPaint = camoPodPaint(kind ? undefined : chassis, finish);
	const parts = createLowPolyParts({ ...base, glass: heavyReverse ? '#ffbc42' : kind ? '#ffae7e' : '#9fe5e7' }, solidPaint, podPaint?.secondary);
	const { group, housing, cylinder, steel, dark, trim, accent, piston, armor } = parts;
	const hull = group(anatomy, 'hull'); const turret = group(anatomy, 'turret');
	cylinder(hull, 'waist-bearing', rig.hipWidth, 8, dark, rig.hipForward, rig.hipHeight - 2, 0);
	cylinder(hull, 'waist-race', rig.hipWidth - 1.5, 2.5, accent, rig.hipForward, rig.hipHeight + 2.8, 0);
	housing(hull, 'hip-casting', [{ x: rig.hipForward - 11, y: rig.hipHeight - 5, height: 5, width: rig.hipWidth - 1 }, { x: rig.hipForward + 8, y: rig.hipHeight - 5, height: 7, width: rig.hipWidth + 3 }, { x: rig.hipForward + 17, y: rig.hipHeight - 4, height: 3, width: rig.hipWidth - 3 }], armor(dark, 'pelvis'));
	const hardware = buildLowPolyChassis(parts, turret, frame, kind, commander);
	for (const part of turret.children) part.position.y -= rig.hipHeight - (rig.torsoRise ?? 0);
	// Roll about the forward axis before pitching so suspension cannot rotate the displayed heading.
	turret.rotation.order = 'YZX';
	const slender = !kind && (chassis === 'kestrel' || chassis === 'longbow' || chassis === 'specter');
	const broad = heavyReverse || !kind && (chassis === 'maul' || chassis === 'morrow' || chassis === 'harrow' || chassis === 'bastion');
	const legArmor = function (parent: Group, name: string, length: number, upper: boolean, lateral: number) {
		const assembly = group(parent, name); const width = slender ? 4.7 : broad ? 8.5 : 7;
		cylinder(assembly, 'load-bearing-strut', slender ? 2.3 : 3.3, length, dark, 0, 0, 0);
		const cross = [[-1, -0.65], [-0.65, -1], [0.65, -1], [1, -0.65], [1, 0.65], [0.65, 1], [-0.65, 1], [-1, 0.65]] as const;
		const vertices = [{ y: length * 0.38, x: 0, depth: upper ? 5.5 : 4.5, width: width * 0.8 }, { y: length * 0.05, x: 2, depth: broad ? 9.5 : slender ? 5.5 : 8, width }, { y: -length * 0.38, x: 1, depth: 4, width: width * 0.65 }].flatMap(function (section) {
			return cross.map(function ([x, z]) { return new Vector3(section.x + x * section.depth, section.y, z * section.width); });
		});
		parts.mesh(assembly, 'tapered-leg-armor', parts.own(new ConvexGeometry(vertices)), heavyReverse && upper ? dark : armor(steel, 'leg', lateral));
		if (kind && !upper) {
			housing(assembly, 'outer-greave', [
				{ x: -4, y: length * .05, height: length * .15, width: 2 },
				{ x: 4, y: 0, height: length * .25, width: 2.7 },
				{ x: 8, y: 0, height: length * .16, width: 2.1 },
			], armor(accent, 'leg', lateral), 6.2 * lateral);
		}
		if (heavyReverse && !upper) housing(assembly, 'shin-cover', [
			{ x: 5.9, y: -length * 0.17, height: length * 0.15, width: width * 0.76 },
			{ x: 11, y: -length * 0.12, height: length * 0.11, width: width * 0.71 },
		], armor(trim, 'leg', lateral));
		return assembly;
	};
	const legs = ([0, 1] as const).map(function (index) {
		const lateral = index === 0 ? -1 : 1;
		const leg = group(anatomy, index === 0 ? 'left-leg' : 'right-leg');
		const upper = legArmor(leg, 'upper-leg', rig.upper, true, lateral); const lower = legArmor(leg, 'lower-leg', rig.lower, false, lateral);
		const joint = function (name: string, radius: number) {
			const value = group(leg, name); const breadth = slender ? 12 : broad ? 21 : 18;
			cylinder(value, 'joint-hub', radius, breadth, dark, 0, 0, 0, 'z');
			for (const side of [-1, 1]) {
				cylinder(value, 'joint-cap', radius * 0.75, 1.4, heavyReverse ? dark : trim, 0, 0, side * (breadth / 2 + 0.6), 'z');
				if (heavyReverse) cylinder(value, 'joint-collar', radius * 0.92, 1.3, steel, 0, 0, side * (breadth / 2 - 0.15), 'z');
			}
			return value;
		};
		const hip = joint('hip', heavyReverse ? 9.8 : slender ? 5 : 6.5); const knee = joint('knee', slender ? 5 : broad ? 7.5 : 6.7); const ankle = joint('ankle', slender ? 3.9 : 4.9);
		const sleeve = group(leg, 'hydraulic-sleeve'); cylinder(sleeve, 'sleeve', 2.6, 1, dark, 0, 0, 0);
		const rod = group(leg, 'hydraulic-rod'); cylinder(rod, 'rod', 1.55, 1, piston, 0, 0, 0);
		const contact = group(leg, 'planted-foot'); const foot = group(contact, 'ankle-roll'); const width = heavyReverse ? 15 : broad ? 12 : slender ? 6 : 9;
		housing(foot, 'sole', [{ x: -16, y: 2.3, height: 2.3, width: width * 0.78 }, { x: -9, y: 3.3, height: 3.3, width: width + 1 }, { x: 8, y: 2.8, height: 2.8, width }], dark);
		const footArmor = armor(steel, 'leg', lateral); const toeArmor = armor(trim, 'leg', lateral);
		housing(foot, 'instep', [{ x: -13, y: 6, height: 2.3, width: width * 0.65 }, { x: -4, y: 8.2, height: 5, width: width * 0.88 }, { x: 6, y: 4.7, height: 2.6, width: width * 0.88 }], footArmor);
		const toes = group(foot, 'toe-hinge');
		toes.position.set(8, 3, 0);
		cylinder(foot, 'toe-bearing', 2, width * 1.9, dark, 8, 3, 0, 'z');
		if (heavyReverse && chassis === 'blackstep') {
			housing(foot, 'armored-heel', [{ x: -15.7, y: 3.5, height: 3.3, width: width * 0.8 }, { x: -11, y: 4.9, height: 4.7, width }, { x: -3, y: 4.8, height: 4.6, width: width * 0.94 }], dark);
			housing(toes, 'armored-toe', [{ x: 0, y: 1.7, height: 4.7, width: width * 0.88 }, { x: 12, y: 1, height: 4, width }, { x: 18, y: -1.2, height: 1.8, width: width * 0.89 }], footArmor);
		} else {
			const solid = !kind && chassis === 'maul';
			const toeWidth = solid ? width : width * 0.46;
			for (const side of solid ? [0] : [-1, 1]) housing(toes, solid ? 'solid-boot-cap' : 'split-toe', [
				{ x: 1, y: 0.4, height: 3.4, width: toeWidth },
				{ x: 13, y: 0, height: 3, width: toeWidth },
				{ x: 18, y: -1.3, height: 1.7, width: toeWidth * 0.88 },
			], toeArmor, side * width * 0.59);
		}
		if (!kind && chassis === 'kestrel') housing(foot, 'rear-talon', [{ x: -27, y: 1.5, height: 1.4, width: 2 }, { x: -12, y: 4, height: 3, width: 3 }], footArmor);
		return { index, leg, upper, lower, hip, knee, ankle, sleeve, rod, contact, foot, toes };
	});
	turret.position.y = rig.hipHeight;
	const poseWeapons = articulateWeapons(root, hardware.assemblies, kind ? getEnemyWeaponRig(kind, commander) : getPlayerWeaponRig(frame));
	const responseRig = createMechResponseRig(root, turret, hardware.assemblies.map(function (assembly) { return assembly.part; }), true);
	parts.batch(root);
	if (typeof finish === 'string' && finish !== 'original') applyMechSkinMaterial(parts.solid, finish, { surface: 'procedural', scale: new Vector3(0.01, 0.01, 0.01) });
	root.userData['mechSkin'] = typeof finish === 'string' ? finish : 'solid';
	const bounds: { part: Mesh; corners: Vector3[] }[] = [];
	root.traverse(function (object) {
		if (!(object instanceof Mesh)) return;
		registerProceduralRigGeometry(object.geometry);
		object.geometry.computeBoundingBox(); const box: Box3 | null = object.geometry.boundingBox;
		if (!box) return;
		bounds.push({ part: object, corners: [box.min.x, box.max.x].flatMap(function (x) { return [box.min.y, box.max.y].flatMap(function (y) { return [box.min.z, box.max.z].map(function (z) { return new Vector3(x, y, z); }); }); }) });
	});
	const indexedExits = hardware.muzzles.map(function (anchor) {
		return anchor.children.filter(function (child) { return child.name === 'rocket-tube' || child.name === 'indexed-muzzle'; });
	});
	const rocketMuzzles = indexedExits.map(function (exits) { return exits.map(function () { return new Vector3(); }); });
	const muzzles = hardware.muzzles.map(function () { return new Vector3(); }); const exhaust = new Vector3(); let labelHeight = 0;
	const axis = new Vector3(0, 1, 0); const start = new Vector3(); const end = new Vector3(); const direction = new Vector3();
	const forward = new Vector3(); const lateral = new Vector3(); const basis = new Matrix4(); const inverseRoot = new Matrix4(); const relative = new Matrix4(); const vertex = new Vector3();
	const orient = function (part: Group, from: Vector3, to: Vector3, heading: number) {
		direction.subVectors(from, to).normalize(); forward.set(Math.cos(heading), 0, Math.sin(heading)); forward.addScaledVector(direction, -forward.dot(direction)).normalize(); lateral.crossVectors(forward, direction).normalize();
		basis.makeBasis(forward, direction, lateral); part.quaternion.setFromRotationMatrix(basis); part.position.copy(from).add(to).multiplyScalar(0.5);
	};
	const link = function (part: Group, from: Vector3, to: Vector3) {
		direction.subVectors(to, from); part.position.copy(from).add(to).multiplyScalar(0.5); part.scale.y = direction.length(); part.quaternion.setFromUnitVectors(axis, direction.normalize());
	};
	let disposed = false;
	return {
		root,
		feet: legs.map(function (leg) { return leg.contact; }),
		get rocketMuzzles(): readonly (readonly Vector3[])[] { return rocketMuzzles; },
		get muzzles(): readonly Vector3[] { return muzzles; },
		get exhaust(): Vector3 | undefined { return hardware.vents.length > 0 ? exhaust : undefined; },
		get labelHeight(): number { return labelHeight; },
		pose: function (gait: WalkerGait, heading: number, feedback?: MechFeedback) {
			responseRig.restore();
			const body = gait.body;
			const terrain = feedback?.terrain;
			const heightAt = terrain?.heightAt;
			const base = heightAt ? heightAt(body) : groundHeight(terrain, body);
			const footings = legs.map(function (leg) {
				const contact = gait.feet[leg.index];
				const foot = footPose(gait, leg.index, size, rig, !kind && chassis === 'kestrel' ? -27 : -16);
				const ankle = ankleJoint(foot, size);
				const offset = (heightAt ? heightAt(contact) : groundHeight(terrain, contact)) - base;
				let tilt: Quaternion | undefined;
				if (heightAt || terrain?.elevation) {
					const span = 16 * size;
					const n = heightAt ? {
						x: heightAt({ ...contact, x: contact.x - span }) - heightAt({ ...contact, x: contact.x + span }),
						y: heightAt({ ...contact, y: contact.y - span }) - heightAt({ ...contact, y: contact.y + span }),
						elevation: 2 * span,
					} : groundNormal(terrain, contact);
					tilt = new Quaternion().setFromUnitVectors(axis, new Vector3(n.x, n.elevation, n.y).normalize());
					const joint = new Vector3(ankle.x - contact.x, ankle.z - contact.lift, ankle.y - contact.y).applyQuaternion(tilt);
					ankle.x = contact.x + joint.x; ankle.y = contact.y + joint.z; ankle.z = offset + contact.lift + joint.y;
				}
				return { leg, contact, foot, ankle, offset, tilt };
			});
			const humanoid = rig.kneeDirection === 1;
			const roll = gait.motion.roll * (humanoid ? 0.28 : 1); const pitch = gait.motion.pitch * (humanoid ? 0.5 : 1);
			const sway = gait.motion.roll * 32 * suspension; const relativeHeading = body.angle - heading;
			const xShift = -Math.sin(body.angle) * sway, zShift = Math.cos(body.angle) * sway;
			const hips = { x: body.x + xShift * size, y: body.y + zShift * size, angle: body.angle };
			const poseRig = posedLegRig({ ...gait, body: hips }, size, rig, footings.map(function (f) { return f.ankle; }));
			hull.rotation.y = -body.angle; hull.position.set(xShift, poseRig.hipHeight - rig.hipHeight, zShift);
			turret.rotation.y = -heading;
			turret.position.set(xShift, poseRig.hipHeight, zShift);
			turret.rotation.x = (Math.cos(relativeHeading) * roll - Math.sin(relativeHeading) * pitch) * suspension;
			turret.rotation.z = (Math.sin(relativeHeading) * roll + Math.cos(relativeHeading) * pitch) * suspension;
			const recoil = feedback?.recoil ?? 0;
			poseWeapons(feedback?.aimSlope ? { ...gait.body, aimSlope: feedback.aimSlope } : gait.body, heading, feedback?.target, feedback?.mountDirections);
			if (!kind) for (const [slot, assembly] of hardware.assemblies.entries()) assembly.part.visible = feedback?.equippedSlots === undefined || feedback.equippedSlots.includes(slot);
			for (const slide of hardware.slides) slide.position.x = -recoil * 5 * (kind ? 1 : definition.recoil);
			for (const shutter of hardware.shutters) shutter.part.position.y = shutter.y + recoil * 5;
			parts.solid.emissive.set('#ffae73'); parts.solid.emissiveIntensity = Math.max(feedback?.hit ?? 0, feedback?.response?.flash ?? 0) * 0.8;
			parts.glass.emissiveIntensity = 0.6 + (feedback?.heat ?? 0) / 170;
			for (const { leg, contact, foot, ankle, offset, tilt } of footings) {
				const joints = solveLegToAnkle(hips, ankle, leg.index, size, poseRig);
				const x = body.x; const z = body.y;
				start.set((joints.hip.x - x) / size, joints.hip.z / size, (joints.hip.y - z) / size);
				end.set((joints.knee.x - x) / size, joints.knee.z / size, (joints.knee.y - z) / size);
				orient(leg.upper, start, end, body.angle); leg.hip.position.copy(start); leg.knee.position.copy(end);
				start.copy(end); end.set((joints.ankle.x - x) / size, joints.ankle.z / size, (joints.ankle.y - z) / size);
				orient(leg.lower, start, end, body.angle); leg.ankle.position.copy(end);
				for (const joint of [leg.hip, leg.knee, leg.ankle]) joint.rotation.y = -body.angle;
				leg.contact.position.set((contact.x - x) / size, (contact.lift + offset) / size, (contact.y - z) / size);
				leg.contact.quaternion.setFromAxisAngle(axis, -contact.angle);
				if (tilt) leg.contact.quaternion.premultiply(tilt);
				leg.foot.position.set(((foot.x - contact.x) * Math.cos(contact.angle) + (foot.y - contact.y) * Math.sin(contact.angle)) / size, (foot.lift - contact.lift) / size, 0);
				leg.foot.rotation.z = foot.pitch;
				leg.toes.rotation.z = foot.toePitch;
				const f = Math.cos(body.angle); const s = Math.sin(body.angle);
				start.set((joints.hip.x - x) / size + f * 8, joints.hip.z / size - 4, (joints.hip.y - z) / size + s * 8);
				end.set((joints.knee.x - x) / size + f * 8, joints.knee.z / size + 2, (joints.knee.y - z) / size + s * 8);
				link(leg.rod, start, end); end.lerp(start, 0.42); link(leg.sleeve, start, end);
			}
			root.updateMatrixWorld(true); inverseRoot.copy(root.matrixWorld).invert();
			for (const [index, anchor] of hardware.muzzles.entries()) muzzles[index]?.setFromMatrixPosition(anchor.matrixWorld).applyMatrix4(inverseRoot);
			for (const [slot, exits] of indexedExits.entries()) for (const [index, exit] of exits.entries()) rocketMuzzles[slot]?.[index]?.setFromMatrixPosition(exit.matrixWorld).applyMatrix4(inverseRoot);
			exhaust.set(0, 0, 0); for (const anchor of hardware.vents) exhaust.add(vertex.setFromMatrixPosition(anchor.matrixWorld).applyMatrix4(inverseRoot));
			if (hardware.vents.length > 0) exhaust.divideScalar(hardware.vents.length);
			responseRig.apply(feedback?.response, feedback?.mountDirections);
			labelHeight = 0;
			for (const bound of bounds) {
				relative.multiplyMatrices(inverseRoot, bound.part.matrixWorld);
				for (const corner of bound.corners) { vertex.copy(corner).applyMatrix4(relative); labelHeight = Math.max(labelHeight, vertex.y - (vertex.x + vertex.z) * 0.5); }
			}
		},
		beginCollapse: function (site) {
			// Combat poses these parts independently. Keep their last world
			// transforms while connecting them to the same joints as authored rigs.
			const pelvis = new Group();
			pelvis.name = 'defeated-pelvis';
			anatomy.add(pelvis);
			for (const leg of legs) pelvis.position.add(anatomy.worldToLocal(leg.hip.getWorldPosition(vertex)));
			pelvis.position.divideScalar(legs.length);
			pelvis.attach(hull); pelvis.attach(turret);
			const mounts = hardware.assemblies.map(function ({ part, muzzle }) {
				const pivot = part.parent;
				if (!pivot) throw new Error('Missing weapon gimbal');
				turret.attach(pivot);
				return { pivot, muzzle };
			});
			const joints = legs.map(function ({ hip, upper, knee, lower, ankle, rod, sleeve, contact }) {
				pelvis.attach(hip);
				for (const part of [upper, rod, sleeve, knee]) hip.attach(part);
				knee.attach(lower); knee.attach(ankle); ankle.attach(contact);
				return { thigh: hip, shin: knee, foot: ankle };
			});
			return beginRigDefeat(root, site, { pelvis, torso: turret, legs: joints, ...defeatWeaponJoints(kind ? 'warden' : chassis, mounts) });
		},
		dispose: function () { if (disposed) return; disposed = true; parts.dispose(); root.removeFromParent(); root.clear(); },
	};
};

export const createMech = function (...args: Parameters<typeof makeMech>): MechAssetModel {
	const model = makeMech(...args);
	finishMiniature(model.root, 'armor');
	return model;
};

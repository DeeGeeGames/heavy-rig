import { Box3, Color, Euler, FileLoader, Group, LoaderUtils, Material, Matrix4, Mesh, MeshStandardMaterial, Quaternion, SkinnedMesh, Texture, Vector2, Vector3, type BufferGeometry } from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { installMechAssetBinding, validateMechWeaponRigs, type MechAssetModel } from './mech-asset-registry';
import type { GaitSurface, WalkerGait } from './gait';
import type { MechFeedback } from './mech-3d';
import { createMechResponseRig } from './mech-response';
import { beginRigDefeat } from './rig-defeat-bursts';
import { defeatWeaponJoints } from './weapon-articulation';
import { getPlayerMuzzle, mountOffset, type SpatialPoint, type WeaponBody, type WeaponRig } from './weapon-rig';
import { advanceAuthoredPose, authoredClipNames, prepareAuthoredTorsoSampler, type AuthoredMotion, type AuthoredPoseContext } from './authored-pose';
import { prepareForefeet } from './authored-forefoot';
import { prepareAuthoredLocomotion, type AuthoredLocomotionOptions } from './authored-gait';
import { KESTREL_RUN_PROFILE, WARDEN_RUN_PROFILE, type AuthoredRunProfile } from './authored-run';
import { getFrame, PLAYABLE_FRAMES, type ChassisId, type FrameId } from './frames';
import { SPRINT_SPEED_MULTIPLIER } from './sprint';
import { fitMechCartridges, named, type CartridgeSocket } from './mech-cartridges';
import { createAuxiliaryKit } from './authored-auxiliaries';
import { camoPodPaint, type MechFinish } from './mech-skin';
import { paintColorForZone } from './mech-paint';
import { applySolidPlatePaint, authoredPaintZone } from './authored-paint';
import { applyMechSkinMaterial, type SkinSurface } from './mech-skin-material';
import { auxiliaryHardpoints, canEquipWeapon, getHardpoints } from './hardpoints';
import { getWeapon } from './arsenal';

export const MAUL_LOGICAL_TUBE_MAPPING = ['1_0', '2_0', '1_1', '2_1', '1_3', '2_3'] as const;
export const WARDEN_LOGICAL_TUBE_MAPPING = ['lower_1', 'lower_2', 'lower_4', 'upper_1', 'upper_3', 'upper_4'] as const;

export const playableMechUrl = function (frame: AuthoredChassis, part: 'pixel' | 'variants' = 'pixel'): string {
	return globalThis.document?.getElementById(`${frame}-${part}-glb`)?.textContent || `./assets/mechs/${frame}/${part}.glb`;
};
export const previewAssetOverride = function () {
	return new URLSearchParams(location.search).get('asset') ?? document.documentElement.dataset['authoredAsset'];
};
const previewMechUrl = function (frame: AuthoredChassis): string {
	return previewAssetOverride() ?? playableMechUrl(frame);
};
export const authoredWardenUrl = function (): string {
	return previewMechUrl('warden');
};
const wardenWeaponSpecs = [
	{ group: 'rig_mount_left-gun', muzzle: 'physical_exit_left_gun_1', side: 'left', launcher: false },
	{ group: 'rig_mount_right-gun', muzzle: 'physical_exit_right_gun_1', side: 'right', launcher: false },
	{ group: 'rig_mount_left-shoulder bank', muzzle: 'muzzle_left_launcher', side: 'left', launcher: true },
	{ group: 'rig_mount_right-shoulder bank', muzzle: 'muzzle_right_launcher', side: 'right', launcher: true },
] as const;
const kestrelWeaponSpecs = [
	{ group: 'rig_mount_left-gun', muzzle: 'muzzle_left-gun', side: 'left', launcher: false },
	{ group: 'rig_mount_right-gun', muzzle: 'muzzle_right-gun', side: 'right', launcher: false },
] as const;
const maulWeaponSpecs = [
	{ group: 'rig_mount_left-pod', muzzle: 'muzzle_left-forearm pod', side: 'left', launcher: true },
	{ group: 'rig_mount_right-pod', muzzle: 'muzzle_right-forearm pod', side: 'right', launcher: true },
	{ group: 'rig_mount_left-inboard', muzzle: 'muzzle_left-inboard', side: 'left', launcher: false },
	{ group: 'rig_mount_right-inboard', muzzle: 'muzzle_right-inboard', side: 'right', launcher: false },
] as const;
export type AuthoredChassis = ChassisId;
type AuthoredWeaponSpec = CartridgeSocket;
interface AuthoredDescriptor {
	readonly chassis: AuthoredChassis;
	readonly height: number;
	readonly weapons: readonly AuthoredWeaponSpec[];
	readonly locomotion?: AuthoredLocomotionOptions;
	readonly tubeMapping?: readonly string[];
	readonly launcherExitPrefix?: string;
}
const wardenDescriptor: AuthoredDescriptor = {
	chassis: 'warden', height: 101.75, weapons: wardenWeaponSpecs,
	locomotion: { walkStride: 0.5, walkExtension: 0.4, walkHipLead: 1.9, stableKneeBend: true, run: {
		...WARDEN_RUN_PROFILE, steadyPushOff: true, fullPushOffSpeed: getFrame('warden').speed * SPRINT_SPEED_MULTIPLIER,
		stanceFraction: .29, referenceSpeed: 106, landingLead: .53, toeOffPitch: .46,
		flightStride: { rearReach: 17, rearSweep: .34, forwardReach: 12, forwardLift: 6 },
	} },
};
const lateralSteps = { flatStride: .38, bankStride: .27 };
const kestrelDescriptor: AuthoredDescriptor = {
	// Existing procedural Kestrel, posed neutrally on its own rig: floor0, roof74.82.
	chassis: 'kestrel', height: 74.82, weapons: kestrelWeaponSpecs,
	// Kestrel's long forefoot still lands ahead of the hip with the ankle
	// target biased back. That leaves more rearward reach on the planted toe.
	locomotion: { walkStride: 0.6, walkExtension: 0.2, walkHipLead: .55, lateralSteps, sagittalKnee: true,
		run: { ...KESTREL_RUN_PROFILE, landingLead: -0.33, toeOffPitch: 0.64, flightStride: {
			rearReach: 7.25, rearSweep: 1.52, forwardReach: 17, forwardLift: 4.5,
		} },
	},
};
export const authoredKestrelUrl = function (): string {
	return previewMechUrl('kestrel');
};
const maulDescriptor: AuthoredDescriptor = {
	// Procedural Maul posed on FRAME_RIGS.maul at its own scale: floor 0.
	chassis: 'maul', height: 153.65404829172167, weapons: maulWeaponSpecs,
	tubeMapping: MAUL_LOGICAL_TUBE_MAPPING, launcherExitPrefix: '',
	locomotion: { walkStride: 0.65, walkExtension: 0.18, walkLiftScale: .8, walkHipLead: 1.9, stableKneeBend: true, run: {
		cycleSeconds: 1.15, stanceFraction: 0.30, referenceSpeed: 112, enterSpeed: 42, exitSpeed: 34,
		swingLift: 12, bodyLift: 5, bodyRoll: .045, bodyPitch: 0, footPitch: .1,
		steadyPushOff: true, fullPushOffSpeed: getFrame('maul').speed * SPRINT_SPEED_MULTIPLIER,
		landingLead: .52, toeOffPitch: .58,
		flightStride: { rearReach: 26, rearSweep: .43, forwardReach: 16, forwardLift: 13 },
	} },
};
export const authoredMaulUrl = function (): string {
	return previewMechUrl('maul');
};
interface AuthoredOptions { readonly height?: number; readonly diagnostics?: boolean }

const point = function (value: Vector3): SpatialPoint { return { x: value.x, y: value.z, elevation: value.y }; };
const finitePoint = function (value: Vector3) { return [value.x, value.y, value.z].every(Number.isFinite); };
const materialsOf = function (node: Mesh): Material[] { return Array.isArray(node.material) ? node.material : [node.material]; };
const isPixelPlateMaterial = function (material: Material): boolean {
	return material instanceof MeshStandardMaterial && material.vertexColors && material.name.endsWith(' plate colors');
};

const disposeAsset = function (asset: Pick<GLTF, 'scene'>) {
	const geometries = new Set<BufferGeometry>(); const materials = new Set<Material>(); const textures = new Set<Texture>();
	const images = new Set<ImageBitmap>();
	asset.scene.traverse(function (node) {
		if (!(node instanceof Mesh)) return;
		geometries.add(node.geometry);
		for (const material of materialsOf(node)) {
			materials.add(material);
			for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value);
		}
	});
	for (const texture of textures) {
		const source: unknown = texture.source.data;
		if (typeof ImageBitmap !== 'undefined' && source instanceof ImageBitmap) images.add(source);
		texture.dispose();
	}
	for (const image of images) image.close();
	for (const material of materials) material.dispose();
	for (const geometry of geometries) geometry.dispose();
};

// The source stays caller-owned. Instances share immutable geometry/textures and
// own their cloned materials, pose state and transforms.
const prepareAuthored = function (descriptor: AuthoredDescriptor, asset: Pick<GLTF, 'scene' | 'animations'>, options: AuthoredOptions, release?: () => void, variant?: { frame: FrameId; baseBounds: Box3; forefeet: ReturnType<typeof prepareForefeet> }) {
	if (asset.scene.parent) throw new Error('Authored source must be an unparented neutral scene');
	const frame = variant?.frame ?? descriptor.chassis;
	const sourceBounds = variant?.baseBounds ?? new Box3().setFromObject(asset.scene);
	const sourceHeight = sourceBounds.max.y - sourceBounds.min.y;
	const height = options.height ?? descriptor.height;
	const weaponSpecs = descriptor.weapons;
	const tubeMapping = descriptor.tubeMapping ?? WARDEN_LOGICAL_TUBE_MAPPING;
	const launcherExits = function (spec: AuthoredDescriptor['weapons'][number]): readonly string[] {
		return spec.exits ?? (spec.launcher ? tubeMapping.map(function (suffix) { return `physical_exit_${spec.side}_${descriptor.launcherExitPrefix ?? 'launcher_'}${suffix}`; }) : []);
	};
	if (!Number.isFinite(sourceHeight) || sourceHeight <= 0 || !Number.isFinite(height) || height <= 0) throw new Error('Invalid authored asset height');
	let hasPixelPlates = false;
	asset.scene.traverse(function (node) {
		if (node instanceof SkinnedMesh) throw new Error(`${descriptor.chassis} asset contract requires rigid groups`);
		if (!hasPixelPlates && node instanceof Mesh) hasPixelPlates = materialsOf(node).some(isPixelPlateMaterial);
	});
	const scale = height / sourceHeight;
	const sourceCenter = named(asset.scene, 'rig_torso').getWorldPosition(new Vector3());
	const origin = Object.freeze({ x: sourceCenter.x, z: sourceCenter.z });
	const motions: AuthoredMotion[] = authoredClipNames.map(function (name) {
		const clip = asset.animations.find(function (candidate) { return candidate.name === name; });
		if (!clip || !Number.isFinite(clip.duration) || clip.duration <= 0) throw new Error(`Missing authored ${name} animation`);
		const metadata: unknown = clip.userData['nativeUnitsPerSecond'] ?? clip.userData['nominalForwardSpeed'];
		const validMetadata = typeof metadata === 'number' && Number.isFinite(metadata) && metadata !== 0;
		if (descriptor.chassis !== 'warden' && !validMetadata) throw new Error(`Missing ${descriptor.chassis} ${name} nominal speed metadata`);
		const nominal = validMetadata ? Math.abs(metadata) : name === 'walk' ? 0.32 / 0.9 : name === 'run' ? 0.64 / 0.9 : 0.2666666667;
		return { name, clip, nominalSpeed: nominal * scale };
	});
	const forefeet = variant?.forefeet ?? prepareForefeet(asset.scene, descriptor.chassis);
	const makeGraph = function () {
		const root = new Group(); root.name = `authored-${frame}-frame`;
		const hull = new Group(); hull.name = 'authored-hull-heading'; root.add(hull);
		const basis = new Group(); basis.name = 'authored-native-basis'; basis.rotation.y = Math.PI / 2; basis.scale.setScalar(scale); basis.position.set(-origin.z * scale, -sourceBounds.min.y * scale, origin.x * scale); hull.add(basis);
		const scene = asset.scene.clone(true); basis.add(scene);
		const legs = ([0, 1] as const).map(function (index) {
			const prefix = index === 0 ? 'rig_leg_left' : 'rig_leg_right';
			const foot = named(scene, `${prefix}_foot`);
			return { index, thigh: named(scene, `${prefix}_thigh`), shin: named(scene, `${prefix}_shin`), foot, toe: forefeet.fit(foot, index) };
		});
		root.updateMatrixWorld(true);
		return { root, hull, scene, legs };
	};
	const probe = makeGraph();
	const weaponRigs: readonly WeaponRig[] = weaponSpecs.map(function (spec) {
		const pivot = named(probe.scene, spec.group).getWorldPosition(new Vector3());
		const muzzle = named(probe.scene, spec.muzzle).getWorldPosition(new Vector3());
		if (!finitePoint(pivot) || !finitePoint(muzzle) || muzzle.x <= pivot.x) throw new Error(`Invalid authored weapon orientation ${spec.group}`);
		const tubes = launcherExits(spec).map(function (name) {
			const exit = named(probe.scene, name).getWorldPosition(new Vector3()).sub(muzzle);
			if (!finitePoint(exit)) throw new Error(`Invalid authored launcher exit ${name}`);
			return point(exit);
		});
		return { pivot: point(pivot), muzzle: point(muzzle), tubes };
	});
	validateMechWeaponRigs(frame, weaponRigs);
	const neutralTorso = named(probe.scene, 'rig_torso');
	for (const spec of weaponSpecs) {
		const mount = named(probe.scene, spec.group);
		if (mount.parent !== neutralTorso) throw new Error(`Authored socket must be parented directly to torso: ${spec.group}`);
		if (motions.some(function (motion) { return motion.clip.tracks.some(function (track) { return track.name.startsWith(`${mount.name}.`) || track.name.startsWith(`${spec.group}.`); }); })) throw new Error(`Authored mount cannot have independent animation: ${spec.group}`);
	}
	const inverseTorso = neutralTorso.matrixWorld.clone().invert();
	const laserSockets = weaponSpecs.map(function (spec, slot) {
		const rig = weaponRigs[slot];
		if (!rig || !canEquipWeapon(frame, slot, 'laser')) return undefined;
		const mount = named(probe.scene, spec.group);
		return { pivot: mount.getWorldPosition(new Vector3()).applyMatrix4(inverseTorso), offset: mountOffset(rig), rest: mount.getWorldQuaternion(new Quaternion()) };
	});
	const exits = weaponSpecs.map(function (spec) {
		return { muzzle: named(probe.scene, spec.muzzle).getWorldPosition(new Vector3()).applyMatrix4(inverseTorso), tubes: launcherExits(spec).map(function (name) { return named(probe.scene, name).getWorldPosition(new Vector3()).applyMatrix4(inverseTorso); }) };
	});
	const nativeBasis = new Matrix4().compose(new Vector3(-origin.z * scale, -sourceBounds.min.y * scale, origin.x * scale), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2), new Vector3(scale, scale, scale));
	const keepTorsoLevel = descriptor.chassis === 'warden' || descriptor.chassis === 'maul' || descriptor.chassis === 'blackstep' || descriptor.chassis === 'sidelifter';
	const sampler = prepareAuthoredTorsoSampler(named(asset.scene, 'rig_torso'), motions, nativeBasis, { keepTorsoLevel, height, fixedHips: descriptor.locomotion?.sagittalKnee === true });
	// The pixel Kestrel's reshaped shoes need a slightly shorter stance to clear
	// the ground together for a full bound at light-load speed.
	const profile = descriptor.locomotion;
	const gaitOptions = hasPixelPlates && descriptor.chassis === 'kestrel' && profile
		? { ...profile, run: { ...profile.run, stanceFraction: 0.25 } } : profile;
	const locomotion = prepareAuthoredLocomotion(named(probe.scene, 'rig_pelvis'), probe.legs, scale, gaitOptions);
	const advancePose = function (previous: AuthoredPoseContext | undefined, body: WeaponBody, time: number, terrain?: GaitSurface, dash?: number): AuthoredPoseContext {
		const valid = previous && time >= previous.time ? previous : undefined;
		const dt = valid ? Math.min(time - valid.time, 0.1) : 0;
		if (valid?.gait && dt === 0 && valid.body.x === body.x && valid.body.y === body.y && valid.body.angle === (body.angle ?? 0)) return valid;
		const advanced = locomotion.advance(valid?.gait, body, dt, terrain, dash);
		// Maul's level chassis transfers weight sideways with each step.
		const gait = descriptor.chassis === 'maul' ? { ...advanced, motion: { ...advanced.motion, pitch: 0 } } : advanced;
		const context = { ...advanceAuthoredPose(motions, valid, body, time), gait };
		// A stretched leg must compress immediately to keep its tread down.
		// Limit the release so a change of support cannot kick the hull up.
		const rebound = dt > 0 && dash === undefined ? (valid?.pelvisDrop ?? 0) + sourceHeight * dt * .75 : 0;
		// Measure guard clearance using the same displayed hip and foot positions as the leg solve.
		return { ...context, pelvisDrop: locomotion.pelvisDrop(gait, sampler.pelvisMatrix(context), gait.body.angle, terrain, rebound) };
	};
	const muzzle = function (body: WeaponBody, heading: number, slot: number, tubeIndex: number | undefined, context: AuthoredPoseContext | undefined): SpatialPoint {
		const exit = exits[slot]; if (!exit) throw new RangeError(`Missing authored muzzle ${slot}`);
		const local = tubeIndex === undefined || exit.tubes.length === 0 ? exit.muzzle : exit.tubes[((tubeIndex % exit.tubes.length) + exit.tubes.length) % exit.tubes.length];
		if (!local) throw new RangeError(`Missing authored tube ${slot}/${tubeIndex}`);
		const hullAngle = context?.gait?.body.angle ?? body.angle ?? heading;
		const result = point(local.clone().applyMatrix4(sampler.matrix(context, hullAngle, heading)));
		return { x: result.x + body.x, y: result.y + body.y, elevation: result.elevation };
	};
	const laserMount = function (body: WeaponBody, heading: number, slot: number, context: AuthoredPoseContext | undefined) {
		const socket = laserSockets[slot]; if (!socket) return undefined;
		const hullAngle = context?.gait?.body.angle ?? body.angle ?? heading;
		const pivot = point(socket.pivot.clone().applyMatrix4(sampler.matrix(context, hullAngle, heading)));
		// Inboard traverse clears the torso. Warden's shoulder emitters need
		// less depression to keep the beam above the side guns.
		const traverse = { heading, yaw: 25 * Math.PI / 180, down: (descriptor.chassis === 'warden' ? 30 : 40) * Math.PI / 180, up: Math.PI / 4 };
		return { pivot: { x: body.x + pivot.x, y: body.y + pivot.y, elevation: (body.groundElevation ?? 0) + pivot.elevation }, offset: socket.offset, traverse };
	};
	probe.root.clear();
	let instances = 0;
	let closed = false;
	let releaseSource: (() => void) | undefined = function () {
		if (!variant) forefeet.dispose();
		release?.();
	};
	let installation: { remove: () => void; closing: boolean } | undefined;
	const releaseIfUnused = function () {
		if (instances !== 0) return;
		if (installation?.closing) { installation.remove(); installation = undefined; }
		if (closed) { releaseSource?.(); releaseSource = undefined; }
	};
	const create = function (skin: MechFinish = 'original'): MechAssetModel {
		if (closed) throw new Error(`Authored ${descriptor.chassis} factory is disposed`);
		if (installation?.closing) throw new Error(`Authored ${descriptor.chassis} installation is closing; dispose existing models first`);
		const { root, hull, scene, legs } = makeGraph();
		root.userData['mechSkin'] = typeof skin === 'string' ? skin : 'solid';
		const podPaint = camoPodPaint(descriptor.chassis, skin);
		const emptyShoulders = descriptor.chassis === 'warden' && frame !== 'warden' && typeof skin === 'object' && skin.layout === 'caps' ? new Vector2() : undefined;
		const ownedMaterials = new Map<string, Material>();
		const cloneMaterial = function (source: Material, node: Mesh) {
			const key = skin === 'original' ? source.uuid : `${source.uuid}:${node.uuid}`;
			const previous = ownedMaterials.get(key); if (previous) return previous;
			const material = source.clone(); ownedMaterials.set(key, material);
			if (skin === 'original' || !(material instanceof MeshStandardMaterial) || source.name === 'Warden vent recess') return material;
			const nativeScale = node.getWorldScale(new Vector3()).divideScalar(scale);
			const { zone, side } = authoredPaintZone(node);
			const finish = podPaint && zone === 'shoulder' ? podPaint : skin;
			if (hasPixelPlates) {
				if (isPixelPlateMaterial(material)) {
					if (typeof finish === 'string') applyMechSkinMaterial(material, finish, { surface: 'pixel-plates', scale: nativeScale, paintMask: node.geometry.hasAttribute('_mech_paint') });
					else applySolidPlatePaint(material, node, descriptor.chassis, finish, emptyShoulders);
				}
				return material;
			}
			const secondary = ['_shin', '_foot', '_mount_'].some(function (part) { return node.name.includes(part); });
			const surface: SkinSurface = descriptor.chassis !== 'warden' ? secondary ? 'palette-secondary' : 'palette-primary'
				: source.name === 'Warden shared pod atlas' ? 'pod'
					: node.name.includes('mount_connections') || node.name.includes('_pelvis') ? 'mechanism'
						: node.name.includes('-gun') ? 'gun' : secondary ? 'secondary' : 'primary';
			const positions = node.geometry.getAttribute('position');
			let min = Infinity; let max = -Infinity;
			if (surface === 'gun') for (let index = 0; index < positions.count; index++) { const z = positions.getZ(index); min = Math.min(min, z); max = Math.max(max, z); }
			const coat = typeof finish === 'string' ? finish : new Color(paintColorForZone(finish, zone, side));
			applyMechSkinMaterial(material, coat, { surface, scale: nativeScale, ...(surface === 'gun' ? { barrelCutoff: -(max - (max - min) * 0.38) * nativeScale.z } : {}) });
			return material;
		};
		scene.traverse(function (node) {
			if (!(node instanceof Mesh)) return;
			node.material = Array.isArray(node.material) ? node.material.map(function (material) { return cloneMaterial(material, node); }) : cloneMaterial(node.material, node);
			node.castShadow = true; node.receiveShadow = true;
		});
		const torso = named(scene, 'rig_torso');
		const upperBody = sampler.sample(undefined).map(function (transform, index) { return { name: transform.name, node: index === 0 ? scene : named(scene, transform.name) }; });
		const weapons = weaponSpecs.map(function (spec, slot) {
			const mount = named(scene, spec.group);
			const muzzle = named(scene, spec.muzzle);
			const exits = launcherExits(spec).map(function (name) { return named(scene, name); });
			const cartridge = mount.children.filter(function (child) { return !child.name.startsWith('connection_'); });
			const receiver = mount.children.filter(function (child) { return child.name.startsWith('connection_') && child.userData['aimWithCartridge'] === true; });
			const socket = laserSockets[slot];
			if (!socket) return { mount, muzzle, exits, cartridge, receiver };
			// Move the cartridge about the measured socket origin. Fixed collars and
			// chassis-side brackets keep their neutral transforms. A shared moving
			// receiver follows its fitted insert, but stays present on an empty arm.
			const gimbal = new Group(); gimbal.name = `laser-gimbal-${slot}`;
			gimbal.add(...cartridge, ...receiver);
			mount.add(gimbal);
			return { mount, muzzle, exits, cartridge, receiver, gimbal, rest: socket.rest };
		});
		const muzzles = weapons.map(function () { return new Vector3(); });
		const responseRig = createMechResponseRig(root, torso, weapons.map(function (weapon) { return weapon.mount; }));
		const rocketMuzzles = weapons.map(function (weapon) { return weapon.exits.map(function () { return new Vector3(); }); });
		const y = new Vector3(0, 1, 0); const yaw = new Quaternion(); const inverse = new Matrix4();
		const aimRotation = new Quaternion(); const socketRotation = new Quaternion(); const rootRotation = new Quaternion();
		const aimAngles = new Euler(0, 0, 0, 'YXZ');
		const position = new Vector3(); const labelVertex = new Vector3(); const relative = new Matrix4();
		const bounds: { part: Mesh; corners: Vector3[] }[] = [];
		scene.traverse(function (node) {
			if (!(node instanceof Mesh)) return;
			node.geometry.computeBoundingBox(); const box: Box3 | null = node.geometry.boundingBox; if (!box) return;
			bounds.push({ part: node, corners: [box.min.x, box.max.x].flatMap(function (x) { return [box.min.y, box.max.y].flatMap(function (y) { return [box.min.z, box.max.z].map(function (z) { return new Vector3(x, y, z); }); }); }) });
		});
		const neutralMaterials = [...ownedMaterials.values()].flatMap(function (material) {
			return material instanceof MeshStandardMaterial ? [{ material, emissive: material.emissive.clone(), intensity: material.emissiveIntensity }] : [];
		});
		const flashColor = new Color('#ffae73'); const radiance = new Color();
		let previous: AuthoredPoseContext | undefined;
		let disposed = false; let labelHeight = height;
		instances += 1;
		const pose = function (gait: WalkerGait, heading: number, feedback?: MechFeedback) {
			if (disposed) return;
			responseRig.restore();
			const context = feedback?.authoredPose ?? advancePose(previous, gait.body, feedback?.time ?? previous?.time ?? 0, feedback?.terrain);
			for (const transform of sampler.sample(context)) {
				const target = upperBody.find(function (entry) { return entry.name === transform.name; })?.node;
				if (!target) throw new Error(`Missing authored upper-body node ${transform.name}`);
				target.position.copy(transform.position); target.quaternion.copy(transform.quaternion); target.scale.copy(transform.scale);
			}
			const planted = context.gait;
			if (!planted) throw new Error('Missing fixed-step authored gait');
			const hullAngle = planted.body.angle;
			hull.rotation.y = -hullAngle;
			torso.quaternion.premultiply(yaw.setFromAxisAngle(y, hullAngle - heading));
			for (const solved of locomotion.solve(planted, sampler.pelvisMatrix(context), hullAngle, feedback?.terrain)) {
				const leg = legs[solved.index]; if (!leg) throw new Error('Missing authored leg');
				leg.thigh.quaternion.copy(solved.thigh); leg.shin.quaternion.copy(solved.shin); leg.foot.quaternion.copy(solved.foot);
				if (leg.toe) leg.toe.rotation.x = -solved.flex;
			}
			// Empty authored equipment slots hide only the interchangeable assembly.
			// Mount brackets remain torso-owned, and simulation retains slot anchors.
			for (const [slot, weapon] of weapons.entries()) {
				const fitted = feedback?.equippedSlots === undefined || feedback.equippedSlots.includes(slot);
				weapon.mount.visible = fitted || weapon.receiver.length > 0;
				if (weapon.receiver.length) for (const part of weapon.cartridge) part.visible = fitted;
			}
			// B/C remove the entire shoulder cartridge. Carry its cap color on
			// the fixed cheek on each side whose cartridge is currently absent.
			emptyShoulders?.set(weapons[2]?.mount.visible === false ? 1 : 0, weapons[3]?.mount.visible === false ? 1 : 0);
			// Sample the simulation-aligned exits before cosmetic weapon travel.
			root.updateMatrixWorld(true); inverse.copy(root.matrixWorld).invert();
			root.getWorldQuaternion(rootRotation);
			for (const [slot, weapon] of weapons.entries()) {
				if (weapon.gimbal && weapon.rest) {
					const fitted = feedback?.equippedSlots === undefined || feedback.equippedSlots.includes(slot);
					const direction = fitted ? feedback?.mountDirections?.get(slot) : undefined;
					if (direction) {
						aimAngles.set(0, -Math.atan2(direction.y, direction.x), Math.atan2(direction.elevation, Math.hypot(direction.x, direction.y)));
						aimRotation.setFromEuler(aimAngles);
						weapon.gimbal.quaternion.copy(weapon.mount.getWorldQuaternion(socketRotation)).invert().multiply(rootRotation).multiply(aimRotation).multiply(weapon.rest);
					} else weapon.gimbal.quaternion.identity();
					weapon.gimbal.updateMatrixWorld(true);
				}
				muzzles[slot]?.copy(weapon.muzzle.getWorldPosition(position)).applyMatrix4(inverse);
				for (const [index, exit] of weapon.exits.entries()) rocketMuzzles[slot]?.[index]?.copy(exit.getWorldPosition(position)).applyMatrix4(inverse);
			}
			responseRig.apply(feedback?.response, feedback?.mountDirections, Boolean(feedback?.mountDirections?.size));
			const flash = feedback?.response?.flash ?? 0;
			radiance.copy(flashColor).multiplyScalar(flash * 0.8);
			for (const entry of neutralMaterials) {
				entry.material.emissive.copy(entry.emissive);
				entry.material.emissiveIntensity = entry.intensity;
				if ((feedback?.hit ?? 0) > 0) { entry.material.emissive.copy(flashColor); entry.material.emissiveIntensity = Math.max(entry.intensity, (feedback?.hit ?? 0) * 0.8); }
				else if (flash > 0) {
					entry.material.emissive.multiplyScalar(entry.intensity).add(radiance);
					entry.material.emissiveIntensity = 1;
				}
			}
			labelHeight = 0;
			for (const bound of bounds) {
				relative.multiplyMatrices(inverse, bound.part.matrixWorld);
				for (const corner of bound.corners) { labelVertex.copy(corner).applyMatrix4(relative); labelHeight = Math.max(labelHeight, labelVertex.y - (labelVertex.x + labelVertex.z) * 0.5); }
			}
			previous = context;
			if (options.diagnostics) root.userData['authoredMotion'] = context;
		};
		return {
			root, muzzles, rocketMuzzles,
			feet: legs.map(function (leg) { return leg.foot; }),
			get exhaust() { return undefined; },
			get labelHeight() { return labelHeight; },
			pose,
			beginCollapse: function (site) {
				const mounts = weapons.map(function ({ mount, muzzle }) { return { pivot: mount, muzzle }; });
				return beginRigDefeat(root, site, {
					pelvis: named(scene, 'rig_pelvis'), torso, legs, ...defeatWeaponJoints(descriptor.chassis, mounts),
				});
			},
			dispose: function () {
				if (disposed) return; disposed = true;
				for (const material of ownedMaterials.values()) material.dispose();
				root.removeFromParent(); root.clear(); instances -= 1; releaseIfUnused();
			},
		};
	};
	const launcher = weaponSpecs.find(function (spec) { return spec.launcher; });
	return {
		frame, create, weaponRigs, advancePose, muzzle, tubeMapping: launcher ? launcher.exits ?? tubeMapping : [], height, nativeHorizontalOrigin: origin,
		install: function () {
			if (closed) throw new Error(`Authored ${descriptor.chassis} factory is disposed`);
			const remove = installMechAssetBinding(frame, { create, weaponRigs, advancePose, muzzle, laserMount });
			installation = { remove, closing: false };
			return function () { if (installation?.remove === remove) installation.closing = true; releaseIfUnused(); };
		},
		dispose: function () { if (installation) installation.closing = true; closed = true; releaseIfUnused(); },
	};
};

export const prepareAuthoredWarden = function (asset: Pick<GLTF, 'scene' | 'animations'>, options: AuthoredOptions = {}) {
	return prepareAuthored(wardenDescriptor, asset, options);
};

// Preload before creating the game presentation. Factory creation stays synchronous.
export const loadAuthoredWarden = async function (url: string, options: AuthoredOptions = {}) {
	const asset = await new GLTFLoader().loadAsync(url);
	try {
		return prepareAuthored(wardenDescriptor, asset, options, function () { disposeAsset(asset); });
	} catch (error: unknown) {
		disposeAsset(asset);
		throw error;
	}
};

export const prepareAuthoredKestrel = function (asset: Pick<GLTF, 'scene' | 'animations'>, options: AuthoredOptions = {}) {
	return prepareAuthored(kestrelDescriptor, asset, options);
};
export const loadAuthoredKestrel = async function (url: string, options: AuthoredOptions = {}) {
	const asset = await new GLTFLoader().loadAsync(url);
	try { return prepareAuthored(kestrelDescriptor, asset, options, function () { disposeAsset(asset); }); }
	catch (error: unknown) { disposeAsset(asset); throw error; }
};

export const prepareAuthoredMaul = function (asset: Pick<GLTF, 'scene' | 'animations'>, options: AuthoredOptions = {}) {
	return prepareAuthored(maulDescriptor, asset, options);
};
export const loadAuthoredMaul = async function (url: string, options: AuthoredOptions = {}) {
	const asset = await new GLTFLoader().loadAsync(url);
	try { return prepareAuthored(maulDescriptor, asset, options, function () { disposeAsset(asset); }); }
	catch (error: unknown) { disposeAsset(asset); throw error; }
};

const classicDescriptors = { warden: wardenDescriptor, kestrel: kestrelDescriptor, maul: maulDescriptor };
const isClassic = function (chassis: ChassisId): chassis is keyof typeof classicDescriptors {
	return chassis === 'warden' || chassis === 'kestrel' || chassis === 'maul';
};
const kitHeights = { rook: 113, longbow: 145, morrow: 94, bastion: 113, harrow: 107, specter: 87, blackstep: 132, sidelifter: 132 } as const;
const heavyRun: AuthoredRunProfile = { ...WARDEN_RUN_PROFILE, cycleSeconds: 1.01, stanceFraction: .48, swingLift: 8, bodyLift: 4.4, bodyPitch: .025, bodyRoll: .045 };
// Keep the longer support of the heavy reverse joints. Tune the ankle roll
// and airborne reach to each shoe length instead of giving them Kestrel's bound.
const heavyReverseRuns = {
	morrow: { ...heavyRun, steadyPushOff: true, landingLead: .07, toeOffPitch: .40,
		flightStride: { rearReach: 5, rearSweep: .95, forwardReach: 20, forwardLift: 1.6 } },
	harrow: { ...heavyRun, steadyPushOff: true, landingLead: .16, toeOffPitch: .40,
		flightStride: { rearReach: 4, rearSweep: .88, forwardReach: 18, forwardLift: 1.7 } },
	blackstep: { ...WARDEN_RUN_PROFILE, cycleSeconds: 1.06, stanceFraction: .47, referenceSpeed: 78,
		enterSpeed: 47, exitSpeed: 39, swingLift: 9, bodyLift: 5.6, bodyPitch: 0, bodyRoll: .058, footPitch: .11,
		steadyPushOff: true, landingLead: .135, toeOffPitch: .32,
		// Hold the rear sweep as the lead boot plants farther ahead.
		flightStride: { rearReach: 12, rearSweep: .93, forwardReach: 23, forwardLift: 1.2 } },
} satisfies Record<'morrow' | 'harrow' | 'blackstep', AuthoredRunProfile>;

const kitDescriptor = function (chassis: keyof typeof kitHeights, weapons: readonly CartridgeSocket[]): AuthoredDescriptor {
	if (chassis === 'blackstep' || chassis === 'sidelifter') return { chassis, weapons, height: kitHeights[chassis], locomotion: {
		walkStride: .48, walkExtension: .15, stableKneeBend: true, walkHipLead: .7,
		run: heavyReverseRuns.blackstep,
	} };
	const reverse = chassis === 'harrow' || chassis === 'morrow';
	const heavy = reverse || chassis === 'bastion';
	const forwardRun = chassis === 'specter' ? { ...KESTREL_RUN_PROFILE, bodyLift: 4 }
		: chassis === 'longbow' ? { ...WARDEN_RUN_PROFILE, cycleSeconds: 1.08, referenceSpeed: 100 }
		: WARDEN_RUN_PROFILE;
	return { chassis, weapons, height: kitHeights[chassis], locomotion: {
		walkStride: heavy ? .50 : .58, walkExtension: heavy ? .16 : .22, stableKneeBend: true, walkLiftScale: heavy ? .82 : .88,
		...(reverse || chassis === 'specter' ? { lateralSteps } : {}),
		run: reverse ? heavyReverseRuns[chassis] : chassis === 'bastion' ? { ...heavyRun, toeOffPitch: .27 }
			: { ...forwardRun, steadyPushOff: true, toeOffPitch: .36, fullPushOffSpeed: getFrame(chassis).speed },
	} };
};

const loadPlayableAsset = async function (label: string, url: string, fingerprint = false): Promise<(GLTF & { sha256?: string }) | undefined> {
	let expired = false;
	let deadline: ReturnType<typeof setTimeout> | undefined;
	const loading = new FileLoader<ArrayBuffer>().setResponseType('arraybuffer').loadAsync(url).then(async function (bytes) {
		if (expired) return undefined;
		const [asset, hash] = await Promise.all([
			new GLTFLoader().parseAsync(bytes, url.startsWith('data:') ? '' : LoaderUtils.extractUrlBase(url)),
			fingerprint && globalThis.crypto?.subtle ? crypto.subtle.digest('SHA-256', bytes) : undefined,
		]);
		if (expired) { disposeAsset(asset); return undefined; }
		return hash ? { ...asset, sha256: Array.from(new Uint8Array(hash), function (byte) { return byte.toString(16).padStart(2, '0'); }).join('') } : asset;
	}).catch(function (error: unknown) {
		console.warn(`${label} asset unavailable.`, error);
		return undefined;
	});
	const fallback = new Promise<undefined>(function (resolve) {
		deadline = setTimeout(function () {
			expired = true;
			console.warn(`${label} loading timed out.`);
			resolve(undefined);
		}, 5000);
	});
	try { return await Promise.race([loading, fallback]); }
	finally { if (deadline !== undefined) clearTimeout(deadline); }
};

const assemblePlayableVariant = function (descriptor: AuthoredDescriptor, frame: FrameId, base: GLTF, modules: GLTF) {
	const scene = base.scene.clone(true);
	const weapons = getHardpoints(frame).slice(0, descriptor.weapons.length).map(function (hardpoint, slot): AuthoredWeaponSpec {
		const spec = descriptor.weapons[slot];
		const baseHardpoint = getHardpoints(descriptor.chassis)[slot];
		if (!spec || !baseHardpoint) throw new Error(`Missing ${frame} socket ${slot}`);
		if (hardpoint.family === baseHardpoint.family) return spec;

		const name = `variant_${slot}_${hardpoint.family}`;
		const module = named(modules.scene, name);
		if (module.userData['mount'] !== spec.group) throw new Error(`Wrong socket for ${frame} module ${name}`);
		const socket = named(scene, spec.group);
		for (const child of [...socket.children]) if (!child.name.startsWith('connection_')) socket.remove(child);
		socket.add(...module.clone(true).children);
		const launcher = hardpoint.family === 'launcher';
		const count = launcher ? Math.max(...hardpoint.weapons.map(function (id) { return getWeapon(id).projectiles; })) : 0;
		return { ...spec, launcher, muzzle: `${name}_muzzle`, exits: Array.from({ length: count }, function (_, index) { return `${name}_tube_${index}`; }) };
	});
	return { scene, animations: base.animations, descriptor: { ...descriptor, weapons } };
};

export const loadPlayableMechFamily = async function (chassis: AuthoredChassis, url: string,
	cartridges = url === playableMechUrl(chassis) ? playableMechUrl(chassis, 'variants') : null) {
	const [base, bundle] = await Promise.all([
		loadPlayableAsset(chassis, url, Boolean(cartridges)),
		cartridges ? loadPlayableAsset(`${chassis} B/C`, cartridges) : undefined,
	]);
	if (!base) {
		if (bundle) disposeAsset(bundle);
		return [];
	}
	const paired = !base.sha256 || bundle?.scene.userData['baseSha256'] === base.sha256;
	const modules = paired ? bundle : undefined;
	if (bundle && !paired) {
		console.warn(`${chassis} cartridges belong to another chassis revision.`);
		disposeAsset(bundle);
	}
	// Source meshes are shared by the base and both variants. Keep them alive
	// until the last factory has closed and all of its instances are gone.
	const auxiliaries = createAuxiliaryKit(chassis, base.scene);
	let forefeet: ReturnType<typeof prepareForefeet> | undefined;
	let references = 1;
	const release = function () {
		references -= 1;
		if (references !== 0) return;
		forefeet?.dispose();
		auxiliaries.dispose();
		disposeAsset(base);
		if (modules) disposeAsset(modules);
	};
	const factories: ReturnType<typeof prepareAuthored>[] = [];
	try {
		const baseBounds = new Box3().setFromObject(base.scene);
		forefeet = prepareForefeet(base.scene, chassis);
		for (const frame of PLAYABLE_FRAMES) {
			if (frame.chassisId !== chassis || frame.variant !== 'A' && !modules) continue;
			try {
				let descriptor: AuthoredDescriptor;
				let scene = base.scene;
				if (isClassic(chassis)) {
					descriptor = classicDescriptors[chassis];
					if (frame.variant !== 'A' && modules) {
						const assembled = assemblePlayableVariant(descriptor, frame.id, base, modules);
						descriptor = assembled.descriptor;
						scene = assembled.scene;
					}
				} else {
					const kit = fitMechCartridges(frame.id, base.scene, modules?.scene);
					descriptor = kitDescriptor(chassis, kit.weapons);
					scene = kit.scene;
				}
				// Fit after the packed cartridges so no base-scene modification can
				// leak an A-only socket into another member of the family.
				if (auxiliaryHardpoints(frame.id).length) {
					if (scene === base.scene) scene = scene.clone(true);
					const extra = auxiliaries.fit(frame.id, named(scene, 'rig_torso'));
					descriptor = { ...descriptor, weapons: [...descriptor.weapons, ...extra] };
				}
				factories.push(prepareAuthored(descriptor, { scene, animations: base.animations }, {}, release, { frame: frame.id, baseBounds, forefeet }));
				references += 1;
			} catch (error: unknown) {
				console.warn(`${frame.id} asset invalid.`, error);
			}
		}
	} catch (error: unknown) {
		console.warn(`${chassis} asset invalid.`, error);
	} finally { release(); }
	return factories;
};

export const authoredMuzzleError = function (model: MechAssetModel, rigs: readonly WeaponRig[], gait: WalkerGait, heading: number, target?: SpatialPoint, context?: AuthoredPoseContext, frame: FrameId = 'warden'): number {
	return rigs.reduce(function (largest, rig, slot) {
		const actual = model.muzzles[slot]; if (!actual) throw new Error('Missing authored muzzle output');
		const expected = getPlayerMuzzle(frame, slot, gait.body, heading, undefined, target, context);
		let error = Math.max(largest, actual.distanceTo(new Vector3(expected.x - gait.body.x, expected.elevation, expected.y - gait.body.y)));
		for (const index of rig.tubes.keys()) {
			const exit = model.rocketMuzzles[slot]?.[index]; if (!exit) throw new Error('Missing authored tube output');
			const expectedExit = getPlayerMuzzle(frame, slot, gait.body, heading, index, target, context);
			error = Math.max(error, exit.distanceTo(new Vector3(expectedExit.x - gait.body.x, expectedExit.elevation, expectedExit.y - gait.body.y)));
		}
		return error;
	}, 0);
};

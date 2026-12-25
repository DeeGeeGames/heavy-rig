import type { RigBuild } from './rigs';
import { B17_PAINT } from './mech-paint';
import { createStackRenderer } from './stack-renderer';
import { isVehicleKind } from './enemy-vehicles';
import { enemySpotted } from './battlefield-intel';
import { pointInSquadSight } from './battlefield-fog';
import { createBattlefieldFogPass } from './battlefield-fog-pass';
import { createBattlefieldShadowFit } from './battlefield-shadows';
import { createRigHeadlights, type RigHeadlightEmitter } from './rig-headlights';
import { definePlugin } from 'ecspresso';
import { createGroupComponents, createRenderer3DPlugin, type Renderer3DComponentTypes, type Renderer3DEventTypes, type Renderer3DResourceTypes } from 'ecspresso/plugins/rendering/renderer3D';
import { clampCombatZoom, DEFAULT_COMBAT_ZOOM, MIN_COMBAT_ZOOM, zoomForController, zoomForWheel } from './shared/camera-zoom';
import { BufferGeometry, Color, DirectionalLight, Fog, HemisphereLight, Line, LineBasicMaterial, Mesh, MeshBasicMaterial, OrthographicCamera, RingGeometry, Scene, Vector3, WebGLRenderer, type Plane } from 'three';
import { createGait, createEnemyGait, mechScale, type Gaits, type GaitSurface } from './gait';
import { getFrame, type FrameId } from './frames';
import { FRAME_RIGS } from './frame-rig';
import { createFieldMech, weaponRecoil } from './mech-3d';
import { sampleMechResponses, type MechResponse } from './mech-response';
import { drawOverlay, type ScreenRect } from './overlay';
import { alignCamera, reticleRay, toGround, toScreen, viewScale } from './projection-3d';
import { engagementView, cameraLookAhead, constrainCameraOffset, smoothCameraOffset, weaponCameraKick } from './camera-follow';
import { ARENA, isEnemyMech, coneBearing, laserAimSources, playerAimPoint, enemyAimPoint, squadmateAimPoint, type AimPoint, type EnemyKind, type Point, type CombatStateView, type Unit, type Wreck } from './simulation';
import { RIG_DEFEAT_SECONDS } from './rig-defeat-timing';
import type { MountDirections, SpatialPoint } from './weapon-rig';
import type { AuthoredPoseContext } from './authored-pose';
import type { WeaponId, WeaponMount } from './arsenal';
import { createWorldObjects } from './world-3d';
import { SURFACE_PALETTES } from './mission-environment';
import { missionLighting } from './mission-lighting';
import type { Biome } from './campaign-types';
import { getLiveryPreset, missionMechFinish, type LiveryPresetId, type MechFinish } from './mech-skin';
import { createSolidInk } from './solid-ink';
import { createPlayerCoverContour } from './player-cover-contour';
import { battlefieldInkCells } from './solid-ink-grid';
import { getMechAssetBinding } from './mech-asset-registry';
import { createAssistCone, createFiringArc } from './firing-arc-3d';
import { createDriveVectors } from './drive-vectors-3d';
import { createAfterburn } from './afterburn';
import type { PlanetDefinition } from './universe';
import { createLaunchFlight, type LaunchTransports } from './launch-flight';
import type { OwnedTransport } from './transports';
import { createFleetLanding, createSurfacePickup, planInsertion } from './launch-surface';
import { launchFade, LAUNCH_TIMING } from './launch-timing';
import type { FieldTerrain } from './field-terrain';
import type { FallenRigPose } from './rig-collapse';
import { groundAimSlope, groundHeight } from './terrain-elevation';
import { drapeGroundGeometry } from './terrain-decals';
import { fieldClippingPlanes } from './field-clipping';
import { isFixedEmplacement } from './combat-spatial';
import { configureMiniatureRenderer } from './painted-miniature';

// Instant Action and field trials use the same four-rig lift as their surface landing.
const escapeShuttle: readonly OwnedTransport[] = [{ id: 'transport-1', kind: 'shuttle' }];
const simulationLift: readonly OwnedTransport[] = [{ id: 'transport-1', kind: 'dropship' }];
const simulationTransports: LaunchTransports = { aboard: simulationLift, assigned: simulationLift };

interface CombatEntities {
	entityForPlayer: () => number | undefined;
	entityForSquadmate: (pilotId: string) => number | undefined;
}
interface MechView {
	model: ReturnType<typeof createFieldMech>;
	headlights?: ReturnType<typeof createRigHeadlights>;
	kind: EnemyKind | undefined;
	commander: boolean;
	frame: FrameId;
	skin: MechFinish;
	siloWeapon: WeaponId | undefined;
	damage: { hp?: number; hitAt?: number; genericHitAt?: number; sampledAt?: number };
	fall?: { since: number; sample: (elapsed: number) => FallenRigPose; pose: FallenRigPose };
}
interface ViewBindings {
	enemies: () => readonly { id: number; components: { enemy: Unit } }[];
	ensure: (id: number, kind?: EnemyKind, commander?: boolean, frame?: FrameId, skin?: MechFinish, entryPlanes?: Plane[], siloWeapon?: WeaponId) => MechView;
	hide: (id: number) => void;
	pose: (id: number, view: MechView, gait: Gaits['player'], heading: number, hp: number, time: number, pose: MechPose) => void;
	scale: (id: number, scale: number) => void;
	poseWrecks: (state: CombatStateView, time: number, terrain: FieldTerrain | undefined, finish: MechFinish) => { rigWrecks: ReadonlySet<Wreck>; fallenShadows: readonly FallenRigPose['shadow'][] };
}
interface MechPose {
	loadout: readonly WeaponMount[];
	build: RigBuild | undefined;
	response?: MechResponse | undefined;
	position?: Point | undefined;
	heightAboveGround?: number;
	terrain?: GaitSurface | undefined;
	visible?: boolean;
	heat?: number;
	target?: SpatialPoint | undefined;
	mountDirections?: MountDirections | undefined;
	manualAim?: Point | undefined;
	authoredPose?: AuthoredPoseContext | undefined;
	defeatedAt?: number;
	defeatElapsed?: number;
	siloDeployment?: number;
}
interface OverlayFrame {
	state: CombatStateView; aim: AimPoint; gaits: Gaits; obstructions: readonly ScreenRect[]; couchMode: boolean;
	player: MechView | undefined;
	emitters: readonly RigHeadlightEmitter[] | undefined;
	enemyLabelHeights: ReadonlyMap<number, number>;
	chargingMuzzles: ReadonlyMap<number, readonly Vector3[]> | undefined;
	squadmateLabelHeights: ReadonlyMap<string, number>;
}

const zoomResponseSeconds = 0.065;
const zoomSettleThreshold = 0.001;

const poseFallen = function (view: MechView, position: Point, heading: number, terrain: FieldTerrain | undefined, since: number, now: number) {
	if (view.fall) view.fall.pose = view.fall.sample(now - view.fall.since);
	else if (view.model.beginCollapse) {
		const side = (Math.round(position.x) + Math.round(position.y)) % 2 === 0 ? 1 : -1;
		const sample = view.model.beginCollapse({ x: position.x, y: position.y, heading, side, terrain });
		view.fall = { since, sample, pose: sample(now - since) };
	}
};

// This adapter contributes renderer/view components to the application world.
// Model disposal follows the combat entity: there is no parallel render world
// or second collection of live enemies.
export const createPresentation = function (canvas: HTMLCanvasElement) {
	const allocated: Array<() => void> = [];
	const disposeAllocated = function () {
		const errors: unknown[] = [];
		for (const release of allocated.splice(0).reverse()) {
			try { release(); } catch (error: unknown) { errors.push(error); }
		}
		if (errors.length > 0) throw new AggregateError(errors, 'Presentation resource cleanup failed');
	};
	try {
		const labels = document.createElement('canvas'); labels.className = 'world-labels'; labels.setAttribute('aria-hidden', 'true');
		allocated.push(function () { labels.remove(); });
		const ctx = labels.getContext('2d'); if (!ctx) throw new Error('Overlay unavailable');
		const radarCanvas = canvas.parentElement?.querySelector('#tactical-radar');
		const radar = radarCanvas instanceof HTMLCanvasElement ? radarCanvas.getContext('2d') : null;
		const renderer = new WebGLRenderer({ canvas, antialias: false });
		// Dispose GPU allocations and listeners without losing the canvas context;
		// the same DOM canvas must remain usable when the application hot reloads.
		allocated.push(function () { renderer.dispose(); });
		configureMiniatureRenderer(renderer);
		renderer.localClippingEnabled = true;
		canvas.after(labels);
		const scene = new Scene(); allocated.push(function () { scene.clear(); }); scene.background = new Color('#142329');
		const fogStart = 1585, fogSpan = 1310;
		const fog = new Fog('#1c3035', fogStart, fogStart + fogSpan); scene.fog = fog;
		const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 6000);
		const daylight = missionLighting(undefined);
		const hemisphere = new HemisphereLight(daylight.hemisphere, '#966e54', daylight.ambient); scene.add(hemisphere);
		const sun = new DirectionalLight('#ffd9a0', daylight.key); allocated.push(function () { sun.shadow.dispose(); }); sun.castShadow = true;
		sun.shadow.mapSize.set(1536, 1536); sun.shadow.camera.near = 10;
		sun.shadow.normalBias = 1.5; sun.shadow.radius = 2.65; sun.shadow.intensity = .92; scene.add(sun, sun.target);
		const fitShadows = createBattlefieldShadowFit(sun);
		const stacks = createStackRenderer(renderer, scene, camera, sun);
		allocated.push(stacks.dispose);
		const fill = new DirectionalLight('#bedbfb', daylight.fill); scene.add(fill, fill.target);
		const assistCone = createAssistCone(); allocated.push(assistCone.dispose); scene.add(assistCone.mesh);
		const firingArc = createFiringArc(); allocated.push(firingArc.dispose); scene.add(firingArc.mesh);
		const driveVectors = createDriveVectors(scene); allocated.push(driveVectors.dispose);
		const reticleGeometry = new RingGeometry(16.5, 19, 24).rotateX(-Math.PI / 2); allocated.push(function () { reticleGeometry.dispose(); });
		const reticleMaterial = new MeshBasicMaterial({ color: '#d2fff0', toneMapped: false, transparent: true, opacity: .95, depthWrite: false }); allocated.push(function () { reticleMaterial.dispose(); });
		const reticle = new Mesh(reticleGeometry, reticleMaterial); scene.add(reticle);
		const barrelGeometry = new BufferGeometry().setFromPoints(Array.from({ length: 12 }, function (_, i) { return new Vector3(i * 10, 0, 0); })); allocated.push(function () { barrelGeometry.dispose(); });
		const barrelMaterial = new LineBasicMaterial({ color: '#d2fff0', toneMapped: false, transparent: true, opacity: .36, depthWrite: false }); allocated.push(function () { barrelMaterial.dispose(); });
		const barrel = new Line(barrelGeometry, barrelMaterial); barrel.frustumCulled = false; scene.add(barrel);
		let views: ViewBindings | undefined;
		let combat: CombatEntities | undefined;
		let overlay: OverlayFrame | undefined;
		let width = 1; let height = 1; let disposed = false; let previousState: CombatStateView | undefined; let previousStateTime = 0;
		let zoom = DEFAULT_COMBAT_ZOOM;
		let targetZoom = zoom;
		let manualZoom = false;
		const setZoom = function (value: number) {
			if (!Number.isFinite(value)) return;
			zoom = targetZoom = clampCombatZoom(value);
			manualZoom = true;
		};
		let playerSkin: MechFinish = 'original';
		const centeredCamera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 6000);
		const objects = createWorldObjects(scene, function () { return (centeredCamera.right - centeredCamera.left) * zoom / Math.min(zoom, MIN_COMBAT_ZOOM); }, stacks);
		allocated.push(function () { objects.dispose(); });
		let cameraOffset: Point = { x: 0, y: 0 };
		let cameraTerrain: FieldTerrain | undefined;
		let weaponKick: { state: CombatStateView; time: number; offset: Point } | undefined;
		let cameraSample: { state: CombatStateView; time: number; position: Point } | undefined;
		let biome: Biome | undefined;
		let lighting = daylight;
		let relayHp: number | undefined; let relayHitAt = -10;
		// Solid Ink and its matching terrain atlas remain available in the rig-test comparison.
		let ink: ReturnType<typeof createSolidInk> | undefined;
		const inkAnchor = new Vector3();
		allocated.push(function () { ink?.dispose(); });
		const playerContour = createPlayerCoverContour(renderer);
		allocated.push(playerContour.dispose);
		const battlefieldFog = createBattlefieldFogPass(renderer);
		allocated.push(battlefieldFog.dispose);
		let launchTime: number | undefined;
		let launchDockHeight = 0;
		let launchOwner: CombatStateView | undefined;
		const complements = new WeakMap<CombatStateView, LaunchTransports>();
		let launchPlan: ReturnType<typeof planInsertion> | undefined;
		let flight: ReturnType<typeof createLaunchFlight> | undefined;
		let surface: ReturnType<typeof createFleetLanding> | undefined;
		const releaseLaunch = function () {
			flight?.dispose(); flight = undefined;
			surface?.dispose(); surface = undefined;
			launchOwner = undefined;
			launchPlan = undefined;
		};
		allocated.push(releaseLaunch);
		let pickup: { owner: CombatStateView; view: ReturnType<typeof createSurfacePickup> } | undefined;
		const releasePickup = function () { pickup?.view.dispose(); pickup = undefined; };
		allocated.push(releasePickup);
		let comparison: { state: CombatStateView; enabled: boolean; lighter: boolean; bakedYard: boolean } | undefined;
		const renderFrame = function () {
			if (flight && launchOwner && launchTime !== undefined) {
				flight.render(renderer, launchTime, width, height);
				return;
			}
			if (!overlay) return;
			const relief = overlay.state.mission?.map.terrain?.elevation;
			// Include the flat outskirts and the height of battlefield props above relief.
			fitShadows(camera, lighting.direction, Math.min(0, relief?.minHeight ?? 0), Math.max(0, relief?.maxHeight ?? 0) + 220);
			const legacy = comparison?.state === overlay.state && comparison.enabled ? ink : undefined;
			const terrain = objects.bakedTerrainForFrame(Boolean(legacy?.available && comparison?.bakedYard), renderer, camera, sun.color, lighting);
			const player = overlay.state.player;
			if (legacy) {
				// Match the Warden study's standing reference height. Keep the
				// anchor independent of chassis pose, look-ahead and camera shake.
				inkAnchor.set(player.x, groundHeight(overlay.state.mission?.map.terrain, player) + 50.875, player.y);
				const frame = {
					anchor: inkAnchor,
					...battlefieldInkCells(camera, width, zoom * camera.zoom),
					lighterHousing: comparison?.lighter ?? true,
				};
				if (!legacy.render(scene, camera, width, height, terrain ? { ...frame, terrain } : frame) && terrain) {
					objects.disableTerrainBake();
					legacy.render(scene, camera, width, height, frame);
				}
			} else stacks.draw(objects.buildingCover, objects.headlightTerrain);
			const cover = objects.buildingCover;
			if (cover && overlay.player && player.hp > 0 && launchTime === undefined && !pickup) {
				playerContour.draw(overlay.player.model.root, cover, camera, width, height);
			}
			const fieldView = launchTime === undefined && !pickup;
			const lamps = fieldView && overlay.emitters ? { emitters: overlay.emitters, terrain: objects.headlightTerrain, buildings: cover } : undefined;
			battlefieldFog.draw(fieldView ? overlay.state.mission?.fog : undefined, overlay.state.time, camera, scene, legacy?.frameDepth,
				lighting, lamps);
		};
		const rendererGroup = 'renderer3d' as const;
		const plugin = definePlugin('heavy-rig-presentation')
			.withComponentTypes<Renderer3DComponentTypes & { mechView: MechView; enemy: Unit; wreck: Wreck; combatOrder: number }>()
			.withEventTypes<Renderer3DEventTypes>()
			.withResourceTypes<Renderer3DResourceTypes>()
			.withGroups(rendererGroup)
			.install(function (world, onCleanup) {
				if (views) throw new Error('Presentation is already attached to a world');
				world.installPlugin(createRenderer3DPlugin({ systemGroup: rendererGroup, renderer, scene, camera, startLoop: false, renderFrame }));
				world.registerDispose('mechView', function ({ value }) { stacks.remove(value.model.root); value.headlights?.dispose(); value.model.dispose(); });
				const releaseView = function (id: number) { world.removeComponent(id, 'group'); world.removeComponent(id, 'mechView'); };
				const ensure: ViewBindings['ensure'] = function (id, kind, commander = false, frame = 'warden', skin = 'original', entryPlanes, siloWeapon) {
					const previous = world.getComponent(id, 'mechView');
					if (previous && previous.kind === kind && previous.commander === commander && previous.frame === frame && previous.skin === skin && previous.siloWeapon === siloWeapon) return previous;
					if (previous) releaseView(id);
					const view: MechView = { model: createFieldMech(kind, commander, frame, skin, entryPlanes, siloWeapon), kind, commander, frame, skin, siloWeapon, damage: {} };
					stacks.add(view.model.root);
					world.addComponents(id, { ...createGroupComponents(view.model.root), mechView: view });
					return view;
				};
				const place = function (id: number, at: Point, elevation: number) {
					const transform = world.getComponent(id, 'localTransform3D');
					if (!transform) return;
					transform.x = at.x; transform.y = elevation; transform.z = at.y;
					world.markChanged(id, 'localTransform3D');
				};
				const setVisibility = function (id: number, view: MechView, visible: boolean) {
					const component = world.getComponent(id, 'visible3d');
					if (component && component.visible !== visible) {
						component.visible = visible;
						world.markChanged(id, 'visible3d');
					}
					// Fall and shadow poses sample the model before the renderer synchronizes.
					view.model.root.visible = visible;
				};
				views = {
					enemies: function () { return world.getEntitiesWithQuery(['enemy']); },
					ensure,
					hide: function (id) {
						const view = world.getComponent(id, 'mechView');
						if (!view || !view.model.root.visible) return;
						setVisibility(id, view, false);
						view.damage = {};
					},
					pose: function (id, view, gait, heading, hp, time, { loadout, response, build, heat = 0, authoredPose, target, mountDirections, manualAim, position = gait.body, heightAboveGround = 0, visible = true, terrain, defeatedAt = time, defeatElapsed = 0, siloDeployment }) {
						const wasPosed = view.damage.hp !== undefined && view.model.root.visible;
						if (view.damage.hp !== undefined && hp < view.damage.hp) {
							view.damage.hitAt = time;
							if (!response || response.lastImpact <= (view.damage.sampledAt ?? -Infinity)) view.damage.genericHitAt = time;
						}
						view.damage.hp = hp;
						view.damage.sampledAt = time;
						const elevation = groundHeight(terrain, position) + heightAboveGround;
						place(id, position, elevation);
						setVisibility(id, view, visible);
						if (hp > 0 || (!wasPosed && !view.fall)) view.model.pose(gait, heading, {
							hit: Math.max(0, 1 - (time - (view.damage.genericHitAt ?? -Infinity)) / 0.16),
							recoil: weaponRecoil(loadout, 'energy', undefined, build), heat, time, ...(response ? { response } : {}),
							...(!view.kind ? { equippedSlots: loadout.map(function (mount, index) { return mount.slot ?? index; }) } : {}),
							...(authoredPose ? { authoredPose } : {}),
							...(mountDirections ? { mountDirections } : {}),
							...(siloDeployment !== undefined ? { siloDeployment } : {}),
							...(terrain?.elevation || terrain?.heightAt ? { terrain } : {}), ...(target ? { target: { ...target, elevation: target.elevation - elevation } } : {}),
							...(terrain?.elevation && manualAim && !target ? { aimSlope: groundAimSlope(terrain, position, manualAim, elevation) } : {}),
						});
						if (hp <= 0 && visible) poseFallen(view, position, gait.body.angle, terrain, defeatedAt, time + defeatElapsed);
					},
					poseWrecks: function (state, time, terrain, finish) {
						const detailed = new Set<Wreck>();
						const rigs = world.getEntitiesWithQuery(['wreck', 'combatOrder']).filter(function (entity) { return entity.components.wreck.rig; })
							.sort(function (a, b) { return b.components.combatOrder - a.components.combatOrder; });
						for (const [index, { id, components: { wreck } }] of rigs.entries()) {
							const rig = wreck.rig;
							if (!rig) continue;
							const existing = world.getComponent(id, 'mechView');
							// Keep recent bodies recognizable without retaining a full articulated
							// model for every kill in a long sortie. Always finish a fall.
							if (index >= 6 && time - rig.defeatedAt >= RIG_DEFEAT_SECONDS) {
								if (existing) releaseView(id);
								continue;
							}
							if (!pointInSquadSight(state, wreck)) {
								if (existing) setVisibility(id, existing, false);
								continue;
							}
							const view = existing ?? ensure(id, rig.frame ? undefined : wreck.kind, rig.commander, rig.frame, finish);
							if (!view.fall) {
								place(id, wreck, groundHeight(terrain, wreck));
								if (!existing || !view.model.root.visible) {
									const gait = createGait({ ...wreck, angle: rig.hullAngle }, rig.frame ? getFrame(rig.frame).size : mechScale(wreck.kind), rig.frame ? FRAME_RIGS[rig.frame] : undefined);
									view.model.pose(gait, wreck.angle, { recoil: 0, hit: 0, heat: 0, time: rig.defeatedAt, equippedSlots: rig.equippedSlots, ...(terrain ? { terrain } : {}) });
								}
							}
							setVisibility(id, view, true);
							poseFallen(view, wreck, rig.hullAngle, terrain, rig.defeatedAt, time);
							if (view.fall) detailed.add(wreck);
						}
						const fallenShadows = world.getEntitiesWithQuery(['mechView']).flatMap(function ({ components: { mechView } }) { return mechView.fall && mechView.model.root.visible ? [mechView.fall.pose.shadow] : []; });
						return { rigWrecks: detailed, fallenShadows };
					},
					scale: function (id, scale) {
						const transform = world.getComponent(id, 'localTransform3D');
						if (!transform) return;
						transform.sx = transform.sy = transform.sz = scale;
						world.markChanged(id, 'localTransform3D');
					},
				};
				onCleanup(function () { views = undefined; overlay = undefined; });
			});
		// The application disposes its shared world first, releasing mechView models
		// and renderer listeners. Supplied Three.js objects remain adapter-owned.
		const dispose = function () {
			if (disposed) return; disposed = true;
			views = undefined; combat = undefined; overlay = undefined;
			disposeAllocated();
		};
		const alignView = function (state: CombatStateView, viewHeight: number, focus: Point, fogZoom = zoom) {
			const depthOffset = alignCamera(camera, width, viewHeight, state, zoom, focus);
			fog.near = fogStart + depthOffset;
			// Spread the haze over the longer visible ground span at wide zoom.
			fog.far = fog.near + fogSpan * Math.max(1, DEFAULT_COMBAT_ZOOM / fogZoom);
		};
		const resize = function (state: CombatStateView, nextWidth: number, nextHeight: number) {
			width = nextWidth; height = nextHeight;
			cameraTerrain = state.mission?.map.terrain;
			if (disposed || width <= 0 || height <= 0) return;
			const dpr = Math.min(devicePixelRatio, 2);
			if (renderer.getPixelRatio() !== dpr || canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
				renderer.setPixelRatio(dpr); renderer.setSize(width, height, false);
			}
			if (labels.width !== canvas.width || labels.height !== canvas.height) { labels.width = canvas.width; labels.height = canvas.height; }
			camera.clearViewOffset(); camera.zoom = 1; alignCamera(centeredCamera, width, height, state, zoom);
			const focus = cameraOffset.x === 0 && cameraOffset.y === 0 ? state.player
				: toGround({ x: width * (0.5 + cameraOffset.x), y: height * (0.52 + cameraOffset.y) }, centeredCamera, width, height, cameraTerrain) ?? state.player;
			alignView(state, height, focus);
			if (weaponKick?.state !== state || weaponKick.time !== state.time) weaponKick = { state, time: state.time, offset: weaponCameraKick(state.effects, state.player, state.time) };
			const gain = Math.min(1.6, width / 700);
			const x = weaponKick.offset.x * gain + Math.sin(state.time * 79) * state.shake;
			const y = weaponKick.offset.y * gain + Math.cos(state.time * 91) * state.shake;
			if (Math.abs(x) + Math.abs(y) > 0.015) camera.setViewOffset(width, height, -x, -y, width, height);
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		};
		const updateCamera = function (state: CombatStateView, pointer: Point | undefined, obstructions: readonly ScreenRect[], dt: number, tracked?: Point) {
			const terrain = state.mission?.map.terrain;
			// Keep the B-17's three practice targets clear of the zoom button
			// and the instruction strip when tracking on a small playfield.
			const maxZoom = state.mission?.contract.id === 'intro-acceptance'
				? Math.min(DEFAULT_COMBAT_ZOOM, width / 500, height / 500) : DEFAULT_COMBAT_ZOOM;
			const view = tracked && width > 0 && height > 0 ? engagementView(width, height, viewScale(width, height),
				{ x: tracked.x - state.player.x, y: tracked.y - state.player.y }, groundHeight(terrain, tracked) - groundHeight(terrain, state.player), maxZoom) : undefined;
			if (!manualZoom) targetZoom = view?.zoom ?? DEFAULT_COMBAT_ZOOM;
			if (zoom !== targetZoom) {
				zoom += (targetZoom - zoom) * -Math.expm1(-dt / (manualZoom ? zoomResponseSeconds : .28));
				if (Math.abs(targetZoom - zoom) < zoomSettleThreshold) zoom = targetZoom;
			}
			const elapsed = cameraSample ? state.time - cameraSample.time : 0;
			const distance = cameraSample ? Math.hypot(state.player.x - cameraSample.position.x, state.player.y - cameraSample.position.y) : 0;
			const frame = getFrame(state.frame);
			if (!cameraSample || cameraSample.state !== state || elapsed < 0 || distance > frame.speed * Math.max(0, elapsed) + 80) {
				cameraOffset = { x: 0, y: 0 };
			} else if (elapsed > 0) {
				const velocity = { x: (state.player.x - cameraSample.position.x) / elapsed, y: (state.player.y - cameraSample.position.y) / elapsed };
				cameraOffset = smoothCameraOffset(cameraOffset, view?.offset ?? cameraLookAhead({ width, height, velocity, maxSpeed: frame.speed, turret: state.player.turret, pointer, zoom }), elapsed);
			}
			cameraSample = { state, time: state.time, position: { x: state.player.x, y: state.player.y } };
			const clearance = viewScale(width, height) * zoom * frame.size;
			cameraOffset = constrainCameraOffset(cameraOffset, width, height, { x: 55 * clearance, y: 100 * clearance }, obstructions);
			resize(state, width, height);
		};
		return {
			plugin, rendererGroup,
			footfall: objects.footfall,
			updateCamera,
			bind: function (entities: CombatEntities) { combat = entities; },
			resize,
			// Accumulate inputs from the intended zoom, even mid-transition.
			zoomWithWheel: function (event: Pick<WheelEvent, 'deltaY' | 'deltaMode'>) {
				const next = zoomForWheel(manualZoom ? targetZoom : zoom, event, height);
				if (Number.isFinite(next)) { targetZoom = next; manualZoom = true; }
			},
			cycleZoom: function () { targetZoom = zoomForController(targetZoom); manualZoom = true; },
			getZoom: function () { return zoom; },
			setZoom,
			resetZoom: function () { setZoom(DEFAULT_COMBAT_ZOOM); manualZoom = false; },
			createJumpDeparture: function (origin: PlanetDefinition, aboard: readonly OwnedTransport[]) {
				const shot = createAfterburn(origin, aboard);
				return { render: function (seconds: number) { shot.render(renderer, seconds, width, height); }, dispose: shot.dispose };
			},
			setSortieTransports: function (state: CombatStateView, transports: LaunchTransports) { complements.set(state, transports); },
			setLaunchTime: function (seconds: number | undefined, dockHeight = 0) {
				if (launchTime !== undefined && (seconds === undefined || seconds < launchTime)) releaseLaunch();
				launchTime = seconds;
				launchDockHeight = dockHeight;
			},
			toGround: function (point: Point) { return toGround(point, camera, width, height, cameraTerrain); },
			reticleRay: function (point: Point) { return reticleRay(point, camera, width, height, cameraTerrain); },
			outsideView: function (point: Point, elevation: number) {
				const ground = toScreen(point, camera, width, height, groundHeight(cameraTerrain, point));
				// Cover the whole model and its ground shadow, including rotor tips.
				const scale = height * camera.zoom / (camera.top - camera.bottom);
				const margin = 80 * scale;
				return ground.x < -margin || ground.x > width + margin
					|| ground.y < -margin || ground.y > height + margin + elevation * scale;
			},
			toScreen: function (point: Point, heightAboveGround = 0) { return toScreen(point, camera, width, height, groundHeight(cameraTerrain, point) + heightAboveGround); },
			canCompareKestrel: function () { return (ink ??= createSolidInk(renderer)).available && !!getMechAssetBinding('kestrel'); },
			canBakeYard: objects.canBakeTerrain,
			resetTerrainBake: function () {
				objects.resetTerrainBake();
				battlefieldFog.invalidateTerrain();
			},
			setKestrelComparison: function (state: CombatStateView | undefined, enabled: boolean, lighter: boolean, bakedYard: boolean) {
				comparison = state?.frame === 'kestrel' ? { state, enabled, lighter, bakedYard } : undefined;
			},
			setSkin: function (id: LiveryPresetId) { playerSkin = getLiveryPreset(id).finish; },
			prepare: function (state: CombatStateView, aim: AimPoint, gaits: Gaits, attract = false, obstructions: readonly ScreenRect[] = [], couchMode = false, hangar = false, defeatElapsed = 0, pickupElapsed?: number, showIndicatorInfo = false) {
				if (disposed || !views || !combat || width <= 0 || height <= 0) { overlay = undefined; return; }
				if (launchOwner && launchOwner !== state) releaseLaunch();
				if (launchTime !== undefined && launchOwner !== state) {
					stacks.preload(state.frame);
					for (const mate of state.squadmates) stacks.preload(mate.frameId);
					for (const enemy of state.enemies) if (enemy.catalog) stacks.preload(enemy.catalog.frameId);
				}
				if (pickup && (pickup.owner !== state || pickupElapsed === undefined)) releasePickup();
				if (launchTime !== undefined && state.mission) {
					launchOwner = state;
					const transports = complements.get(state) ?? simulationTransports;
					launchPlan ??= planInsertion(state, state.mission.map, transports.assigned);
					if (launchTime < LAUNCH_TIMING.approach) {
						const lead = launchPlan[0];
						if (!lead) throw new Error('Missing launch transport');
						flight ??= createLaunchFlight(lead.plan.berths, transports);
						flight.embark(state, playerSkin);
						overlay = undefined;
						return;
					}
					if (flight) { flight.dispose(); flight = undefined; }
					surface ??= createFleetLanding(scene, state, state.mission.map, launchPlan, stacks);
				}
				if (pickupElapsed !== undefined && state.mission) pickup ??= { owner: state, view: createSurfacePickup(scene, state, state.mission.map, state.mission.contract.id === 'intro-escape' ? escapeShuttle : complements.get(state)?.assigned, stacks) };
				const extraction = pickupElapsed === undefined ? undefined : pickup?.view.update(pickupElapsed, width, height);
				const landing = extraction ?? (launchTime !== undefined ? surface?.update(launchTime, width, height) : undefined);
				if (comparison && comparison.state !== state) comparison = undefined;
				const b17Pilot = complements.get(state)?.b17Pilot;
				const trial = state.mission?.contract.id === 'intro-acceptance';
				const playerId = combat.entityForPlayer();
				const player = playerId === undefined ? undefined : views.ensure(playerId, undefined, false, state.frame, comparison?.enabled ? 'accord' : trial || b17Pilot === 'player' ? B17_PAINT : playerSkin);
				const offline = state.player.overheated;
				const lightsOn = state.player.headlightsOn && !offline && state.player.hp > 0 && !attract && !hangar && launchTime === undefined && !pickup;
				if (player) {
					player.headlights ??= createRigHeadlights(player.model.root, state.frame);
					player.headlights.setEnabled(lightsOn);
				}
				const map = state.mission?.map;
				const nextLighting = missionLighting(map?.timeOfDay);
				if (biome !== map?.biome || lighting !== nextLighting) {
					biome = map?.biome; lighting = nextLighting;
					const palette = biome ? SURFACE_PALETTES[biome] : undefined;
					scene.background = new Color(lighting.sky ?? palette?.sky ?? '#142329');
					fog.color.set(lighting.haze ?? palette?.haze ?? '#1c3035');
					sun.color.set(lighting.sun ?? palette?.light ?? '#ffd9a0');
					sun.intensity = lighting.key; fill.intensity = lighting.fill;
					hemisphere.color.set(lighting.hemisphere); hemisphere.intensity = lighting.ambient;
				}
				if (state !== previousState || state.time < previousStateTime) {
					stacks.reset();
					if (!state.mission || state.mission.warzone || state.mission.contract.kind === 'defend') stacks.prepareDropship();
					if (player) player.damage = {};
					relayHp = undefined; relayHitAt = -10;
				}
				if (relayHp !== undefined && state.relay < relayHp) relayHitAt = state.time;
				relayHp = state.relay;
				previousState = state; previousStateTime = state.time;
				if (attract || hangar || landing) cameraOffset = { x: 0, y: 0 };
				resize(state, width, height);
				const terrain = state.mission?.map.terrain;
				const playerGround = groundHeight(terrain, state.player);
				fill.position.set(state.player.x + 700, playerGround + 450, state.player.y + 600); fill.target.position.set(state.player.x, playerGround + 50, state.player.y);
				if (landing) {
					const viewHeight = Math.max(1, height - launchDockHeight * landing.dockBlend);
					alignView(state, viewHeight, landing.focus, DEFAULT_COMBAT_ZOOM);
					camera.zoom = landing.zoom;
					if (viewHeight < height) camera.setViewOffset(width, viewHeight, 0, 0, width, height);
					else camera.updateProjectionMatrix();
				} else if (hangar) {
					camera.zoom = 1.65;
					camera.setViewOffset(width, height, width > 700 ? -width * 0.29 : -width * 0.16, width > 700 ? -height * 0.11 : height * 0.27, width, height);
					camera.updateProjectionMatrix();
				} else if (attract && width > 700) {
					camera.zoom = 1.65;
					camera.setViewOffset(width, height, -width * 0.2, -height * 0.11, width, height);
					camera.updateProjectionMatrix();
				}
				const responses = sampleMechResponses(state);
				const laserMounts = new Map<number | string | undefined, Map<number, Readonly<SpatialPoint>>>();
				for (const beam of laserAimSources(state)) {
					if (!beam.aim) continue;
					const actor = beam.owner ?? beam.squadmateId;
					const mounts = laserMounts.get(actor) ?? new Map<number, Readonly<SpatialPoint>>();
					mounts.set(beam.slot, beam.aim.direction);
					laserMounts.set(actor, mounts);
				}
				if (player && playerId !== undefined) {
					const arrival = landing?.poses[0];
					const aiming = !attract && !hangar && !landing && !offline;
					const heading = arrival?.gait.body.angle ?? (attract ? Math.PI / 4 - 0.22 : state.player.turret);
					const gait = arrival?.gait ?? (attract ? createGait({ ...state.player, angle: Math.PI / 4 + 0.15 }, getFrame(state.frame).size, FRAME_RIGS[state.frame]) : gaits.player);
					views.pose(playerId, player, gait, heading, state.player.hp, state.time, {
						loadout: state.loadout, build: state.player.build, heat: state.player.heat, response: responses.get(0), authoredPose: arrival ? arrival.authored : state.authoredPose, defeatElapsed,
						terrain: arrival?.surface ?? terrain, position: arrival?.position, heightAboveGround: arrival?.elevation ?? 0, visible: landing?.visible ?? true,
						target: aiming ? playerAimPoint(state, aim) : undefined,
						mountDirections: aiming ? laserMounts.get(undefined) : undefined,
						manualAim: aiming ? aim : undefined,
					});
					views.scale(playerId, hangar ? Math.min(width > 700 ? 1.55 : 0.9, height / (width > 700 ? 520 : 900)) : attract && width > 700 ? 1.55 : 1);
				}
				const squadmateLabelHeights = new Map<string, number>();
				for (const [index, mate] of state.squadmates.entries()) {
					const id = combat.entityForSquadmate(mate.pilotId);
					if (id === undefined) continue;
					const view = views.ensure(id, undefined, false, mate.frameId, b17Pilot && b17Pilot === mate.pilotId ? B17_PAINT : playerSkin);
					const arrival = landing?.poses[index + 1];
					const gait = arrival?.gait ?? gaits.squadmates.get(mate.pilotId) ?? createGait(mate, getFrame(mate.frameId).size, FRAME_RIGS[mate.frameId]);
					views.pose(id, view, gait, arrival?.gait.body.angle ?? mate.turret, mate.hp, state.time, {
						loadout: mate.loadout, build: mate.build, heat: mate.heat, response: responses.get(mate.pilotId), authoredPose: arrival ? arrival.authored : mate.authoredPose, defeatElapsed,
						defeatedAt: mate.defeatedAt ?? state.time - RIG_DEFEAT_SECONDS,
						terrain: arrival?.surface ?? terrain, position: arrival?.position, heightAboveGround: arrival?.elevation ?? 0, visible: !arrival || (landing?.visible ?? true),
						target: !landing && !mate.overheated && mate.hp > 0 ? squadmateAimPoint(state, mate) : undefined,
						mountDirections: landing ? undefined : laserMounts.get(mate.pilotId),
					});
					squadmateLabelHeights.set(mate.pilotId, (view.fall?.pose.labelHeight ?? view.model.labelHeight) + 12);
				}
				const enemyLabelHeights = new Map<number, number>();
				const chargingMuzzles = state.mission?.contract.duel ? new Map<number, readonly Vector3[]>() : undefined;
				if (player && state.player.windup) chargingMuzzles?.set(0, player.model.muzzles);
				const opponentFinish = missionMechFinish(state.mission?.contract);
				for (const { id, components: { enemy } } of views.enemies()) {
					// Brood have articulated world models independent of the vehicle views.
					if (enemy.brood || !enemySpotted(state, enemy)) {
						if (enemy.catalog) stacks.preload(enemy.catalog.frameId);
						views.hide(id); continue;
					}
					const view = views.ensure(id, enemy.catalog ? undefined : enemy.kind, Boolean(enemy.commander), enemy.catalog?.frameId ?? 'warden', state.mission?.meridian?.b17Id === enemy.id ? B17_PAINT : opponentFinish,
						enemy.entry ? fieldClippingPlanes(state.mission?.map ?? ARENA) : undefined, enemy.kind === 'silo-turret' ? enemy.loadout?.[0]?.weapon : undefined);
					const gait = gaits.enemies.get(enemy.id) ?? createEnemyGait(enemy);
					views.pose(id, view, gait, enemy.angle, enemy.hp, state.time, {
						terrain, loadout: enemy.loadout ?? [], build: enemy.build, heat: enemy.reactor?.heat ?? 0, response: responses.get(enemy.id), authoredPose: enemy.catalog?.authoredPose,
						...(enemy.silo ? { siloDeployment: enemy.silo.deployment } : {}),
						target: enemy.reactor?.overheated && isEnemyMech(enemy) ? undefined : enemyAimPoint(state, enemy), mountDirections: laserMounts.get(enemy.id),
					});
					if (enemy.catalog || isFixedEmplacement(enemy.kind) || isVehicleKind(enemy.kind)) enemyLabelHeights.set(enemy.id, view.model.labelHeight + 16);
					if (enemy.windup) chargingMuzzles?.set(enemy.id, view.model.muzzles);
				}
				const worldAnchor = function (anchor: Vector3) { return new Vector3(anchor.x + state.player.x, anchor.y + playerGround, anchor.z + state.player.y); };
				// The simulation clock starts at touchdown handoff. Run surface scenery
				// up to that phase during the approach while gameplay is still frozen.
				const sceneryTime = launchTime === undefined ? state.time : launchTime - LAUNCH_TIMING.end;
				const allyShadows = landing && [state.player, ...state.squadmates].map(function (actor, index) {
					const pose = landing.poses[index];
					if (!pose) return extraction ? actor : undefined;
					return landing.visible && pose.elevation < 3 ? pose.position : undefined;
				});
				objects.update(state, {
					muzzles: player?.model.muzzles.map(worldAnchor) ?? [], exhaust: player?.model.exhaust ? worldAnchor(player.model.exhaust) : undefined,
					...views.poseWrecks(state, state.time + defeatElapsed, terrain, opponentFinish), defeatElapsed,
					...(pickupElapsed === undefined ? {} : { pickupElapsed }),
				}, allyShadows, sceneryTime);
				firingArc.update(state, Boolean(player) && state.player.hp > 0 && !attract && !hangar && !landing);
				assistCone.update(state, firingArc.mesh.visible && !offline ? coneBearing(state.player, aim) : undefined);
				driveVectors.update(state, showIndicatorInfo && Boolean(player) && state.player.hp > 0 && !attract && !hangar && launchTime === undefined && !pickup);
				barrel.visible = !offline && state.player.hp > 0 && !attract && !landing;
				reticle.visible = barrel.visible && !('elevation' in aim);
				reticle.position.set(aim.x, groundHeight(terrain, aim) + .25, aim.y);
				barrel.position.set(state.player.x, playerGround + .25, state.player.y);
				barrel.rotation.y = -state.player.turret;
				drapeGroundGeometry(reticleGeometry, terrain, aim);
				drapeGroundGeometry(barrelGeometry, terrain, state.player, state.player.turret);
				overlay = { state, aim, gaits, obstructions, couchMode, player, emitters: lightsOn ? player?.headlights?.emitters : undefined, enemyLabelHeights, squadmateLabelHeights, chargingMuzzles };
			},
			drawOverlay: function (showIndicatorInfo: boolean) {
				if (launchTime !== undefined || pickup) {
					ctx.clearRect(0, 0, width, height);
					const opacity = launchTime === undefined ? 0 : launchFade(launchTime);
					if (opacity > 0) {
						ctx.save();
						ctx.fillStyle = '#060a10';
						ctx.globalAlpha = opacity;
						ctx.fillRect(0, 0, width, height);
						ctx.restore();
					}
					return;
				}
				if (disposed || !overlay || width <= 0 || height <= 0) return;
				const { state, aim, gaits, obstructions, couchMode, player, enemyLabelHeights, squadmateLabelHeights } = overlay;
				if (state.player.hp <= 0) { ctx.clearRect(0, 0, width, height); return; }
				drawOverlay(ctx, width, height, state, aim, { radar, gaits, camera, obstructions, couchMode, enemyLabelHeights, squadmateLabelHeights, showIndicatorInfo,
					chargingMuzzles: overlay.chargingMuzzles,
					armorHit: Math.max(0, 1 - (state.time - (player?.damage.hitAt ?? -10)) / 0.9),
					...(player && getFrame(state.frame).chassisId !== 'warden' ? { armorHitHeight: player.model.labelHeight + 20 } : {}),
					relayHit: Math.max(0, 1 - (state.time - relayHitAt) / 1.6) });
			},
			diagnostics: function () { return { calls: renderer.info.render.calls, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }; },
			dispose,
		};
	} catch (error: unknown) {
		try { disposeAllocated(); }
		catch (cleanupError: unknown) { throw new AggregateError([error, cleanupError], 'Presentation initialization failed', { cause: cleanupError }); }
		throw error;
	}
};

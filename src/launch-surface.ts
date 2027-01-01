import { Group, IcosahedronGeometry, InstancedMesh, MeshBasicMaterial, Object3D, type Scene } from 'three';
import type { WeaponMount } from './arsenal';
import { missionPickup, type MissionMap } from './campaign-types';
import { RIG_RADIUS } from './combat-spatial';
import { terrainPointClear, type FieldTerrain, type ObstacleField } from './field-terrain';
import { altitude, approachDescent, approachRun, flightClearanceFor, flightPosition, landingFootprint, landingSites, podLandingSites, supportRange, type LandingSite } from './landing-site';
import { groundHeight } from './terrain-elevation';
import { createDropshipShadow } from './dropship-shadow';
import { FRAME_RIGS } from './frame-rig';
import { getFrame, type FrameId } from './frames';
import { advanceGait, advanceGaitHeading, createGait, rampSurface, type GaitSurface, type WalkerGait } from './gait';
import type { AuthoredPoseContext } from './authored-pose';
import { getMechAssetBinding } from './mech-asset-registry';
import { SURFACE_PALETTES } from './mission-environment';
import { boardingLayouts, podBerthZ, TRANSPORT_HULLS, type LaunchBerth } from './launch-berths';
import { footprintOverlap, launchFootprint, posedFootprint } from './launch-footprint';
import { TRANSPORTS, type OwnedTransport, type TransportKind } from './transports';
import { createCompanyTransport, DROPSHIP_DECK, DROPSHIP_WIDTH } from './launch-ships';
import { LAUNCH_TIMING } from './launch-timing';
import { viewScale } from './projection-3d';
import { EXTRACTION_RADIUS } from './missions';
import { angleDelta, combatTargets, type CombatStateView, type Point } from './simulation';

const { touchdown, lift, end: handoff } = LAUNCH_TIMING;
const lastPose = handoff - .125;
const unit = function (x: number) { return Math.max(0, Math.min(1, x)); };
const between = function (time: number, start: number, end: number) { return unit((time - start) / (end - start)); };
const ease = function (x: number) { return x * x * (3 - 2 * x); };
const mix = function (a: number, b: number, t: number) { return a + (b - a) * t; };
const mixPoint = function (a: Point, b: Point, t: number): Point { return { x: mix(a.x, b.x, t), y: mix(a.y, b.y, t) }; };

const landingField = function (map: MissionMap, state: CombatStateView, reserves: ObstacleField['obstacles']): ObstacleField {
	const mission = state.mission;
	return { obstacles: [
		...(map.terrain?.obstacles ?? []), ...reserves,
		...combatTargets(state).map(function (target) { return landingFootprint(target.body, target.radius); }),
		...(mission?.captureSites ?? []).map(function (site) { return landingFootprint(site, 24); }),
		...(mission?.contract.kind === 'defend' ? [landingFootprint(map.objective, 68)] : []),
	] };
};

interface LandingRig {
	surface: GaitSurface;
	gait: WalkerGait;
	authored: AuthoredPoseContext | undefined;
	position: Point;
	elevation: number;
}

type Body = WalkerGait['body'];
type GroundPath = (time: number) => Body;

// The launch order sets an absolute time for each rig to clear the ramp. A rig
// in a forward berth can start walking early while still following the aft row.
const singleExit = touchdown + 3;
const rampStart = function (clear: number, berthZ: number) { return clear - (DROPSHIP_DECK.toe - berthZ) / 150; };
const rampTrack = function (site: LandingSite, berth: LaunchBerth, clear: number) {
	const start = rampStart(clear, berth.z);
	const toe = site.at(berth.x, DROPSHIP_DECK.toe);
	const at = function (t: number): Body {
		return { ...site.at(berth.x, mix(berth.z, DROPSHIP_DECK.toe, between(t, start, clear))), angle: site.heading };
	};
	return { start, clear, toe, at };
};

const groundTrack = function (map: MissionMap, site: LandingSite, ramp: ReturnType<typeof rampTrack>, goal: Body, bend: number, pace: number): GroundPath {
	const dx = goal.x - ramp.toe.x, dy = goal.y - ramp.toe.y;
	const span = Math.max(1, Math.hypot(dx, dy));
	const control = { x: (ramp.toe.x + goal.x) * .5 - dy * bend / span, y: (ramp.toe.y + goal.y) * .5 + dx * bend / span };
	// Walk off the ramp's lip before fanning out. A lateral slot must never
	// send a turning rig back through the passenger behind it.
	const forward = Math.max(0, DROPSHIP_DECK.toe + 50 - site.aftAt(control));
	control.x += forward * Math.cos(site.heading); control.y += forward * Math.sin(site.heading);
	// A quadratic stays inside the triangle formed by its two endpoints
	// and this control point, including between route clearance samples.
	control.x = Math.max(RIG_RADIUS, Math.min(map.width - RIG_RADIUS, control.x));
	control.y = Math.max(RIG_RADIUS, Math.min(map.height - RIG_RADIUS, control.y));
	// A rig parked beside the lip must still have time to clear the hatch
	// and turn back, even when its straight-line distance is nearly zero.
	const travel = Math.max(Math.hypot(span, bend), 2 * forward);
	const end = Math.min(handoff - 1, ramp.clear + travel / (134 * pace));
	const finalCourse = site.heading + angleDelta(site.heading, Math.atan2(goal.y - control.y, goal.x - control.x));
	const facing = finalCourse + angleDelta(finalCourse, goal.angle);
	// Finish turning while there is still room between the formation slots.
	const settle = .35 + Math.abs(facing - finalCourse) * .7;
	return function (time) {
		if (time <= ramp.clear) return ramp.at(time);
		const t = 1 - (1 - between(time, ramp.clear, end)) ** 1.5;
		const a = mixPoint(ramp.toe, control, t), b = mixPoint(control, goal, t);
		const course = Math.atan2(b.y - a.y, b.x - a.x);
		const heading = site.heading + angleDelta(site.heading, course) * ease(between(time, ramp.clear, ramp.clear + .3));
		return { ...mixPoint(a, b, t), angle: mix(heading, facing, ease(between(time, Math.max(ramp.clear + .2, end - settle), end + .2))) };
	};
};

interface LandingRoute {
	route: GroundPath;
	footprints: ReturnType<typeof posedFootprint>[];
	parked: ReturnType<typeof posedFootprint>;
	conflicts: Map<LandingRoute, number>;
	cost: number;
}

// Formation headings vary by mission. Plan the whole squad together: a path
// that is individually clear may cross a wingmate or park in front of it.
const rigPaths = function (map: MissionMap, site: LandingSite, terrain: ObstacleField, actors: readonly (Body & { shape: ReturnType<typeof launchFootprint> })[], berths: readonly LaunchBerth[], cache: Map<string, LandingRoute>, earlier: readonly GroundPath[]) {
	const times = Array.from({ length: 42 }, function (_, i) { return touchdown + 1.75 + i / 8; });
	// Two walkers following one another need room for a planted rear foot and
	// the next rig's forward stride. Opposite lanes can unload more closely.
	const otherPassengers = earlier.map(function (path) { return { parked: path(lastPose), steps: times.map(path) }; });
	const byLane = new Map<number, number>();
	const release: number[] = [];
	const firstExit = actors.length === 1 ? singleExit : touchdown + 2.45;
	let previous = firstExit - .63;
	for (const berth of [...berths].sort(function (a, b) { return a.exitOrder - b.exitOrder; })) {
		const last = byLane.get(berth.x) ?? -Infinity;
		previous = Math.max(previous + .63, last + .95);
		byLane.set(berth.x, previous); release.push(previous);
	}
	// A full squad can start up to a quarter-second earlier to keep the handoff on time.
	const advance = actors.length > 2 ? Math.max(0, Math.min(.25, previous - (firstExit + .63 * (actors.length - 1)))) : 0;
	const tracks = actors.map(function (actor, index) {
		const berth = berths[index];
		if (!berth) throw new Error('Missing deployment berth');
		const time = release[berth.exitOrder];
		if (time === undefined) throw new Error('Missing ramp release');
		const clear = time - advance;
		return { actor, ramp: rampTrack(site, berth, clear), key: [index, berth.x, berth.z, clear].join(',') };
	});
	const option = function ({ actor, ramp, key }: (typeof tracks)[number], bend: number, pace: number): LandingRoute {
		const id = [key, bend, pace].join(',');
		const cached = cache.get(id);
		if (cached) return cached;
		const route = groundTrack(map, site, ramp, actor, bend, pace), points = times.map(route);
		const blocked = points.filter(function (p, i) { return (times[i] ?? 0) >= ramp.clear && !terrainPointClear(terrain, p, 32); }).length;
		let angle = site.heading;
		const footprints = points.map(function (p) {
			angle = advanceGaitHeading(angle, p.angle, 1 / 8);
			return posedFootprint({ ...p, angle }, actor.shape);
		});
		const crossing = otherPassengers.reduce(function (sum, { parked, steps }) {
			// Don't force a detour to create more space than the actual
			// formation has at the start of boarding or the end of deployment.
			const spacing = Math.min(2 * (RIG_RADIUS + 12), Math.hypot(actor.x - parked.x, actor.y - parked.y));
			return sum + steps.reduce(function (cost, other, i) {
				const point = points[i];
				return point ? cost + Math.max(0, spacing - Math.hypot(point.x - other.x, point.y - other.y)) ** 2 : cost;
			}, 0);
		}, 0);
		const result = { route, footprints, parked: posedFootprint(actor, actor.shape), conflicts: new Map<LandingRoute, number>(),
			cost: crossing + 2 * Math.abs(bend) + Math.abs(pace - 1) * 14 + blocked * 32000 };
		cache.set(id, result);
		return result;
	};
	const clearance = function (a: LandingRoute, b: LandingRoute) {
		const cached = a.conflicts.get(b);
		if (cached !== undefined) return cached;
		const parked = footprintOverlap(a.parked, b.parked);
		const total = a.footprints.reduce(function (total, p, i) {
			const q = b.footprints[i];
			const depth = q ? Math.max(0, footprintOverlap(p, q) - parked) : 0;
			return total + depth * depth;
		}, 0);
		a.conflicts.set(b, total);
		return total;
	};
	const straight = tracks.map(function (track) { return option(track, 0, 1); });
	const directCost = straight.reduce(function (sum, route, i) {
		return sum + route.cost + straight.slice(0, i).reduce(function (cost, other) { return cost + clearance(route, other); }, 0);
	}, 0);
	const direct = { paths: straight.map(function (row) { return row.route; }), cost: directCost };
	const detour = function (limit: number) {
		let best = limit, bestPaths: GroundPath[] | undefined;
		const routes = tracks.map(function (track) {
			return [0, -16, 16, -35, 35, -70, 70, -150, 150, -240, 240, -345, 345].filter(function (bend) { return 2 * Math.abs(bend) < best; }).flatMap(function (bend) {
				return [1, 1.35, .78].map(function (pace) { return option(track, bend, pace); });
			}).filter(function ({ cost }) { return cost < best; });
		});
		const choose = function (row: number, cost: number, chosen: readonly LandingRoute[]) {
			const candidates = routes[row];
			if (!candidates) { best = cost; bestPaths = chosen.map(function (route) { return route.route; }); return; }
			for (const candidate of candidates) {
				let next = cost + candidate.cost;
				for (const previous of chosen) {
					if (next >= best) break;
					next += clearance(candidate, previous);
				}
				if (next < best) choose(row + 1, next, [...chosen, candidate]);
			}
		};
		choose(0, 0, []);
		return bestPaths ? { paths: bestPaths, cost: best } : undefined;
	};
	return { direct, detour };
};

const planSurfaceLanding = function (state: CombatStateView, map: MissionMap, roster: readonly SurfaceActor[], mode: 'insertion' | 'pickup', kind?: TransportKind, reserves: ObstacleField['obstacles'] = [], occupiedPads: readonly Point[] = [], earlier: readonly GroundPath[] = [], podSite?: LandingSite) {
	const terrain = landingField(map, state, reserves);
	const pickup = mode === 'pickup';
	const goal = function (body: Body, frame: FrameId, loadout: readonly WeaponMount[]) {
		return { x: body.x, y: body.y, angle: body.angle, shape: launchFootprint(frame, loadout) };
	};
	const actors = roster.map(function ({ body, frame, loadout }) {
		return goal({ ...body, angle: body.angle + (pickup ? Math.PI : 0) }, frame, loadout);
	});
	const chooseLayout = function (site: LandingSite, limit: number) {
		const toe = site.at(0, DROPSHIP_DECK.toe);
		const goals = actors.map(function (actor) {
			return { x: (actor.x - toe.x) * Math.sin(site.heading) - (actor.y - toe.y) * Math.cos(site.heading), z: site.aftAt(actor) };
		});
		const cache = new Map<string, LandingRoute>();
		const layouts = boardingLayouts(goals, kind).flatMap(function (berths) {
			const distance = berths.reduce(function (sum, berth, i) {
				const p = goals[i]; if (!p) throw new Error('Missing formation position');
				const lateral = Math.abs(p.x - berth.x);
				return sum + Math.hypot(lateral, p.z - DROPSHIP_DECK.toe) + .5 * lateral;
			}, 0);
			// A farther wingmate going first leaves the near station free to pass.
			const waiting = berths.reduce(function (cost, berth, i) {
				if (i === 0) return cost;
				const own = goals[i]; if (!own) throw new Error('Missing formation position');
				return cost + berths.reduce(function (extra, other, j) {
					const point = goals[j];
					return extra + (j > 0 && point && other.exitOrder < berth.exitOrder ? Math.max(0, own.z - point.z) * .5 : 0);
				}, 0);
			}, 0);
			if (distance + waiting >= limit) return [];
			const routes = rigPaths(map, site, terrain, actors, berths, cache, earlier);
			return [{ berths, routes, distance: distance + waiting, cost: routes.direct.cost + distance + waiting }];
		});
		if (layouts.length === 0) return undefined;
		const direct = layouts.reduce(function (a, b) { return a.cost <= b.cost ? a : b; });
		let best = { berths: direct.berths, paths: direct.routes.direct.paths, cost: direct.cost };
		for (const layout of layouts) {
			const allowance = Math.min(limit, best.cost) - layout.distance;
			if (allowance <= 0 || layout.routes.direct.cost === 0) continue;
			const detour = layout.routes.detour(allowance);
			if (detour) best = { berths: layout.berths, paths: detour.paths, cost: layout.distance + detour.cost };
		}
		const sin = Math.sin(site.heading), cos = Math.cos(site.heading);
		const sideways = function (p: Point) { return (p.x - toe.x) * sin - (p.y - toe.y) * cos; };
		const backtrack = best.paths.reduce(function (sum, path) {
			const start = sideways(path(touchdown + 1));
			let last = start, travel = 0;
			for (let t = touchdown + 1.125; t <= lastPose; t += .125) {
				const at = sideways(path(t)); travel += Math.abs(at - last); last = at;
			}
			return sum + travel - Math.abs(last - start);
		}, 0);
		return { ...best, site, backtrack, score: best.cost + 2 * backtrack };
	};
	const sites = podSite ? [podSite].values() : landingSites(map, terrain, actors, state.player.angle,
		flightClearanceFor(map.biome, map.terrain?.obstacles ?? []), map.terrain, pickup, occupiedPads);
	const first = sites.next();
	if (first.done) throw new Error('Missing landing site');
	let best = chooseLayout(first.value, Infinity);
	if (!best) throw new Error('Missing deployment plan');
	// Try other clear touchdown points if a rig would need to double back.
	// Bound the extra work up front, before the first frame of the sequence.
	for (let i = 0; i < 8 && !pickup && best.backtrack > 6; i++) {
		const next = sites.next(); if (next.done) break;
		const candidate = chooseLayout(next.value, best.score);
		if (candidate && candidate.score < best.score) best = candidate;
	}
	const { site } = best;
	// Keep the ramp planted until the trailing rig, including its back foot and
	// outboard equipment, has walked beyond the lip.
	let closeAt = lift - .125;
	const clearOfRamp = function (path: GroundPath, index: number) {
		const actor = actors[index]; if (!actor) throw new Error('Missing deployment rig');
		return site.aftAt(path(closeAt)) > DROPSHIP_DECK.toe + actor.shape.radius + 12;
	};
	while (closeAt < lastPose && !best.paths.every(clearOfRamp)) closeAt += .125;
	return { site, berths: best.berths, paths: best.paths, closeAt };
};

interface SurfaceActor {
	body: Body;
	frame: FrameId;
	loadout: readonly WeaponMount[];
}
const playerActor = function (state: CombatStateView): SurfaceActor {
	return { body: state.player, frame: state.frame, loadout: state.loadout };
};
const wingActor = function (mate: CombatStateView['squadmates'][number]): SurfaceActor {
	return { body: mate, frame: mate.frameId, loadout: mate.loadout };
};
export const planLaunchLanding = function (state: CombatStateView, map: MissionMap) {
	return planSurfaceLanding(state, map, [playerActor(state), ...state.squadmates.map(wingActor)], 'insertion');
};

// Advance foot contacts on the same fixed clock as gameplay.
// Each sole still takes the grade of the ramp.
const rigTrack = function (site: LandingSite, frameId: FrameId, bodyAt: GroundPath, terrain: FieldTerrain | undefined, ship: ReturnType<typeof createSurfaceShip>, start: number = touchdown) {
	const frame = getFrame(frameId), rig = FRAME_RIGS[frameId];
	const advancePose = getMechAssetBinding(frameId)?.advancePose;
	const heightAt = function (at: Point) {
		const aft = site.aftAt(at);
		if (aft >= DROPSHIP_DECK.toe) return groundHeight(terrain, at);
		const down = between(aft, DROPSHIP_DECK.hinge, DROPSHIP_DECK.toe);
		return ship.padHeight + mix(DROPSHIP_DECK.height, -ship.rampDrop, down);
	};
	const surface = rampSurface(terrain, heightAt);
	let tick = 0;
	let gait = createGait(bodyAt(start), frame.size, rig);
	let authored = advancePose?.(undefined, gait.body, 0, surface);
	return function (time: number): LandingRig {
		const until = Math.floor((time - start) * 60 + 1e-8);
		while (tick < until) {
			tick++;
			const body = bodyAt(start + tick / 60);
			authored = advancePose?.(authored, body, tick / 60, surface);
			gait = authored?.gait ?? advanceGait(gait, body, 1 / 60, frame.size, frame.stride, rig);
		}
		// Advance the root and its planted contacts on the same tick, even
		// when a render frame falls between two samples of the path.
		const position = gait.body;
		return { gait, authored, surface, position, elevation: heightAt(position) - groundHeight(terrain, position) };
	};
};

const createSurfaceShip = function (scene: Scene, map: MissionMap, site: LandingSite, name: string, kind?: TransportKind) {
	const ship = createCompanyTransport(kind);
	const vertical = kind === 'pod';
	const root = new Group(); root.name = name; scene.add(root); root.add(ship.root);
	ship.root.rotation.y = Math.PI / 2 - site.heading;
	const shadow = createDropshipShadow(ship.root.rotation.y, kind); root.add(shadow.root);
	const dustShape = new IcosahedronGeometry(1, 0);
	const dustPaint = new MeshBasicMaterial({ color: SURFACE_PALETTES[map.biome].dust, transparent: true, opacity: .38, depthWrite: false });
	const dust = new InstancedMesh(dustShape, dustPaint, 16); dust.frustumCulled = false; root.add(dust);
	const puff = new Object3D();
	const padHeight = supportRange(map.terrain, site, 0, vertical).high;
	// Drop pods can touch down on an ungraded shoulder. Extend the hatch
	// to the actual lip height and walk the same incline in both directions.
	const rampDrop = vertical ? padHeight - groundHeight(map.terrain, site.at(0, DROPSHIP_DECK.toe)) : 0;
	const normalClose = lift - .125;
	const rampAt = function (shipTime: number) {
		return ease(between(shipTime, touchdown + .125, touchdown + 1.125)) * (1 - ease(between(shipTime, normalClose, lift + .625)));
	};
	const update = function (shipTime: number) {
		const flight = flightPosition(shipTime);
		// The capsule spends the approach and departure run on the vertical
		// axis, braking at the same touchdown cue as the horizontal craft.
		const airborne = vertical ? flight.height + Math.abs(flight.aft) : flight.height;
		const approach = shipTime < touchdown;
		const liftPose = between(shipTime, lift, handoff);
		const clearHeight = site.flight.clearHeight;
		const climb = ease(between(airborne, clearHeight, Math.max(clearHeight + 1, altitude(handoff))));
		const travelScale = approach ? site.flight.arrival : mix(site.flight.departure, 1, climb);
		const aft = vertical ? 0 : flight.aft * travelScale, travel = site.at(0, aft);
		const flightGround = aft === 0 ? padHeight : Math.max(padHeight, supportRange(map.terrain, site, aft).high);
		ship.root.position.set(travel.x, flightGround + airborne, travel.y);
		ship.root.rotation.z = vertical ? 0 : -liftPose * Math.PI / 18;
		ship.setRamp(rampAt(shipTime), rampDrop);
		ship.setThrust(.14 + .86 * Math.max(1 - ease(between(shipTime, touchdown + .25, touchdown + 1)), ease(between(shipTime, lift - .5, lift + 1))));
		shadow.update(map.terrain, travel, airborne);
		const wash = shipTime < touchdown + 3 ? between(shipTime, touchdown + .125, touchdown + 1.5) : between(shipTime, normalClose, handoff - 1);
		dust.visible = wash > 0 && wash < 1;
		if (dust.visible) {
			dustPaint.opacity = .44 * (1 - wash);
			for (let i = 0; i < dust.count; i++) {
				const a = i * 2.4, radius = 82 + wash * (124 + i % 4 * 19);
				const p = site.at(Math.cos(a) * radius, Math.sin(a) * radius + (vertical ? podBerthZ : i % 2 ? -35 : 55));
				puff.position.set(p.x, groundHeight(map.terrain, p) + 5 + Math.sin(wash * Math.PI) * (6 + i % 5 * 3), p.y);
				puff.scale.set(19 + wash * 30, 5 + wash * 9, 12 + wash * 22); puff.rotation.y = a; puff.updateMatrix(); dust.setMatrixAt(i, puff.matrix);
			}
			dust.instanceMatrix.needsUpdate = true;
		}
		return { flightGround, airborne, travel, bank: ship.root.rotation.z };
	};
	return { update, padHeight, rampDrop, dispose: function () {
		root.removeFromParent(); ship.dispose(); dust.dispose(); dustShape.dispose(); dustPaint.dispose(); shadow.dispose(); root.clear();
	} };
};

export const createSurfaceLanding = function (scene: Scene, state: CombatStateView, map: MissionMap, { site, paths, closeAt } = planLaunchLanding(state, map), roster = [playerActor(state), ...state.squadmates.map(wingActor)], kind?: TransportKind) {
	const ship = createSurfaceShip(scene, map, site, 'mission-landing', kind);
	const { padHeight } = ship;
	const tracks = roster.map(function ({ frame }, index) {
		const path = paths[index];
		if (!path) throw new Error('Missing deployment berth');
		return rigTrack(site, frame, path, map.terrain, ship);
	});
	const vertical = kind === 'pod';
	const center = site.at(0, vertical ? podBerthZ : 0), rear = site.at(0, 170);
	const arrivalRun = vertical ? 0 : approachRun * site.flight.arrival;
	const midpoint = vertical ? center : site.at(0, arrivalRun / 2);
	// Aim the wide shot at the hull halfway along the flight path, above the ground.
	const hullCenter = altitude(touchdown) + approachDescent / 2 + (vertical ? approachRun / 2 + 130 : 100);
	const approachFocus = { x: midpoint.x - hullCenter, y: midpoint.y - hullCenter };
	const rampHeight = vertical ? 118 : 90;
	const rampFocus = { x: rear.x - rampHeight, y: rear.y - rampHeight };
	const liftoffFocus = mixPoint({ x: center.x - 60, y: center.y - 60 }, state.player, .45);
	const normalClose = lift - .125;
	const shipTimeAt = function (time: number) {
		return time <= closeAt ? Math.min(time, normalClose) : mix(normalClose, handoff, between(time, closeAt, handoff));
	};
	const update = function (time: number, w: number, h: number) {
		const { flightGround } = ship.update(shipTimeAt(time));
		const approach = time < touchdown;
		const pullback = 1 - (1 - between(time, touchdown, lastPose)) ** 1.7;
		const poses = tracks.map(function (sample) {
			const rig = sample(time);
			return { ...rig, elevation: rig.elevation + altitude(Math.min(time, touchdown + .5)) };
		});
		const scale = viewScale(w, h) * Math.sqrt(3 / 2);
		const approachZoom = vertical ? Math.min(.85, w / (scale * 400), h / (scale * 1000))
			: Math.min(.70, w / (scale * (arrivalRun + Math.SQRT2 * DROPSHIP_WIDTH)));
		// Frame the extended ramp and both lift housings even when terrain
		// forces a broadside landing. Follow the crew back to normal zoom.
		const span = vertical ? 429 : DROPSHIP_WIDTH + (DROPSHIP_DECK.toe - DROPSHIP_DECK.hinge);
		const tight = Math.max(1, Math.min(2.5, w / (scale * span), h / (scale * (vertical ? 410 : 465))));
		const wide = mixPoint(rampFocus, liftoffFocus, ease(between(time, touchdown, lift)));
		const blend = ease(between(time, lift + .625, lastPose));
		const settle = vertical ? ease(between(time, touchdown - .85, touchdown)) : 0;
		const focus = approach ? mixPoint(approachFocus, rampFocus, settle) : mixPoint(wide, state.player, blend);
		return { poses, visible: !approach, zoom: approach ? mix(approachZoom, tight, settle) : mix(tight, 1, pullback), dockBlend: ease(between(time, lift, lastPose)),
			focus: { ...focus, elevation: approach ? flightGround : mix(padHeight, groundHeight(map.terrain, state.player), blend) } };
	};
	return { update, dispose: ship.dispose };
};

// The return flight uses the same craft and landing envelope. Board along
// the insertion routes in the opposite direction, but play the gait forward.
export const PICKUP_LAND_AT = touchdown + .5 - LAUNCH_TIMING.approach;
export const PICKUP_BOARD_AT = touchdown + 1.125 - LAUNCH_TIMING.approach;
export const PICKUP_LIFT_AT = 7.25;
export const PICKUP_DURATION = PICKUP_LIFT_AT + handoff - lift;

const createPickupCraft = function (scene: Scene, state: CombatStateView, map: MissionMap, roster: readonly { actor: SurfaceActor; index: number }[], plan: ReturnType<typeof planSurfaceLanding>, boardingEnd: number, kind?: TransportKind) {
	const { site, paths } = plan;
	const ship = createSurfaceShip(scene, map, site, 'mission-pickup', kind);
	const origin = site.at(0, 0), ramp = site.at(0, DROPSHIP_DECK.toe);
	const capsuleCenter = site.at(0, podBerthZ);
	const close = PICKUP_LIFT_AT - .125;
	const boarded = close - .5;
	const tracks = roster.map(function ({ actor, index }, i) {
		const route = paths[i];
		if (!route) throw new Error('Missing pickup berth');
		const path = function (time: number) {
			const progress = between(time, PICKUP_BOARD_AT, boarded);
			const pose = route(mix(handoff - .75, boardingEnd, progress));
			return { ...pose, angle: actor.body.angle + angleDelta(actor.body.angle, pose.angle + Math.PI) * ease(between(time, PICKUP_BOARD_AT, PICKUP_BOARD_AT + .4)) };
		};
		return { index, sample: rigTrack(site, actor.frame, path, map.terrain, ship, 0) };
	});
	const shipTimeAt = function (time: number) {
		if (time < PICKUP_BOARD_AT) return LAUNCH_TIMING.approach + time;
		return time < close ? mix(touchdown + 1.125, lift - .125, between(time, PICKUP_BOARD_AT, close)) : lift + time - PICKUP_LIFT_AT;
	};
	return {
		update: function (time: number, w: number, h: number) {
			const { travel, airborne, flightGround, bank } = ship.update(shipTimeAt(time));
			const poses: (LandingRig | undefined)[] = [];
			for (const { index, sample } of tracks) {
				const rig = sample(time);
				if (time < PICKUP_LIFT_AT) { poses[index] = rig; continue; }
				const side = (rig.position.x - origin.x) * Math.sin(site.heading) - (rig.position.y - origin.y) * Math.cos(site.heading);
				const across = side * (Math.cos(bank) - 1) - DROPSHIP_DECK.height * Math.sin(bank);
				const position = {
					x: rig.position.x + travel.x - origin.x + across * Math.sin(site.heading),
					y: rig.position.y + travel.y - origin.y - across * Math.cos(site.heading),
				};
				const elevation = flightGround + airborne + side * Math.sin(bank) + DROPSHIP_DECK.height * Math.cos(bank) - groundHeight(map.terrain, position);
				poses[index] = { ...rig, position, elevation };
			}
			const settled = { ...mixPoint(origin, ramp, .68), elevation: ship.padHeight + 38 };
			// Hold the pad in view as the returning capsule climbs out of frame.
			const flying = kind === 'pod' ? { ...capsuleCenter, elevation: flightGround + Math.min(airborne, 260) + 115 }
				: { ...travel, elevation: flightGround + airborne + 70 };
			const approach = time < PICKUP_BOARD_AT;
			const travelBlend = approach ? 1 - ease(between(time, 0, 2.2)) : ease(between(time, PICKUP_LIFT_AT, PICKUP_DURATION - .6));
			const framing = mixPoint(settled, flying, travelBlend * .8);
			const enter = ease(between(time, 0, .7));
			const focus = { ...mixPoint(state.player, framing, enter), elevation: mix(groundHeight(map.terrain, state.player), mix(settled.elevation, flying.elevation, travelBlend * .8), enter) };
			const scale = viewScale(w, h) * Math.sqrt(3 / 2);
			const span = Math.hypot(ramp.x - state.player.x, ramp.y - state.player.y);
			const zoom = Math.min(.92, w / (scale * (640 + span)), h / (scale * (470 + span)));
			return { poses, focus, zoom, dockBlend: 0, visible: time < PICKUP_LIFT_AT + .625 };
		},
		dispose: ship.dispose,
	};
};

interface EmbarkedCraft {
	kind?: TransportKind;
	indexes: number[];
}

const embarkRoster = function (craft: readonly OwnedTransport[], count: number): EmbarkedCraft[] {
	const indexes = Array.from({ length: count }, function (_, i) { return i; });
	if (!craft.length) return [{ indexes }];
	return craft.map(function (hull, i) {
		// Fill in manifest order, leaving a passenger for each remaining hull when possible.
		const seats = Math.min(TRANSPORTS[hull.kind].seats, Math.max(1, indexes.length - (craft.length - i - 1)));
		return { kind: hull.kind, indexes: indexes.splice(0, seats) };
	});
};

const planComplement = function (state: CombatStateView, map: MissionMap, craft: readonly OwnedTransport[], mode: 'insertion' | 'pickup') {
	const actors = [playerActor(state), ...state.squadmates.map(wingActor)];
	const onBoard = function (index: number) {
		if (mode === 'insertion' || index === 0) return true;
		const mate = state.squadmates[index - 1];
		return mate && mate.hp > 0 && Math.hypot(mate.x - map.extraction.x, mate.y - map.extraction.y) <= EXTRACTION_RADIUS;
	};
	const obstacles = mode === 'pickup' ? [
		...state.squadmates.flatMap(function (mate, i) { return onBoard(i + 1) ? [] : [landingFootprint(mate, 38)]; }),
		...state.wrecks.filter(function (wreck) { return Math.hypot(wreck.x - map.extraction.x, wreck.y - map.extraction.y) < 1450; })
			.map(function (wreck) { return landingFootprint(wreck, wreck.rig ? 48 : 30); }),
	] : [];
	// The air gap around a shuttle is for other aircraft. Passengers on
	// foot can still approach the sides of its actual hull.
	const hulls = [...obstacles];
	const occupiedPads: Point[] = [];
	const earlier: GroundPath[] = [];
	const field = mode === 'pickup' ? { ...map, drop: map.extraction } : map;
	// Reserve horizontal flight corridors before fitting vertical pods into
	// the remaining clearings. Keep the original berths and lead craft.
	const fleet = embarkRoster(craft, actors.length).map(function (hull, order) {
		const roster = hull.indexes.flatMap(function (index) {
			const actor = actors[index];
			return actor && onBoard(index) ? [{ actor, index }] : [];
		});
		return { ...hull, order, roster };
	});
	const planHull = function ({ roster, kind, order }: (typeof fleet)[number], site?: LandingSite) {
		const passengers = roster.map(function (member) { return member.actor; });
		const plan = planSurfaceLanding(state, field, passengers.length ? passengers : [playerActor(state)], mode, kind, site ? hulls : obstacles, occupiedPads, earlier, site);
		if (roster.length) earlier.push(...plan.paths);
		const shape = TRANSPORT_HULLS[kind ?? 'dropship'];
		hulls.push(landingFootprint(plan.site.at(0, shape.centerZ), Math.max(shape.width, shape.length) / 2));
		if (kind !== 'pod') {
			const center = plan.site.at(0, 0);
			occupiedPads.push(center);
			obstacles.push(landingFootprint(center, DROPSHIP_WIDTH * .65));
		}
		return { kind, roster, plan, order };
	};
	const flights = fleet.filter(function (p) { return p.kind !== 'pod'; }).map(function (hull) { return planHull(hull); });
	const pods = fleet.filter(function (p) { return p.kind === 'pod'; });
	if (!pods.length) return flights;
	const riders = pods.map(function (p) { return p.roster[0]?.actor.body ?? state.player; });
	// Leave the larger craft's boarding lanes open as well as its hull.
	const lanes = earlier.flatMap(function (path) {
		return Array.from({ length: 26 }, function (_, i) { return path(touchdown + 2 + i / 5); });
	});
	const squad = [...actors.map(function (actor) { return actor.body; }), ...lanes];
	const sites = podLandingSites(field, riders, squad, {
		pads: landingField(map, state, obstacles), paths: landingField(map, state, hulls),
	});
	for (const [i, pod] of pods.entries()) {
		const site = sites[i];
		if (!site) throw new Error('Missing pod landing site');
		flights.push(planHull(pod, site));
	}
	return flights.sort(function (a, b) { return a.order - b.order; });
};

export const planInsertion = function (state: CombatStateView, map: MissionMap, craft: readonly OwnedTransport[]) {
	return planComplement(state, map, craft, 'insertion');
};

const combineFlights = function (flights: readonly ReturnType<typeof createPickupCraft>[], centers: readonly Point[]) {
	return {
		update: function (time: number, w: number, h: number) {
			const frames = flights.map(function (flight) { return flight.update(time, w, h); });
			const lead = frames[0];
			if (!lead) throw new Error('Missing lead transport');
			if (frames.length === 1) return lead;
			const center = frames.reduce(function (sum, frame) {
				return { x: sum.x + frame.focus.x / frames.length, y: sum.y + frame.focus.y / frames.length };
			}, { x: 0, y: 0 });
			const poses: (LandingRig | undefined)[] = [];
			for (const frame of frames) frame.poses.forEach(function (pose, i) { if (pose) poses[i] = pose; });
			const spread = Math.max(...centers.map(function (a) { return Math.max(...centers.map(function (b) { return Math.hypot(a.x - b.x, a.y - b.y); })); }));
			const zoom = Math.min(lead.zoom, Math.min(w, h) / (viewScale(w, h) * (DROPSHIP_WIDTH + spread)));
			return { ...lead, focus: { ...lead.focus, ...center }, poses, zoom: mix(zoom, lead.zoom, lead.dockBlend) };
		},
		dispose: function () { for (const flight of flights) flight.dispose(); },
	};
};

export const createFleetLanding = function (scene: Scene, state: CombatStateView, map: MissionMap, manifest: ReturnType<typeof planInsertion>) {
	const flights = manifest.map(function ({ kind, plan, roster }) {
		const flight = createSurfaceLanding(scene, state, map, plan, roster.map(function (member) { return member.actor; }), kind);
		return { ...flight, update: function (time: number, w: number, h: number) {
			const frame = flight.update(time, w, h);
			const poses: (LandingRig | undefined)[] = [];
			roster.forEach(function (member, i) { poses[member.index] = frame.poses[i]; });
			return { ...frame, poses };
		} };
	});
	return combineFlights(flights, manifest.map(function ({ plan }) { return plan.site.at(0, 0); }));
};

export const createSurfacePickup = function (scene: Scene, state: CombatStateView, map: MissionMap, craft: readonly OwnedTransport[] = []) {
	const extraction = state.mission ? missionPickup(state.mission) : map.extraction;
	const manifest = planComplement(state, extraction === map.extraction ? map : { ...map, extraction }, craft, 'pickup');
	// In an all-pod flight every rig reaches its berth at the same time.
	// Spend the spare time walking instead of waiting inside the capsule.
	const boardingEnd = manifest.every(function (hull) { return hull.kind === 'pod'; })
		? rampStart(singleExit, podBerthZ) : touchdown;
	const flights = manifest.map(function ({ kind, plan, roster }) { return createPickupCraft(scene, state, map, roster, plan, boardingEnd, kind); });
	return combineFlights(flights, manifest.map(function ({ plan }) { return plan.site.at(0, 0); }));
};

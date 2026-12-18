import { MathUtils, Matrix4, Mesh, Plane, Quaternion, Vector3, type Object3D } from 'three';
import { ConvexHull } from 'three/addons/math/ConvexHull.js';
import { advanceGait, createGait, dashGait, type LegRig, type WalkerGait } from './gait';
import type { WeaponBody } from './weapon-rig';
import { advanceAuthoredRun, authoredRunFootPitch, WARDEN_RUN_PROFILE, type AuthoredGait, type AuthoredRunProfile } from './authored-run';
import { angleDelta } from './simulation';
import type { FieldTerrain } from './field-terrain';
import { groundHeight, groundNormal } from './terrain-elevation';

export interface AuthoredLegNodes {
	readonly index: 0 | 1;
	readonly thigh: Object3D;
	readonly shin: Object3D;
	readonly foot: Object3D;
	readonly toe?: Object3D | undefined;
}

export interface AuthoredLocomotionOptions {
	readonly walkStride: number;
	readonly walkExtension: number;
	readonly walkLiftScale?: number;
	/** Neutral forward offset from the hip for a straight walking step. */
	readonly walkHipLead?: number;
	readonly lateralSteps?: { readonly flatStride: number; readonly bankStride: number };
	readonly stableKneeBend?: boolean;
	readonly sagittalKnee?: boolean;
	readonly run: AuthoredRunProfile;
}
const wardenLocomotion: AuthoredLocomotionOptions = { walkStride: 0.5, walkExtension: 0.4, run: WARDEN_RUN_PROFILE };
const steepestGrade = function (terrain: FieldTerrain | undefined, points: readonly { x: number; y: number }[]): number {
	if (!terrain?.elevation) return 0;
	return points.reduce(function (steepest, at) {
		const normal = groundNormal(terrain, at);
		return Math.max(steepest, Math.hypot(normal.x, normal.y) / normal.elevation);
	}, 0);
};
const worldAt = function (body: WalkerGait['body'], cos: number, sin: number, local: Vector3) {
	return { x: body.x + cos * local.x - sin * local.z, y: body.y + sin * local.x + cos * local.z };
};

const hullPoints = function (points: Vector3[]): readonly Vector3[] {
	if (points.length < 4) return points;
	const hull = new ConvexHull().setFromPoints(points);
	return [...new Set(hull.faces.flatMap(function (face) { return [face.getEdge(0).head().point, face.getEdge(1).head().point, face.getEdge(2).head().point]; }))];
};

// Map both the bone and its transverse hinge. Pointing the bone alone leaves
// twist unconstrained, so the rigid thigh and shin plates can turn inward.
const hingeFrame = function (direction: Vector3, normal: Vector3): Quaternion {
	const across = direction.clone().cross(normal).normalize();
	return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(across, direction, across.clone().cross(direction)));
};

const sagittalPole = function (axis: Vector3, bendSide: number): Vector3 {
	// An uphill shoe can reach hip height and sit almost directly sideways
	// during a turn. Retain a rearward bend there instead of flipping the hock.
	const down = Math.min(axis.y, -Math.abs(axis.z) * 0.3);
	const pole = new Vector3(down, -axis.x, 0).multiplyScalar(bendSide);
	return pole.addScaledVector(axis, -pole.dot(axis));
};

// Measure neutral rigid assemblies once. Fixed-step sampling below only reads
// these private measurements, never a live render graph or animation mixer.
export const prepareAuthoredLocomotion = function (pelvis: Object3D, nodes: readonly AuthoredLegNodes[], scale: number, options: AuthoredLocomotionOptions = wardenLocomotion) {
	if (nodes.length !== 2) throw new Error('Authored locomotion requires two legs');
	const acrossFoot = new Vector3(1, 0, 0);
	const up = new Vector3(0, 1, 0); const lateral = new Vector3(0, 0, 1);
	const toeOffPitch = options.run.toeOffPitch;
	const legs = nodes.map(function (leg) {
		if (leg.thigh.parent !== pelvis || leg.shin.parent !== leg.thigh || leg.foot.parent !== leg.shin) throw new Error('Invalid authored leg hierarchy');
		for (const joint of [pelvis, leg.thigh, leg.shin, leg.foot]) {
			if (joint.scale.distanceTo(new Vector3(1, 1, 1)) > 1e-6) throw new Error('Authored joints require unit local scale');
		}
		const hip = leg.thigh.getWorldPosition(new Vector3());
		const knee = leg.shin.getWorldPosition(new Vector3());
		const ankle = leg.foot.getWorldPosition(new Vector3());
		const upper = hip.distanceTo(knee); const lower = knee.distanceTo(ankle);
		if (![upper, lower].every(function (length) { return Number.isFinite(length) && length > 0; })) throw new Error('Invalid authored limb lengths');
		const inverse = leg.foot.matrixWorld.clone().invert(); const point = new Vector3();
		const footPoints: Vector3[] = [], toePoints: Vector3[] = [];
		const ball = leg.toe?.position.clone().multiplyScalar(scale);
		leg.foot.traverse(function (part) {
			if (!(part instanceof Mesh)) return;
			const position = part.geometry.getAttribute('position');
			const points = leg.toe && part.parent === leg.toe ? toePoints : footPoints;
			for (let index = 0; index < position.count; index++) {
				points.push(new Vector3().fromBufferAttribute(position, index).applyMatrix4(part.matrixWorld).applyMatrix4(inverse).multiplyScalar(scale));
			}
		});
		if (!footPoints.length) throw new Error('Authored foot has no sole geometry');
		const footRotation = leg.foot.getWorldQuaternion(new Quaternion());
		const sole = hullPoints(footPoints), forefoot = hullPoints(toePoints);
		let toePivot: Vector3 | undefined; let toeHeight = Infinity;
		// Find the actual toe edge supporting a pitched shoe, not the empty
		// corner of its bounding box.
		if (toeOffPitch !== undefined) for (const vertex of ball ? forefoot : sole) {
			const height = point.copy(vertex).applyQuaternion(footRotation).applyAxisAngle(lateral, -toeOffPitch / 2).y;
			if (height < toeHeight) { toeHeight = height; toePivot = vertex; }
		}
		const shinPoints: Vector3[] = []; const inverseShin = leg.shin.matrixWorld.clone().invert();
		leg.shin.traverse(function (part) {
			if (!(part instanceof Mesh)) return;
			let owner: Object3D | null = part;
			while (owner && owner !== leg.shin && owner !== leg.foot) owner = owner.parent;
			if (owner !== leg.shin) return;
			const position = part.geometry.getAttribute('position');
			for (let index = 0; index < position.count; index++) shinPoints.push(new Vector3().fromBufferAttribute(position, index).applyMatrix4(part.matrixWorld).applyMatrix4(inverseShin).multiplyScalar(scale));
		});
		// A convex hull preserves the lowest point for every rigid rotation while
		// keeping the per-step guard clearance check independent of mesh density.
		const guard = hullPoints(shinPoints);
		const neutralAxis = ankle.clone().sub(hip).normalize();
		const bendPole = knee.clone().sub(hip);
		// The bend offset keeps its anatomical side as the foot passes forward.
		// The full thigh vector can reverse when projected onto the moving axis.
		bendPole.addScaledVector(neutralAxis, -bendPole.dot(neutralAxis));
		if (options.stableKneeBend && bendPole.lengthSq() < 1e-10) throw new Error('Authored leg has no neutral knee bend direction');
		const bindHinge = function () {
			const bias = bendPole.dot(neutralAxis.clone().cross(lateral));
			if (Math.abs(bias) < 1e-6) throw new Error('Authored leg has no sagittal knee bend');
			const bendSide = Math.sign(bias);
			const bindNormal = bendPole.clone().cross(neutralAxis).normalize().multiplyScalar(bendSide);
			return {
				bendSide,
				thigh: hingeFrame(knee.clone().sub(hip).normalize(), bindNormal).invert().multiply(leg.thigh.getWorldQuaternion(new Quaternion())),
				shin: hingeFrame(ankle.clone().sub(knee).normalize(), bindNormal).invert().multiply(leg.shin.getWorldQuaternion(new Quaternion())),
			};
		};
		return {
			index: leg.index, hip, ankle, upper, lower, guard,
			hipPosition: leg.thigh.position.clone(), upperVector: leg.shin.position.clone(), lowerVector: leg.foot.position.clone(),
			thighRotation: leg.thigh.quaternion.clone(), shinRotation: leg.shin.quaternion.clone(),
			footRotation, sole, forefoot, ball, toePivot, hinge: options.sagittalKnee ? bindHinge() : undefined,
			pole: options.stableKneeBend ? bendPole : knee.clone().sub(hip),
		};
	});
	const average = function (read: (leg: typeof legs[number]) => number) { return legs.reduce(function (sum, leg) { return sum + read(leg); }, 0) / legs.length; };
	const rig: LegRig = {
		hipHeight: average(function (leg) { return leg.hip.y; }), hipForward: average(function (leg) { return leg.hip.x; }),
		hipWidth: average(function (leg) { return Math.abs(leg.hip.z); }), upper: average(function (leg) { return leg.upper; }), lower: average(function (leg) { return leg.lower; }),
		footForward: average(function (leg) { return leg.ankle.x; }), footWidth: average(function (leg) { return Math.abs(leg.ankle.z); }), kneeDirection: 1,
	};
	const neutral = createGait({ x: 0, y: 0, angle: 0 }, 1, rig);
	const articulated = legs.every(function (leg) { return leg.ball !== undefined; });
	// The forward-knee kits share a motion profile but have very different
	// lever lengths. Size their recovery to the measured thigh and shin.
	const run = options.run.fullPushOffSpeed && !options.run.flightStride
		? { ...options.run, flightStride: { rearReach: rig.upper * .42, rearSweep: .32, forwardReach: rig.lower * .22, forwardLift: rig.lower * .13 } }
		: options.run;
	const target = function (gait: AuthoredGait, leg: typeof legs[number], hullAngle: number, terrain?: FieldTerrain) {
		const contact = gait.feet[leg.index]; const rest = neutral.feet[leg.index];
		const relative = contact.angle - hullAngle;
		const toeOff = gait.running?.legs[leg.index].toeOff ?? gait.walkPushOff?.toeOff[leg.index] ?? 0;
		const rearStretch = gait.running?.legs[leg.index].rearStretch ?? 0;
		const pushOffScale = run.steadyPushOff ? gait.running?.flightStretch ?? 0 : 1;
		const swingPitch = gait.running ? authoredRunFootPitch(gait, leg.index, run.footPitch) : 0;
		const walk = gait.swing?.index === leg.index ? gait.swing : undefined;
		const stride = walk ? walk.elapsed / walk.duration : 0;
		// Keep the toe down as the knee starts forward. Lead with the heel
		// on approach. Ramp-relative lift can be negative below the deck.
		const walkPitch = -(walk?.direction ?? 0) * Math.sin(2 * Math.PI * stride) * Math.sqrt(MathUtils.clamp(contact.lift / 6, 0, 1)) * .14;
		// Over the shorter lever to the ball, amplify heel rise by half.
		// Counter-rotate the toe by the same angle to plant it flat, then
		// let it tip once the hinge hits its stop. Release into the run sweep.
		const flight = gait.running?.legs[leg.index].swing;
		const released = flight ? MathUtils.smoothstep(flight.elapsed / flight.duration, 0, .34) : 0;
		const leverage = 1.5;
		const flex = leg.ball ? Math.min(.32, toeOff * leverage) * (1 - released) : 0;
		const heelRoll = toeOff + flex * (1 - 1 / leverage);
		const bend = new Quaternion().setFromAxisAngle(acrossFoot, -flex);
		const pitch = gait.running ? (leg.toePivot && swingPitch < 0 ? swingPitch * (1 - pushOffScale) : swingPitch) : walkPitch;
		const yaw = new Quaternion().setFromAxisAngle(up, -relative);
		const rotation = yaw.clone();
		const plantedRotation = toeOff > 0 ? yaw.clone().multiply(leg.footRotation) : undefined;
		if (toeOff > 0) rotation.multiply(new Quaternion().setFromAxisAngle(lateral, -heelRoll));
		rotation.multiply(leg.footRotation);
		const rearSweep = rearStretch * (run.flightStride?.rearSweep ?? 0);
		const pivotRotation = plantedRotation ? rotation.clone() : undefined;
		rotation.multiply(new Quaternion().setFromAxisAngle(acrossFoot, -pitch));
		// In flight, sweep the toe back about the ankle without the extra
		// horizontal shift that would come from pivoting about a planted toe.
		if (rearSweep > 0) rotation.premultiply(new Quaternion().setFromAxisAngle(lateral.clone().applyQuaternion(yaw), -rearSweep));
		const dx = contact.x - gait.body.x; const dz = contact.y - gait.body.y;
		// Preserve source asymmetry without moving a supporting contact with the hull.
		const offset = new Vector3(leg.ankle.x - rest.x, 0, leg.ankle.z - rest.y).applyAxisAngle(new Vector3(0, 1, 0), -relative);
		const lift = gait.running ? contact.lift : contact.lift * (options.walkLiftScale ?? 1);
		const cos = Math.cos(hullAngle), sin = Math.sin(hullAngle);
		const position = new Vector3(dx * cos + dz * sin + offset.x, 0, -dx * sin + dz * cos + offset.z);
		let floor: Plane | undefined;
		const bodyHeight = terrain?.elevation ? groundHeight(terrain, gait.body) : 0;
		if (terrain?.elevation) {
			const sole = { x: contact.x + cos * offset.x - sin * offset.z, y: contact.y + sin * offset.x + cos * offset.z };
			const normal = groundNormal(terrain, sole);
			const localNormal = new Vector3(normal.x * cos + normal.y * sin, normal.elevation, -normal.x * sin + normal.y * cos);
			position.y = groundHeight(terrain, sole) - bodyHeight;
			floor = new Plane().setFromNormalAndCoplanarPoint(localNormal, position);
			const tilt = new Quaternion().setFromUnitVectors(up, localNormal);
			rotation.premultiply(tilt);
			pivotRotation?.premultiply(tilt);
			plantedRotation?.premultiply(tilt);
		}
		// The toe rotates about the ball in the shoe's local frame.
		const toeOffset = leg.ball ? leg.ball.clone().sub(leg.ball.clone().applyQuaternion(bend)) : new Vector3();
		if (leg.toePivot && plantedRotation && pivotRotation) {
			// Raise the heel about the toe without sliding the toe along the
			// ground. Keep the offset on the sampled plane on uneven terrain.
			const tip = leg.toePivot.clone().applyQuaternion(bend).add(toeOffset).applyQuaternion(pivotRotation);
			const shift = leg.toePivot.clone().applyQuaternion(plantedRotation).sub(tip);
			position.x += shift.x; position.z += shift.z;
			if (floor) position.y -= (floor.normal.x * shift.x + floor.normal.z * shift.z) / floor.normal.y;
		}
		// Each half has its own support hull. Check both against the same
		// contact plane and, on banks, against the actual terrain triangles.
		const vertex = new Vector3();
		let support = Infinity;
		const checkTread = function (points: readonly Vector3[], orientation: Quaternion, offset?: Vector3) {
			for (const point of points) {
				vertex.copy(point).applyQuaternion(orientation);
				if (offset) vertex.add(offset);
				support = Math.min(support, floor ? floor.normal.dot(vertex) / floor.normal.y : vertex.y);
				if (options.lateralSteps && terrain?.elevation) {
					vertex.add(position);
					support = Math.min(support, vertex.y + bodyHeight - groundHeight(terrain, worldAt(gait.body, cos, sin, vertex)));
				}
			}
		};
		checkTread(leg.sole, rotation);
		if (leg.ball) checkTread(leg.forefoot, rotation.clone().multiply(bend), toeOffset.applyQuaternion(rotation));
		position.y += lift - support;
		return { leg, position, rotation, floor, rearStretch, flex };
	};
	const advance = function (previous: AuthoredGait | undefined, body: WeaponBody, dt: number, terrain?: FieldTerrain, dash?: number): AuthoredGait {
		const actual = { x: body.x, y: body.y, angle: body.angle ?? 0 };
		if (dash !== undefined) return dashGait(previous, actual, dash, 1, rig);
		if (!previous || Math.hypot(actual.x - previous.body.x, actual.y - previous.body.y) > 80 || dt <= 0 && (actual.x !== previous.body.x || actual.y !== previous.body.y || actual.angle !== previous.body.angle)) return createGait(actual, 1, rig);
		if (dt <= 0) return previous;
		const dx = actual.x - previous.body.x, dy = actual.y - previous.body.y;
		const facingX = Math.cos(actual.angle), facingY = Math.sin(actual.angle);
		const speed = (dx * facingX + dy * facingY) / dt;
		const lateralSpeed = (dy * facingX - dx * facingY) / dt;
		const lateralSteps = options.lateralSteps;
		const sideShare = Math.abs(lateralSpeed) / Math.max(0.01, Math.hypot(speed, lateralSpeed));
		// Shorten before reaching a bank, rather than waiting for a long
		// recovery step to reach already rising terrain.
		const bank = lateralSteps && sideShare > .05
			? MathUtils.smoothstep(steepestGrade(terrain, [actual, ...previous.feet, { x: actual.x + dx * .2 / dt, y: actual.y + dy * .2 / dt }]), .08, .42)
			: 0;
		const sideWeight = lateralSteps ? MathUtils.smoothstep(sideShare, .15 - .08 * bank, .43 - .1 * bank) : 0;
		// Do not start a forward bound during diagonal acceleration just
		// because the sideways speed is still low.
		const sideStepping = sideWeight >= (previous.sideStepping ? .25 : .5);
		const withSideStep = function (gait: AuthoredGait): AuthoredGait {
			return lateralSteps ? { ...gait, sideStepping } : gait;
		};
		if (previous.running || !sideStepping && speed >= run.enterSpeed) {
			const grade = run.flightStride ? steepestGrade(terrain, [actual, ...previous.feet]) : 0;
			return withSideStep(advanceAuthoredRun(previous, actual, dt, rig, run, { grade, sideStepping, walkLiftScale: options.walkLiftScale ?? 1 }));
		}
		// Extend forward straights while retaining the tighter contact envelope for
		// reverse and steering, where the ankle guards need more frequent steps.
		const turn = Math.abs(angleDelta(previous.body.angle, actual.angle)) / dt;
		const straightStride = options.walkStride + options.walkExtension * Math.min(1, Math.max(0, speed / 30)) * Math.max(0, 1 - turn / 0.6);
		const stepWeight = Math.max(sideStepping ? bank : 0, sideWeight * MathUtils.smoothstep(Math.abs(lateralSpeed), 4, 28));
		const stride = lateralSteps
			? MathUtils.lerp(straightStride, MathUtils.lerp(lateralSteps.flatStride, lateralSteps.bankStride, bank), stepWeight)
			: straightStride;
		const { fullPushOffSpeed, enterSpeed, cycleSeconds } = run;
		const straight = Math.max(0, 1 - turn / .8) * (1 - MathUtils.smoothstep(sideShare, .1, .4));
		const strength = MathUtils.clamp(speed / (fullPushOffSpeed ?? run.referenceSpeed), 0, 1) * straight;
		// Center walking steps over the hips once under way. Heel roll can then
		// grow with speed without driving each successive landing farther back.
		const walkCenter = rig.hipForward + (options.walkHipLead ?? (articulated ? 1.2 : 0));
		const offset = neutral.feet[0].x - walkCenter;
		const lastOffset = previous.walkPushOff?.landingOffset ?? 0;
		// Ease back from a long neutral stance no faster than the hull
		// advances. Otherwise the first forward step can land behind its start.
		const shift = Math.min(offset * MathUtils.smoothstep(speed, 0, 8), Math.max(0, lastOffset) + Math.max(0, speed) * dt);
		const landingOffset = previous.swing && turn >= .1 ? lastOffset : shift * straight;
		const footForward = neutral.feet[0].x - landingOffset;
		// Approach the running cadence as double support shortens. Each
		// touchdown leads by half the time this foot will support the hull.
		const pace = MathUtils.smoothstep(speed, 0, enterSpeed);
		const period = cycleSeconds / 2 + .2 * (1 - pace);
		const duration = period * (.68 + .26 * pace);
		const forwardWalk = Math.hypot(speed, lateralSpeed) <= .1 || Math.abs(lateralSpeed) < speed * .1;
		const step = turn < .1 && forwardWalk ? { duration, period } : undefined;
		const walk = advanceGait(previous, actual, dt, 1, stride, { ...rig, footForward }, step);
		const cos = Math.cos(walk.body.angle), sin = Math.sin(walk.body.angle);
		// Let even short steps load the forefoot, tapering the added roll
		// into the existing run handoff.
		const extraRoll = articulated ? .04 * Math.sin(Math.PI * pace) * straight : 0;
		const pitch = toeOffPitch === undefined ? 0 : toeOffPitch * strength + extraRoll;
		const walkRoll = function (index: 0 | 1) {
			const before = previous.walkPushOff?.toeOff[index] ?? 0;
			if (walk.swing?.index === index) {
				// Unwind the heel over the first part of recovery, regardless of cadence.
				const remaining = Math.max(0, walk.swing.duration * .45 - walk.swing.elapsed);
				return before * remaining / (remaining + dt);
			}
			const foot = walk.feet[index];
			// A planted boot loads its toe as the hip passes the neutral ankle.
			const trailing = (actual.x - foot.x) * cos + (actual.y - foot.y) * sin + footForward;
			const desired = pitch * MathUtils.smoothstep(trailing, stride * 2, stride * 11);
			return before + MathUtils.clamp(desired - before, -dt * 2.4, dt * 2.4);
		};
		return withSideStep({ ...walk, walkPushOff: { toeOff: [walkRoll(0), walkRoll(1)], landingOffset } });
	};
	const footTargets = function (gait: WalkerGait, hullAngle: number, terrain?: FieldTerrain) {
		return legs.map(function (leg) { return target(gait, leg, hullAngle, terrain); });
	};
	const solveTargets = function (feet: ReturnType<typeof footTargets>, pelvisMatrix: Matrix4) {
		const pelvisRotation = new Quaternion().setFromRotationMatrix(pelvisMatrix.clone().extractRotation(pelvisMatrix));
		return feet.map(function (foot) {
			const { leg } = foot;
			const hip = leg.hipPosition.clone().applyMatrix4(pelvisMatrix);
			const delta = foot.position.clone().sub(hip); const distance = delta.length();
			const axis = leg.hinge && distance < 1e-8 ? new Vector3(0, -1, 0) : delta.normalize();
			// Keep the hock bending in the direction of travel. A planted foot
			// can still sit off-center on a turn without swiveling the knee.
			const pole = leg.hinge
				? sagittalPole(axis, leg.hinge.bendSide)
				: leg.pole.clone().addScaledVector(axis, -leg.pole.dot(axis));
			if (pole.lengthSq() < 1e-10) pole.set(-(leg.hinge?.bendSide ?? -1), 0, 0).addScaledVector(axis, -pole.dot(axis));
			if (pole.lengthSq() < 1e-10) pole.set(0, 0, 1).addScaledVector(axis, -axis.z);
			const along = Math.max(-leg.upper, Math.min(leg.upper, (leg.upper ** 2 - leg.lower ** 2 + distance ** 2) / (2 * Math.max(distance, 1e-8))));
			const knee = hip.clone().addScaledVector(axis, along).addScaledVector(pole.normalize(), Math.sqrt(Math.max(0, leg.upper ** 2 - along ** 2)));
			const upperDirection = knee.clone().sub(hip).normalize();
			const lowerDirection = foot.position.clone().sub(knee).normalize();
			let upper: Quaternion; let lower: Quaternion;
			if (leg.hinge) {
				const normal = pole.clone().cross(axis).normalize().multiplyScalar(leg.hinge.bendSide);
				upper = hingeFrame(upperDirection, normal).multiply(leg.hinge.thigh);
				lower = hingeFrame(lowerDirection, normal).multiply(leg.hinge.shin);
			} else {
				const upperReference = pelvisRotation.clone().multiply(leg.thighRotation);
				const lowerReference = upperReference.clone().multiply(leg.shinRotation);
				upper = new Quaternion().setFromUnitVectors(leg.upperVector.clone().applyQuaternion(upperReference).normalize(), upperDirection).multiply(upperReference);
				lower = new Quaternion().setFromUnitVectors(leg.lowerVector.clone().applyQuaternion(lowerReference).normalize(), lowerDirection).multiply(lowerReference);
			}
			return { index: leg.index, knee, lower, flex: foot.flex, thigh: pelvisRotation.clone().invert().multiply(upper), shin: upper.clone().invert().multiply(lower), foot: lower.clone().invert().multiply(foot.rotation) };
		});
	};
	const solve = function (gait: WalkerGait, pelvisMatrix: Matrix4, hullAngle: number, terrain?: FieldTerrain) {
		return solveTargets(footTargets(gait, hullAngle, terrain), pelvisMatrix);
	};
	const pelvisDrop = function (gait: WalkerGait, pelvisMatrix: Matrix4, hullAngle: number, terrain?: FieldTerrain): number {
		const feet = footTargets(gait, hullAngle, terrain);
		const headroom = feet.reduce(function (drop, { leg, position: ankle, rearStretch }) {
			const hip = leg.hipPosition.clone().applyMatrix4(pelvisMatrix);
			// Let the trailing hock approach extension in flight but retain
			// a flexion margin instead of locking the two links straight.
			const bend = Math.PI / 6 - rearStretch * Math.PI / 12;
			const reach = Math.sqrt(leg.upper ** 2 + leg.lower ** 2 + 2 * leg.upper * leg.lower * Math.cos(bend));
			const horizontal = (ankle.x - hip.x) ** 2 + (ankle.z - hip.z) ** 2;
			return Math.min(drop, ankle.y + Math.sqrt(Math.max(0, reach ** 2 - horizontal)) - hip.y);
		}, Infinity);
		// Start loading the suspension just before either leg reaches its
		// limit. A hard clamp here can snap a nearly straight knee in one tick.
		const margin = .065 * (rig.upper + rig.lower) * MathUtils.smoothstep(gait.travelSpeed ?? 0, 0, run.enterSpeed);
		const reachDrop = Math.abs(headroom) < margin
			? -((margin - headroom) ** 2) / (4 * margin)
			: Math.min(0, headroom);
		const clearsGuards = function (drop: number) {
			const matrix = pelvisMatrix.clone(); matrix.elements[13] = (matrix.elements[13] ?? 0) + drop;
			return solveTargets(feet, matrix).every(function (pose) {
				const foot = feet[pose.index]; if (!foot) throw new Error('Missing guard geometry');
				return foot.leg.guard.every(function (point) {
					const vertex = point.clone().applyQuaternion(pose.lower).add(pose.knee);
					return (foot.floor?.distanceToPoint(vertex) ?? vertex.y) >= -1e-6;
				});
			});
		};
		if (clearsGuards(reachDrop)) return reachDrop / scale;
		// Lower the shared pelvis without shifting either planted shoe. Refine the
		// first clear pose to avoid visible half-unit steps in body height.
		let high = reachDrop;
		for (let low = reachDrop - 0.5; low >= reachDrop - 12; low -= 0.5) {
			if (!clearsGuards(low)) { high = low; continue; }
			let clear = low;
			for (let iteration = 0; iteration < 6; iteration++) {
				const middle = (clear + high) / 2;
				if (clearsGuards(middle)) clear = middle; else high = middle;
			}
			return clear / scale;
		}
		// Clearance is best effort for this motion preview. Keep planted shoes and
		// fixed-length legs when no guard-clear pose fits the bounded search.
		return reachDrop / scale;
	};
	return { advance, pelvisDrop, solve };
};

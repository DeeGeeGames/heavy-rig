import { Group, Vector3 } from 'three';
import { forestTriangles } from './forest-art';
import { forestFloorClear, forestStation, type ForestClearing } from './forest-approach';
import type { TerrainMap } from './biome-layout';
import type { BiomeLife } from './biome-life-layer';
import { groundHeight } from './terrain-elevation';
import { randomSource } from './universe';

const wing = function (side: number) {
	const art = forestTriangles();
	const p = function (x: number, y: number, across: number) { return new Vector3(x, y, side * across); };
	const shoulder = p(.85, .22, .15), back = p(-1.30, .22, .12), wrist = p(1.56, .68, 3.7);
	const bar = p(-.44, .42, 4.35), heel = p(-1.88, .06, 3.07);
	art.tri(shoulder, back, wrist, 0x434d4c); art.tri(back, heel, bar, 0x394342); art.tri(back, bar, wrist, 0x626b64);
	const fingers = [p(-.35, -.04, 7.12), p(-1.15, -.02, 7.67), p(-1.70, 0, 7.10), p(-2.35, -.04, 6.49), p(-2.52, -.05, 5.42)] as const;
	art.tri(wrist, fingers[0], bar, 0x566364);
	for (const [i, feather] of fingers.entries()) {
		const next = fingers[i + 1];
		if (next) art.tri(bar, feather, next, i % 2 ? 0x4b5857 : 0x394646);
	}
	art.tri(heel, bar, fingers[4], 0x3a4442);
	return art.mesh('elderholt-woodbird-wing');
};

const birdBody = function () {
	const art = forestTriangles();
	const p = function (x: number, y: number, z: number) { return new Vector3(x, y, z); };
	const breast = p(.8, -.55, 0), crown = p(1.48, 1.07, 0), tip = p(3.18, .49, 0), rump = p(-2.02, .22, 0);
	for (const side of [-1, 1]) {
		const cheek = p(1.82, .52, .49 * side), shoulder = p(.17, .46, .84 * side);
		art.tri(crown, cheek, tip, 0x383d35); art.tri(crown, shoulder, cheek, 0x5f675f);
		art.tri(cheek, shoulder, breast, 0x939080); art.tri(breast, shoulder, rump, 0x626b65);
		art.tri(crown, rump, shoulder, 0x4e5a56);
		art.tri(rump, p(-3.83, .02, 1.05 * side), p(-3.98, .23, 0), 0x424b48);
	}
	return art.mesh('elderholt-woodbird-body');
};

const roostOffsets = [[-20, 8], [-3, -14], [6, 18], [13, 0], [-32, -10], [-17, 24], [3, -27]] as const;
const findRoost = function (map: TerrainMap, clearings: readonly ForestClearing[]) {
	for (const patch of clearings) {
		for (const [along, across] of [[0, -99], [-110, -135], [75, -140], [95, 116], [-85, 150], [180, -235]] as const) {
			const center = forestStation(patch, along, across);
			const origins = roostOffsets.map(function ([dx, dz]) {
				const r = along + dx, n = across + dz;
				return { along: r, across: n, point: forestStation(patch, r, n) };
			}).filter(function ({ point }) { return forestFloorClear(map, point, 4); });
			if (origins.length >= 4) return { center, origins, patch };
		}
	}
	return undefined;
};

export const forestFlock = function (map: TerrainMap, clearings: readonly ForestClearing[], liveArt: Group): BiomeLife['update'] {
	const roost = findRoost(map, clearings);
	if (!roost) return function () {};
	const { patch, origins, center } = roost;
	const random = randomSource(map.seed ^ 0x57494e47);
	const body = birdBody(), left = wing(-1), right = wing(1);
	const birds = origins.map(function (origin, index) {
		const group = new Group(), port = left.clone(), starboard = right.clone();
		group.name = 'elderholt-woodbird';
		group.add(body.clone(), port, starboard);
		group.visible = false;
		liveArt.add(group);
		return { ...origin, group, port, starboard, perchHeight: groundHeight(map.terrain, origin.point) + 2.1,
			scale: 1.12 + random() * .27, delay: index * .077 + .13 * random(), travel: 49 + random() * 13,
			rise: 28 + random() * 5, depth: -16 - random() * 15, phase: random() * 6, rate: 2.2 + random() * .9 };
	});
	let takeoff: number | undefined, lastTime = 0;
	return function (time, observer, inSight) {
		if (time < lastTime) takeoff = undefined;
		lastTime = time;
		if (takeoff === undefined && Math.hypot(observer.x - center.x, observer.y - center.y) <= 150 && inSight(center)) takeoff = time;
		for (const bird of birds) {
			const t = takeoff === undefined ? 0 : Math.max(0, time - takeoff - bird.delay);
			if (t >= 11) { bird.group.visible = false; continue; }
			const spread = Math.min(1, t / .32);
			const flight = t - .26 * (1 - Math.exp(-4 * t));
			const across = bird.across + bird.depth * flight - 4 * t * t + 2.4 * Math.sin(1.8 * t + bird.phase) * spread;
			const point = forestStation(patch, bird.along + bird.travel * flight, across);
			bird.group.visible = inSight(point);
			if (!bird.group.visible) continue;
			const lift = 1.7 * Math.sin(3 * t + bird.phase) * spread + bird.rise * t + 12 * (1 - Math.exp(-4.1 * t));
			bird.group.position.set(point.x, Math.max(bird.perchHeight + lift, groundHeight(map.terrain, point) + 2.1), point.y);
			const sideSpeed = bird.depth - 8 * t;
			const yaw = Math.atan2(patch.along.y * bird.travel + patch.across.y * sideSpeed, patch.along.x * bird.travel + patch.across.x * sideSpeed);
			bird.group.rotation.set(0, -yaw, (.27 - .03 * t) * spread, 'YXZ');
			bird.group.scale.setScalar(bird.scale * Math.min(1, 11 - t));
			const beat = t * bird.rate * Math.PI * 2 + bird.phase;
			const glide = .52 + .48 * Math.min(1, Math.max(0, (Math.sin(t * 2.2 + bird.phase) + .8) * 2));
			const flap = .93 * (1 - spread) + spread * (.11 + Math.sin(beat) * .86 * glide);
			bird.port.rotation.x = flap; bird.starboard.rotation.x = -flap;
			bird.port.scale.z = .22 + .78 * spread; bird.starboard.scale.z = .22 + .78 * spread;
		}
	};
};

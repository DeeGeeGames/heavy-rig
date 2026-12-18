import { Color, Group, IcosahedronGeometry, PlaneGeometry } from 'three';
import { dirtRoadWidth, hasBiomeGround } from './biome-ground';
import type { Biome, MissionMap } from './campaign-types';
import type { Footfall } from './footfalls';
import { hardRoadRadius, roadDistance } from './road-paint';
import type { CombatStateView, Point } from './simulation';
import { groundHeight } from './terrain-elevation';
import { mixSeed, randomSource } from './universe';
import { createWeaponParticleBatch } from './weapon-particle-batch';

type Surface = Biome | 'pavement';
const onSlab = function (point: Point, center: Point, halfWidth: number, halfDepth: number, angle = 0, bevel = 0) {
	const dx = point.x - center.x, dy = point.y - center.y;
	const cos = Math.cos(angle), sin = Math.sin(angle);
	const x = halfWidth - Math.abs(dx * cos + dy * sin), y = halfDepth - Math.abs(dy * cos - dx * sin);
	return x >= 0 && y >= 0 && x + y >= bevel;
};

// Follow the painted footprints. A single stride can have one foot on the
// shoulder and the other in loose earth.
export const footfallSurface = function (map: MissionMap | undefined, point: Point): Surface {
	if (!map || map.rigBay?.kind === 'interior') return 'pavement';
	const { biome, terrain, rigBay } = map;
	if (rigBay) {
		const center = { x: rigBay.gate.x + 42 * Math.cos(rigBay.heading), y: rigBay.gate.y + 42 * Math.sin(rigBay.heading) };
		if (onSlab(point, center, 43, 91.5, rigBay.heading)) return 'pavement';
	}
	const site = terrain?.site;
	if (site && onSlab(point, site, site.width / 2, site.depth / 2, 0, 22)) return 'pavement';
	if (!hasBiomeGround(biome) && map.landmarks.some(function (p) {
		return p.kind === 'depot' && onSlab(point, p, p.radius, .6 * p.radius, p.rotation);
	})) return 'pavement';
	const dirt = hasBiomeGround(biome);
	for (const [index, road] of terrain?.roads.entries() ?? []) {
		const radius = dirt ? dirtRoadWidth(biome, index) / 2 : hardRoadRadius(index);
		if (road.some(function (to, i) {
			const from = road[i - 1];
			return from && roadDistance(point, from, to) <= radius;
		})) return dirt ? 'badlands' : 'pavement';
	}
	for (const compound of terrain?.compounds ?? []) {
		const apron = map.sites[compound.siteIndex];
		if (apron && onSlab(point, apron, 106, 85)) return 'pavement';
		for (const building of compound.buildings) {
			if (building.kind !== 'wall' && onSlab(point, building, building.width / 2 + 12, building.depth / 2 + 12)) return 'pavement';
		}
	}
	return biome;
};

interface Material {
	dust: string;
	opacity: number;
	duration: number;
	grains: readonly [string, string];
	count: number;
	stretch: number;
}
const materials: Record<Surface, Material> = {
	badlands: { dust: '#ffce96', opacity: .94, duration: .77, grains: ['#54301e', '#884828'], count: 9, stretch: 1.45 },
	volcanic: { dust: '#aca19f', opacity: .79, duration: .84, grains: ['#372b2d', '#59372e'], count: 8, stretch: 1.32 },
	tundra: { dust: '#faffff', opacity: 1, duration: .88, grains: ['#d2f2ff', '#ffffff'], count: 12, stretch: 1.1 },
	wetlands: { dust: '#b7c8aa', opacity: .38, duration: .32, grains: ['#483420', '#c7e4da'], count: 16, stretch: 1.5 },
	forest: { dust: '#d6b880', opacity: .51, duration: .55, grains: ['#354724', '#d5ac4b'], count: 8, stretch: 1.95 },
	steppe: { dust: '#ffe9bc', opacity: .71, duration: .72, grains: ['#805422', '#ffe497'], count: 10, stretch: 3.7 },
	crystal: { dust: '#e8d5ff', opacity: .72, duration: .59, grains: ['#49306a', '#f2dcff'], count: 9, stretch: 2.1 },
	pavement: { dust: '#d5d2c9', opacity: .42, duration: .32, grains: ['#514c46', '#c0bdb1'], count: 4, stretch: 1.25 },
};

interface Particle extends Point {
	born: number; life: number; color: Color; size: number;
	dx: number; dy: number; rise: number; spin: number;
}
interface Dust extends Particle { opacity: number }
interface Grain extends Particle { stretch: number; flutter: boolean; droplet: boolean }

export const createFootfallEffects = function () {
	const root = new Group(); root.name = 'footfalls';
	let owner: CombatStateView | undefined, time = 0;
	let map: MissionMap | undefined;
	const floor = function (x: number, y: number) { return groundHeight(map?.terrain, { x, y }); };
	const dust = createWeaponParticleBatch<Dust>('smoke', new PlaneGeometry(), 384, function (p, age, t, transform) {
		const spread = 1 - (1 - t) ** 4;
		const x = p.x + spread * p.dx, y = p.y + spread * p.dy;
		const diameter = p.size * (.31 + Math.sqrt(t));
		transform.position.set(x, floor(x, y) + diameter * .17 + p.rise * Math.sqrt(t), y);
		transform.rotation.z = p.spin * (.6 + t);
		transform.scale.set(diameter, diameter * .63, 1);
		return p.opacity * Math.min(1, .38 + age * 18) * (1 - t) ** 1.36;
	});
	const grains = createWeaponParticleBatch<Grain>('solid', new IcosahedronGeometry(.5), 512, function (p, age, t, transform, color) {
		const travel = p.flutter ? 1 - (1 - t) ** 2 : t;
		const sway = p.flutter ? .15 * Math.sin(age * p.spin) * t : 0;
		const x = p.x + travel * p.dx - sway * p.dy, y = p.y + travel * p.dy + sway * p.dx;
		const arc = 4 * t * (1 - t);
		transform.position.set(x, floor(x, y) + .6 + p.rise * arc, y);
		// Water stretches along the spray. Loose fragments tumble instead.
		if (p.droplet) {
			const pitch = Math.atan2(4 * p.rise * (1 - 2 * t), Math.hypot(p.dx, p.dy));
			transform.rotation.set(0, -Math.atan2(p.dy, p.dx), pitch, 'YXZ');
		} else {
			transform.rotation.set(p.spin * age, p.spin * (.5 + age * .7), p.spin * age * .4, 'XYZ');
			color.multiplyScalar(.84 + .27 * Math.cos(p.spin * age));
		}
		const size = p.size * Math.min(1, (1 - t) * 5);
		transform.scale.set(size * p.stretch, size * (p.flutter ? .25 : .73), size);
		return 1;
	});
	dust.mesh.name = 'footfall-dust'; grains.mesh.name = 'footfall-grains';
	dust.mesh.renderOrder = 1;
	root.add(dust.mesh, grains.mesh);

	const sync = function (state: CombatStateView) {
		const field = state.mission?.map;
		if (state !== owner || map !== field || state.time < time) { dust.clear(); grains.clear(); }
		owner = state; map = field; time = state.time;
	};
	const land = function (state: CombatStateView, { foot, side, size, impact }: Footfall) {
		sync(state);
		const surface = footfallSurface(map, foot);
		const material = materials[surface];
		const random = randomSource(mixSeed(mixSeed(Math.round(time * 1000), Math.round(foot.x)), Math.round(foot.y)));
		const force = Math.sqrt(impact);
		const scale = size * (.34 + .66 * force) * (surface === 'pavement' ? .72 : 1);
		// Vent from the outside edge of the shoe, with a few tufts at the heel.
		// Airborne material stays at the plant in world space as the rig moves on.
		const spray = function (angle: number, distance: number) {
			const dx = Math.cos(angle), dy = Math.sin(angle);
			const radius = (7 + random() * 5) * size;
			return { born: time, x: foot.x + dx * radius, y: foot.y + dy * radius, dx: dx * distance * scale, dy: dy * distance * scale };
		};
		for (let i = 0; i < 6; i++) {
			const angle = foot.angle + side * ((i + random()) * .7 - .28);
			dust.add({ ...spray(angle, 19 + random() * 18), color: new Color(material.dust).multiplyScalar(.7 + random() * .49),
				life: material.duration * (.76 + random() * .4), opacity: material.opacity * force, size: scale * (41 + random() * 21),
				rise: scale * (4 + random() * 9), spin: random() - .5 });
		}
		const flutter = surface === 'forest' || surface === 'steppe' || surface === 'tundra';
		for (let i = 0; i < Math.round(material.count * force); i++) {
			const angle = foot.angle + side * (random() * 4.5 - .5);
			const bright = random() < .5;
			const droplet = surface === 'wetlands' && bright;
			const life = (.28 + random() * .24) * (flutter ? 1.47 : 1) * Math.sqrt(scale);
			const width = surface === 'forest' ? 1.42 : surface === 'steppe' || droplet ? .65 : 1;
			grains.add({ ...spray(angle, 22 + random() * 33), color: new Color(material.grains[bright ? 1 : 0]),
				life, flutter, droplet, size: (1.1 + random() * 2.3) * scale * width, stretch: droplet ? 2.9 : material.stretch,
				rise: (flutter ? 43 : droplet ? 97 : 65) * life ** 2, spin: random() * 36 - 18 });
		}
	};
	return {
		root, land,
		update: function (state: CombatStateView, inSight: (x: number, y: number) => boolean, drawTime: number) {
			sync(state); dust.update(drawTime, inSight); grains.update(drawTime, inSight);
		},
		dispose: function () { dust.dispose(); grains.dispose(); root.removeFromParent(); owner = undefined; map = undefined; },
	};
};

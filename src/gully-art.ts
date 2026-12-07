import { Color, InstancedMesh, Object3D, Quaternion, Vector3, type BufferGeometry, type Material } from 'three';
import type { Biome, MissionMap } from './campaign-types';
import { terrainPointClear } from './field-terrain';
import type { Point } from './simulation';
import { groundHeight, groundNormal, type GullySurvey } from './terrain-elevation';
import { gullyTreatment } from './terrain-treatments';
import { randomSource } from './universe';

interface WashPigments {
	readonly sediment: readonly [fringe: string, fan: string, braid: string];
	readonly grain: readonly [dark: string, light: string];
	readonly streak: string;
}
const WASH_PIGMENTS: Readonly<Record<Biome, WashPigments>> = {
	volcanic: { sediment: ['#666363', '#76706b', '#797268'], grain: ['#393838', '#aa9a82'], streak: '#575456' },
	badlands: { sediment: ['#9f7954', '#b38d62', '#c49765'], grain: ['#674a37', '#d4ae80'], streak: '#896348' },
	tundra: { sediment: ['#789393', '#8fa4a1', '#a9b6a8'], grain: ['#55717a', '#d4d9c7'], streak: '#69888c' },
	wetlands: { sediment: ['#686757', '#8d8164', '#a5946f'], grain: ['#484b3d', '#b7a77c'], streak: '#6b6652' },
	forest: { sediment: ['#6b6247', '#827453', '#988167'], grain: ['#453e2d', '#aa946f'], streak: '#635841' },
	steppe: { sediment: ['#9c855e', '#b29362', '#cfb683'], grain: ['#746042', '#e2c894'], streak: '#a48c61' },
	crystal: { sediment: ['#887589', '#99889b', '#ad97a6'], grain: ['#574960', '#c6adb9'], streak: '#766480' },
};

const smooth = function (value: number) {
	const t = Math.max(0, Math.min(1, value));
	return t * t * (3 - 2 * t);
};
const meander = function (survey: GullySurvey, along: number) { return survey.bend * Math.sin(along / 260); };
const gullyPoint = function (survey: GullySurvey, along: number, across: number): Point {
	const v = across + meander(survey, along), { x: c, y: s } = survey.direction;
	return { x: survey.center.x + c * along - s * v, y: survey.center.y + s * along + c * v };
};

// Directional relief rides on the existing soil and vertex colors. Neither
// the surveyed surface nor its normal, geometry or collision is changed.
export const shadeGullyBanks = function (map: MissionMap, surface: BufferGeometry) {
	const terrain = map.terrain, survey = terrain?.elevation?.gully;
	if (!terrain || !survey || gullyTreatment(map.seed) !== 'relief') return;
	const positions = surface.getAttribute('position'), colors = surface.getAttribute('color');
	const { center, direction: { x: c, y: s }, halfLength, bank } = survey;
	const cuts = { obstacles: terrain.obstacles.filter(function (o) { return o.kind === 'fissure' || o.kind === 'channel'; }) };
	for (let i = 0; i < positions.count; i++) {
		const x = positions.getX(i) + map.width / 2, y = map.height / 2 - positions.getY(i);
		const dx = x - center.x, dy = y - center.y;
		const along = dx * c + dy * s, across = dy * c - dx * s - meander(survey, along);
		const envelope = smooth((halfLength + 65 - Math.abs(along)) / 210) * smooth((bank + 125 - Math.abs(across)) / 135);
		if (envelope === 0) continue;
		const height = positions.getZ(i);
		const probe = function (offset: number) {
			const p = { x: x - s * offset, y: y + c * offset };
			if (p.x < 0 || p.y < 0 || p.x > map.width || p.y > map.height || !terrainPointClear(cuts, p, 0)) return height;
			return groundHeight(terrain, p);
		};
		const crossGrade = (probe(45) - probe(-45)) / 90;
		const shelter = Math.max(0, (probe(205) + probe(-205)) * .5 - height);
		const target = Math.min(1.78, Math.max(.40, 1 + crossGrade * 1.5 - shelter / 125));
		const gain = 1 + (target - 1) * envelope;
		colors.setXYZ(i, colors.getX(i) * gain * (1 + Math.max(0, gain - 1) * .12), colors.getY(i) * gain,
			colors.getZ(i) * gain * (1 + Math.max(0, 1 - gain) * .14));
	}
	colors.needsUpdate = true;
};

export const paintGullyWash = function (ctx: CanvasRenderingContext2D, map: MissionMap) {
	const survey = map.terrain?.elevation?.gully;
	if (!survey || gullyTreatment(map.seed) !== 'wash') return;
	const pigments = WASH_PIGMENTS[map.biome], random = randomSource(map.seed ^ 6413);
	const half = survey.halfLength * .85;
	const point = function (a: number, v: number) { return gullyPoint(survey, a, v); };
	const winding = function (a: number) { return 21 * Math.sin(a / 121 + 2) + 11 * Math.sin(a / 69); };
	const width = function (a: number) { return (64 + 29 * Math.sin(a / 137 + 1) + 12 * Math.sin(a / 73)) * smooth((half - Math.abs(a)) / 145); };
	const path = function (points: readonly Point[]) {
		ctx.beginPath();
		for (const [i, p] of points.entries()) { if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); }
	};
	ctx.save();
	// Unlined edges break into shallow fans, narrow braids and mineral flecks.
	for (const [scale, color, opacity] of [[1.85, pigments.sediment[0], .14], [1.22, pigments.sediment[1], .25], [.75, pigments.sediment[2], .22]] as const) {
		const edge: Point[] = [];
		for (const side of [-1, 1]) for (let i = 0; i <= 64; i++) {
			const a = side * half * (1 - i / 32), phase = 4 + side;
			const ripple = .5 * Math.sin(a * .011 + phase) + .33 * Math.sin(a * .037 + phase * 1.7) + .17 * Math.sin(a * .071 + phase * .5);
			edge.push(point(a, winding(a) + side * width(a) * scale * (1 + ripple * .25)));
		}
		ctx.globalAlpha = opacity; ctx.fillStyle = color; path(edge); ctx.closePath(); ctx.fill();
	}
	for (let i = 0; i < 75; i++) {
		const a = (random() - .5) * half * 1.7, v = winding(a) + (random() - .5) * width(a) * 2.25;
		const span = 20 + random() ** 2 * 110;
		ctx.globalAlpha = (.12 + random() * .18) * smooth((half - Math.abs(a)) / 190);
		ctx.fillStyle = pigments.grain[i % 3 ? 1 : 0];
		path([point(a, v), point(a + span * .4, v + 2 + Math.sin(a * .04) * 7), point(a + span * .74, v - 1),
			point(a + span, v + 5), point(a + span * .59, v + 3 + random() * 9)]);
		ctx.closePath(); ctx.fill();
	}
	const angle = Math.atan2(survey.direction.y, survey.direction.x);
	for (let i = 0; i < 5700; i++) {
		const a = (random() - .5) * half * 2, lens = width(a), offset = (random() - .5) * lens * 2.85;
		if (lens < 10) continue;
		const { x, y } = point(a, winding(a) + offset);
		ctx.fillStyle = pigments.grain[i % 3 ? 0 : 1];
		ctx.globalAlpha = (.08 + random() * .27) * smooth((half - Math.abs(a)) / 175) * smooth((lens * 1.43 - Math.abs(offset)) / 30);
		ctx.save(); ctx.translate(x, y); ctx.rotate(angle + (random() - .5) * 1.2);
		ctx.fillRect(0, 0, 1 + random() ** 3 * 11, 1 + random() * 4); ctx.restore();
	}
	ctx.strokeStyle = pigments.streak;
	ctx.lineCap = 'round';
	for (const side of [-1, 1]) for (let i = 0; i < 14; i++) {
		const a = (random() - .5) * half * 1.8, length = (.3 + random() * .53) * survey.bank, drift = (random() - .45) * 175;
		path([point(a + drift, side * (length + 62)), point(a + drift * .6 + 8, side * (length * .6 + 62)), point(a, side * 68)]);
		ctx.globalAlpha = .17 + random() * .16; ctx.lineWidth = 3 + random() * 8; ctx.stroke();
	}
	ctx.restore();
};

const roadDistance = function (p: Point, from: Point, to: Point) {
	const dx = to.x - from.x, dy = to.y - from.y, lenSq = dx * dx + dy * dy;
	const t = lenSq === 0 ? 0 : Math.min(1, Math.max(0, ((p.x - from.x) * dx + (p.y - from.y) * dy) / lenSq));
	return Math.hypot(p.x - from.x - dx * t, p.y - from.y - dy * t);
};

export const createGullyScree = function (map: MissionMap, shape: BufferGeometry, material: Material) {
	const terrain = map.terrain, survey = terrain?.elevation?.gully;
	if (!terrain || !survey || gullyTreatment(map.seed) !== 'wash') return undefined;
	const random = randomSource(map.seed ^ 19312), stones: { point: Point; radius: number; yaw: number; tint: number }[] = [];
	const footings = terrain.site ? { obstacles: [...terrain.obstacles, terrain.site] } : terrain;
	const pads = [{ ...map.drop, radius: 215 }, { ...map.extraction, radius: 166 },
		...map.sites.map(function (p) { return { ...p, radius: 125 }; })];
	for (let i = 0; i < 34; i++) {
		const a = (random() - .5) * survey.halfLength * 1.5, v = (i % 4 === 0 ? -1 : 1) * (54 + random() ** 1.5 * 91);
		const count = 2 + Math.floor(random() * 7);
		for (let j = 0; j < count; j++) {
			const point = gullyPoint(survey, a + (random() - .5) * 44, v + (random() - .5) * 22);
			const radius = 1.7 + random() ** 1.7 * (j === 0 ? 14 : 7), yaw = random() * Math.PI * 2, tint = random();
			const margin = radius * 1.25;
			if (point.x < margin || point.x > map.width - margin || point.y < margin || point.y > map.height - margin) continue;
			if (!terrainPointClear(footings, point, margin) || pads.some(function (p) { return Math.hypot(point.x - p.x, point.y - p.y) < p.radius + margin; })) continue;
			// Leave even worn road shoulders and marked crossings clear of raised gravel.
			if (terrain.roads.some(function (road) {
				return road.some(function (to, k) { const from = road[k - 1]; return from && roadDistance(point, from, to) < 60 + margin; });
			})) continue;
			stones.push({ point, radius, yaw, tint });
		}
	}
	if (!stones.length) return undefined;
	const mesh = new InstancedMesh(shape, material, stones.length);
	mesh.name = 'gully-scree'; mesh.receiveShadow = true;
	const scratch = new Object3D(), up = new Vector3(0, 1, 0), normal = new Vector3(), spin = new Quaternion();
	const pigments = WASH_PIGMENTS[map.biome], dark = new Color(pigments.grain[0]), light = new Color(pigments.grain[1]), paint = new Color();
	for (const [i, { point, radius, yaw, tint }] of stones.entries()) {
		const grade = groundNormal(terrain, point);
		scratch.position.set(point.x, groundHeight(terrain, point), point.y);
		scratch.quaternion.setFromUnitVectors(up, normal.set(grade.x, grade.elevation, grade.y)).multiply(spin.setFromAxisAngle(up, yaw));
		scratch.scale.set(radius * 1.25, radius * .58, radius * .68); scratch.updateMatrix();
		mesh.setMatrixAt(i, scratch.matrix); mesh.setColorAt(i, paint.copy(dark).lerp(light, .18 + tint * .52));
	}
	return mesh;
};

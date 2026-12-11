import { createBiomeLayout, type TerrainMap } from './biome-layout';
import { planCommanderTransfer } from './commander-transfer';
import type { Biome, Contract } from './campaign-types';
import type { TerrainObstacle } from './field-terrain';
import { spreadDistrictCount } from './mission-layout-policy';
import { objectiveSitePlan, placeObjectiveSite } from './objective-sites';
import type { Point } from './simulation';
import { mixSeed, randomSource } from './universe';

// District positions and road junctions are surveyed in metres. Rotations
// and reflections move the whole road network, including its crossings.
export const createSpreadField = function (contract: Contract, biome: Biome, baseWidth: number, baseHeight: number) {
	const fiveSites = spreadDistrictCount(contract.kind) === 5;
	const scale = fiveSites || contract.kind === 'raid' ? Math.SQRT2 : 1;
	const width = Math.round(2 * baseWidth * scale), height = Math.round(2 * baseHeight * scale);
	const random = randomSource(mixSeed(contract.seed, 0x44495354));
	const between = function (lo: number, hi: number) { return Math.round(lo + random() * (hi - lo)); };
	const turn = random() < .5, east = random() < .5 ? -1 : 1, south = random() < .5 ? -1 : 1;
	const point = function (x: number, y: number): Point {
		return { x: Math.round(width / 2 + east * (turn ? y : x) * scale), y: Math.round(height / 2 + south * (turn ? x : y) * scale) };
	};
	const footprint = function (breadth: number, length: number) {
		return { width: turn ? length : breadth, depth: turn ? breadth : length };
	};
	const district = function (x: number, y: number) {
		return { x: x + between(-160, 160), y: y + between(-165, 165) };
	};
	// The transmitter sits on the southern approach. Reaching a firing lane
	// costs a detour from the direct drop-to-cache line even on open ground.
	const near = contract.reserveFlight ? district(-1000, 2690) : district(-1510, 790);
	const depot = fiveSites ? district(2390, 960) : district(2850, 1370), remote = district(1520, -2400);
	const first = point(near.x, near.y), second = point(depot.x, depot.y), objective = point(remote.x, remote.y);
	const drop = contract.commanderTransfer ? point(between(1420, 1680), between(2850, 3080)) : point(between(-3130, -2890), between(2440, 2750));
	const extraction = point(between(-2950, -2630), between(-2390, -2050));

	const north = between(-1410, -1110), southPass = between(890, 1170);
	const northWest = point(-670, north), northEast = point(680, north);
	const southWest = point(-670, southPass), southEast = point(680, southPass);
	const plan = objectiveSitePlan(contract);
	const layout = plan && placeObjectiveSite(plan, function (x, y) { return point(remote.x + x, remote.y + y); }, footprint);
	// The west approach meets the main gate. The east-bank haul road
	// approaches the service entrance from the open ground below the yard.
	const frontage = remote.x + (plan ? plan.bounds.west - 120 : -510);
	const service = remote.y + (plan ? plan.bounds.north + plan.bounds.depth + 115 : 460);
	const dispatchRoad = contract.commanderTransfer ? [drop, point(depot.x - 360, depot.y + 740), second]
		: [drop, point(near.x - 770, near.y + between(330, 520)), first];
	const depotBend = point(depot.x - 680, depot.y + between(-75, 175));
	const haulRoad = [first, southWest, southEast, depotBend, second];
	const deliveryRoad = [second, point(depot.x + between(-410, -200), depot.y - 690), point(remote.x + 450, north + 680),
		point(frontage, service), ...(layout?.service ?? [objective])];
	const roads = [
		dispatchRoad, haulRoad, deliveryRoad,
		[extraction, point(between(-1880, -1650), north - 180), northWest, northEast,
			point(frontage, north), point(frontage, remote.y), ...(layout?.avenue ?? [objective])],
		contract.commanderTransfer ? [drop, point(1200, southPass + 610), southEast] : [drop, point(between(-2940, -2670), between(-460, -250)), northWest],
		[southWest, point(-865, between(-250, 240)), northWest],
		[southEast, point(875, between(-250, 240)), northEast],
		...(layout?.streets ?? []),
	];
	// The drop faces two separate approaches. A pilot can go to the departure
	// motor pool or take the dry road directly to the crossing.
	const commanderRoute = contract.commanderTransfer ? planCommanderTransfer(contract.tier, second, depotBend, southEast, southWest, first) : undefined;
	const sites = commanderRoute ? [second, objective, first] : [first, second, objective];
	const obstacles: TerrainObstacle[] = [...(layout?.buildings ?? [])];
	const cover: TerrainObstacle[] = [];
	const halfAcross = turn ? baseHeight : baseWidth, halfAlong = turn ? baseWidth : baseHeight;
	// The alarm diverts the ship to an exposed perimeter pad on the cache
	// bank. Keep the approach road clear and the reserve flight off the map.
	const alarmPickup = contract.reserveFlight ? point(Math.min(remote.x + 1450, halfAcross - 590), -halfAlong + 540) : undefined;
	if (alarmPickup) roads.push([objective, alarmPickup]);
	if (contract.kind === 'raid') {
		const pumps = point(near.x + between(-260, -110), near.y - between(1030, 1230));
		sites.push(pumps);
		// The loading shed divides the two yards. Its service road turns
		// around the east end, with a second entrance from the north.
		obstacles.push({ ...point(near.x - 90, near.y - 555), ...footprint(250, 100), kind: 'hangar', height: 115 });
		roads.push([first, point(near.x + 225, near.y - 365), point(near.x + 225, near.y - 730), pumps],
			[pumps, point(-1420, north + 350), northWest]);
	} else if (fiveSites) {
		// Two outlying posts bracket the eastern ridge. The southern spur
		// branches before the freight yard; the north road rejoins the main
		// station. Either can be reached directly by the outer perimeter road.
		const outer = Math.min(3990, halfAcross - 340), extent = Math.min(3980, halfAlong - 340);
		const southX = outer - between(0, 90), northX = outer - between(15, 110);
		const southEnd = point(southX, extent), northEnd = point(northX, -extent);
		sites.push(southEnd, northEnd);
		roads.push([southEast, point(depot.x - 710, southPass + 1020), southEnd],
			[second, point(depot.x + 520, depot.y + 290), southEnd],
			[southEnd, point(outer - 305, extent - 780), point(outer - 510, between(-150, 240)), point(outer - 160, -extent + 650), northEnd],
			[northEnd, point(remote.x + 885, -extent + 230), objective]);
		cover.push({ ...point(southX - 440, extent - 610), ...footprint(176, 92), kind: 'shed', height: 78 },
			{ ...point(northX - 505, -extent + 375), ...footprint(182, 124), kind: 'outcrop', height: 110 });
	}

	const cut = function (x: number, breadth: number, kind: 'fissure' | 'channel') {
		const end = halfAlong - 220, halfCrossing = 175 / scale;
		for (const [low, high] of [[-end, north - halfCrossing], [north + halfCrossing, southPass - halfCrossing], [southPass + halfCrossing, end]] as const) {
			obstacles.push({ ...point(x + between(-28, 28), (low + high) / 2),
				...footprint(breadth, Math.round((high - low) * scale)), kind, height: 0 });
		}
	};
	if (biome === 'badlands' || biome === 'volcanic' || biome === 'tundra') {
		cut(0, biome === 'badlands' ? 222 : 204, 'fissure');
		// Survey sheds overlook the crossings. Outcrops or conifers line the
		// approaches and offer local cover between the outposts.
		const landmarks = [[-1060, southPass + 260], [880, southPass - 250], [-910, north + 285], [940, north - 285],
			[-2420, 1840], [-2300, 1710], [-2090, -120], [2090, 210], [2420, -765], [2260, -890],
			[-2340, -1480], [-2200, -1600], [2380, -1880], [2560, -1750]] as const;
		for (const [index, [x, y]] of landmarks.entries()) {
			const kind = index < 4 ? 'shed' : biome === 'tundra' ? 'tree' : 'outcrop';
			const size = kind === 'shed' ? between(115, 170) : kind === 'tree' ? between(42, 72) : between(105, 196);
			cover.push({ ...point(x + between(-55, 55), y + between(-45, 45)), ...footprint(size, Math.round(size * .73)),
				kind, height: kind === 'outcrop' ? between(55, 109) : between(72, 112) });
		}
	} else {
		if (biome === 'wetlands') { cut(-230, 224, 'channel'); cut(245, 235, 'channel'); }
		// Survey the regional groves, crystal pockets, turbine rows or pump
		// sheds across the greater span. Individual footprints stay rig-scale.
		const sampleSpan = 3600;
		const regional = createBiomeLayout(biome, contract, sampleSpan, sampleSpan, false, between);
		for (const feature of regional.cover) {
			cover.push({ ...feature, x: Math.round(feature.x / sampleSpan * width), y: Math.round(feature.y / sampleSpan * height) });
		}
	}
	const map: TerrainMap = { seed: contract.seed, biome, width, height, drop, extraction: contract.kind === 'escort' ? point(frontage, remote.y) : alarmPickup ?? extraction, objective: commanderRoute ? first : objective, sites, landmarks: [],
		...(commanderRoute ? { commanderRoute } : {}),
		...(contract.kind === 'escort' ? { convoyRoute: [...haulRoad, ...deliveryRoad.slice(1)] } : {}),
		terrain: { roads, obstacles, ...(layout ? { site: layout.site } : {}) } };
	return { map, cover };
};

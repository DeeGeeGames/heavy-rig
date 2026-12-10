import { expect, test } from 'bun:test';
import { Box3 } from 'three';
import { aircraftGroundClearance } from '../src/combat-spatial';
import { createFrontierLife } from '../src/frontier-life';
import { listeningPostSite } from '../src/frontier-life-sites';
import { generateMissionMap } from '../src/missions';
import { situationContract } from '../src/situation-sim';
import { groundHeight } from '../src/terrain-elevation';

test('aircraft cruising over a Borealis shelter clear the complete rooftop receiver', function () {
	for (const seed of [7, 9, 283191706]) {
		const map = generateMissionMap(situationContract({ kind: 'recovery', planetId: 'borealis', tier: 1, frame: 'warden', wing: [] }, seed));
		const terrain = map.terrain;
		if (!terrain) throw new Error('Missing tundra terrain');
		const shed = listeningPostSite({ ...map, terrain }), life = createFrontierLife(map);
		if (!shed || !life) throw new Error('Missing listening post on the surveyed route');
		try {
			const dish = life.staticArt.getObjectByName('Borealis directional listening dish');
			if (!dish) throw new Error('Missing receiver');
			const mast = new Box3().setFromObject(dish, true);
			const ground = groundHeight(terrain, shed);
			expect(mast.max.y).toBeGreaterThan(ground + shed.height + 10);
			for (const kind of ['helicopter', 'vtol'] as const) {
				const clearance = aircraftGroundClearance(kind);
				if (clearance > shed.height) expect(mast.max.y).toBeLessThan(ground + clearance);
			}
			expect(mast.min.x).toBeGreaterThanOrEqual(shed.x - shed.width / 2);
			expect(mast.max.x).toBeLessThanOrEqual(shed.x + shed.width / 2);
			expect(mast.min.z).toBeGreaterThanOrEqual(shed.y - shed.depth / 2);
			expect(mast.max.z).toBeLessThanOrEqual(shed.y + shed.depth / 2);
		} finally { life.dispose(); }
	}
});

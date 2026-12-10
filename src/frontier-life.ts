import { createBiomeLifeLayer, type BiomeLife } from './biome-life-layer';
import type { MissionMap } from './campaign-types';
import { addListeningPost, addSulfideSeam, addWaterMain } from './frontier-life-art';
import { makeDustVeil, makeSpindrift, makeVentSteam } from './frontier-life-atmosphere';
import { distance, listeningPostSite, steamVentSite, waterMainSite } from './frontier-life-sites';
import type { Point } from './simulation';
import { randomSource } from './universe';

const anchoredLife = function (layer: ReturnType<typeof createBiomeLifeLayer>, at: Point, animate: (time: number) => void): BiomeLife {
	layer.liveArt.userData['nativeEffects'] = true;
	layer.liveArt.visible = false;
	animate(0);
	return {
		...layer,
		update: function (time, observer, inSight) {
			layer.liveArt.visible = distance(observer, at) < 2200 && inSight(at);
			if (layer.liveArt.visible) animate(time % 6);
		},
	};
};

export const createFrontierLife = function (map: MissionMap): BiomeLife | undefined {
	const terrain = map.terrain;
	if ((map.biome !== 'badlands' && map.biome !== 'volcanic' && map.biome !== 'tundra') || !terrain?.elevation) return undefined;
	const field = { ...map, terrain };
	const random = randomSource(map.seed ^ 0x6b21f0);
	switch (map.biome) {
		case 'badlands': {
			const site = waterMainSite(field);
			if (!site) return undefined;
			const layer = createBiomeLifeLayer();
			addWaterMain(layer.staticArt, terrain, site);
			return anchoredLife(layer, site.origin, makeDustVeil(layer.liveArt, terrain, site, random));
		}
		case 'volcanic': {
			const site = steamVentSite(field);
			if (!site) return undefined;
			const layer = createBiomeLifeLayer();
			addSulfideSeam(layer.staticArt, terrain, site);
			return anchoredLife(layer, site, makeVentSteam(layer.liveArt, terrain, site, random));
		}
		case 'tundra': {
			const shed = listeningPostSite(field);
			if (!shed) return undefined;
			const layer = createBiomeLifeLayer();
			addListeningPost(layer.staticArt, terrain, shed);
			return anchoredLife(layer, shed, makeSpindrift(layer.liveArt, terrain, shed, random));
		}
		default: return undefined;
	}
};

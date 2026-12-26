import { Color, SRGBColorSpace } from 'three';
import { FACTIONS, type FactionDefinition } from './campaign';
import type { FactionId } from './campaign-types';

export const CONFLICT_COLOR = '#ff5252';

const hue = function (color: string) {
	return new Color(color).getHSL({ h: 0, s: 0, l: 0 }, SRGBColorSpace).h * 360;
};

// Reserve red first, then keep every distinct faction hue before assigning
// substitutes. Use the full roster so conquests never recolor surviving factions.
const used = [hue(CONFLICT_COLOR)];
const available = function (candidate: number) {
	return used.every(function (other) {
		const gap = Math.abs(candidate - other);
		return Math.min(gap, 360 - gap) >= 25;
	});
};
const palette = new Map<FactionId, FactionDefinition>();
for (const faction of FACTIONS) {
	const angle = hue(faction.color);
	if (!available(angle)) continue;
	used.push(angle);
	palette.set(faction.id, faction);
}
const fallbackHues = Array.from({ length: 72 }, function (_, index) { return (85 + index * 5) % 360; });
for (const faction of FACTIONS) {
	if (palette.has(faction.id)) continue;
	const angle = fallbackHues.find(available);
	if (angle === undefined) throw new Error('No distinct starmap hue available');
	used.push(angle);
	palette.set(faction.id, { ...faction, color: `hsl(${angle} 70% 68%)` });
}

export const mapFaction = function (id: FactionId) {
	const faction = palette.get(id);
	if (!faction) throw new Error(`Unknown map faction: ${id}`);
	return faction;
};
export const mapFactions = FACTIONS.map(function ({ id }) { return mapFaction(id); });

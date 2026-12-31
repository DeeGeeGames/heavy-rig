import { html } from 'lit-html';
import type { Rarity } from './rigs';

export const RARITY_COLORS = {
	Common: '#e0e5eb',
	Uncommon: '#76e694',
	Rare: '#64b5ff',
	Exceptional: '#cd94ff',
	Legendary: '#ffab43',
} as const satisfies Record<Rarity, string>;

export const rarityLabel = function (rarity: Rarity) {
	return html`<span class="rig-rarity" style="color:${RARITY_COLORS[rarity]}">${rarity}</span>`;
};

import type { FactionId } from './campaign-types';

export const B17_PAINT = { layout: 'caps', primary: '#943932', secondary: '#353c42', serial: 'B-17' } as const;
export const FREEHOLDS_SHOULDER_CAPS = { layout: 'caps', primary: '#2B6046', secondary: '#DEBF72' } as const;

export const PAINT_LAYOUTS = [
	{ id: 'field', label: 'Field Issue', colors: { freeholds: ['#72865D'], combine: ['#AB5851'], accord: ['#5F7F9E'], directorate: ['#A03B4B'], exchange: ['#288C99'], covenant: ['#735193'] } },
	{ id: 'caps', label: 'Shoulder Caps', colors: { freeholds: [FREEHOLDS_SHOULDER_CAPS.primary, FREEHOLDS_SHOULDER_CAPS.secondary], combine: ['#833E3D', '#E9AB4F'], accord: ['#33496D', '#D4E4ED'], directorate: ['#872537', '#F1C8BB'], exchange: ['#166172', '#68DCE3'], covenant: ['#44285F', '#D4ADE8'] } },
	{ id: 'pale', label: 'Pale Hull', colors: { freeholds: ['#DDD7B4', '#447553'], combine: ['#E6DCCA', '#B4544E'], accord: ['#DDE7EC', '#4265A6'], directorate: ['#ECD8CC', '#9C3449'], exchange: ['#BEE5DB', '#236070'], covenant: ['#DCD2E2', '#814D9B'] } },
	{ id: 'beacon', label: 'Beacon Hull', colors: { freeholds: ['#363C41', '#8CC9A1'], combine: ['#363C41', '#E78B40'], accord: ['#363C41', '#98ACE5'], directorate: ['#363C41', '#ED7884'], exchange: ['#363C41', '#56D5DE'], covenant: ['#363C41', '#C691EB'] } },
	{ id: 'flank', label: 'Split Flank', colors: { freeholds: ['#9BAE82', '#99594E'], combine: ['#D59F49', '#454C52'], accord: ['#6389B0', '#E6BE5A'], directorate: ['#C95161', '#462C3C'], exchange: ['#45B4BC', '#344A5C'], covenant: ['#9663B6', '#D69053'] } },
] as const satisfies readonly { id: string; label: string; colors: Record<FactionId, readonly [string, string?]> }[];

export type PaintLayoutId = typeof PAINT_LAYOUTS[number]['id'];
export type PaintZone = 'hull' | 'shoulder' | 'arm' | 'leg' | 'pelvis';
export type PaintSide = 'left' | 'right' | 'center';
export interface SolidMechPaint {
	readonly serial?: 'B-17';
	readonly layout: PaintLayoutId;
	readonly primary: string;
	readonly secondary: string;
}

// The same paint assignment works on fixed armor, interchangeable housings and
// procedural fallback models. Each chassis identifies its own physical panels.
export const paintColorForZone = function (paint: SolidMechPaint, zone: PaintZone, side: PaintSide): string {
	switch (paint.layout) {
		case 'field': return paint.primary;
		case 'caps': return zone === 'shoulder' ? paint.secondary : paint.primary;
		case 'pale': return zone === 'hull' || zone === 'shoulder' ? paint.primary : paint.secondary;
		case 'beacon': return zone === 'hull' ? paint.secondary : paint.primary;
		case 'flank': return side === 'right' ? paint.secondary : paint.primary;
	}
};

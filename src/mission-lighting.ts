import { DEFAULT_TIME_OF_DAY, type TimeOfDay } from './time-of-day';

type Channels = readonly [number, number, number];

interface FieldGrade {
	shadows: Channels;
	highlights: Channels;
	lift: Channels;
	preserveEmissives?: boolean;
}

export interface MissionLighting {
	sun?: string;
	sky?: string;
	haze?: string;
	hemisphere: string;
	key: number;
	ambient: number;
	fill: number;
	atlasKey: number;
	atlasAmbient: number;
	direction: Channels;
	grade?: FieldGrade;
	fogTint?: { unexplored: Channels; remembered: Channels; relief: number };
}

// A slightly warm key and cool bounce keep broad plates legible. Twilight uses
// its own key direction and grade rather than tinting the same daylight render.
const lighting: Readonly<Record<TimeOfDay, MissionLighting>> = {
	dawn: {
		sun: '#ffcfb0', sky: '#605a76', haze: '#9b7e87', hemisphere: '#a1b9df',
		key: 2.9, ambient: 1.11, fill: .66, atlasKey: 1.95, atlasAmbient: .78,
		direction: [830, 418, -540],
		grade: { shadows: [.78, .83, 1.23], highlights: [1.15, .99, 1.1], lift: [.027, .017, .032] },
	},
	day: {
		hemisphere: '#d5e3e7', key: 2.65, ambient: 1.32, fill: .83, atlasKey: 1.75, atlasAmbient: .85,
		direction: [-490, 900, 515],
	},
	dusk: {
		sun: '#ffac56', sky: '#53343d', haze: '#a67560', hemisphere: '#ac9bcb',
		key: 3.16, ambient: .92, fill: .61, atlasKey: 1.9, atlasAmbient: .64,
		direction: [-745, 325, 680],
		grade: { shadows: [1.11, .75, .86], highlights: [1.36, 1.04, .75], lift: [.035, .012, .023] },
	},
	night: {
		sun: '#9bc3ff', sky: '#0a1324', haze: '#1c2a43', hemisphere: '#9bb5e4',
		key: 1.38, ambient: .84, fill: .37, atlasKey: .95, atlasAmbient: .67,
		direction: [-600, 820, 375],
		grade: { shadows: [.32, .48, .68], highlights: [.49, .65, .86], lift: [.008, .016, .024], preserveEmissives: true },
		fogTint: { unexplored: [.024, .035, .05], remembered: [.026, .036, .051], relief: .53 },
	},
};

export const missionLighting = function (time: TimeOfDay | undefined) { return lighting[time ?? DEFAULT_TIME_OF_DAY]; };

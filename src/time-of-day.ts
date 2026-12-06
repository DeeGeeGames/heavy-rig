export const TIME_OF_DAY_NAMES = {
	dawn: 'Dawn', day: 'Midday', dusk: 'Dusk', night: 'Night',
} as const;

export type TimeOfDay = keyof typeof TIME_OF_DAY_NAMES;
export const DEFAULT_TIME_OF_DAY: TimeOfDay = 'day';

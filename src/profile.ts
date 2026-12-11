import { defaultKeyboard, defaultController, parseKeyboard, parseController, type KeyboardBindings, type ControllerBindings } from './bindings';
import { parseFireGroups, type FireGroupSettings } from './fire-groups';
import type { SprintMode } from './sprint';
import type { Difficulty } from './operation';
import { isLiveryPresetId, type LiveryPresetId } from './mech-skin';
export type LegControls = 'tank' | 'arcade';
export type TorsoAim = 'rotate' | 'point';
export interface Settings {
	fireGroups?: FireGroupSettings;
	legControls: LegControls;
	torsoAim: TorsoAim;
	keyboard: KeyboardBindings;
	controller: ControllerBindings;
	keyboardSprintMode: SprintMode;
	controllerSprintMode: SprintMode;
	master: number;
	music: number;
	effects: number;
	touchControls: boolean;
	couchUI: boolean;
	vibration: boolean;
	difficulty: Difficulty;
	mechSkin: LiveryPresetId;
}
export interface OperationRecord {
	difficulty: Difficulty;
	won: boolean;
	score: number;
	rank: string;
	kills: number;
	wave: number;
	time: number;
	relay: number;
}
export interface Profile { settings: Settings; records: OperationRecord[]; bests: OperationRecord[]; instantActionBriefed?: true }
const STORAGE_KEY = 'heavy-rig:profile:v1';
export const defaultSettings = function (): Settings {
	return { legControls: 'arcade', torsoAim: 'point', keyboard: defaultKeyboard(), controller: defaultController(), keyboardSprintMode: 'hold', controllerSprintMode: 'toggle', master: 0.8, music: 0.55, effects: 0.85, touchControls: false, couchUI: false, vibration: true, difficulty: 'standard', mechSkin: 'freeholds' };
};
export const isDifficulty = function (value: unknown): value is Difficulty { return value === 'story' || value === 'standard' || value === 'veteran'; };
const object = function (value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null && !Array.isArray(value); };
const bounded = function (value: unknown, fallback: number, max = 1) { return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(0, value)) : fallback; };
const isRecord = function (value: unknown): value is OperationRecord {
	if (!object(value)) return false;
	return isDifficulty(value['difficulty']) && typeof value['won'] === 'boolean' && typeof value['rank'] === 'string' && value['rank'].length < 32
		&& ['score', 'kills', 'wave', 'time', 'relay'].every(function (key) { const number = value[key]; return typeof number === 'number' && Number.isFinite(number) && number >= 0 && number <= 1e9; });
};
const bestRecords = function (records: readonly OperationRecord[]): OperationRecord[] {
	return (['story', 'standard', 'veteran'] as const).flatMap(function (difficulty) {
		const best = records.filter(function (record) { return record.difficulty === difficulty; }).sort(function (a, b) { return b.score - a.score; })[0];
		return best ? [best] : [];
	});
};
export const addOperationRecord = function (profile: Profile, record: OperationRecord): Profile {
	return { ...profile, records: [record, ...profile.records].slice(0, 8), bests: bestRecords([record, ...profile.bests]) };
};
export const parseProfile = function (raw: string | null): Profile {
	const defaults: Profile = { settings: defaultSettings(), records: [], bests: [] };
	if (!raw) return defaults;
	try {
		const parsed: unknown = JSON.parse(raw);
		if (!object(parsed)) return defaults;
		if (parsed['instantActionBriefed'] === true) defaults.instantActionBriefed = true;
		const settings = parsed['settings'];
		if (object(settings)) defaults.settings = {
			legControls: settings['legControls'] === 'tank' || settings['legControls'] === 'arcade'
				? settings['legControls'] : settings['controlMode'] === 'simulation' ? 'tank' : 'arcade',
			torsoAim: settings['torsoAim'] === 'rotate' || settings['torsoAim'] === 'point'
				? settings['torsoAim'] : settings['controlMode'] === 'simulation' ? 'rotate' : 'point',
			...(settings['fireGroups'] ? { fireGroups: parseFireGroups(settings['fireGroups']) } : {}),
			keyboard: parseKeyboard(settings['keyboard']), controller: parseController(settings['controller']),
			keyboardSprintMode: settings['keyboardSprintMode'] === 'toggle' ? 'toggle' : 'hold',
			controllerSprintMode: settings['controllerSprintMode'] === 'hold' ? 'hold' : 'toggle',
			master: bounded(settings['master'], defaults.settings.master), music: bounded(settings['music'], defaults.settings.music), effects: bounded(settings['effects'], defaults.settings.effects),
			touchControls: settings['touchControls'] === true,
			couchUI: settings['couchUI'] === true, vibration: settings['vibration'] !== false,
			difficulty: isDifficulty(settings['difficulty']) ? settings['difficulty'] : 'standard',
			mechSkin: isLiveryPresetId(settings['mechSkin']) ? settings['mechSkin'] : defaults.settings.mechSkin,
		};
		const records = parsed['records'];
		if (Array.isArray(records)) defaults.records = records.filter(isRecord).slice(0, 8);
		const bests = parsed['bests'];
		const candidates = [...defaults.records, ...(Array.isArray(bests) ? bests.filter(isRecord) : [])];
		defaults.bests = bestRecords(candidates);
		return defaults;
	} catch { return defaults; }
};
export const readProfile = function (): Profile {
	try { return parseProfile(localStorage.getItem(STORAGE_KEY)); } catch { return parseProfile(null); }
};
export const saveProfile = function (profile: Profile): boolean {
	try { localStorage.setItem(STORAGE_KEY, JSON.stringify(profile)); return true; } catch { return false; }
};

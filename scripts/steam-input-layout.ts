import { steamActions, steamActionSets } from '../desktop/steam-input-actions';
import type { SteamInputContext } from '../src/steam-input';

type Vdf = readonly (readonly [string, string | Vdf])[];
const format = function (entries: Vdf, indent = ''): string {
	return entries.map(function ([key, value]) {
		return typeof value === 'string' ? `${indent}"${key}" "${value}"\n`
			: `${indent}"${key}"\n${indent}{\n${format(value, indent + '\t')}${indent}}\n`;
	}).join('');
};
const contexts = ['menu', 'gameplay'] as const;
const types = [
	'controller_neptune', 'controller_xboxone', 'controller_xbox360', 'controller_ps4', 'controller_ps5',
	'controller_switch_pro', 'controller_generic', 'controller_steamcontroller_gordon',
] as const;

const layout = function (controller: typeof types[number]): string {
	const groups: [string, string | Vdf][] = [];
	const presets: [string, string | Vdf][] = [];
	for (const [presetId, context] of contexts.entries()) {
		const set = steamActionSets[context];
		const sources: [string, string][] = [];
		const add = function (source: string, mode: string, keys: readonly (readonly [string, number])[], stick?: number) {
			const id = String(groups.length);
			const inputs: Vdf = keys.flatMap(function ([key, slot]): Vdf {
				const action = steamActions[context].find(function (item) { return item.kind === 'button' && item.slot === slot; });
				return action ? [[key, [['activators', [['Full_Press', [['bindings', [['binding', `game_action ${set} ${action.name}, ${action.label}`]]]]]]]]]] : [];
			});
			const analog = steamActions[context].find(function (item) { return item.kind === 'stick' && item.slot === stick; });
			const settings: Vdf = analog ? [['virtual_mode', '1'], ['deadzone_inner_radius', '0']] : mode === 'dpad' ? [['requires_click', '0']] : [];
			groups.push(['group', [
				['id', id], ['mode', mode], ['inputs', inputs], ['settings', settings],
				...(analog ? [['gameactions', [[set, analog.name]]] as const] : []),
			]]);
			sources.push([id, `${source} active`]);
		};
		add('button_diamond', 'four_buttons', [['button_a', 0], ['button_b', 1], ['button_x', 2], ['button_y', context === 'menu' ? 8 : 3]]);
		add('switch', 'switches', [['left_bumper', 4], ['right_bumper', 5], ['button_menu', 8], ['button_escape', 9]]);
		add('dpad', 'dpad', [['dpad_north', 12], ['dpad_south', 13], ['dpad_west', 14], ['dpad_east', 15]]);
		add('left_trigger', 'trigger', [['edge', 6]]);
		add('right_trigger', 'trigger', [['edge', 7]]);
		add('joystick', 'joystick_move', [['click', 10]], 16);
		add(controller === 'controller_steamcontroller_gordon' ? 'right_trackpad' : 'right_joystick', 'joystick_move', [['click', 11]], 17);
		presets.push(['preset', [['id', String(presetId)], ['name', set], ['group_source_bindings', sources]]]);
	}
	return format([['controller_mappings', [
		['version', '3'], ['title', 'Heavy Rig - Native Steam Input'], ['description', 'Named menu and twin-stick combat actions'],
		['controller_type', controller], ['major_revision', '0'], ['minor_revision', '0'],
		['actions', contexts.map(function (context) { const set = steamActionSets[context]; return [set, [['title', set], ['legacy_set', '0']]]; })],
		...groups, ...presets,
	]]]);
};

export const steamInputLayouts = function (): ReadonlyMap<string, string> {
	const localize = function (context: SteamInputContext): Vdf {
		return [[`Set_${steamActionSets[context]}`, context === 'menu' ? 'Menus' : 'Gameplay'],
			...steamActions[context].map(function (action) { return [action.name, action.label] as const; })];
	};
	const manifest = format([['Action Manifest', [
		['configurations', types.map(function (type) { return [type, [['0', [['path', `${type}.vdf`]]]]]; })],
		['actions', contexts.map(function (context) {
			const set = steamActionSets[context];
			const actions = function (kind: SteamActionKind): Vdf {
				return steamActions[context].filter(function (action) { return action.kind === kind; }).map(function (action) {
					return [action.name, [['title', `#${action.name}`], ['input_mode', kind === 'stick' ? 'joystick_move' : 'button']]];
				});
			};
			return [set, [['title', `#Set_${set}`], ['StickPadGyro', actions('stick')], ['AnalogTrigger', []], ['Button', actions('button')]]];
		})],
		['localization', [['english', contexts.flatMap(localize)]]],
	]]]);
	return new Map([['game_actions.vdf', manifest], ...types.map(function (type) { return [`${type}.vdf`, layout(type)] as const; })]);
};

type SteamActionKind = (typeof steamActions)[SteamInputContext][number]['kind'];

import { expect, test } from 'bun:test';
import { loadedMounts } from '../src/combat-resources';
import { createFireGroups, type FireGroups, type GroupControls } from '../src/fire-groups';
import { stockPackage } from '../src/hardpoints';
import { parseProfile } from '../src/profile';
import { groupFire } from '../src/runtime-input';
import { createTraining, GUIDED_FIRE_LANE } from '../src/training';
import { createState, playerFiringSolution, step, type State } from '../src/simulation';

const tick = function (state: State, groups: FireGroups, trigger: number) {
	const input: GroupControls = {
		drive: 0, stop: false, turn: 0, aim: { x: 900, y: 450 }, coolant: false,
		fire: groupFire(function (number) { return number === trigger; }),
	};
	step(state, groups.resolve(state, input, playerFiringSolution), 1 / 60);
};

test('linked triggers keep Blackstep socket order, skip a lost primary and leave direct fire independent', function () {
	const state = createState({ frame: 'blackstep' });
	state.loadout = loadedMounts(stockPackage(state.frame).loadout);
	const groups = createFireGroups(state.frame, state.loadout);
	groups.toggle(0, 2);
	const saved = parseProfile(JSON.stringify({ settings: { fireGroups: groups.preferences() } }));
	const restored = createFireGroups(state.frame, state.loadout, saved.settings.fireGroups);
	tick(state, restored, 0);
	expect(state.shots.map(function (shot) { return shot.slot; })).toEqual([1, 2]);
	const [cannon, left, right] = state.loadout;
	if (!cannon || !left || !right) throw new Error('Expected a full Blackstep');
	left.cooldown = 0;
	right.cooldown = 0;
	state.player.heat = 0;
	tick(state, restored, 1);
	expect(left.firing).toBe(false);
	expect(right.firing).toBe(true);
	left.offline = true;
	left.cooldown = 12;
	right.cooldown = 0;
	tick(state, restored, 0);
	expect(right.firing).toBe(true);
	expect(cannon.firing).toBe(false);
	expect(createFireGroups(state.frame, loadedMounts([null, 'ppc', 'ppc']), saved.settings.fireGroups).members(0)).toEqual([1]);
});

test('chaining mixed weapons sustains a charged beam and meters heat while alternating ready mounts', function () {
	const state = createState({ frame: 'warden-b' });
	state.loadout = loadedMounts(stockPackage(state.frame).loadout);
	state.spawnIn = Infinity;
	const groups = createFireGroups(state.frame, state.loadout);
	for (const member of [1, 2, 3] as const) groups.toggle(0, member);
	groups.switchMode(0);
	let peakHeat = 0;
	let simultaneous = 0;
	const fired = new Set<number>();
	for (let i = 0; i < 1200; i++) {
		tick(state, groups, 0);
		peakHeat = Math.max(peakHeat, state.player.heat);
		const firing = state.loadout.filter(function (mount) { return mount.firing; });
		simultaneous = Math.max(simultaneous, firing.length);
		for (const mount of firing) if (mount.slot !== undefined) fired.add(mount.slot);
	}
	expect([...fired]).toEqual([0, 1, 2, 3]);
	expect(simultaneous).toBe(1);
	expect(peakHeat).toBeLessThanOrEqual(90);
	expect(state.stats.overheats).toBe(0);
});

test('a linked trigger acquires a far missile lock without wasting short-range rounds', function () {
	const stock = stockPackage('warden');
	const { state } = createTraining({ frame: 'warden', ...stock });
	const target = state.enemies.find(function (enemy) { return enemy.x === GUIDED_FIRE_LANE.target.x && enemy.y === GUIDED_FIRE_LANE.target.y; });
	if (!target) throw new Error('Missing long-range practice contact');
	const groups = createFireGroups(state.frame, state.loadout);
	for (const member of [1, 2, 3] as const) groups.toggle(0, member);
	const input: GroupControls = {
		drive: 0, stop: false, turn: 0, aim: target, targetId: target.id,
		fire: [true, false, false, false], coolant: false,
	};
	for (let i = 0; i < 120; i++) {
		step(state, groups.resolve(state, input, playerFiringSolution), 1 / 60);
	}
	const consumed = state.loadout.map(function (mount, index) { return (stock.reserves[index] ?? 0) - mount.rounds; });
	expect(consumed).toEqual([0, 0, 2, 0]);
});

test('a braced Harrow firing a linked group at an aircraft keeps the mortar in reserve', function () {
	const state = createState({ frame: 'harrow' });
	state.loadout = loadedMounts(stockPackage(state.frame).loadout);
	const player = state.player;
	player.angle = 0;
	player.turret = 0;
	player.brace = 1;
	const air = { kind: 'helicopter' as const, id: state.nextId++, x: player.x + 500, y: player.y, hp: 100, maxHp: 100, angle: 0, heavy: false, cooldown: 20 };
	state.enemies = [air];
	const groups = createFireGroups(state.frame, state.loadout);
	groups.toggle(0, 1);
	const input: GroupControls = {
		drive: 0, turn: 0, stop: true, aim: air, targetId: air.id, coolant: false,
		fire: [true, false, false, false],
	};
	step(state, groups.resolve(state, input, playerFiringSolution), 1 / 60);
	expect(state.strikes).toHaveLength(0);
	expect(state.loadout[1]?.firing).toBe(true);
});

test('four Fireguard triggers operate all seven guns and spend ammunition at their own sockets', function () {
	const expected = [[1], [2, 3, 4], [0], [5, 6]];
	for (const [trigger, slots] of expected.entries()) {
		const state = createState({ frame: 'blackstep-c' });
		const stock = stockPackage(state.frame);
		state.loadout = loadedMounts(stock.loadout, stock.reserves);
		const groups = createFireGroups(state.frame, state.loadout);
		const fired = new Set<number>();
		for (let i = 0; i < 40; i++) {
			tick(state, groups, trigger);
			state.loadout.forEach(function (mount, slot) { if (mount.firing) fired.add(slot); });
		}
		expect([...fired]).toEqual(slots);
		if (trigger === 3) expect(state.loadout.map(function (mount) { return mount.rounds; })).toEqual([240, 0, 1200, 1200, 1200, 88, 88]);
	}
});

test('group assignments can replace the original weapon, leave a button empty and persist across tiers', function () {
	const state = createState({ frame: 'blackstep-c' });
	const groups = createFireGroups(state.frame, loadedMounts([null, 'laser', null, null, null, null, 'stream-rockets']));
	groups.toggle(0, 1);
	groups.toggle(0, 6);
	groups.toggle(3, 6);
	const profile = parseProfile(JSON.stringify({ settings: { fireGroups: groups.preferences() } }));
	state.loadout = loadedMounts([null, 'laser:t1', null, null, null, null, 'stream-rockets:t2'], [0, 0, 0, 0, 0, 0, 24]);
	const restored = createFireGroups(state.frame, state.loadout, profile.settings.fireGroups);
	tick(state, restored, 3);
	expect(state.shots).toHaveLength(0);
	tick(state, restored, 0);
	expect(state.shots.map(function (shot) { return shot.slot; })).toEqual([6]);
	expect(state.loadout[1]?.rounds).toBe(23);
	restored.reset();
	expect(restored.members(0)).toEqual([1]);
	expect(restored.members(3)).toEqual([6]);
});

test('pre-expansion Blackstep groups follow their original buttons when the roof precedes the arms in a save', function () {
	const legacy = parseProfile(JSON.stringify({ settings: { fireGroups: {
		'blackstep:1-ppc,2-ppc,0-autocannon': [null, { mode: 'chain', members: [1, 2] }, null, null],
	} } }));
	const groups = createFireGroups('blackstep', loadedMounts(['autocannon', 'ppc', 'ppc', null, null]), legacy.settings.fireGroups);
	expect(groups.group(0)).toEqual({ mode: 'chain', members: [1, 2] });
	expect(groups.members(2)).toEqual([0]);
	expect(groups.members(3)).toEqual([]);
});

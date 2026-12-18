import { expect, test } from 'bun:test';
import { createRuntimeInput, groupFire } from '../src/runtime-input';
import { stockPackage } from '../src/hardpoints';
import { loadedMounts } from '../src/combat-resources';
import { createFireGroups, type GroupControls } from '../src/fire-groups';
import { createState, playerFiringSolution } from '../src/simulation';
import { holdTriggers } from './weapon-ticks';

const neutral: GroupControls = { drive: 0, stop: false, turn: 0, aim: { x: 900, y: 450 }, fire: [false, false, false, false], coolant: false };

test('numbered fire controls spend ammo at only the matching physical socket', function () {
	for (const [frame, physicalSlots] of [['warden', [0, 1]], ['blackstep-b', [1, 2, 0]]] as const) {
		for (const [weapon, physicalSlot] of physicalSlots.entries()) {
			const state = createState({ frame });
			const { loadout, reserves } = stockPackage(frame);
			state.loadout = loadedMounts(loadout, reserves);
			const input = { ...neutral, fire: groupFire(function (index) { return index === weapon; }) };
			const groups = createFireGroups(frame, state.loadout);
			holdTriggers(state, groups.resolve(state, input, playerFiringSolution), 15);
			expect(state.loadout.filter(function (mount) {
				return mount.slot !== undefined && mount.rounds < (reserves[mount.slot] ?? 0);
			}).map(function (mount) { return mount.slot; })).toEqual([physicalSlot]);
		}
	}
});

test('a frame-only trigger survives until a fixed step and is consumed once', function () {
	const input = createRuntimeInput();
	input.sample({ ...neutral, fire: [true, false, true, false], coolant: true, stop: true });
	input.sample(neutral);
	const first = input.consume(neutral);
	expect(first.fire).toEqual([true, false, true, false]);
	expect(first.coolant).toBe(true);
	expect(first.stop).toBe(true);
	expect(input.consume(neutral)).toEqual(neutral);
});

test('held controls remain available to multiple fixed steps and transitions discard stale presses', function () {
	const input = createRuntimeInput();
	const held: GroupControls = { ...neutral, drive: 1, fire: [false, true, false, true], coolant: true };
	input.sample(held);
	expect(input.consume(held)).toEqual(held);
	expect(input.consume(held)).toEqual(held);
	input.sample(held);
	input.clear();
	expect(input.consume(neutral)).toEqual(neutral);
});

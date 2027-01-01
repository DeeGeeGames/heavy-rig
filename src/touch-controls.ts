import type { CombatStateView, Point } from './simulation';
import { playerCombatTargets, distance } from './simulation';
import { missionFacilityName } from './mission-site-labels';
import { isPriorityTarget } from './missions';
import { getRoutePostProfile } from './route-posts';
import { getFrame } from './frames';
import { targetElevation, type ScreenRect } from './overlay';

export interface TouchContact { id: number; point: Point; screen: Point; label: string }
export const isContactVisible = function ({ x, y }: Point, width: number, height: number, obstructions: readonly ScreenRect[]): boolean {
	return x >= 16 && x <= width - 16 && y >= 16 && y <= height - 16
		&& !obstructions.some(function (rect) { return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom; });
};
export const visibleTouchContacts = function (state: CombatStateView, project: (point: Point, elevation: number) => Point, width: number, height: number, obstructions: readonly ScreenRect[]): TouchContact[] {
	const contacts = playerCombatTargets(state, true).map(function (target): TouchContact {
		if (target.kind === 'post') {
			const profile = getRoutePostProfile(target.body.kind);
			return { id: target.id, point: target.body, screen: project(target.body, profile.height / 2), label: profile.label.toUpperCase() };
		}
		if (target.kind === 'structure') {
			const label = missionFacilityName(state.mission, target.id)?.toUpperCase()
				?? (state.mission?.contract.kind === 'raid' ? 'RAID SITE' : 'FACILITY');
			return { id: target.id, point: target.body, screen: project(target.body, targetElevation(target.body)), label };
		}
		const enemy = target.body;
		const frame = enemy.catalog ? getFrame(enemy.catalog.frameId) : undefined;
		const label = enemy.brood ? enemy.brood.toUpperCase() : enemy.unmanned ? 'UNMANNED TANK' : isPriorityTarget(state, enemy) ? 'PRIORITY TARGET' : frame ? `${frame.chassisName} ${frame.variant}` : enemy.silo ? 'SILO TURRET' : enemy.kind.toUpperCase();
		return { id: enemy.id, point: enemy, screen: project(enemy, targetElevation(enemy)), label };
	});
	return contacts.filter(function (contact) { return isContactVisible(contact.screen, width, height, obstructions); })
		.sort(function (a, b) { return a.id - b.id; });
};

// Keep identity, rather than a screen coordinate: movement and camera changes
// must not silently transfer a lock to another contact.
export const createTouchTargeting = function () {
	let id: number | undefined;
	const clear = function () { id = undefined; };
	const ordered = function (contacts: readonly Pick<TouchContact, 'id' | 'point'>[], origin: Point) {
		return [...contacts].sort(function (a, b) { return distance(a.point, origin) - distance(b.point, origin) || a.id - b.id; });
	};
	return {
		clear,
		track: function (targetId: number) { id = targetId; },
		select: function (point: Point, contacts: readonly TouchContact[]) {
			const nearest = contacts.reduce<TouchContact | undefined>(function (best, contact) { return !best || distance(contact.screen, point) < distance(best.screen, point) ? contact : best; }, undefined);
			const selected = nearest && distance(nearest.screen, point) <= 44 ? nearest : undefined;
			const repeated = selected !== undefined && selected.id === id;
			id = repeated ? undefined : selected?.id;
			return selected === undefined ? 'ground' : repeated ? 'released' : 'tracked';
		},
		nearest: function (contacts: readonly Pick<TouchContact, 'id' | 'point'>[], origin: Point) { id = ordered(contacts, origin)[0]?.id; },
		cycle: function (contacts: readonly Pick<TouchContact, 'id' | 'point'>[], origin: Point) {
			const sorted = ordered(contacts, origin);
			const index = sorted.findIndex(function (contact) { return contact.id === id; });
			id = sorted[(index + 1) % sorted.length]?.id;
		},
		resolve: function <T extends { id: number; point: Point & { hp?: number } }>(contacts: readonly T[]) {
			if (id === undefined) return undefined;
			const contact = contacts.find(function (candidate) {
				return candidate.id === id && (candidate.point.hp ?? 1) > 0;
			});
			if (!contact) clear();
			return contact;
		},
		resolveCombat: function (state: CombatStateView) {
			if (id === undefined) return undefined;
			// Several fixed steps can run after one input poll. A kill can
			// remove a contact's entity before the next step samples aim.
			const contact = playerCombatTargets(state, true).find(function (candidate) { return candidate.id === id; });
			if (!contact) { clear(); return undefined; }
			return { id: contact.id, point: { x: contact.body.x, y: contact.body.y } };
		},
	};
};

export const touchAimPoint = function (origin: Point, heading: number): Point {
	return { x: origin.x + Math.cos(heading) * 600, y: origin.y + Math.sin(heading) * 600 };
};

// Arcade follows the marker as the rig moves. Tank holds the tapped
// heading for direct fire, while artillery always uses the ground point.
export const createTouchFacing = function () {
	let heading: number | undefined;
	let anchor: Point | undefined;
	let fixed = false;
	const clear = function () { heading = undefined; anchor = undefined; };
	return {
		clear,
		active: function () { return heading !== undefined; },
		anchor: function () { return anchor; },
		select: function (point: Point, origin: Point, fixedGround = false) {
			if (point.x === origin.x && point.y === origin.y) clear();
			else {
				anchor = { ...point }; fixed = fixedGround;
				heading = Math.atan2(point.y - origin.y, point.x - origin.x);
			}
		},
		resolve: function (origin: Point, arcade = false): Point | undefined {
			if (heading === undefined) return undefined;
			return arcade || fixed ? anchor : touchAimPoint(origin, heading);
		},
	};
};

const tankAxis = function (value: number) {
	return Math.sign(value) * Math.min(1, Math.max(0, (Math.abs(value) - .18) / .82));
};

export const createTouchDrive = function () {
	let owner: number | undefined;
	let drive = 0; let turn = 0; let decay = true;
	const stop = function () { owner = undefined; drive = 0; turn = 0; };
	const reset = function () { stop(); decay = true; };
	return {
		reset, stop,
		cancel: function (id: number) { if (id === owner) reset(); },
		get decay() { return decay; },
		toggleDecay: function () { decay = !decay; if (decay && owner === undefined) stop(); },
		start: function (id: number) { if (owner !== undefined) return false; owner = id; return true; },
		move: function (id: number, x: number, y: number, tank = false) {
			if (id !== owner) return;
			if (tank) {
				turn = tankAxis(x);
				drive = -tankAxis(y);
				return;
			}
			const length = Math.hypot(x, y);
			const demand = Math.min(1, Math.max(0, (length - .18) / .82));
			turn = length > 0 ? x / length * demand : 0;
			drive = length > 0 ? -y / length * demand : 0;
		},
		release: function (id: number) { if (id !== owner) return; owner = undefined; if (decay) stop(); },
		read: function () { return { drive, turn }; },
		readHeld: function () { return owner === undefined ? { drive: 0, turn: 0 } : { drive, turn }; },
	};
};

export const mountTouchDrive = function (button: HTMLElement, knob: HTMLElement, signal: AbortSignal, enabled: () => boolean, decayButton: HTMLElement, tank: () => boolean) {
	const input = createTouchDrive();
	const refresh = function () {
		const value = input.read();
		knob.style.transform = `translate(${value.turn * 30}px, ${-value.drive * 30}px)`;
		decayButton.setAttribute('aria-pressed', String(input.decay));
		const status = decayButton.querySelector('small');
		if (status) status.textContent = input.decay ? 'ON' : 'OFF';
	};
	const reset = function () { input.reset(); refresh(); };
	const stop = function () { input.stop(); refresh(); };
	decayButton.addEventListener('click', function () { if (!enabled() || tank()) return; input.toggleDecay(); refresh(); }, { signal });
	const move = function (event: PointerEvent) {
		const rect = button.getBoundingClientRect(); const radius = rect.width / 2;
		const x = (event.clientX - rect.left - radius) / radius; const y = (event.clientY - rect.top - rect.height / 2) / radius;
		input.move(event.pointerId, x, y, tank());
		refresh();
	};
	button.addEventListener('pointerdown', function (event) {
		if (!enabled() || event.button !== 0 || !input.start(event.pointerId)) return;
		event.preventDefault(); button.setPointerCapture(event.pointerId); move(event);
	}, { signal });
	button.addEventListener('pointermove', function (event) { if (button.hasPointerCapture(event.pointerId)) move(event); }, { signal });
	const release = function (event: PointerEvent) { input.release(event.pointerId); refresh(); };
	button.addEventListener('pointercancel', function (event) { input.cancel(event.pointerId); refresh(); }, { signal });
	for (const name of ['pointerup', 'lostpointercapture'] as const) button.addEventListener(name, release, { signal });
	window.addEventListener('resize', reset, { signal });
	signal.addEventListener('abort', reset, { once: true });
	return { read: input.read, readHeld: input.readHeld, reset, stop };
};

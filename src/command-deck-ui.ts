import { html, render } from 'lit-html';
import type { ShipView } from './campaign-ui';
import type { PlanetId } from './campaign-types';
import { secondSeat } from './charter';
import { companyGuidance, guidanceAlerts, trackingFlag, serviceYear, type Objective } from './company-log';
import type { BridgeJumpFrame } from './bridge-jump';
import { drawBridgeTouchCue, hasBridgeStationCue, mountBridgeStationCues } from './bridge-station-cues';
import { BRIDGE_HEIGHT, BRIDGE_SCALE, BRIDGE_WIDTH, mountBridgeViewport } from './bridge-viewport';
import { getPlanet, type Campaign } from './campaign';
import { carrierName, type CarrierId } from './carriers';
import { renderShipMenuButton, SHIP_SECTIONS, type ShipDepartment, type ShipScreen } from './company-ui';
import { focusMenuControl, menuControls, moveMenuFocus, type MenuDirection } from './menu-focus';

const stations = {
	calendar: { x: 26.3, y: 32.1, w: 16, h: 17.5 },
	starmap: { x: 50, y: 39.7, w: 18, h: 11.8 },
	bridge: { x: 74, y: 32.1, w: 16, h: 17.5 },
	mechbay: { x: 16.2, y: 66.1, w: 19, h: 23 },
	market: { x: 86.9, y: 45.8, w: 17, h: 19.5 },
	engineering: { x: 14.8, y: 45.8, w: 19, h: 19.5 },
	pilots: { x: 83.9, y: 66.1, w: 19, h: 23 },
} satisfies Record<ShipDepartment, { x: number; y: number; w: number; h: number }>;

// These diagonal neighbors read as both up and inward on the bridge illustration.
const stationNeighbors: readonly { from: ShipDepartment; directions: readonly MenuDirection[]; to: ShipDepartment }[] = [
	{ from: 'engineering', directions: ['up', 'right'], to: 'calendar' },
	{ from: 'market', directions: ['up', 'left'], to: 'bridge' },
];

const stationsWithLabels = SHIP_SECTIONS.map(function (section, index) {
	const { x, y, w, h } = stations[section.id];
	return { ...section, index: String(index + 1).padStart(2, '0'), style: '--x:' + x + '%;--y:' + y + '%;--w:' + w + '%;--h:' + h + '%' };
});

interface BridgeActions {
	locate: (planet: PlanetId) => void;
	reviewContract: (id: string) => void;
	department: (screen: ShipScreen, view?: ShipView) => void;
	openGameMenu: () => void;
}

export const mountCommandDeck = function (root: HTMLElement, signal: AbortSignal) {
	let viewport: ReturnType<typeof mountBridgeViewport> | undefined;
	let viewportCanvas: HTMLCanvasElement | undefined;
	let viewportMap: HTMLElement | undefined;
	let cues: ReturnType<typeof mountBridgeStationCues> | undefined;
	let departure: { canvas: HTMLCanvasElement; fade: Animation } | undefined;
	let arrival: Animation | undefined;
	const discardDeparture = function () {
		if (!departure) return;
		departure.fade.cancel();
		departure.canvas.remove();
		departure = undefined;
	};
	signal.addEventListener('abort', discardDeparture, { once: true });
	signal.addEventListener('abort', function () { arrival?.cancel(); }, { once: true });
	const touchDeparture = function (station: ShipDepartment, day: number) {
		const host = root.parentElement;
		const view = root.querySelector('canvas.command-deck-viewport');
		if (!host || !(view instanceof HTMLCanvasElement) || !hasBridgeStationCue(station)) return;
		const rect = view.getBoundingClientRect(), origin = host.getBoundingClientRect();
		if (!rect.width || !rect.height) return;
		const snapshot = document.createElement('canvas');
		snapshot.width = view.width;
		snapshot.height = view.height;
		const ctx = snapshot.getContext('2d');
		if (!ctx) return;
		ctx.drawImage(view, 0, 0);
		ctx.scale(BRIDGE_SCALE, BRIDGE_SCALE);
		drawBridgeTouchCue(ctx, station, day);
		snapshot.className = 'command-deck-departure';
		snapshot.setAttribute('aria-hidden', 'true');
		Object.assign(snapshot.style, {
			left: `${rect.left - origin.left}px`, top: `${rect.top - origin.top}px`,
			width: `${rect.width}px`, height: `${rect.height}px`,
		});
		// Leave the cue visible through the fade while navigation opens immediately.
		discardDeparture();
		host.append(snapshot);
		const fade = snapshot.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: 'ease-out', fill: 'forwards' });
		departure = { canvas: snapshot, fade };
		const finish = function () {
			if (departure?.canvas !== snapshot) return;
			snapshot.remove();
			departure = undefined;
		};
		void fade.finished.then(finish, finish);
	};
	return {
		introduceObjective: function () {
			root.setAttribute('data-introduce-objective', '');
		},
		show: function (ship: Campaign, shipId: CarrierId, focus: ShipDepartment, actions: BridgeActions) {
			if (root.hidden) { root.removeAttribute('data-introduce-objective'); cues?.clear(); discardDeparture(); }
			const { goal, tracked, alerts } = companyGuidance(ship, shipId);
			const firstRigReward = goal.contractId === secondSeat.id && ship.fleet.length === 1;
			const open = function (item: Objective) {
				if (item.planet) actions.locate(item.planet);
				else if (item.contractId) actions.reviewContract(item.contractId);
				else actions.department(item.screen, item.view);
			};
			const planet = ship.transit ? undefined : getPlanet(ship.planetId);
			const location = ship.transit ? getPlanet(ship.transit.destination).name + ' · ' + ship.transit.remainingDays + 'd' : planet?.name;
			render(html`
				<header class="command-deck-header">
					<div class="command-deck-identity">${renderShipMenuButton(actions.openGameMenu)}
						<div><div class="eyebrow">${ship.companyName ?? 'Command deck'}</div><h1>${carrierName(shipId)}</h1></div>
					</div>
					<dl class="command-deck-status">
						<div><dt>${ship.transit ? 'In transit' : 'In orbit'}</dt><dd>${location}</dd></div>
						<div><dt>Year</dt><dd>${serviceYear(ship.day)}</dd></div>
						<div class="command-deck-day"><dt>Day</dt><dd>${ship.day}</dd></div>
						<div><dt>${shipId === 'wayfarer' ? 'Company funds' : 'Ship funds'}</dt><dd>${ship.credits.toLocaleString()} <small>CR</small></dd></div>
					</dl>
				</header>
				${guidanceAlerts(alerts, open)}
				<div class="command-deck-room">
					<div class="command-deck-map">
						<canvas class="command-deck-viewport" width=${BRIDGE_WIDTH * BRIDGE_SCALE} height=${BRIDGE_HEIGHT * BRIDGE_SCALE} aria-hidden="true"></canvas>
						<canvas class="command-deck-cues" width=${BRIDGE_WIDTH * BRIDGE_SCALE} height=${BRIDGE_HEIGHT * BRIDGE_SCALE} aria-hidden="true"></canvas>
						<nav class="command-deck-stations" aria-label="Bridge stations">
							${stationsWithLabels.map(function (station) {
								const orders = station.id === 'engineering' ? ship.workOrders.length : 0;
								return html`<button type="button" class="command-station" style=${station.style}
									data-bridge-station=${station.id} ?data-menu-initial=${station.id === focus}
									aria-label=${station.label} title=${orders ? `${orders} active work orders` : station.label}
									@focus=${function () {
										if (root.parentElement?.dataset['input'] !== 'touch') cues?.select(station.id, 'focus', ship.day);
									}}
									@blur=${function () { cues?.release(station.id, 'focus'); }}
									@pointerenter=${function (event: PointerEvent) {
										if (event.pointerType !== 'touch') cues?.select(station.id, 'pointer', ship.day);
									}}
									@pointerleave=${function (event: PointerEvent) {
										if (event.pointerType !== 'touch') cues?.release(station.id, 'pointer');
									}}
									@click=${function (event: MouseEvent) {
										const pointer = event instanceof PointerEvent ? event.pointerType : undefined;
										if (event.detail > 0 && (pointer ? pointer === 'touch' : root.parentElement?.dataset['input'] === 'touch')) touchDeparture(station.id, ship.day);
										actions.department(station.id);
									}}>
									<span class="command-station-tag" ?data-objective=${station.id === goal.screen}>
										<small aria-hidden="true">${station.index}</small><span class="command-station-wordmark" aria-hidden="true">${station.label}</span>
										${orders ? html`<b class="command-station-orders" aria-label=${`${orders} active work orders`}>${orders}</b>` : ''}
									</span>
								</button>`;
							})}
						</nav>
					</div>
				</div>
				<footer class="deck-priority">
					<div class="deck-objective">
						<small>Current objective${tracked ? html` · ${trackingFlag} ${tracked.title}` : ''}</small>
						<strong>${firstRigReward ? secondSeat.title : goal.title}</strong>
						<span>${firstRigReward ? 'Recover the flight recorder to earn a second rig and a drop pod.' : goal.detail}</span>
					</div>
					<button class="deck-log" @click=${function () { actions.department('bridge', 'journal'); }}>COMPANY LOG</button>
					<button class="deck-next" @click=${function () { open(goal); }}>${goal.action.toUpperCase()} →</button>
				</footer>
			`, root);
			const canvas = root.querySelector('canvas.command-deck-viewport');
			const cueCanvas = root.querySelector('canvas.command-deck-cues');
			if (canvas instanceof HTMLCanvasElement && !viewport) {
				viewportCanvas = canvas;
				viewportMap = canvas.parentElement ?? undefined;
				viewport = mountBridgeViewport(canvas, signal);
			}
			if (cueCanvas instanceof HTMLCanvasElement && !cues) cues = mountBridgeStationCues(cueCanvas);
			viewport?.setPlanet(planet);
		},
		moveFocus: function (direction: MenuDirection) {
			const controls = menuControls(root);
			const current = controls.find(function (control) { return control === document.activeElement; });
			const station = current?.dataset['bridgeStation'];
			const neighbor = stationNeighbors.find(function (entry) { return entry.from === station && entry.directions.includes(direction); });
			const target = neighbor && controls.find(function (control) { return control.dataset['bridgeStation'] === neighbor.to; });
			if (target) focusMenuControl(target);
			else moveMenuFocus(root, direction, controls);
		},
		draw: function (now: number) { viewport?.draw(now); cues?.draw(now); },
		drawJump: function (frame: BridgeJumpFrame, now: number, showStations: boolean) {
			const screen = root.parentElement;
			if (!screen || !viewportCanvas || !viewportMap) return;
			root.toggleAttribute('data-jump-deck', true);
			root.style.setProperty('--jump-stations', String(showStations ? frame.stations : 0));
			if (frame.pullback === 1) viewportCanvas.style.removeProperty('transform');
			else {
				const field = screen.getBoundingClientRect(), map = viewportMap.getBoundingClientRect();
				if (map.width > 0) {
					// Match the forward crop on wide screens. Keep the center of the
					// window and the navigation table together on tall screens.
					const scale = Math.min(Math.max(field.width / (342 - 9 * frame.push), field.height / 232),
						field.width / 210, field.height / 122);
					const left = field.left + (field.width - BRIDGE_WIDTH * scale) / 2;
					const top = field.top + Math.max((field.height - BRIDGE_HEIGHT * scale) / 2, -(2 + .9 * frame.push) * scale);
					const close = 1 - frame.pullback;
					viewportCanvas.style.transform = `translate(${(left - map.left) * close}px, ${(top - map.top) * close}px) scale(${1 + (BRIDGE_WIDTH * scale / map.width - 1) * close})`;
				}
			}
			viewport?.drawJump(frame, now);
		},
		endJump: function () {
			root.removeAttribute('data-jump-deck');
			root.style.removeProperty('--jump-stations');
			viewportCanvas?.style.removeProperty('transform');
		},
		arrivalHandoff: function () {
			const map = viewportMap;
			if (!map || root.hidden || !root.hasAttribute('data-jump-deck')) return;
			const before = map.getBoundingClientRect();
			return function () {
				const after = map.getBoundingClientRect();
				if (!before.width || !after.width) return;
				const x = before.left - after.left, y = before.top - after.top;
				if (Math.max(Math.abs(x), Math.abs(y), Math.abs(before.width - after.width)) < 1) return;
				// The live menu footer can change the amount of room reserved below
				// the deck. Keep the artwork and its hit targets together as it does.
				arrival?.cancel();
				const animation = map.animate([
					{ transformOrigin: 'top left', transform: `translate(${x}px, ${y}px) scale(${before.width / after.width})` },
					{ transformOrigin: 'top left', transform: 'none' },
				], { duration: 160, easing: 'ease-out', fill: 'backwards' });
				arrival = animation;
				const finish = function () { if (arrival === animation) arrival = undefined; };
				void animation.finished.then(finish, finish);
			};
		},
	};
};

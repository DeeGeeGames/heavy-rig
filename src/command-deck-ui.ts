import { html, render, svg } from 'lit-html';
import { BRIDGE_HEIGHT, BRIDGE_WIDTH, mountBridgeViewport } from './bridge-viewport';
import { getPlanet, type Campaign } from './campaign';
import { carrierName, type CarrierId } from './carriers';
import { renderShipMenuButton, SHIP_SECTIONS, type ShipDepartment } from './company-ui';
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

const glyphs: Readonly<Partial<Record<string, readonly number[]>>> = {
	A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30],
	C: [14, 17, 16, 16, 16, 17, 14], D: [30, 17, 17, 17, 17, 17, 30],
	E: [31, 16, 16, 30, 16, 16, 31], G: [14, 17, 16, 23, 17, 17, 14],
	I: [7, 2, 2, 2, 2, 2, 7], K: [17, 18, 20, 24, 20, 18, 17],
	L: [16, 16, 16, 16, 16, 16, 31], M: [17, 27, 21, 21, 17, 17, 17],
	N: [17, 25, 25, 21, 19, 19, 17], O: [14, 17, 17, 17, 17, 17, 14],
	P: [30, 17, 17, 30, 16, 16, 16], R: [30, 17, 17, 30, 20, 18, 17],
	S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4],
	Y: [17, 17, 10, 4, 4, 4, 4],
};
const stationsWithLabels = SHIP_SECTIONS.map(function (section, index) {
	let advance = 0;
	let path = '';
	for (const letter of section.label.toUpperCase()) {
		const width = letter === ' ' || letter === 'I' ? 3 : 5;
		glyphs[letter]?.forEach(function (bits, row) {
			for (let column = 0; column < width; column++) {
				if (bits & 1 << (width - column - 1)) path += 'M' + (advance + column) + ' ' + row + 'h1v1h-1z';
			}
		});
		advance += width + 1;
	}
	const width = advance - 1;
	const { x, y, w, h } = stations[section.id];
	return { ...section, index: String(index + 1).padStart(2, '0'), style: '--x:' + x + '%;--y:' + y + '%;--w:' + w + '%;--h:' + h + '%',
		wordmark: svg`<svg class="command-station-wordmark" width=${width} height="7" viewBox=${'0 0 ' + width + ' 7'} aria-hidden="true"><path d=${path} fill="currentColor"></path></svg>` };
});

interface BridgeActions {
	department: (screen: ShipDepartment) => void;
	openGameMenu: () => void;
}

export const mountCommandDeck = function (root: HTMLElement, signal: AbortSignal) {
	let viewport: ReturnType<typeof mountBridgeViewport> | undefined;
	return {
		show: function (ship: Campaign, shipId: CarrierId, focus: ShipDepartment, actions: BridgeActions) {
			const planet = ship.transit ? undefined : getPlanet(ship.planetId);
			const location = ship.transit ? getPlanet(ship.transit.destination).name + ' · ' + ship.transit.remainingDays + 'd' : planet?.name;
			render(html`
				<header class="command-deck-header">
					<div class="command-deck-identity">${renderShipMenuButton(actions.openGameMenu)}
						<div><div class="eyebrow">Command deck</div><h1>${carrierName(shipId)}</h1></div>
					</div>
					<dl class="command-deck-status">
						<div><dt>${ship.transit ? 'In transit' : 'In orbit'}</dt><dd>${location}</dd></div>
						<div class="command-deck-day"><dt>Day</dt><dd>${ship.day}</dd></div>
						<div><dt>${shipId === 'wayfarer' ? 'Company funds' : 'Ship funds'}</dt><dd>${ship.credits.toLocaleString()} <small>CR</small></dd></div>
					</dl>
				</header>
				<div class="command-deck-room">
					<div class="command-deck-map">
						<canvas width=${BRIDGE_WIDTH} height=${BRIDGE_HEIGHT} aria-hidden="true"></canvas>
						<nav class="command-deck-stations" aria-label="Bridge stations">
							${stationsWithLabels.map(function (station) {
								const orders = station.id === 'engineering' ? ship.workOrders.length : 0;
								return html`<button type="button" class="command-station" style=${station.style}
									data-bridge-station=${station.id} ?data-menu-initial=${station.id === focus}
									aria-label=${station.label} title=${orders ? `${orders} active work orders` : station.label} @click=${function () { actions.department(station.id); }}>
									<span class="command-station-tag">
										<small aria-hidden="true">${station.index}</small>${station.wordmark}
										${orders ? html`<b class="command-station-orders" aria-label=${`${orders} active work orders`}>${orders}</b>` : ''}
									</span>
								</button>`;
							})}
						</nav>
					</div>
				</div>
			`, root);
			const canvas = root.querySelector('canvas');
			if (canvas && !viewport) viewport = mountBridgeViewport(canvas, signal);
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
		draw: function (now: number) { viewport?.draw(now); },
	};
};

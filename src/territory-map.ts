import { trackedLead, leadDestination, leadStep } from './mission-leads';
import { trackingFlag } from './company-log';
import { CONFLICT_COLOR, mapFaction, mapFactions } from './starmap-palette';
import { html, nothing, render, svg, type TemplateResult } from 'lit-html';
import { guard } from 'lit-html/directives/guard.js';
import { ref } from 'lit-html/directives/ref.js';
import { contours } from 'd3-contour';
import { focusMenuControl, menuControls } from './menu-focus';
import { chartMarkerScale, chartPanLimit, chartPoint, chartZoomLimit, placeChartReticle } from './chart-reticle';
import { boardAvailability, type Campaign } from './campaign';
import { carrierCompany, carrierIds, carrierName, type CarrierId } from './carriers';
import type { PlanetId } from './campaign-types';
import { offensives, type Offensive } from './fronts';
import { infestationSites } from './infestation';
import { PLANETS, getPlanet, getSystemIntel, leadingFaction, randomSource, territoryScores, tripDays, type SystemIntel, type TerritoryContext } from './universe';

const WIDTH = 1000; const HEIGHT = 660; const COLUMNS = 96; const ROWS = 64;
const MIN_BAND_WIDTH = 560;

const chartPlanet = function (id: PlanetId) {
	const world = getPlanet(id);
	return { ...world, ...chartPoint(world.x, world.y) };
};
const chartPlanets = PLANETS.map(function ({ id }) { return chartPlanet(id); });

const carrierIcon = svg`<svg class="carrier-icon" viewBox="-22 -12 46 24" fill="currentColor" stroke="#101825" stroke-linejoin="round">
	<path stroke-width="2" d="M-20 -10H-10L-7 -7H-3V-10H15L22 -7V-2H-3V2H22V7L15 10H-3V7H-7L-10 10H-20Z"/>
	<path fill="#101825" stroke="none" d="M-15 -6h4v12h-4zM-8 -3h3v6h-3zM2 -7h11v2H2zM2 5h11v2H2zM-3 -2h23v4H-3z"/>
	<path d="M0 0h18" stroke="currentColor" stroke-dasharray="3 2"/>
</svg>`;

const chartFleet = function (campaign: Campaign, selected: CarrierId, showFleet: boolean) {
	const orbit = new Map<PlanetId, string[]>();
	// Draw the selected route and hull last when carriers share a course.
	const ids = showFleet ? [...carrierIds(campaign).filter(function (id) { return id !== selected; }), selected] : [selected];
	const flights = ids.flatMap(function (id) {
		const ship = carrierCompany(campaign, id);
		if (!ship) return [];
		const { planetId, transit } = ship;
		const name = carrierName(id);
		if (!transit) {
			orbit.set(planetId, [...(orbit.get(planetId) ?? []), name]);
			return [];
		}
		const from = chartPlanet(planetId), to = chartPlanet(transit.destination);
		const duration = tripDays(planetId, transit.destination);
		const progress = (duration - transit.remainingDays) / duration;
		const dx = to.x - from.x, dy = to.y - from.y;
		const x = from.x + dx * progress, y = from.y + dy * progress;
		const heading = Math.atan2(dy * HEIGHT, dx * WIDTH);
		return [{ id, name, from, to, x, y, heading, days: transit.remainingDays }];
	});
	return { orbit, flights };
};

const samplePoint = function (index: number) {
	return { x: (index % COLUMNS + .5) / COLUMNS * 100, y: (Math.floor(index / COLUMNS) + .5) / ROWS * 100 };
};
const contourPath = function (values: number[], project: typeof chartPoint) {
	const shape = contours().size([COLUMNS, ROWS]).contour(values, 0);
	return shape.coordinates.flatMap(function (polygon) {
		return polygon.map(function (ring) {
			return ring.map(function ([column = 0, row = 0], index) {
				const point = project(column / COLUMNS * 100, row / ROWS * 100);
				return `${index ? 'L' : 'M'}${(point.x / 100 * WIDTH).toFixed(1)},${(point.y / 100 * HEIGHT).toFixed(1)}`;
			}).join('') + 'Z';
		});
	}).join('');
};

// Sample in projected space so the perimeter follows the displayed systems.
// Nearby conflicts reinforce one another. Quiet systems push the edge back,
// and the background threshold keeps isolated fronts local.
const conflictZones = function (systems: readonly { world: typeof chartPlanets[number]; intel: SystemIntel }[]) {
	const radius = 76;
	const values = Array.from({ length: COLUMNS * ROWS }, function (_, index) {
		const point = samplePoint(index);
		let pressure = -.42;
		for (const { world, intel } of systems) {
			const dx = (point.x - world.x) * WIDTH / 100;
			const dy = (point.y - world.y) * HEIGHT / 100;
			const weight = 1 - (dx * dx + dy * dy) / (radius * radius);
			if (weight > 0) pressure += (intel.conflict ? 1 : -.5) * weight ** 3;
		}
		return pressure;
	});
	const path = contourPath(values, function (x, y) { return { x, y }; });
	return svg`<path class="conflict-zone" d=${path}/>`;
};
const territoryBorders = function (context: TerritoryContext) {
	const fields = mapFactions.map(function (faction) { return { faction, values: new Array<number>(COLUMNS * ROWS) }; });
	// Each border is the zero contour of a faction's lead over its strongest
	// rival. Compute the top two scores once per sample.
	for (let index = 0; index < COLUMNS * ROWS; index++) {
		const point = samplePoint(index);
		const sample = territoryScores(context, point.x, point.y);
		let highest = -Infinity; let runnerUp = -Infinity;
		for (const { id } of mapFactions) {
			const score = sample[id];
			if (score > highest) { runnerUp = highest; highest = score; }
			else if (score > runnerUp) runnerUp = score;
		}
		for (const { faction, values } of fields) {
			const score = sample[faction.id];
			values[index] = score - (score === highest ? runnerUp : highest);
		}
	}
	return fields.map(function ({ faction, values }) {
		const path = contourPath(values, chartPoint);
		return svg`<g style="--territory-color:${faction.color}"><path class="territory-glow" d=${path}/><path class="territory-border" d=${path}/></g>`;
	});
};
const assaultPath = function (order: Offensive, orders: readonly Offensive[]) {
	const base = chartPlanet(order.source), target = chartPlanet(order.planetId);
	const x = base.x * WIDTH / 100, y = base.y * HEIGHT / 100;
	const dx = target.x * WIDTH / 100 - x, dy = target.y * HEIGHT / 100 - y;
	const length = Math.hypot(dx, dy);
	// Opposing attacks can share one route. Offset each to its own right
	// so that the two sets of chevrons remain legible.
	const opposed = orders.some(function (other) { return other.source === order.planetId && other.planetId === order.source; });
	return svg`<g class="offensive-vector" transform="translate(${x} ${y}) rotate(${Math.atan2(dy, dx) * 180 / Math.PI}) translate(0 ${opposed ? 9 : 0})" stroke=${mapFaction(order.attacker).color}>
		<line x2=${length}/>
		<path d="M-8 -6L-2 0 -8 6 M0 -6L6 0 0 6" transform="translate(${length * .5} 0)"/>
	</g>`;
};
const infestationSymbol = function (strength: number) {
	const eggs = strength === 1 ? [[9, 9]] : strength === 2 ? [[6.5, 9], [11.5, 9]] : [[9, 5.5], [6.5, 11.5], [11.5, 11.5]];
	return html`<svg class="infestation-symbol" viewBox="0 0 18 18" aria-hidden="true">
		<path d="M9 1 16 5V13L9 17 2 13V5Z" fill="#1a2218" stroke="currentColor" stroke-width="1.5"/>
		${eggs.map(function ([x, y]) { return svg`<ellipse cx=${x} cy=${y} rx="1.7" ry="2.4" fill="currentColor"/>`; })}
	</svg>`;
};
const stars = function () {
	const random = randomSource(0x53544152);
	return Array.from({ length: 540 }, function () { return svg`<circle cx=${random() * WIDTH} cy=${random() * HEIGHT} r=${.3 + random() * 1.05} fill="#c1dce3" opacity=${.2 + random() * .55}/>`; });
}();
const boardMarker = function (campaign: Campaign, planetId: PlanetId, shipId: CarrierId) {
	const { status, specialOnly } = boardAvailability(campaign, planetId, shipId);
	const label = status === 'empty' ? 'Empty board' : status === 'locked' ? 'No eligible work now'
		: specialOnly ? 'Eligible work now · Special offers only' : 'Eligible work now';
	return { status, label };
};
const boardCache = new WeakMap<Campaign, { shipId: CarrierId; boards: ReadonlyMap<PlanetId, ReturnType<typeof boardMarker>> }>();
const boardAccess = function (campaign: Campaign, shipId: CarrierId) {
	const previous = boardCache.get(campaign);
	if (previous?.shipId === shipId) return previous.boards;
	const boards = new Map(PLANETS.map(function ({ id }) { return [id, boardMarker(campaign, id, shipId)] as const; }));
	boardCache.set(campaign, { shipId, boards });
	return boards;
};
// The star positions stay fixed as the war changes. Find gaps wide enough
// for a faction name once, then rank them against the live borders.
const labelSpaces = Array.from({ length: COLUMNS * ROWS }, function (_, index) { return samplePoint(index); })
	.flatMap(function (point) {
		const { x, y } = chartPoint(point.x, point.y);
		if (x < 9 || x > 91 || y < 3 || y > 97) return [];
		if (chartPlanets.some(function (world) { return Math.abs(world.x - x) < 8 && Math.abs(world.y - y) < 3; })) return [];
		const neighbors = chartPlanets.flatMap(function (port, slot) {
			const range = Math.hypot(x - port.x, (y - port.y) * HEIGHT / WIDTH);
			return range < 15 ? [{ slot, range }] : [];
		}).sort(function (a, b) { return a.range - b.range; });
		return [{ x, y, point, neighbors }];
	});
const survey = function (context: TerritoryContext) {
	const systems = chartPlanets.map(function (world) { return { world, intel: getSystemIntel(context, world.id) }; });
	const labels = mapFactions.map(function (faction) {
		const holdings = systems.filter(function ({ intel }) { return intel.owner === faction.id; });
		if (!holdings.length) return { faction, candidates: [] };
		const centerX = holdings.reduce(function (sum, { world }) { return sum + world.x; }, 0) / holdings.length;
		const centerY = holdings.reduce(function (sum, { world }) { return sum + world.y; }, 0) / holdings.length;
		const candidates = labelSpaces.flatMap(function ({ x, y, point, neighbors }) {
			const nearest = neighbors[0];
			if (!nearest || systems[nearest.slot]?.intel.owner !== faction.id) return [];
			const rival = neighbors.find(function ({ slot }) { return systems[slot]?.intel.owner !== faction.id; });
			const cost = Math.hypot(x - centerX, (y - centerY) * HEIGHT / WIDTH) - 2 * (rival?.range ?? 15);
			return [{ x, y, point, cost }];
		}).sort(function (a, b) { return a.cost - b.cost; });
		return { faction, candidates };
	});
	let borders: TemplateResult[] | undefined;
	return { ...context, systems, labels, borders: function () { return borders ??= [...territoryBorders(context), conflictZones(systems)]; } };
};
let lastSurvey: ReturnType<typeof survey> | undefined;
const chartSurvey = function ({ seed, day, universe }: TerritoryContext) {
	if (lastSurvey?.seed !== seed || lastSurvey.day !== day || lastSurvey.universe !== universe) {
		lastSurvey = survey({ seed, day, universe });
	}
	return lastSurvey;
};
const tierBand = function (intel: SystemIntel) {
	const first = intel.tiers[0], last = intel.tiers.at(-1);
	return first === last ? String(first) : `${first}–${last}`;
};
interface ChartPointer { x: number; y: number; startX: number; startY: number }
interface ChartView {
	zoom: number; x: number; y: number; pointers: Map<number, ChartPointer>; suppressClick: boolean;
	reticle?: { x: number; y: number }; target?: HTMLButtonElement; restoreReticle?: boolean;
	seed?: number; fleet: boolean; difficulty: boolean; military: boolean; legend: boolean;
}
const views = new WeakMap<HTMLElement, ChartView>();
const viewFor = function (root: HTMLElement) {
	const existing = views.get(root); if (existing) return existing;
	const view: ChartView = { zoom: 1, x: 0, y: 0, pointers: new Map(), suppressClick: false, fleet: true, difficulty: false, military: false, legend: false };
	views.set(root, view);
	return view;
};
export const clearTerritoryReticle = function (root: HTMLElement) {
	const view = views.get(root);
	if (!view?.reticle) return;
	delete view.reticle;
	view.target?.removeAttribute('data-reticle-target');
	delete view.target;
	view.restoreReticle = false;
	const viewport = root.querySelector<HTMLElement>('.territory-viewport');
	viewport?.querySelector('.chart-reticle')?.classList.remove('is-placed', 'has-target');
	if (viewport && viewport === document.activeElement) viewport.blur();
};
export const closePlanetDetails = function (root: HTMLElement) {
	const view = viewFor(root);
	root.querySelector<HTMLElement>('.planet-popover:popover-open')?.hidePopover();
	// Nested intel and jump confirmation can reopen this same popover on Back.
	const viewport = view.restoreReticle && root.closest('.using-gamepad') ? root.querySelector<HTMLElement>('.territory-viewport') : undefined;
	if (viewport) updateTransform(root, true);
	const target = viewport ?? root.querySelector<HTMLButtonElement>('.system-marker[aria-pressed="true"]:not(:disabled)');
	target?.focus({ preventScroll: true });
};
const positionPlanetPopover = function (root: HTMLElement) {
	const popover = root.querySelector<HTMLElement>('.planet-popover');
	const viewport = root.querySelector<HTMLElement>('.territory-viewport');
	const marker = root.querySelector<HTMLElement>('.system-marker[aria-pressed="true"]');
	if (!popover?.matches(':popover-open') || !viewport || !marker) return;
	const bounds = viewport.getBoundingClientRect();
	if (!bounds.width || !bounds.height) { popover.hidePopover(); return; }
	const point = marker.getBoundingClientRect();
	// A landscape phone may have only a few rows left below ship navigation.
	// Let the top-layer panel cover the header to keep intel and actions together.
	const top = bounds.height < 440 ? 0 : bounds.top;
	const bottom = bounds.height < 440 ? window.innerHeight : bounds.bottom;
	popover.style.maxHeight = `${bottom - top - 16}px`;
	const width = popover.offsetWidth; const height = popover.offsetHeight;
	const x = point.left + point.width / 2; const y = point.top + point.height / 2;
	const left = x + 24 + width < bounds.right - 8 ? x + 24 : x - width - 24;
	popover.style.left = `${Math.max(bounds.left + 8, Math.min(bounds.right - width - 8, left))}px`;
	popover.style.top = `${Math.max(top + 8, Math.min(bottom - height - 8, y - height / 2))}px`;
};
const updateTransform = function (root: HTMLElement, aim = false) {
	const view = viewFor(root); const stage = root.querySelector<HTMLElement>('.territory-stage');
	const viewport = root.querySelector<HTMLElement>('.territory-viewport');
	if (!stage || !viewport) return;
	const viewportWidth = viewport.clientWidth; const viewportHeight = viewport.clientHeight;
	if (!viewportWidth || !viewportHeight) return;
	view.zoom = Math.min(view.zoom, chartZoomLimit(stage.clientWidth));
	const width = stage.clientWidth * view.zoom; const height = stage.clientHeight * view.zoom;
	if (aim && view.reticle) {
		const horizontal = placeChartReticle(view.reticle.x, width, viewportWidth, 10);
		const vertical = placeChartReticle(view.reticle.y, height, viewportHeight, 10);
		view.reticle = { x: (horizontal.reticle - horizontal.pan) / width, y: (vertical.reticle - vertical.pan) / height };
		view.x = horizontal.pan; view.y = vertical.pan;
		const reticle = viewport.querySelector<HTMLElement>('.chart-reticle');
		if (reticle) {
			reticle.classList.add('is-placed');
			reticle.style.transform = `translate(-50%, -50%) translate(${horizontal.reticle}px, ${vertical.reticle}px)`;
			let closest: PlanetId | undefined;
			let range = 14;
			for (const planet of chartPlanets) {
				const x = (planet.x / 100 - .5) * width + view.x;
				const y = (planet.y / 100 - .5) * height + view.y;
				if (Math.abs(x) > viewportWidth / 2 || Math.abs(y) > viewportHeight / 2) continue;
				const distance = Math.hypot(x - horizontal.reticle, y - vertical.reticle);
				if (distance < range) { range = distance; closest = planet.id; }
			}
			const target = closest ? stage.querySelector<HTMLButtonElement>(`[data-system="${closest}"]:enabled`) ?? undefined : undefined;
			if (target !== view.target) {
				view.target?.removeAttribute('data-reticle-target');
				if (target) { view.target = target; target.setAttribute('data-reticle-target', ''); }
				else delete view.target;
			}
			const name = viewport.querySelector('.chart-reticle-name');
			if (name && name.textContent !== (target?.title ?? '')) name.textContent = target?.title ?? '';
			reticle.classList.toggle('has-target', Boolean(target));
		}
	} else {
		const limitX = chartPanLimit(width, viewportWidth);
		const limitY = chartPanLimit(height, viewportHeight);
		view.x = Math.max(-limitX, Math.min(limitX, view.x)); view.y = Math.max(-limitY, Math.min(limitY, view.y));
	}
	stage.style.setProperty('--marker-scale', String(chartMarkerScale(width) / view.zoom));
	stage.toggleAttribute('data-overview', width < MIN_BAND_WIDTH);
	stage.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`;
	positionPlanetPopover(root);
};
const zoomChart = function (root: HTMLElement, delta: number, pointer?: WheelEvent) {
	const stage = root.querySelector<HTMLElement>('.territory-stage');
	const bounds = root.querySelector('.territory-viewport')?.getBoundingClientRect();
	if (!stage?.clientWidth || !bounds) return;
	const view = viewFor(root);
	const marker = stage.querySelector('.system-marker:focus')?.getBoundingClientRect();
	const anchorX = pointer?.clientX ?? (marker ? marker.left + marker.width / 2 : bounds.left + bounds.width / 2);
	const anchorY = pointer?.clientY ?? (marker ? marker.top + marker.height / 2 : bounds.top + bounds.height / 2);
	const zoom = Math.max(1, Math.min(chartZoomLimit(stage.clientWidth), view.zoom + delta));
	const ratio = zoom / view.zoom;
	view.x += (1 - ratio) * (anchorX - bounds.left - bounds.width / 2 - view.x);
	view.y += (1 - ratio) * (anchorY - bounds.top - bounds.height / 2 - view.y);
	view.zoom = zoom;
	updateTransform(root);
};
export const moveTerritoryReticle = function (root: HTMLElement, x: number, y: number, zoom: number, dt: number) {
	if (!x && !y && !zoom) return;
	const viewport = root.querySelector<HTMLElement>('.territory-viewport');
	const stage = viewport?.querySelector<HTMLElement>('.territory-stage');
	if (!viewport || !stage?.clientWidth || !stage.clientHeight) return;
	const view = viewFor(root);
	const focused = document.activeElement;
	if (focused !== viewport || !view.reticle) {
		const bounds = viewport.getBoundingClientRect();
		const marker = focused?.matches('.system-marker') && stage.contains(focused) ? focused.getBoundingClientRect() : undefined;
		const offsetX = marker ? marker.left + marker.width / 2 - bounds.left - bounds.width / 2 : 0;
		const offsetY = marker ? marker.top + marker.height / 2 - bounds.top - bounds.height / 2 : 0;
		const visible = Math.abs(offsetX) <= bounds.width / 2 && Math.abs(offsetY) <= bounds.height / 2;
		view.reticle = {
			x: ((visible ? offsetX : 0) - view.x) / (stage.clientWidth * view.zoom),
			y: ((visible ? offsetY : 0) - view.y) / (stage.clientHeight * view.zoom),
		};
	}
	view.zoom = Math.max(1, Math.min(chartZoomLimit(stage.clientWidth), view.zoom * 2 ** (-zoom * Math.abs(zoom) * 1.5 * dt)));
	const dx = x * Math.abs(x); const dy = y * Math.abs(y);
	const distance = Math.max(230, Math.min(viewport.clientWidth, viewport.clientHeight) * .9) * dt / Math.max(1, Math.hypot(dx, dy));
	view.reticle = {
		x: Math.max(-.5, Math.min(.5, view.reticle.x + dx * distance / (stage.clientWidth * view.zoom))),
		y: Math.max(-.5, Math.min(.5, view.reticle.y + dy * distance / (stage.clientHeight * view.zoom))),
	};
	updateTransform(root, true);
	if (focused !== viewport) viewport.focus({ preventScroll: true });
};
export const selectTerritoryReticle = function (root: HTMLElement) {
	if (!viewFor(root).reticle || !root.querySelector('.territory-viewport:focus')) return false;
	updateTransform(root, true);
	const target = viewFor(root).target;
	if (target && root.contains(target) && !target.disabled) target.click();
	return true;
};
export const handleTerritoryZoomKey = function (root: HTMLElement, event: KeyboardEvent) {
	if (root.dataset['view'] !== 'route' || event.ctrlKey || event.metaKey || event.altKey || root.querySelector('.planet-popover:popover-open')) return false;
	if (event.key === '+' || event.key === '=') zoomChart(root, .5);
	else if (event.key === '-') zoomChart(root, -.5);
	else return false;
	event.preventDefault();
	return true;
};
export const focusTerritoryMap = function (root: HTMLElement, planetId: PlanetId) {
	const stage = root.querySelector<HTMLElement>('.territory-stage');
	if (!stage?.clientWidth) return;
	clearTerritoryReticle(root);
	const planet = chartPlanet(planetId); const view = viewFor(root);
	const marker = stage.querySelector<HTMLButtonElement>(`[data-system="${planetId}"]:not(:disabled)`);
	view.zoom = marker?.classList.contains('current-system') && stage.clientWidth >= MIN_BAND_WIDTH ? 1 : Math.max(1, 1400 / stage.clientWidth);
	view.x = (.5 - planet.x / 100) * stage.clientWidth * view.zoom;
	view.y = (.5 - planet.y / 100) * stage.clientHeight * view.zoom;
	view.pointers.clear();
	updateTransform(root);
	marker?.focus({ preventScroll: true });
};
export const frameTransitRoute = function (root: HTMLElement, origin: PlanetId, destination: PlanetId) {
	const stage = root.querySelector<HTMLElement>('.territory-stage');
	const viewport = root.querySelector<HTMLElement>('.territory-viewport');
	if (!stage?.clientWidth || !stage.clientHeight || !viewport?.clientWidth || !viewport.clientHeight) return;
	const from = chartPlanet(origin), to = chartPlanet(destination);
	const width = Math.abs(to.x - from.x) / 100 * stage.clientWidth;
	const height = Math.abs(to.y - from.y) / 100 * stage.clientHeight;
	const view = viewFor(root);
	// Reserve space around the endpoints for planet labels and the ship marker.
	view.zoom = Math.max(1, Math.min(3, viewport.clientWidth / (width + 100), viewport.clientHeight / (height + 84)));
	const center = { x: (from.x + to.x) / 200 - .5, y: (from.y + to.y) / 200 - .5 };
	view.x = -center.x * stage.clientWidth * view.zoom;
	view.y = -center.y * stage.clientHeight * view.zoom;
	if (view.reticle) view.reticle = center;
	updateTransform(root, viewport === document.activeElement);
};
export const renderTerritoryMap = function (root: HTMLElement, campaign: Campaign, destination: PlanetId, select: (id: PlanetId) => void, details: TemplateResult, storyPlanets: readonly PlanetId[], shipId: CarrierId, redraw: () => void) {
	const view = viewFor(root);
	if (view.seed !== campaign.seed) {
		view.seed = campaign.seed;
		view.fleet = true; view.difficulty = false; view.military = false; view.legend = false;
	}
	const { systems, labels, borders } = chartSurvey(campaign);
	const orders = view.military ? offensives(campaign) : [];
	const access = view.difficulty ? boardAccess(campaign, shipId) : undefined;
	const sites = infestationSites(campaign);
	const { orbit, flights } = chartFleet(campaign, shipId, view.fleet);
	const { planetId, transit } = carrierCompany(campaign, shipId) ?? campaign;
	const current = chartPlanet(planetId);
	const course = chartPlanet(transit?.destination ?? destination);
	const lead = trackedLead(campaign);
	const target = lead && leadDestination(lead);
	const captions = [current, course, ...Array.from(orbit.keys(), chartPlanet), ...storyPlanets.map(chartPlanet), ...(target ? [chartPlanet(target)] : [])];
	const names = labels.map(function ({ faction, candidates }) {
		const anchor = candidates.find(function ({ x, y, point }) {
			if (flights.some(function (ship) { return Math.abs(x - ship.x) < 14 && Math.abs(y - ship.y) < 9; })) return false;
			return !captions.some(function (port) {
				const captionY = port.y + (port.y > 90 ? -5 : 5);
				const nearFlag = port.id === target && Math.abs(y - (port.y - 4)) < 5;
				return Math.abs(x - port.x) < 14 && (nearFlag || Math.abs(y - captionY) < 5);
			}) && leadingFaction(territoryScores(campaign, point.x, point.y)) === faction.id;
		});
		return anchor ? html`<span class="territory-name" style="left:${anchor.x}%;top:${anchor.y}%;color:${faction.color}">${faction.insignia} ${faction.shortName}</span>` : nothing;
	});
	const elapsed = transit ? tripDays(current.id, course.id) - transit.remainingDays : 0;
	const toggle = function (layer: 'fleet' | 'military' | 'difficulty' | 'legend') {
		view[layer] = !view[layer];
		redraw();
	};
	const fit = function () {
		clearTerritoryReticle(root);
		view.zoom = 1; view.x = 0; view.y = 0;
		updateTransform(root);
	};
	let observer: ResizeObserver | undefined;
	const observe = function (element: Element | undefined) {
		observer?.disconnect();
		if (!element) return;
		observer = new ResizeObserver(function ([entry]) {
			if (!entry?.contentRect.width || !entry.contentRect.height) return;
			// The bridge refreshes the starmap while it is hidden. Only sample
			// the field when there is a visible viewport to paint.
			const regions = element.querySelector<SVGGElement>('.territory-regions');
			if (regions) render(borders(), regions);
			updateTransform(root, element === document.activeElement && Boolean(root.closest('.using-gamepad')));
		});
		observer.observe(element);
	};
	const inspect = function (id: PlanetId, event: MouseEvent) {
		if (event.detail > 0 && view.suppressClick) return;
		view.restoreReticle = event.detail === 0 && Boolean(root.querySelector('.territory-viewport:focus'));
		select(id);
		const popover = root.querySelector<HTMLElement>('.planet-popover');
		if (!popover) return;
		popover.showPopover();
		positionPlanetPopover(root);
		const action = popover.querySelector<HTMLElement>('.planet-actions button:not(:disabled)');
		if (action) focusMenuControl(action);
	};
	const detailsToggled = function (event: Event) {
		const popover = event.currentTarget;
		if (!(popover instanceof HTMLElement)) return;
		if (popover.matches(':popover-open')) positionPlanetPopover(root);
		else if (!root.hidden && !root.inert && root.dataset['view'] === 'route') {
			// Native light-dismiss can leave focus on the chart's blank surface.
			// Keep a deliberately clicked button, or return to the selected system.
			const focused = document.activeElement;
			if (focused === document.body || focused instanceof HTMLElement && root.contains(focused) && !focused.matches('.territory-viewport') && !menuControls(root).includes(focused)) {
				closePlanetDetails(root);
			}
		}
		root.dispatchEvent(new CustomEvent('workspacechange', { bubbles: true }));
	};
	return html`<div class="territory-chart" style="--conflict-color:${CONFLICT_COLOR}">
		<div class="chart-caption">
			<span class="chart-title">WAYFARER REACH <small>DAY ${String(campaign.day).padStart(3, '0')}</small></span>
			<span class="chart-pad-help"><span>LEFT STICK · AIM</span><span>RIGHT STICK ↑↓ · ZOOM</span><span>D-PAD ↑ · LAYERS</span><span><span data-controller-button="0"></span> INSPECT</span></span>
			<span class="chart-pointer-help">PINCH / SCROLL / + − TO ZOOM · DRAG TO PAN</span>
			<div class="chart-tools" data-menu-row>
				<button data-chart-layer="difficulty" aria-pressed=${view.difficulty} @click=${function () { toggle('difficulty'); }}>Difficulty</button>
				<button data-chart-layer="military" aria-pressed=${view.military} @click=${function () { toggle('military'); }}>Military intel</button>
				${campaign.carriers?.length ? html`<button data-chart-layer="fleet" aria-pressed=${view.fleet} @click=${function () { toggle('fleet'); }}>Fleet</button>` : nothing}
				<button data-chart-fit @click=${fit}>Fit map</button>
				<button data-chart-key aria-pressed=${view.legend} @click=${function () { toggle('legend'); }}>Key</button>
			</div>
		</div>
		<div class="territory-viewport" tabindex="-1" ${ref(observe)}
			@pointerdown=${function (event: PointerEvent) {
				if (event.button !== 0 || view.pointers.size >= 2) return;
				const target = event.target; if (!(target instanceof Element)) return;
				if (view.pointers.size === 0) view.suppressClick = false;
				view.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY });
				// Keep marker taps targeted at the marker while capturing drags outside it.
				target.setPointerCapture(event.pointerId);
				if (view.pointers.size > 1 && !view.suppressClick) {
					view.suppressClick = true;
					root.dispatchEvent(new Event('chartgesture', { bubbles: true }));
				}
			}}
			@pointermove=${function (event: PointerEvent) {
				const previous = view.pointers.get(event.pointerId); if (!previous) return;
				const next = { ...previous, x: event.clientX, y: event.clientY };
				const other = Array.from(view.pointers.entries()).find(function ([id]) { return id !== event.pointerId; })?.[1];
				view.pointers.set(event.pointerId, next);
				if (!view.suppressClick && Math.hypot(next.x - next.startX, next.y - next.startY) > 5) {
					view.suppressClick = true;
					root.dispatchEvent(new Event('chartgesture', { bubbles: true }));
				}
				if (other) {
					const viewport = event.currentTarget; if (!(viewport instanceof HTMLElement)) return;
					const bounds = viewport.getBoundingClientRect();
					const oldX = (previous.x + other.x) / 2 - bounds.left - bounds.width / 2;
					const oldY = (previous.y + other.y) / 2 - bounds.top - bounds.height / 2;
					const newX = (next.x + other.x) / 2 - bounds.left - bounds.width / 2;
					const newY = (next.y + other.y) / 2 - bounds.top - bounds.height / 2;
					const distance = Math.hypot(previous.x - other.x, previous.y - other.y);
					const nextDistance = Math.hypot(next.x - other.x, next.y - other.y);
					const stage = viewport.querySelector<HTMLElement>('.territory-stage');
					if (!stage?.clientWidth) return;
					const nextZoom = Math.max(1, Math.min(chartZoomLimit(stage.clientWidth), view.zoom * (distance > 0 ? nextDistance / distance : 1)));
					const ratio = nextZoom / view.zoom;
					view.x = newX - (oldX - view.x) * ratio;
					view.y = newY - (oldY - view.y) * ratio;
					view.zoom = nextZoom;
				} else if (view.suppressClick) {
					view.x += next.x - previous.x; view.y += next.y - previous.y;
				}
				updateTransform(root);
			}}
			@pointerup=${function (event: PointerEvent) { view.pointers.delete(event.pointerId); }}
			@pointercancel=${function (event: PointerEvent) { view.pointers.delete(event.pointerId); view.suppressClick = true; }}
			@lostpointercapture=${function (event: PointerEvent) { view.pointers.delete(event.pointerId); }}
			@wheel=${function (event: WheelEvent) { event.preventDefault(); zoomChart(root, event.deltaY < 0 ? .2 : -.2, event); }}>
			<div class="territory-stage" @focusin=${function (event: FocusEvent) {
					if (view.pointers.size > 0 || !(event.target instanceof HTMLElement) || !event.target.matches('.system-marker')) return;
					const viewport = root.querySelector<HTMLElement>('.territory-viewport'); if (!viewport) return;
					const bounds = viewport.getBoundingClientRect(); const marker = event.target.getBoundingClientRect();
					const margin = 20;
					view.x += marker.left < bounds.left + margin ? bounds.left + margin - marker.left : marker.right > bounds.right - margin ? bounds.right - margin - marker.right : 0;
					view.y += marker.top < bounds.top + margin ? bounds.top + margin - marker.top : marker.bottom > bounds.bottom - margin ? bounds.bottom - margin - marker.bottom : 0;
					updateTransform(root);
				}}>
				<svg viewBox="0 0 ${WIDTH} ${HEIGHT}" class="territory-field" aria-hidden="true">
					<defs>
						<pattern id="conflict-hatch" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
							<path d="M4 0V9" stroke="var(--conflict-color)" stroke-opacity=".38" stroke-width="1.5"/>
						</pattern>
						<pattern id="chart-grid" width="100" height="66" patternUnits="userSpaceOnUse"><path d="M100 0H0V66" fill="none" stroke="#b4d4dd" stroke-opacity=".07"/></pattern>
					</defs>
					<rect width="1000" height="660" fill="url(#chart-grid)"/>
					<g class="territory-regions"></g>
					${guard([], function () { return stars; })}
					${orders.map(function (order) { return assaultPath(order, orders); })}
					${flights.map(function ({ id, from, to, x, y }) {
						return svg`<g class=${id === shipId ? 'active-flight' : 'fleet-flight'}>
							<path class="plotted-course" d="M${from.x * 10},${from.y * 6.6} L${to.x * 10},${to.y * 6.6}"/>
							<path class="traveled-course" d="M${from.x * 10},${from.y * 6.6} L${x * 10},${y * 6.6}"/>
						</g>`;
					})}
					${transit ? nothing : svg`<path class="plotted-course" d="M${current.x * 10},${current.y * 6.6} L${course.x * 10},${course.y * 6.6}"/>`}
				</svg>
				${names}
				${flights.map(function ({ id, name, x, y, heading, days }, index) {
					const row = flights.slice(0, index).filter(function (other) { return other.x === x && other.y === y; }).length;
					return html`<span class="transit-carrier" ?data-selected=${id === shipId} ?data-west=${x < 10} ?data-east=${x > 90} ?data-north=${y < 10}
						style="left:${x}%;top:${y}%;--heading:${heading}rad;--row:${row}">
						${carrierIcon}<b>${name} · ${days}d</b></span>`;
				})}
				${systems.map(function ({ world, intel }) {
					const faction = mapFaction(intel.owner);
					const story = storyPlanets.includes(world.id);
					const attacks = orders.filter(function (order) { return order.planetId === world.id; });
					const supplies = orders.filter(function (order) { return order.source === world.id; });
					const site = sites.find(function (entry) { return entry.planetId === world.id; });
					const docked = !transit && world.id === current.id;
					const ships = orbit.get(world.id);
					const routeNote = transit && world.id === current.id ? `Departed day ${campaign.day - elapsed}`
						: transit && world.id === transit.destination ? `ETA day ${campaign.day + transit.remainingDays}` : '';
					const tracked = lead && target === world.id;
					const label = tracked || story || ships || routeNote || world.id === destination;
					const jobs = access?.get(world.id);
					const resistance = view.military && intel.resistance ? mapFaction(intel.resistance) : undefined;
					const title = [
						world.name, ships?.join(', '), faction.shortName, `${intel.danger} ${intel.intensity}/100`,
						jobs && `New work forecast T${tierBand(intel)} · ${jobs.label}`,
						view.military && `Pressure ${intel.trend}`, resistance && `${resistance.shortName} resistance`,
						...attacks.map(function (order) { return `${mapFaction(order.attacker).shortName} from ${getPlanet(order.source).name} · Day ${order.deadline}`; }),
						...supplies.map(function (order) { return `Supplies assault on ${getPlanet(order.planetId).name}`; }),
						tracked && 'Tracked · ' + leadStep(lead), story && 'Campaign signal', site && `Infestation ${site.strength}/3`,
					].filter(Boolean).join(' · ');
					const heat = intel.intensity >= 85 ? 'major' : intel.intensity >= 70 ? 'high' : intel.intensity >= 50 ? 'moderate' : intel.conflict ? 'low' : 'quiet';
					return html`<button class="system-marker ${ships ? 'fleet-orbit' : ''} ${docked ? 'current-system' : ''} ${story ? 'story-system' : ''}"
						style="left:${world.x}%;top:${world.y}%;--system-color:${faction.color}"
						data-system=${world.id} ?data-tracked=${tracked} data-heat=${heat} data-eligibility=${jobs?.status ?? nothing}
						?data-offensive=${attacks.length > 0} ?data-supply-base=${supplies.length > 0}
						?data-west=${world.x < 9} ?data-east=${world.x > 91} ?data-south=${world.y > 90}
						aria-label=${title} title=${title} aria-pressed=${world.id === destination} ?disabled=${Boolean(campaign.active)}
						@click=${function (event: MouseEvent) { inspect(world.id, event); }}>
						${site ? infestationSymbol(site.strength) : nothing}
						${tracked ? html`<b class="map-flag">${trackingFlag}</b>` : nothing}
						<i></i>
						${ships ? carrierIcon : nothing}
						${jobs ? html`<b class="tier-band">${tierBand(intel)}</b>` : nothing}
						${view.military && intel.trend !== 'stable' ? html`<b class="front-trend" data-trend=${intel.trend}>${intel.trend === 'rising' ? '↑' : '↓'}</b>` : nothing}
						${resistance ? html`<b class="resistance-cell" style="color:${resistance.color}">${resistance.insignia}</b>` : nothing}
						<span class=${label ? '' : 'minor-system-name'}>${world.name}
							${ships?.map(function (name) { return html`<small class="orbit-label">${name} · Orbit</small>`; })}
							${routeNote ? html`<small>${routeNote}</small>` : nothing}
							${story ? html`<small class="signal-label">◆ SIGNAL</small>` : nothing}
							${attacks.map(function (order) { return html`<small class="assault-label">${mapFaction(order.attacker).shortName} · DAY ${order.deadline}</small>`; })}
						</span>
					</button>`;
				})}
			</div>
			<span class="chart-reticle"></span>
			<span class="chart-reticle-name"></span>
		</div>
		<aside id="system-details" class="planet-popover" popover="auto" role="dialog" aria-label="Selected planet" @toggle=${detailsToggled}>
			<button class="planet-popover-close" aria-label="Close planet details" @click=${function () { closePlanetDetails(root); }}>×</button>
			${details}
		</aside>
		<div class="chart-legend" ?data-expanded=${view.legend}>
			<div class="chart-powers">${mapFactions.map(function (faction) {
				return html`<span style="color:${faction.color}"><b>${faction.insignia}</b>${faction.shortName}</span>`;
			})}</div>
			<div class="chart-keys">
				<span class="conflict-key">Conflict zone</span><span>Intensity</span><span>● Quiet</span><span data-heat="low">◌ Low</span><span data-heat="moderate">○ Moderate</span>
				<span data-heat="high">◉ High</span><span data-heat="major">◎ Major</span>
				${view.difficulty ? html`<span class="tier-key">Tier forecast</span><span>Live board</span><span data-eligibility="eligible">Eligible</span><span data-eligibility="locked">Locked</span><span data-eligibility="empty">Empty</span>` : nothing}
				${view.military ? html`<span class="supply-key">◇ Supply</span><span class="assault-key">» [ ] Assault</span>
					<span>↑ Rising · ↓ Falling · No arrow stable</span>
					${systems.some(function ({ intel }) { return intel.resistance; }) ? html`<span>Insignia · Resistance</span>` : nothing}
					${!orders.length ? html`<span>No active assaults</span>` : nothing}` : nothing}
				${sites.length ? html`<span class="infestation-key">${infestationSymbol(3)} Infestation</span>` : nothing}
			</div>
		</div>
	</div>`;
};

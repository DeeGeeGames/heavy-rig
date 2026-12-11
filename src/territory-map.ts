import { html, svg, type TemplateResult } from 'lit-html';
import { ref } from 'lit-html/directives/ref.js';
import { contours } from 'd3-contour';
import { focusMenuControl, menuControls } from './menu-focus';
import { chartPanLimit, placeChartReticle } from './chart-reticle';
import { FACTIONS, getFaction, type Campaign } from './campaign';
import type { FactionId, PlanetId } from './campaign-types';
import { offensives, type Offensive } from './fronts';
import { infestationSites } from './infestation';
import { FACTION_CENTERS, PLANETS, getPlanet, getSystemIntel, randomSource, territoryScores, tripDays, type TerritoryContext } from './universe';

const WIDTH = 1000; const HEIGHT = 660; const COLUMNS = 180; const ROWS = 120;
let cached: TerritoryContext & { paths: ReadonlyMap<FactionId, string> } | undefined;
const territoryPaths = function (context: TerritoryContext): ReadonlyMap<FactionId, string> {
	if (cached?.seed === context.seed && cached.day === context.day && cached.universe.influence === context.universe.influence
		&& cached.universe.war?.reports === context.universe.war?.reports) return cached.paths;
	const samples = Array.from({ length: COLUMNS * ROWS }, function (_, index) { return territoryScores(context, (index % COLUMNS + .5) / COLUMNS * 100, (Math.floor(index / COLUMNS) + .5) / ROWS * 100); });
	const contour = contours().size([COLUMNS, ROWS]);
	const paths = new Map(FACTIONS.map(function (faction) {
		const values = samples.map(function (sample) { return sample[faction.id] - Math.max(0, ...FACTIONS.filter(function (other) { return other.id !== faction.id; }).map(function (other) { return sample[other.id]; })); });
		const shape = contour.contour(values, 0);
		const path = shape.coordinates.flatMap(function (polygon) { return polygon.map(function (ring) { return ring.map(function (point, index) { return `${index ? 'L' : 'M'}${((point[0] ?? 0) / COLUMNS * WIDTH).toFixed(1)},${((point[1] ?? 0) / ROWS * HEIGHT).toFixed(1)}`; }).join('') + 'Z'; }); }).join('');
		return [faction.id, path] as const;
	}));
	cached = { seed: context.seed, day: context.day, universe: context.universe, paths };
	return paths;
};
const assaultPath = function (order: Offensive) {
	const base = getPlanet(order.source), target = getPlanet(order.planetId);
	const x = base.x * WIDTH / 100, y = base.y * HEIGHT / 100;
	const dx = target.x * WIDTH / 100 - x, dy = target.y * HEIGHT / 100 - y;
	const length = Math.hypot(dx, dy);
	return svg`<g class="offensive-vector" transform="translate(${x} ${y}) rotate(${Math.atan2(dy, dx) * 180 / Math.PI})" stroke=${getFaction(order.attacker).color}>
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
	return Array.from({ length: 540 }, function () { return { x: random() * WIDTH, y: random() * HEIGHT, radius: .3 + random() * 1.05, opacity: .2 + random() * .55 }; });
}();
interface ChartPointer { x: number; y: number; startX: number; startY: number }
interface ChartView {
	zoom: number; x: number; y: number; pointers: Map<number, ChartPointer>; suppressClick: boolean;
	reticle?: { x: number; y: number }; target?: HTMLButtonElement; restoreReticle?: boolean;
}
const views = new WeakMap<HTMLElement, ChartView>();
const viewFor = function (root: HTMLElement) {
	const existing = views.get(root); if (existing) return existing;
	const view: ChartView = { zoom: 1, x: 0, y: 0, pointers: new Map(), suppressClick: false }; views.set(root, view); return view;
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
	popover.style.maxHeight = `${Math.max(0, bounds.height - 16)}px`;
	const width = popover.offsetWidth; const height = popover.offsetHeight;
	const x = point.left + point.width / 2; const y = point.top + point.height / 2;
	const left = x + 24 + width < bounds.right - 8 ? x + 24 : x - width - 24;
	popover.style.left = `${Math.max(bounds.left + 8, Math.min(bounds.right - width - 8, left))}px`;
	popover.style.top = `${Math.max(bounds.top + 8, Math.min(bounds.bottom - height - 8, y - height / 2))}px`;
};
const updateTransform = function (root: HTMLElement, aim = false) {
	const view = viewFor(root); const stage = root.querySelector<HTMLElement>('.territory-stage');
	const viewport = root.querySelector<HTMLElement>('.territory-viewport');
	if (!stage || !viewport) return;
	const viewportWidth = viewport.clientWidth; const viewportHeight = viewport.clientHeight;
	if (!viewportWidth || !viewportHeight) return;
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
			for (const planet of PLANETS) {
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
				const name = viewport.querySelector('.chart-reticle-name');
				if (name) name.textContent = closest && target ? getPlanet(closest).name : '';
			}
			reticle.classList.toggle('has-target', Boolean(target));
		}
	} else {
		const limitX = chartPanLimit(width, viewportWidth);
		const limitY = chartPanLimit(height, viewportHeight);
		view.x = Math.max(-limitX, Math.min(limitX, view.x)); view.y = Math.max(-limitY, Math.min(limitY, view.y));
	}
	stage.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`;
	positionPlanetPopover(root);
};
const zoomChart = function (root: HTMLElement, delta: number) {
	const view = viewFor(root);
	view.zoom = Math.max(1, Math.min(3, view.zoom + delta));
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
	view.zoom = Math.max(1, Math.min(3, view.zoom * 2 ** (-zoom * Math.abs(zoom) * 1.5 * dt)));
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
	if (!stage) return;
	clearTerritoryReticle(root);
	const planet = getPlanet(planetId); const view = viewFor(root);
	view.zoom = 3;
	view.x = (.5 - planet.x / 100) * stage.clientWidth * view.zoom;
	view.y = (.5 - planet.y / 100) * stage.clientHeight * view.zoom;
	view.pointers.clear();
	updateTransform(root);
	root.querySelector<HTMLButtonElement>(`[data-system="${planetId}"]:not(:disabled)`)?.focus({ preventScroll: true });
};
export const frameTransitRoute = function (root: HTMLElement, origin: PlanetId, destination: PlanetId) {
	const stage = root.querySelector<HTMLElement>('.territory-stage');
	const viewport = root.querySelector<HTMLElement>('.territory-viewport');
	if (!stage?.clientWidth || !stage.clientHeight || !viewport?.clientWidth || !viewport.clientHeight) return;
	const from = getPlanet(origin), to = getPlanet(destination);
	const width = Math.abs(to.x - from.x) / 100 * stage.clientWidth;
	const height = Math.abs(to.y - from.y) / 100 * stage.clientHeight;
	const view = viewFor(root);
	// The planet labels and ship marker scale with the chart. Reserve their space before zooming.
	view.zoom = Math.max(1, Math.min(3, viewport.clientWidth / (width + 100), viewport.clientHeight / (height + 84)));
	const center = { x: (from.x + to.x) / 200 - .5, y: (from.y + to.y) / 200 - .5 };
	view.x = -center.x * stage.clientWidth * view.zoom;
	view.y = -center.y * stage.clientHeight * view.zoom;
	if (view.reticle) view.reticle = center;
	updateTransform(root, viewport === document.activeElement);
};
export const renderTerritoryMap = function (root: HTMLElement, campaign: Campaign, destination: PlanetId, select: (id: PlanetId) => void, details: TemplateResult, storyPlanets: readonly PlanetId[], shipName = 'HRV Wayfarer') {
	const paths = territoryPaths(campaign);
	const orders = offensives(campaign);
	const sites = infestationSites(campaign);
	const { transit } = campaign;
	const current = getPlanet(campaign.planetId);
	const course = getPlanet(transit?.destination ?? destination);
	const duration = tripDays(current.id, course.id);
	const elapsed = transit ? duration - transit.remainingDays : 0;
	const progress = duration ? elapsed / duration : 0;
	const dx = course.x - current.x, dy = course.y - current.y;
	const shipX = current.x + dx * progress, shipY = current.y + dy * progress;
	const view = viewFor(root);
	let observer: ResizeObserver | undefined;
	const observe = function (element: Element | undefined) {
		observer?.disconnect();
		if (!element) return;
		observer = new ResizeObserver(function () {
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
	return html`<div class="territory-chart">
		<div class="chart-caption">
			<span>THE WAYFARER REACH</span>
			<span class="chart-pad-help"><span>LEFT STICK · PAN / AIM</span><span>RIGHT STICK ↑↓ · ZOOM</span><span><span data-controller-button="0"></span> INSPECT</span></span>
			<span class="chart-pointer-help">PINCH / SCROLL / + − TO ZOOM · DRAG TO PAN</span>
			<small>LIVE FRONT / DAY ${String(campaign.day).padStart(3, '0')}</small>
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
					const nextZoom = Math.max(1, Math.min(3, view.zoom * (distance > 0 ? nextDistance / distance : 1)));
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
			@wheel=${function (event: WheelEvent) { event.preventDefault(); zoomChart(root, event.deltaY < 0 ? .2 : -.2); }}>
			<div class="territory-stage" @focusin=${function (event: FocusEvent) {
					if (view.pointers.size > 0 || !(event.target instanceof HTMLElement) || !event.target.matches('.system-marker')) return;
					const viewport = root.querySelector<HTMLElement>('.territory-viewport'); if (!viewport) return;
					const bounds = viewport.getBoundingClientRect(); const marker = event.target.getBoundingClientRect();
					const margin = 20;
					view.x += marker.left < bounds.left + margin ? bounds.left + margin - marker.left : marker.right > bounds.right - margin ? bounds.right - margin - marker.right : 0;
					view.y += marker.top < bounds.top + margin ? bounds.top + margin - marker.top : marker.bottom > bounds.bottom - margin ? bounds.bottom - margin - marker.bottom : 0;
					updateTransform(root);
				}} style="transform:translate(${view.x}px,${view.y}px) scale(${view.zoom})">
				<svg viewBox="0 0 ${WIDTH} ${HEIGHT}" class="territory-field" aria-hidden="true">
					<defs><pattern id="chart-grid" width="100" height="66" patternUnits="userSpaceOnUse"><path d="M100 0H0V66" fill="none" stroke="#b4d4dd" stroke-opacity=".07"/></pattern></defs>
					<rect width="1000" height="660" fill="url(#chart-grid)"/>
					${FACTIONS.map(function (faction) { return svg`<path class="territory-glow" d=${paths.get(faction.id) ?? ''} style="--territory-color:${faction.color}"/><path class="territory-border" d=${paths.get(faction.id) ?? ''} style="--territory-color:${faction.color}"/>`; })}
					${stars.map(function (star) { return svg`<circle cx=${star.x} cy=${star.y} r=${star.radius} fill="#c1dce3" opacity=${star.opacity}/>`; })}
					${orders.map(assaultPath)}
					<path class="plotted-course" d="M${current.x * 10},${current.y * 6.6} L${course.x * 10},${course.y * 6.6}"/>
					${transit ? svg`<path class="traveled-course" d="M${current.x * 10},${current.y * 6.6} L${shipX * 10},${shipY * 6.6}"/>` : ''}
				</svg>
				${FACTIONS.map(function (faction) { const center = FACTION_CENTERS[faction.id]; return html`<span class="territory-name" style="left:${center.x}%;top:${center.y}%;color:${faction.color}">${faction.name}</span>`; })}
				<span class="unclaimed-label">UNCLAIMED SPACE</span>
				${transit ? html`<span class="transit-carrier" style="left:${shipX}%;top:${shipY}%;--heading:${Math.atan2(dy * HEIGHT, dx * WIDTH)}rad"><i></i><b>${shipName}</b></span>` : ''}
				${PLANETS.map(function (world) {
					const intel = getSystemIntel(campaign, world.id); const faction = intel.owner ? getFaction(intel.owner) : undefined;
					const story = storyPlanets.includes(world.id);
					const target = orders.find(function (order) { return order.planetId === world.id; });
					const base = orders.find(function (order) { return order.source === world.id; });
					const front = target ? ` · ${getFaction(target.attacker).shortName} assault day ${target.deadline}` : '';
					const supply = base ? ` · Supplies ${getPlanet(base.planetId).name} assault` : '';
					const site = sites.find(function (entry) { return entry.planetId === world.id; });
					const hazard = site ? ` · Infestation ${site.strength}/3` : '';
					const docked = !transit && world.id === current.id;
					const routeNote = docked ? shipName : transit && world.id === current.id ? `Departed day ${campaign.day - elapsed}`
						: transit && world.id === transit.destination ? `ETA day ${campaign.day + transit.remainingDays}` : '';
					const label = story || routeNote || world.id === destination || !world.id.startsWith('system-');
					return html`<button class="system-marker ${intel.conflict ? 'conflict-system' : ''} ${docked ? 'current-system' : ''} ${story ? 'story-system' : ''}"
						style="left:${world.x}%;top:${world.y}%;--system-color:${faction?.color ?? '#7c96a0'}"
						data-system=${world.id} ?data-offensive=${Boolean(target)} ?data-supply-base=${Boolean(base)}
						aria-label="${world.name} · ${faction?.name ?? 'Unclaimed'} · ${intel.conflict ? 'Conflict zone' : 'No conflict'}${story ? ' · Campaign signal' : ''}${front}${supply}${hazard}"
						aria-pressed=${world.id === destination} ?disabled=${Boolean(campaign.active)}
						title="${world.name} · ${story ? 'CAMPAIGN SIGNAL' : intel.conflict ? 'CONFLICT ZONE' : faction?.shortName ?? 'UNCLAIMED'}${front}${supply}${hazard}"
						@click=${function (event: MouseEvent) { inspect(world.id, event); }}>
						${site ? infestationSymbol(site.strength) : ''}
						<i></i><span class=${label ? '' : 'minor-system-name'}>${world.name}
							${routeNote ? html`<small>${routeNote}</small>` : ''}
							${story ? html`<small class="signal-label">◆ SIGNAL</small>` : ''}
							${target ? html`<small class="assault-label">ASSAULT · DAY ${target.deadline}</small>` : ''}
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
		<div class="chart-legend">${FACTIONS.map(function (faction) { return html`<span style="--legend-color:${faction.color}"><i></i>${faction.shortName}</span>`; })}
			<span style="--legend-color:#718792"><i></i>UNCLAIMED</span><span class="conflict-key">◌ CONFLICT</span>
			${orders.length ? html`<span class="assault-key">[ ] ASSAULT</span><span class="supply-key">◇ SUPPLY BASE</span>` : ''}
			${sites.length ? html`<span class="infestation-key">${infestationSymbol(3)} INFESTATION</span>` : ''}
		</div>
	</div>`;
};

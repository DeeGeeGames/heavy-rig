import { html, render } from 'lit-html';
import { BIOME_NAMES, type Contract, type MissionMap } from './campaign-types';
import { getPlanet } from './campaign';
import { generateMissionMap } from './missions';
import { compoundFor } from './mission-compounds';
import { isOptionalOutpost, missionSiteName } from './mission-site-labels';
import { drawConvoyRoute } from './convoy';
import { drawRecoveryFlightPath } from './recovery-flight-map';
import { drawCommanderRoute } from './commander-transfer';
import { RESERVE_FLIGHT_ETA } from './recovery-reserve';
import { selectedVariant } from './mission-variants';
import type { Point } from './simulation';
import { groundHeight } from './terrain-elevation';

// Keep the projection in the table's design coordinates and supersample its
// lines and lettering. World coordinates are mission metres; relief is exaggerated.
const WIDTH = 320;
const HEIGHT = 238;
const SURVEY_RESOLUTION = 3;
const surveySites = function (contract: Contract, map: MissionMap) {
	return (map.sites.length ? map.sites : [map.objective]).map(function (at, index) {
		const optional = isOptionalOutpost(contract, index);
		const planned = contract.fieldLayout === 'spread-sites' ? compoundFor(contract, map.biome, index)?.name : undefined;
		const processor = contract.kind === 'demolition' && contract.fieldLayout === 'spread-sites' && !optional ? 'Processing facility' : undefined;
		return { at, index, optional, name: missionSiteName(map, index, contract) ?? planned ?? processor };
	});
};
const paintSurvey = function (canvas: HTMLCanvasElement, map: MissionMap, sites: ReturnType<typeof surveySites>, showPickup: boolean, reserveFlight: boolean) {
	const ctx = canvas.getContext('2d');
	if (!ctx) return;
	ctx.scale(SURVEY_RESOLUTION, SURVEY_RESOLUTION);
	const low = map.terrain?.elevation?.minHeight ?? 0, high = map.terrain?.elevation?.maxHeight ?? 0;
	const spanX = map.width * .041 + map.height * .024;
	const spanY = map.width * .011 + map.height * .024 + (high - low) * .139;
	const scale = Math.min(1, (WIDTH - 16) / spanX, (HEIGHT - 62) / spanY);
	const project = function (at: Point): Point {
		const dx = at.x - map.width / 2;
		const dy = at.y - map.height / 2;
		return {
			x: WIDTH / 2 + (dx * .041 - dy * .024) * scale,
			y: HEIGHT * .54 + (dx * .011 + dy * .024 - (groundHeight(map.terrain, at) - (low + high) / 2) * .139) * scale,
		};
	};
	const cols = Math.max(1, Math.round(map.width * scale / 132));
	const rows = Math.max(1, Math.round(map.height * scale / 132));
	const mesh = Array.from({ length: rows + 1 }, function (_, y) {
		return Array.from({ length: cols + 1 }, function (_, x) {
			return project({ x: x * map.width / cols, y: y * map.height / rows });
		});
	});
	ctx.clearRect(0, 0, WIDTH, HEIGHT);
	ctx.lineWidth = .8;
	for (let y = 0; y < rows; y++) {
		for (let x = 0; x < cols; x++) {
			const a = mesh[y]?.[x], b = mesh[y]?.[x + 1], c = mesh[y + 1]?.[x + 1], d = mesh[y + 1]?.[x];
			if (!a || !b || !c || !d) continue;
			const slope = (b.y - a.y) + (d.y - a.y) - 4;
			ctx.fillStyle = slope < -3 ? '#464d69' : slope > 3 ? '#202333' : '#2d3248';
			ctx.strokeStyle = slope > 3 ? '#68718a' : '#acb4d1';
			ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.closePath();
			ctx.fill(); ctx.stroke();
		}
	}
	ctx.lineWidth = 1.45;
	ctx.strokeStyle = '#edac5d';
	for (const road of map.terrain?.roads ?? []) {
		const first = road[0];
		if (!first) continue;
		const start = project(first);
		ctx.beginPath(); ctx.moveTo(start.x, start.y);
		for (let i = 1; i < road.length; i++) {
			const a = road[i - 1], b = road[i];
			if (!a || !b) continue;
			const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * scale / 65);
			for (let step = 1; step <= steps; step++) {
				const t = step / steps;
				const p = project({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
				ctx.lineTo(p.x, p.y);
			}
		}
		ctx.stroke();
	}
	if (map.convoyRoute) drawConvoyRoute(ctx, map.convoyRoute, project);
	const flightEdge = reserveFlight ? drawRecoveryFlightPath(ctx, map, project) : undefined;
	if (map.commanderRoute) drawCommanderRoute(ctx, map.commanderRoute, project);
	const drop = project(map.drop);
	ctx.fillStyle = '#b5ead6';
	ctx.fillRect(drop.x - 2, drop.y - 2, 5, 5);
	if (showPickup) {
		const pickup = project(map.extraction);
		ctx.strokeStyle = '#9fceff'; ctx.lineWidth = 2;
		ctx.strokeRect(pickup.x - 3, pickup.y - 3, 6, 6);
	}
	const flags: Point[] = [];
	for (const { at, index, optional, name } of sites) {
		const p = project(at);
		let top = p.y - (optional ? 9 : 15);
		// Keep nearby numbered targets legible when their yards share a base.
		while (flags.some(function (flag) { return Math.abs(flag.x - p.x) < 12 && Math.abs(flag.y - top) < 12; })) top -= 12;
		flags.push({ x: p.x, y: top });
		ctx.fillStyle = '#211a18'; ctx.fillRect(p.x - 1, top, 3, p.y - top + 1);
		ctx.fillStyle = optional ? '#adb8c6' : '#ffd27c'; ctx.fillRect(p.x, top + 1, 1, p.y - top);
		if (name) {
			ctx.fillRect(p.x - 5, top - 5, 11, 11);
			ctx.fillStyle = '#211a18'; ctx.font = 'bold 9px monospace'; ctx.textAlign = 'center';
			ctx.fillText(String(index + 1), p.x, top + 4);
		} else {
			ctx.fillRect(p.x - 2, top - 2, 5, 5);
			ctx.fillStyle = '#fff3ca'; ctx.fillRect(p.x - 1, top - 1, 3, 3);
		}
	}
	return flightEdge;
};

const surveyChart = function (contract: Contract) {
	const map = generateMissionMap(contract);
	const canvas = document.createElement('canvas');
	const planet = getPlanet(contract.planetId).name;
	canvas.width = WIDTH * SURVEY_RESOLUTION; canvas.height = HEIGHT * SURVEY_RESOLUTION;
	canvas.setAttribute('role', 'img');
	canvas.setAttribute('aria-label', `${planet} terrain and objective locations for ${contract.title}`);
	const sites = surveySites(contract, map);
	const showPickup = Boolean(contract.reserveFlight) || contract.fieldLayout === 'spread-sites' || contract.fieldLayout === 'staged-defense';
	const flightEdge = paintSurvey(canvas, map, sites, showPickup, Boolean(contract.reserveFlight));
	return { canvas, planet, flightEdge, transfer: map.commanderRoute, biome: BIOME_NAMES[map.biome], sites: sites.filter(function (site) { return site.name; }),
		hasOutposts: sites.some(function (site) { return site.optional; }), showPickup,
		dimensions: `${(map.width / 1000).toFixed(2)} × ${(map.height / 1000).toFixed(2)} km` };
};

export class MissionSurvey extends HTMLElement {
	private readonly charts = new Map<string, ReturnType<typeof surveyChart>>();
	private posting: Contract | undefined;
	private drawn = '';
	private visible = false;
	private frame = 0;
	private readonly visibility = new IntersectionObserver(entries => {
		this.visible = entries.at(-1)?.isIntersecting ?? false;
		this.schedule();
	});

	get contract(): Contract | undefined { return this.posting; }
	set contract(value: Contract) { this.posting = value; this.schedule(); }
	connectedCallback() { this.visibility.observe(this); }
	disconnectedCallback() {
		this.visibility.disconnect();
		this.visible = false;
		cancelAnimationFrame(this.frame);
		this.frame = 0;
	}

	private schedule() {
		if (!this.visible || this.frame) return;
		this.frame = requestAnimationFrame(() => {
			this.frame = 0;
			const contract = this.posting;
			if (!this.visible || !contract) return;
			const key = [contract.id, contract.seed, contract.planetId, contract.kind, contract.tier, contract.fieldLayout, contract.risk?.zone, selectedVariant(contract)?.flag].join('/');
			if (key === this.drawn) return;
			let chart = this.charts.get(key);
			if (!chart) {
				chart = surveyChart(contract);
				const oldest = this.charts.keys().next().value;
				if (this.charts.size >= 8 && oldest !== undefined) this.charts.delete(oldest);
				this.charts.set(key, chart);
			}
			render(html`<div class="survey-scene">
				${chart.canvas}
				<header><span>FIELD SURVEY</span><strong>${chart.planet}</strong></header>
				<div class="survey-legend"><span><i></i> DROP</span>${contract.warzone ? '' : html`<span class="objective"><i></i> OBJECTIVE</span>`}
					${chart.hasOutposts ? html`<span class="outpost"><i></i> OPTIONAL OUTPOST</span>` : ''}
					${chart.showPickup ? html`<span class="pickup"><i></i> ${chart.flightEdge ? 'ALARM PICKUP' : 'FALLBACK PICKUP'}</span>` : ''}</div>
			</div><div class="survey-scale"><b>${chart.biome}</b><span>${chart.dimensions}</span></div>
			${chart.sites.length ? html`<div class="survey-sites">${chart.sites.map(function (site) {
				return html`<span class=${site.optional ? 'outpost' : ''}><b>${site.index + 1}</b> ${site.name}</span>`;
			})}${contract.kind === 'escort' ? html`<span class="survey-flight">⇢ Freight road · dispatch to landing yard</span>` : ''}
			${chart.transfer ? html`<span>⇢ After touchdown · departs ${chart.transfer.departure.time}s · crossing ${Math.ceil(chart.transfer.crossing.time)}s · garrison ${Math.ceil(chart.transfer.destination.time)}s</span>` : ''}
			${chart.flightEdge ? html`<span class="survey-flight">⇢ Alarm flight from ${chart.flightEdge} · ${RESERVE_FLIGHT_ETA}s to pickup</span>` : ''}</div>` : ''}`, this);
			this.drawn = key;
			this.dataset['contract'] = contract.id;
		});
	}
}
if (!customElements.get('mission-survey')) customElements.define('mission-survey', MissionSurvey);

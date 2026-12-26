import { html, nothing } from 'lit-html';
import { mapFaction } from './starmap-palette';
import type { Campaign } from './campaign';
import type { Contract, FactionId, PlanetId } from './campaign-types';
import { advanceFronts, offensives, type FrontReport, type Offensive, type Relation } from './fronts';
import { GARRISON_DAYS, getPlanet, getSystemIntel, getSystemScores, settleMissionTerritory, tripDays, type TerritoryContext } from './universe';
import type { WorkspacePane } from './workspace';

const name = function (id: FactionId) { return mapFaction(id).shortName; };
const banner = function (id: FactionId) {
	const faction = mapFaction(id);
	return html`<b style="color:${faction.color}">${faction.insignia} ${faction.shortName}</b>`;
};
const treaty = function ({ a, b, agreement }: Relation) {
	if (!agreement) return '';
	switch (agreement.kind) {
	case 'trade': return 'Trade · lower market prices';
	case 'non-aggression': return 'Non-aggression pact';
	case 'defense': return 'Defensive alliance · reinforced garrisons';
	case 'coalition': return 'Coalition against ' + name(agreement.enemy);
	case 'proxy': return `${name(agreement.sponsor)} funds ${name(agreement.sponsor === a ? b : a)} against ${name(agreement.enemy)}`;
	}
};

// Evaluate the announced offensives in order. An earlier attack can capture
// the supply base for a later one, even if the company stays in orbit.
const projectedReports = new WeakMap<TerritoryContext, readonly FrontReport[]>();
const projection = function (context: TerritoryContext, order: Offensive) {
	let reports = projectedReports.get(context);
	if (!reports) {
		const until = offensives(context).at(-1)?.deadline ?? context.day;
		reports = advanceFronts(context, until).war?.reports ?? [];
		projectedReports.set(context, reports);
	}
	return reports.find(function (report) { return report.deadline === order.deadline && report.planetId === order.planetId; });
};

const expectedResult = function (context: TerritoryContext, order: Offensive) {
	const report = projection(context, order);
	if (report?.outcome === 'cut') return 'Supply line at risk';
	if (report?.outcome === 'diverted') return 'Third faction may intervene';
	if (!report) return 'Ceasefire expected before the assault';
	return `${name(report.ownerAfter)} favored`;
};

export const frontIntel = function (context: TerritoryContext, planetId: PlanetId): string {
	return offensives(context).flatMap(function (order) {
		if (order.planetId === planetId) {
			return [`Day ${order.deadline} · ${name(order.attacker)} advances from ${getPlanet(order.source).name}. ${expectedResult(context, order)}.`];
		}
		if (order.source === planetId) {
			return [`Supply base for the ${name(order.attacker)} assault on ${getPlanet(order.planetId).name}. Losing this base by day ${order.deadline} cuts the advance.`];
		}
		return [];
	}).join(' ');
};

const afterDays = function (context: TerritoryContext, days: number): TerritoryContext {
	const day = context.day + days;
	return { seed: context.seed, day, universe: context.universe.war ? advanceFronts(context, day) : context.universe };
};

const travelDays = function (company: Campaign, planetId: PlanetId) {
	return tripDays(company.transit?.destination ?? company.planetId, planetId) + (company.transit?.remainingDays ?? 0);
};

const forecast = function (context: TerritoryContext, contracts: readonly Contract[], won: boolean): TerritoryContext {
	const universe = contracts.reduce(function (current, contract) {
		return contract.nonState ? current : settleMissionTerritory(current, contract, won).universe;
	}, context.universe);
	return afterDays({ ...context, universe }, 1);
};

const control = function (context: TerritoryContext, planetId: PlanetId) {
	const { owner, participants, conflict } = getSystemIntel(context, planetId);
	if (!conflict) return `${name(owner)} controls a quiet system`;
	const rival = participants[1];
	if (!rival) return name(owner) + ' holds the system';
	const scores = getSystemScores(context, planetId);
	const lead = scores[owner] - scores[rival];
	return `${name(owner)} leads by ${lead < 1 ? '<1' : Math.floor(lead * 10) / 10}`;
};

export const contractOutlook = function (context: Campaign, contract: Contract): string {
	if (contract.nonState) return 'Local security work. No territorial change or rival faction penalty.';
	const { planetId } = contract;
	const travel = travelDays(context, planetId);
	const arrival = travel ? afterDays(context, travel) : context;
	const win = forecast(arrival, [contract], true);
	const loss = forecast(arrival, [contract], false);
	const order = offensives(context).find(function (front) { return front.planetId === planetId || front.source === planetId; });
	const when = travel ? `Day ${win.day} if still open on arrival` : 'Tomorrow';
	const outlook = `${when} · Win → ${control(win, planetId)}. Loss → ${control(loss, planetId)}.`;
	if (!order || order.deadline <= win.day) return outlook;
	const onWin = projection(win, order), onLoss = projection(loss, order);
	if (!onWin || !onLoss || onWin.ownerAfter === onLoss.ownerAfter) return outlook;
	const result = name(onWin.ownerAfter) + ' would control';
	return `${outlook} With a win, ${result} ${getPlanet(order.planetId).name} after the day ${order.deadline} assault if no other crews intervene.`;
};

export const fleetOutlook = function (context: TerritoryContext, contracts: readonly Contract[]): string[] {
	const military = contracts.filter(function (job) { return !job.nonState; });
	if (!military.length) return [];
	const win = forecast(context, military, true);
	return [...new Set(military.map(function (contract) { return contract.planetId; }))].map(function (id) {
		const employers = new Set(military.filter(function (contract) { return contract.planetId === id; }).map(function (contract) { return contract.employer; }));
		return `${getPlanet(id).name} · ${control(win, id)}${employers.size > 1 ? ' · Crews back rival factions' : ''}`;
	});
};

const reportText = function (report: FrontReport) {
	const attacker = name(report.attacker), defender = name(report.defender), objective = getPlanet(report.planetId).name;
	switch (report.outcome) {
	case 'liberated': return `${attacker} resistance liberated ${objective} from ${defender}. Its government is back in control.`;
	case 'suppressed': return `${defender} suppressed a ${attacker} uprising at ${objective}. The resistance survives underground.`;
	case 'cut': return `${attacker} lost its supply base at ${getPlanet(report.source).name}. The assault on ${objective} failed.`;
	case 'repulsed': return `${defender} repulsed the ${attacker} assault on ${objective}.`;
	case 'reinforced': return `${attacker} reinforced its garrison at ${objective}.`;
	case 'diverted': return `A third faction took ${objective}. ${attacker} diverted its forces.`;
	case 'advanced': return `${attacker} took ${objective} in an advance from ${getPlanet(report.source).name}.`;
	}
};

export const frontNews = function (context: TerritoryContext, sinceDay = 0): string[] {
	return (context.universe.war?.reports ?? []).filter(function (entry) { return entry.deadline > sinceDay; }).map(function (entry) {
		return `Day ${entry.deadline} · ${reportText(entry)}`;
	});
};

export const frontPane = function (company: Campaign, selectPlanet: (id: PlanetId) => void): WorkspacePane {
	const orders = offensives(company);
	const { war } = company.universe;
	const last = war?.reports.slice(0, 6) ?? [];
	const relations = war?.relations.filter(function (pair) { return pair.agreement || pair.phase !== 'peace'; }) ?? [];
	const cells = war?.resistance ?? [];
	const active = orders.map(function (order) {
		const target = getPlanet(order.planetId), base = getPlanet(order.source);
		const attacker = mapFaction(order.attacker);
		const held = getSystemIntel(company, order.source).owner === order.attacker;
		const owner = getSystemIntel(company, target.id).owner;
		const days = order.deadline - company.day;
		const travel = travelDays(company, target.id);
		const arrival = !travel ? 'In orbit' : travel >= days ? 'Arrival too late to deploy' : `${travel}d to reach target`;
		const brief = owner && owner !== order.attacker && owner !== order.defender
			? `${attacker.shortName} will call off the assault if ${name(owner)} still holds ${target.name} on day ${order.deadline}.`
			: !held ? `${attacker.shortName} must retake ${base.name} by day ${order.deadline} to restore supplies.`
			: owner === order.attacker ? `${attacker.shortName} can reinforce the garrison by holding ${base.name} and ${target.name}.`
			: `To hold, ${name(order.defender)} must lead ${attacker.shortName} by ${2 * order.strength} points or cut supplies at ${base.name}.`;
		return html`<article class="front-order" style="--front-color:${attacker.color}">
			<header><span>Assault · Day ${order.deadline}</span><b>${days === 1 ? 'Tomorrow' : days + 'd left'}</b></header>
			<h3>${target.name}</h3>
			<p class="front-sides">${banner(order.attacker)} → ${banner(order.defender)}</p>
			${order.sponsor ? html`<p class="front-position">Backed by ${banner(order.sponsor)}</p>` : nothing}
			<p class="front-position">${control(company, target.id)}</p>
			<p class="front-estimate">${expectedResult(company, order)}</p>
			<p class="front-brief">${brief}</p>
			<button class="front-destination" data-front-target=${target.id} ?disabled=${Boolean(company.active)} @click=${function () { selectPlanet(target.id); }}>
				<span>Target intel ↗</span><small>${arrival}</small>
			</button>
			<button class="front-base" data-front-source=${base.id} ?disabled=${Boolean(company.active)} @click=${function () { selectPlanet(base.id); }}>
				Supply · ${base.name} ↗
			</button>
		</article>`;
	});
	return { id: 'fronts', label: 'War reports', scrollable: true, items: [
		active.length ? html`<div class="front-orders">${active}</div>` : html`<p class="workspace-copy">No assaults announced. Factions are regrouping.</p>`,
		html`<p class="workspace-copy front-note">Forecasts assume no intervention. Crews can change control at the target or its supply base. Reinforcements withdraw over ${GARRISON_DAYS} days. Captures persist until challenged.</p>`,
		...(cells.length ? [html`<h3 class="front-history">Resistance networks</h3>`] : []),
		...cells.map(function (cell) {
			return html`<button class="front-dispatch" data-front-report=${cell.planetId} ?disabled=${Boolean(company.active)} @click=${function () { selectPlanet(cell.planetId); }}>
				${banner(cell.faction)}<span>${getPlanet(cell.planetId).name} · Support or suppress the resistance</span><small>Strength ${cell.strength}%</small>
			</button>`;
		}),
		html`<h3 class="front-history">Diplomacy &amp; mobilization</h3>`,
		html`<div class="front-orders">${relations.map(function (pair) {
			return html`<article class="front-order" style="--front-color:${mapFaction(pair.a).color}">
				<p>${banner(pair.a)} · ${banner(pair.b)}</p>
				<p class="front-estimate">${pair.agreement ? treaty(pair) : pair.phase.toUpperCase() + ' · Since day ' + pair.since}</p>
				<p class="front-position">${pair.agreement ? 'Until day ' + pair.agreement.until : `Hostility ${pair.hostility}% · Exhaustion ${pair.exhaustion}%`}</p>
			</article>`;
		})}</div>`,
		...(last.length ? [html`<h3 class="front-history">Field dispatches</h3>`] : []),
		...last.map(function (report) {
			return html`<button class="front-dispatch" data-front-report=${report.planetId} ?disabled=${Boolean(company.active)} @click=${function () { selectPlanet(report.planetId); }}>
				<small>Day ${report.deadline}</small><span>${reportText(report)}</span>${report.ownerAfter !== report.ownerBefore && report.ownerAfter ? html`<b style="color:${mapFaction(report.ownerAfter).color}">${name(report.ownerAfter)} control</b>` : nothing}
			</button>`;
		}),
	] };
};

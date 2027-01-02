import { mapFaction } from './starmap-palette';
import { baseReward } from './contract-terms';
import { planAssignmentChange, squadNames, squadStatus, squadSummary, type AssignmentChange } from './contract-assignments';
import { squadShortage } from './quick-lineup';
import { CARRIER_RIG_BERTHS } from './transports';
import { rigName } from './rigs';
import { getPilot } from './pilots';
import { fleetOrderIssue, getFleetOrder, RESERVATION_PREP_DAYS, setFleetOrder } from './fleet-orders';
import { financePane, policyPane } from './fleet-command-ui';
import { reviewFleetDay } from './fleet-day';
import { carrierCommander, carrierCompany, carrierName, type CarrierId } from './carriers';
import { carrierOrderSummary, commanderLogPane, fleetPane, type FleetActions } from './fleet-ui';
import { contractPayment, sponsoredLaunch } from './sponsorship';
import { companyRank, reputationChange, reputationProgress } from './reputation';
import { infestationIntel, infestationSites, invasionBulletin, isContainment } from './infestation';
import { isCivilRelief, isLifeline, isLocalDispatch, isMeridianPatrol } from './lifeline';
import { choiceWarning, commitsChoice, leadDestination, leadStep, trackedLead } from './mission-leads';
import { companyLog, trackingFlag } from './company-log';
import { isCharter } from './charter';
import { contractOutlook, frontIntel, frontPane } from './front-intel';
import { missionOpposition } from './missions';
import { briefingContent } from './briefing';
import { getContact, type MissionContact } from './mission-contacts';
import { contactMessage, contactPortrait } from './mission-contact-ui';
import { missionTransmission } from './mission-transmissions';
import { DEFENSE_APPROACH_BRIEFING, stagedDefenseBriefing } from './defense-layout';
import { PLANETS, getJumpRoute, getSystemIntel, tripDays, FLEET_LY_PER_DAY, JUMP_FARE_PER_LEG, JUMP_RANGE_LY } from './universe';
import { travelLoanQuote } from './deployment-fees';
import { closePlanetDetails, renderTerritoryMap } from './territory-map';
import { html, nothing } from 'lit-html';
import { inspectWorkspacePane, renderWorkspace, selectWorkspacePane, textItems, workspaceBackTarget, type WorkspacePane } from './workspace';
import { boardPostings, systemPostings, forecastArrival, getContracts, boundedReputation, cancellationQuote, fieldLeadFee, postingBlocker, standingConsequences, canAcceptContract, canStageOperation, commanderConflict, stageOperation, remoteIntel, FACTIONS, getFaction, getPlanet, getPlannedOperation, getTransmission, nextContractPostingDay, requiresCommander, type Campaign, type FactionDefinition, type PlannedOperation } from './campaign';
import { factionStanding, localCommerce } from './faction-standing';
import { BIOME_NAMES, MISSION_NAMES, type Contract, type FactionId, type PlanetId } from './campaign-types';
import { storyFor, storyOffers, isAuthoredContract, MERIDIAN_FREIGHT, MERIDIAN_RESCUE } from './contract-chains';
import { getOwnedMech, workOrderFor } from './company';
import { renderShipHeader, type ShipScreen } from './company-ui';
import { MissionSurvey } from './mission-survey';
import { keyed } from 'lit-html/directives/keyed.js';
import { live } from 'lit-html/directives/live.js';
import type { ChoicePicker } from './choice-picker';
import { contractRiskSummary, operationPanes, type OperationsActions } from './operations-ui';
import { strategicBriefing, TANK_DELAY_SECONDS } from './strategic-impact';

export type ShipView = 'gear' | 'workshop' | 'orders' | 'brood' | 'fronts' | 'journal' | 'fleet' | 'rigs' | 'weapons' | 'transports' | 'board' | 'transmission' | 'operations' | 'route' | 'system' | 'loadout' | 'condition' | 'calendar' | 'squad' | 'recruitment';
export type BriefingOrigin = 'board' | 'transmission' | 'journal';
const signed = function (value: number) { return `${value > 0 ? '+' : ''}${value}`; };

const factionEmblem = function (faction: FactionDefinition) {
	return html`<svg class="faction-emblem" viewBox="0 0 40 40" fill="currentColor" style="color:${faction.color}" aria-hidden="true"><use href=${`./brand/faction-emblems.svg#${faction.id}`}></use></svg>`;
};

const senderBadge = function (sender: MissionContact, employer?: FactionDefinition) {
	return html`<span class="sender-badge">${contactPortrait(sender)}${employer ? factionEmblem(employer) : nothing}</span>`;
};

const standingText = function (value: number) { return `${factionStanding(value).label} ${signed(value)}`; };

const orderStep = function (step: string) {
	const parts = step.split(/(\b[\d,]+ (?:seconds?|minutes?|CR|m)\b)/);
	return html`<li>${parts.map(function (part, index) { return index % 2 ? html`<strong>${part}</strong>` : part; })}</li>`;
};

const briefingRisk = function (contract: Contract) {
	if (isContainment(contract)) return 'Damage carries over. No border change or opposing faction penalty.';
	if (contract.nonState) return 'Security work does not change borders. Damage carries over.';
	if (isCivilRelief(contract)) return 'Relief work has no impact on borders and costs no faction standing.';
	const damage = contract.id === MERIDIAN_RESCUE ? 'The yard covers new damage even on failure.' : 'Rig damage carries over.';
	return `${damage} Failure or abort keeps the standing penalty and strengthens the opposition.`;
};

const briefingFaction = function (id: FactionId, role: 'Employer' | 'Opposition', current: number, change?: number) {
	const faction = getFaction(id);
	const timing = role === 'Employer' ? 'On success' : 'When orders run';
	const projected = change === undefined ? current : boundedReputation(current + change);
	return html`<div class="briefing-faction">
		${factionEmblem(faction)}
		<small>${role}</small><b>${faction.name}</b>
		<div class="briefing-standing">
			<span>Now · <strong>${standingText(current)}</strong></span>
			${change === undefined ? html`<span>Penalty applied on acceptance</span>` : html`
				<span>${timing} · ${projected === current ? 'No change' : html`<strong class=${projected > current ? 'positive' : 'negative'}>${standingText(projected)}</strong>`}</span>`}
		</div>
	</div>`;
};

export interface BridgeActions extends OperationsActions, FleetActions {
	sign: (contract: Contract) => void;
	resolveSigned: (id: string, replacement?: Contract) => void;
	sponsorTravel: (destination: PlanetId) => void;
	sponsorLaunch: (contract: Contract, kind: 'loaner' | 'full') => void;
	salvageBlackstep: (recover: boolean) => void;
	picker: ChoicePicker;
	readingLead: string | undefined;
	readLead: (id: string) => void;
	trackLead: (id: string | undefined) => void;
	reviewContract: (id: string) => void;
	previewContract: (id: string) => void;
	selectPlanet: (planetId: PlanetId) => void;
	selectContract: (id: string, origin: BriefingOrigin, opener: EventTarget | null) => void;
	stage: (contract: Contract, confirmEmpty: boolean) => void;
	changeAssignment: (change: AssignmentChange) => void;
	deploy: () => void;
	abandon: () => void;
	openLastReport: () => void;
	openGameMenu: () => void;
	navigate: (screen: ShipScreen, view?: ShipView) => void;
	plotStoryCourse: (planet: PlanetId) => void;
}

const postingEta = function (campaign: Campaign, planetId: PlanetId): string {
	const next = nextContractPostingDay(campaign, planetId);
	if (next === undefined) return '';
	const days = next - campaign.day;
	return `Next posting in ${days} ${days === 1 ? 'day' : 'days'}.`;
};
// A travel quote forecasts the board on arrival. Reuse its availability while
// browsing a single campaign snapshot. The action requotes before committing.
const travelLoans = new WeakMap<Campaign, Map<PlanetId, boolean>>();
const hasTravelLoan = function (company: Campaign, destination: PlanetId) {
	const routes = travelLoans.get(company) ?? new Map<PlanetId, boolean>();
	const cached = routes.get(destination);
	if (cached !== undefined) return cached;
	const available = Boolean(travelLoanQuote(company, destination));
	routes.set(destination, available);
	travelLoans.set(company, routes);
	return available;
};
const arrivalIntel = function (company: Campaign, destination: PlanetId, shipId: CarrierId) {
	// Lifeline depends on the funds left after departure and a completed order.
	// Project an ordinary trip independently of any queued reservation.
	const unqueued = getFleetOrder(company, shipId) ? setFleetOrder(company, shipId, undefined) : company;
	const ship = carrierCompany(unqueued, shipId);
	if (!ship || ship.transit || ship.planetId === destination) return '';
	const { fare } = getJumpRoute(ship.planetId, destination);
	const departure = ship.credits >= fare ? { ...ship, credits: ship.credits - fare } : ship;
	const forecast = forecastArrival(departure, destination);
	if (forecast === departure) return '';
	const open = systemPostings(forecast, destination, shipId).filter(function (job) {
		return !postingBlocker(forecast, shipId, job);
	});
	const tiers = new Set(open.filter(function (job) { return !isLifeline(job); }).map(function (job) { return job.tier; }));
	const offers = [...tiers].sort(function (a, b) { return a - b; }).map(function (tier) { return 'T' + tier; });
	if (open.some(isLifeline)) offers.push('Lifeline (emergency recovery)');
	return `Projected arrival · Day ${forecast.day} · ${offers.length ? offers.join(' / ') + ' open' : 'No eligible postings'} without a reservation. Conditions may change.`;
};

const remoteBookings = function (company: Campaign, destination: PlanetId, actions: BridgeActions) {
	if (actions.shipId !== 'wayfarer' || company.transit || company.signed || company.active) return [];
	const jobs = getContracts(company, destination).filter(function (job) {
		return job.postedUnder && !postingBlocker(company, 'wayfarer', job);
	});
	if (!jobs.length) return [];
	const { fare } = getJumpRoute(company.planetId, destination);
	const arrival = company.day + tripDays(company.planetId, destination);
	const current = getFleetOrder(company, 'wayfarer');
	return [
		...textItems(`Reserve at departure · ${fare.toLocaleString()} CR fare. Arrive day ${arrival} and launch by day ${arrival + RESERVATION_PREP_DAYS}. If the front shifts, claim up to 20% of the fee (capped at fare) or take a replacement when available. Abandoning costs reputation.`),
		...jobs.map(function (job) {
			const order = { kind: 'travel', destination, postingId: job.id, reserve: true } as const;
			const queued = current?.kind === 'travel' && current.reserve && current.postingId === job.id;
			const issue = fleetOrderIssue(company, 'wayfarer', queued ? undefined : order);
			return html`<button class="equipment-choice" data-reserve=${job.id} ?disabled=${Boolean(issue)}
				@click=${function () { actions.orderShip('wayfarer', queued ? undefined : order); }}>
				<span><b>T${job.tier} · ${getFaction(job.employer).shortName} · ${MISSION_NAMES[job.kind]}</b>
				<small>${issue ?? (queued ? 'Cancel queued reservation' : 'Reserve + queue travel →')}</small></span>
				<small>${job.reward.toLocaleString()} CR</small></button>`;
		}),
	];
};

const nearbyWork = function (company: Campaign, origin: PlanetId, actions: BridgeActions) {
	const closest = PLANETS.filter(function (planet) { return planet.id !== origin; })
		.map(function (planet) { return { ...planet, ...getJumpRoute(origin, planet.id) }; })
		.sort(function (a, b) { return a.distanceLy - b.distanceLy; });
	const choices = [];
	for (const planet of closest) {
		const job = systemPostings(company, planet.id, actions.shipId).find(function (posting) {
			return !postingBlocker(company, actions.shipId, posting);
		});
		if (!job) continue;
		choices.push(html`<button class="equipment-choice" data-nearby=${planet.id} @click=${function () {
			actions.selectPlanet(planet.id);
			actions.navigate('starmap', 'system');
		}}><span><b>${planet.name} · T${job.tier} ${isAuthoredContract(job) ? 'campaign signal ' : ''}open now</b><small>${tripDays(origin, planet.id)} days · ${planet.fare.toLocaleString()} CR · Check arrival →</small></span></button>`);
		if (choices.length === 3) break;
	}
	return choices;
};

export const renderStarmap = function (root: HTMLElement, company: Campaign, destination: PlanetId, actions: BridgeActions) {
	const campaign = carrierCompany(company, actions.shipId) ?? company;
	const planet = getPlanet(destination);
	const intel = getSystemIntel(company, destination);
	const local = destination === campaign.planetId && !campaign.transit;
	const warning = [infestationIntel(company, destination), frontIntel(company, destination)].filter(Boolean).join(' ');
	const postingIntel = remoteIntel(company, destination, actions.shipId);
	const projected = arrivalIntel(company, destination, actions.shipId);
	const owner = mapFaction(intel.owner);
	const resistance = intel.resistance ? mapFaction(intel.resistance) : undefined;
	const control = html`<p class="system-control" style="color:${owner.color}">${owner.insignia} ${owner.name} · ${planet.economy}</p>
		${resistance ? html`<p class="system-control" style="color:${resistance.color}">${resistance.insignia} ${resistance.name} resistance</p>` : nothing}`;
	const pressure = html`<p class=${intel.conflict ? 'system-conflict' : 'system-quiet'}>Pressure ${intel.trend}${intel.conflict ? ' · ' + intel.participants.map(function (id) { return getFaction(id).shortName; }).join(' / ') : ''}</p>`;
	const { pricePercent, repairPercent } = localCommerce({ ...company, planetId: destination });
	const commerceIntel = pricePercent === null ? 'Local trade and repairs refused.'
		: pricePercent !== repairPercent ? `Drywell yard · Purchases ${pricePercent}% · Repairs ${repairPercent}% of standard prices.`
		: `Local purchases and repairs · ${pricePercent}% of standard prices.`;
	const { distanceLy, fare } = getJumpRoute(campaign.planetId, destination);
	const duration = tripDays(campaign.planetId, destination);
	const route = { kind: 'travel', destination } as const;
	const current = getFleetOrder(company, actions.shipId);
	const leg = campaign.transit;
	const inbound = leg?.destination === destination;
	const queued = !leg && !local && current?.kind === 'travel' && current.destination === destination;
	const proposedOrder = queued ? undefined : route;
	const travelLock = fleetOrderIssue(company, actions.shipId, proposedOrder);
	const shortfall = actions.shipId === 'wayfarer' && !local && !queued && company.credits < fare
		&& !fleetOrderIssue({ ...company, credits: fare }, actions.shipId, route);
	const transit = leg || queued ? carrierOrderSummary(company, actions.shipId) : local ? 'Current location' : `${distanceLy} LY · ${duration} ${duration === 1 ? 'day' : 'days'} · ${fare.toLocaleString()} CR due at departure`;
	const routeLabel = inbound ? 'En route' : local ? 'Orbit established' : shortfall ? 'Insufficient funds' : travelLock ?? (queued ? 'Cancel travel order' : 'Queue travel →');
	const orderTravel = function () { closePlanetDetails(root); actions.orderShip(actions.shipId, proposedOrder); };
	const position = local ? `${carrierName(actions.shipId)} / In orbit` : inbound ? 'Arrival system' : leg && destination === campaign.planetId ? 'Departure system' : 'Remote system';
	const commander = carrierCommander(company, actions.shipId);
	const callsign = commander ? getPilot(commander).callsign : 'Ship commander';
	const commandRig = campaign.lineup.find(function (seat) { return seat.pilotId === commander; })?.frameId;
	const mech = commandRig ? getOwnedMech(campaign, commandRig) : undefined;
	const order = mech ? workOrderFor(campaign, mech.frameId) : undefined;
	const storyPlanets = actions.shipId === 'wayfarer' ? storyOffers(company).map(function (step) { return step.contract.planetId; }) : [];
	const storyHere = storyPlanets.includes(destination);
	const tracked = trackedLead(company);
	const trackedHere = tracked && leadDestination(tracked) === destination
		? html`<p class="system-tracked">${trackingFlag} TRACKED · ${leadStep(tracked)}</p>` : nothing;
	const openTransmission = function () { actions.navigate('bridge', 'transmission'); };
	const redraw = function () { renderStarmap(root, company, destination, actions); };
	const loan = shortfall && hasTravelLoan(company, destination);
	const sponsor = actions.shipId === 'wayfarer' && !company.sponsorship && !company.active && !company.transit && !local && company.credits < fare;
	const canReserve = !local && actions.shipId === 'wayfarer' && !leg && !company.signed && !company.active
		&& getContracts(company, destination).some(function (job) { return job.postedUnder && !postingBlocker(company, actions.shipId, job); });
	const routeActions = function (full: boolean) {
		return html`${local && storyHere ? html`<button class="primary" @click=${function () { closePlanetDetails(root); openTransmission(); }}>CAMPAIGN CONTRACTS →</button>`
			: html`<button id=${full ? 'bridge-travel' : nothing} class="primary" ?disabled=${local || Boolean(travelLock)} @click=${orderTravel}>${routeLabel}</button>`}
			${loan ? html`<button class="secondary" data-finance-travel @click=${function () { closePlanetDetails(root); actions.financeTravel(destination); }}>Finance travel →</button>` : nothing}
			${sponsor ? html`<button class="secondary" data-sponsor-travel ?disabled=${!shortfall} @click=${function () { closePlanetDetails(root); actions.sponsorTravel(destination); }}>Sponsor passage · −15% next fee</button>` : nothing}
			<button @click=${function () { closePlanetDetails(root); actions.navigate('bridge', 'board'); }}>${local ? 'CONTRACTS' : canReserve ? 'BOARD INTEL + RESERVE' : 'BOARD INTEL'} →</button>`;
	};
	const details = html`
		<span class="eyebrow">${position}</span>
		<h3>${planet.name}</h3>
		${trackedHere}
		${storyHere ? html`<p class="system-transmission">◆ CAMPAIGN SIGNAL</p>` : ''}
		${control}
		<p class="planet-summary planet-board">${postingIntel}</p>
		${projected ? html`<p class="planet-summary planet-board" data-projected>${projected}</p>` : nothing}
		${pressure}
		${warning ? html`<p class="system-transmission">${warning}</p>` : nothing}
		${commerceIntel ? html`<p class="planet-summary planet-commerce">${commerceIntel}</p>` : nothing}
		<p class="planet-summary"><b>${BIOME_NAMES[planet.biome]}</b> · ${planet.description}</p>
		<div class="planet-transit">${transit}</div>
		<div class="planet-actions">${routeActions(false)}</div>
		<button class="planet-full-intel" @click=${function (event: Event) { closePlanetDetails(root); inspectWorkspacePane(root, 'system', event.currentTarget); }}>FULL SYSTEM INTEL →</button>`;
	const panes: WorkspacePane[] = [
		frontPane(campaign, function (id) { actions.selectPlanet(id); selectWorkspacePane(root, 'system', true); }),
		{ id: 'brood', label: 'Containment', items: [
			html`<h3>Outer survey</h3>`, ...textItems(invasionBulletin(company)),
			...infestationSites(company).map(function (site) {
				const days = (campaign.transit?.remainingDays ?? 0) + tripDays(campaign.transit?.destination ?? campaign.planetId, site.planetId);
				return html`<button class="equipment-choice" data-brood-site=${site.planetId} @click=${function () { actions.selectPlanet(site.planetId); actions.navigate('bridge', 'board'); }}>
					<span><b>${getPlanet(site.planetId).name}</b><small>${days ? days + ' days to reach' : 'In orbit'} · Board intel →</small></span>
					<small>${site.strength}/3 nests</small></button>`;
			}),
			...(infestationSites(company).length ? textItems('Destroy the matriarch and extract to clear one nest. Each hatch adds a nest at every affected system, up to three. A mature colony can seed a nearby system. Clear all sites to end the invasion.') : []),
		] },
		{ id: 'route', label: 'Starmap', items: [renderTerritoryMap(root, company, destination, actions.selectPlanet, details, storyPlanets, actions.shipId, redraw)] },
		{ id: 'system', label: 'System intel', items: [
			html`<span class="eyebrow">${position}</span><h3>${planet.name}</h3>${control}`,
			...(trackedHere === nothing ? [] : [trackedHere]),
			...(storyHere ? [html`<p class="system-transmission">◆ CAMPAIGN SIGNAL</p>`] : []),
			...textItems(postingIntel), ...textItems(projected), pressure, ...textItems(warning),
			...textItems(commerceIntel),
			...textItems(`${BIOME_NAMES[planet.biome]} · ${planet.description}`),
			html`<div class="planet-transit">${transit}</div>`,
			...textItems(`Cruise speed is ${FLEET_LY_PER_DAY} LY per day. Each full or partial ${JUMP_RANGE_LY}-light-year leg costs ${JUMP_FARE_PER_LEG} CR.`),
			...textItems('Fronts move with calendar days. Victories strengthen the employer locally; defeat or abort strengthens the opposition.'),
			...textItems(order ? `${callsign}’s rig in Engineering until day ${order.readyDay}.` : mech ? `${rigName(mech.frameId)} · ${Math.ceil(mech.integrity)}% integrity.` : `Assign a rig to ${callsign} before deploying that pilot.`),
		], actions: routeActions(true) },
	];
	renderWorkspace(root, renderShipHeader(campaign, 'starmap', actions), panes, 'route', [
		{ id: 'route', label: 'Map', panes: ['route'] },
		{ id: 'system', label: 'Intel', panes: ['system'] },
		{ id: 'fronts', label: 'War reports', panes: ['fronts'] },
		...(invasionBulletin(company) ? [{ id: 'brood', label: 'Containment', panes: ['brood'] }] : []),
	]);
};

type ContractReview = ReturnType<typeof reviewFleetDay>['entries'][number];

interface LocalPosting {
	stageable: boolean;
	support?: boolean;
	reason?: string;
	review?: PlannedOperation;
	change?: AssignmentChange;
	help?: 'fleet' | 'operations' | 'recruitment' | 'rigs' | 'mechbay' | 'transports';
	commander?: boolean;
	releaseHold?: boolean;
}

const localPosting = function (company: Campaign, ship: CarrierId, contract: Contract): LocalPosting {
	const order = getFleetOrder(company, ship);
	const releaseHold = order?.kind === 'hold' && isLifeline(contract);
	if (order && !releaseHold) return {
		stageable: false, help: 'fleet', reason: order.kind === 'hold'
			? 'Clear the carrier’s hold before staging a squad.' : 'Cancel the carrier’s queued travel before staging a squad.',
	};
	const access = postingBlocker(company, ship, contract);
	if (access) return { stageable: false, reason: access.reason, ...(access.policy ? { help: 'fleet' } : {}) };
	const stageable = canStageOperation(company, contract, ship);
	if (!stageable && !canAcceptContract(company, contract, ship)) return { stageable, reason: 'This posting is unavailable.' };
	const conflict = commanderConflict(company, contract);
	if (conflict) {
		const required = requiresCommander(conflict.contract);
		const from = conflict.contract.id, to = contract.id;
		return {
			stageable, review: conflict, commander: true,
			reason: required ? `“${conflict.contract.title}” already requires the Commander.` : `Commander assigned to “${conflict.contract.title}”.`,
			change: required ? { kind: 'switch', from, to } : { kind: 'move', from, to, pilotId: 'player', slot: 0 },
		};
	}
	const shortage = squadShortage(company, ship);
	if (!shortage) return { stageable, releaseHold };
	const { owner, reason, missing, reserved } = shortage;
	if (owner) {
		// A crew-only squad cannot take over a job requiring the player.
		if (requiresCommander(contract)) return { stageable, reason, review: owner };
		return { stageable, reason, review: owner, change: { kind: 'switch', from: owner.contract.id, to: contract.id } };
	}
	const rigs = carrierCompany(company, ship)?.fleet.length ? 'mechbay' : 'rigs';
	const help = reserved ? 'operations' : missing === 'pilot' ? 'recruitment' : missing === 'ready rig' ? rigs : 'transports';
	const support = ship === 'wayfarer' && !company.operations?.length && Boolean(sponsoredLaunch(company, contract, 'full'));
	return { stageable, reason, help, releaseHold, support };
};

const booking = function (entry: ContractReview | undefined, offer: LocalPosting | undefined, ship: CarrierId) {
	if (entry) {
		const { operation: op } = entry;
		const status = squadStatus(entry);
		const pilots = squadNames(op.lineup) || 'No pilots assigned';
		const problem = status === 'Blocked' || status === 'Needs squad' && requiresCommander(op.contract) ? entry.issues[0] : undefined;
		return html`<span class="contract-booking" data-status=${status}><b>${status}</b>
			<span>${op.shipId === ship ? '' : carrierName(op.shipId) + ' · '}${pilots}${problem ? ' · ' + problem : ''}</span>
		</span>`;
	}
	if (offer?.support) return html`<span class="contract-booking"><b>Full support available</b><span>Borrow a rig · no launch fee</span></span>`;
	return offer?.reason ? html`<span class="contract-booking" data-status="Blocked"><b>Blocked</b><span>${offer.reason}</span></span>` : nothing;
};

const stagingActions = function (company: Campaign, contract: Contract, offer: LocalPosting, actions: BridgeActions) {
	const { stageable, reason, review, help, releaseHold } = offer;
	// A vacant commander-only job and an occupied ordinary job can both block a replacement.
	const change = offer.change && planAssignmentChange(company, offer.change) ? offer.change : undefined;
	const preview = stageable && getPlannedOperation(stageOperation(company, contract.id, actions.shipId), contract.id);
	const assigned = preview && preview.lineup.some(function (seat) { return seat.pilotId; });
	const confirmEmpty = Boolean(reason && !assigned);
	const label = releaseHold ? 'Clear hold & stage' : assigned ? 'Stage squad' : confirmEmpty ? 'Stage empty' : 'Stage & assign';
	return html`
		${reason ? html`<p class="booking-alert" data-staging-blocker>${reason}${offer.support ? ' See Contract terms for solo support.' : ''}${offer.commander ? ' The Commander can lead one contract per day.' : ''}</p>`
			: preview ? html`<p class="booking-preview">${assigned ? `Reserves ${squadSummary(company, preview)}` : 'Choose a squad after staging.'}</p>` : nothing}
		${review ? html`<button class="secondary" data-review-booking @click=${function () { actions.editOperation(review.contract.id); }}>View squad</button>` : nothing}
		${change ? html`<button class="primary" data-change-booking @click=${function () { actions.changeAssignment(change); }}>${change.kind === 'move' ? 'Move Commander' : 'Replace job'}…</button>` : nothing}
		${help === 'fleet' ? html`<button @click=${function () { actions.navigate('bridge', 'fleet'); }}>Review carrier orders →</button>` : nothing}
		${help === 'operations' ? html`<button @click=${function () { actions.navigate('bridge', 'operations'); }}>Review orders →</button>` : nothing}
		${help === 'recruitment' ? html`<button @click=${function () { actions.navigate('pilots', 'recruitment'); }}>Recruit pilots →</button>` : nothing}
		${help === 'mechbay' ? html`<button @click=${function () { actions.navigate('mechbay'); }}>Rig Bay →</button>` : nothing}
		${help === 'rigs' ? html`<button @click=${function () { actions.navigate('market', 'rigs'); }}>Acquire rig →</button>` : nothing}
		${help === 'transports' ? html`<button @click=${function () { actions.navigate('market', 'transports'); }}>Transport market →</button>` : nothing}
		${stageable ? html`<button id="bridge-accept" class=${change ? 'secondary' : 'primary'} @click=${function () { actions.stage(contract, confirmEmpty); }}>${label}${confirmEmpty ? '…' : ' →'}</button>` : nothing}`;
};

const transmissionPane = function (root: HTMLElement, campaign: Campaign, transmission: NonNullable<ReturnType<typeof getTransmission>>, actions: BridgeActions, plans: ReadonlyMap<string, ContractReview>): WorkspacePane {
	const { title, last, offers, committed } = transmission;
	const active = campaign.active;
	const retry = committed && !active ? offers[0] : undefined;
	const playerFrame = campaign.lineup[0]?.frameId;
	const damaged = playerFrame ? (getOwnedMech(campaign, playerFrame)?.integrity ?? 100) < 100 : false;
	const choice = offers.length > 1;
	const towPending = campaign.meridian?.b17 === 'pending';
	const fullBay = campaign.fleet.length >= CARRIER_RIG_BERTHS;
	const board = function () { selectWorkspacePane(root, 'board', true); };
	const opening = !last && !committed ? offers[0] : undefined;
	const heading = html`<div class="signal-heading"><span class="eyebrow">${offers.length ? 'WAYFARER / CAMPAIGN SIGNAL' : 'WAYFARER / SIGNAL CLOSED'}</span><h2>${title}</h2></div>`;
	return {
		id: 'transmission', label: 'Campaign contracts',
		items: [
			// Keep the opening speaker and their reason for the trip on the first page.
			...(opening ? [] : [heading]),
			...(retry ? textItems(`${getContact(retry.contact).name} is holding the job for you. Retry when ready.${damaged ? ' Check the repair quote in Engineering.' : ''}`) : last ? textItems(last.success) : []),
			...(towPending && !active ? [html`<article class="signal-contact">
				<div><h3>Blackstep A · B-17</h3>
					<p class="workspace-copy">0% hull · No weapons. Recovery takes one rig berth. ${fullBay ? 'Free a berth to claim the wreck.' : 'Queue repairs in Engineering and fit weapons in the Rig Bay.'}</p>
					<button class="primary" ?disabled=${fullBay} @click=${function () { actions.salvageBlackstep(true); }}>RECOVER B-17</button>
					<button class="text-button" @click=${function () { actions.salvageBlackstep(false); }}>RELEASE CLAIM</button>
				</div></article>`] : []),
			...(offers[0]?.contract.id === MERIDIAN_FREIGHT ? textItems('Prepare a wing in Pilots → Squad. Check repairs in Engineering and fit guns in the Rig Bay. STROBE fires three-shot bursts. Hold ARC on target for a continuous beam.') : []),
			...(choice ? textItems(choiceWarning) : []),
			...offers.map(function ({ contract, contact, label, pitch }) {
				const sender = getContact(contact);
				const employer = getFaction(contract.employer);
				const entry = plans.get(contract.id);
				const proposal = !entry && !active && !campaign.transit && contract.planetId === campaign.planetId
					? localPosting(campaign, actions.shipId, contract) : undefined;
				return html`${opening?.contract.id === contract.id ? heading : nothing}<article class="signal-contact">
					${senderBadge(sender, employer)}
					<div><span class="eyebrow"><b>${sender.name}</b> · ${sender.role}</span>${campaign.meridian ? html`<h3>${contract.title}</h3>` : choice ? html`<h3>${label}</h3>` : ''}
						<p class="workspace-copy">“${pitch}”</p>
						<span class="contract-employer">For ${employer.name}</span><small>${getPlanet(contract.planetId).name} · ${contract.reward.toLocaleString()} CR</small>
						${booking(entry, proposal, actions.shipId)}
					</div>
				</article>`;
			}),
			...(!last && !committed ? textItems('Optional contract. Take ordinary work from the Contract board whenever you like.') : []),
		],
		actions: active ? html`<button class="primary" @click=${function (event: Event) { actions.selectContract(active.id, 'transmission', event.currentTarget); }}>ACTIVE CONTRACT →</button>`
			: offers.length ? html`${offers.map(function ({ contract, label }) {
				const local = !campaign.transit && contract.planetId === campaign.planetId;
				const planet = getPlanet(contract.planetId).name.toUpperCase();
				const button = local ? choice ? `REVIEW ${label.toUpperCase()}` : retry ? 'RETRY BRIEFING' : 'REVIEW BRIEFING'
					: campaign.transit ? `VIEW ${planet} ON STARMAP` : `PLOT COURSE TO ${planet}`;
				if (!local && offers.find(function (offer) { return offer.contract.planetId === contract.planetId; })?.contract.id !== contract.id) return '';
				return html`<button class="primary" data-story-offer=${contract.id} @click=${function (event: Event) { if (local) actions.selectContract(contract.id, 'transmission', event.currentTarget); else actions.plotStoryCourse(contract.planetId); }}>${button} →</button>`;
			})}${retry && damaged ? html`<button @click=${function () { actions.navigate('engineering', 'condition'); }}>ENGINEERING →</button>` : ''}`
			: html`<button class="primary" @click=${board}>CONTRACT BOARD →</button><button @click=${function () { actions.navigate('starmap', 'route'); }}>STARMAP →</button>`,
	};
};

const commitmentActions = function (company: Campaign, actions: BridgeActions) {
	const quote = cancellationQuote(company);
	if (!company.signed || !quote) return [];
	const { contract, withdrawn, reservedUntil } = company.signed;
	const replacement = quote.replacement;
	return [
		html`<div class="booking-preview" data-signed>
			<b>${withdrawn ? 'Employer withdrawal' : 'Signed assignment'} · ${getPlanet(contract.planetId).name}</b>
			<p>${contract.title} · ${withdrawn ? 'The front changed. Compensation is available without a reputation penalty.' : reservedUntil ? `Reserved through day ${reservedUntil}. Check your squad and launch before the hold expires.` : 'Held for your company. Stage locally when ready.'}</p>
			${replacement ? html`<button class="primary" @click=${function () { actions.resolveSigned(contract.id, replacement); }}>Review replacement · ${replacement.title} →</button>` : nothing}
			<button class="secondary" @click=${function () { actions.resolveSigned(contract.id); }}>${withdrawn ? `Collect ${quote.net.toLocaleString()} CR` : `Abandon · ${quote.loss} reputation`}</button>
		</div>`,
	];
};

const diplomaticPreview = function (company: Campaign, contract: Contract) {
	const changes = standingConsequences(company, contract, true);
	return FACTIONS.flatMap(function ({ id, shortName }) {
		const delta = changes[id];
		return delta ? [`${shortName} ${signed(delta)}`] : [];
	});
};
export const replacementBriefing = function (company: Campaign, contract: Contract) {
	const gross = contract.reward + fieldLeadFee(contract);
	const { share, withheld: loan, net } = contractPayment(gross, company.sponsorship, company.repairDebt);
	const cost = contract.hostility ? `${getFaction(contract.opponent).name} −${contract.hostility} on launch. ` : '';
	const other = diplomaticPreview(company, contract);
	return `${cost}${getFaction(contract.employer).name} +${contract.favor} on success. ${other.length ? other.join(' / ') + '. ' : ''}Commander payout ${gross} CR − ${share} sponsorship − ${loan} loan = ${net} CR before launch and upkeep. Abandoning later costs ${-reputationChange(company, contract.tier, false, true)} reputation.`;
};

const contractPreview = function (company: Campaign, contract: Contract, shipId: CarrierId, staged: ContractReview | undefined) {
	const third = diplomaticPreview(company, contract);
	const held = company.signed?.contract.id === contract.id;
	const ship = staged?.operation.shipId ?? shipId;
	const home = ship === 'wayfarer';
	const live = staged?.live ?? home;
	const terms = staged?.operation.terms ?? (company.active?.id === contract.id ? company.liveTerms : undefined);
	const base = baseReward({ contract, terms });
	const gross = base + (live ? fieldLeadFee(contract) : 0);
	const { share, withheld, net } = contractPayment(gross, live ? company.sponsorship : undefined, home ? company.repairDebt : 0);
	return { net, live, details: [
		...textItems(`Posted reward · ${contract.reward.toLocaleString()} CR${terms ? ' · ' + terms + ' −' + (contract.reward - base) + ' CR' : ''}${live ? ' · Commander lead fee +' + fieldLeadFee(contract) + ' CR' : ''}${share ? ' − ' + share + ' sponsorship' : ''}${withheld ? ' − ' + withheld + ' loan' : ''}.`),
		...textItems(`Tier ${contract.tier} · ${held ? 'Signed' : postingBlocker(company, ship, contract)?.reason ?? 'Eligible'}${contract.expiresDay && !held ? ' · Expires day ' + contract.expiresDay : ''}`),
		...(third.length ? textItems(`On success under current agreements · ${third.join(' / ')}. Treaties can change before launch.`) : []),
		...textItems(`${live ? 'Commander-led' : 'Crew'} payout · ${net.toLocaleString()} CR before deployment and upkeep${terms === 'cover' ? ' and damage reimbursement' : ''}.`),
		...textItems(`Failure ${reputationChange(company, contract.tier, false, false)} · abandonment ${reputationChange(company, contract.tier, false, true)} company reputation.`),
	] };
};

const briefingTabs = ['Assignment', 'Field survey', 'Contract terms'] as const;

export const selectBriefingTab = function (root: HTMLElement, tab: typeof briefingTabs[number]) {
	const pane = root.querySelector('[data-pane="briefing"]');
	if (!pane) return;
	for (const button of pane.querySelectorAll<HTMLButtonElement>('[data-briefing-tab]')) {
		button.setAttribute('aria-pressed', String(button.value === tab));
	}
	for (const panel of pane.querySelectorAll<HTMLElement>('[data-briefing-panel]')) {
		panel.hidden = panel.dataset['briefingPanel'] !== tab;
	}
	const content = pane.querySelector('.paged-content');
	const tabs = pane.querySelector('.briefing-tabs');
	if (!content || !tabs) return;
	content.scrollTop = 0;
	// Short screens need room below the tab row to see the new orders.
	const offset = tabs.getBoundingClientRect().top - content.getBoundingClientRect().top;
	if (tab !== 'Assignment' || content.clientHeight - offset - tabs.clientHeight < 150) content.scrollTop = offset;
	root.dispatchEvent(new CustomEvent('workspacechange', { bubbles: true }));
};

const assistanceActions = function (company: Campaign, contract: Contract, actions: BridgeActions) {
	const loaner = sponsoredLaunch(company, contract, 'loaner');
	const full = sponsoredLaunch(company, contract, 'full');
	return [
		...(!company.signed && contract.postedUnder ? [html`<button class="secondary" data-sign @click=${function () { actions.sign(contract); }}>Sign for later →</button>`] : []),
		...(full ? [html`<div class="booking-preview" data-assistance>
			<b>Sponsored sortie · solo</b>
			<p>Borrow a stocked Jackleg with boost. Return it after this mission. Standing and reputation awards stay the same.</p>
			${loaner ? html`<button class="secondary" data-loaner @click=${function () { actions.sponsorLaunch(contract, 'loaner'); }}>Borrow rig · −${loaner.sharePercent}% pay · ${loaner.fee} CR launch</button>` : nothing}
			<button class="secondary" data-full-sponsor @click=${function () { actions.sponsorLaunch(contract, 'full'); }}>Full support · −${full.sharePercent}% pay · no launch fee</button>
		</div>`] : []),
	];
};


export const renderBridge = function (root: HTMLElement, company: Campaign, destination: PlanetId, selection: string | undefined, actions: BridgeActions, briefingOrigin: BriefingOrigin) {
	const campaign = carrierCompany(company, actions.shipId) ?? company;
	const planet = getPlanet(destination);
	const local = destination === campaign.planetId && !campaign.transit;
	const review = reviewFleetDay(company);
	// Campaign signals stay local even when the board is showing a remote planet.
	const shipPlans = new Map(review.entries.filter(function (entry) {
		return entry.postingAvailable && entry.operation.contract.planetId === campaign.planetId && getPlannedOperation(company, entry.operation.contract.id);
	}).map(function (entry) {
		return [entry.operation.contract.id, entry];
	}));
	const currentPlans = local ? shipPlans : new Map<string, ContractReview>();
	const active = actions.shipId === 'wayfarer' ? campaign.active : undefined;
	const contracts = active ? [active] : !local ? [] : boardPostings(company, destination, actions.shipId)
		.sort(function (a, b) {
			return Number(isLifeline(b)) - Number(isLifeline(a)) || Number(isContainment(b)) - Number(isContainment(a))
				|| Number(isCharter(b)) - Number(isCharter(a))
				|| Number(!postingBlocker(company, actions.shipId, b)) - Number(!postingBlocker(company, actions.shipId, a))
				|| b.tier - a.tier;
		});
	// Keep negotiated terms on the local board.
	for (const { operation } of currentPlans.values()) {
		if (isAuthoredContract(operation.contract) || actions.shipId !== 'wayfarer' && requiresCommander(operation.contract)) continue;
		const index = contracts.findIndex(function (shown) { return getPlannedOperation(company, shown.id) === operation; });
		if (index < 0) contracts.push(operation.contract);
		else contracts[index] = operation.contract;
	}
	const transmission = actions.shipId === 'wayfarer' ? getTransmission(company) : undefined;
	const briefingParent = briefingOrigin === 'transmission' && !transmission ? 'board' : briefingOrigin;
	const backFromBriefing = function () {
		const back = workspaceBackTarget(root);
		if (back) back();
		else selectWorkspacePane(root, briefingParent);
	};
	const storyOffer = local && actions.shipId === 'wayfarer' ? storyOffers(company).find(function ({ contract }) { return contract.id === selection && contract.planetId === destination; }) : undefined;
	const selected = active ?? storyOffer?.contract ?? contracts.find(function (contract) { return contract.id === selection; }) ?? contracts[0];
	const relief = selected && isLifeline(selected);
	let inspected = selected;
	const previewPosting = function (contract: Contract) {
		if (inspected?.id === contract.id) return;
		inspected = contract;
		actions.previewContract(contract.id);
		for (const row of root.querySelectorAll<HTMLButtonElement>('.contract-card')) row.setAttribute('aria-pressed', String(row.value === contract.id));
		const survey = root.querySelector('[data-pane=survey] mission-survey');
		if (survey instanceof MissionSurvey) survey.contract = contract;
	};
	const selectedEntry = selected && currentPlans.get(selected.id);
	const planned = selectedEntry?.operation;
	const offers = new Map<string, LocalPosting>();
	if (local && !active) {
		for (const job of storyOffer ? [...contracts, storyOffer.contract] : contracts) {
			if (!currentPlans.has(job.id)) offers.set(job.id, localPosting(company, actions.shipId, job));
		}
	}
	const offer = selected && offers.get(selected.id);
	const crewOnlyDefense = planned && planned.lineup.some(function (seat) { return seat.pilotId !== null; })
		&& !planned.lineup.some(function (seat) { return seat.pilotId === 'player'; });
	const reserveIntel = selected?.delayedTanks
		? crewOnlyDefense ? `This crew-only sortie preserves your depot raid’s ${TANK_DELAY_SECONDS}-second delay for the next defense you lead against ${getFaction(selected.opponent).name} tanks here.`
			: `Your depot raid delays ${getFaction(selected.opponent).name} tanks by ${TANK_DELAY_SECONDS} seconds${active ? '.' : ' if you lead this defense. Crew sorties preserve the delay.'}`
		: '';
	const storyStep = selected && storyFor(company, selected)?.step;
	const brief = selected && briefingContent(selected, storyStep);
	const payment = selected && contractPreview(company, selected, actions.shipId, selectedEntry);
	const localSignal = !campaign.transit && transmission?.offers.some(function ({ contract }) { return contract.planetId === campaign.planetId; });
	const signalCopy = `Campaign signal received at ${getPlanet(campaign.planetId).name}. Open Campaign contracts to review the offer.`;
	const signalAction = localSignal ? html`<button class="primary" @click=${function () { actions.navigate('bridge', 'transmission'); }}>CAMPAIGN CONTRACTS →</button>` : undefined;
	const emptyBoard = contracts.length === 0;
	const needsWork = local && !active && contracts.every(function (job) { return Boolean(postingBlocker(company, actions.shipId, job)); });
	const eta = emptyBoard ? postingEta(company, destination) : '';
	const emptyCopy = !local ? `${planet.name} · ${remoteIntel(company, destination, actions.shipId)}. Dock for the full briefing and current terms.` : localSignal ? `No ordinary postings at ${planet.name}. ${eta ? eta + ' ' : ''}${signalCopy}`
		: eta ? `No contracts at ${planet.name} today. ${eta} ${local ? 'Find work elsewhere or advance time in Calendar.' : 'Check other systems on the Starmap.'}`
		: `No contracts at ${planet.name}. Wait for new postings or check nearby systems on the Starmap.`;
	const refresh = function () { renderBridge(root, company, destination, selection, actions, briefingOrigin); };
	const finances = financePane(root, company, actions, refresh);
	const panes: WorkspacePane[] = [
		...(transmission ? [transmissionPane(root, campaign, transmission, actions, shipPlans)] : []),
		{ id: 'board', label: 'Contracts', items: [
			...(emptyBoard ? textItems(emptyCopy) : []),
			...(!local && !active ? [...textItems(arrivalIntel(company, destination, actions.shipId)), ...remoteBookings(company, destination, actions)] : []),
			...(needsWork ? [...textItems(emptyBoard ? 'Nearby work' : 'All local postings are locked. Nearby work'), ...nearbyWork(company, destination, actions)] : []),
			...(actions.shipId === 'wayfarer' ? commitmentActions(company, actions) : []),
			...contracts.map(function (contract) {
				const employer = getFaction(contract.employer);
				const risk = contractRiskSummary(contract);
				const { contact } = missionTransmission(contract, storyFor(company, contract)?.step);
				return html`<button class="contract-card" data-available=${Boolean(offers.get(contract.id)?.stageable)} value=${contract.id} aria-pressed=${live(String(contract.id === selected?.id))}
					@focus=${function () { previewPosting(contract); }}
					@pointermove=${function (event: PointerEvent) {
						if (event.pointerType === 'mouse' && event.currentTarget instanceof HTMLButtonElement && event.currentTarget !== document.activeElement) event.currentTarget.focus({ preventScroll: true });
					}} @click=${function (event: Event) { actions.selectContract(contract.id, 'board', event.currentTarget); }} data-contract=${contract.kind}>
					${senderBadge(contact, isLocalDispatch(contract) ? undefined : employer)}
					<span class="contract-type">T${contract.tier} · ${contract.reconciliation ? 'Reconciliation' : isLifeline(contract) ? 'Emergency recovery' : isContainment(contract) ? 'Containment' : isCharter(contract) ? contract.id === 'charter:recovery' ? 'Recovery · Rig + pod' : 'Yard offer' : MISSION_NAMES[contract.kind]}</span><b>${contract.title}</b><span class="contract-employer"><strong>${contact.name}</strong> · ${isLocalDispatch(contract) ? 'Local dispatch' : 'For ' + employer.name}</span>
					<span class="contract-bottom">
						<span class="contract-terms"><strong>${contract.reward.toLocaleString()} CR${contract.warzone ? ' + bounties' : ''}</strong>${contract.strategy ? html`<small class="contract-impact">Strategic impact ${contract.strategy.impact}/50</small>` : ''}</span>
						<small>${active ? 'ACCEPTED' : company.signed?.contract.id === contract.id ? 'SIGNED' : currentPlans.has(contract.id) ? 'STAGED' : isCivilRelief(contract) ? 'NO STANDING COST' : contract.nonState ? `+${contract.favor} FAVOR · ${contract.nonState}` : `+${contract.favor} FAVOR / −${contract.hostility} OPPOSITION`}</small>
						${risk ? html`<small class="contract-risk">${risk}${contract.expiresDay && company.signed?.contract.id !== contract.id ? ' · Ends day ' + contract.expiresDay : ''}</small>` : ''}
						${booking(currentPlans.get(contract.id), offers.get(contract.id), actions.shipId)}
					</span>
				</button>`;
			}),
			...(!emptyBoard ? textItems(active && (active.nonState || isCivilRelief(active)) ? 'Contract accepted. No opposing faction penalty.' : active ? `${getFaction(active.opponent).name}: −${active.hostility} reputation applied on acceptance. Assign pilots and rigs before deployment.` : `Current postings on ${planet.name}. ${local ? 'Local uplink.' : 'Queue travel to a posting. Review the terms on arrival if conditions change.'}`) : []),
		], ...(emptyBoard || needsWork ? { actions: !local ? html`<button class="primary" @click=${function () { actions.navigate('starmap', 'system'); }}>ROUTE DETAILS →</button><button @click=${actions.openBoard}>LOCAL CONTRACTS →</button>` : html`${signalAction ?? nothing}<button @click=${function () { actions.navigate('starmap', 'route'); }}>FIND WORK →</button>` } : {}) },
		{ id: 'briefing', label: 'Briefing', scrollable: true, items: selected && brief && payment ? [
			html`<div class="orders-header">
				<div><span class="eyebrow">${getPlanet(selected.planetId).name.toUpperCase()} / T${selected.tier} ${isContainment(selected) ? 'CONTAINMENT' : MISSION_NAMES[selected.kind].toUpperCase()}</span>
					<h2>${selected.title}</h2>
					${requiresCommander(selected) ? html`<strong>Commander required</strong>` : nothing}
				</div>
				<div class="orders-pay">${payment.net.toLocaleString()} CR<small>${payment.live ? 'Commander-led' : 'Crew'} estimate<br>Extraction · before costs</small></div>
			</div>
			${storyOffer && commitsChoice(company, selected) ? html`<div class="orders-warning">${choiceWarning}</div>` : nothing}
			${isCharter(selected) ? html`<div class="orders-warning">Drywell Yard · ${selected.id === 'charter:recovery' ? 'Optional recovery. The yard holds this job for you.' : 'The first successful bid closes the other offer.'}</div>` : nothing}
			${keyed(selected.id, html`<div class="orders-radio">
				<button aria-expanded="false" @click=${function (event: Event) {
					const button = event.currentTarget;
					if (button instanceof HTMLButtonElement) button.setAttribute('aria-expanded', String(button.getAttribute('aria-expanded') !== 'true'));
				}}>Transmission · ${brief.transmission.contact.name}</button>
				${contactMessage(brief.transmission.contact, brief.transmission.pitch)}
			</div>`)}
			<nav class="briefing-tabs" data-menu-row>
				${briefingTabs.map(function (tab) {
					return html`<button data-briefing-tab value=${tab} aria-pressed=${tab === 'Assignment'}
						@click=${function () { selectBriefingTab(root, tab); }}>${tab}</button>`;
				})}
			</nav>
			<div data-briefing-panel="Assignment">
				<div class="orders-grid">
					<div><h3>Primary orders</h3>
						<ol>${brief.orders.steps.map(orderStep)}</ol>
						${brief.orders.optional ? html`<h4>Optional</h4>${brief.orders.optional}` : nothing}
					</div>
					${brief.orders.requirement || brief.orders.benefit ? html`<div>
						${brief.orders.benefit ? html`<h3>Reward</h3>${brief.orders.benefit}` : nothing}
						${brief.orders.requirement ? html`<h4>Salvage requirements</h4>${brief.orders.requirement}` : nothing}
					</div>` : nothing}
				</div>
			</div>
			<div data-briefing-panel="Field survey" hidden>
				<div>
					<h3 class="orders-section">Field intel</h3>
					<p class="workspace-copy">${missionOpposition(selected)}</p>
					${brief.intel ? html`<p class="workspace-copy">${brief.intel}</p>` : nothing}
					${textItems(reserveIntel)}
					${textItems(selected.fieldLayout === 'staged-defense' ? stagedDefenseBriefing(selected.tier) : selected.fieldLayout === 'extended-defense' ? DEFENSE_APPROACH_BRIEFING : '')}
				</div>
				<mission-survey .contract=${live(selected)}></mission-survey>
			</div>
			<div data-briefing-panel="Contract terms" hidden>
				<h3 class="orders-section">Payment & eligibility</h3>
				${payment.details}
				${[
					...(offer?.stageable && !company.operations?.length && actions.shipId === 'wayfarer' ? assistanceActions(company, selected, actions) : []),
					...(selected.standingPayPercent === undefined ? [] : textItems(`Employer standing at posting · ${selected.standingPayPercent}% of standard base pay.`)),
					...(selected.strategy ? [
						html`<p class="stake-line"><small>STRATEGIC PAY BREAKDOWN</small>${selected.risk?.hazardPay
							? `${(selected.reward - selected.risk.hazardPay).toLocaleString()} CR base + ${selected.risk.hazardPay.toLocaleString()} CR hazard pay = ` : ''}${selected.reward.toLocaleString()} CR · <strong>Strategic impact ${selected.strategy.impact}/50</strong></p>`,
						...textItems(contractRiskSummary(selected)),
						...textItems(strategicBriefing(selected)),
					] : []),
					...textItems(`SUCCESS: +${reputationChange(campaign, selected.tier, true, false)} company reputation. ${reputationProgress(campaign)}.`),
					...textItems(relief ? 'No jump fare required. Local dispatch pays after extraction.' : isContainment(selected) ? infestationIntel(company, selected.planetId) + (local ? '' : ' Colony strength and pay can change before arrival.') : selected.nonState ? '' : contractOutlook(campaign, selected)),
				]}
			</div>
			<div class="briefing-stakes">
				<div>
					${isMeridianPatrol(selected) ? html`<span class="eyebrow">LOCAL DISPATCH · NO STANDING COST</span>` : relief ? html`<span class="eyebrow">LOCAL DISPATCH · COMMANDER REQUIRED</span>` : html`<div class="briefing-factions">
						${briefingFaction(selected.employer, 'Employer', campaign.reputation[selected.employer], selected.favor)}
						${selected.nonState ? html`<strong>${selected.nonState} · no faction penalty</strong>` : isContainment(selected) ? html`<strong>Brood · Matriarch</strong>` : briefingFaction(selected.opponent, 'Opposition', campaign.reputation[selected.opponent], active ? undefined : -selected.hostility)}
						${campaign.operations?.some(function (operation) { return operation !== planned; }) ? html`<small class="briefing-standing-scope">This contract only · excludes other staged jobs</small>` : nothing}
					</div>`}
				</div>
				<p class="workspace-copy">${briefingRisk(selected)}</p>
			</div>`,
		] : [], actions: selected ? html`${active ? html`<button id="bridge-deploy" class="primary" @click=${actions.deploy}>PREPARE SQUAD ↘</button><button class="text-button" @click=${actions.abandon}>ABORT</button>`
			: selectedEntry ? html`<p class=${selectedEntry.issues.length ? 'booking-alert' : 'booking-preview'}>${squadStatus(selectedEntry)} · ${squadSummary(company, selectedEntry.operation)}${selectedEntry.issues[0] ? ' · ' + selectedEntry.issues[0] : ''}</p><button class="primary" @click=${function () { actions.editOperation(selected.id); }}>Edit lineup ↗</button>`
				: offer ? stagingActions(company, selected, offer, actions)
				: nothing }
			<button class="text-button" @click=${backFromBriefing}>← ${offer?.reason ? 'Back' : briefingParent === 'transmission' ? 'Campaign contracts' : briefingParent === 'journal' ? 'Company log' : 'Contract board'}</button>` : html`` },
		...(selected ? [{ id: 'survey', label: 'Field survey', scrollable: true, items: [html`<mission-survey .contract=${live(selected)}></mission-survey>`] }] : []),
		...operationPanes(company, actions, review, actions.shipId),
		...companyLog(root, company, campaign, actions),
		fleetPane(root, company, actions, refresh),
		commanderLogPane(root, company), policyPane(root, company, actions, true), policyPane(root, company, actions, false), ...(finances ? [finances] : []),
		{ id: 'factions', label: 'Faction standing', secondary: true, items: [
			...FACTIONS.map(function (faction) {
				const value = campaign.reputation[faction.id];
				const { label, payPercent, pricePercent: localPrices } = factionStanding(value);
				return html`<div class="faction-standing" style="--faction-color:${faction.color}"><div><b>${faction.insignia} ${faction.name}</b><strong>${signed(value)}</strong></div><span>${label}</span><div class="reputation-track"><i style="left:${value < 0 ? 50 + value / 2 : 50}%;width:${Math.abs(value) / 2}%"></i></div><small>Base pay ${payPercent}% · ${localPrices === null ? 'Trade and repairs refused' : `Local prices ${localPrices}%`}</small></div>`;
			}),
			...textItems('Employer standing adjusts your tier limit and pay. Hostile powers refuse ordinary work. Look for reconciliation in their territory.'),
			...textItems('The faction controlling each system sets its purchase and repair prices. Travel stays open even if they refuse trade.'),
			html`<section class="company-standing"><span class="eyebrow">COMPANY REPUTATION</span><h3>Company rank ${companyRank(campaign)} / 15</h3><p class="workspace-copy">${reputationProgress(campaign)}</p></section>`,
			...textItems('Losses can lower your rank. Wins restore lost ground faster. For easier jobs, check secure interiors in Starmap → Difficulty.'),
			...(campaign.lastResult ? textItems(`${campaign.lastResult.aborted ? 'ABORTED' : campaign.lastResult.won ? 'COMPLETED' : 'FAILED'}: ${campaign.lastResult.contract.title} · ${campaign.lastResult.payout.toLocaleString()} CR · ${signed(campaign.lastResult.favor)} employer favor · ${signed(campaign.lastResult.companyReputation)} company reputation`) : []),
		], ...(campaign.lastResult ? { actions: html`<button class="secondary" @click=${actions.openLastReport}>OPEN LATEST DEBRIEF →</button>` } : {}) },
	];
	renderWorkspace(root, renderShipHeader(campaign, 'bridge', actions), panes, 'board', [
		{ id: 'board', label: 'Contract board', panes: emptyBoard ? ['board'] : ['board', 'survey'], select: function () {
			if (contracts[0] && storyOffer && !active) previewPosting(contracts[0]);
		} },
		...(transmission ? [{ id: 'transmission', label: 'Campaign contracts', panes: ['transmission'] }] : []),
		...(selected ? [{ id: 'briefing', label: 'Briefing', parentTab: briefingParent, panes: ['briefing'] }] : []),
		{ id: 'operations', label: 'Operations', panes: ['operations-heading', 'operations', 'day-orders'] },
		{ id: 'fleet', label: 'Fleet', panes: ['fleet'] },
		...['fleet-log', 'company-rules', 'ship-rules', ...(finances ? ['ship-finance'] : [])].map(function (id) { return { id, label: id, parentTab: 'fleet', panes: [id] }; }),
		{ id: 'factions', label: 'Standings', panes: ['factions'] },
		{ id: 'journal', label: 'Company log', panes: ['journal'] },
		{ id: 'record', label: 'Company record', parentTab: 'journal', panes: ['record'] },
		{ id: 'mission-history', label: 'Mission history', parentTab: 'journal', panes: ['mission-history'] },
	]);
};

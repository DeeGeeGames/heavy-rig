import { planAssignmentChange, squadNames, squadStatus, squadSummary, type AssignmentChange } from './contract-assignments';
import { squadShortage } from './quick-lineup';
import { CARRIER_RIG_BERTHS } from './transports';
import { rigName } from './rigs';
import { getPilot } from './pilots';
import { fleetOrderIssue, getFleetOrder } from './fleet-orders';
import { financePane, policyPane } from './fleet-command-ui';
import { contractPolicyIssue } from './fleet-policy';
import { reviewFleetDay } from './fleet-day';
import { carrierCommander, carrierCompany, carrierName, type CarrierId } from './carriers';
import { carrierOrderSummary, commanderLogPane, fleetPane, type FleetActions } from './fleet-ui';
import { companyRank, getContractTier, reputationProgress } from './reputation';
import { infestationIntel, infestationSites, invasionBulletin, isContainment } from './infestation';
import { isCivilRelief, isLifeline } from './lifeline';
import { companyLog } from './company-log';
import { charterOffers, isCharter } from './charter';
import { contractOutlook, frontIntel, frontPane } from './front-intel';
import { commandTargetName, missionOpposition } from './missions';
import { acquisitionSeconds } from './mission-layout-policy';
import { DEFENSE_APPROACH_BRIEFING, STAGED_DEFENSE_BRIEFING } from './defense-layout';
import { getJumpRoute, getSystemIntel, tripDays, FLEET_LY_PER_DAY, JUMP_FARE_PER_LEG, JUMP_RANGE_LY } from './universe';
import { closePlanetDetails, renderTerritoryMap } from './territory-map';
import { html, nothing } from 'lit-html';
import { inspectWorkspacePane, renderWorkspace, selectWorkspacePane, textItems, workspaceBackTarget, type WorkspacePane } from './workspace';
import { boundedReputation, canAcceptContract, canStageOperation, commanderConflict, stageOperation, FACTIONS, getContracts, getFaction, getPlanet, getPlannedOperation, getTransmission, lifelineOffer, meetsContractTerms, nextContractPostingDay, requiresCommander, type Campaign, type FactionDefinition, type PlannedOperation } from './campaign';
import { factionStanding, localCommerce } from './faction-standing';
import { BIOME_NAMES, MISSION_NAMES, type Contract, type FactionId, type MissionKind, type PlanetId } from './campaign-types';
import { getAuthoredStep, isAuthoredContract, MERIDIAN_FREIGHT, MERIDIAN_RESCUE } from './contract-chains';
import { getOwnedMech, workOrderFor } from './company';
import { renderShipHeader, type ShipScreen } from './company-ui';
import { MissionSurvey } from './mission-survey';
import { live } from 'lit-html/directives/live.js';
import type { ChoicePicker } from './choice-picker';
import { contractRiskSummary, operationPanes, type OperationsActions } from './operations-ui';
import { strategicBriefing, TANK_DELAY_SECONDS } from './strategic-impact';
import { selectedVariant } from './mission-variants';
import { RESERVE_BRIEFING } from './recovery-reserve';
import { warzoneQuota } from './warzone';

export type ShipView = 'brood' | 'fronts' | 'journal' | 'fleet' | 'rigs' | 'weapons' | 'transports' | 'board' | 'transmission' | 'operations' | 'route' | 'system' | 'loadout' | 'condition' | 'calendar' | 'squad' | 'recruitment';
export type BriefingOrigin = 'board' | 'transmission';
const OBJECTIVES: Readonly<Record<Exclude<MissionKind, 'assassination' | 'acquisition' | 'raid'>, string>> = {
	escort: 'Reach dispatch to release three haulers. Escort at least two to the landing yard, then extract.',
	defend: 'Hold the relay against the assault. Keep its integrity above zero, then return to extraction.',
	demolition: 'Find and destroy the marked installation. Its garrison is optional; extraction is required.',
	recovery: 'Hold the cache zone for five uninterrupted seconds, then extract with the data. Guards are optional.',
	clearance: 'Sweep the marked sectors and eliminate every hostile. Extract once the area is clear.',
};
const surfaceObjective = function (contract: Contract): string {
	if (contract.duel) return 'Destroy the lone rival rig and reach pickup.';
	if (contract.warzone) return `Any ${warzoneQuota(contract.tier)} squad kills open extraction. All later kills earn a bounty until you leave.`;
	switch (contract.kind) {
		case 'assassination': return `Track down the marked ${commandTargetName(contract)}. Destroy it and reach extraction alive.`;
		case 'acquisition': return `Activate ${contract.fieldLayout === 'spread-sites' ? 'five' : 'three'} beacons within ${acquisitionSeconds(contract) / 60} minutes. Hold each zone for three seconds, then extract once every beacon is active.`;
		case 'raid': return `Destroy all ${contract.fieldLayout === 'spread-sites' ? 'four' : 'three'} marked installations in any order, then extract. Defenders are optional.`;
		default: return OBJECTIVES[contract.kind];
	}
};
const signed = function (value: number) { return `${value > 0 ? '+' : ''}${value}`; };

const factionEmblem = function (faction: FactionDefinition) {
	return html`<svg class="faction-emblem" viewBox="0 0 40 40" fill="currentColor" style="color:${faction.color}" aria-hidden="true"><use href=${`./brand/faction-emblems.svg#${faction.id}`}></use></svg>`;
};

const standingText = function (value: number) { return `${factionStanding(value).label} ${signed(value)}`; };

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
	salvageBlackstep: (recover: boolean) => void;
	picker: ChoicePicker;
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

const eligiblePostings = function (campaign: Campaign, planetId: PlanetId, shipId: CarrierId): Contract[] {
	const yard = shipId === 'wayfarer' ? charterOffers(campaign, planetId) : [];
	const relief = shipId === 'wayfarer' && planetId === campaign.planetId && lifelineOffer(campaign);
	const board = [...yard, ...getContracts(campaign, planetId)].filter(function (contract) { return meetsContractTerms(campaign, contract); });
	return relief ? [relief, ...board] : board;
};
const postingEta = function (campaign: Campaign, planetId: PlanetId): string {
	const next = nextContractPostingDay(campaign, planetId);
	if (next === undefined) return '';
	const days = next - campaign.day;
	return `Next posting in ${days} ${days === 1 ? 'day' : 'days'} if the conflict continues.`;
};
export const renderStarmap = function (root: HTMLElement, company: Campaign, destination: PlanetId, actions: BridgeActions) {
	const campaign = carrierCompany(company, actions.shipId) ?? company;
	const planet = getPlanet(destination);
	const intel = getSystemIntel(company, destination);
	const local = destination === campaign.planetId && !campaign.transit;
	const warning = [infestationIntel(company, destination), frontIntel(company, destination)].filter(Boolean).join(' ');
	const count = eligiblePostings(company, destination, actions.shipId).filter(function (posting) { return !contractPolicyIssue(company, actions.shipId, posting); }).length;
	const postingIntel = count ? `${count} eligible ${count === 1 ? 'posting' : 'postings'} on today’s board.`
		: `No eligible postings. ${postingEta(company, destination)}`.trim();
	const { pricePercent, repairPercent } = localCommerce({ ...company, planetId: destination });
	const commerceIntel = pricePercent === null ? 'Local trade and repairs refused.'
		: pricePercent !== repairPercent ? `Meridian yard · Purchases ${pricePercent}% · Repairs ${repairPercent}% of standard prices.`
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
	const transit = leg || queued ? carrierOrderSummary(company, actions.shipId) : local ? 'Current location' : `${distanceLy} LY · ${duration} ${duration === 1 ? 'day' : 'days'} · ${fare.toLocaleString()} CR due at departure`;
	const routeLabel = inbound ? 'En route' : local ? 'Orbit established' : travelLock ?? (queued ? 'Cancel travel order' : 'Queue travel →');
	const orderTravel = function () { closePlanetDetails(root); actions.orderShip(actions.shipId, proposedOrder); };
	const position = local ? `${carrierName(actions.shipId)} / In orbit` : inbound ? 'Arrival system' : leg && destination === campaign.planetId ? 'Departure system' : 'Remote system';
	const commander = carrierCommander(company, actions.shipId);
	const callsign = commander ? getPilot(commander).callsign : 'Ship commander';
	const commandRig = campaign.lineup.find(function (seat) { return seat.pilotId === commander; })?.frameId;
	const mech = commandRig ? getOwnedMech(campaign, commandRig) : undefined;
	const order = mech ? workOrderFor(campaign, mech.frameId) : undefined;
	const storyPlanets = actions.shipId === 'wayfarer' ? getTransmission(company)?.offers.map(function (step) { return step.contract.planetId; }) ?? [] : [];
	const storyHere = storyPlanets.includes(destination);
	const openTransmission = function () { actions.navigate('bridge', 'transmission'); };
	const details = html`
		<span class="eyebrow">${position}</span>
		<h3>${planet.name}</h3>
		${storyHere ? html`<p class="system-transmission">◆ CAMPAIGN SIGNAL</p>` : ''}
		<p class="system-control">${intel.owner ? getFaction(intel.owner).name : 'Unclaimed space'}</p>
		<p class=${intel.conflict ? 'system-conflict' : 'system-quiet'}>${intel.conflict ? '◌ ACTIVE CONFLICT ZONE' : 'NO ACTIVE CONFLICT'}</p>
		${intel.conflict ? html`<p class="planet-summary">${intel.participants.map(function (id) { return getFaction(id).name; }).join(' / ')}</p>` : nothing}
		${warning ? html`<p class="system-transmission">${warning}</p>` : nothing}
		<p class="planet-summary">${postingIntel}</p>
		${commerceIntel ? html`<p class="planet-summary planet-commerce">${commerceIntel}</p>` : nothing}
		<p class="planet-summary"><b>${BIOME_NAMES[planet.biome]}</b> · ${planet.description}</p>
		<div class="planet-transit">${transit}</div>
		<div class="planet-actions">${local && storyHere ? html`<button class="primary" @click=${function () { closePlanetDetails(root); openTransmission(); }}>CAMPAIGN CONTRACTS →</button>` : html`<button class="primary" ?disabled=${local || Boolean(travelLock)} @click=${orderTravel}>${routeLabel}</button>`}<button @click=${function () { closePlanetDetails(root); actions.navigate('bridge', 'board'); }}>CONTRACTS →</button></div>
		<button class="planet-full-intel" @click=${function (event: Event) { closePlanetDetails(root); inspectWorkspacePane(root, 'system', event.currentTarget); }}>FULL SYSTEM INTEL →</button>`;
	const panes: WorkspacePane[] = [
		frontPane(campaign, function (id) { actions.selectPlanet(id); selectWorkspacePane(root, 'system', true); }),
		{ id: 'brood', label: 'Containment', items: [
			html`<h3>Outer survey</h3>`, ...textItems(invasionBulletin(company)),
			...infestationSites(company).map(function (site) {
				const days = (campaign.transit?.remainingDays ?? 0) + tripDays(campaign.transit?.destination ?? campaign.planetId, site.planetId);
				return html`<button class="equipment-choice" data-brood-site=${site.planetId} @click=${function () { actions.selectPlanet(site.planetId); actions.navigate('bridge', 'board'); }}>
					<span><b>${getPlanet(site.planetId).name}</b><small>${days ? days + ' days to reach' : 'In orbit'} · Open contracts →</small></span>
					<small>${site.strength}/3 nests</small></button>`;
			}),
			...(infestationSites(company).length ? textItems('Destroy the matriarch and extract to clear one nest. Each hatch adds a nest at every affected system, up to three. A mature colony can seed a nearby system. Clear all sites to end the invasion.') : []),
		] },
		{ id: 'route', label: 'Starmap', items: [renderTerritoryMap(root, campaign, destination, actions.selectPlanet, details, storyPlanets, carrierName(actions.shipId))] },
		{ id: 'system', label: 'System intel', items: [
			html`<span class="eyebrow">${position}</span><h3>${planet.name}</h3><p class="system-control">${intel.owner ? getFaction(intel.owner).name : 'Unclaimed space'}</p>`,
			...(storyHere ? [html`<p class="system-transmission">◆ CAMPAIGN SIGNAL</p>`] : []),
			html`<p class=${intel.conflict ? 'system-conflict' : 'system-quiet'}>${intel.conflict ? '◌ ACTIVE CONFLICT ZONE' : 'NO ACTIVE CONFLICT'}</p>`,
			...textItems(intel.conflict ? intel.participants.map(function (id) { return getFaction(id).name; }).join(' / ') : ''),
			...textItems(warning), ...textItems(postingIntel),
			...textItems(commerceIntel),
			...textItems(`${BIOME_NAMES[planet.biome]} · ${planet.description}`),
			html`<div class="planet-transit">${transit}</div>`,
			...textItems(`Cruise speed is ${FLEET_LY_PER_DAY} LY per day. Each full or partial ${JUMP_RANGE_LY}-light-year leg costs ${JUMP_FARE_PER_LEG} CR.`),
			...textItems('Fronts move with calendar days. Victories strengthen the employer locally; defeat or abort strengthens the opposition.'),
			...textItems(order ? `${callsign}’s rig in Engineering until day ${order.readyDay}.` : mech ? `${rigName(mech.frameId)} · ${Math.ceil(mech.integrity)}% integrity.` : `Assign a rig to ${callsign} before deploying that pilot.`),
		], actions: html`${local && storyHere ? html`<button class="primary" @click=${openTransmission}>CAMPAIGN CONTRACTS →</button>` : html`<button id="bridge-travel" class="primary" ?disabled=${local || Boolean(travelLock)} @click=${orderTravel}>${routeLabel}</button>`}<button @click=${function () { actions.navigate('bridge', 'board'); }}>CONTRACTS →</button>` },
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
	const policy = contractPolicyIssue(company, ship, contract);
	if (policy) return { stageable: false, help: 'fleet', reason: policy };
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
	return { stageable, reason, help, releaseHold };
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
		${reason ? html`<p class="booking-alert" data-staging-blocker>${reason}${offer.commander ? ' The Commander can lead one contract per day.' : ''}</p>`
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
	const retry = committed && !active;
	const playerFrame = campaign.lineup[0]?.frameId;
	const damaged = playerFrame ? (getOwnedMech(campaign, playerFrame)?.integrity ?? 100) < 100 : false;
	const choice = offers.length > 1;
	const towPending = campaign.meridian?.b17 === 'pending';
	const fullBay = campaign.fleet.length >= CARRIER_RIG_BERTHS;
	const opening = !last && !committed ? offers[0] : undefined;
	const board = function () { selectWorkspacePane(root, 'board', true); };
	return {
		id: 'transmission', label: 'Campaign contracts',
		items: [
			html`<div class="signal-heading"><span class="eyebrow">${offers.length ? 'WAYFARER / CAMPAIGN SIGNAL' : 'WAYFARER / SIGNAL CLOSED'}</span><h2>${title}</h2>${opening ? html`<p class="workspace-copy">${opening.pitch}</p>` : ''}</div>`,
			...(retry ? textItems(`The contact is holding the job for you. Retry when ready.${damaged ? ' Check the repair quote in Engineering.' : ''}`) : last ? textItems(last.success) : []),
			...(towPending && !active ? [html`<article class="signal-contact">
				<div><h3>Blackstep A · B-17</h3>
					<p class="workspace-copy">0% hull · No weapons. Recovery takes one rig berth. ${fullBay ? 'Free a berth to claim the wreck.' : 'Queue repairs in Engineering and fit weapons in the Rig Bay.'}</p>
					<button class="primary" ?disabled=${fullBay} @click=${function () { actions.salvageBlackstep(true); }}>RECOVER B-17</button>
					<button class="text-button" @click=${function () { actions.salvageBlackstep(false); }}>RELEASE CLAIM</button>
				</div></article>`] : []),
			...(offers[0]?.contract.id === MERIDIAN_FREIGHT ? textItems('Prepare a wing in Pilots → Squad. Check repairs in Engineering and fit guns in the Rig Bay. STROBE fires three-shot bursts. Hold ARC on target for a continuous beam.') : []),
			...(choice ? textItems('Both offers stay open until you launch one from Calendar.') : []),
			...offers.map(function ({ contract, contact, label, pitch }) {
				const employer = getFaction(contract.employer);
				const entry = plans.get(contract.id);
				const proposal = !entry && !active && !campaign.transit && contract.planetId === campaign.planetId
					? localPosting(campaign, actions.shipId, contract) : undefined;
				return html`<article class="signal-contact">
					${factionEmblem(employer)}
					<div><span class="eyebrow">${contact}</span>${campaign.meridian ? html`<h3>${contract.title}</h3>` : choice ? html`<h3>${label}</h3>` : ''}
						${opening?.contract.id === contract.id ? '' : html`<p class="workspace-copy">${pitch}</p>`}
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
	const contracts = active ? [active] : eligiblePostings(company, destination, actions.shipId)
		.sort(function (a, b) { return Number(isLifeline(b)) - Number(isLifeline(a)) || Number(isContainment(b)) - Number(isContainment(a)) || Number(isCharter(b)) - Number(isCharter(a)) || b.tier - a.tier; });
	// Keep staged terms, including older contracts with a legacy posting ID.
	for (const { operation } of currentPlans.values()) {
		if (isAuthoredContract(operation.contract) || actions.shipId !== 'wayfarer' && requiresCommander(operation.contract)) continue;
		const index = contracts.findIndex(function (shown) { return getPlannedOperation(company, shown.id) === operation; });
		if (index < 0) contracts.push(operation.contract);
		else contracts[index] = operation.contract;
	}
	const transmission = actions.shipId === 'wayfarer' ? getTransmission(company) : undefined;
	const briefingParent = transmission ? briefingOrigin : 'board';
	const backFromBriefing = function () {
		const back = workspaceBackTarget(root);
		if (back) back();
		else selectWorkspacePane(root, briefingParent);
	};
	const storyOffer = transmission?.offers.find(function ({ contract }) { return contract.id === selection && contract.planetId === destination; });
	const selected = active ?? storyOffer?.contract ?? contracts.find(function (contract) { return contract.id === selection; }) ?? contracts[0];
	const relief = selected && isLifeline(selected);
	const upfrontBriefing = selected && (isCivilRelief(selected) || selected.kind === 'escort' || selectedVariant(selected));
	let inspected = selected;
	const previewPosting = function (contract: Contract) {
		if (inspected?.id === contract.id) return;
		inspected = contract;
		actions.previewContract(contract.id);
		for (const row of root.querySelectorAll<HTMLButtonElement>('.contract-card')) row.setAttribute('aria-pressed', String(row.value === contract.id));
		const survey = root.querySelector('mission-survey');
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
	const postingOrder = selected && { kind: 'travel', destination, postingId: selected.id } as const;
	const ordered = getFleetOrder(company, actions.shipId);
	const postingOrdered = ordered?.kind === 'travel' && ordered.postingId === selected?.id;
	const postingLock = postingOrder && fleetOrderIssue(company, actions.shipId, postingOrder);
	const crewOnlyDefense = planned && planned.lineup.some(function (seat) { return seat.pilotId !== null; })
		&& !planned.lineup.some(function (seat) { return seat.pilotId === 'player'; });
	const reserveIntel = selected?.delayedTanks
		? crewOnlyDefense ? `This crew-only sortie preserves your depot raid’s ${TANK_DELAY_SECONDS}-second delay for the next defense you lead against ${getFaction(selected.opponent).name} tanks here.`
			: `Your depot raid delays ${getFaction(selected.opponent).name} tanks by ${TANK_DELAY_SECONDS} seconds${active ? '.' : ' if you lead this defense. Crew sorties preserve the delay.'}`
		: '';
	const storyStep = selected ? getAuthoredStep(campaign.story, selected) : undefined;
	const localSignal = !campaign.transit && transmission?.offers.some(function ({ contract }) { return contract.planetId === campaign.planetId; });
	const signalCopy = `A campaign contract is available at ${getPlanet(campaign.planetId).name}. Open Campaign contracts to review the offer.`;
	const signalAction = localSignal ? html`<button class="primary" @click=${function () { actions.navigate('bridge', 'transmission'); }}>CAMPAIGN CONTRACTS →</button>` : undefined;
	const emptyBoard = contracts.length === 0;
	const eta = emptyBoard ? postingEta(company, destination) : '';
	const emptyCopy = localSignal ? `No ordinary postings at ${planet.name}. ${eta ? eta + ' ' : ''}${signalCopy}`
		: eta ? `No contracts at ${planet.name} today. ${eta} ${local ? 'Find work elsewhere or advance time in Calendar.' : 'Check other systems on the Starmap.'}`
		: `No contracts at ${planet.name}. Use the Starmap to find a conflict zone and check its current postings.`;
	const refresh = function () { renderBridge(root, company, destination, selection, actions, briefingOrigin); };
	const finances = financePane(root, company, actions, refresh);
	const panes: WorkspacePane[] = [
		...(transmission ? [transmissionPane(root, campaign, transmission, actions, shipPlans)] : []),
		{ id: 'board', label: 'Contracts', items: [
			...(emptyBoard ? textItems(emptyCopy) : []),
			...contracts.map(function (contract) {
				const employer = getFaction(contract.employer);
				const risk = contractRiskSummary(contract);
				return html`<button class="contract-card" data-available=${Boolean(offers.get(contract.id)?.stageable)} value=${contract.id} aria-pressed=${live(String(contract.id === selected?.id))}
					@focus=${function () { previewPosting(contract); }}
					@pointermove=${function (event: PointerEvent) {
						if (event.pointerType === 'mouse' && event.currentTarget instanceof HTMLButtonElement && event.currentTarget !== document.activeElement) event.currentTarget.focus({ preventScroll: true });
					}} @click=${function (event: Event) { actions.selectContract(contract.id, 'board', event.currentTarget); }} data-contract=${contract.kind}>
					${isLifeline(contract) ? nothing : factionEmblem(employer)}
					<span class="contract-type">${isLifeline(contract) ? 'Emergency recovery' : isContainment(contract) ? 'Containment' : isCharter(contract) ? contract.id === 'charter:recovery' ? 'Recovery · Rig + pod' : 'Yard offer' : MISSION_NAMES[contract.kind]}</span><b>${contract.title}</b><span class="contract-employer">${isLifeline(contract) ? 'Local dispatch' : 'For ' + employer.name}</span>
					<span class="contract-bottom">
						<span class="contract-terms"><strong>${contract.reward.toLocaleString()} CR${contract.warzone ? ' + bounties' : ''}</strong>${contract.strategy ? html`<small class="contract-impact">Strategic impact ${contract.strategy.impact}/50</small>` : ''}</span>
						<small>${active ? 'ACCEPTED' : currentPlans.has(contract.id) ? 'STAGED' : isCivilRelief(contract) ? 'NO STANDING COST' : `+${contract.favor} FAVOR / −${contract.hostility} OPPOSITION`}</small>
						${risk ? html`<small class="contract-risk">${risk}</small>` : ''}
						${booking(currentPlans.get(contract.id), offers.get(contract.id), actions.shipId)}
					</span>
				</button>`;
			}),
			...(!emptyBoard ? textItems(active && isCivilRelief(active) ? 'Relief contract accepted. No faction penalties.' : active ? `${getFaction(active.opponent).name}: −${active.hostility} reputation applied on acceptance. Assign pilots and rigs before deployment.` : `Current postings on ${planet.name}. ${local ? 'Local uplink.' : 'Queue travel to a posting. Review the terms on arrival if conditions change.'}`) : []),
		], ...(emptyBoard ? { actions: signalAction ?? html`<button @click=${function () { actions.navigate('starmap', 'route'); }}>FIND WORK →</button>` } : {}) },
		{ id: 'briefing', label: 'Briefing', items: selected ? [
			html`<span class="eyebrow">${getPlanet(selected.planetId).name.toUpperCase()} / ${isContainment(selected) ? 'CONTAINMENT' : MISSION_NAMES[selected.kind].toUpperCase()}</span><h2>${selected.title}</h2>`,
			...(isCharter(selected) ? [html`<span class="eyebrow">MERIDIAN YARD · COMMANDER REQUIRED</span>`,
				...textItems(selected.id === 'charter:recovery' ? 'Optional recovery. The yard holds this job for you.' : 'The first successful bid closes the other offer.')] : []),
			...(upfrontBriefing ? textItems(selected.reserveFlight ? RESERVE_BRIEFING : selected.briefing) : []),
			relief ? html`<span class="eyebrow">LOCAL DISPATCH · COMMANDER REQUIRED</span>` : html`<div class="briefing-factions">
				${briefingFaction(selected.employer, 'Employer', campaign.reputation[selected.employer], selected.favor)}
				${isContainment(selected) ? html`<strong>Brood · Matriarch</strong>` : briefingFaction(selected.opponent, 'Opposition', campaign.reputation[selected.opponent], active ? undefined : -selected.hostility)}
				${campaign.operations?.some(function (operation) { return operation !== planned; }) ? html`<small class="briefing-standing-scope">This contract only · excludes other staged jobs</small>` : nothing}
			</div>`,
			...(selected.standingPayPercent === undefined ? [] : textItems(`Employer standing at posting · ${selected.standingPayPercent}% of standard base pay.`)),
			...(storyStep ? [html`<span class="eyebrow">${storyStep.contact} · COMMANDER REQUIRED</span>`, ...textItems(storyStep.pitch)] : []),
			...(selected.strategy ? [
				html`<p class="stake-line"><small>PAYMENT AFTER EXTRACTION</small>${selected.risk?.hazardPay
					? `${(selected.reward - selected.risk.hazardPay).toLocaleString()} CR base + ${selected.risk.hazardPay.toLocaleString()} CR hazard pay = ` : ''}${selected.reward.toLocaleString()} CR · <strong>Strategic impact ${selected.strategy.impact}/50</strong></p>`,
				...textItems(contractRiskSummary(selected)),
				...textItems(strategicBriefing(selected)),
			] : []),
			...textItems(reserveIntel),
			...(upfrontBriefing ? [] : textItems(selected.briefing)),
			...textItems(selected.fieldLayout === 'staged-defense' ? STAGED_DEFENSE_BRIEFING : selected.fieldLayout === 'extended-defense' ? DEFENSE_APPROACH_BRIEFING : ''),
			...textItems(missionOpposition(selected)),
			...textItems(`SUCCESS: +${getContractTier(selected).reputation} company reputation. ${reputationProgress(campaign)}.`),
			...textItems(relief ? 'No jump fare required. Local dispatch pays after extraction.' : isContainment(selected) ? infestationIntel(company, selected.planetId) + (local ? '' : ' Colony strength and pay can change before arrival.') : contractOutlook(campaign, selected)),
			...(storyStep ? [] : [html`<span class="eyebrow">SURFACE OBJECTIVE</span>`, ...textItems(surfaceObjective(selected))]),
			...(storyOffer && transmission && transmission.offers.length > 1 ? textItems('Launching this offer from Calendar closes the other campaign offer.') : []),
			...(selected.strategy ? [] : [html`<p class="stake-line"><small>PAYMENT AFTER EXTRACTION</small>${selected.reward.toLocaleString()} CR</p>`]),
			...textItems(isCivilRelief(selected) ? 'Relief work has no impact on borders and costs no faction standing.' : `${selected.id === MERIDIAN_RESCUE ? 'The yard covers new damage.' : 'Rig damage carries over.'} Failure or abort keeps the standing penalty and strengthens the opposition.`),
		] : [], actions: selected ? html`${active ? html`<button id="bridge-deploy" class="primary" @click=${actions.deploy}>PREPARE SQUAD ↘</button><button class="text-button" @click=${actions.abandon}>ABORT</button>`
			: selectedEntry ? html`<p class=${selectedEntry.issues.length ? 'booking-alert' : 'booking-preview'}>${squadStatus(selectedEntry)} · ${squadSummary(company, selectedEntry.operation)}${selectedEntry.issues[0] ? ' · ' + selectedEntry.issues[0] : ''}</p><button class="primary" @click=${function () { actions.editOperation(selected.id); }}>Edit lineup ↗</button>`
				: offer ? stagingActions(company, selected, offer, actions)
				: html`<button id="order-posting" class="primary" ?disabled=${Boolean(postingLock) || postingOrdered} @click=${function () { actions.orderShip(actions.shipId, postingOrder); }}>${campaign.transit?.destination === destination ? `EN ROUTE · ARRIVES DAY ${campaign.day + campaign.transit.remainingDays}` : postingOrdered ? 'TRAVEL TO CONTRACT QUEUED' : postingLock ?? 'QUEUE TRAVEL TO CONTRACT →'}</button>
					<button @click=${function () { actions.navigate('starmap', 'system'); }}>ROUTE DETAILS →</button>` }
			<button class="text-button" @click=${backFromBriefing}>← ${offer?.reason ? 'Back' : briefingParent === 'transmission' ? 'Campaign contracts' : 'Contract board'}</button>` : html`` },
		...(selected ? [{ id: 'survey', label: 'Field survey', scrollable: true, items: [html`<mission-survey .contract=${live(selected)}></mission-survey>`] }] : []),
		...operationPanes(company, actions, review, actions.shipId),
		companyLog(company, campaign, actions),
		fleetPane(root, company, actions, refresh),
		commanderLogPane(root, company), policyPane(root, company, actions, true), policyPane(root, company, actions, false), ...(finances ? [finances] : []),
		{ id: 'factions', label: 'Faction standing', secondary: true, items: [
			...FACTIONS.map(function (faction) {
				const value = campaign.reputation[faction.id];
				const { label, payPercent, pricePercent: localPrices } = factionStanding(value);
				return html`<div class="faction-standing" style="--faction-color:${faction.color}"><div><b>${faction.name}</b><strong>${signed(value)}</strong></div><span>${label}</span><div class="reputation-track"><i style="left:${value < 0 ? 50 + value / 2 : 50}%;width:${Math.abs(value) / 2}%"></i></div><small>Base pay ${payPercent}% · ${localPrices === null ? 'Trade and repairs refused' : `Local prices ${localPrices}%`}</small></div>`;
			}),
			...textItems('Employer standing affects contract access and pay. The faction controlling each system sets its local purchase and repair prices.'),
			html`<section class="company-standing"><span class="eyebrow">COMPANY REPUTATION</span><h3>Company rank ${companyRank(campaign)} / 15</h3><p class="workspace-copy">${reputationProgress(campaign)}</p></section>`,
			...textItems('Successful extractions build company reputation. Higher rank opens tougher contracts and better weapons.'),
			...(campaign.lastResult ? textItems(`${campaign.lastResult.aborted ? 'ABORTED' : campaign.lastResult.won ? 'COMPLETED' : 'FAILED'}: ${campaign.lastResult.contract.title} · ${campaign.lastResult.payout.toLocaleString()} CR · ${signed(campaign.lastResult.favor)} employer favor · +${campaign.lastResult.companyReputation} company reputation`) : []),
		], ...(campaign.lastResult ? { actions: html`<button class="secondary" @click=${actions.openLastReport}>OPEN LATEST DEBRIEF →</button>` } : {}) },
	];
	renderWorkspace(root, renderShipHeader(campaign, 'bridge', actions), panes, 'board', [
		{ id: 'board', label: 'Contract board', panes: emptyBoard ? ['board'] : ['board', 'survey'], select: function () {
			if (contracts[0] && storyOffer && !active) previewPosting(contracts[0]);
		} },
		...(transmission ? [{ id: 'transmission', label: 'Campaign contracts', panes: ['transmission'] }] : []),
		...(selected ? [{ id: 'briefing', label: 'Briefing', parentTab: briefingParent, panes: ['briefing', 'survey'] }] : []),
		{ id: 'operations', label: 'Operations', panes: ['operations-heading', 'operations', 'day-orders'] },
		{ id: 'fleet', label: 'Fleet', panes: ['fleet'] },
		...['fleet-log', 'company-rules', 'ship-rules', ...(finances ? ['ship-finance'] : [])].map(function (id) { return { id, label: id, parentTab: 'fleet', panes: [id] }; }),
		{ id: 'factions', label: 'Standings', panes: ['factions'] },
		{ id: 'journal', label: 'Company log', panes: ['journal'] },
	]);
};

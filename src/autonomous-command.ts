import { WEAPONS, type WeaponId } from './arsenal';
import { assignOperationLead, assignOperationSlot, getContracts, getPlannedOperation, meetsContractTerms, stageOperation, type Campaign, type PlannedOperation } from './campaign';
import type { Contract, PlanetId } from './campaign-types';
import { carrierCompany, mergeCarrier, type Carrier, type CarrierId } from './carriers';
import { infestationSites } from './infestation';
import { frontDeadline, permitsAssignment } from './command-priority';
import { defaultReserves } from './combat-resources';
import { deploymentFee } from './deployment-fees';
import { availableWeapons, buyFrame, buyTransport, buyWeaponForMount, deploymentIssue, MAX_DAY, monthlyUpkeep, queueRefit, queueRepair, quoteRepair, quoteTransportPurchase, setAmmunition, stageMountWeapon, workOrderFor, type OwnedMech } from './company';
import { isAuthoredContract } from './contract-chains';
import { forecastCrew } from './crew-resolution';
import { localCommerce } from './faction-standing';
import { getFleetOrder, setFleetOrder } from './fleet-orders';
import { contractPolicyIssue } from './fleet-policy';
import { canEquipWeapon } from './hardpoints';
import { getFrameOffer, getMarketFrames, getMarketWeapons, weaponOfferPrice } from './market';
import { getPilot, getPilotStats, getRecruitOffers, hirePilot, SQUAD_SIZE, type PilotId } from './pilots';
import { rigFrameId, rigName, type RigId } from './rigs';
import { getTransportsById, TRANSPORTS, transportName, transportSeats } from './transports';
import { getJumpRoute, getPlanet, PLANETS, tripDays } from './universe';

export interface CommandDecision { readonly shipId: CarrierId; readonly day: number; readonly message: string; readonly needsFunds?: true }
interface Choice { campaign: Campaign; message: string; needsFunds?: true }
type Seat = { pilotId: PilotId; frameId: RigId };
const credits = function (amount: number) { return `${amount.toLocaleString('en-US')} CR`; };

const maintenance = function (local: Campaign, floor: number): Choice | undefined {
	const damaged = local.fleet.filter(function (rig) { return rig.integrity < floor && !workOrderFor(local, rig.frameId); })
		.sort(function (a, b) { return b.integrity - a.integrity; })[0];
	if (!damaged) return;
	const quote = quoteRepair(local, damaged.frameId);
	const name = rigName(damaged.frameId);
	if (!quote) return { campaign: local, message: `Engineering cannot repair ${name} in this port.` };
	if (quote.readyDay >= MAX_DAY) return { campaign: local, message: `${name} cannot finish repairs within the campaign calendar.` };
	if (!quote.available || quote.payment.deferred) {
		const shortfall = quote.available ? quote.payment.deferred : quote.shortfall;
		return { campaign: local, needsFunds: true,
			message: `Repairing ${name} costs ${credits(quote.cost)}. Short ${credits(shortfall)} in spendable funds, ship balance ${credits(local.credits)}.` };
	}
	return { campaign: queueRepair(local, damaged.frameId), message: `Scheduled ${name} for repair at ${damaged.integrity}% hull, below the ${floor}% readiness threshold. Cost ${credits(quote.cost)}.` };
};

const fitWeapon = function (local: Campaign, rig: OwnedMech, reserve: number): Choice | undefined {
	const offered = getMarketWeapons(local), pricePercent = localCommerce(local).pricePercent;
	let cheapest = Infinity;
	for (const [slot, installed] of rig.loadout.entries()) {
		if (installed) continue;
		const compatible = function (id: WeaponId) { return canEquipWeapon(rigFrameId(rig.frameId), slot, id); };
		const spare = WEAPONS.find(function (weapon) { return compatible(weapon.id) && availableWeapons(local, weapon.id) > 0; });
		if (spare) {
			const draft = stageMountWeapon(rig, slot, spare.id);
			const next = queueRefit(local, rig.frameId, draft.loadout, draft.reserves);
			if (next !== local) return { campaign: next, message: `Fitting the ship’s spare ${spare.name} to ${rigName(rig.frameId)}.` };
		}
		if (pricePercent === null) continue;
		const weapon = offered.filter(function (item) { return compatible(item.id); })
			.sort(function (a, b) { return weaponOfferPrice(a.id, pricePercent, local) - weaponOfferPrice(b.id, pricePercent, local); })[0];
		if (!weapon) continue;
		const price = weaponOfferPrice(weapon.id, pricePercent, local);
		cheapest = Math.min(cheapest, price);
		if (local.credits < price + reserve) continue;
		const purchase = buyWeaponForMount(local, rig.frameId, rig, slot, weapon.id);
		if (purchase) {
			const fitted = queueRefit(purchase.campaign, rig.frameId, purchase.draft.loadout, purchase.draft.reserves);
			if (fitted !== purchase.campaign) return { campaign: fitted,
				message: `Bought ${weapon.name} for ${credits(price)} and ordered its installation on ${rigName(rig.frameId)}.` };
		}
	}
	if (deploymentIssue(local, rig.frameId) && Number.isFinite(cheapest) && cheapest > local.credits) {
		return { campaign: local, needsFunds: true, message: `Arming ${rigName(rig.frameId)} needs ${credits(cheapest)}, balance ${credits(local.credits)}.` };
	}
	return undefined;
};

// Keep an operating reserve before expanding a working squad. An empty ship
// may spend its grant on the first rig and drop pod without that reserve.
const provision = function (local: Campaign, skill: number): Choice | undefined {
	const seats = transportSeats(local.transports), rigs = local.fleet.length, crew = local.pilots.length;
	const reserve = monthlyUpkeep(local) * (skill >= 4 ? 2 : 1);
	const target = Math.min(SQUAD_SIZE, 1 + Math.ceil(skill / 2));
	const waiting = local.fleet.filter(function (rig) { return !workOrderFor(local, rig.frameId); });
	for (const rig of waiting) {
		if (rig.integrity <= 0) continue;
		const issue = deploymentIssue(local, rig.frameId);
		if (issue && rig.loadout.some(Boolean)) {
			const stocked = setAmmunition(local, rig.frameId, defaultReserves(rig.loadout));
			if (!deploymentIssue(stocked, rig.frameId)) return { campaign: stocked, message: `Replenished ammunition on ${rigName(rig.frameId)}.` };
		}
		if (rig.loadout.includes(null)) {
			const fit = fitWeapon(local, rig, issue ? 0 : reserve);
			if (fit) return fit;
			if (issue) return { campaign: local,
				message: `${rigName(rig.frameId)} needs a compatible weapon from inventory or the local dealer. Ship balance ${credits(local.credits)}.` };
		}
	}
	if (rigs && seats < Math.min(rigs, target)) {
		const missing = Math.min(rigs, target) - seats;
		const kind = missing >= 4 && local.credits >= quoteTransportPurchase(local, 'dropship').price ? 'dropship'
			: missing >= 2 && local.credits >= quoteTransportPurchase(local, 'shuttle').price ? 'shuttle' : 'pod';
		const quote = quoteTransportPurchase(local, kind);
		if (!quote.issue && local.credits >= quote.price + (seats ? reserve : 0)) return { campaign: buyTransport(local, kind),
			message: `Bought a ${TRANSPORTS[kind].name.toLowerCase()} for ${credits(quote.price)} to carry the ship’s rigs.` };
		if (!seats) return { campaign: local, ...(local.credits < quote.price ? { needsFunds: true } : {}),
			message: `Need a ${TRANSPORTS[kind].name.toLowerCase()} for dispatch. ${quote.issue ?? ''} Price ${credits(quote.price)}, balance ${credits(local.credits)}.` };
	}
	if (crew < Math.min(rigs, seats, target)) {
		const recruit = getRecruitOffers(local).filter(function (pilot) { return pilot.price + reserve <= local.credits; })
			.sort(function (a, b) { return b.leadership - a.leadership; })[0];
		if (recruit) return { campaign: hirePilot(local, recruit.id), message: `Hired ${recruit.callsign} locally for ${credits(recruit.price)} to crew an available rig.` };
	}
	if (rigs < target && (rigs === 0 || crew >= rigs && seats >= rigs)) {
		const frame = getMarketFrames(local).map(function (frame) { return getFrameOffer(local, frame.id); }).sort(function (a, b) { return a.price - b.price; })[0];
		if (frame && localCommerce(local).pricePercent !== null) {
			const purchaseReserve = rigs ? reserve + 3500 + quoteTransportPurchase(local, 'pod').price + 500 : 0;
			if (local.credits >= frame.price + purchaseReserve) {
				const bought = buyFrame(local, frame.frameId);
				const acquired = bought.fleet[rigs];
				if (acquired) return { campaign: bought, message: `Purchased ${rigName(acquired.frameId)} for ${credits(frame.price)} to build the local squad.` };
			}
			if (!rigs) return { campaign: local, needsFunds: true, message: `No rig aboard. Cheapest local rig costs ${credits(frame.price)}, balance ${credits(local.credits)}.` };
		}
	}
	return undefined;
};

const selectSquad = function (local: Campaign, floor: number, train: boolean): Seat[] {
	const ready = local.fleet.filter(function (rig) { return rig.integrity >= floor && !deploymentIssue(local, rig.frameId); })
		.sort(function (a, b) { return b.integrity - a.integrity; });
	const pilots = local.pilots.filter(function (id) { return id !== 'player'; }).slice().sort(function (a, b) {
		const first = getPilotStats(local, a), second = getPilotStats(local, b);
		const experience = train ? (local.leadWins?.[a] ?? 0) - (local.leadWins?.[b] ?? 0) : 0;
		return experience || second.leadership - first.leadership || second.bonus - first.bonus;
	});
	return pilots.slice(0, Math.min(SQUAD_SIZE, transportSeats(local.transports))).flatMap(function (pilotId, index) {
		const rig = ready[index];
		return rig ? [{ pilotId, frameId: rig.frameId }] : [];
	});
};

const eligiblePostings = function (campaign: Campaign, shipId: CarrierId, planetId: PlanetId): Contract[] {
	const reserved = Object.values(campaign.fleetOrders ?? {}).flatMap(function (order) { return order?.kind === 'travel' && order.postingId ? [order.postingId] : []; });
	return getContracts(campaign, planetId).filter(function (contract) {
		return contract.id !== campaign.signed?.contract.id && permitsAssignment(campaign.directives?.[shipId], contract) && !isAuthoredContract(contract) && meetsContractTerms(campaign, contract) && !contractPolicyIssue(campaign, shipId, contract)
			&& !getPlannedOperation(campaign, contract.id) && !reserved.includes(contract.id);
	});
};

const muster = function (campaign: Campaign, shipId: CarrierId, contract: Contract, squad: Seat[], leader: PilotId) {
	let staged = stageOperation(campaign, contract.id, shipId);
	if (staged === campaign) return campaign;
	// A preferred lineup may put our first choice in a different seat.
	const preferred = getPlannedOperation(staged, contract.id)?.lineup ?? [];
	for (const [index, seat] of preferred.entries()) if (seat.frameId || seat.pilotId) staged = assignOperationSlot(staged, contract.id, index, { pilotId: null, frameId: null });
	for (const [index, seat] of squad.entries()) staged = assignOperationSlot(staged, contract.id, index, seat);
	return assignOperationLead(staged, contract.id, leader);
};

const manifestSummary = function (local: Campaign, operation: PlannedOperation): string {
	const crew = operation.lineup.flatMap(function (seat) { return seat.pilotId && seat.frameId ? [`${getPilot(seat.pilotId).callsign} in ${rigName(seat.frameId)}`] : []; });
	const hulls = getTransportsById(local.transports, operation.transportIds).map(transportName);
	return [crew.join(', '), hulls.join(', ')].filter(Boolean).join(' aboard ');
};

const dispatch = function (campaign: Campaign, local: Campaign, ship: Carrier, squad: Seat[], skill: number): Choice {
	const lead = squad[0];
	if (!lead) {
		const due = local.workOrders.map(function (order) { return order.readyDay; });
		return { campaign, message: due.length ? `Awaiting Engineering until day ${Math.min(...due)}.` : 'Holding until a fit pilot, ready rig and transport seat are available.' };
	}
	const priority = campaign.directives?.[ship.id]?.kind ?? 'earn';
	const train = priority === 'train';
	const floor = train ? 55 : 27 + 2 * skill;
	const ranked = eligiblePostings(campaign, ship.id, local.planetId).map(function (contract) {
		const chance = forecastCrew(local, contract, squad, lead.pilotId).successChance;
		return { contract, chance, expected: contract.reward * chance / 100 };
	}).filter(function (entry) { return entry.chance >= floor; }).sort(function (a, b) {
		if (train) return b.chance - a.chance || b.expected - a.expected;
		if (priority !== 'earn') return (b.contract.strategy?.impact ?? 0) - (a.contract.strategy?.impact ?? 0) || b.expected - a.expected;
		return b.expected - a.expected;
	});
	const best = ranked[0];
	const localDeadline = frontDeadline(campaign, ship.id, local.planetId, local.planetId);
	// Do not sacrifice local work for an unaffordable or unreachable posting.
	if (priority !== 'earn' && !train && priority !== 'contain') {
		const targets = PLANETS.map(function ({ id }) {
			return { id, deadline: frontDeadline(campaign, ship.id, local.planetId, id) };
		}).filter(function ({ id, deadline }) {
			if (id === local.planetId || deadline >= localDeadline || getJumpRoute(local.planetId, id).fare > local.credits) return false;
			return eligiblePostings(campaign, ship.id, id).some(function (job) { return forecastCrew(local, job, squad, lead.pilotId).successChance >= floor; });
		}).sort(function (a, b) { return a.deadline - b.deadline; });
		const target = targets[0];
		if (target) {
			const next = setFleetOrder(campaign, ship.id, { kind: 'travel', destination: target.id });
			if (next !== campaign) return { campaign: next, message: `Routing to ${getPlanet(target.id).name} ahead of the day ${target.deadline} offensive. Fare ${credits(getJumpRoute(local.planetId, target.id).fare)}.` };
		}
	}
	if (best) {
		const fee = deploymentFee(local, squad);
		if (fee > local.credits) return { campaign, needsFunds: true, message: `Deployment costs ${credits(fee)}, balance ${credits(local.credits)}. Holding for funds.` };
		const next = muster(campaign, ship.id, best.contract, squad, lead.pilotId);
		const operation = getPlannedOperation(next, best.contract.id);
		if (next !== campaign && operation) return { campaign: next,
			message: `Selected “${best.contract.title}” at ${Math.round(best.chance)}% success, above the ${floor}% threshold. Field lead ${getPilot(lead.pilotId).callsign}. ${manifestSummary(local, operation)}.` };
	}
	// Search nearby fronts first. Use today's actual postings without promising
	// that a particular job will survive the trip.
	const routes = PLANETS.filter(function (planet) { return planet.id !== local.planetId; }).map(function (planet) {
		const { fare, distanceLy } = getJumpRoute(local.planetId, planet.id);
		return { planet, fare, distanceLy };
	}).sort(function (a, b) { return a.fare - b.fare || a.distanceLy - b.distanceLy; });
	for (const { planet, fare } of routes) {
		const jobs = eligiblePostings(campaign, ship.id, planet.id);
		if (!jobs.some(function (contract) { return forecastCrew(local, contract, squad, lead.pilotId).successChance >= floor; })) continue;
		if (fare > local.credits) return { campaign, needsFunds: true, message: `No suitable local work. Cheapest route to a permitted job is ${getPlanet(planet.id).name} at ${credits(fare)}, balance ${credits(local.credits)}.` };
		const next = setFleetOrder(campaign, ship.id, { kind: 'travel', destination: planet.id });
		if (next !== campaign) return { campaign: next, message: `No local job meets the ${floor}% threshold and faction rules. Routing to permitted work at ${planet.name} for ${credits(fare)}, ${tripDays(local.planetId, planet.id)} days.` };
	}
	return { campaign, message: `Holding. No charted posting satisfies faction rules, available crew and the ${floor}% success threshold.` };
};

const planShip = function (campaign: Campaign, ship: Carrier): Choice {
	const local = carrierCompany(campaign, ship.id);
	if (!local) return { campaign, message: 'Carrier unavailable.' };
	const order = getFleetOrder(campaign, ship.id);
	if (ship.transit) return { campaign, message: `In transit to ${getPlanet(ship.transit.destination).name} with ${ship.transit.remainingDays} days remaining.` };
	if (order?.kind === 'travel') {
		const fare = getJumpRoute(local.planetId, order.destination).fare;
		if (fare > local.credits) return { campaign, needsFunds: true, message: `Ordered trip to ${getPlanet(order.destination).name} needs ${credits(fare)}, balance ${credits(local.credits)}.` };
		return { campaign, message: `Following travel orders to ${getPlanet(order.destination).name}${order.postingTitle ? ` for “${order.postingTitle}”` : ''}.` };
	}
	const assigned = campaign.operations?.filter(function (op) { return op.shipId === ship.id; });
	if (assigned?.length) return { campaign, message: assigned.map(function (op) {
		return `Assigned “${op.contract.title}”. ${manifestSummary(local, op)}.`;
	}).join(' ') };
	if (campaign.directives?.[ship.id]?.kind === 'contain' && !infestationSites(campaign).length && !order) {
		return { campaign, message: 'No active colonies. Holding until reassigned.' };
	}
	const skill = getPilotStats(local, ship.commanderId).leadership;
	const emergency = 20 + 6 * skill;
	const training = campaign.directives?.[ship.id]?.kind === 'train';
	const preventive = training ? 90 : 65 + 3 * skill;
	const service = maintenance(local, preventive);
	// Keep working with a worn, serviceable rig if an elective overhaul is
	// beyond the available cash. Holds never trigger automatic departures.
	const floor = service?.needsFunds ? emergency : preventive;
	const repair = floor === preventive ? service : maintenance(local, floor);
	if (repair && order?.kind !== 'hold' && localCommerce(local).pricePercent === null && !local.workOrders.length) {
		const ports = PLANETS.filter(function ({ id }) {
			return id !== local.planetId && localCommerce({ ...local, planetId: id }).pricePercent !== null;
		}).map(function (planet) { return { planet, ...getJumpRoute(local.planetId, planet.id) }; })
			.sort(function (a, b) { return a.distanceLy - b.distanceLy; });
		const port = ports[0];
		if (port) {
			if (local.credits < port.fare) return { campaign, needsFunds: true, message: `Local service refused. Need ${credits(port.fare)} to reach Engineering on ${port.planet.name}.` };
			const next = setFleetOrder(campaign, ship.id, { kind: 'travel', destination: port.planet.id });
			if (next !== campaign) return { campaign: next, message: `Local service refused. Routing to ${port.planet.name} for repairs at ${credits(port.fare)} fare.` };
		}
	}
	const action = repair ?? (order?.kind === 'hold' ? undefined : provision(local, skill));
	const prepared = action && action.campaign !== local ? mergeCarrier(campaign, ship.id, action.campaign) : campaign;
	const stores = carrierCompany(prepared, ship.id) ?? local;
	const choice = order?.kind === 'hold' ? { campaign: prepared, message: `Holding at ${getPlanet(local.planetId).name} under standing orders.` }
		: dispatch(prepared, stores, ship, selectSquad(stores, floor, training), skill);
	return { ...choice, message: [action?.message, choice.message].filter(Boolean).join(' '), ...(action?.needsFunds ? { needsFunds: true } : {}) };
};

export const planAutonomousDay = function (campaign: Campaign): { campaign: Campaign; decisions: readonly CommandDecision[] } {
	let next = campaign;
	const decisions: CommandDecision[] = [];
	if (campaign.active || campaign.deployed || campaign.events?.pending) return { campaign, decisions };
	for (const ship of campaign.carriers ?? []) {
		const choice = planShip(next, ship);
		const priority = next.directives?.[ship.id]?.kind;
		next = choice.campaign;
		decisions.push({ shipId: ship.id, day: campaign.day + 1, message: `${getPilot(ship.commanderId).callsign}${priority && priority !== 'earn' ? ' · ' + priority.toUpperCase() : ''}: ${choice.message}`,
			...(choice.needsFunds ? { needsFunds: true } : {}) });
	}
	return { campaign: next, decisions };
};

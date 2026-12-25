import { rigStats } from './rig-stats';
import { MERIDIAN_RESCUE } from './contract-chains';
import { closeFleetAccounts, newShipAccount, recordShipExpense, localShipFunds, postLocalExpense, postLocalRevenue, refundLegacyRepair } from './ship-finances';
import { advanceFleetDays } from './fleet-day';
import { canBorrow, deploymentFee, deploymentPayment, equippedQuote, loanTerms, repairLoanTerms } from './deployment-fees';
import { progressFleetTravel } from './fleet-orders';
import { isEnhancement, isRigBuild, isRigId, RIG_BANDS, rigFrameId, starterBuild, type Enhancement, type RigBuild, type RigId } from './rigs';
import { gearTotal, gearValue, isWorkshopPlan, quoteWorkshop, reserveGear, sameGear, tunedHull, type WorkshopPlan } from './workshop';
import { hullRepairCost, WEAPON_PRICES } from './equipment-prices';
export { WEAPON_PRICES } from './equipment-prices';
import { getMarketEnhancements, getFrameOffer, getMarketFrames, getMarketWeapons, weaponOfferPrice } from './market';
import { localCommerce, priceAtPercent } from './faction-standing';
import { WEAPONS, createWeaponRecord, getWeapon, reserveCapacity, type WeaponId } from './arsenal';
import { advanceInfestation } from './infestation';
import { advanceFronts } from './fronts';
import { ensureContractBoard, getContracts, getFaction, getTransmission, MAX_CREDITS, meetsContractTerms, refreshContractBoards, reserveReplacement, type Campaign } from './campaign';
import { bareChassisMass, getFrame, PLAYABLE_FRAMES, type FrameId } from './frames';
import { canEquipWeapon, stockPackage, isFrameLoadout } from './hardpoints';
import { defaultReserves, isReserveLoadout, loadedMounts, usableMount } from './combat-resources';
import { isPilotId, SQUAD_SIZE, type PilotAssignment, type PilotId } from './pilots';
import { getJumpRoute, tripDays, PLANETS } from './universe';
import { scheduleCompanyEvent } from './company-events';
import { CARRIER_RIG_BERTHS, CARRIER_TRANSPORT_SEATS, getTransportsById, isOwnedTransport, minimumTransportComplement, starterTransports, transportSeats, TRANSPORT_MONTHLY_UPKEEP, TRANSPORTS, type OwnedTransport, type TransportKind } from './transports';

export type Loadout = readonly (WeaponId | null)[];
export interface OwnedMech {
	build: RigBuild;
	frameId: RigId;
	integrity: number;
	loadout: Loadout;
	reserves: readonly number[];
}
export type RefitDraft = Pick<OwnedMech, 'loadout' | 'reserves'>;
interface WorkOrderDates { frameId: RigId; startedDay: number; readyDay: number }
export interface RepairPayment { paid: number; deferred: number; launch?: number }
export type WorkOrder = (WorkOrderDates & { kind: 'workshop'; plan: WorkshopPlan; cost: number }) | (WorkOrderDates & { kind: 'repair'; targetIntegrity: number; payment: RepairPayment & { cost: number; paidByShip?: true } }) | (WorkOrderDates & { kind: 'refit'; loadout: Loadout; reserves: readonly number[] });
export interface DeployedRig { frameId: RigId; integrity: number; startingIntegrity: number }
export interface DeployedPilot extends DeployedRig { pilotId: PilotId }
export interface Deployment extends DeployedRig { coolantCharges: number; wing: readonly DeployedPilot[] }
export interface CompanyState {
	enhancements?: readonly Enhancement[];
	marketSerial?: Partial<Record<FrameId, number>>;
	fleet: readonly OwnedMech[];
	transports: readonly OwnedTransport[];
	selectedFrame: RigId;
	pilots: readonly PilotId[];
	lineup: readonly PilotAssignment[];
	inventory: Record<WeaponId, number>;
	workOrders: readonly WorkOrder[];
	deployed: Deployment | undefined;
}

export const MAX_DAY = 1_000_000_000;
export const UPKEEP_MONTH_DAYS = 30;
const MECH_MONTHLY_UPKEEP_PER_TON = 15;
export const PILOT_MONTHLY_UPKEEP = 750;
const upkeepMonth = function (day: number): number { return Math.floor((day - 1) / UPKEEP_MONTH_DAYS); };
export const nextUpkeepDay = function (day: number): number { return (upkeepMonth(day) + 1) * UPKEEP_MONTH_DAYS + 1; };
export const monthlyUpkeepBreakdown = function ({ fleet, pilots, transports }: Pick<CompanyState, 'fleet' | 'pilots' | 'transports'>) {
	const tons = fleet.reduce(function (total, mech) { return total + bareChassisMass(rigFrameId(mech.frameId)); }, 0);
	const rigs = MECH_MONTHLY_UPKEEP_PER_TON * tons;
	const payroll = PILOT_MONTHLY_UPKEEP * pilots.filter(function (id) { return id !== 'player'; }).length;
	const hulls = transports.length * TRANSPORT_MONTHLY_UPKEEP;
	return { rigs, payroll, transports: hulls, total: rigs + payroll + hulls };
};
export const monthlyUpkeep = function (company: Pick<CompanyState, 'fleet' | 'pilots' | 'transports'>): number { return monthlyUpkeepBreakdown(company).total; };
export const fleetUpkeepBreakdown = function (campaign: Campaign) {
	return (campaign.carriers ?? []).reduce(function (bill, ship) {
		const local = monthlyUpkeepBreakdown(ship);
		return { rigs: bill.rigs + local.rigs, payroll: bill.payroll + local.payroll,
			transports: bill.transports + local.transports, total: bill.total + local.total };
	}, monthlyUpkeepBreakdown(campaign));
};
export const newUpkeepDue = function (company: Campaign, days: number): number {
	const months = upkeepMonth(company.day + days) - upkeepMonth(company.day);
	return months > 0 ? months * fleetUpkeepBreakdown(company).total : 0;
};

export const spendableMaintenanceFunds = function (campaign: Campaign, day: number): number {
	const { credits } = campaign;
	if (!credits) return 0;
	const planetId = campaign.transit?.destination ?? campaign.planetId;
	const portDay = Math.max(day, campaign.day + (campaign.transit?.remainingDays ?? 0));
	const offers = getTransmission(campaign)?.offers ?? [];
	const hasWork = function (system: Campaign, id: Campaign['planetId']) {
		return getContracts(system, id).some(function (contract) { return meetsContractTerms(system, contract); });
	};
	if (hasWork({ ...campaign, day: portDay }, planetId)
		|| offers.some(function ({ contract }) { return contract.planetId === planetId; })) return credits;
	// Keep enough for the cheapest route to eligible work.
	let cheapestExit = Infinity;
	let cheapestWork = Infinity;
	for (const { id } of PLANETS) {
		if (id === planetId) continue;
		const fare = getJumpRoute(planetId, id).fare;
		cheapestExit = Math.min(cheapestExit, fare);
		if (fare < cheapestWork && (hasWork({ ...campaign, day: portDay + tripDays(planetId, id) }, id) || offers.some(function ({ contract }) { return contract.planetId === id; }))) cheapestWork = fare;
	}
	const reserve = credits >= cheapestWork ? cheapestWork : credits >= cheapestExit ? cheapestExit : 0;
	return credits - reserve;
};

export const MAX_INVENTORY = 1000;
const emptyInventory = function (): Record<WeaponId, number> { return createWeaponRecord(function () { return 0; }); };

const isObject = function (value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null && !Array.isArray(value); };
const isInteger = function (value: unknown, min: number, max: number): value is number { return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max; };
const isIntegrity = function (value: unknown): value is number { return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100; };
export const isFrameId = function (value: unknown): value is FrameId { return PLAYABLE_FRAMES.some(function (frame) { return frame.id === value; }); };
export const isWeaponId = function (value: unknown): value is WeaponId { return WEAPONS.some(function (weapon) { return weapon.id === value; }); };
const countWeapon = function (loadout: Loadout, weapon: WeaponId) { return loadout.filter(function (entry) { return entry === weapon; }).length; };
const refitReserves = function (mech: OwnedMech, target: Loadout): readonly number[] {
	return defaultReserves(target).map(function (rounds, slot) { return target[slot] === mech.loadout[slot] ? mech.reserves[slot] ?? rounds : rounds; });
};

export const includeLoadout = function (inventory: Readonly<Record<WeaponId, number>>, loadout: Loadout): Record<WeaponId, number> | undefined {
	const next = { ...inventory };
	for (const weapon of loadout) {
		if (weapon === null) continue;
		if (next[weapon] >= MAX_INVENTORY) return undefined;
		next[weapon]++;
	}
	return next;
};
export const createCompany = function (frame: FrameId = 'kestrel'): CompanyState {
	const mech: OwnedMech = { frameId: frame, build: starterBuild(), integrity: 100, ...stockPackage(frame) };
	const inventory = includeLoadout(emptyInventory(), mech.loadout);
	if (!inventory) throw new RangeError('Starter loadout exceeds inventory capacity');
	const lineup = Array.from({ length: SQUAD_SIZE }, function (_, index): PilotAssignment {
		return index === 0 ? { pilotId: 'player', frameId: mech.frameId } : { pilotId: null, frameId: null };
	});
	return { fleet: [mech], transports: starterTransports(), selectedFrame: frame, pilots: ['player'], lineup, inventory, workOrders: [], deployed: undefined };
};

export const getOwnedMech = function (campaign: CompanyState, frameId: RigId = campaign.selectedFrame): OwnedMech | undefined {
	return campaign.fleet.find(function (mech) { return mech.frameId === frameId; });
};
export const workOrderFor = function (campaign: Pick<CompanyState, 'workOrders'>, frameId: RigId): WorkOrder | undefined {
	return campaign.workOrders.find(function (order) { return order.frameId === frameId; });
};
// Inventory counts every copy, including fitted and reserved hardware. A refit
// holds both outgoing and incoming weapons until it completes or is cancelled.
export const availableWeapons = function (campaign: Pick<CompanyState, 'fleet' | 'workOrders' | 'inventory'> & Pick<Campaign, 'sponsorship'>, weapon: WeaponId, frameId?: RigId): number {
	const borrowed = campaign.sponsorship?.kind === 'travel' ? undefined : campaign.sponsorship?.rig;
	const reserved = campaign.fleet.reduce(function (total, mech) {
		if (mech.frameId === frameId || mech.frameId === borrowed) return total;
		const order = workOrderFor(campaign, mech.frameId);
		return total + Math.max(countWeapon(mech.loadout, weapon), order?.kind === 'refit' ? countWeapon(order.loadout, weapon) : 0);
	}, 0);
	return campaign.inventory[weapon] - reserved;
};
export const availableMountWeapons = function (campaign: CompanyState, rig: RigId, draft: Loadout, slot: number, weapon: WeaponId): number {
	return availableWeapons(campaign, weapon, rig) - draft.filter(function (id, index) { return index !== slot && id === weapon; }).length;
};
export const stageMountWeapon = function (draft: RefitDraft, slot: number, weapon: WeaponId | null): RefitDraft {
	const rounds = weapon === null ? 0 : getWeapon(weapon).ammunition?.defaultLoad ?? 0;
	return {
		loadout: draft.loadout.map(function (current, index) { return index === slot ? weapon : current; }),
		reserves: draft.reserves.map(function (current, index) { return index === slot && draft.loadout[slot] !== weapon ? rounds : current; }),
	};
};
export const repairDays = function (integrity: number, targetIntegrity = 100): number { return Math.max(0, Math.ceil((targetIntegrity - integrity) / 20)); };
export const refitDays = function (current: Loadout, target: Loadout): number { return target.filter(function (weapon, index) { return current[index] !== weapon; }).length; };
export const canRefit = function (campaign: Campaign, frameId: RigId, target: Loadout, reserves?: readonly number[]): boolean {
	const mech = getOwnedMech(campaign, frameId);
	if (campaign.deployed || !mech || workOrderFor(campaign, frameId) || !isFrameLoadout(rigFrameId(frameId), target)) return false;
	const desired = reserves ?? refitReserves(mech, target);
	if (!isReserveLoadout(target, desired, mech.build)) return false;
	const days = refitDays(mech.loadout, target);
	return (days > 0 ? campaign.day + days < MAX_DAY : desired.some(function (rounds, slot) { return rounds !== mech.reserves[slot]; }))
		&& WEAPONS.every(function (weapon) { return countWeapon(target, weapon.id) <= availableWeapons(campaign, weapon.id, frameId); });
};
export const deploymentIssue = function (campaign: CompanyState, frameId: RigId): string | undefined {
	const mech = getOwnedMech(campaign, frameId);
	if (!mech) return 'Rig is unavailable.';
	const order = workOrderFor(campaign, frameId);
	if (order) return `In Engineering until day ${order.readyDay}.`;
	if (mech.integrity <= 0) return 'Disabled. Schedule repairs in Engineering.';
	if (!isFrameLoadout(rigFrameId(frameId), mech.loadout) || !isReserveLoadout(mech.loadout, mech.reserves, mech.build) || !loadedMounts(mech.loadout, mech.reserves, mech.build).some(usableMount)) return 'No usable weapons. Check the loadout in the Rig Bay.';
	return undefined;
};

export const canDeploy = function (campaign: Campaign, frameId: RigId = campaign.selectedFrame): boolean {
	return Boolean(campaign.active) && !campaign.deployed && campaign.day < MAX_DAY && !deploymentIssue(campaign, frameId);
};

export const liveComplement = function (campaign: Campaign): readonly OwnedTransport[] | undefined {
	const rigCount = campaign.lineup.filter(function (seat) { return seat.pilotId !== null; }).length;
	if (!campaign.liveTransportIds) return minimumTransportComplement(campaign.transports, rigCount);
	const hulls = getTransportsById(campaign.transports, campaign.liveTransportIds);
	if (hulls.length === campaign.liveTransportIds.length && hulls.length <= rigCount && new Set(campaign.liveTransportIds).size === hulls.length && transportSeats(hulls) >= rigCount) return hulls;
	return undefined;
};
const squadReady = function (campaign: Campaign): boolean {
	const player = campaign.lineup[0];
	return player?.pilotId === 'player' && validShipLineup(campaign.lineup, campaign)
		&& Boolean(player.frameId && canDeploy(campaign, player.frameId)) && campaign.lineup.slice(1).every(function ({ pilotId, frameId }) {
		return pilotId === null || Boolean(frameId && !deploymentIssue(campaign, frameId));
	});
};
export const canDeploySquad = function (campaign: Campaign): boolean {
	return squadReady(campaign) && Boolean(liveComplement(campaign)) && deploymentFee(campaign, campaign.lineup) <= campaign.credits;
};

export const assignPilot = function (campaign: Campaign, index: number, pilotId: PilotId | null): Campaign {
	const slot = campaign.lineup[index];
	if (campaign.deployed || !slot || index === 0 || pilotId === 'player' || slot.pilotId === pilotId) return campaign;
	if (pilotId && (!campaign.pilots.includes(pilotId) || campaign.lineup.some(function (entry) { return entry.pilotId === pilotId; }))) return campaign;
	return { ...campaign, lineup: campaign.lineup.map(function (entry, i) { return i === index ? { pilotId, frameId: pilotId ? entry.frameId : null } : entry; }) };
};

export const assignRig = function (campaign: Campaign, index: number, frameId: RigId | null): Campaign {
	const slot = campaign.lineup[index];
	if (campaign.deployed || !slot?.pilotId || slot.frameId === frameId) return campaign;
	if (frameId && (!getOwnedMech(campaign, frameId) || campaign.lineup.some(function (entry) { return entry.frameId === frameId; }))) return campaign;
	return { ...campaign, lineup: campaign.lineup.map(function (entry, i) { return i === index ? { ...entry, frameId } : entry; }) };
};

export const selectFrame = function (campaign: Campaign, frameId: RigId): Campaign {
	if (campaign.deployed || !getOwnedMech(campaign, frameId) || campaign.selectedFrame === frameId) return campaign;
	return { ...campaign, selectedFrame: frameId };
};
export const nextRigId = function (campaign: Campaign, frameId: FrameId): RigId {
	let serial = 1;
	const occupied = new Set([...campaign.fleet, ...(campaign.carriers ?? []).flatMap(function (carrier) { return carrier.fleet; })].map(function (rig) { return rig.frameId; }));
	while (occupied.has(serial === 1 ? frameId : `${frameId}#${serial}`)) serial++;
	return serial === 1 ? frameId : `${frameId}#${serial}`;
};
export const buyFrame = function (campaign: Campaign, frameId: FrameId): Campaign {
	const { pricePercent } = localCommerce(campaign);
	if (pricePercent === null || campaign.transit || campaign.deployed || campaign.events?.pending || campaign.fleet.length >= CARRIER_RIG_BERTHS || !getMarketFrames(campaign).some(function (frame) { return frame.id === frameId; })) return campaign;
	const offer = getFrameOffer(campaign, frameId, pricePercent);
	if (campaign.credits < offer.price) return campaign;
	const id = nextRigId(campaign, frameId);
	const mech: OwnedMech = { frameId: id, build: offer.build, integrity: offer.integrity, loadout: offer.loadout, reserves: offer.reserves };
	const inventory = includeLoadout(campaign.inventory, mech.loadout);
	if (!inventory) return campaign;
	return {
		...postLocalExpense(campaign, 'rigs', offer.price),
		marketSerial: { ...campaign.marketSerial, [frameId]: (campaign.marketSerial?.[frameId] ?? 0) + 1 },
		fleet: [...campaign.fleet, mech], inventory, selectedFrame: campaign.fleet.length ? campaign.selectedFrame : id,
	};
};
export const quoteTransportPurchase = function (campaign: Campaign, kind: TransportKind): { price: number; issue?: string } {
	const { faction, pricePercent } = localCommerce(campaign);
	const craft = TRANSPORTS[kind];
	const price = priceAtPercent(craft.price, pricePercent ?? 100);
	if (campaign.transit) return { price, issue: 'Dock at a planet to purchase a transport.' };
	if (faction && pricePercent === null) return { price, issue: `${getFaction(faction).name} refuses trade.` };
	if (campaign.deployed) return { price, issue: 'Finish the deployment before purchasing a transport.' };
	if (campaign.events?.pending) return { price, issue: 'Resolve the shipboard decision first.' };
	if (transportSeats(campaign.transports) + craft.seats > CARRIER_TRANSPORT_SEATS) return { price, issue: 'Insufficient transport bays.' };
	if (campaign.credits < price) return { price, issue: 'Insufficient funds.' };
	return { price };
};
export const buyTransport = function (campaign: Campaign, kind: TransportKind): Campaign {
	const { price, issue } = quoteTransportPurchase(campaign, kind);
	return issue ? campaign : addTransport(postLocalExpense(campaign, 'transports', price), kind);
};
export const addTransport = function (campaign: Campaign, kind: TransportKind): Campaign {
	const ids = new Set([...campaign.transports, ...(campaign.carriers ?? []).flatMap(function (carrier) { return carrier.transports; })].map(function (hull) { return hull.id; }));
	let serial = 1;
	while (ids.has(`transport-${serial}`)) serial++;
	return { ...campaign, transports: [...campaign.transports, { id: `transport-${serial}`, kind }] };
};
// Grant only missing chassis; existing equipment, damage and deployment stay intact.
export const unlockAllRigs = function (campaign: Campaign): Campaign {
	return PLAYABLE_FRAMES.reduce(function (company, frame) {
		if ([...company.fleet, ...(company.carriers ?? []).flatMap(function (carrier) { return carrier.fleet; })].some(function (rig) { return rigFrameId(rig.frameId) === frame.id; })) return company;
		const { build, loadout, reserves } = getFrameOffer(company, frame.id);
		const mech: OwnedMech = { frameId: frame.id, build, integrity: 100, loadout, reserves };
		const inventory = includeLoadout(company.inventory, mech.loadout);
		if (!inventory) return company;
		return {
			...company,
			fleet: [...company.fleet, mech], inventory, selectedFrame: company.fleet.length ? company.selectedFrame : mech.frameId,
		};
	}, campaign);
};
export const applyRigCheat = function (campaign: Campaign): Campaign {
	return unlockAllRigs({ ...campaign, credits: Math.min(MAX_CREDITS, campaign.credits + 1_000_000) });
};
export const buyWeapon = function (campaign: Campaign, weapon: WeaponId): Campaign {
	const { pricePercent } = localCommerce(campaign);
	if (pricePercent === null || campaign.transit || campaign.deployed || campaign.events?.pending || !getMarketWeapons(campaign).some(function (item) { return item.id === weapon; })) return campaign;
	const price = weaponOfferPrice(weapon, pricePercent, campaign);
	if (campaign.credits < price || campaign.inventory[weapon] >= MAX_INVENTORY) return campaign;
	return { ...postLocalExpense(campaign, 'equipment', price), inventory: { ...campaign.inventory, [weapon]: campaign.inventory[weapon] + 1 } };
};
export const buyWeaponForMount = function (campaign: Campaign, rig: RigId, draft: RefitDraft, slot: number, weapon: WeaponId): { campaign: Campaign; draft: RefitDraft } | undefined {
	if (!canEquipWeapon(rigFrameId(rig), slot, weapon) || availableMountWeapons(campaign, rig, draft.loadout, slot, weapon) > 0) return;
	const purchased = buyWeapon(campaign, weapon);
	if (purchased === campaign) return;
	const staged = stageMountWeapon(draft, slot, weapon);
	// A contextual purchase is only committed if its complete draft can use the new copy.
	if (!canRefit(purchased, rig, staged.loadout, staged.reserves)) return;
	return { campaign: purchased, draft: staged };
};

interface SaleQuote { price: number; issue?: string }
interface RigSaleQuote extends SaleQuote { intactValue: number; repairCost: number; extras: number; rate: number }
const saleQuote = function (campaign: Campaign, price: number): SaleQuote {
	if (campaign.transit) return { price, issue: 'Dock at a planet to sell equipment.' };
	const { faction, pricePercent } = localCommerce(campaign);
	if (faction && pricePercent === null) return { price, issue: `${getFaction(faction).name} refuses trade.` };
	if (campaign.deployed) return { price, issue: 'Finish the deployment before selling equipment.' };
	if (campaign.events?.pending) return { price, issue: 'Resolve the shipboard decision first.' };
	if (campaign.credits + price > MAX_CREDITS) return { price, issue: 'This sale would exceed the company credit limit.' };
	return { price };
};
export const buyEnhancement = function (campaign: Campaign, item: Enhancement): Campaign {
	if (campaign.deployed || campaign.transit || campaign.events?.pending || localCommerce(campaign).pricePercent === null) return campaign;
	const offer = getMarketEnhancements(campaign).find(function (entry) { return sameGear(entry.item, item); });
	if (!offer || campaign.credits < offer.price || (campaign.enhancements?.length ?? 0) >= MAX_INVENTORY) return campaign;
	return { ...postLocalExpense(campaign, 'equipment', offer.price), enhancements: [...(campaign.enhancements ?? []), offer.item] };
};
export const quoteEnhancementSale = function (campaign: Campaign, item: Enhancement) {
	return saleQuote(campaign, Math.floor(gearValue(item) / 2));
};
export const sellEnhancement = function (campaign: Campaign, item: Enhancement): Campaign {
	const spare = reserveGear(campaign.enhancements ?? [], [item]);
	const quote = quoteEnhancementSale(campaign, item);
	if (!spare || quote.issue) return campaign;
	return { ...postLocalRevenue(campaign, quote.price), enhancements: spare };
};
export const quoteWeaponSale = function (campaign: Campaign, weapon: WeaponId): SaleQuote {
	const quote = saleQuote(campaign, Math.floor(WEAPON_PRICES[weapon] / 2));
	if (quote.issue || availableWeapons(campaign, weapon) > 0) return quote;
	return { price: quote.price, issue: 'No spare copy in stores. Fitted and reserved weapons cannot be sold.' };
};
export const sellWeapon = function (campaign: Campaign, weapon: WeaponId): Campaign {
	const quote = quoteWeaponSale(campaign, weapon);
	if (quote.issue) return campaign;
	return { ...postLocalRevenue(campaign, quote.price), inventory: { ...campaign.inventory, [weapon]: campaign.inventory[weapon] - 1 } };
};
export const getRigSaleOffers = function (campaign: Campaign) {
	const ready = campaign.fleet.filter(function (rig) { return !deploymentIssue(campaign, rig.frameId); });
	const inWorkshop = new Set(campaign.workOrders.map(function (order) { return order.frameId; }));
	const quoteFor = function (rig: OwnedMech): RigSaleQuote {
		const frame = getFrame(rigFrameId(rig.frameId));
		const intactValue = tunedHull(frame.id, rig.build);
		const rate = RIG_BANDS[rig.build.rarity].resale;
		const extras = Math.floor(gearTotal(rig.build) / 2);
		const repairCost = hullRepairCost(frame.price, rig.integrity);
		const value = Math.floor(Math.max(0, intactValue - repairCost) * rate / 100) + extras;
		const quote = { ...saleQuote(campaign, value), intactValue, repairCost, extras, rate };
		if (quote.issue) return quote;
		if (inWorkshop.has(rig.frameId)) return { ...quote, issue: 'Finish or cancel this rig’s Engineering order first.' };
		if (!ready.length || ready.length === 1 && ready[0] === rig) return { ...quote, issue: 'Keep another deployment-ready rig in the fleet.' };
		return quote;
	};
	return campaign.fleet.map(function (rig) { return { rig, quote: quoteFor(rig) }; });
};
export const quoteRigSale = function (campaign: Campaign, id: RigId): RigSaleQuote | undefined {
	return getRigSaleOffers(campaign).find(function (offer) { return offer.rig.frameId === id; })?.quote;
};
export const sellRig = function (campaign: Campaign, id: RigId): Campaign {
	const quote = quoteRigSale(campaign, id);
	if (!quote || quote.issue) return campaign;
	const fleet = campaign.fleet.filter(function (rig) { return rig.frameId !== id; });
	const selectedFrame = campaign.selectedFrame === id
		? fleet.find(function (rig) { return !deploymentIssue(campaign, rig.frameId); })?.frameId
		: campaign.selectedFrame;
	if (!selectedFrame) return campaign;
	const releaseRig = function (lineup: readonly PilotAssignment[]) {
		return lineup.map(function (seat) { return seat.frameId === id ? { ...seat, frameId: null } : seat; });
	};
	// Inventory already includes fitted copies. Removing the hull releases its weapons to stores.
	return {
		...postLocalRevenue(campaign, quote.price), fleet, selectedFrame, lineup: releaseRig(campaign.lineup),
		...(campaign.preferredLineup ? { preferredLineup: releaseRig(campaign.preferredLineup) } : {}),
		...(campaign.operations ? { operations: campaign.operations.map(function (op) {
			const lostLead = op.leaderId && op.lineup.some(function (seat) { return seat.pilotId === op.leaderId && seat.frameId === id; });
			return { ...op, lineup: releaseRig(op.lineup), leaderId: lostLead ? undefined : op.leaderId };
		}) } : {}),
	};
};
type RepairQuote = { cost: number; days: number; readyDay: number } & (
	{ available: true; payment: RepairPayment } | { available: false; shortfall: number }
);
const hasInstalledWeapons = function ({ loadout }: Pick<OwnedMech, 'loadout'>): boolean {
	return loadout.some(function (weapon) { return weapon !== null; });
};
export const quoteRepair = function (campaign: Campaign, frameId: RigId, targetIntegrity = 100): RepairQuote | undefined {
	if (campaign.transit) return undefined;
	const mech = getOwnedMech(campaign, frameId);
	if (!mech || !isInteger(targetIntegrity, 1, 100) || targetIntegrity <= mech.integrity || workOrderFor(campaign, frameId)) return undefined;
	// The independent lender can arrange one armed wreck's recovery even
	// where the local yard is closed. Unloaded weapons can be refilled free.
	const recovery = mech.integrity === 0 && hasInstalledWeapons(mech) && canBorrow(campaign) && !campaign.fleet.some(function (rig) {
		const order = workOrderFor(campaign, rig.frameId);
		return order?.kind === 'repair' ? hasInstalledWeapons(rig) : rig.integrity > 0 && (
			hasInstalledWeapons(rig) || order?.kind === 'refit' && hasInstalledWeapons(order)
		);
	});
	const repairPercent = localCommerce(campaign).repairPercent ?? (recovery ? 100 : null);
	if (repairPercent === null) return undefined;
	const days = repairDays(mech.integrity, targetIntegrity);
	const readyDay = campaign.day + days;
	const chassisPrice = getFrame(rigFrameId(mech.frameId)).price;
	// Price the reduction in outstanding work so staged repairs sum to a full repair, including wreck recovery and rounding.
	const cost = priceAtPercent(hullRepairCost(chassisPrice, mech.integrity), repairPercent)
		- priceAtPercent(hullRepairCost(chassisPrice, targetIntegrity), repairPercent);
	const paid = Math.min(cost, spendableMaintenanceFunds(campaign, campaign.day), spendableMaintenanceFunds(campaign, readyDay));
	const shortfall = cost - paid;
	const launch = recovery && shortfall ? deploymentFee(campaign, [{ pilotId: 'player', frameId }]) : 0;
	return !campaign.deployed && readyDay < MAX_DAY && (shortfall === 0 || recovery)
		? { available: true, cost, days, readyDay, payment: { paid, deferred: shortfall, ...(launch ? { launch } : {}) } }
		: { available: false, cost, days, readyDay, shortfall };
};
export const queueRepair = function (campaign: Campaign, frameId: RigId, targetIntegrity = 100): Campaign {
	const quote = quoteRepair(campaign, frameId, targetIntegrity);
	if (!quote?.available) return campaign;
	return {
		...postLocalExpense(campaign, 'repairs', quote.payment.paid),
		workOrders: [...campaign.workOrders, { kind: 'repair', frameId, targetIntegrity, startedDay: campaign.day, readyDay: quote.readyDay, payment: { cost: quote.cost, ...quote.payment, ...(localShipFunds(campaign) ? { paidByShip: true as const } : {}) } }],
	};
};
export const setAmmunition = function (campaign: Campaign, frameId: RigId, reserves: readonly number[]): Campaign {
	const mech = getOwnedMech(campaign, frameId);
	if (campaign.deployed || !mech || workOrderFor(campaign, frameId) || !isReserveLoadout(mech.loadout, reserves, mech.build)
		|| reserves.every(function (rounds, slot) { return rounds === mech.reserves[slot]; })) return campaign;
	return { ...campaign, fleet: campaign.fleet.map(function (owned) { return owned.frameId === frameId ? { ...owned, reserves: [...reserves] } : owned; }) };
};
export const queueRefit = function (campaign: Campaign, frameId: RigId, loadout: Loadout, reserves?: readonly number[]): Campaign {
	const mech = getOwnedMech(campaign, frameId);
	if (!mech || !canRefit(campaign, frameId, loadout, reserves)) return campaign;
	const desired = reserves ?? refitReserves(mech, loadout);
	const days = refitDays(mech.loadout, loadout);
	if (days === 0) return setAmmunition(campaign, frameId, desired);
	return { ...campaign, workOrders: [...campaign.workOrders, { kind: 'refit', frameId, startedDay: campaign.day, readyDay: campaign.day + days, loadout: [...loadout], reserves: [...desired] }] };
};
export const queueWorkshop = function (campaign: Campaign, frameId: RigId, plan: WorkshopPlan): Campaign {
	const mech = getOwnedMech(campaign, frameId);
	if (!mech || campaign.transit || campaign.deployed || campaign.events?.pending || workOrderFor(campaign, frameId)) return campaign;
	const quote = quoteWorkshop(mech, plan);
	if (!quote?.days || campaign.credits < quote.cost || campaign.day + quote.days >= MAX_DAY) return campaign;
	const enhancements = reserveGear(campaign.enhancements ?? [], plan.install);
	if (!enhancements) return campaign;
	return {
		...postLocalExpense(campaign, 'repairs', quote.cost), enhancements,
		workOrders: [...campaign.workOrders, { kind: 'workshop', frameId, startedDay: campaign.day, readyDay: campaign.day + quote.days, plan: structuredClone(plan), cost: quote.cost }],
	};
};
export const cancelWorkOrder = function (campaign: Campaign, frameId: RigId): Campaign {
	const order = workOrderFor(campaign, frameId);
	if (campaign.deployed || !order) return campaign;
	if (order.kind === 'workshop') return {
		...postLocalExpense(campaign, 'repairs', -order.cost),
		enhancements: [...(campaign.enhancements ?? []), ...order.plan.install],
		workOrders: campaign.workOrders.filter(function (entry) { return entry !== order; }),
	};
	const refund = order.kind === 'repair' ? order.payment.paid : 0;
	const refunded = order.kind === 'repair' && !order.payment.paidByShip ? refundLegacyRepair(campaign, refund) : postLocalExpense(campaign, 'repairs', -refund);
	return { ...refunded, workOrders: campaign.workOrders.filter(function (order) { return order.frameId !== frameId; }) };
};
const completeShipWork = function (hold: Pick<CompanyState, 'fleet' | 'workOrders' | 'enhancements'>, day: number) {
	const released: Enhancement[] = [];
	const fleet = hold.fleet.map(function (mech) {
		const order = hold.workOrders.find(function (order) { return order.frameId === mech.frameId; });
		if (!order || order.readyDay > day) return mech;
		if (order.kind === 'workshop') {
			const quote = quoteWorkshop(mech, order.plan);
			if (!quote) throw new Error('Invalid workshop order');
			released.push(...quote.released);
			return { ...mech, build: quote.target, reserves: quote.reserves };
		}
		return order.kind === 'repair' ? { ...mech, integrity: order.targetIntegrity } : { ...mech, loadout: [...order.loadout], reserves: [...order.reserves] };
	});
	const stores = released.length > 0 ? { enhancements: [...(hold.enhancements ?? []), ...released] } : {};
	return { fleet, stores, workOrders: hold.workOrders.filter(function (order) { return order.readyDay > day; }) };
};

export const forecastCalendar = function (campaign: Campaign, days: number): Campaign {
	if (campaign.events?.pending || campaign.deployed || !isInteger(days, 1, MAX_DAY) || campaign.day + days > MAX_DAY - Number(Boolean(campaign.active))) return campaign;
	// Close and reopen each operating period at its real boundary in a multi-day quote.
	if (days > 1) {
		let result = campaign;
		for (let i = 0; i < days; i++) result = forecastCalendar(result, 1);
		return result;
	}
	const day = campaign.day + days;
	const months = upkeepMonth(day) - upkeepMonth(campaign.day);
	const home = completeShipWork(campaign, day);
	const recovery = campaign.workOrders.find(function (order) { return order.kind === 'repair' && order.payment.deferred && order.readyDay <= day; });
	const payment = recovery?.kind === 'repair' ? recovery.payment : undefined;
	const launch = payment?.launch ?? 0;
	const carriers = campaign.carriers?.map(function (ship) {
		const work = completeShipWork(ship, day);
		let account = ship.account ?? newShipAccount(campaign.day);
		if (months) {
			const bill = monthlyUpkeepBreakdown(ship);
			account = recordShipExpense(account, 'payroll', months * bill.payroll);
			account = recordShipExpense(account, 'rigUpkeep', months * bill.rigs);
			account = recordShipExpense(account, 'transportUpkeep', months * bill.transports);
		}
		return { ...ship, account, ...work.stores, fleet: work.fleet, workOrders: work.workOrders };
	});
	const due = months * monthlyUpkeep(campaign) + (campaign.upkeepOwed ?? 0);
	const paid = due ? Math.min(spendableMaintenanceFunds(campaign, day), due) : 0;
	const infestation = advanceInfestation(campaign, day);
	return closeFleetAccounts(refreshContractBoards({ ...campaign, day, ...(infestation ? { infestation } : {}), universe: advanceFronts(campaign, day), ...home.stores, fleet: home.fleet, workOrders: home.workOrders, ...(carriers ? { carriers } : {}),
		...(payment ? { repairDebt: repairLoanTerms(payment).total, launchCredit: (campaign.launchCredit ?? 0) + launch } : {}),
		...(due ? { credits: campaign.credits - paid, upkeepOwed: Math.min(MAX_CREDITS, due - paid) } : {}) }));
};
const advanceCalendar = function (campaign: Campaign, days: number): Campaign {
	const advanced = forecastCalendar(campaign, days);
	if (advanced === campaign) return campaign;
	// Refresh market stock once on arrival, before rechecking a named
	// posting. Contract settlement may already have refreshed the same day.
	const arriving = advanced.day === campaign.day + 1 && (campaign.transit?.remainingDays === 1
		|| campaign.carriers?.some(function (ship) { return ship.transit?.remainingDays === 1; }));
	const arrival = arriving && !advanced.active && advanced.universe.boardDay !== advanced.day ? {
		...advanced, boardRevision: advanced.boardRevision + 1, boardReputation: { ...advanced.reputation },
		universe: { ...advanced.universe, boardVersion: 2 as const, boardDay: advanced.day },
	} : advanced;
	const landed = progressFleetTravel(campaign, arrival);
	const stocked = arriving ? (landed.carriers ?? []).reduce(function (state, ship) {
		return ensureContractBoard(state, ship.planetId);
	}, ensureContractBoard(landed, landed.planetId)) : landed;
	return scheduleCompanyEvent(campaign.day, arriving ? reserveReplacement(stocked) : stocked);
};
export const advanceCalendarDay = function (campaign: Campaign): Campaign { return advanceCalendar(campaign, 1); };
export const advanceDays = function (campaign: Campaign, days: number): Campaign {
	if (campaign.fleetOrders || campaign.transit || campaign.carriers?.length) return advanceFleetDays(campaign, days);
	return advanceCalendar(campaign, days);
};
export const beginDeployment = function (campaign: Campaign): Campaign {
	const frameId = campaign.lineup[0]?.frameId;
	if (!frameId || !squadReady(campaign)) return campaign;
	const snapshot = function (mech: OwnedMech): DeployedRig { return { frameId: mech.frameId, integrity: mech.integrity, startingIntegrity: mech.integrity }; };
	const mech = getOwnedMech(campaign, frameId);
	const transports = liveComplement(campaign);
	if (!mech || !transports) return campaign;
	const { due, prepaid } = deploymentPayment(campaign, campaign.lineup);
	if (due > campaign.credits) return campaign;
	const wing = campaign.lineup.slice(1).flatMap(function (slot): DeployedPilot[] {
		const rig = slot.frameId ? getOwnedMech(campaign, slot.frameId) : undefined;
		return rig && slot.pilotId ? [{ ...snapshot(rig), pilotId: slot.pilotId }] : [];
	});
	return { ...postLocalExpense(campaign, 'deployment', due),
		...(prepaid ? { launchCredit: (campaign.launchCredit ?? 0) - prepaid } : {}),
		liveTransportIds: transports.map(function (hull) { return hull.id; }), deployed: { ...snapshot(mech), coolantCharges: Number(rigStats(mech.build).coolant > 0), wing } };
};

/** A restart uses the condition at launch. */
export const rewindDeployment = function (campaign: Campaign): Campaign {
	const deployed = campaign.deployed;
	if (!deployed) return campaign;
	const coolantCharges = Number(rigStats(getOwnedMech(campaign, deployed.frameId)?.build).coolant > 0);
	if (deployed.integrity === deployed.startingIntegrity && deployed.coolantCharges === coolantCharges
		&& deployed.wing.every(function (rig) { return rig.integrity === rig.startingIntegrity; })) return campaign;
	const restore = function <T extends DeployedRig>(rig: T): T { return { ...rig, integrity: rig.startingIntegrity }; };
	const next = { ...restore(deployed), coolantCharges, wing: deployed.wing.map(restore) };
	const condition = new Map([next, ...next.wing].map(function (rig) { return [rig.frameId, rig.integrity] as const; }));
	return {
		...campaign, deployed: next,
		fleet: campaign.fleet.map(function (mech) {
			const integrity = condition.get(mech.frameId);
			return integrity === undefined || integrity === mech.integrity ? mech : { ...mech, integrity };
		}),
	};
};
export const checkpointDeployment = function (campaign: Campaign, integrity: number, coolantCharges: number, wing: readonly { frameId: RigId; hp: number; build?: RigBuild | undefined }[] = [], playerBuild?: RigBuild): Campaign {
	const deployed = campaign.deployed;
	if (!deployed || !Number.isFinite(integrity) || !isInteger(coolantCharges, 0, 2)) return campaign;
	const remainingIntegrity = Math.min(deployed.integrity, Math.max(0, integrity));
	const remainingCoolant = Math.min(deployed.coolantCharges, coolantCharges);
	const remainingWing = deployed.wing.map(function (rig) {
		const hp = wing.find(function (sample) { return sample.frameId === rig.frameId; })?.hp;
		const remaining = hp === undefined || !Number.isFinite(hp) ? rig.integrity : Math.min(rig.integrity, Math.max(0, hp));
		return remaining === rig.integrity ? rig : { ...rig, integrity: remaining };
	});
	if (remainingIntegrity === deployed.integrity && remainingCoolant === deployed.coolantCharges && remainingWing.every(function (rig, index) { return rig === deployed.wing[index]; })) return campaign;
	const next = { ...deployed, integrity: remainingIntegrity, coolantCharges: remainingCoolant, wing: remainingWing };
	return {
		...campaign, deployed: next,
		fleet: campaign.fleet.map(function (mech) {
			const rig = mech.frameId === next.frameId ? next : remainingWing.find(function (member) { return member.frameId === mech.frameId; });
			if (!rig || rig.integrity === mech.integrity) return mech;
			// The rescue yard covers all new damage. On other sorties, only
			// installed items can change condition, never capacity or tuning.
			const sample = rig === next ? playerBuild : wing.find(function (member) { return member.frameId === mech.frameId; })?.build;
			if (!sample || sample === mech.build || campaign.active?.id === MERIDIAN_RESCUE) return { ...mech, integrity: rig.integrity };
			const equipment = mech.build.equipment.map(function (item, index) {
				const hit = sample.equipment[index];
				return hit && hit.kind === item.kind && hit.quality === item.quality
					&& (hit.condition === 'destroyed' || item.condition === 'functional') ? hit : item;
			});
			const build = { ...mech.build, equipment };
			const reserves = mech.reserves.map(function (rounds, slot) {
				const weapon = mech.loadout[slot];
				return weapon ? Math.min(rounds, reserveCapacity(weapon, build)) : 0;
			});
			return { ...mech, integrity: rig.integrity, build, reserves };
		}),
	};
};

const parseSavedEquipment = function (rig: RigId, build: RigBuild, value: Record<string, unknown>): RefitDraft | undefined {
	const loadout = value['loadout'], reserves = value['reserves'];
	if (!isFrameLoadout(rigFrameId(rig), loadout) || !isReserveLoadout(loadout, reserves, build)) return undefined;
	return { loadout, reserves };
};
const parseOwnedMech = function (value: unknown): OwnedMech | undefined {
	if (!isObject(value) || !isRigId(value['frameId']) || !isIntegrity(value['integrity']) || !isRigBuild(value['build'])) return undefined;
	const equipment = parseSavedEquipment(value['frameId'], value['build'], value);
	return equipment && { frameId: value['frameId'], build: value['build'], integrity: value['integrity'], ...equipment };
};
const parseWorkOrder = function (value: unknown, fleet: readonly OwnedMech[]): WorkOrder | undefined {
	if (!isObject(value) || !isRigId(value['frameId']) || !isInteger(value['startedDay'], 1, MAX_DAY) || !isInteger(value['readyDay'], 2, MAX_DAY - 1)
		|| value['readyDay'] <= value['startedDay']) return undefined;
	const dates = { frameId: value['frameId'], startedDay: value['startedDay'], readyDay: value['readyDay'] };
	const mech = fleet.find(function (entry) { return entry.frameId === dates.frameId; });
	if (!mech) return undefined;
	if (value['kind'] === 'refit') {
		const equipment = parseSavedEquipment(dates.frameId, mech.build, value);
		return equipment && { ...dates, kind: 'refit', ...equipment };
	}
	if (value['kind'] === 'workshop') {
		const plan = value['plan'];
		if (!isWorkshopPlan(plan)) return undefined;
		const quote = quoteWorkshop(mech, plan);
		if (!quote || quote.cost !== value['cost'] || dates.startedDay + quote.days !== dates.readyDay) return undefined;
		return { ...dates, kind: 'workshop', plan, cost: quote.cost };
	}
	if (value['kind'] !== 'repair') return undefined;
	const targetIntegrity = value['targetIntegrity'];
	if (!isInteger(targetIntegrity, 1, 100)) return undefined;
	const order = { ...dates, kind: 'repair' as const, targetIntegrity };
	const payment = value['payment'];
	if (!isObject(payment) || !isInteger(payment['cost'], targetIntegrity === 100 ? 1 : 0, MAX_CREDITS) || !isInteger(payment['paid'], 0, payment['cost'])
		|| !isInteger(payment['deferred'], 0, payment['cost']) || payment['paid'] + payment['deferred'] !== payment['cost']) return undefined;
	if (payment['paidByShip'] !== undefined && (payment['paidByShip'] !== true || payment['deferred'] !== 0)) return undefined;
	const launch = payment['launch'];
	if (launch !== undefined && (!payment['deferred'] || !isInteger(launch, 1, equippedQuote([mech]).fee))) return undefined;
	if (payment['deferred'] && (mech.integrity > 0 || !hasInstalledWeapons(mech) || loanTerms(payment['deferred'] + (launch ?? 0)).total > MAX_CREDITS)) return undefined;
	return { ...order, payment: { cost: payment['cost'], paid: payment['paid'], deferred: payment['deferred'], ...(launch ? { launch } : {}), ...(payment['paidByShip'] ? { paidByShip: true } : {}) } };
};
const isDeployedRig = function (value: Record<string, unknown>): boolean {
	return isRigId(value['frameId']) && isIntegrity(value['integrity']) && isIntegrity(value['startingIntegrity']) && value['startingIntegrity'] > 0 && value['startingIntegrity'] >= value['integrity'];
};
const isDeployedPilot = function (value: unknown): value is DeployedPilot {
	return isObject(value) && isPilotId(value['pilotId']) && isDeployedRig(value);
};
export const isSortieSquad = function (value: unknown): value is readonly DeployedPilot[] {
	return Array.isArray(value) && value.length >= 1 && value.length <= SQUAD_SIZE && value.every(isDeployedPilot)
		&& new Set(value.map(function (pilot) { return pilot.pilotId; })).size === value.length
		&& new Set(value.map(function (pilot) { return pilot.frameId; })).size === value.length;
};
export const isDeployedSquad = function (value: unknown): value is readonly DeployedPilot[] {
	return isSortieSquad(value) && value[0]?.pilotId === 'player';
};
const isDeployment = function (value: unknown): value is Deployment {
	return isObject(value) && isDeployedRig(value) && isInteger(value['coolantCharges'], 0, 1)
		&& Array.isArray(value['wing']) && value['wing'].length < SQUAD_SIZE && isDeployedSquad([{ ...value, pilotId: 'player' }, ...value['wing']]);
};
export const isAssignment = function (value: unknown): value is PilotAssignment {
	return isObject(value) && (value['pilotId'] === null || isPilotId(value['pilotId']))
		&& (value['frameId'] === null || value['pilotId'] !== null && isRigId(value['frameId']));
};
const isInventory = function (value: unknown): value is Record<WeaponId, number> {
	return isObject(value) && WEAPONS.every(function (weapon) { return isInteger(value[weapon.id], 0, MAX_INVENTORY); });
};
// Validate the whole ownership transaction, not just individual shapes. An
// edited/corrupt save must not equip or reserve more copies than were owned.
export type ShipHoldings = Pick<CompanyState, 'enhancements' | 'fleet' | 'pilots' | 'inventory' | 'transports' | 'workOrders'>;
export const parseHoldings = function (value: Record<string, unknown>, day: number, borrowed?: RigId): ShipHoldings | undefined {
	const savedFleet = value['fleet'], pilots = value['pilots'], inventory = value['inventory'], savedOrders = value['workOrders'], transports = value['transports'];
	if (!Array.isArray(savedFleet)
		|| !Array.isArray(pilots) || !pilots.every(isPilotId) || new Set(pilots).size !== pilots.length
		|| !Array.isArray(transports) || !transports.every(isOwnedTransport) || new Set(transports.map(function (hull) { return hull.id; })).size !== transports.length
		|| !isInventory(inventory) || !Array.isArray(savedOrders) || savedOrders.length > savedFleet.length) return undefined;
	const fleet = Array.from(savedFleet, parseOwnedMech);
	if (!fleet.every(function (rig) { return rig !== undefined; }) || new Set(fleet.map(function (rig) { return rig.frameId; })).size !== fleet.length) return undefined;
	const enhancements = value['enhancements'];
	if (enhancements !== undefined && (!Array.isArray(enhancements) || !enhancements.every(isEnhancement)
		|| enhancements.some(function (item) { return item.condition === 'destroyed'; }))) return undefined;
	const workOrders = savedOrders.map(function (order: unknown) { return parseWorkOrder(order, fleet); });
	if (!workOrders.every(function (order) { return order !== undefined; })
		|| new Set(workOrders.map(function (order) { return order.frameId; })).size !== workOrders.length) return undefined;
	const holdings: ShipHoldings = {
		fleet, ...(enhancements ? { enhancements } : {}), inventory: { ...inventory }, pilots: [...pilots], transports: [...transports], workOrders,
	};
	if (WEAPONS.some(function (weapon) { return availableWeapons(holdings, weapon.id, borrowed) < 0; })) return undefined;
	if (workOrders.some(function (order) {
		const mech = fleet.find(function (rig) { return rig.frameId === order.frameId; });
		if (!mech || order.startedDay > day || order.readyDay <= day) return true;
		if (order.kind === 'workshop') return false;
		const duration = order.kind === 'repair' ? repairDays(mech.integrity, order.targetIntegrity) : refitDays(mech.loadout, order.loadout);
		return duration === 0 || order.readyDay !== order.startedDay + duration;
	})) return undefined;
	return holdings;
};
export const validShipLineup = function (lineup: unknown, holdings: ShipHoldings): lineup is readonly PilotAssignment[] {
	if (!Array.isArray(lineup) || lineup.length !== SQUAD_SIZE || !lineup.every(isAssignment)) return false;
	const pilots = lineup.flatMap(function (slot) { return slot.pilotId ?? []; });
	const rigs = lineup.flatMap(function (slot) { return slot.frameId ?? []; });
	return new Set(pilots).size === pilots.length && pilots.every(function (id) { return holdings.pilots.includes(id); })
		&& new Set(rigs).size === rigs.length && rigs.every(function (id) { return holdings.fleet.some(function (rig) { return rig.frameId === id; }); });
};
export const parseCompany = function (value: Record<string, unknown>, day: number, active: boolean): CompanyState | undefined {
	// A sponsored rig carries the lender’s weapons. The campaign parser
	// separately verifies its stock package and solo deployment.
	const deal = value['sponsorship'];
	const borrowed = active && isObject(deal) && (deal['kind'] === 'full' || deal['kind'] === 'loaner') && isRigId(deal['rig']) ? deal['rig'] : undefined;
	const holdings = parseHoldings(value, day, borrowed);
	const marketSerial: Partial<Record<FrameId, number>> = {};
	if (value['marketSerial'] !== undefined) {
		if (!isObject(value['marketSerial'])) return undefined;
		for (const [frame, serial] of Object.entries(value['marketSerial'])) {
			if (!isFrameId(frame) || !isInteger(serial, 1, Number.MAX_SAFE_INTEGER)) return undefined;
			marketSerial[frame] = serial;
		}
	}
	const selectedFrame = value['selectedFrame'], deployed = value['deployed'], lineup = value['lineup'];
	if (!holdings || !holdings.pilots.includes('player') || !validShipLineup(lineup, holdings) || lineup[0]?.pilotId !== 'player'
		|| !isRigId(selectedFrame) || deployed !== undefined && !isDeployment(deployed)) return undefined;
	const financed = holdings.workOrders.filter(function (order) { return order.kind === 'repair' && order.payment.deferred; });
	if (financed.length > 1 || financed.length && value['repairDebt']) return undefined;
	const company: CompanyState = { ...holdings, ...(value['marketSerial'] ? { marketSerial } : {}), selectedFrame, deployed, lineup };
	if (company.fleet.length ? !getOwnedMech(company, selectedFrame) : !Array.isArray(value['carriers']) || !value['carriers'].length) return undefined;
	if (deployed) {
		const members = lineup.filter(function (slot) { return slot.pilotId !== null; });
		const deployedPilots = [{ ...deployed, pilotId: 'player' }, ...deployed.wing];
		if (!active || deployed.coolantCharges && !rigStats(getOwnedMech(company, deployed.frameId)?.build).coolant || members.length !== deployedPilots.length || !deployedPilots.every(function (member, index) {
			const mech = getOwnedMech(company, member.frameId);
			return members[index]?.pilotId === member.pilotId && members[index]?.frameId === member.frameId && mech?.integrity === member.integrity
				&& loadedMounts(mech.loadout, mech.reserves, mech.build).some(usableMount) && !workOrderFor(company, member.frameId);
		})) return undefined;
	}
	return company;
};

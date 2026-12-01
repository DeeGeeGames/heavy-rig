import { isRigId, rigFrameId, type RigId } from './rigs';
import { BARE_HULL_VALUES, hullRepairCost, WEAPON_PRICES } from './equipment-prices';
export { WEAPON_PRICES } from './equipment-prices';
import { getFrameOffer, getMarketFrames, getMarketWeapons, getRigEquipment, weaponOfferPrice } from './market';
import { localCommerce, priceAtPercent } from './faction-standing';
import { WEAPONS, createWeaponRecord, getWeapon, type WeaponId } from './arsenal';
import { getContracts, getFaction, getTransmission, MAX_CREDITS, meetsContractTerms, refreshContractBoards, type Campaign } from './campaign';
import { bareChassisMass, getFrame, PLAYABLE_FRAMES, type FrameId } from './frames';
import { canEquipWeapon, stockPackage, isFrameLoadout } from './hardpoints';
import { defaultReserves, isReserveLoadout, loadedMounts, usableMount } from './combat-resources';
import { isPilotId, SQUAD_SIZE, type PilotAssignment, type PilotId } from './pilots';
import { getJumpRoute, getSystemIntel, PLANETS } from './universe';
import { scheduleCompanyEvent } from './company-events';
import { CARRIER_RIG_BERTHS, CARRIER_TRANSPORT_SEATS, getTransportsById, isOwnedTransport, minimumTransportComplement, starterTransports, transportSeats, TRANSPORT_MONTHLY_UPKEEP, TRANSPORTS, type OwnedTransport, type TransportKind } from './transports';

export type Loadout = readonly (WeaponId | null)[];
export interface OwnedMech {
	frameId: RigId;
	integrity: number;
	loadout: Loadout;
	reserves: readonly number[];
}
export type RefitDraft = Pick<OwnedMech, 'loadout' | 'reserves'>;
interface WorkOrderDates { frameId: RigId; startedDay: number; readyDay: number }
interface RepairPayment { paid: number; deferred: number }
export type WorkOrder = (WorkOrderDates & { kind: 'repair'; targetIntegrity: number; payment?: RepairPayment & { cost: number } }) | (WorkOrderDates & { kind: 'refit'; loadout: Loadout; reserves: readonly number[] });
export interface DeployedRig { frameId: RigId; integrity: number; startingIntegrity: number }
export interface DeployedPilot extends DeployedRig { pilotId: PilotId }
export interface Deployment extends DeployedRig { coolantCharges: number; wing: readonly DeployedPilot[] }
export interface CompanyState {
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
export const monthlyUpkeepBreakdown = function ({ fleet, pilots, transports }: CompanyState) {
	const tons = fleet.reduce(function (total, mech) { return total + bareChassisMass(rigFrameId(mech.frameId)); }, 0);
	const rigs = MECH_MONTHLY_UPKEEP_PER_TON * tons;
	const payroll = PILOT_MONTHLY_UPKEEP * pilots.filter(function (id) { return id !== 'player'; }).length;
	const hulls = transports.length * TRANSPORT_MONTHLY_UPKEEP;
	return { rigs, payroll, transports: hulls, total: rigs + payroll + hulls };
};
export const monthlyUpkeep = function (company: CompanyState): number { return monthlyUpkeepBreakdown(company).total; };
export const newUpkeepDue = function (company: Campaign, days: number): number {
	const months = upkeepMonth(company.day + days) - upkeepMonth(company.day);
	return months > 0 ? months * monthlyUpkeep(company) : 0;
};

export const spendableMaintenanceFunds = function (campaign: Campaign, day: number): number {
	const { credits, planetId } = campaign;
	const offers = getTransmission(campaign)?.offers ?? [];
	const hasWork = function (system: Campaign, id: Campaign['planetId']) {
		return system.contractBoards ? getContracts(system, id).some(function (contract) { return meetsContractTerms(system, contract); })
			: getSystemIntel(system, id).conflict;
	};
	if (campaign.universe.boardVersion === 1 || hasWork({ ...campaign, day }, planetId)
		|| offers.some(function ({ contract }) { return contract.planetId === planetId; })) return credits;
	// A cheap jump to another quiet system is not a route back to paying work.
	const arrival = { ...campaign, day: day + 1 };
	let cheapestExit = Infinity;
	let cheapestWork = Infinity;
	for (const { id } of PLANETS) {
		if (id === planetId) continue;
		const fare = getJumpRoute(planetId, id).fare;
		cheapestExit = Math.min(cheapestExit, fare);
		if (fare < cheapestWork && (hasWork(arrival, id) || offers.some(function ({ contract }) { return contract.planetId === id; }))) cheapestWork = fare;
	}
	const reserve = credits >= cheapestWork ? cheapestWork : credits >= cheapestExit ? cheapestExit : 0;
	return credits - reserve;
};

const MAX_INVENTORY = 1000;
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

const includeLoadout = function (inventory: Readonly<Record<WeaponId, number>>, loadout: Loadout): Record<WeaponId, number> | undefined {
	const next = { ...inventory };
	for (const weapon of loadout) {
		if (weapon === null) continue;
		if (next[weapon] >= MAX_INVENTORY) return undefined;
		next[weapon]++;
	}
	return next;
};
export const createCompany = function (frame: FrameId = 'kestrel'): CompanyState {
	const mech: OwnedMech = { frameId: frame, integrity: 100, ...stockPackage(frame) };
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
export const workOrderFor = function (campaign: CompanyState, frameId: RigId): WorkOrder | undefined {
	return campaign.workOrders.find(function (order) { return order.frameId === frameId; });
};
// Inventory counts every copy, including fitted and reserved hardware. A refit
// holds both outgoing and incoming weapons until it completes or is cancelled.
export const availableWeapons = function (campaign: CompanyState, weapon: WeaponId, frameId?: RigId): number {
	const reserved = campaign.fleet.reduce(function (total, mech) {
		if (mech.frameId === frameId) return total;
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
	if (!isReserveLoadout(target, desired)) return false;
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
	if (!isFrameLoadout(rigFrameId(frameId), mech.loadout) || !isReserveLoadout(mech.loadout, mech.reserves) || !loadedMounts(mech.loadout, mech.reserves).some(usableMount)) return 'No usable weapons. Check the loadout in the Rig Bay.';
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
	return Boolean(player?.frameId && canDeploy(campaign, player.frameId)) && campaign.lineup.slice(1).every(function ({ pilotId, frameId }) {
		return pilotId === null || Boolean(frameId && !deploymentIssue(campaign, frameId));
	});
};
export const canDeploySquad = function (campaign: Campaign): boolean { return squadReady(campaign) && Boolean(liveComplement(campaign)); };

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
export const buyFrame = function (campaign: Campaign, frameId: FrameId): Campaign {
	const { pricePercent } = localCommerce(campaign);
	if (pricePercent === null || campaign.deployed || campaign.fleet.length >= CARRIER_RIG_BERTHS || !getMarketFrames(campaign).some(function (frame) { return frame.id === frameId; })) return campaign;
	const offer = getFrameOffer(campaign, frameId, pricePercent);
	if (campaign.credits < offer.price) return campaign;
	let serial = 1;
	while (getOwnedMech(campaign, serial === 1 ? frameId : `${frameId}#${serial}`)) serial++;
	const id: RigId = serial === 1 ? frameId : `${frameId}#${serial}`;
	const mech: OwnedMech = { frameId: id, integrity: offer.integrity, loadout: offer.loadout, reserves: offer.reserves };
	const inventory = includeLoadout(campaign.inventory, mech.loadout);
	if (!inventory) return campaign;
	return {
		...campaign, credits: campaign.credits - offer.price,
		fleet: [...campaign.fleet, mech], inventory,
	};
};
export const quoteTransportPurchase = function (campaign: Campaign, kind: TransportKind): { price: number; issue?: string } {
	const { faction, pricePercent } = localCommerce(campaign);
	const craft = TRANSPORTS[kind];
	const price = priceAtPercent(craft.price, pricePercent ?? 100);
	if (faction && pricePercent === null) return { price, issue: `${getFaction(faction).name} refuses trade.` };
	if (campaign.deployed) return { price, issue: 'Finish the deployment before purchasing a transport.' };
	if (campaign.events?.pending) return { price, issue: 'Resolve the shipboard decision first.' };
	if (transportSeats(campaign.transports) + craft.seats > CARRIER_TRANSPORT_SEATS) return { price, issue: 'Insufficient transport bays.' };
	if (campaign.credits < price) return { price, issue: 'Insufficient funds.' };
	return { price };
};
export const buyTransport = function (campaign: Campaign, kind: TransportKind): Campaign {
	const { price, issue } = quoteTransportPurchase(campaign, kind);
	if (issue) return campaign;
	const ids = new Set(campaign.transports.map(function (hull) { return hull.id; }));
	let serial = 1;
	while (ids.has(`transport-${serial}`)) serial++;
	return { ...campaign, credits: campaign.credits - price, transports: [...campaign.transports, { id: `transport-${serial}`, kind }] };
};
// Grant only missing chassis; existing equipment, damage and deployment stay intact.
export const unlockAllRigs = function (campaign: Campaign): Campaign {
	return PLAYABLE_FRAMES.reduce(function (company, frame) {
		if (company.fleet.some(function (rig) { return rigFrameId(rig.frameId) === frame.id; })) return company;
		const mech: OwnedMech = { frameId: frame.id, integrity: 100, ...getRigEquipment(company, frame.id) };
		const inventory = includeLoadout(company.inventory, mech.loadout);
		if (!inventory) return company;
		return {
			...company,
			fleet: [...company.fleet, mech], inventory,
		};
	}, campaign);
};
export const applyRigCheat = function (campaign: Campaign): Campaign {
	return unlockAllRigs({ ...campaign, credits: Math.min(MAX_CREDITS, campaign.credits + 1_000_000) });
};
export const buyWeapon = function (campaign: Campaign, weapon: WeaponId): Campaign {
	const { pricePercent } = localCommerce(campaign);
	if (pricePercent === null || campaign.deployed || !getMarketWeapons(campaign).some(function (item) { return item.id === weapon; })) return campaign;
	const price = weaponOfferPrice(weapon, pricePercent);
	if (campaign.credits < price || campaign.inventory[weapon] >= MAX_INVENTORY) return campaign;
	return { ...campaign, credits: campaign.credits - price, inventory: { ...campaign.inventory, [weapon]: campaign.inventory[weapon] + 1 } };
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
interface RigSaleQuote extends SaleQuote { intactValue: number; repairCost: number }
const saleQuote = function (campaign: Campaign, value: number): SaleQuote {
	const price = Math.floor(Math.max(0, value) / 2);
	const { faction, pricePercent } = localCommerce(campaign);
	if (faction && pricePercent === null) return { price, issue: `${getFaction(faction).name} refuses trade.` };
	if (campaign.deployed) return { price, issue: 'Finish the deployment before selling equipment.' };
	if (campaign.events?.pending) return { price, issue: 'Resolve the shipboard decision first.' };
	if (campaign.credits + price > MAX_CREDITS) return { price, issue: 'This sale would exceed the company credit limit.' };
	return { price };
};
export const quoteWeaponSale = function (campaign: Campaign, weapon: WeaponId): SaleQuote {
	const quote = saleQuote(campaign, WEAPON_PRICES[weapon]);
	if (quote.issue || availableWeapons(campaign, weapon) > 0) return quote;
	return { price: quote.price, issue: 'No spare copy in stores. Fitted and reserved weapons cannot be sold.' };
};
export const sellWeapon = function (campaign: Campaign, weapon: WeaponId): Campaign {
	const quote = quoteWeaponSale(campaign, weapon);
	if (quote.issue) return campaign;
	return { ...campaign, credits: campaign.credits + quote.price, inventory: { ...campaign.inventory, [weapon]: campaign.inventory[weapon] - 1 } };
};
export const getRigSaleOffers = function (campaign: Campaign) {
	const ready = campaign.fleet.filter(function (rig) { return !deploymentIssue(campaign, rig.frameId); });
	const inWorkshop = new Set(campaign.workOrders.map(function (order) { return order.frameId; }));
	const quoteFor = function (rig: OwnedMech): RigSaleQuote {
		const frame = getFrame(rigFrameId(rig.frameId));
		const intactValue = BARE_HULL_VALUES[frame.id];
		const repairCost = hullRepairCost(frame.price, rig.integrity);
		const quote = { ...saleQuote(campaign, intactValue - repairCost), intactValue, repairCost };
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
		...campaign, credits: campaign.credits + quote.price, fleet, selectedFrame, lineup: releaseRig(campaign.lineup),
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
	const mech = getOwnedMech(campaign, frameId);
	if (!mech || !isInteger(targetIntegrity, 1, 100) || targetIntegrity <= mech.integrity || workOrderFor(campaign, frameId)) return undefined;
	const { pricePercent } = localCommerce(campaign);
	if (pricePercent === null) return undefined;
	const days = repairDays(mech.integrity, targetIntegrity);
	const readyDay = campaign.day + days;
	const chassisPrice = getFrame(rigFrameId(mech.frameId)).price;
	// Price the reduction in outstanding work so staged repairs sum to a full repair, including wreck recovery and rounding.
	const cost = priceAtPercent(hullRepairCost(chassisPrice, mech.integrity), pricePercent)
		- priceAtPercent(hullRepairCost(chassisPrice, targetIntegrity), pricePercent);
	const paid = Math.min(cost, spendableMaintenanceFunds(campaign, campaign.day), spendableMaintenanceFunds(campaign, readyDay));
	const shortfall = cost - paid;
	// A single recovery order can restore an armed rig when nothing else can
	// deploy now or after scheduled work. Empty reserves can be refilled free.
	const recovery = shortfall > 0 && hasInstalledWeapons(mech) && !campaign.fleet.some(function (rig) {
		const order = workOrderFor(campaign, rig.frameId);
		return order?.kind === 'repair' ? hasInstalledWeapons(rig) : rig.integrity > 0 && (
			hasInstalledWeapons(rig) || order?.kind === 'refit' && hasInstalledWeapons(order)
		);
	});
	return !campaign.deployed && readyDay < MAX_DAY && (shortfall === 0 || recovery)
		? { available: true, cost, days, readyDay, payment: { paid, deferred: shortfall } }
		: { available: false, cost, days, readyDay, shortfall };
};
export const queueRepair = function (campaign: Campaign, frameId: RigId, targetIntegrity = 100): Campaign {
	const quote = quoteRepair(campaign, frameId, targetIntegrity);
	if (!quote?.available) return campaign;
	return {
		...campaign, credits: campaign.credits - quote.payment.paid,
		workOrders: [...campaign.workOrders, { kind: 'repair', frameId, targetIntegrity, startedDay: campaign.day, readyDay: quote.readyDay, payment: { cost: quote.cost, ...quote.payment } }],
	};
};
export const setAmmunition = function (campaign: Campaign, frameId: RigId, reserves: readonly number[]): Campaign {
	const mech = getOwnedMech(campaign, frameId);
	if (campaign.deployed || !mech || workOrderFor(campaign, frameId) || !isReserveLoadout(mech.loadout, reserves)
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
export const cancelWorkOrder = function (campaign: Campaign, frameId: RigId): Campaign {
	const order = workOrderFor(campaign, frameId);
	if (campaign.deployed || !order) return campaign;
	const refund = order.kind === 'repair' ? order.payment?.paid ?? 0 : 0;
	return { ...campaign, credits: Math.min(MAX_CREDITS, campaign.credits + refund), workOrders: campaign.workOrders.filter(function (order) { return order.frameId !== frameId; }) };
};
export const forecastCalendar = function (campaign: Campaign, days: number): Campaign {
	if (campaign.events?.pending || campaign.deployed || !isInteger(days, 1, MAX_DAY) || campaign.day + days > MAX_DAY - Number(Boolean(campaign.active))) return campaign;
	const day = campaign.day + days;
	const fleet = campaign.fleet.map(function (mech) {
		const order = workOrderFor(campaign, mech.frameId);
		if (!order || order.readyDay > day) return mech;
		return order.kind === 'repair' ? { ...mech, integrity: order.targetIntegrity } : { ...mech, loadout: [...order.loadout], reserves: [...order.reserves] };
	});
	const deferredRepairs = campaign.workOrders.reduce(function (total, order) {
		return total + (order.kind === 'repair' && order.readyDay <= day ? order.payment?.deferred ?? 0 : 0);
	}, 0);
	const due = newUpkeepDue(campaign, days) + (campaign.upkeepOwed ?? 0);
	const paid = due ? Math.min(spendableMaintenanceFunds(campaign, day), due) : 0;
	return refreshContractBoards({ ...campaign, day, fleet, workOrders: campaign.workOrders.filter(function (order) { return order.readyDay > day; }),
		...(deferredRepairs ? { repairDebt: Math.min(MAX_CREDITS, (campaign.repairDebt ?? 0) + deferredRepairs) } : {}),
		...(due ? { credits: campaign.credits - paid, upkeepOwed: Math.min(MAX_CREDITS, due - paid) } : {}) });
};
export const advanceDays = function (campaign: Campaign, days: number): Campaign {
	return scheduleCompanyEvent(campaign.day, forecastCalendar(campaign, days));
};
export const beginDeployment = function (campaign: Campaign): Campaign {
	const frameId = campaign.lineup[0]?.frameId;
	if (!frameId || !squadReady(campaign)) return campaign;
	const snapshot = function (mech: OwnedMech): DeployedRig { return { frameId: mech.frameId, integrity: mech.integrity, startingIntegrity: mech.integrity }; };
	const mech = getOwnedMech(campaign, frameId);
	const transports = liveComplement(campaign);
	if (!mech || !transports) return campaign;
	const wing = campaign.lineup.slice(1).flatMap(function (slot): DeployedPilot[] {
		const rig = slot.frameId ? getOwnedMech(campaign, slot.frameId) : undefined;
		return rig && slot.pilotId ? [{ ...snapshot(rig), pilotId: slot.pilotId }] : [];
	});
	return { ...campaign, liveTransportIds: transports.map(function (hull) { return hull.id; }), deployed: { ...snapshot(mech), coolantCharges: 2, wing } };
};

/** Older saves may contain field damage. A restart uses the condition at launch. */
export const rewindDeployment = function (campaign: Campaign): Campaign {
	const deployed = campaign.deployed;
	if (!deployed || deployed.integrity === deployed.startingIntegrity && deployed.coolantCharges === 2
		&& deployed.wing.every(function (rig) { return rig.integrity === rig.startingIntegrity; })) return campaign;
	const restore = function <T extends DeployedRig>(rig: T): T { return { ...rig, integrity: rig.startingIntegrity }; };
	const next = { ...restore(deployed), coolantCharges: 2, wing: deployed.wing.map(restore) };
	const condition = new Map([next, ...next.wing].map(function (rig) { return [rig.frameId, rig.integrity] as const; }));
	return {
		...campaign, deployed: next,
		fleet: campaign.fleet.map(function (mech) {
			const integrity = condition.get(mech.frameId);
			return integrity === undefined || integrity === mech.integrity ? mech : { ...mech, integrity };
		}),
	};
};
export const checkpointDeployment = function (campaign: Campaign, integrity: number, coolantCharges: number, wing: readonly { frameId: RigId; hp: number }[] = []): Campaign {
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
			return rig && rig.integrity !== mech.integrity ? { ...mech, integrity: rig.integrity } : mech;
		}),
	};
};

const isOwnedMech = function (value: unknown): value is OwnedMech {
	return isObject(value) && isRigId(value['frameId']) && isIntegrity(value['integrity']) && isFrameLoadout(rigFrameId(value['frameId']), value['loadout']) && isReserveLoadout(value['loadout'], value['reserves']);
};
const parseWorkOrder = function (value: unknown): WorkOrder | undefined {
	if (!isObject(value) || !isRigId(value['frameId']) || !isInteger(value['startedDay'], 1, MAX_DAY) || !isInteger(value['readyDay'], 2, MAX_DAY - 1)
		|| value['readyDay'] <= value['startedDay']) return undefined;
	const dates = { frameId: value['frameId'], startedDay: value['startedDay'], readyDay: value['readyDay'] };
	if (value['kind'] === 'refit' && isFrameLoadout(rigFrameId(dates.frameId), value['loadout']) && isReserveLoadout(value['loadout'], value['reserves'])) {
		return { ...dates, kind: 'refit', loadout: [...value['loadout']], reserves: [...value['reserves']] };
	}
	if (value['kind'] !== 'repair') return undefined;
	// Earlier saves only supported full repairs and the oldest had no charge.
	const targetIntegrity = value['targetIntegrity'] === undefined ? 100 : value['targetIntegrity'];
	if (!isInteger(targetIntegrity, 1, 100)) return undefined;
	const order = { ...dates, kind: 'repair' as const, targetIntegrity };
	const payment = value['payment'];
	if (payment === undefined && targetIntegrity === 100) return order;
	if (!isObject(payment) || !isInteger(payment['cost'], targetIntegrity === 100 ? 1 : 0, MAX_CREDITS) || !isInteger(payment['paid'], 0, payment['cost'])
		|| !isInteger(payment['deferred'], 0, payment['cost']) || payment['paid'] + payment['deferred'] !== payment['cost']) return undefined;
	return { ...order, payment: { cost: payment['cost'], paid: payment['paid'], deferred: payment['deferred'] } };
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
	return isObject(value) && isDeployedRig(value) && isInteger(value['coolantCharges'], 0, 2)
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
export const parseCompany = function (value: Record<string, unknown>, day: number, active: boolean): CompanyState | undefined {
	const fleet = value['fleet']; const savedOrders = value['workOrders']; const savedInventory = value['inventory'];
	const transports = value['transports'] === undefined ? starterTransports() : value['transports'];
	if (!Array.isArray(transports) || !transports.every(isOwnedTransport) || new Set(transports.map(function (hull) { return hull.id; })).size !== transports.length) return undefined;
	const inventory = savedInventory; const selectedFrame = value['selectedFrame']; const deployed = value['deployed'];
	const pilots = value['pilots']; const lineup = value['lineup'];
	if (!Array.isArray(pilots) || !pilots.every(isPilotId) || !pilots.includes('player') || new Set(pilots).size !== pilots.length
		|| !Array.isArray(lineup) || lineup.length !== SQUAD_SIZE || !lineup.every(isAssignment) || lineup[0]?.pilotId !== 'player') return undefined;
	const assignedPilots = lineup.flatMap(function (slot) { return slot.pilotId ? [slot.pilotId] : []; });
	const assignedFrames = lineup.flatMap(function (slot) { return slot.frameId ? [slot.frameId] : []; });
	if (new Set(assignedPilots).size !== assignedPilots.length || !assignedPilots.every(function (id) { return pilots.includes(id); })
		|| new Set(assignedFrames).size !== assignedFrames.length) return undefined;
	if (!Array.isArray(fleet) || fleet.length < 1 || !fleet.every(isOwnedMech)
		|| !Array.isArray(savedOrders) || savedOrders.length > fleet.length
		|| !isInventory(inventory) || !isRigId(selectedFrame) || deployed !== undefined && !isDeployment(deployed)) return undefined;
	const workOrders = savedOrders.map(parseWorkOrder);
	if (!workOrders.every(function (order) { return order !== undefined; })) return undefined;
	if (new Set(fleet.map(function (mech) { return mech.frameId; })).size !== fleet.length
		|| new Set(workOrders.map(function (order) { return order.frameId; })).size !== workOrders.length) return undefined;
	const company: CompanyState = {
		fleet: fleet.map(function (mech) { return { frameId: mech.frameId, integrity: mech.integrity, loadout: [...mech.loadout], reserves: [...mech.reserves] }; }), selectedFrame, pilots, lineup,
		inventory: { ...inventory }, transports, workOrders, deployed,
	};
	if (!getOwnedMech(company, selectedFrame) || !assignedFrames.every(function (id) { return getOwnedMech(company, id); })
		|| WEAPONS.some(function (weapon) { return availableWeapons(company, weapon.id) < 0; })) return undefined;
	if (workOrders.some(function (order) {
		const mech = getOwnedMech(company, order.frameId);
		if (!mech || order.startedDay > day || order.readyDay <= day) return true;
		const duration = order.kind === 'repair' ? repairDays(mech.integrity, order.targetIntegrity) : refitDays(mech.loadout, order.loadout);
		return duration === 0 || order.readyDay !== order.startedDay + duration;
	})) return undefined;
	if (deployed) {
		const members = lineup.filter(function (slot) { return slot.pilotId !== null; });
		const deployedPilots = [{ ...deployed, pilotId: 'player' }, ...deployed.wing];
		if (!active || members.length !== deployedPilots.length || !deployedPilots.every(function (member, index) {
			const mech = getOwnedMech(company, member.frameId);
			return members[index]?.pilotId === member.pilotId && members[index]?.frameId === member.frameId && mech?.integrity === member.integrity
				&& loadedMounts(mech.loadout, mech.reserves).some(usableMount) && !workOrderFor(company, member.frameId);
		})) return undefined;
	}
	return company;
};

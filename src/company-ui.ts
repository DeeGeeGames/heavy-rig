import { reviewFleetDay } from './fleet-day';
import { carrierName, type CarrierId } from './carriers';
import { rigFrameId, rigName, type RigId } from './rigs';
import { getFrameOffer, getMarketFrames, getMarketWeapons, weaponOfferPrice } from './market';
import { localCommerce } from './faction-standing';
import { companyRank, reputationProgress } from './reputation';
import { html, nothing, render } from 'lit-html';
import { inspectWorkspacePane, renderWorkspace, revealWorkspaceElement, selectWorkspacePane, textItems, workspaceBackTarget, type WorkspacePane } from './workspace';
import { getWeapon, getWeaponTier, WEAPONS, WEAPON_FAMILY_LABELS, WEAPON_SIZE_LABELS, type WeaponDefinition, type WeaponId, type WeaponModelId } from './arsenal';
import { canEquipWeapon, getHardpoints, type Hardpoint } from './hardpoints';
import { FACTIONS, getFaction, getPlanet, type Campaign, type PlannedOperation } from './campaign';
import type { FactionId } from './campaign-types';
import { getAuthoredStep } from './contract-chains';
import { availableMountWeapons, availableWeapons, canRefit, getOwnedMech, getRigSaleOffers, fleetUpkeepBreakdown, monthlyUpkeepBreakdown, quoteTransportPurchase, nextUpkeepDay, quoteRepair, quoteWeaponSale, refitDays, repairDays, UPKEEP_MONTH_DAYS, WEAPON_PRICES, workOrderFor, type OwnedMech, type RefitDraft } from './company';
import { PLAYABLE_FRAMES, getFrame, type FrameId } from './frames';
import { hardpointSummary, loadSummary, massLabel, sustainedHeat, supplySummary, weaponClassLabel } from './loadout-ui';
import { frameWeight, loadedMounts, usableMount } from './combat-resources';
import { factionLiveryPreset, getLiveryPreset, liveryPresetsForFaction, SKIN_PALETTES, supportsMechSkin, type LiveryPresetId } from './mech-skin';
import { getPilot, type PilotId } from './pilots';
import { CARRIER_RIG_BERTHS, CARRIER_TRANSPORT_SEATS, TRANSPORTS, TRANSPORT_MONTHLY_UPKEEP, transportSeats, type TransportId, type TransportKind } from './transports';
import type { ChoicePicker } from './choice-picker';
import { deploymentPanes, pilotPanes, type AssignmentPicker } from './pilot-ui';

export type CompanyScreen = 'mechbay' | 'market' | 'engineering' | 'pilots' | 'deploy';
export type ShipScreen = 'starmap' | 'bridge' | CompanyScreen;
export interface CompanyEditor extends RefitDraft {
	slot: number | null;
	notice: string;
}
export interface CompanyActions {
	shipId: CarrierId;
	fleetCampaign: Campaign;
	picker: ChoicePicker;
	skin: LiveryPresetId;
	operation?: PlannedOperation | undefined;
	openOperations: () => void;
	removeOperation: () => void;
	selectSkin: (skin: LiveryPresetId, focusFaction?: FactionId) => void;
	navigate: (screen: ShipScreen, marketTab?: 'weapons' | 'rigs' | 'transports') => void;
	selectFrame: (frameId: RigId) => void;
	editSlot: (slot: number) => void;
	setWeapon: (weapon: WeaponId | null) => void;
	buyWeaponForMount: (weapon: WeaponId) => void;
	setReserve: (slot: number, rounds: number) => void;
	discardRefit: () => void;
	closePicker: () => void;
	queueRefit: () => void;
	buyFrame: (frameId: FrameId) => void;
	buyTransport: (kind: TransportKind) => void;
	assignTransports: (ids: readonly TransportId[]) => void;
	buyWeapon: (weapon: WeaponId) => void;
	sellRig: (id: RigId) => void;
	sellWeapon: (id: WeaponId) => void;
	repair: (frameId: RigId) => void;
	cancelWork: (frameId: RigId) => void;
	advanceDays: (days: number) => void;
	hire: (id: PilotId) => void;
	dismiss: (id: PilotId) => void;
	assignPilot: (slot: number, id: PilotId | null) => void;
	assignRig: (slot: number, id: RigId | null) => void;
	assignLead: (id: PilotId) => void;
	deploy: () => void;
	settings: () => void;
	handbook: () => void;
	title: () => void;
}

export const SHIP_SECTIONS: readonly { id: ShipScreen; label: string }[] = [
	{ id: 'starmap', label: 'Starmap' },
	{ id: 'bridge', label: 'Contracts' },
	{ id: 'mechbay', label: 'Rig Bay' },
	{ id: 'market', label: 'Market' },
	{ id: 'engineering', label: 'Engineering' },
	{ id: 'pilots', label: 'Pilots' },
	{ id: 'deploy', label: 'Squad' },
];
const daysLabel = function (days: number) { return `${days} ${days === 1 ? 'DAY' : 'DAYS'}`; };
const creditsLabel = function (credits: number) { return `${credits.toLocaleString()} CR`; };
const integrityLabel = function (integrity: number) { return `${Math.ceil(integrity)}%`; };

export const localCommerceText = function ({ faction, label, pricePercent }: ReturnType<typeof localCommerce>): string {
	if (!faction) return 'Unclaimed port · standard prices.';
	const name = getFaction(faction).name;
	return pricePercent === null ? `${name} · ${label} · refuses trade and repairs.`
		: `${name} · ${label} · ${pricePercent}% of standard purchase and repair prices.`;
};

export const prepareRepairEstimate = function (body: HTMLElement, submit: HTMLElement, campaign: Campaign, mech: OwnedMech, schedule: (target: number) => void) {
	const quoteFor = function (target: number) { return quoteRepair(campaign, mech.frameId, target); };
	const full = quoteFor(100);
	if (!full || campaign.deployed || campaign.transit) return;
	const minimum = Math.floor(mech.integrity) + 1;
	const currentHull = mech.integrity > 0 && mech.integrity < .01 ? '<0.01%' : `${Math.floor(mech.integrity * 100) / 100}%`;
	// Prefer the most hull payable in cash. A stranded company can still choose a financed rebuild.
	let target = full.available ? 100 : minimum;
	for (let candidate = 100; candidate >= minimum; candidate--) {
		const quote = candidate === 100 ? full : quoteFor(candidate);
		if (quote?.available && quote.payment.deferred === 0) { target = candidate; break; }
	}
	const draw = function () {
		const quote = quoteFor(target);
		submit.toggleAttribute('disabled', !quote?.available);
		if (!quote) return;
		const terms = !quote.available
			? quote.shortfall ? `${creditsLabel(quote.shortfall)} more needed for this repair.` : 'Beyond the ship calendar.'
			: quote.payment.deferred ? `${creditsLabel(quote.payment.paid)} now. ${creditsLabel(quote.payment.deferred)} deferred at completion, repaid from up to 25% of each successful contract payout.`
			: `${creditsLabel(campaign.credits - quote.cost)} left after payment.`;
		render(html`<div class="repair-estimate">
			<div class="slider-setting"><label for="repair-target">TARGET HULL</label><output for="repair-target">${currentHull} → ${target}%</output>
				<input type="range" id="repair-target" min=${minimum} max="100" step="1" .value=${String(target)} ?disabled=${minimum === 100} @input=${function (event: Event) {
					if (!(event.currentTarget instanceof HTMLInputElement)) return;
					target = event.currentTarget.valueAsNumber; draw();
				}}></div>
			<div class="result-stats"><div><b>${creditsLabel(quote.cost)}</b><small>REPAIR COST</small></div><div><b>${daysLabel(quote.days)}</b><small>READY DAY ${quote.readyDay}</small></div></div>
			<p id="confirm-copy">${terms}</p>
		</div>`, body);
	};
	draw();
	return function () { schedule(target); };
};

const renderHullIntegrity = function (integrity: number) {
	const condition = integrity <= 0 ? 'disabled' : integrity < 35 ? 'critical' : integrity < 100 ? 'damaged' : 'intact';
	return html`<span class="hull-integrity" data-hull-condition=${condition}>
		<span class="hull-integrity-heading"><span>HULL INTEGRITY</span><strong>${integrityLabel(integrity)}</strong></span>
		<span class="hull-integrity-track"><i style="width:${integrity}%"></i></span>
		<span class="hull-condition">${condition === 'disabled' ? 'DISABLED · REPAIRS REQUIRED' : condition === 'critical' ? 'CRITICAL DAMAGE' : condition === 'damaged' ? 'HULL DAMAGED' : 'HULL INTACT'}</span>
	</span>`;
};

export const isShipScreen = function (value: string): value is ShipScreen { return SHIP_SECTIONS.some(function (section) { return section.id === value; }); };
export const adjacentShipScreen = function (screen: ShipScreen, delta: number): ShipScreen {
	const index = SHIP_SECTIONS.findIndex(function (section) { return section.id === screen; });
	return SHIP_SECTIONS[(index + delta + SHIP_SECTIONS.length) % SHIP_SECTIONS.length]?.id ?? screen;
};
export const renderShipHeader = function (campaign: Campaign, screen: ShipScreen, actions: Pick<CompanyActions, 'navigate' | 'picker' | 'shipId'>, locked = false) {
	const departments = SHIP_SECTIONS.map(function ({ id, label }) {
		return { value: id, label, ...(id === 'engineering' && campaign.workOrders.length ? { detail: `${campaign.workOrders.length} active work orders` } : {}) };
	});
	return html`
		<header class="bridge-header">
			<div class="bridge-brand"><span class="insignia" aria-hidden="true">HR</span><div><span class="eyebrow" title=${reputationProgress(campaign)}>RANK ${companyRank(campaign)} · ${campaign.companyReputation.toLocaleString()} REP</span><h1>${carrierName(actions.shipId).toUpperCase()}<small class="company-rank">R${companyRank(campaign)}</small></h1></div></div>
			<nav class="ship-navigation" aria-label="Company departments">
				<div class="ship-department-picker">
					<button class="nav-step" ?disabled=${locked} aria-label="Previous department" @click=${function () { actions.navigate(adjacentShipScreen(screen, -1)); }}><span data-menu-glyph="previousDepartment"></span></button>
					${actions.picker.field(`department-${screen}`, 'Department', screen, departments, actions.navigate, `${carrierName(actions.shipId)} departments`, locked)}
					<button class="nav-step" ?disabled=${locked} aria-label="Next department" @click=${function () { actions.navigate(adjacentShipScreen(screen, 1)); }}><span data-menu-glyph="nextDepartment"></span></button>
				</div>
				<div class="ship-department-tabs" data-menu-row>
					${departments.map(function ({ value, label, detail }) {
						return html`<button type="button" class="ship-department-tab" aria-current=${screen === value ? 'page' : 'false'}
							?disabled=${locked} @click=${function () { if (value !== screen) actions.navigate(value); }}>${label}${detail ? html`<b title=${detail} aria-label=${detail}>${campaign.workOrders.length}</b>` : ''}</button>`;
					})}
				</div>
			</nav>
			<div class="career-stats"><div><small>${campaign.transit ? 'IN TRANSIT' : 'IN ORBIT'}</small><b>${campaign.transit ? getPlanet(campaign.transit.destination).name + ' · ' + campaign.transit.remainingDays + 'd' : getPlanet(campaign.planetId).name}</b></div><div><small>${actions.shipId === 'wayfarer' ? 'COMPANY FUNDS' : 'SHIP FUNDS'}</small><b>${campaign.credits.toLocaleString()} <em>CR</em></b></div><div><small>SHIP CALENDAR</small><b>DAY ${String(campaign.day).padStart(2, '0')}</b></div></div>
		</header>
	`;
};

interface CompanyView { kind: 'weapons' | 'rigs' | 'transports' | 'sell'; transport: TransportKind; weapon: WeaponModelId; frame: FrameId; sale?: WeaponId | RigId; slot: number | null; assignment?: AssignmentPicker }
const views = new WeakMap<HTMLElement, CompanyView>();
const assignedPilot = function (campaign: Campaign, frame: RigId) {
	const lineup = campaign.operations?.length ? campaign.operations.flatMap(function (operation) { return operation.lineup; }) : campaign.preferredLineup ?? campaign.lineup;
	const pilotId = lineup.find(function (entry) { return entry.frameId === frame; })?.pilotId;
	return pilotId ? getPilot(pilotId).callsign : undefined;
};

const liveryItems = function (actions: CompanyActions, deployed: boolean) {
	const selected = getLiveryPreset(actions.skin);
	const faction = selected.faction;
	const factionChoices = html`<div class="mech-livery">
		<header><span class="eyebrow">FACTION</span><small>FREE REPAINT · NO WORKSHOP TIME</small></header>
		<div role="group" aria-label="Livery faction">
			<button data-mech-skin="original" aria-label="Original finish" aria-pressed=${actions.skin === 'original'} ?disabled=${deployed} @click=${function () { actions.selectSkin('original'); }}>Original</button>
			${FACTIONS.map(function (definition) {
				const id = definition.id;
				return html`<button data-livery-faction=${id} aria-label=${definition.name} aria-pressed=${faction === id} ?disabled=${deployed}
					@click=${function () { actions.selectSkin(factionLiveryPreset(id, selected.layout).id, id); }}>${definition.shortName}</button>`;
			})}
		</div>
	</div>`;
	if (!faction) return [factionChoices];
	return [factionChoices, html`<div class="mech-livery">
		<span class="eyebrow">${getFaction(faction).shortName} PAINT LAYOUT</span>
		<div class="livery-layouts" role="group" aria-label="Paint layout">${liveryPresetsForFaction(faction).map(function (preset) {
			const paint = preset.finish;
			const swatches = typeof paint === 'object' ? paint : paint === 'original' ? undefined
				: { primary: SKIN_PALETTES[paint].primary[1], secondary: SKIN_PALETTES[paint].secondary[1] };
			return html`<button data-mech-skin=${preset.id} aria-pressed=${actions.skin === preset.id} ?disabled=${deployed} @click=${function () { actions.selectSkin(preset.id); }}>
				${swatches ? html`<i class="livery-swatch" data-pattern=${preset.layout} style="--paint-main:${swatches.primary};--paint-accent:${swatches.secondary}"></i>` : ''}${preset.label}
			</button>`;
		})}</div>
	</div>`];
};

const mountPickerItems = function (campaign: Campaign, mech: OwnedMech, editor: CompanyEditor, slot: number, hardpoint: Hardpoint, actions: CompanyActions) {
	const frame = rigFrameId(mech.frameId);
	const installed = mech.loadout[slot] ?? null;
	const staged = editor.loadout[slot] ?? null;
	const label = function (id: WeaponId | null) { return id ? getWeapon(id).name : 'Empty mount'; };
	const fits = function (weapon: WeaponDefinition) { return canEquipWeapon(frame, slot, weapon.id); };
	const usable = function (id: WeaponId) { return availableMountWeapons(campaign, mech.frameId, editor.loadout, slot, id); };
	const inventory = WEAPONS.flatMap(function (weapon) {
		if (!campaign.inventory[weapon.id] || !fits(weapon) || weapon.id === installed && weapon.id === staged) return [];
		const copies = usable(weapon.id);
		return copies > 0 ? [{ weapon, copies }] : [];
	});
	const available = inventory.reduce(function (total, { weapon, copies }) { return total + (weapon.id === staged ? 0 : copies); }, 0);
	const terms = localCommerce(campaign);
	const { pricePercent } = terms;
	const compatibleStock = pricePercent === null || campaign.transit ? [] : getMarketWeapons(campaign).filter(fits);
	const offers = compatibleStock.filter(function (item) { return usable(item.id) <= 0; })
		.sort(function (left, right) { return WEAPON_PRICES[left.id] - WEAPON_PRICES[right.id]; });
	const [onlyModel] = hardpoint.weapons;
	const mountClass = onlyModel && hardpoint.weapons.length === 1 ? `${getWeapon(onlyModel).name.replace(/ · T0$/, '')} only`
		: `${WEAPON_FAMILY_LABELS[hardpoint.family]} · Up to ${WEAPON_SIZE_LABELS[hardpoint.maxSize]}`;
	return [
		html`<header class="mount-picker-heading"><b class="mount-number">0${slot + 1}</b><div><h3>${hardpoint.name}</h3><small>${mountClass}</small></div></header>
			<div class="mount-picker-installed"><span>INSTALLED <b>${label(installed)}</b></span>${installed !== staged ? html`<span>DRAFT <b>${label(staged)}</b></span>` : nothing}</div>`,
		html`<div class="mount-section-heading"><h3>Inventory</h3><small>${available} available</small></div>`,
		...inventory.map(function ({ weapon, copies }) {
			const selected = weapon.id === staged;
			return html`<div class="mount-weapon-option inventory-weapon"><div><b>${weapon.name}</b><small>${selected ? 'In this draft' : weapon.id === installed ? 'Currently installed' : `${copies} available to fit · No purchase`}</small></div>
				<button class="mount-offer-action" data-equip-weapon=${weapon.id} aria-pressed=${selected} ?disabled=${selected || Boolean(campaign.deployed) || Boolean(campaign.transit)} aria-label=${`Add ${weapon.name} to refit`} @click=${function () { actions.setWeapon(weapon.id); }}>${selected ? 'STAGED' : weapon.id === installed ? 'KEEP INSTALLED' : 'ADD TO REFIT'}</button></div>`;
		}),
		...(inventory.length === 0 ? textItems('No compatible spares available for this mount.') : []),
		html`<div class="mount-section-heading"><h3>Market</h3><small>Local stock · ${offers.length} compatible</small></div>`,
		...(pricePercent === null ? [] : offers.map(function (weapon) {
			const price = weaponOfferPrice(weapon.id, pricePercent);
			const shortfall = price - campaign.credits;
			return html`<div class="mount-weapon-option" data-mount-offer=${weapon.id}><div><b>${weapon.name}</b><small>${WEAPON_SIZE_LABELS[weapon.size]} · ${weapon.role}</small></div>
				${shortfall > 0
					? html`<span class="mount-offer-action mount-shortfall"><span>${creditsLabel(price)}</span><small>${creditsLabel(shortfall)} short</small></span>`
					: html`<button class="mount-offer-action mount-buy" data-buy-for-mount=${weapon.id} ?disabled=${Boolean(campaign.deployed)} aria-label=${`Buy and add ${weapon.name} to refit for ${creditsLabel(price)}`} @click=${function () { actions.buyWeaponForMount(weapon.id); }}><small>${creditsLabel(price)}</small>BUY &amp; ADD TO REFIT</button>`}</div>`;
		})),
		...(pricePercent === null ? textItems(localCommerceText(terms)) : offers.length ? textItems('Purchases go into this mount’s draft. Queue the refit separately.')
			: textItems(compatibleStock.length ? 'No other compatible weapons in local stock.' : 'No compatible weapons in local stock.')),
	];
};

const mechBayPanes = function (campaign: Campaign, editor: CompanyEditor, actions: CompanyActions): WorkspacePane[] {
	const mech = getOwnedMech(campaign);
	if (!mech) return [{ id: 'fleet', label: 'Rigs', items: textItems('No frame is selected.') }];
	const frame = getFrame(rigFrameId(mech.frameId));
	const order = workOrderFor(campaign, mech.frameId);
	const changed = refitDays(mech.loadout, editor.loadout);
	const ammoChanged = editor.reserves.some(function (rounds, index) { return rounds !== mech.reserves[index]; });
	const draft = changed > 0 || ammoChanged;
	const hardpoints = getHardpoints(frame.id);
	const slot = editor.slot;
	const selectedHardpoint = slot === null ? undefined : hardpoints[slot];
	const equipment = slot !== null && selectedHardpoint !== undefined && !order;
	const story = campaign.active && getAuthoredStep(campaign.story, campaign.active);
	const status = draft ? 'Apply or discard your loadout changes before deployment.' : order ? `This frame will be ready on day ${order.readyDay}. It cannot deploy while work is in progress.` : mech.integrity <= 0 ? 'Schedule a rebuild and advance the Engineering calendar to deploy this frame.' : !loadedMounts(mech.loadout, mech.reserves).some(usableMount) ? 'This frame has no usable weapons. Load ammunition or fit an energy weapon before deployment.' : 'Assign this rig to a pilot on the Squad screen.';
	const mounts = hardpoints.map(function (hardpoint, index) {
		const weaponId = editor.loadout[index]; const weapon = weaponId ? getWeapon(weaponId) : undefined;
		const different = weaponId !== mech.loadout[index] || editor.reserves[index] !== mech.reserves[index];
		const mountClass = weaponClassLabel(hardpoint.family, hardpoint.maxSize);
		return html`<button class="company-mount ${different ? 'changed' : ''}" data-loadout-slot=${index} data-hardpoint-type=${hardpoint.family} aria-pressed=${slot === index} aria-label=${`Mount ${index + 1}, ${hardpoint.name}, ${mountClass}: ${weapon?.name ?? 'empty'}. Change weapon.`} ?disabled=${Boolean(order) || Boolean(campaign.deployed) || Boolean(campaign.transit)} @click=${function () { actions.editSlot(index); }}><span class="mount-number">0${index + 1}</span><span><small class="hardpoint-location">${hardpoint.name} · ${mountClass}</small><b>${weapon?.name ?? 'EMPTY MOUNT'}</b><em>${different ? 'DRAFT · ' : ''}${weapon ? `${WEAPON_SIZE_LABELS[weapon.size]} · ${weapon.type}` : (hardpoint.family === 'launcher' ? 'Fits missiles / rockets' : `Fits ${hardpoint.weapons.map(function (id) { return getWeapon(id).type; }).join(' / ')}`)}</em></span><span class="mount-change" aria-hidden="true">${order ? '—' : '↗'}</span></button>`;
	});
	const reserves = hardpoints.flatMap(function (hardpoint, index) {
		const id = editor.loadout[index]; if (!id) return [];
		const weapon = getWeapon(id); const ammunition = weapon.ammunition;
		if (!ammunition) return textItems(`${hardpoint.name}: ${massLabel(weapon.mass)} hardware · no ammunition · ${sustainedHeat(weapon).toFixed(1)} heat/s sustained.`);
		const rounds = editor.reserves[index] ?? 0; const step = Math.max(1, Math.round(ammunition.capacity / 20));
		return [html`<div class="ammunition-control" data-ammunition-slot=${index}><div><b>${hardpoint.name} / ${weapon.name}</b><span>${rounds} / ${ammunition.capacity} ROUNDS · ${massLabel(rounds * ammunition.mass)} AMMO</span></div><div class="ammunition-buttons">${[{ label: 'ZERO', value: 0 }, { label: '−', value: Math.max(0, rounds - step) }, { label: '+', value: Math.min(ammunition.capacity, rounds + step) }, { label: 'STD', value: ammunition.defaultLoad }, { label: 'MAX', value: ammunition.capacity }].map(function (choice) { return html`<button data-ammo-choice=${`${index}-${choice.label}`} aria-label=${`${hardpoint.name}, ${choice.label === '−' ? 'decrease ammunition' : choice.label === '+' ? 'increase ammunition' : choice.label === 'STD' ? 'standard ammunition' : choice.label === 'MAX' ? 'maximum ammunition' : 'unload ammunition'}, ${choice.value} rounds`} ?disabled=${Boolean(order) || Boolean(campaign.deployed) || Boolean(campaign.transit) || rounds === choice.value} @click=${function () { actions.setReserve(index, choice.value); }}>${choice.label}</button>`; })}</div><small>${massLabel(weapon.mass)} HARDWARE · ${sustainedHeat(weapon).toFixed(1)} HEAT/S SUSTAINED</small></div>`];
	});
	const choices = equipment ? mountPickerItems(campaign, mech, editor, slot, selectedHardpoint, actions) : [];
	return [
		{ id: 'fleet', label: 'Rigs', items: [
			html`<span class="eyebrow">${campaign.fleet.length} RIGS OWNED</span>`,
			...(campaign.transit ? textItems('Rig selection is available on arrival.') : []),
			...campaign.fleet.map(function (owned) { const definition = getFrame(rigFrameId(owned.frameId)); const job = workOrderFor(campaign, owned.frameId); const pilot = assignedPilot(campaign, owned.frameId); return html`<button class="fleet-frame" data-owned-frame=${owned.frameId} aria-pressed=${owned.frameId === campaign.selectedFrame} ?disabled=${Boolean(campaign.transit)} @click=${function () { actions.selectFrame(owned.frameId); }} style="--frame-color:${definition.color}"><span>${definition.mass}T / ${definition.role}</span><b>${rigName(owned.frameId)}</b><small>${definition.variantName}${pilot ? ` · ${pilot}` : ''}</small>${renderHullIntegrity(owned.integrity)}<small>${job ? `READY DAY ${job.readyDay}` : owned.integrity <= 0 ? 'REPAIR REQUIRED' : 'AVAILABLE'}</small></button>`; }),
			...textItems('Each rig has its own equipment, condition, ammunition settings, and workshop crew. Market rigs arrive with complete compatible weapon packages scaled to company reputation and standard ammunition.'),
		], actions: html`<button class="secondary" @click=${function () { actions.navigate('market', 'rigs'); }}>ACQUIRE RIG →</button><button class="secondary" @click=${function () { actions.navigate('deploy'); }}>SQUAD LINEUP →</button>` },
		{ id: 'condition', label: 'Condition', items: [
			html`<div style="--frame-color:${frame.color}"><span class="eyebrow">${frame.role.toUpperCase()} / FRAME ${frame.designation}</span><h2>${rigName(mech.frameId)}</h2><p class="workspace-copy">${frame.variantName} · ${assignedPilot(campaign, mech.frameId) ?? 'Unassigned'}</p></div>`,
			renderHullIntegrity(mech.integrity),
			html`<dl class="frame-specifications"><dt>CRUISE</dt><dd>${frame.speed} m/s</dd><dt>COOLING</dt><dd>${frame.cooling} heat/s</dd><dt>BASE MASS</dt><dd>${massLabel(frame.mass)} incl. fixed equipment</dd><dt>RECOMMENDED</dt><dd>${massLabel(frame.recommendedMass)}</dd></dl>`,
			...textItems(`INSTALLED: ${loadSummary(frame.id, mech.loadout, mech.reserves)}`),
			...textItems(hardpointSummary(frame.id)), ...textItems(frame.tradeoff),
		] },
		...(supportsMechSkin(frame.id) ? [{ id: 'livery', label: 'Company livery', items: liveryItems(actions, Boolean(campaign.deployed)), scrollable: true }] : []),
		{ id: 'loadout', label: equipment ? `Mount ${slot + 1}` : 'Loadout', scrollable: equipment, items: equipment ? choices : [
			...mounts,
			...(story ? [html`<span class="eyebrow">CAMPAIGN / ${story.contract.title}</span>`, ...textItems(story.contract.briefing), ...textItems(status)] : []),
			...textItems(`INSTALLED: ${loadSummary(frame.id, mech.loadout, mech.reserves)}`),
			...(campaign.transit ? textItems('Loadout changes are available on arrival. Scheduled work continues during travel.') : []),
			...(draft ? textItems(`DRAFT: ${loadSummary(frame.id, editor.loadout, editor.reserves)}`) : []),
			...(order?.kind === 'refit' ? textItems(`PENDING DAY ${order.readyDay}: ${loadSummary(frame.id, order.loadout, order.reserves)}`) : []),
			...reserves,
			...textItems('Ammunition refills free before each sortie. Reserve changes alone cost 0 CR and no workshop time. Extra rounds add weight; firing sheds it.'),
			...textItems(order ? `${order.kind === 'repair' ? 'Repairs' : 'Refit'} underway. Ready day ${order.readyDay} · ${daysLabel(order.readyDay - campaign.day)} remaining.` : changed > 0 ? `Fitting estimate: ${daysLabel(changed)}. Ready day ${campaign.day + changed}. Parts are reserved when queued. Installed weapons stay in place until work finishes.` : `${hardpointSummary(frame.id)} Select a mount to fit or buy a compatible weapon. Each changed mount takes one calendar day.`),
			...(changed > 0 && !editor.loadout.some(function (weapon) { return weapon !== null; }) ? textItems('An unarmed frame cannot deploy. Removed equipment returns to stores when the refit finishes.') : []),
			...(story ? [] : [html`<span class="eyebrow">${campaign.active ? `ACCEPTED / ${campaign.active.title}` : 'NO CONTRACT ACCEPTED'}</span>`, ...textItems(status)]),
		], actions: equipment ? html`<button class="secondary" data-close-mount-picker @click=${actions.closePicker}>← BACK TO MOUNTS</button><button class="text-button" data-equip-weapon="empty" ?disabled=${editor.loadout[slot] === null || Boolean(campaign.deployed) || Boolean(campaign.transit)} @click=${function () { actions.setWeapon(null); }}>REMOVE FROM LOADOUT</button>` : draft ? html`<button id="queue-refit" class="primary" ?disabled=${Boolean(campaign.transit) || !canRefit(campaign, mech.frameId, editor.loadout, editor.reserves)} @click=${actions.queueRefit}>${changed > 0 ? `QUEUE REFIT · ${daysLabel(changed)} →` : 'APPLY AMMUNITION · FREE'}</button><button class="text-button" data-discard-refit @click=${actions.discardRefit}>DISCARD DRAFT</button>` : order ? html`<button class="secondary" @click=${function () { actions.navigate('engineering'); }}>VIEW ENGINEERING →</button>` : html`<button class="secondary" @click=${function () { actions.navigate('deploy'); }}>SQUAD LINEUP →</button>` },
	];
};

const salePanes = function (campaign: Campaign, view: CompanyView, actions: CompanyActions, inspect: (event: Event) => void, back: () => void): WorkspacePane[] {
	const spares = WEAPONS.flatMap(function (weapon) {
		if (!campaign.inventory[weapon.id]) return [];
		const count = availableWeapons(campaign, weapon.id);
		return count > 0 ? [{ kind: 'weapon' as const, id: weapon.id, name: weapon.name, color: getWeaponTier(weapon.tier).color,
			summary: `${count} in stores`, weapon, count, quote: quoteWeaponSale(campaign, weapon.id) }] : [];
	});
	const hulls = getRigSaleOffers(campaign).map(function ({ rig, quote }) {
		const frame = getFrame(rigFrameId(rig.frameId));
		return { kind: 'rig' as const, id: rig.frameId, name: rigName(rig.frameId), color: frame.color,
			summary: `${integrityLabel(rig.integrity)} hull · ${quote.issue ?? frame.variantName}`, rig, frame, quote };
	});
	const selected = spares.find(function (item) { return item.id === view.sale; })
		?? hulls.find(function (item) { return item.id === view.sale; }) ?? spares[0] ?? hulls[0];
	if (selected) view.sale = selected.id; else delete view.sale;
	const row = function (item: typeof spares[number] | typeof hulls[number]) {
		return html`<button class="catalogue-item" data-market-spare-weapon=${item.kind === 'weapon' ? item.id : nothing}
			data-market-owned-rig=${item.kind === 'rig' ? item.id : nothing} style="--item-color:${item.color}" aria-pressed=${item.id === selected?.id}
			@click=${function (event: Event) { view.sale = item.id; inspect(event); }}>
			<span><b>${item.name}</b><small>${item.summary}</small></span><span>${creditsLabel(item.quote.price)}</span></button>`;
	};
	const catalogue: WorkspacePane = { id: 'catalogue', label: 'Company inventory', scrollable: true, items: [
		html`<h3>Spare weapons</h3>`,
		...(spares.length ? spares.map(row) : textItems('No spare weapons. Fitted weapons and parts reserved for refits are in use.')),
		html`<h3>Owned rigs</h3>`, ...hulls.map(row),
	] };
	const goBack = html`<button class="secondary" @click=${back}>← INVENTORY</button>`;
	if (!selected) return [catalogue, { id: 'details', label: 'Sale details', items: textItems('No equipment to sell.'), actions: goBack }];
	const items = selected.kind === 'weapon' ? [
		html`<span class="eyebrow">${weaponClassLabel(selected.weapon.family, selected.weapon.size)}</span><h2 style="color:${selected.color}">${selected.name}</h2>`,
		html`<dl class="frame-specifications"><dt>IN STORES</dt><dd>${selected.count}</dd><dt>LIST PRICE</dt><dd>${creditsLabel(WEAPON_PRICES[selected.id])}</dd>
			<dt>OFFER PER COPY · 50%</dt><dd>${creditsLabel(selected.quote.price)}</dd></dl>`,
	] : [
		html`<div class="market-rig-heading"><div><span class="eyebrow">BARE HULL</span><h2>${selected.name}</h2><p class="workspace-copy">${selected.frame.variantName}</p></div>
			<canvas data-market-model=${selected.frame.id} data-market-hull aria-label=${`${selected.name} bare hull`}></canvas></div>`,
		renderHullIntegrity(selected.rig.integrity),
		html`<dl class="frame-specifications"><dt>INTACT BARE HULL</dt><dd>${creditsLabel(selected.quote.intactValue)}</dd>
			<dt>REPAIR DEDUCTION</dt><dd>${selected.quote.repairCost > 0 ? '−' : ''}${creditsLabel(selected.quote.repairCost)}</dd>
			<dt>HULL OFFER · 50%</dt><dd>${creditsLabel(selected.quote.price)}</dd></dl>`,
		html`<div><span class="eyebrow">FITTED WEAPONS RETURN TO STORES</span>${selected.rig.loadout.some(function (id) { return id !== null; })
			? html`<dl class="frame-specifications market-loadout">${selected.rig.loadout.map(function (id, slot) {
				return id ? html`<dt>Mount ${slot + 1}</dt><dd>${getWeapon(id).name}</dd>` : nothing;
			})}</dl>` : html`<p class="workspace-copy">No fitted weapons.</p>`}</div>`,
	];
	const sell = function () { if (selected.kind === 'weapon') actions.sellWeapon(selected.id); else actions.sellRig(selected.id); };
	return [catalogue, { id: 'details', label: 'Sale details', items, actions: html`
		${selected.quote.issue ? html`<small class="market-shortfall">${selected.quote.issue}</small>` : nothing}
		${goBack}<button class="primary purchase-button" data-sell-weapon=${selected.kind === 'weapon' ? selected.id : nothing}
			data-sell-rig=${selected.kind === 'rig' ? selected.id : nothing} ?disabled=${Boolean(selected.quote.issue)} @click=${sell}>
			${selected.kind === 'weapon' ? 'SELL ONE' : 'SELL HULL'} · ${creditsLabel(selected.quote.price)}</button>` }];
};

const transportMarketPanes = function (campaign: Campaign, view: CompanyView, actions: CompanyActions, inspect: (event: Event) => void, back: () => void): WorkspacePane[] {
	const offers = (['pod', 'shuttle', 'dropship'] as const).map(function (kind) {
		return { kind, ...TRANSPORTS[kind], quote: quoteTransportPurchase(campaign, kind) };
	});
	const craft = TRANSPORTS[view.transport];
	const { issue, price } = quoteTransportPurchase(campaign, view.transport);
	const used = transportSeats(campaign.transports);
	return [
		{ id: 'catalogue', label: 'Transport catalogue', scrollable: true, items: [
			...textItems(localCommerceText(localCommerce(campaign))),
			...offers.map(function (offer) {
				const owned = campaign.transports.filter(function (item) { return item.kind === offer.kind; }).length;
				return html`<button class="catalogue-item" data-market-transport=${offer.kind} aria-pressed=${view.transport === offer.kind}
					@click=${function (event: Event) { view.transport = offer.kind; inspect(event); }}>
					<span><b>${offer.name}</b><small>${offer.seats} rig ${offer.seats === 1 ? 'seat' : 'seats'} · ${owned} owned</small></span><span>${creditsLabel(offer.quote.price)}</span></button>`;
			}),
		] },
		{ id: 'details', label: 'Transport details', items: [
			html`<h2>${craft.name}</h2>`,
			...textItems(`Delivers up to ${craft.seats} ${craft.seats === 1 ? 'rig' : 'rigs'} to one contract and returns for pickup. Each squad can take up to four rigs.`),
			html`<dl class="frame-specifications"><dt>MONTHLY HULL UPKEEP</dt><dd>${creditsLabel(TRANSPORT_MONTHLY_UPKEEP)}</dd>
				<dt>EMBARKED TRANSPORT SEATS</dt><dd>${used} / ${CARRIER_TRANSPORT_SEATS}</dd>
				<dt>RIG BERTHS OCCUPIED</dt><dd>${campaign.fleet.length} / ${CARRIER_RIG_BERTHS}</dd></dl>`,
			...textItems('Empty seats count toward carrier capacity. Every transport hull incurs upkeep, even when idle.'),
		], actions: html`${issue ? html`<small class="market-shortfall">${issue}</small>` : nothing}
			<button class="secondary" @click=${back}>← CATALOGUE</button><button class="primary purchase-button" data-buy-transport=${view.transport}
				?disabled=${Boolean(issue)} @click=${function () { actions.buyTransport(view.transport); }}>BUY · ${creditsLabel(price)}</button>` },
	];
};

const marketPanes = function (root: HTMLElement, campaign: Campaign, view: CompanyView, actions: CompanyActions, refresh: () => void): WorkspacePane[] {
	if (campaign.transit) return [
		{ id: 'catalogue', label: 'Local market', items: textItems(`In transit to ${getPlanet(campaign.transit.destination).name}. Trade resumes on arrival.`) },
		{ id: 'details', label: 'Transit', items: [] },
	];

	const terms = localCommerce(campaign);
	const { pricePercent } = terms;
	if (pricePercent === null) return [
		{ id: 'catalogue', label: 'Local market', items: textItems(localCommerceText(terms)) },
		{ id: 'details', label: 'Trade unavailable', items: [] },
	];
	const select = function (event: Event) { refresh(); inspectWorkspacePane(root, 'details', event.currentTarget); };
	const returnToCatalogue = function () {
		const back = workspaceBackTarget(root);
		if (back) { back(); return; }
		selectWorkspacePane(root, view.kind);
		const selected = root.querySelector<HTMLElement>('.catalogue-item[aria-pressed="true"]');
		if (selected) { revealWorkspaceElement(selected); selected.focus({ preventScroll: true }); }
	};
	if (view.kind === 'transports') return transportMarketPanes(campaign, view, actions, select, returnToCatalogue);
	if (view.kind === 'sell') return salePanes(campaign, view, actions, select, returnToCatalogue);
	const weapons = getMarketWeapons(campaign);
	const rigs = getMarketFrames(campaign).map(function (frame) { return { frame, offer: getFrameOffer(campaign, frame.id, pricePercent) }; });
	const weapon = weapons.find(function (item) { return item.modelId === view.weapon; }) ?? weapons[0];
	const rig = rigs.find(function (item) { return item.frame.id === view.frame; }) ?? rigs[0];
	const weaponMarket = view.kind === 'weapons';
	const catalogueLabel = weaponMarket ? 'Weapon catalogue' : 'Rig catalogue';
	if (!weapon || !rig) return [
		{ id: 'catalogue', label: catalogueLabel, items: textItems('No offers available at this posting.') },
		{ id: 'details', label: 'Item details', items: [] },
	];
	const { frame, offer } = rig;
	view.weapon = weapon.modelId;
	view.frame = frame.id;
	const quality = getWeaponTier(weapon.tier);
	const stock = offer.loadout; const stockReserves = offer.reserves;
	const price = weaponMarket ? weaponOfferPrice(weapon.id, pricePercent) : offer.price;
	const owned = campaign.fleet.filter(function (mech) { return rigFrameId(mech.frameId) === frame.id; }).length;
	const affordable = campaign.credits >= price;
	const berthsFull = !weaponMarket && campaign.fleet.length >= CARRIER_RIG_BERTHS;
	return [
		{ id: 'catalogue', label: catalogueLabel, scrollable: true, items: [
			...textItems(localCommerceText(terms)),
			...(weaponMarket ? weapons.map(function (item) { return html`<button class="catalogue-item" data-market-weapon=${item.id} data-weapon-tier=${item.tier} style="--item-color:${quality.color}" aria-pressed=${item.id === weapon.id} @click=${function (event: Event) { view.weapon = item.modelId; select(event); }}><span><b>${item.name}</b><small>${weaponClassLabel(item.family, item.size)} · ${campaign.inventory[item.id]} owned</small></span><span>${creditsLabel(weaponOfferPrice(item.id, pricePercent))}</span></button>`; }) : rigs.map(function ({ frame: item, offer: listing }) { return html`<button class="catalogue-item" data-market-frame=${item.id} style="--item-color:${item.color}" aria-pressed=${item.id === frame.id} @click=${function (event: Event) { view.frame = item.id; select(event); }}><span><b>${item.chassisName} ${item.variant}</b><small>${item.mass}T · ${integrityLabel(listing.integrity)} hull</small></span><span>${creditsLabel(listing.price)}</span></button>`; })),
			...textItems(weaponMarket ? 'Stock changes after a jump or contract settlement. Purchases arrive in stores for a Rig Bay refit.' : 'Stock changes after a jump or contract settlement. Higher company ranks unlock pricier rigs. Purchase prices reflect hull damage.'),
		] },
		{ id: 'details', label: 'Item details', items: weaponMarket ? [
			html`<span class="eyebrow">${weapon.type.toUpperCase()}</span><h2 style="color:${weapon.color}">${weapon.name}</h2>`,
			...textItems(`${weaponClassLabel(weapon.family, weapon.size)} weapon. ${weapon.description}`),
			html`<dl class="frame-specifications"><dt>${weapon.kind === 'laser' ? 'DAMAGE / SECOND' : 'DAMAGE / ROUND'}</dt><dd>${weapon.damage.toFixed(1)}</dd><dt>FIRING CYCLE</dt><dd>${weapon.kind === 'laser' ? 'Continuous beam' : `${weapon.interval.toFixed(3)} s / ${weapon.projectiles} round${weapon.projectiles === 1 ? '' : 's'}`}</dd><dt>RANGE</dt><dd>${weapon.range.toFixed(0)} m</dd></dl>`,
			html`<dl class="frame-specifications"><dt>HEAT / SUSTAINED</dt><dd>${sustainedHeat(weapon).toFixed(1)} / second</dd><dt>HARDWARE</dt><dd>${massLabel(weapon.mass)}</dd><dt>${weapon.kind === 'laser' ? 'BEAM' : 'PROJECTILE SPEED'}</dt><dd>${weapon.kind === 'laser' ? 'Instant' : `${weapon.speed.toFixed(0)} m/s`}</dd><dt>SPREAD</dt><dd>${weapon.spread > 0 ? `${(weapon.spread * 180 / Math.PI).toFixed(2)}°` : 'Precise'}</dd></dl>`,
			...textItems(weapon.ammunition ? `AMMUNITION: ${weapon.ammunition.defaultLoad} standard / ${weapon.ammunition.capacity} maximum rounds per mount. ${massLabel(weapon.ammunition.mass)} per round; ${massLabel(weapon.ammunition.defaultLoad * weapon.ammunition.mass)} standard reserve. Free replenishment between sorties.` : 'AMMUNITION INDEPENDENT: no rounds required. Weapons lock at 100 heat and recover at 35.'),
			...PLAYABLE_FRAMES.filter(function (definition) { return definition.variant === 'A'; }).flatMap(function (chassis) {
				const compatible = PLAYABLE_FRAMES.filter(function (definition) { return definition.chassisId === chassis.chassisId && getHardpoints(definition.id).some(function (_hardpoint, slot) { return canEquipWeapon(definition.id, slot, weapon.id); }); });
				return compatible.length ? textItems(`Compatible: ${chassis.chassisName} ${compatible.map(function (definition) { return definition.variant; }).join(' / ')}.`) : [];
			}),
			html`<dl class="frame-specifications"><dt>OWNED</dt><dd>${campaign.inventory[weapon.id]}</dd><dt>IN STORES</dt><dd>${availableWeapons(campaign, weapon.id)}</dd></dl>`,
		] : [
			html`<div class="market-rig-heading"><div><span class="eyebrow">${frame.mass}T / ${frame.role.toUpperCase()}</span><h2>${frame.chassisName} ${frame.variant}</h2><p class="workspace-copy">${frame.variantName} · ${owned} owned</p></div><canvas data-market-model=${frame.id} aria-label=${`${frame.name} rig preview`}></canvas></div>`,
			renderHullIntegrity(offer.integrity),
			html`<dl class="frame-specifications"><dt>FULL REPAIR</dt><dd>${creditsLabel(offer.restorationCost)} · ${daysLabel(repairDays(offer.integrity))}</dd></dl>`,
			...textItems(frame.description), ...textItems(frame.tradeoff),
			html`<dl class="frame-specifications"><dt>BASE MASS</dt><dd>${massLabel(frame.mass)}</dd><dt>RECOMMENDED WEIGHT</dt><dd>${massLabel(frame.recommendedMass)}</dd></dl>`,
			...textItems(hardpointSummary(frame.id)),
			html`<div><span class="eyebrow">INCLUDED LOADOUT</span><dl class="frame-specifications market-loadout">${getHardpoints(frame.id).map(function (hardpoint, index) {
				const id = stock[index]; const item = id ? getWeapon(id) : undefined;
				return html`<dt>${hardpoint.name}</dt><dd>${item?.name ?? 'Empty'}${item?.ammunition ? ` · ${stockReserves[index] ?? 0} rounds` : item ? ' · energy' : ''}</dd>`;
			})}</dl></div>`,
			...textItems(`STOCK: ${loadSummary(frame.id, stock, stockReserves)}`),
		], actions: html`${berthsFull ? html`<small class="market-shortfall">Rig berths full · ${campaign.fleet.length} / ${CARRIER_RIG_BERTHS}</small>` : !affordable ? html`<small class="market-shortfall">Need ${creditsLabel(price - campaign.credits)} more</small>` : ''}<button class="secondary" @click=${returnToCatalogue}>← CATALOGUE</button><button class="primary purchase-button" data-buy-weapon=${weaponMarket ? weapon.id : ''} data-buy-frame=${weaponMarket ? '' : frame.id} ?disabled=${berthsFull || !affordable || Boolean(campaign.deployed)} @click=${function () { if (weaponMarket) actions.buyWeapon(weapon.id); else actions.buyFrame(frame.id); }}>BUY · ${creditsLabel(price)}</button>` },
	];
};

export const reviewEngineeringAdvance = function (campaign: Campaign) {
	const { entries, issues } = reviewFleetDay(campaign);
	const waiting = !campaign.active && issues.length > 0;
	const live = waiting || campaign.active ? undefined : entries.find(function (entry) { return entry.live; });
	const summary = waiting ? `${issues.join(' ')} New orders stay on hold while Engineering and travel progress.`
		: live ? `Launch ${live.operation.contract.title} and settle the fleet day on your return.`
		: campaign.active ? 'Progress Engineering and travel before deploying the accepted contract.' : 'Execute fleet orders, travel and Engineering.';
	return { waiting, live, summary };
};

const engineeringPanes = function (campaign: Campaign, actions: CompanyActions): WorkspacePane[] {
	const ordered = [...campaign.workOrders].sort(function (a, b) { return a.readyDay - b.readyDay; });
	const next = ordered[0];
	const upkeep = monthlyUpkeepBreakdown(campaign);
	const fleetBill = fleetUpkeepBreakdown(actions.fleetCampaign).total;
	const decision = campaign.events?.last;
	const terms = localCommerce(campaign);
	const advance = reviewEngineeringAdvance(actions.fleetCampaign);
	const advanceToCompletion = function (days: number) {
		return advance.live ? 'DEPLOY & ADVANCE DAY' : `ADVANCE TO COMPLETION · ${daysLabel(days)}`;
	};
	return [
		{ id: 'calendar', label: 'Calendar', items: [
			html`<span class="eyebrow">SHIP CALENDAR</span><h2>DAY ${String(campaign.day).padStart(2, '0')}</h2>`,
			html`<div data-monthly-upkeep><p class="workspace-copy"><b>Monthly upkeep · ${creditsLabel(upkeep.total)} due day ${nextUpkeepDay(campaign.day)}</b></p>
				<dl class="frame-specifications"><dt>Rig maintenance</dt><dd>${creditsLabel(upkeep.rigs)}</dd>
				<dt>Hired-pilot payroll</dt><dd>${creditsLabel(upkeep.payroll)}</dd>
				<dt>${campaign.transports.length} transport ${campaign.transports.length === 1 ? 'hull' : 'hulls'} × ${creditsLabel(TRANSPORT_MONTHLY_UPKEEP)}</dt><dd>${creditsLabel(upkeep.transports)}</dd></dl>
				<p class="workspace-copy">${actions.fleetCampaign.carriers?.length ? `Fleet total · ${creditsLabel(fleetBill)}. ` : ''}Charged every ${UPKEEP_MONTH_DAYS} days, including idle months.</p></div>`,
			...textItems(next ? `Next completion: ${rigName(next.frameId)} on day ${next.readyDay}. ${ordered.length} active work orders.` : 'No scheduled work. Your crews are standing by.'),
			...textItems(advance.summary),
			...textItems('Ammunition reserve changes take no workshop time. Selected loads replenish free at deployment; no ammunition is bought or stocked.'),
			...textItems('Each frame has its own crew. Repairs and refits progress in parallel, completing on the ship calendar.'),
			...((campaign.upkeepOwed ?? 0) > 0 ? textItems(`${creditsLabel(campaign.upkeepOwed ?? 0)} unpaid. Carried forward until funds allow.`) : []),
			...((campaign.repairDebt ?? 0) > 0 ? textItems(`${creditsLabel(campaign.repairDebt ?? 0)} in recovery repair debt. Repaid from up to 25% of each successful contract payout.`) : []),
			...textItems('The fleet shares one calendar. Each day progresses travel, work orders and posting timers. Fronts can shift while you wait.'),
			...(decision ? [html`<article class="workspace-copy" data-last-decision><span class="eyebrow">Ship log · Day ${decision.day}</span><h3>${decision.title}</h3><p><b>${decision.choice}</b> · ${decision.outcome}</p></article>`] : []),
		], actions: html`<button id="advance-day" class="secondary" ?disabled=${Boolean(campaign.deployed)} @click=${function () { actions.advanceDays(1); }}>${advance.live ? 'DEPLOY & ADVANCE DAY' : 'ADVANCE 1 DAY'}</button>${!advance.live ? html`<button id="advance-work" class="primary" ?disabled=${!next || Boolean(campaign.deployed)} @click=${function () { if (next) actions.advanceDays(next.readyDay - campaign.day); }}>${next ? advanceToCompletion(next.readyDay - campaign.day) : 'NO WORK PENDING'}</button>` : nothing}` },
		{ id: 'orders', label: 'Work orders', scrollable: true, items: ordered.length === 0 ? [html`<div class="company-empty"><b>ALL BAYS CLEAR</b><p>Schedule repairs in Condition or plan a refit in the Rig Bay.</p></div>`] : [
			...textItems(`${advance.summary} Advancing stops early for arrivals, contract reports or decisions.`),
			...(campaign.transit ? textItems('Cancelling work is available on arrival. Scheduled work continues during travel.') : []),
			...ordered.flatMap(function (order) {
				const frame = getFrame(rigFrameId(order.frameId)); const total = order.readyDay - order.startedDay;
				return [html`<article class="work-order" data-work-order=${order.frameId}><div class="work-order-heading"><div><span class="eyebrow">${order.kind === 'repair' ? 'RESTORATION' : 'WEAPON REFIT'}</span><h3>${rigName(order.frameId)}</h3></div><strong>${daysLabel(order.readyDay - campaign.day)}</strong></div><div class="work-order-dates"><span>STARTED ${order.startedDay}</span><b>READY DAY ${order.readyDay}</b></div><div class="track"><i style="width:${total > 0 ? (campaign.day - order.startedDay) / total * 100 : 100}%"></i></div></article>`, html`<div class="work-order-actions"><button class="primary" data-advance-work=${order.frameId} ?disabled=${Boolean(campaign.deployed)} @click=${function () { actions.advanceDays(order.readyDay - campaign.day); }}>${advanceToCompletion(order.readyDay - campaign.day)}</button><button class="secondary" data-cancel-work=${order.frameId} ?disabled=${Boolean(campaign.transit) || Boolean(campaign.deployed)} @click=${function () { actions.cancelWork(order.frameId); }}>CANCEL ${rigName(order.frameId)} ORDER</button></div>`, ...textItems(order.kind === 'repair' ? `${frame.name}: restore integrity to ${order.targetIntegrity}%. Weapons stay installed.` : `${frame.name} refit: ${order.loadout.map(function (weapon, index) { const hardpoint = getHardpoints(frame.id)[index]; return `${index + 1}. ${hardpoint?.name ?? 'Mount'}${hardpoint ? ` (${weaponClassLabel(hardpoint.family, hardpoint.maxSize)})` : ''}: ${weapon ? getWeapon(weapon).name : 'Empty'}`; }).join(' · ')}`), ...(order.kind === 'refit' ? textItems(`PENDING: ${loadSummary(frame.id, order.loadout, order.reserves)} ${supplySummary(order.loadout, order.reserves)}`) : [])];
			})].concat(textItems('Cancellation refunds repair payments and leaves the original condition and loadout unchanged. Elapsed days are not refunded.')), actions: html`<button class="secondary" @click=${function () { actions.navigate('mechbay'); }}>RETURN TO RIG BAY →</button>` },
		{ id: 'condition', label: 'Condition', scrollable: true, items: [
			...textItems(localCommerceText(terms)),
			...campaign.fleet.map(function (mech) {
				const order = workOrderFor(campaign, mech.frameId);
				const quote = campaign.transit ? undefined : quoteRepair(campaign, mech.frameId);
				const deferred = order?.kind === 'repair' ? order.payment?.deferred : 0;
				const refused = terms.pricePercent === null && mech.integrity < 100;
				const status = order ? `${order.kind === 'repair' ? `Repair to ${order.targetIntegrity}%` : 'Refit'} · ready day ${order.readyDay}${deferred ? ` · ${creditsLabel(deferred)} deferred` : ''}`
					: campaign.transit && mech.integrity < 100 ? 'Repair services resume on arrival.' : quote ? `Full repair · ${creditsLabel(quote.cost)} · ${daysLabel(quote.days)}` : refused ? 'Local repairs refused.' : 'Fully serviced.';
				const label = order ? 'WORK IN PROGRESS' : quote ? 'REPAIR OPTIONS' : campaign.transit && mech.integrity < 100 ? 'IN TRANSIT' : refused ? 'REPAIR REFUSED' : 'FRAME INTACT';
				return html`<div class="maintenance-entry">
					<article class="maintenance-frame" data-maintenance-frame=${mech.frameId}><div><b>${rigName(mech.frameId)}</b></div>${renderHullIntegrity(mech.integrity)}<p>${status}</p></article>
					<button class="secondary" data-repair-frame=${mech.frameId} ?disabled=${!quote || Boolean(campaign.deployed)} @click=${function () { actions.repair(mech.frameId); }}>${rigName(mech.frameId)} · ${label}</button>
				</div>`;
			}), ...(terms.pricePercent === null ? [] : textItems('Choose a target hull. Each 20 points restored takes one day, rounded up. Recovering a wreck adds a one-time charge of 25% of its chassis price before the local price adjustment. If no rig can deploy, Engineering can defer the balance on one recovery repair.')),
		], actions: html`<button class="secondary" @click=${function () { actions.navigate('mechbay'); }}>RIG BAY →</button>` },
	];
};

export const renderCompany = function (root: HTMLElement, campaign: Campaign, screen: CompanyScreen, editor: CompanyEditor, saved: boolean, actions: CompanyActions) {
	const compact = window.matchMedia('(max-width: 760px), (max-width: 950px) and (max-height: 520px)').matches;
	let view = views.get(root);
	if (!view) { view = { kind: 'weapons', transport: 'pod', weapon: 'autocannon', frame: 'warden', slot: null }; views.set(root, view); }
	const previousSlot = view.slot;
	const previousSale = view.sale;
	view.slot = editor.slot;
	const refresh = function () { renderCompany(root, campaign, screen, editor, saved, actions); };
	const selectAssignment = function (picker?: AssignmentPicker) {
		const previous = view.assignment;
		if (picker) view.assignment = picker; else delete view.assignment;
		refresh();
		selectWorkspacePane(root, picker ? 'assignment' : 'squad', true);
		const target = picker ? root.querySelector<HTMLElement>('[data-pane="assignment"] .equipment-choice[aria-pressed="true"]:not(:disabled)')
			?? root.querySelector<HTMLElement>('[data-pane="assignment"] button:not(:disabled)')
			: previous && root.querySelector<HTMLElement>(`[data-choose-${previous.kind}="${previous.slot}"]`);
		if (target) { revealWorkspaceElement(target); target.focus({ preventScroll: true }); }
	};
	const panes = screen === 'mechbay' ? mechBayPanes(campaign, editor, actions)
		: screen === 'market' ? marketPanes(root, campaign, view, actions, refresh)
		: screen === 'pilots' ? pilotPanes(campaign, actions)
		: screen === 'deploy' ? deploymentPanes(campaign, actions, view.assignment, selectAssignment, function () { selectAssignment(); })
		: engineeringPanes(campaign, actions);
	const locked = screen === 'mechbay' && editor.slot !== null || screen === 'deploy' && view.assignment !== undefined;
	root.dataset['picker'] = String(locked);
	const footer = html`<footer class="bridge-footer"><div><button ?disabled=${locked} @click=${actions.handbook}>HANDBOOK</button><button ?disabled=${locked} @click=${actions.settings}>SETTINGS</button><button data-touch-menu-action ?disabled=${locked} @click=${actions.title}>RETURN TO TITLE</button></div><span class="company-notice" role="status">${editor.notice}</span><span class="ship-controller-status" hidden></span><span class=${saved ? 'save-notice' : 'save-notice storage-warning'}>${saved ? 'COMPANY SAVED' : 'STORAGE UNAVAILABLE · SESSION ONLY'}</span></footer>`;
	const mech = getOwnedMech(campaign); const frame = mech ? getFrame(rigFrameId(mech.frameId)) : undefined;
	const order = mech ? workOrderFor(campaign, mech.frameId) : undefined;
	const repair = screen === 'mechbay' && mech && !campaign.transit ? quoteRepair(campaign, mech.frameId) : undefined;
	const repairRefused = screen === 'mechbay' && mech && mech.integrity < 100 && localCommerce(campaign).pricePercent === null;
	const installedWeight = mech && frame ? frameWeight(frame.id, loadedMounts(mech.loadout, mech.reserves)) : undefined;
	const hero = screen === 'mechbay' && mech && frame ? html`
		<div class="hangar-heading"><div><span class="eyebrow">${frame.mass}T / ${frame.variantName}</span><h2>${rigName(mech.frameId)} <small>/ ${frame.designation}</small></h2></div>${supportsMechSkin(frame.id) ? html`<button class="hangar-livery" ?disabled=${locked || Boolean(campaign.deployed)} @click=${function () { selectWorkspacePane(root, 'livery'); const target = root.querySelector<HTMLElement>('[data-mech-skin][aria-pressed="true"]'); if (target) { revealWorkspaceElement(target); target.focus({ preventScroll: true }); } }}>LIVERY</button>` : html`<span class="eyebrow">${assignedPilot(campaign, mech.frameId) ?? 'UNASSIGNED'}</span>`}</div>
		<div class="hangar-model"><canvas data-hangar-frame=${frame.id} aria-label=${`${frame.name} frame preview`}></canvas><span class="hangar-fallback">${frame.name} / ${frame.role}</span><span class="mount-pin" aria-hidden="true" hidden></span></div>
		<div class="hangar-service">
			${renderHullIntegrity(mech.integrity)}
			${order ? html`<button class="secondary hull-repair" ?disabled=${locked} @click=${function () { actions.navigate('engineering'); }}>VIEW ${order.kind === 'repair' ? 'REPAIRS' : 'REFIT'}<small>READY DAY ${order.readyDay}</small></button>` : repair ? html`<button class="secondary hull-repair" data-quick-repair=${mech.frameId} ?disabled=${locked || Boolean(campaign.deployed)} @click=${function () { actions.repair(mech.frameId); }}>REPAIR OPTIONS<small>FULL · ${creditsLabel(repair.cost)} · ${daysLabel(repair.days)}</small></button>` : repairRefused ? html`<small>LOCAL REPAIRS REFUSED</small>` : nothing}
		</div>
		<div class="hangar-specs"><div><small>LOADED CRUISE</small><b>${installedWeight?.speed.toFixed(1)}<em>m/s</em></b></div><div><small>COOLING</small><b>${frame.cooling}<em>heat/s</em></b></div></div>
	` : undefined;
	const selectMarketTab = function (kind: CompanyView['kind']) {
		const changed = view.kind !== kind;
		view.kind = kind;
		refresh();
		if (changed && !compact) selectWorkspacePane(root, 'details', true);
	};
	const departmentViews = screen === 'market' ? [
		{ id: 'weapons', label: 'Weapons', panes: compact ? ['catalogue'] : ['catalogue', 'details'], select: function () { selectMarketTab('weapons'); } },
		{ id: 'rigs', label: 'Rigs', panes: compact ? ['catalogue'] : ['catalogue', 'details'], select: function () { selectMarketTab('rigs'); } },
		{ id: 'transports', label: 'Transports', panes: compact ? ['catalogue'] : ['catalogue', 'details'], select: function () { selectMarketTab('transports'); } },
		{ id: 'sell', label: 'Sell', panes: compact ? ['catalogue'] : ['catalogue', 'details'], select: function () { selectMarketTab('sell'); } },
		...(compact ? [{ id: 'details', label: 'Details', parentTab: view.kind, panes: ['details'] }] : []),
	] : screen === 'mechbay' ? [
		{ id: 'fleet', label: 'Rigs', panes: ['fleet'] }, { id: 'loadout', label: 'Loadout', panes: ['loadout'] }, { id: 'condition', label: 'Condition', panes: ['condition'] },
		...(frame && supportsMechSkin(frame.id) ? [{ id: 'livery', label: 'Livery', panes: ['livery'] }] : []),
	] : screen === 'engineering' ? [
		{ id: 'orders', label: 'Work orders', panes: ['orders'] }, { id: 'condition', label: 'Condition', panes: ['condition'] }, { id: 'calendar', label: 'Calendar', panes: ['calendar'] },
	] : panes.map(function (pane) { return { id: pane.id, label: pane.id === 'assignment' ? 'Assignment' : pane.label, panes: [pane.id] }; });
	renderWorkspace(root, renderShipHeader(campaign, screen, actions, locked), panes, footer, screen === 'mechbay' ? 'loadout' : screen === 'market' ? view.kind : departmentViews[0]?.id ?? '', departmentViews, hero);
	if (screen === 'market' && view.kind === 'sell' && previousSale && previousSale !== view.sale) {
		selectWorkspacePane(root, 'sell');
		const row = root.querySelector<HTMLElement>('.catalogue-item[aria-pressed="true"]');
		if (row) { revealWorkspaceElement(row); row.focus({ preventScroll: true }); }
	}
	if (screen === 'mechbay' && (editor.slot !== previousSlot || editor.slot !== null)) selectWorkspacePane(root, 'loadout');
};

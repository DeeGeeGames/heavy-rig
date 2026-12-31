import { rarityLabel } from './rarity-ui';
import { html, nothing } from 'lit-html';
import type { Campaign } from './campaign';
import { quoteEnhancementSale, workOrderFor, type OwnedMech } from './company';
import type { CompanyActions } from './company-ui';
import { loadSummary } from './loadout-ui';
import { getMarketEnhancements } from './market';
import { focusMenuControl } from './menu-focus';
import { rigStats } from './rig-stats';
import { rigFrameId, rigName, spentPoints, stackable, starterBuild, TUNING_ATTRIBUTES, type Enhancement, type RigBuild } from './rigs';
import { gearName, gearValue, newPlan, quoteWorkshop, reserveGear, sameGear, STAT_NAMES, type WorkshopPlan } from './workshop';
import { revealWorkspaceElement, textItems, type WorkspacePane } from './workspace';

const credits = function (amount: number) { return `${amount.toLocaleString()} CR`; };
const percent = function (fraction: number) { return `${Math.round(fraction * 1_000) / 10}%`; };
const capacityText = function (build: RigBuild) {
	return `${spentPoints(build.tuning)}/${build.points} tuned · ${build.equipment.length}/${build.slots} slots`;
};
export const gearEffect = function (item: Enhancement): string {
	if (item.condition === 'destroyed') return 'Destroyed · scrap to free this slot';
	const stats = rigStats({ ...starterBuild(), equipment: [item] });
	switch (item.kind) {
		case 'ammo': return `+${percent(stats.ammo - 1)} ammo capacity · load extra rounds in Loadout`;
		case 'sinks': return `+${percent(stats.cooling - 1)} heat dissipation`;
		case 'plating': return `+${percent(stats.armor - 1)} section armor`;
		case 'boost': return `Enables boost · ${percent(stats.boost)} thrust`;
		case 'radar': return `+${percent(stats.radar - 1)} radar range`;
		case 'targeting': return `−${percent(1 - stats.spread)} spread`;
		case 'guidance': return `+${percent(stats.tracking - 1)} missile tracking`;
		case 'stabilizers': return `−${percent(1 - stats.recoil)} recoil`;
		case 'coolant': return `Once per sortie, purge ${percent(stats.coolant)} of maximum heat to avert shutdown`;
		case 'ecm': return `Hostile locks take ${percent(stats.ecm)} longer against you and allies within ${stats.ecmRadius} m`;
	}
};
const buildText = function (build: RigBuild) {
	const tuning = TUNING_ATTRIBUTES.flatMap(function (stat) {
		return build.tuning[stat] ? [`${STAT_NAMES[stat]} ${build.tuning[stat]}`] : [];
	});
	return [capacityText(build), tuning.join(' · ') || 'Untuned', build.equipment.map(gearName).join(' · ') || 'Empty slots', rigStats(build).boost ? '' : 'No boost'].filter(Boolean).join(' / ');
};
export const capacityLabel = function (build: RigBuild) {
	return html`${rarityLabel(build.rarity)} · ${capacityText(build)}`;
};
export const buildDetails = function (build: RigBuild) {
	return html`${rarityLabel(build.rarity)} · ${buildText(build)}`;
};
export const buildItems = function (build: RigBuild, lead = '') {
	return textItems({ prefix: html`${lead}${rarityLabel(build.rarity)} · `, text: buildText(build) });
};
const change = function (current: number, target: number) {
	const label = function (value: number) { return '+' + percent(value - 1); };
	return current === target ? label(current) : `${label(current)} → ${label(target)}`;
};
// The two Workshop tabs edit the same plan. A replacement rig instance
// (work completed, damage applied or save loaded) starts a clean draft.
const drafts = new WeakMap<OwnedMech, WorkshopPlan>();
const gearKey = function (item: Enhancement) { return `${item.kind}-${item.quality}-${item.condition}`; };

export const workshopPane = function (campaign: Campaign, actions: CompanyActions, refresh: () => void, weaponDraft: boolean): WorkspacePane {
	const pane = { id: 'workshop', label: 'Workshop', scrollable: true };
	const mech = campaign.fleet.find(function (rig) { return rig.frameId === campaign.selectedFrame; });
	if (!mech) return { ...pane, items: textItems('Select a rig in the Rig Bay.') };
	const order = workOrderFor(campaign, mech.frameId);
	if (order) drafts.delete(mech);
	const plan = order?.kind === 'workshop' ? order.plan : drafts.get(mech) ?? newPlan(mech);
	const quote = quoteWorkshop(mech, plan);
	const current = mech.build, next = quote?.target ?? current;
	const remaining = current.points - spentPoints(next.tuning);
	const room = next.slots - next.equipment.length;
	const stats = rigStats(current), target = rigStats(next);
	const spare = reserveGear(campaign.enhancements ?? [], plan.install);
	const locked = Boolean(order || campaign.deployed || campaign.transit || weaponDraft);
	const issue = order ? `${order.kind.toUpperCase()} · locked until day ${order.readyDay}` : campaign.transit ? 'Dock to schedule work.'
		: campaign.deployed ? 'Finish the deployment first.' : weaponDraft ? 'Queue or discard your weapon draft before tuning.'
		: !spare ? 'Reserved gear changed. Revise this draft.' : !quote ? 'Invalid build.' : campaign.credits < quote.cost ? `Short by ${credits(quote.cost - campaign.credits)}` : '';
	const stage = function (edit: Partial<WorkshopPlan> | undefined, preferred?: string) {
		const focused = document.activeElement;
		const root = focused?.closest('.workspace');
		const row = focused?.closest('.workshop-level');
		if (edit) drafts.set(mech, { ...plan, ...edit });
		else drafts.delete(mech);
		refresh();
		// Fitting moves a module between lists. Lit can remove the old control
		// or reuse its node for a different item, so follow the edited copy.
		const pane = root?.querySelector('[data-pane="workshop"]:not([hidden])');
		if (!pane) return;
		if (!preferred && focused instanceof HTMLElement && focused === document.activeElement && focused.matches(':enabled')) {
			// A shortfall message can shrink the list without firing focusin.
			revealWorkspaceElement(focused);
			return;
		}
		const target = (preferred ? pane.querySelector<HTMLElement>(preferred) : row?.querySelector<HTMLElement>('button:enabled'))
			?? pane.querySelector<HTMLElement>('[data-queue-workshop]:enabled')
			?? pane.querySelector<HTMLElement>('.pane-actions button:enabled')
			?? pane.querySelector<HTMLElement>('button:enabled');
		if (target) focusMenuControl(target);
	};
	const toggle = function (list: readonly number[], slot: number) { return list.includes(slot) ? list.filter(function (index) { return index !== slot; }) : [...list, slot]; };
	const gear = current.equipment.map(function (item, slot) {
		const removed = plan.remove.includes(slot), repaired = plan.repair.includes(slot);
		return html`<div class="workshop-module"><div><b>${gearName(item)}</b><small>${gearEffect(item)}</small></div>
			${item.condition === 'damaged' ? html`<button data-repair-module=${slot} aria-pressed=${repaired} ?disabled=${locked || removed}
				@click=${function () { stage({ repair: toggle(plan.repair, slot) }); }}>${repaired ? 'Undo repair' : 'Repair'}</button>` : nothing}
			<button data-remove-module=${slot} aria-pressed=${removed} ?disabled=${locked || repaired}
				@click=${function () { stage({ remove: toggle(plan.remove, slot) }); }}>${removed ? 'Undo' : item.condition === 'destroyed' ? 'Scrap' : 'Remove'}</button></div>`;
	});
	const draft = Boolean(quote?.days && !order);
	return { ...pane, items: [
		html`<div class="workshop-title"><span class="eyebrow">${rarityLabel(current.rarity)} / ${rigName(mech.frameId)}</span>
			<b>${remaining} of ${current.points} points free · ${room} of ${current.slots} slots free</b></div>`,
		...TUNING_ATTRIBUTES.map(function (stat) {
			const level = next.tuning[stat];
			const edit = function (delta: number) { stage({ tuning: { ...plan.tuning, [stat]: level + delta } }); };
			return html`<div class="workshop-level"><div><b>${STAT_NAMES[stat]}</b><small>${change(stats[stat], target[stat])}</small></div>
				<button data-reduce=${stat} ?disabled=${locked || !level} @click=${function () { edit(-1); }}>−</button>
				<strong>${level}/5</strong><button data-increase=${stat} ?disabled=${locked || level >= 5 || !remaining} @click=${function () { edit(1); }}>+</button></div>`;
		}),
		...textItems('Tuning adds 2, 5, 9, 14 or 20% to the base stat. Removing a level takes the same time at half the price.'),
		html`<span class="eyebrow">Enhancement slots · ${target.boost ? `${percent(target.boost)} boost` : 'No boost'}</span>`,
		...gear,
		...plan.install.map(function (item, index) {
			return html`<div class="workshop-module"><div><b>+ ${gearName(item)}</b><small>${gearEffect(item)}</small></div>
				<button data-undo-install=${index} ?disabled=${locked} @click=${function () {
					stage({ install: plan.install.filter(function (_, i) { return i !== index; }) }, `[data-fit="${gearKey(item)}"]:enabled`);
				}}>Undo</button></div>`;
		}),
		...textItems('One slot per item. Ammo, sinks and plating stack. Remove an installed module to reuse it on another rig. Boost needs its own slot.'),
		...(quote?.reserves.some(function (rounds, slot) { return rounds !== mech.reserves[slot]; }) ? textItems('Removing ammo gear reduces your load to the new capacity on completion.') : []),
		...(!locked ? (spare ?? []).map(function (item) {
			const duplicate = !stackable(item.kind) && next.equipment.some(function (entry) { return entry.kind === item.kind; });
			return html`<div class="workshop-module"><div><b>${gearName(item)}</b><small>${gearEffect(item)}</small></div>
				<button data-install-module=${item.kind} data-fit=${gearKey(item)} ?disabled=${!room || duplicate}
					@click=${function () { stage({ install: [...plan.install, item] }, `[data-undo-install="${plan.install.length}"]:enabled`); }}>${duplicate ? 'Unique' : room ? 'Fit' : 'Full'}</button></div>`;
		}) : []),
		...(!locked ? [html`<button class="secondary workshop-shop" data-open-gear @click=${function () { actions.navigate('market', 'gear'); }}>${spare?.length ?? 0} spare · Market gear →</button>`] : []),
		...textItems(`${draft ? 'After work' : 'Load'} · ${loadSummary(rigFrameId(mech.frameId), mech.loadout, quote?.reserves ?? mech.reserves, next)}`),
		...(quote?.days ? [
			html`<span class="eyebrow">${order ? 'Queued' : 'Estimate'} · no deployment until day ${order?.readyDay ?? campaign.day + quote.days}</span>`,
			...quote.lines.map(function (line) { return html`<div class="workshop-line"><span>${line.description}</span><b>${line.days}d · ${credits(line.cost)}</b></div>`; }),
		] : []),
	], actions: html`
		${issue ? html`<small class="workshop-issue">${issue}</small>` : nothing}
		${order ? html`<button class="secondary" @click=${function () { actions.navigate('engineering', 'orders'); }}>Work orders →</button>`
			: draft && quote ? html`<button class="secondary" data-discard-workshop @click=${function () { stage(undefined); }}>Discard</button>
				<button class="primary" data-queue-workshop ?disabled=${Boolean(issue)} @click=${function () { actions.workshop(mech.frameId, plan); }}>Review · ${quote.days}d · ${credits(quote.cost)}</button>`
			: html`<button class="secondary" @click=${function () { actions.navigate('mechbay', 'fleet'); }}>Choose rig →</button>`}
	` };
};

export const gearPanes = function (campaign: Campaign, actions: CompanyActions, commerce: string, selected: Enhancement | undefined, select: (item: Enhancement) => (event: Event) => void, back: () => void): WorkspacePane[] {
	const stock = getMarketEnhancements(campaign);
	const offer = stock.find(function (listing) { return selected && sameGear(selected, listing.item); }) ?? stock[0];
	const catalogue: WorkspacePane = { id: 'catalogue', label: 'Enhancements', scrollable: true, items: [...textItems(commerce), ...stock.map(function ({ item, price }) {
		const inspect = select(item);
		return html`<button class="catalogue-item" data-market-gear=${item.kind} aria-pressed=${offer?.item === item}
			@focus=${inspect} @click=${inspect}><span><b>${gearName(item)}</b><small>${gearEffect(item)}</small></span><span>${credits(price)}</span></button>`;
	})] };
	if (!offer) return [catalogue];
	const { item, price } = offer;
	const short = price - campaign.credits;
	return [catalogue, { id: 'details', label: 'Enhancement details', scrollable: true, items: [
		html`<span class="eyebrow">${stackable(item.kind) ? 'Stackable' : 'One per rig'} · 1 slot · 0 t</span><h3>${gearName(item)}</h3>`,
		...textItems(gearEffect(item)),
		...textItems(`Fit in Rig Bay → Workshop for ${credits(Math.round(gearValue(item) / 10))} and one day. Removal costs ${credits(Math.round(gearValue(item) / 20))} and one day.`),
		html`<button class="secondary workshop-shop" @click=${function () { actions.navigate('mechbay', 'workshop'); }}>Rig Bay workshop →</button>`,
		html`<span class="eyebrow">Loose gear · ${campaign.enhancements?.length ?? 0} in stores</span>`,
		...(campaign.enhancements ?? []).map(function (spare) {
			const sale = quoteEnhancementSale(campaign, spare);
			return html`<div class="workshop-module"><div><b>${gearName(spare)}</b></div>
				<button data-sell-gear=${spare.kind} ?disabled=${Boolean(sale.issue)} @click=${function () { actions.tradeGear(spare, true); }}>Sell · ${credits(sale.price)}</button></div>`;
		}),
	], actions: html`${short > 0 ? html`<small class="market-shortfall">Need ${credits(short)} more</small>` : nothing}
		<button class="secondary" @click=${back}>← Catalogue</button>
		<button class="primary" data-buy-gear=${item.kind} ?disabled=${short > 0 || Boolean(campaign.deployed)}
			@click=${function () { actions.tradeGear(item, false); }}>Buy · ${credits(price)}</button>` }];
};

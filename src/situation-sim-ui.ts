import { html, nothing, render } from 'lit-html';
import { getWeapon } from './arsenal';
import { briefingContent } from './briefing';
import { MISSION_KINDS, PLANETS } from './campaign';
import { BIOME_NAMES, MISSION_NAMES, type MissionKind } from './campaign-types';
import { stagedDefenseBriefing } from './defense-layout';
import type { ChoicePicker } from './choice-picker';
import { getFrame, PLAYABLE_FRAMES, type FrameId } from './frames';
import { HARROW_MAX_RANGE, HARROW_MIN_RANGE, mortarProfile } from './frame-tactics';
import { renderHangarStage } from './hangar-stage-ui';
import { createStarterLoadout } from './hardpoints';
import { directionalControl, focusMenuControl, hasNavigationFocus, menuControls, type MenuDirection } from './menu-focus';
import { getPilot, RECRUIT_IDS, SQUAD_SIZE } from './pilots';
import { MISSION_TIERS } from './reputation';
import { MISSILE_MIN_RANGE } from './simulation';
import { situationContract, type SituationSetup } from './situation-sim';
import { DEFAULT_TIME_OF_DAY, TIME_OF_DAY_NAMES, type TimeOfDay } from './time-of-day';
import { variantsForKind, type MissionChoice, type VariantFlags } from './mission-variants';
import './mission-survey';

interface MissionOption {
	value: MissionChoice;
	label: string;
	terms: { kind: MissionKind } & VariantFlags;
}
const missions = MISSION_KINDS.flatMap(function (kind): MissionOption[] {
	const ordinary = { value: kind, label: MISSION_NAMES[kind], terms: { kind } };
	return [ordinary, ...variantsForKind(kind).map(function (variant) {
		return { value: variant.choice, label: `${MISSION_NAMES[kind]} · ${variant.label}`, terms: { kind, [variant.flag]: true } };
	})];
});
const locations = PLANETS.filter(function (world) {
	return !world.id.startsWith('system-');
}).map(function ({ id, name, biome }) { return { value: id, label: `${name} · ${BIOME_NAMES[biome]}` }; });
const tiers = MISSION_TIERS.map(function ({ tier, name }) { return { value: tier, label: `${tier} · ${name}` }; });
const times = (['dawn', 'day', 'dusk', 'night'] as const).map(function (value) {
	return { value, label: TIME_OF_DAY_NAMES[value], ...(value === 'night' ? { detail: 'Shorter shared sight. Use headlights to reveal the road ahead.' } : {}) };
});
const stockWeapons = function (frame: FrameId) {
	const weapons = new Map<string, { count: number; range: string }>();
	for (const [slot, id] of createStarterLoadout(frame).entries()) {
		const weapon = getWeapon(id);
		const mortar = mortarProfile(frame, slot);
		const name = mortar?.name ?? weapon.name.split(' · ')[0] ?? weapon.name;
		const minimum = mortar ? HARROW_MIN_RANGE : weapon.kind === 'missile' ? MISSILE_MIN_RANGE : 0;
		const maximum = mortar ? HARROW_MAX_RANGE : weapon.range;
		const range = `${minimum ? minimum.toLocaleString() + '–' : ''}${maximum.toLocaleString()} m`;
		weapons.set(name, { count: (weapons.get(name)?.count ?? 0) + 1, range });
	}
	return Array.from(weapons, function ([name, { count, range }]) {
		return { label: count > 1 ? `${count}× ${name}` : name, range };
	});
};
const frames = PLAYABLE_FRAMES.map(function ({ id, name }) {
	const weapons = stockWeapons(id);
	const detail = weapons.map(function (weapon) { return `${weapon.label} ${weapon.range}`.replaceAll(' ', '\u00a0'); }).join(' · ');
	return { value: id, label: name, detail, weapons };
});

export const mountSituationSetup = function (root: HTMLElement, team: HTMLElement, picker: ChoicePicker, trialSeed?: number) {
	let fieldSeed = trialSeed ?? 0;
	const trial = trialSeed !== undefined;
	const initialMission = missions.find(function (option) { return option.value === (trial ? 'reserve-recovery' : 'duel'); });
	if (!initialMission) throw new Error('Missing default simulator mission');
	let mission = initialMission;
	let activeSlot = 0;
	let inspectionVisible = false;
	const thumbnails = new Map<FrameId, string>();
	let setup: Pick<SituationSetup, 'planetId' | 'tier' | 'frame' | 'wing'> & { timeOfDay: TimeOfDay } = {
		planetId: trial ? 'galeward' : 'meridian', tier: 1, frame: 'kestrel',
		timeOfDay: DEFAULT_TIME_OF_DAY,
		wing: Array.from({ length: SQUAD_SIZE - 1 }, function (_, slot) {
			return { pilotId: trial && slot === 0 ? 'kite' : null, frame: 'kestrel' };
		}),
	};
	const selection = function (): SituationSetup { return { ...setup, ...mission.terms }; };
	const showSurvey = function () { return mission.value !== mission.terms.kind || mission.terms.kind === 'escort'; };
	const update = function (changes: Partial<typeof setup>) {
		setup = { ...setup, ...changes };
		refresh();
		refreshTeam();
	};
	const updateSlot = function (slot: number, changes: Partial<SituationSetup['wing'][number]>) {
		update({ wing: setup.wing.map(function (member, index) { return index === slot ? { ...member, ...changes } : member; }) });
	};
	const refresh = function () {
		const contract = situationContract(selection(), fieldSeed);
		// The original contract text is also part of saved job verification.
		const orders = mission.value === 'clearance' || mission.value === 'raid' ? briefingContent(contract).orders : undefined;
		const briefing = orders ? [...orders.steps, orders.optional].join(' ') : contract.briefing;
		render(html`
			<div class="situation-plan">
				<div class="situation-conditions">
					${picker.field('situation-mission', 'Mission type', mission.value, missions, function (choice) {
						const option = missions.find(function (item) { return item.value === choice; });
						if (option) { mission = option; refresh(); refreshTeam(); }
					})}
					${picker.field('situation-location', 'Location', setup.planetId, locations, function (planetId) { update({ planetId }); })}
					${picker.field('situation-tier', 'Threat tier', setup.tier, tiers, function (tier) { update({ tier }); })}
					${picker.field('situation-time-of-day', 'Time of day', setup.timeOfDay, times, function (timeOfDay) { update({ timeOfDay }); })}
				</div>
				<p class="situation-briefing">${contract.kind === 'defend' ? `${stagedDefenseBriefing(contract.tier)} ` : ''}${briefing}</p>
				${showSurvey() ? html`<mission-survey .contract=${contract}></mission-survey>` : ''}
			</div>
		`, root);
	};
	const members = function () {
		return [
			{ callsign: 'Commander', frameId: setup.frame },
			...setup.wing.map(function ({ pilotId, frame }) {
				return { callsign: pilotId ? getPilot(pilotId).callsign : 'Open slot', frameId: pilotId ? frame : undefined };
			}),
		];
	};
	const selectSlot = function (index: number) {
		if (index === activeSlot) return;
		activeSlot = index;
		refreshTeam();
	};
	const focusEditor = function () {
		const field = team.querySelector<HTMLButtonElement>('.instant-inspection-actions button:enabled');
		if (field) focusMenuControl(field);
	};
	const refreshTeam = function () {
		const roster = members();
		const selected = roster[activeSlot] ?? roster[0];
		if (!selected) return;
		const frame = selected.frameId && getFrame(selected.frameId);
		const weapons = frames.find(function (option) { return option.value === selected.frameId; })?.weapons;
		const wingSlot = activeSlot - 1;
		const member = setup.wing[wingSlot];
		const pilots = [{ value: null, label: 'Empty slot' }, ...RECRUIT_IDS.map(function (id) {
			const { callsign, specialty } = getPilot(id);
			return { value: id, label: `${callsign} · ${specialty}`, disabled: setup.wing.some(function (other, index) { return other.pilotId === id && index !== wingSlot; }) };
		})];
		const number = String(activeSlot + 1).padStart(2, '0');
		const world = PLANETS.find(function (planet) { return planet.id === setup.planetId; });
		const tier = MISSION_TIERS.find(function (entry) { return entry.tier === setup.tier; });
		render(html`
			<div class="instant-team-heading">
				<div><span class="eyebrow">Squad deployment</span><h2>Configure team</h2></div>
				<p><strong>${mission.label}</strong><small>${world?.name} · Tier ${setup.tier} / ${tier?.name} · ${TIME_OF_DAY_NAMES[setup.timeOfDay]}</small></p>
			</div>
			<div class="instant-team-body">
				<div class="instant-roster">
					<div class="instant-roster-heading"><h3>Squad roster</h3><small>${roster.filter(function (item) { return item.frameId; }).length} / ${roster.length} slots</small></div>
					<div class="instant-roster-slots">
						${roster.map(function ({ callsign, frameId }, index) {
							const rig = frameId && getFrame(frameId);
							const thumbnail = frameId && thumbnails.get(frameId);
							return html`<button id=${`instant-slot-${index + 1}`} type="button"
								aria-pressed=${activeSlot === index} data-menu-initial=${activeSlot === index ? '' : nothing}
								@focus=${function (event: FocusEvent) { if (hasNavigationFocus(event.currentTarget)) selectSlot(index); }}
								@click=${function () { selectSlot(index); if (team.closest('.using-gamepad')) focusEditor(); }}>
								<span class="instant-slot-number">${String(index + 1).padStart(2, '0')}</span>
								<span class="instant-slot-thumb">${thumbnail ? html`<img src=${thumbnail} alt="">` : frameId ? '◇' : '+'}</span>
								<span><b>${callsign}</b><small>${rig ? `${rig.chassisName} ${rig.variant}` : 'Add pilot'}</small></span>
								<span aria-hidden="true">›</span>
							</button>`;
						})}
					</div>
					${weapons ? html`<div class="instant-stock">
						<div><strong>Stock weapons</strong><span>Range</span></div>
						${weapons.map(function (weapon) { return html`<div><span>${weapon.label}</span><b>${weapon.range}</b></div>`; })}
					</div>` : nothing}
				</div>
				<div class="instant-inspection">
					<div class="hangar-model">${inspectionVisible ? renderHangarStage(frame) : nothing}</div>
					<div class="instant-inspection-details">
						<div><small>Slot ${number} / ${selected.callsign}</small><strong>${frame?.name ?? 'No rig assigned'}</strong></div>
						<div class="instant-inspection-actions" data-menu-row>
							${member ? picker.field('instant-pilot', member.pilotId ? 'Change pilot' : 'Add pilot', member.pilotId, pilots,
								function (pilotId) { updateSlot(wingSlot, { pilotId }); }, 'Choose pilot') : nothing}
							${frame ? picker.field('instant-rig', 'Change rig', frame.id, frames, function (frameId) {
								if (member) updateSlot(wingSlot, { frame: frameId });
								else update({ frame: frameId });
							}, 'Choose rig') : nothing}
						</div>
					</div>
				</div>
			</div>
		`, team);
	};

	refresh();
	refreshTeam();
	return {
		stepSlot(delta: number) {
			const slots = team.querySelectorAll<HTMLButtonElement>('.instant-roster-slots button');
			const index = (activeSlot + delta + slots.length) % slots.length;
			const slot = slots[index];
			if (!slot) return;
			selectSlot(index);
			focusMenuControl(slot);
		},
		moveTeamFocus(direction: MenuDirection) {
			const current = document.activeElement;
			if (!(current instanceof HTMLElement) || !team.contains(current)) return false;
			const roster = team.querySelector<HTMLElement>('.instant-roster-slots');
			if (!roster) return false;
			const slots = menuControls(roster);
			const index = slots.indexOf(current);
			// Compact layouts have two columns of slots. Cross the row first.
			if (direction === 'right' && index >= 0) {
				const next = directionalControl(slots, current, direction);
				if (next) focusMenuControl(next);
				else { selectSlot(index); focusEditor(); }
				return true;
			}
			const actions = current.closest<HTMLElement>('.instant-inspection-actions');
			const slot = slots[activeSlot];
			if (direction === 'left' && slot && actions && !directionalControl(menuControls(actions), current, direction)) {
				focusMenuControl(slot);
				return true;
			}
			return false;
		},
		showInspection(visible: boolean) {
			if (visible === inspectionVisible) return;
			inspectionVisible = visible;
			refreshTeam();
		},
		get inspectedFrame() { return members()[activeSlot]?.frameId; },
		get thumbnailFrames() { return [...new Set(members().flatMap(function ({ frameId }) { return frameId && !thumbnails.has(frameId) ? [frameId] : []; }))]; },
		setThumbnails(entries: readonly (readonly [FrameId, string])[]) {
			if (!entries.length) return;
			for (const [frameId, image] of entries) thumbnails.set(frameId, image);
			refreshTeam();
		},
		get selection() { return selection(); },
		get surveyedSeed() { return showSurvey() ? fieldSeed : undefined; },
		open() {
			fieldSeed = trialSeed ?? crypto.getRandomValues(new Uint32Array(1))[0] ?? 0;
			thumbnails.clear();
			refresh();
			refreshTeam();
		},
	};
};

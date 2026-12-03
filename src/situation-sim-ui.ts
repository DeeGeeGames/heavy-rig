import { html, render } from 'lit-html';
import { MISSION_KINDS, PLANETS } from './campaign';
import { BIOME_NAMES, MISSION_NAMES, type MissionKind } from './campaign-types';
import { STAGED_DEFENSE_BRIEFING } from './defense-layout';
import type { ChoicePicker } from './choice-picker';
import { PLAYABLE_FRAMES } from './frames';
import { getPilot, RECRUIT_IDS, SQUAD_SIZE } from './pilots';
import { MISSION_TIERS } from './reputation';
import { situationContract, type SituationSetup } from './situation-sim';
import { variantForKind, type MissionChoice, type VariantFlags } from './mission-variants';
import './mission-survey';

interface MissionOption {
	value: MissionChoice;
	label: string;
	terms: { kind: MissionKind } & VariantFlags;
}
const missions = MISSION_KINDS.flatMap(function (kind): MissionOption[] {
	const ordinary = { value: kind, label: MISSION_NAMES[kind], terms: { kind } };
	const variant = variantForKind(kind);
	return variant ? [ordinary, { value: variant.choice, label: `${MISSION_NAMES[kind]} · ${variant.label}`,
		terms: { kind, [variant.flag]: true } }] : [ordinary];
});
const locations = PLANETS.filter(function (world) {
	return !world.id.startsWith('system-');
}).map(function ({ id, name, biome }) { return { value: id, label: `${name} · ${BIOME_NAMES[biome]}` }; });
const tiers = MISSION_TIERS.map(function ({ tier, name }) { return { value: tier, label: `${tier} · ${name}` }; });
const frames = PLAYABLE_FRAMES.map(function ({ id, name }) { return { value: id, label: name }; });

export const mountSituationSetup = function (root: HTMLElement, picker: ChoicePicker, trialSeed?: number) {
	let fieldSeed = trialSeed ?? 0;
	const trial = trialSeed !== undefined;
	const initialMission = missions.find(function (option) { return option.value === (trial ? 'reserve-recovery' : 'defend'); });
	if (!initialMission) throw new Error('Missing default simulator mission');
	let mission = initialMission;
	let setup: Pick<SituationSetup, 'planetId' | 'tier' | 'frame' | 'wing'> = {
		planetId: trial ? 'galeward' : 'meridian', tier: 1, frame: trial ? 'kestrel' : 'warden',
		wing: Array.from({ length: SQUAD_SIZE - 1 }, function (_, slot) {
			return { pilotId: trial && slot === 0 ? 'kite' : null, frame: 'kestrel' };
		}),
	};
	const selection = function (): SituationSetup { return { ...setup, ...mission.terms }; };
	const showSurvey = function () { return mission.value !== mission.terms.kind || mission.terms.kind === 'escort'; };
	const update = function (changes: Partial<typeof setup>) {
		setup = { ...setup, ...changes };
		refresh();
	};
	const updateSlot = function (slot: number, changes: Partial<SituationSetup['wing'][number]>) {
		update({ wing: setup.wing.map(function (member, index) { return index === slot ? { ...member, ...changes } : member; }) });
	};
	const refresh = function () {
		const contract = situationContract(selection(), fieldSeed);
		render(html`
			<div class="situation-plan">
				<div class="situation-conditions">
					${picker.field('situation-mission', 'Mission type', mission.value, missions, function (choice) {
						const option = missions.find(function (item) { return item.value === choice; });
						if (option) { mission = option; refresh(); }
					})}
					${picker.field('situation-location', 'Location', setup.planetId, locations, function (planetId) { update({ planetId }); })}
					${picker.field('situation-tier', 'Threat tier', setup.tier, tiers, function (tier) { update({ tier }); })}
				</div>
				<p class="situation-briefing">${contract.kind === 'defend' ? `${STAGED_DEFENSE_BRIEFING} ` : ''}${contract.briefing}</p>
				${showSurvey() ? html`<mission-survey .contract=${contract}></mission-survey>` : ''}
			</div>
			<div class="situation-lineup">
				${picker.field('situation-player', 'Player rig', setup.frame, frames, function (frame) { update({ frame }); })}
				${setup.wing.map(function (member, slot) {
					const number = slot + 1;
					const pilots = [{ value: null, label: 'Empty slot' }, ...RECRUIT_IDS.map(function (id) {
						const { callsign, specialty } = getPilot(id);
						return { value: id, label: `${callsign} · ${specialty}`, disabled: setup.wing.some(function (other, index) { return other.pilotId === id && index !== slot; }) };
					})];
					return html`<div class="situation-seat">
						${picker.field(`situation-pilot-${number}`, `Squadmate ${number} pilot`, member.pilotId, pilots, function (pilotId) { updateSlot(slot, { pilotId }); })}
						${member.pilotId ? picker.field(`situation-rig-${number}`, `Squadmate ${number} rig`, member.frame, frames, function (frame) { updateSlot(slot, { frame }); }) : ''}
					</div>`;
				})}
			</div>
			<p class="training-fit-summary">Rigs deploy with stock loadouts. This mode keeps no saved progress.</p>
		`, root);
	};
	refresh();
	return {
		get selection() { return selection(); },
		get surveyedSeed() { return showSurvey() ? fieldSeed : undefined; },
		open() {
			fieldSeed = trialSeed ?? crypto.getRandomValues(new Uint32Array(1))[0] ?? 0;
			refresh();
		},
	};
};

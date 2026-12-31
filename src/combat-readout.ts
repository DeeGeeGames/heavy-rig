import { rarityLabel } from './rarity-ui';
import { html, nothing, svg, type TemplateResult } from 'lit-html';
import { getWeapon, type WeaponMount } from './arsenal';
import { GEAR } from './workshop';
import { getFrame } from './frames';
import { hasBastionPlate } from './frame-tactics';
import { missionFacilityName } from './mission-site-labels';
import { getRoutePostProfile } from './route-posts';
import { RAID_BREACH_FRACTION } from './raid';
import { armorColor, presentedSection, type RigArmor, type Section } from './rig-armor';
import { armOpportunity, distance, isEnemyMech, type CombatStateView, type CombatTarget, type MountSolution, type Unit } from './simulation';

const plates = [
	['front', 'M10 10 V6 L15 1 H29 L34 6 V10 Z'],
	['left', 'M1 13 L7 8 V12 H12 V28 L8 32 H3 L1 29 Z'],
	['right', 'M43 13 L37 8 V12 H32 V28 L36 32 H41 L43 29 Z'],
	['rear', 'M14 26 H30 V32 L27 35 H17 L14 32 Z'],
] as const;

export const armorGauge = function (armor: RigArmor | undefined, time: number, facing?: Section) {
	return html`<svg class="armor-gauge" viewBox="0 0 44 36">
		<path d="M14 12 H30 V24 H14 Z" fill="#44504f"/><path d="M17 21 L22 14 L27 21 L22 19 Z" fill="#efe6ca"/>
		${plates.map(function ([name, path]) {
			const amount = armor?.[name] ?? 1;
			const hit = name === armor?.lastHit && time - armor.hitAt < .24;
			const color = armorColor(amount);
			return svg`<path d=${path} fill=${color} stroke=${hit || name === facing ? '#fff3df' : 'none'} stroke-width=${hit ? 3 : 1.6} />`;
		})}
	</svg>`;
};

const shortName = function (mount: WeaponMount) { return getWeapon(mount.weapon).name.split(' · ')[0]; };
export const breachWarning = function (state: CombatStateView) {
	const breach = state.player.armor?.breach;
	const critical = state.player.equipmentHit;
	if (critical && state.time - critical.at < 3 && (!breach || state.time - breach.at > 1.25)) {
		return `${GEAR[critical.item.kind].name} / ${critical.item.condition}`.toUpperCase();
	}
	const threat = state.enemies.find(function (enemy) {
		const aim = enemy.catalog?.armTrack;
		return aim?.targetId === 0 && aim.progress > .25 && enemy.hp > 0;
	})?.catalog?.armTrack;
	if (threat && (!breach || state.time - breach.at > 2)) return `${threat.arm.toUpperCase()} ARM TARGETED / MOVE`;
	if (!breach || state.time - breach.at > 3) return '';
	if (breach.section === 'front') return 'FRONT BREACH / DRIVE −30%';
	if (breach.section === 'rear') return 'REAR BREACH / COOLING −35%';
	const mount = state.loadout.find(function (item, index) { return (item.slot ?? index) === breach.slot; });
	return `${breach.section.toUpperCase()} BREACH${mount ? ' / ' + shortName(mount) + ' OFFLINE' : ''}`;
};

export const solutionWarning = function (solution: MountSolution | undefined, compact: boolean) {
	switch (solution?.status) {
		case 'MIN': return 'TOO CLOSE';
		case 'FAR': return compact ? 'TOO FAR' : `MAX ${Math.floor(solution.range)} M`;
		case 'COVER': return 'BLOCKED';
		case 'ARC': return 'OUT OF ARC';
		case 'GROUND': return compact ? 'GROUND' : 'GROUND ONLY';
		case 'LOCK': return 'NO LOCK';
		case 'TRACK': return 'ALIGNING';
		default: return '';
	}
};

const rigDetail = function (state: CombatStateView, enemy: Unit, stop: TemplateResult | string, solutions: readonly MountSolution[]) {
	const pilot = enemy.catalog;
	const rank = enemy.crew ? html`<span class="scope-data">${enemy.build ? html`${rarityLabel(enemy.build.rarity)} · ` : ''}${isEnemyMech(enemy) ? 'Pilot' : 'Crew'} <strong>${enemy.crew.rank}</strong></span>` : nothing;
	if (!pilot) return rank;
	const p = state.player;
	const side = presentedSection(enemy.angle, Math.atan2(p.y - enemy.y, p.x - enemy.x));
	const plate = hasBastionPlate(pilot.frameId) && side === 'front';
	const opening = armOpportunity(state, enemy, solutions);
	const progress = p.armTrack?.targetId === enemy.id ? p.armTrack.progress : 0;
	const offline = enemy.loadout?.find(function (mount) { return mount.offline; });
	const facing = enemy.armor?.[side] === 0 ? side + ' breach' : plate ? 'Front plate' : side + ' armor';
	const hint = offline ? `${shortName(offline)} offline · ${Math.ceil(offline.cooldown)}s`
		: opening ? html`${progress >= 1 ? 'Aimed' : progress > 0 ? `Aiming ${Math.floor(progress * 100)}%` : html`Hold <span class="combat-prompt">${stop}</span> + fire`} → disable ${shortName(opening.mount)}`
		: enemy.armor?.front === 0 ? 'Drive impaired' : enemy.armor?.rear === 0 ? 'Cooling impaired' : nothing;
	return html`<div class="scope-detail">
		${armorGauge(enemy.armor, state.time, progress >= 1 ? p.armTrack?.arm : side)}
		<div>${rank}<span class="scope-data">${facing} <strong>${enemy.reactor?.overheated ? 'SHUTDOWN' : pilot.intent ?? 'Watching'}</strong></span>
		<span class="scope-data">Heat <i><b style=${'width:' + (enemy.reactor?.heat ?? 0) + '%'}></b></i> ${Math.round(enemy.reactor?.heat ?? 0)}%</span></div>
	</div>${hint === nothing ? nothing : html`<div class="scope-cue" data-active=${progress >= 1 || Boolean(offline)}>${hint}</div>`}`;
};

export const targetReadout = function (state: CombatStateView, target: CombatTarget, stop: TemplateResult | string, solutions: readonly MountSolution[]) {
	const enemy = target.kind === 'enemy' ? target.body : undefined;
	const frame = enemy?.catalog && getFrame(enemy.catalog.frameId);
	const title = target.kind === 'post' ? getRoutePostProfile(target.body.kind).label
		: enemy && state.mission?.meridian?.b17Id === enemy.id ? 'Blackstep B-17' : frame ? `${frame.chassisName} ${frame.variant}` : enemy ? enemy.brood ?? enemy.kind.replace('-', ' ') : missionFacilityName(state.mission, target.id) ?? 'Facility';
	const hint = target.kind === 'structure' && 'component' in target.body ? `Detonate for ${Math.round(RAID_BREACH_FRACTION * 100)}% site damage`
		: target.kind !== 'post' ? undefined : target.body.kind === 'fuel' ? 'Explosive · destroys nearby defenses'
		: target.body.kind === 'radio' && state.mission?.stage === 'active' && !target.body.broadcast ? 'Destroy or break sight to stop the call' : undefined;
	const integrity = Math.ceil(100 * target.body.hp / target.body.maxHp);
	return html`<div class="scope-title"><strong>${title}</strong><span>${integrity}%</span><b>${Math.round(distance(target.body, state.player))} m</b></div>
		${enemy ? rigDetail(state, enemy, stop, solutions) : hint ? html`<div class="scope-cue">${hint}</div>` : nothing}`;
};

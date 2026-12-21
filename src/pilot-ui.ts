import { canSplit, quickLineups } from './quick-lineup';
import { rigName } from './rigs';
import { carrierCommander, carrierCompany, carrierIds, carrierName, COMMAND_LEAD_WINS } from './carriers';
import { html } from 'lit-html';
import { getWeapon } from './arsenal';
import { fieldLeadFee, reviewOperations, type Campaign } from './campaign';
import { canDeploySquad, deploymentIssue, getOwnedMech, liveComplement, type OwnedMech } from './company';
import type { CompanyActions } from './company-ui';
import { contractTermsPicker } from './contract-terms-ui';
import { getPilot, getPilotStats, getRecruitOffers, pilotExperienceMultiplier, SQUAD_SIZE, type Pilot } from './pilots';
import { bindPilotPortrait, helmetPortrait } from './pilot-portraits/portrait';
import { pilotCoordination, retiredPilots, trustCoordination, trustLabel, type PilotCoordination, type PilotRelationship } from './pilot-relationships';
import { assignmentName, hasRescuePin, QUALIFICATIONS, serviceOf, SPECIALIST_WINS, VETERAN_WINS } from './pilot-service';
import { textItems, type WorkspacePane } from './workspace';
import { getPlanet } from './universe';
import { TRANSPORTS, getTransportsById, transportName, transportSeats } from './transports';

export interface AssignmentPicker { slot: number; kind: 'pilot' | 'rig' }

const pilotRole = function (pilot: Pilot) {
	return pilot.specialty === 'commander' ? 'Player pilot' : pilot.specialty === 'marksman' ? 'Marksman' : 'Skirmisher';
};

const personnelName = function (pilot: Pilot) {
	if (pilot.gender === 'unspecified') return pilot.name;
	return html`<span class="pilot-gender">${pilot.gender === 'female' ? '♀' : '♂'}</span> ${pilot.name}`;
};

const pilotIdentity = function (pilot: Pilot, label: string) {
	return html`<div class="pilot-identity">
		<img class="pilot-portrait" src=${helmetPortrait} ${bindPilotPortrait(pilot)} alt="" width="48" height="56">
		<div><span class="eyebrow">${label}</span><h3>${pilot.callsign}</h3><p>${personnelName(pilot)}</p></div>
	</div>`;
};

const frameKit = function (mech: OwnedMech) {
	return mech.loadout.map(function (weapon) { return weapon ? getWeapon(weapon).name : 'Empty mount'; }).join(' · ');
};

const slotName = function (slot: number, planned: boolean) { return planned ? `Seat ${slot + 1}` : slot === 0 ? 'Player' : `Wing ${slot}`; };

const flightRole = function (campaign: Campaign, pilot: Pilot) {
	const { specialty, appointment, recovery } = getPilotStats(campaign, pilot.id);
	return [
		pilotRole(pilot),
		specialty && QUALIFICATIONS[specialty].title,
		appointment && QUALIFICATIONS[appointment].title,
		recovery && `Shaken −6% until day ${recovery}`,
	].filter(Boolean).join(' · ');
};

const rescueRecord = function (campaign: Campaign, pilot: Pilot) {
	const pickup = serviceOf(campaign, pilot.id)?.pickup;
	if (!pickup) return '';
	const name = pickup.partner === 'player' ? 'you' : getPilot(pickup.partner).callsign;
	const incident = `Hard landing with ${name} · ${assignmentName(pickup)}`;
	if (pickup.decision === 'settle') return `${incident} · Claim paid`;
	if (!pickup.award && retiredPilots(campaign).has(pickup.partner)) return `${incident} · Partner retired`;
	if (!pickup.award && !campaign.pilots.includes(pickup.partner)) return `${incident} · Reunite on one ship to continue`;
	if (pickup.reunion) {
		const outcome = pickup.award === 'insignia' ? 'Rescue pins awarded' : pickup.award === 'license' ? 'Recordings sold' : 'Award pending';
		return `Rescue drill with ${name} · ${assignmentName(pickup.reunion)} · ${outcome}`;
	}
	return `${incident} · ${pickup.decision === 'drill' ? 'Win together to complete the rescue drill' : 'Crew decision pending'}`;
};

const skillText = function (campaign: Campaign, pilot: Pilot, roster: boolean) {
	if (pilot.id === 'player') return '';
	const { gunnery, maneuver, leadership, wins, bonus, nextMilestone, specialty, appointment, recovery } = getPilotStats(campaign, pilot.id);
	const trackingGain = Math.round((pilotExperienceMultiplier(bonus) - 1) * 100);
	const record = serviceOf(campaign, pilot.id);
	const nextPost = !specialty ? 'Specialist training' : 'Senior post';
	const goal = specialty ? VETERAN_WINS : SPECIALIST_WINS;
	const qualified = specialty ? record?.senior : record?.school;
	const progress = qualified ? `earned on day ${qualified.day} · Crew decision pending` : wins >= goal ? 'after next win' : `at ${goal} wins`;
	const experience = roster ? html`
		<br>${wins} ${wins === 1 ? 'win' : 'wins'} · ${campaign.leadWins?.[pilot.id] ?? 0} as field lead (${COMMAND_LEAD_WINS} to qualify for command)
		${nextMilestone ? ` · Next tracking bonus at ${nextMilestone} wins` : ''}
		${appointment ? '' : html`<br>${nextPost} ${progress}`}
	` : '';
	return html`
		<p class="pilot-dispatch-stats">Gunnery ${gunnery}/5 · Maneuver ${maneuver}/5 · Leadership ${leadership}/5${experience}</p>
		${[specialty, appointment].map(function (key) { return key ? html`<p><strong>${QUALIFICATIONS[key].title}</strong> · ${QUALIFICATIONS[key].effect}</p>` : ''; })}
		${hasRescuePin(campaign, pilot.id) ? html`<p><strong>Rescue pin</strong> · Recovers one day sooner after hard landings</p>` : ''}
		${recovery ? html`<p><strong>Shaken until day ${recovery}</strong> · Can fly at −6% tracking and dispatch effectiveness</p>` : ''}
		${bonus ? html`<small>${trackingGain > 0 ? '+' : ''}${trackingGain}% net tracking and dispatch effectiveness</small>` : ''}
		${roster && record ? html`<small>${record.pickup ? rescueRecord(campaign, pilot) : `Last sortie · ${assignmentName(record.last)}`}</small>` : ''}`;
};

const romanceLabels: Readonly<Record<PilotRelationship['romance'], string>> = {
	none: '', dating: 'Dating', committed: 'Committed partners', exes: 'Former partners', retired: 'Married · Retired',
};
const coordinationText = function (percent: PilotCoordination): string { return `${percent > 0 ? '+' : ''}${percent}%`; };

const relationshipPanes = function (campaign: Campaign, fleet: Campaign): WorkspacePane[] {
	if (!campaign.relationships?.length) return [];
	const roster = new Set(campaign.pilots);
	const owners = new Map(carrierIds(fleet).flatMap(function (ship) {
		return carrierCompany(fleet, ship)?.pilots.map(function (pilot) { return [pilot, ship] as const; }) ?? [];
	}));
	return [{ id: 'relationships', label: 'Relationships', scrollable: true, items: [
		...textItems('When pilots fly together, trust changes hired pilots’ tracking and shot grouping in live combat, and their effectiveness on crew-only sorties.'),
		...textItems('Each step of trust adds or subtracts 4%. Flying with an instructor adds 4%. The combined adjustment is capped at 8% per pilot.'),
		...[...campaign.relationships].reverse().map(function ({ a, b, affinity, romance }) {
			const first = getPilot(a);
			const second = getPilot(b);
			const adjustment = trustCoordination(affinity);
			const away = [first, second].filter(function (pilot) { return !roster.has(pilot.id); });
			const status = romance === 'retired' ? 'Left the company together to start a family.'
				: away.length ? away.map(function (pilot) {
					const ship = owners.get(pilot.id);
					if (ship) return `${pilot.callsign} aboard ${carrierName(ship)}`;
					return `${pilot.callsign} off roster${pilot.home ? ` · ${getPlanet(pilot.home).name}` : ''}`;
				}).join(' and ') : 'Both aboard';
			return html`<article class="pilot-record" data-pilot-pair=${`${a}/${b}`}>
				<div><span class="eyebrow">${trustLabel(affinity)}</span><h3>${first.callsign} &amp; ${second.callsign}</h3><p>${first.name} · ${second.name}</p></div>
				<div>${romance !== 'none' ? html`<strong>${romanceLabels[romance]}</strong>` : ''}<p>${status}</p>
				${romance === 'retired' ? '' : html`<small>${coordinationText(adjustment)} coordination when deployed together</small>`}</div>
			</article>`;
		}),
	] }];
};

export const pilotPanes = function (campaign: Campaign, actions: CompanyActions): WorkspacePane[] {
	const locked = Boolean(campaign.deployed || campaign.transit);
	const offers = campaign.transit ? [] : getRecruitOffers(campaign);
	const commander = carrierCommander(actions.fleetCampaign, actions.shipId);
	const port = getPlanet(campaign.planetId).name;
	return [
		{ id: 'roster', label: 'Roster', scrollable: true, items: [...(campaign.transit ? textItems('Pilot dismissal is available on arrival.') : []), ...campaign.pilots.map(function (id) {
			const pilot = getPilot(id);
			const lineup = campaign.operations?.length
				? campaign.operations.find(function (operation) { return operation.lineup.some(function (seat) { return seat.pilotId === id; }); })?.lineup ?? []
				: campaign.active ? campaign.lineup : campaign.preferredLineup ?? campaign.lineup;
			const assignment = lineup.find(function (entry) { return entry.pilotId === id; });
			const frame = assignment?.frameId ? rigName(assignment.frameId) : undefined;
			const coordination = pilotCoordination(campaign, id, lineup);
			return html`<article class="pilot-record" data-roster-pilot=${id}>
				${pilotIdentity(pilot, id === commander ? 'Ship commander' : pilotRole(pilot))}
				<div><p>${pilot.description}</p>${skillText(campaign, pilot, true)}<small>${frame ? `ASSIGNED · ${frame}` : assignment ? 'AWAITING RIG' : 'ON THE BENCH'}${coordination ? ` · ${coordinationText(coordination)} coordination in this squad` : ''}</small></div>
				${id === commander || id === 'player' ? '' : html`<button class="text-button" data-dismiss-pilot=${id} ?disabled=${locked} @click=${function () { actions.dismiss(id); }}>DISMISS ${pilot.callsign}</button>`}
			</article>`;
		})] },
		{ id: 'recruitment', label: 'Recruitment', items: offers.length ? offers.map(function (pilot) {
			const affordable = campaign.credits >= pilot.price;
			return html`<article class="pilot-record" data-recruit-pilot=${pilot.id}>
				${pilotIdentity(pilot, `${port} · ${pilotRole(pilot)}`)}
				<div><p>${pilot.description}</p>${skillText(campaign, pilot, false)}</div>
				<button class="secondary" data-hire-pilot=${pilot.id} ?disabled=${locked || !affordable} @click=${function () { actions.hire(pilot.id); }}>${affordable ? 'HIRE' : 'NEEDS'} · ${pilot.price.toLocaleString()} CR</button>
			</article>`;
		}) : textItems(campaign.transit ? 'Recruitment resumes on arrival.' : `All available pilots on ${port} have signed on. Visit another planet to meet its pilots.`), actions: html`
			${!offers.length ? html`<button class="secondary" @click=${function () { actions.navigate('starmap'); }}>STARMAP →</button>` : ''}
			<button class="secondary" @click=${function () { actions.navigate('market', 'rigs'); }}>BUY A RIG →</button>` },
		...relationshipPanes(campaign, actions.fleetCampaign),
	];
};

const transportAssignments = function (campaign: Campaign, actions: CompanyActions, rigCount: number) {
	const operation = actions.operation;
	const market = html`<button class="secondary" @click=${function () { actions.navigate('market', 'transports'); }}>TRANSPORT MARKET →</button>`;
	if (!operation) {
		if (!campaign.active) return [];
		const craft = liveComplement(campaign);
		const seats = transportSeats(craft ?? campaign.transports);
		const pilots = campaign.lineup.filter(function (seat) { return seat.pilotId !== null; }).length;
		return [
			html`<div class="sortie-context" data-transport-status><strong>Insertion &amp; pickup</strong><span>${seats} ${seats === 1 ? 'seat' : 'seats'} for ${pilots} ${pilots === 1 ? 'pilot' : 'pilots'}</span></div>`,
			...textItems(craft ? craft.map(transportName).join(' + ') : 'More transport seats are needed. Embark another craft or reduce the squad.'),
			...(craft ? [] : [market]),
		];
	}
	const selected = operation.transportIds;
	const seats = transportSeats(getTransportsById(campaign.transports, selected));
	const otherOperations = actions.fleetCampaign.operations?.filter(function (entry) { return entry !== operation; }) ?? [];
	return [
		html`<div class="sortie-context" data-transport-status><strong>Insertion &amp; pickup</strong><span>${seats} ${seats === 1 ? 'seat' : 'seats'} for ${rigCount} ${rigCount === 1 ? 'rig' : 'rigs'}</span></div>`,
		...campaign.transports.map(function (hull) {
			const assigned = selected.includes(hull.id);
			const other = otherOperations.find(function (entry) { return entry.transportIds.includes(hull.id); });
			const capacity = TRANSPORTS[hull.kind].seats;
			const full = !assigned && selected.length >= SQUAD_SIZE;
			return html`<button class="equipment-choice" data-assign-transport=${hull.id} aria-pressed=${assigned} ?disabled=${Boolean(other || full || campaign.deployed)}
				@click=${function () { actions.assignTransports(assigned ? selected.filter(function (id) { return id !== hull.id; }) : [...selected, hull.id]); }}>
				<span><b>${transportName(hull)}</b><small>${capacity} rig ${capacity === 1 ? 'seat' : 'seats'}</small></span>
				<small>${other ? `Reserved · ${other.contract.title}` : assigned ? 'Assigned · release' : full ? 'Transport complement full' : 'Available · assign'}</small></button>`;
		}),
		...(seats < rigCount ? [market] : []),
	];
};

const squadPane = function (campaign: Campaign, actions: CompanyActions, pick: (picker: AssignmentPicker) => void): WorkspacePane {
	const operation = actions.operation;
	const planned = !campaign.active;
	const lineup = operation?.lineup ?? (planned ? campaign.preferredLineup : undefined) ?? campaign.lineup;
	const review = operation && reviewOperations(actions.fleetCampaign).entries.find(function (entry) { return entry.operation === operation; });
	const contract = operation?.contract ?? campaign.active;
	const leadId = review?.leaderId ?? (campaign.active ? 'player' : undefined);
	const lead = leadId ? getPilot(leadId) : undefined;
	const forecast = review?.forecast;
	const live = lineup.some(function (entry) { return entry.pilotId === 'player'; });
	const extraction = forecast && (forecast.baseExtractionChance === forecast.extractionChance ? `${forecast.extractionChance}%` : `${forecast.baseExtractionChance}% → ${forecast.extractionChance}%`);
	const ready = canDeploySquad(campaign);
	const options = operation ? quickLineups(actions.fleetCampaign, operation) : [];
	const split = operation && !review?.issues.length && canSplit(actions.fleetCampaign, operation);
	const count = lineup.filter(function (entry) { return entry.pilotId && entry.frameId; }).length;
	return {
		id: 'squad', label: 'Squad lineup', scrollable: true,
		items: [html`<div class="sortie-context">
			<strong>${contract?.title ?? 'No contract staged'}</strong>
			<span>${count} / ${lineup.length} RIGS ASSIGNED</span>
		</div>`,
		...(options.length > 1 || options.length && (!count || review?.issues.length) || split ? [html`<div class="squad-options">
			${options.map(function (option) {
				const assigned = option.operation.lineup.filter(function (seat) { return seat.pilotId; }).length;
				return html`<button type="button" data-form-squad=${option.formation} @click=${function () { actions.formSquad(option.formation); }}>${option.label} · ${assigned}</button>`;
			})}
			${split ? html`<button data-second-team @click=${actions.addTeam}>Stage another team →</button>` : ''}
		</div>`] : []),
		html`<div class="squad-lineup">${lineup.map(function (entry, slot) {
			const pilot = entry.pilotId ? getPilot(entry.pilotId) : undefined;
			const mech = entry.frameId ? getOwnedMech(campaign, entry.frameId) : undefined;
			const issue = mech ? deploymentIssue(campaign, mech.frameId) : undefined;
			const isLead = Boolean(pilot && pilot.id === leadId);
			const coordination = pilot ? pilotCoordination(campaign, pilot.id, lineup) : 0;
			return html`<article class="squad-seat" data-squad-slot=${slot} data-squad-ready=${String(Boolean(mech && !issue))} data-squad-lead=${String(isLead)}>
				<span class="eyebrow">${isLead ? 'Field lead' : slotName(slot, planned)}</span>
				${slot === 0 && !planned ? html`<strong class="squad-player">${pilot?.callsign ?? 'Player'}</strong>` : html`<button class="squad-seat-choice" data-choose-pilot=${slot} aria-label=${pilot ? `${pilot.callsign} · change pilot` : `${slotName(slot, planned)} · add pilot`} ?disabled=${Boolean(campaign.deployed)} @click=${function () { pick({ slot, kind: 'pilot' }); }}><b>${pilot?.callsign ?? 'Add pilot'}</b><small>${pilot ? flightRole(campaign, pilot) : 'EMPTY SLOT'}</small></button>`}
				${pilot ? html`
						<button class="squad-seat-choice squad-rig-choice" data-choose-rig=${slot} aria-label=${mech ? `${rigName(mech.frameId)} · change rig` : `${slotName(slot, planned)} · assign rig`} ?disabled=${Boolean(campaign.deployed)} @click=${function () { pick({ slot, kind: 'rig' }); }}><b>${mech ? rigName(mech.frameId) : 'Assign rig'}</b>${mech ? html`<small>${Math.ceil(mech.integrity)}% INTEGRITY</small>` : ''}</button>
					${mech ? html`<p>${frameKit(mech)}${coordination ? html`<br><strong>${coordinationText(coordination)} ${live ? 'wing tracking' : 'crew effectiveness'} from coordination</strong>` : ''}</p>` : ''}
					${issue || !mech ? html`<p class="squad-readiness">${issue ?? 'Rig required or bench this pilot.'}</p>` : ''}
					${review && !review.live && mech ? html`<button class="squad-lead-choice" data-assign-lead=${pilot.id} aria-pressed=${isLead} @click=${function () { actions.assignLead(pilot.id); }}>${isLead ? 'Leading' : 'Make lead'} · ${pilot.leadership}/5</button>` : ''}
				` : ''}
			</article>`;
			})}</div>`, ...transportAssignments(campaign, actions, count), ...(contract ? [html`<div class="sortie-context"><strong>${lead ? `${lead.callsign} leads` : 'No field lead'}</strong>${forecast ? html`<span>${Math.round(forecast.successChance)}% CHANCE OF SUCCESS</span>` : html`<span>${leadId === 'player' ? 'YOU PLAY' : 'CREW ONLY'}</span>`}</div>`,
			...(forecast ? [`Objective ${forecast.objectiveChance}% · Extraction ${extraction} · Leadership ${lead?.leadership}/5`] : review?.issues ?? []).flatMap(textItems),
			...(operation ? [contractTermsPicker(operation, actions, 'squad')] : []),
			...(lead ? textItems(`On success, ${fieldLeadFee(contract).toLocaleString()} CR lead fee ${lead.id === 'player' ? 'added to company funds' : `paid to ${lead.callsign}`}.`) : []),
			...(forecast?.factors ?? []).flatMap(textItems)] : [])],
		actions: html`
			${operation ? html`<button class="primary" id="company-deploy" ?data-menu-initial=${review?.issues.length === 0} @click=${actions.reviewDayOrders}>REVIEW DAY ORDERS →</button>` : campaign.active ? html`<button class="primary" id="company-deploy" ?disabled=${!ready} @click=${actions.deploy}>${count > 1 ? 'DEPLOY SQUAD' : 'DEPLOY SOLO'} ↘</button>` : html`<button class="primary" @click=${function () { actions.navigate('bridge'); }}>FIND CONTRACT →</button>`}
			${operation ? html`<button class="text-button" data-remove-operation @click=${actions.removeOperation}>REMOVE FROM DAY ORDERS</button>` : ''}
			<button class="secondary" @click=${function () { actions.navigate('mechbay'); }}>RIG BAY →</button>
		`,
	};
};

export const deploymentPanes = function (campaign: Campaign, actions: CompanyActions, picker: AssignmentPicker | undefined, pick: (picker: AssignmentPicker) => void, close: () => void): WorkspacePane[] {
	const lineup = squadPane(campaign, actions, pick);
	if (!picker) return [lineup];
	const slot = picker.slot;
	const operation = actions.operation;
	const planned = !campaign.active;
	const assignments = operation?.lineup ?? (planned ? campaign.preferredLineup : undefined) ?? campaign.lineup;
	const selected = assignments[slot];
	if (!selected) return [lineup];
	const selectPilot = picker.kind === 'pilot';
	const otherOperations = actions.fleetCampaign.operations?.filter(function (entry) { return entry !== operation; }) ?? [];
	const choices = selectPilot ? campaign.pilots.filter(function (pilot) { return planned || pilot !== 'player'; }).map(function (id) {
		const pilot = getPilot(id);
		const other = assignments.findIndex(function (entry, index) { return index !== slot && entry.pilotId === id; });
		const elsewhere = otherOperations.find(function (entry) { return entry.lineup.some(function (seat) { return seat.pilotId === id; }); });
		return html`<button class="equipment-choice" data-assign-pilot=${id} aria-label=${`Assign ${pilot.callsign}`} aria-pressed=${selected.pilotId === id} ?disabled=${other >= 0 || Boolean(elsewhere)} @click=${function () { close(); actions.assignPilot(slot, id); }}><span><b>${pilot.callsign}</b><small>${flightRole(campaign, pilot)}${id === 'player' ? '' : ` · Leadership ${pilot.leadership}/5`}</small></span><small>${other >= 0 ? `Assigned to ${slotName(other, planned)}` : elsewhere?.contract.title ?? pilot.name}</small></button>`;
	}) : campaign.fleet.map(function (mech) {
		const id = mech.frameId;
		const other = assignments.find(function (entry, index) { return index !== slot && entry.frameId === id; });
		const elsewhere = otherOperations.find(function (entry) { return entry.lineup.some(function (seat) { return seat.frameId === id; }); });
		const issue = deploymentIssue(campaign, id);
		return html`<button class="equipment-choice" data-assign-rig=${id} aria-label=${`Assign ${rigName(id)}`} aria-pressed=${selected.frameId === id} ?disabled=${Boolean(other || elsewhere || issue)} @click=${function () { close(); actions.assignRig(slot, id); }}><span><b>${rigName(id)}</b><small>${frameKit(mech)}</small></span><small>${other?.pilotId ? `Assigned to ${getPilot(other.pilotId).callsign}` : elsewhere?.contract.title ?? issue ?? `${Math.ceil(mech.integrity)}% integrity`}</small></button>`;
	});
	return [lineup, {
			id: 'assignment', label: `${slotName(slot, planned)} / ${selectPilot ? 'Select pilot' : 'Select rig'}`, scrollable: true,
		items: choices.length ? choices : textItems('Hire squadmates in Pilots → Recruitment.'),
		actions: html`<button class="secondary" data-close-assignment @click=${close}>← LINEUP</button>
			${selectPilot && selected.pilotId ? html`<button class="text-button" data-bench-pilot @click=${function () { close(); actions.assignPilot(slot, null); }}>BENCH PILOT</button>` : ''}
			${!selectPilot && (planned || slot > 0) && selected.frameId ? html`<button class="text-button" data-unassign-rig @click=${function () { close(); actions.assignRig(slot, null); }}>UNASSIGN RIG</button>` : ''}
			${selectPilot && !choices.length ? html`<button class="secondary" @click=${function () { close(); actions.navigate('pilots', 'recruitment'); }}>RECRUITMENT →</button>` : ''}`,
	}];
};

import { mountTitleSignals } from './title-signals';
import { rigFrame, rigStats } from './rig-stats';
import { armorGauge, breachWarning, solutionWarning, targetReadout } from './combat-readout';
import { canCommitFleetDay, reviewFleetDay } from './fleet-day';
import { executeShipClock, reviewShipClock, shipClockLog, shipClockOutcome, shipClockStopReason } from './ship-clock';
import { renderCalendar, type ShipClockControls } from './ship-clock-ui';
import { setFactionRule } from './fleet-policy';
import { transferShipFunds, setShipPayoutPolicy } from './ship-finances';
import { setFleetOrder } from './fleet-orders';
import { carrierCompany, carrierIds, carrierName, commissionCarrier, mergeCarrier, transferAsset, type CarrierId } from './carriers';
import { PICKUP_DURATION, PICKUP_LAND_AT, PICKUP_LIFT_AT } from './launch-surface';
import { HARROW_MAX_RANGE, HARROW_MIN_RANGE, mortarProfile, mountInterval } from './frame-tactics';
import { B17_RIG_ID, rigFrameId, rigName, starterBuild } from './rigs';
import { getFrameOffer } from './market';
import { gearName, quoteWorkshop } from './workshop';
import { buildDetails } from './workshop-ui';
import { TRANSPORTS, TRANSPORT_MONTHLY_UPKEEP, getTransportsById, transportName } from './transports';
import { companyRank, reputationChange } from './reputation';
import ECSpresso from 'ecspresso';
import { mountRigTest, rigTestEnabled } from './rig-test';
import { createFieldTrial, DEFENSE_TRIAL_SEED } from './field-trial';
import { drawFieldSurvey, fieldTrialSeed } from './field-trial-ui';
import { html, nothing, render, type TemplateResult } from 'lit-html';
import { createHangarPreview, createHangarPreviewSlot } from './hangar-preview';
import { mountHangarRotation } from './hangar-rotation';
import { detectControllerFamily, controllerButtonLabel, renderControllerButton, renderGlyph, renderKeyboardBindings, renderRightStickGlyph, type ControllerFamily, type PromptDevice } from './input-prompts';
import { refreshNavigationGlyphs } from './menu-prompts';
import { transform3DSystems } from 'ecspresso/plugins/spatial/transform3D';
import { createCombatRuntime } from './combat-runtime';
import { createAcceptanceTest, bayTanksRemaining, createBayLesson, createEscapeBay, isBayHeatStage, type BayBriefingStage, type BayStage, type BayStep } from './escape-bay';
import { ACCEPTANCE_BRIEFING_LINES, BAY_BRIEFING_LINES, DEMO_BAY_BRIEFING_LINES, bayBriefingCopy, bayPrompt, isBayBriefingStage } from './escape-bay-copy';
import type { Dialogue } from './dialogue';
import { mountSquadOrders } from './squad-orders-ui';
import { createFireGroups, GROUPS, type GroupControls } from './fire-groups';
import { renderFireGroups } from './fire-groups-ui';
import { createRuntimeNavigation, type RuntimeAuxiliary, type RuntimeBaseScreen } from './runtime-navigation';
import { createRuntimeInput, groupFire } from './runtime-input';
import { createTouchFacing, createTouchTargeting, isContactVisible, mountTouchDrive, touchAimPoint, visibleTouchContacts } from './touch-controls';
import { mountTouchZoom } from './touch-zoom';
import { mountDisplayMode } from './display-mode';
import { mountFullscreenViewport } from './fullscreen-viewport';
import { ACTIONS, CONTROLLER_ACTIONS, CONTROLLER_BUTTONS, DPAD_UP, LABELS, VIEW_BUTTON, combatKeyLabel, defaultKeyboard, defaultController, keyLabel, validKey, type Action, type ControllerBindings } from './bindings';
import { BELT_RELOAD, BELT_SIZE, getWeapon, isReserve, LASER_CHARGE_SECONDS, WEAPON_FAMILY_LABELS, withinWeaponRange, type WeaponMount } from './arsenal';
import { canEquipWeapon, getHardpoints, weaponNumber, weaponSlots } from './hardpoints';
import { getFrame, type FrameId } from './frames';
import { FIRE_BINDINGS, loadSummary, massLabel } from './loadout-ui';
import { boosting, chargeProgress, duelBoost } from './duel-maneuver';
import { HEAT_LOCK, HEAT_RECOVERY, frameWeight, reloadingBelt, rigSpeedMultiplier, usableMount } from './combat-resources';
import { mountGame } from './shared/lifecycle';
import { MIN_COMBAT_ZOOM } from './shared/camera-zoom';
import { artilleryAimStatus, coneTarget, playerCombatTargets, playerFiringSolution, mouseAim, createMissionState, createState, distance, getOperationReport, insideMissileMinimumRange, coneRange, CONE_NEAR_RANGE, MISSILE_MIN_RANGE, type AimPoint, type CombatStateView, type Point, type SquadmateOptions } from './simulation';
import { RIG_DEFEAT_SECONDS } from './rig-defeat-timing';
import { createRigDefeatAudio } from './rig-defeat-audio';
import { createPresentation } from './presentation';
import { bridgeJumpFrame, JUMP_BRIDGE_CUT, JUMP_DURATION, JUMP_ORBIT_START } from './bridge-jump';
import { LAUNCH_DURATION, launchSceneTime } from './launch-timing';
import { advanceGaits, createGaits } from './gait';
import { createFootfallSampler } from './footfalls';
import { missionNavigation, targetElevation, type ScreenRect } from './overlay';
import { createAudio } from './audio';
import { createSprintInput } from './sprint';
import { createArcadeThrottle } from './arcade-throttle';
import { createGamepadInput, steamControllerBindings, type GamepadSnapshot, type PadInput } from './gamepad';
import { createControllerDiagnostics } from './controller-diagnostics';
import { createControllerFeedback } from './controller-feedback';
import { createTraining, touchDrillCue, trainingCopy, trainingFireSlot, type Training, type TrainingSetup } from './training';
import { mountTrainingSetup } from './training-ui';
import { createSituationMission, type SituationSetup } from './situation-sim';
import { mountSituationSetup } from './situation-sim-ui';
import { isDifficulty, readProfile, saveProfile, type Settings } from './profile';
import { sponsoredLaunch, sponsorTravel } from './sponsorship';
import { abandonContract, cancellationQuote, canAcceptContract, resolveCommitment, signForLater, assignOperationLead, assignOperationSlot, assignOperationTransports, CAMPAIGN_STORAGE_KEY, createCampaign, createMeridianCampaign, recordMeridianEscape, resolveBlackstepSalvage, enableContractBoards, getFaction, getPlanet, getPlannedOperation, getTransmission, removeOperation, settleContract, stageOperation, type Campaign, type CampaignResult } from './campaign';
import { companySlots, createCompanySession, slotName } from './company-session';
import { companySlotKey, type CompanySlot, type SlotSave } from './company-saves';
import type { Difficulty } from './operation';
import { clearTerritoryReticle, closePlanetDetails, focusTerritoryMap, frameTransitRoute, handleTerritoryZoomKey, moveTerritoryReticle, selectTerritoryReticle } from './territory-map';
import { infestationIntel, invasionBulletin, isContainment, nextHatching, WARNING_DAY } from './infestation';
import { setPriority } from './command-priority';
import { formSquad } from './quick-lineup';
import { planAssignmentChange, type AssignmentChange } from './contract-assignments';
import { distinctions } from './company-records';
import { isLifeline, isLocalDispatch } from './lifeline';
import { charterReport, isCharter, secondSeat } from './charter';
import { receiptText, setContractTerms } from './contract-terms';
import { frontNews } from './front-intel';
import { pilotServiceReport } from './pilot-service';
import { replacementBriefing, renderBridge, renderStarmap, type BridgeActions, type BriefingOrigin, type ShipView } from './campaign-ui';
import { mountCommandDeck } from './command-deck-ui';
import { MISSION_NAMES, type PlanetId } from './campaign-types';
import { getSystemIntel, tripDays } from './universe';
import { deploymentSummary, financeLaunch, financeTravel, launchLoanQuote, loanSummary, repayLoan, travelLoanQuote } from './deployment-fees';
import { missionTransmission } from './mission-transmissions';
import { contactMessage, contactReply } from './mission-contact-ui';
import { getContact } from './mission-contacts';
import { choiceWarning, commitsChoice, trackLead, yardCall } from './mission-leads';
import { leadProgress, netPayment, reportedLead, rollText } from './mission-history';
import { storyFor, storyOffers, MERIDIAN_RESCUE } from './contract-chains';
import { combatTask, compactWeaponName, duelCue } from './combat-task';
import { warzoneBonus, warzoneBreakdown, type WarzoneKills } from './warzone';
import { fieldContacts, spottedPosts } from './tactical-radar';
import { isArmoredReserveRaid, TANK_DELAY_SECONDS } from './strategic-impact';
import { isFrameId, PILOT_MONTHLY_UPKEEP, refitDays, applyRigCheat, assignPilot, assignRig, availableMountWeapons, availableWeapons, beginDeployment, buyEnhancement, buyFrame, buyTransport, buyWeapon, buyWeaponForMount, canDeploySquad, cancelWorkOrder, checkpointDeployment, getOwnedMech, queueRefit, queueRepair, queueWorkshop, quoteRepair, quoteRigSale, quoteWeaponSale, selectFrame, sellEnhancement, sellRig, sellWeapon, stageMountWeapon, workOrderFor, type DeployedPilot, type RefitDraft } from './company';
import { dismissPilot, getPilot, getPilotStats, hirePilot } from './pilots';
import { pilotCoordination } from './pilot-relationships';
import { clearAssignmentPicker, isShipScreen, prepareRepairEstimate, renderCompany, renderShipHeader, SHIP_SECTIONS, type CompanyEditor, type ShipDepartment, type ShipScreen } from './company-ui';
import { availableMenuControl, focusMenuControl, jumpMenuList, menuControls, menuPageList, menuScrollArea, moveMenuFocus, scrollMenu, selectMenuControl, type MenuDirection } from './menu-focus';
import { mountChoicePicker } from './choice-picker';
import { resolveCompanyEvent } from './company-events';
import { renderCompanyEvent } from './company-event-ui';
import { mountWorkspaceLayout, revealWorkspaceElement, selectWorkspacePane, focusWorkspace, rememberWorkspaceFocus, moveWorkspaceFocus, cycleWorkspaceView, stepWorkspacePage, inspectWorkspacePane, workspaceBackTarget, workspaceControls, workspaceNavigationLocked } from './workspace';
import { disconnectPilotPortraits } from './pilot-portraits/portrait';
import { mountDialogLayout, stepDialogNavigation } from './dialog-layout';
import { isAmbush, isRegistration, isSalvageLine, narrativeLines, renderContact, storyDialogue, storySpeaker, type NarrativePart } from './meridian-story';
import { meridianRadio } from './meridian-field';
import { completeEscape, createEscape, escapeMessage, INTRO_FRAMES, INTRO_LINES, type IntroFrame } from './intro';

type DebriefMode = 'settlement' | 'review';
type EscapeOrigin = 'campaign' | 'training' | 'instant-action';

const savedLocation = function (company: Campaign): string {
	return company.transit ? `In transit to ${getPlanet(company.transit.destination).name} · ${company.transit.remainingDays}d left` : getPlanet(company.planetId).name;
};

const element = function (id: string): HTMLElement {
	const value = document.getElementById(id);
	if (!(value instanceof HTMLElement)) throw new Error(`Missing interface element: ${id}`);
	return value;
};
// Replacing even identical text invalidates styles before the next canvas
// text measurement or HUD layout read. Keep unchanged labels intact.
const setHudText = function (node: Element, text: string) {
	if (node.textContent !== text) node.textContent = text;
};
const inputElement = function (id: string): HTMLInputElement {
	const value = element(id);
	if (!(value instanceof HTMLInputElement)) throw new Error(`Missing input: ${id}`);
	return value;
};
const formatTime = function (time: number) { return `${Math.floor(time / 60)}:${Math.floor(time % 60).toString().padStart(2, '0')}`; };
const usesMenuScore = function (screen: RuntimeBaseScreen) {
	return screen === 'title' || screen === 'jump' || isShipScreen(screen)
		|| screen === 'training-setup' || screen === 'training-result' || screen === 'situation-setup' || screen === 'situation-team';
};
const isEscapeSetup = function (screen: RuntimeBaseScreen) {
	return screen === 'intro' || screen === 'rig-bay' || screen === 'escape-result';
};
const shutdown = await mountGame('game', async function (container, onCleanup) {
	const viewportAbort = new AbortController();
	onCleanup(function () { viewportAbort.abort(); });
	mountFullscreenViewport(viewportAbort.signal);
	const canvas = container.querySelector('canvas');
	if (!canvas) throw new Error('Missing battlefield');
	canvas.tabIndex = 0;
	const presentation = createPresentation(canvas);
	onCleanup(presentation.dispose);
	const combatRuntime = createCombatRuntime();
	const navigation = createRuntimeNavigation();
	const runtimeInput = createRuntimeInput();
	const world = ECSpresso.create()
		.withPlugin(combatRuntime.plugin)
		.withPlugin(runtimeInput.plugin)
		.withPlugin(presentation.plugin)
		.withPlugin(navigation.plugin)
		.withScreens(navigation.screens)
		.withFixedTimestep(1 / 60)
		.build();
	onCleanup(function () { return world.dispose(); });
	presentation.bind(combatRuntime);
	await world.initialize(); await navigation.initialize();
	const audio = createAudio();
	const armorBursts = createRigDefeatAudio();
	onCleanup(audio.dispose);
	const resetAudioForMenuEntry = function () {
		// Clear old scene audio when entering menus, not when moving within them.
		if (!usesMenuScore(navigation.screen)) audio.reset();
	};
	const padInput = createGamepadInput();
	const sprint = createSprintInput();
	const arcadeThrottle = createArcadeThrottle();
	onCleanup(padInput.reset);
	const feedback = createControllerFeedback();
	onCleanup(feedback.dispose);
	const desktop = window.heavyRigDesktop;
	const demo = desktop?.demo === true;
	const profile = readProfile();
	const trialParams = new URLSearchParams(demo ? '' : location.search);
	const rigTestActive = !demo && rigTestEnabled;
	const rigTrialFrame = trialParams.get('rig-test');
	// Show the approved base paint in the Blackstep handling preview without
	// changing the company or the player's saved livery.
	if (rigTrialFrame === 'blackstep' || rigTrialFrame === 'blackstep-b' || rigTrialFrame === 'blackstep-c') profile.settings.mechSkin = 'original';
	const defensePacing = !rigTestActive && trialParams.has('defense-pacing');
	let trialSeed = rigTestActive ? undefined : defensePacing ? DEFENSE_TRIAL_SEED : fieldTrialSeed(trialParams.get('field-trial'));
	const reserveTrialSeed = !rigTestActive && trialSeed === undefined ? fieldTrialSeed(trialParams.get('reserve-flight')) : undefined;
	const sessionOnly = rigTestActive || trialSeed !== undefined || reserveTrialSeed !== undefined;
	const steamSaves = demo ? undefined : desktop?.steamCompanySaves;
	const reportControllerInput = desktop?.reportControllerInput && createControllerDiagnostics(desktop.reportControllerInput);
	presentation.setSkin(profile.settings.mechSkin);
	const companies = createCompanySession(sessionOnly || demo, steamSaves);
	if (steamSaves) {
		element('save-conflict-title').textContent = 'COMPANY SAVE CHANGED.';
		const message = element('save-conflict').querySelector('[data-dialog-text]');
		if (message) message.textContent = 'The Steam company file changed since it was opened. Play is paused to protect it. Reload the saved company.';
	}
	onCleanup(companies.close);
	let campaign = companies.current.company ?? createCampaign();
	let campaignSaved = companies.saved;
	const shipToast = element('ship-toast');
	const shipToastSave = shipToast.querySelector('[data-save-status]');
	const shipToastDetail = element('ship-toast-detail');
	let shipToastTimeout = 0;
	let wasAboardShip = false;
	const clearShipToast = function () { window.clearTimeout(shipToastTimeout); shipToast.hidden = true; };
	onCleanup(clearShipToast);
	const showShipToast = function (detail: string, save?: 'saved' | 'unsaved') {
		clearShipToast();
		shipToast.dataset['save'] = save ?? '';
		if (shipToastSave) shipToastSave.textContent = save === 'saved' ? 'Company saved.' : save === 'unsaved' ? 'Storage unavailable · session only' : '';
		shipToastDetail.textContent = detail;
		shipToast.hidden = false;
		shipToastTimeout = window.setTimeout(clearShipToast, save === 'unsaved' ? 7500 : 4500);
	};
	let campaignConflict = false;
	let destination: PlanetId = campaign.planetId;
	let selectedContract: string | undefined;
	let readingLead: string | undefined;
	let briefingOrigin: BriefingOrigin = 'board';
	let editedOperation: string | undefined;
	let shipId: CarrierId = 'wayfarer';
	let lastBridgeStation: ShipDepartment = 'starmap';
	let clockTarget: string | undefined;
	let clockResumeTarget: string | undefined;
	let clockNotice = '';
	const resetClock = function () {
		clockTarget = undefined; clockResumeTarget = undefined; clockNotice = '';
	};
	const aboard = function (source = campaign) { return carrierCompany(source, shipId) ?? source; };
	let jumpArrival: { departure?: ReturnType<typeof presentation.createJumpDeparture>; transmission: boolean } | undefined;
	const abort = new AbortController(); const listenerOptions = { signal: abort.signal };
	onCleanup(function () { abort.abort(); });
	onCleanup(disconnectPilotPortraits);
	mountTitleSignals(element('title'), abort.signal);
	const commandDeck = mountCommandDeck(element('command-deck'), abort.signal);
	const jumpPanel = element('jump');
	const releaseJump = function () {
		jumpArrival?.departure?.dispose();
		jumpArrival = undefined;
		delete jumpPanel.dataset['jumpView'];
		jumpPanel.style.removeProperty('--jump-caption');
		commandDeck.endJump();
	};
	onCleanup(releaseJump);
	world.onScreenExit('jump', releaseJump);
	const updateWorkspaceLayout = mountWorkspaceLayout(container, abort.signal);
	const updateDialogLayout = mountDialogLayout(container, abort.signal);
	const keys = new Set<string>(); const pending = new Set<string>(); const held = new Map<number, string>();
	const coarsePointer = window.matchMedia('(any-pointer: coarse)');
	const primaryPointer = window.matchMedia('(pointer: coarse)');
	const portrait = window.matchMedia('(orientation: portrait)');
	const hasTouch = function () { return coarsePointer.matches || navigator.maxTouchPoints > 0; };
	const updateFullscreenShortcut = mountDisplayMode(container, desktop, abort.signal);
	const ui = {
		phase: element('phase'), status: element('status'), warzoneTally: element('warzone-tally'),
		coolant: element('coolant-value'), message: element('message'),
		sound: element('sound'), stripHull: element('strip-hull'), armor: element('armor-gauge'), scope: element('target-readout'), stripHeat: element('strip-heat'), stripDrive: element('strip-drive'), stripDriveLabel: element('strip-drive-label'),
		stripHullFill: element('strip-hull-fill'), stripHeatFill: element('strip-heat-fill'), stripRelay: element('strip-relay'),
		strip: element('combat-strip'), weapons: element('fire-console'), radar: element('tactical-radar'), radarButton: element('toggle-radar'), pauseRadar: element('pause-radar'), bayContinue: element('bay-continue'),
	};
	const touchDock = element('touch');
	const touchDriveButton = element('touch-drive');
	const touchFireButton = element('touch-fire');
	const touchHeadlights = element('touch-headlights');
	const touchHeadlightsState = element('touch-headlights-state');
	const zoomControl = element('touch-zoom');
	const stripTask = ui.phase.parentElement;
	const boostPanel = element('duel-boost');
	const boostStatus = element('boost-status');
	const touchDash = element('touch-dash');
	const dashStatus = element('touch-dash-status');
	const bayHoldProgress = container.querySelector<HTMLProgressElement>('#bay-hold-progress');
	const touchTargetStatus = element('touch-target-status');
	const radio = element('chapter-radio');
	const cockpitElements = [...container.querySelectorAll<HTMLElement>('.strip-vitals, .strip-task, .strip-actions, #tactical-radar, #touch-target-status, .weapon-console, #zoom-hold, #zoom-panel, #zoom-value')];
	const touchClusters = [...container.querySelectorAll<HTMLElement>('.touch-drive-cluster, .touch-fire-cluster')];
	const touchControls = [...touchDock.querySelectorAll<HTMLElement>('button')];
	let hudObstructions: ScreenRect[] = [];
	let pointerObstructions: ScreenRect[] = [];
	const refreshHudObstructions = function () {
		const field = canvas.getBoundingClientRect();
		if (!ui.scope.hidden || !radio.hidden || container.classList.contains('bay-objective-focus')) {
			const bottom = Math.max(ui.strip.getBoundingClientRect().bottom, stripTask?.getBoundingClientRect().bottom ?? 0);
			ui.scope.style.setProperty('--task-bottom', `${bottom - field.top}px`);
			container.style.setProperty('--bay-objective-bottom', `${bottom - container.getBoundingClientRect().top}px`);
		}
		if (zoomControl.offsetWidth > 0) {
			if (portrait.matches) {
				// The task may wrap below the strip and the mount row may sit above the dock.
				const top = Math.max(ui.strip.getBoundingClientRect().bottom, stripTask?.getBoundingClientRect().bottom ?? 0);
				const bottom = Math.min(touchDock.getBoundingClientRect().top, ui.weapons.getBoundingClientRect().top,
					touchTargetStatus.offsetHeight ? touchTargetStatus.getBoundingClientRect().top : Infinity);
				zoomControl.style.setProperty('--touch-zoom-center', `${(top + bottom) / 2 - field.top}px`);
				zoomControl.style.setProperty('--touch-zoom-room', `${bottom - top}px`);
			} else {
				// The compact dock has no cluster boxes. Its thumb controls bound the zoom row.
				const driveCluster = touchDriveButton.parentElement;
				const fireCluster = touchFireButton.parentElement;
				const left = (driveCluster?.offsetWidth ? driveCluster : touchDriveButton).getBoundingClientRect().right;
				const right = (fireCluster?.offsetWidth ? fireCluster : touchFireButton).getBoundingClientRect().left;
				zoomControl.style.setProperty('--touch-zoom-center', `${(left + right) / 2 - field.left}px`);
				zoomControl.style.setProperty('--touch-zoom-room', `${right - left}px`);
			}
		}
		// The compact touch grid lays out the individual controls with display: contents on their clusters.
		const touchObstructions = touchClusters.some(function (node) { return node.offsetWidth > 0; }) ? touchClusters : touchControls;
		const bounds = function (node: HTMLElement) {
			const rect = node.getBoundingClientRect();
			return { left: rect.left - field.left, right: rect.right - field.left, top: rect.top - field.top, bottom: rect.bottom - field.top };
		};
		// The readout appears on acquisition. It must not block the pointer that revealed it.
		pointerObstructions = [...cockpitElements, ...touchObstructions].filter(function (node) { return node.offsetWidth > 0; }).map(bounds);
		hudObstructions = [...pointerObstructions];
		if (ui.scope.offsetWidth) hudObstructions.push(bounds(ui.scope));
		if (radio.offsetWidth) hudObstructions.push(bounds(radio));
	};
	const weaponButtons = FIRE_BINDINGS.map(function (binding) {
		const button = document.createElement('button'); button.className = 'weapon'; button.dataset['control'] = binding.action;
		button.innerHTML = '<b></b><small class="weapon-prompt"></small><span class="weapon-resource"><span class="weapon-ammo"></span><em></em></span><span class="group-badge"></span><i></i>';
		return button;
	});
	element('weapon-bank').replaceChildren(...weaponButtons);
	const choicePicker = mountChoicePicker(container, abort.signal, function () {
		screenRevision++; padInput.requireNeutral(); updateMenuHint();
	});
	const trainingSetup = mountTrainingSetup(element('training-fit'), choicePicker);
	const situationSetup = mountSituationSetup(element('situation-fit'), element('situation-team-fit'), choicePicker, reserveTrialSeed);
	let situationSim: { settings: Settings; storageStatus: string; run?: { setup: SituationSetup; seed: number; difficulty: Difficulty } } | undefined;
	let training: Training | undefined;
	let escape = false;
	let escapeOrigin: EscapeOrigin = 'campaign';
	let introFrame: IntroFrame = 'kestrel';
	let bayLesson: ReturnType<typeof createBayLesson> | undefined;
	let bayBriefing: BayBriefingStage | undefined;
	let fieldDialogue: { sequence: ReturnType<typeof storyDialogue>; onComplete: () => void } | undefined;
	let bayCleared = false;
	let escapeFade: { elapsed: number; switched: boolean } | undefined;
	const fadeMask = element('escape-fade');
	const clearEscapeFade = function () { escapeFade = undefined; fadeMask.hidden = true; };
	let narrativePart: NarrativePart = 'before';
	const meridianOpening = function () { return escapeOrigin === 'campaign' && campaign.story?.id === 'meridian'; };
	const companyName = inputElement('company-name');
	let introDialogue = storyDialogue(INTRO_LINES, 'timed');
	let narrativeWaiting = false;
	let cinematicElapsed = 0;
	let cinematicStartedAt: number | undefined;
	const cinematicTimeNow = function () {
		return cinematicStartedAt === undefined ? cinematicElapsed : (performance.now() - cinematicStartedAt) / 1000;
	};
	const pauseCinematicClock = function () {
		cinematicElapsed = cinematicTimeNow();
		cinematicStartedAt = undefined;
	};
	let trainingOrigin: 'title' | ShipScreen = 'title';
	let editor: CompanyEditor = { loadout: [...(getOwnedMech(aboard())?.loadout ?? [])], reserves: [...(getOwnedMech(aboard())?.reserves ?? [])], slot: null };
	const mouseButtons = new Set<number>();
	const consumedMouseButtons = new Set<number>();
	let state = combatRuntime.attach(createState({ difficulty: profile.settings.difficulty })); let gaits = createGaits(state); let muted = false;
	let sortieEnding: { owner: typeof state; kind: 'fall' | 'pickup'; startedAt: number; elapsed: number; reveal?: (now: number) => void } | undefined;
	const radarViewport = window.matchMedia('(width > 700px) and (height > 520px)');
	const radarLabel = element('radar-label');
	const radarShortcut = element('radar-shortcut');
	const ordersShortcut = element('orders-shortcut');
	let radarOwner: typeof state | undefined;
	const radarAvailable = function () {
		return radarViewport.matches && !container.classList.contains('touch-enabled') && state.outcome === 'playing' && sortieEnding?.owner !== state;
	};
	const updateRadar = function () {
		const available = radarAvailable();
		if (!available || radarOwner !== state) radarOwner = undefined;
		const open = radarOwner === state;
		ui.radarButton.hidden = !available;
		ui.radarButton.setAttribute('aria-expanded', String(open));
		ui.radar.hidden = !open;
		if (available && navigation.screen === 'playing') setHudText(radarLabel, `${String(fieldContacts(state).length + spottedPosts(state).length).padStart(2, '0')} contacts ${open ? '▴' : '▾'}`);
		if (open && navigation.screen === 'playing') {
			const room = ui.weapons.getBoundingClientRect().top - ui.strip.getBoundingClientRect().bottom - 6;
			ui.radar.style.maxHeight = `${Math.max(0, Math.floor(room))}px`;
		}
		if (navigation.screen === 'pause-panel') {
			const changed = ui.pauseRadar.hidden === available;
			ui.pauseRadar.hidden = !available;
			ui.pauseRadar.textContent = open ? 'Hide tactical map' : 'Show tactical map';
			if (changed && !element('pause-panel').hidden) updateDialogLayout();
		}
	};
	const toggleRadar = function () {
		if (!radarAvailable()) return false;
		radarOwner = radarOwner === state ? undefined : state;
		lastHud = 0;
		return true;
	};
	const squadOrdersRoot = element('squad-orders');
	const canIssueSquadOrders = function () {
		return state.outcome === 'playing' && state.squadmates.some(function (mate) { return mate.hp > 0; });
	};
	const squadOrders = mountSquadOrders(squadOrdersRoot, {
		apply: function (current, changes) {
			if (navigation.auxiliary !== 'squad-orders' || navigation.transitioning || campaignConflict || contextLost) return;
			if (combatRuntime.applySquadOrders(current, changes)) setPaused(false);
		},
		back: function () { backFromSquadOrders(); },
	}, abort.signal);
	let acquiredTargetId: number | undefined;
	let aim: AimPoint = { x: 900, y: 450 }; let pointer: Point | undefined; let aimMode: 'pointer' | 'gamepad' | 'touch' = 'pointer';
	const touchTargeting = createTouchTargeting();
	const touchFacing = createTouchFacing();
	let touchAimPointer: number | undefined;
	let fireGroups = createFireGroups(state.frame, state.loadout);
	let armedTouchTriggers = fireGroups.arm();
	const firePulses = new WeakMap<WeaponMount, number>();
	const syncFireGroups = function () {
		if (fireGroups.loadout === state.loadout && fireGroups.frame === state.frame) return;
		fireGroups = createFireGroups(state.frame, state.loadout, !bayLesson && (!training || training.stage === 'range') ? profile.settings.fireGroups : undefined);
		armedTouchTriggers = fireGroups.arm();
	};
	let frame = 0; let previous = 0; let lastHud = 0;
	onCleanup(function () { cancelAnimationFrame(frame); });
	let message = ''; let messageUntil = 0; let terminalUntil = 0; let contextLost = false; let focused = true;
	const auxiliaryOpeners = new Map<RuntimeAuxiliary, HTMLElement>();
	let confirmedAction: (() => void) | undefined;
	let inputMode: 'keyboard' | 'gamepad' | 'touch' = primaryPointer.matches ? 'touch' : 'keyboard'; let controllerLost = false; let screenRevision = 0;
	const defaultAimMode = function () { return inputMode === 'keyboard' ? 'pointer' : inputMode; };
	let movementFacingYard: CombatStateView | undefined;
	let capture: Action | undefined;
	let currentPad: PadInput | undefined;
	let controllerFamily: ControllerFamily = 'generic';
	let lastMenuTarget: HTMLElement | undefined;
	const hangar = createHangarPreviewSlot();
	const hangarRotation = mountHangarRotation(element('mechbay'), abort.signal);
	const teamHangar = createHangarPreviewSlot();
	const teamRotation = mountHangarRotation(element('situation-team'), abort.signal);
	const marketPreview = createHangarPreviewSlot();
	onCleanup(hangar.clear);
	onCleanup(teamHangar.clear);
	onCleanup(marketPreview.clear);
	const rigPreviews = new Map<IntroFrame, ReturnType<typeof createHangarPreview>>();
	const clearRigPreviews = function () { for (const view of rigPreviews.values()) view.dispose(); rigPreviews.clear(); };
	onCleanup(clearRigPreviews);
	const promptDevice = function (): PromptDevice { return inputMode === 'gamepad' ? controllerFamily : inputMode; };
	const steamPrompts = function () { return inputMode === 'gamepad' ? currentPad?.steamInput : undefined; };
	const combatBindings = function () { return steamPrompts() ? steamControllerBindings : profile.settings.controller; };
	const gameplayGlyphs = function () { const steam = steamPrompts(); return steam?.context === 'gameplay' ? steam.glyphs : undefined; };
	const escapePrompts = function () {
		return { ...profile.settings, coolantCharges: state.coolantCharges, controller: combatBindings(), device: inputMode, buttonLabel: function (index: number) {
			return gameplayGlyphs()?.[index]?.label ?? controllerButtonLabel(controllerFamily, index);
		}, touch: inputMode === 'touch' };
	};
	const hasRefitDraft = function () { const mech = getOwnedMech(aboard()); return Boolean(mech && (editor.loadout.some(function (weapon, index) { return weapon !== mech.loadout[index]; }) || editor.reserves.some(function (rounds, index) { return rounds !== mech.reserves[index]; }))); };
	const companyOpen = function () { return isShipScreen(navigation.screen) && !navigation.auxiliary; };
	const companyNavigationReady = function () { return companyOpen() && !choicePicker.root && !navigation.transitioning && !workspaceNavigationLocked(element(navigation.screen)) && !campaignConflict && !contextLost; };
	const canOpenGameMenu = function () {
		return (isShipScreen(navigation.screen) || isEscapeSetup(navigation.screen)) && !navigation.auxiliary && !choicePicker.root
			&& !navigation.transitioning && !campaignConflict && !contextLost && !menu()?.matches('.planet-popover:popover-open');
	};
	let lastSoundState = '';
	const facingMarker = element('touch-facing-marker');
	const trackingMarker = element('touch-lock-marker');
	const clearTouchFacing = function () { touchFacing.clear(); touchAimPointer = undefined; facingMarker.hidden = true; };
	const resetInput = function () { hangarRotation.release(); teamRotation.release(); touchZoom.reset(); acquiredTargetId = undefined; touchDrive.reset(); arcadeThrottle.reset(); sprint.cancel(); touchTargeting.clear(); clearTouchFacing(); trackingMarker.hidden = true; keys.clear(); pending.clear(); held.clear(); mouseButtons.clear(); runtimeInput.clear(); bayLesson?.interrupt(); combatRuntime.setEnabled(false); padInput.requireNeutral(); void feedback.stop(); };
	const battlefieldActive = function () { return !navigation.transitioning && navigation.screen === 'playing' && !navigation.auxiliary && !campaignConflict && !contextLost && !document.hidden && focused; };
	const playing = function () { return battlefieldActive() && sortieEnding?.owner !== state && !fieldDialogue && !bayBriefing && !bayLesson?.choice && !escapeFade; };
	const infoButton = element('touch-info');
	let indicatorInfo = false;
	const toggleIndicatorInfo = function () {
		indicatorInfo = !indicatorInfo;
		container.classList.toggle('show-indicator-info', indicatorInfo);
		infoButton.setAttribute('aria-pressed', String(indicatorInfo));
	};
	infoButton.addEventListener('click', function () { if (playing()) toggleIndicatorInfo(); }, listenerOptions);
	touchHeadlights.addEventListener('click', function () {
		if (playing() && !touchHeadlights.hidden) pending.add('headlights');
	}, listenerOptions);
	facingMarker.addEventListener('pointerdown', function (event) {
		if (event.button !== 0 || !playing() || aimMode !== 'touch') return;
		event.preventDefault();
		clearTouchFacing();
	}, listenerOptions);
	const touchZoom = mountTouchZoom(element('zoom-hold'), element('zoom-panel'), element('zoom-value'), element('zoom-track'), portrait, abort.signal, playing, presentation);
	const touchTank = function () {
		return !bayLesson && (!training || training.stage === 'range') && profile.settings.legControls === 'tank';
	};
	const touchDecay = element('touch-decay');
	const touchDrive = mountTouchDrive(touchDriveButton, element('touch-drive-knob'), abort.signal, playing, touchDecay, touchTank);
	const touchSprint = element('touch-sprint');
	touchSprint.addEventListener('click', function () {
		if (playing()) pending.add('touch-sprint');
	}, listenerOptions);
	const touchContacts = function () {
		const rect = canvas.getBoundingClientRect();
		return visibleTouchContacts(state, presentation.toScreen, rect.width, rect.height, hudObstructions);
	};
	// Dedicated selection reaches contacts anywhere in shared sight. Pointer
	// picking still requires an unobstructed point on the current screen.
	const sensorContacts = function () {
		return playerCombatTargets(state).map(function ({ id, body }) { return { id, point: body }; });
	};
	const selectTarget = function (action: 'nearest' | 'cycle') {
		if (!playing()) return;
		setInputMode('touch'); clearTouchFacing();
		aimMode = 'touch'; pointer = undefined;
		const contacts = sensorContacts();
		touchTargeting[action](contacts, state.player);
		if (bayLesson) {
			bayLesson.target(action, touchTargeting.resolve(contacts)?.id);
			lastHud = 0;
		}
	};
	for (const [suffix, action] of [['nearest', 'nearest'], ['next', 'cycle']] as const) {
		element(`touch-${suffix}`).addEventListener('click', function () {
			if (inputMode === 'touch') selectTarget(action);
		}, listenerOptions);
	}
	const keyboardAction = function (code: string) {
		if (profile.settings.keyboard.dash.includes(code) && duelBoost(state)) return 'dash';
		return ACTIONS.find(function (action) { return profile.settings.keyboard[action].includes(code); });
	};
	const active = function (action: string) { return [...mouseButtons].some(function (button) { return keyboardAction(`Mouse${button}`) === action; }) || [...keys].some(function (code) { return keyboardAction(code) === action; }) || pending.has(action) || [...held.values()].includes(action); };
	const silenceAudio = function () {
		pauseCinematicClock();
		audio.update({ speed: 0, laser: false, heat: 0, active: false, theme: escape && !bayLesson ? 'pursuit' : 'standard' });
	};
	const unlockSound = function () { void audio.unlock(); };
	const shipDetailBack = function (): (() => void) | undefined {
		if (!companyOpen()) return;
		const screen = navigation.screen;
		const root = element(screen);
		if (screen === 'starmap' && root.querySelector('.planet-popover:popover-open')) return function () { closePlanetDetails(root); };
		const slot = editor.slot;
		if (screen === 'mechbay' && slot !== null) return function () {
			editor = { ...editor, slot: null }; refreshCompany(); focusCompany(`[data-loadout-slot="${slot}"]`);
		};
		if (screen === 'pilots' && root.dataset['view'] === 'assignment') {
			const close = root.querySelector<HTMLButtonElement>('[data-close-assignment]');
			if (close) return function () { close.click(); };
		}
		return workspaceBackTarget(root);
	};
	const titleDeck = element('title-deck');
	const titlePicker = element('title-picker');
	const titleMode = element('title-mode');
	const alphaInterstitial = element('alpha-interstitial');
	// Only the browser build carries the Steam release announcement.
	if (!desktop) alphaInterstitial.classList.add('alpha-with-release');
	if (demo) {
		element('alpha-save-warning').hidden = true;
		titleDeck.classList.add('title-demo-deck');
		element('title-save-status').hidden = false;
		element('title-situation-detail').hidden = false;
		element('title-simulator-detail').hidden = false;
		element('title-escape-detail').textContent = 'Play the Rig Bay tutorial and escape.';
		element('escape-result-copy').textContent = 'The guards caught up. Try the escape again, or choose the other rig.';
		const career = element('title-career');
		const situation = element('title-situation');
		situation.classList.replace('title-start-choice', 'title-primary');
		element('title-situation-detail').textContent = 'Set up a one-off sortie and assemble your squad.';
		career.before(situation, element('title-links'));
		for (const [choice, label] of [[career, 'Career'], [element('title-campaign'), 'Campaign']] as const) {
			choice.className = 'title-start-choice title-demo-locked';
			choice.setAttribute('disabled', '');
			choice.replaceChildren();
			render(html`<span>${label}</span><span class="title-demo-stamp"><svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="1"/><path d="M5 7V5a3 3 0 0 1 6 0v2"/></svg>Full version</span>`, choice);
		}
	}
	if (!demo) {
		element('handbook-first-crew').textContent = 'Check Company log on the command deck. In Career, Second Seat on Drywell offers a damaged Specter A and a drop pod. In Stolen Freedom, open Campaign contracts and rescue Flint in A Debt Owed for the other starter rig and a pod. Leave room for both. Hire a pilot in Recruitment, then choose Bring wing when preparing a squad.';
		element('handbook-weapon-tiers').textContent += ' In Stolen Freedom, Drywell also stocks ARC and STROBE after Flint’s rescue. The Accord’s yard deal offers all energy models one tier ahead, up to tier 5.';
	}
	const startupCover = element('startup-cover');
	const startupLoader = element('startup-loader');
	let alphaNoticePending = !sessionOnly;
	type TitleGroup = CompanySlot | 'simulator';
	let titleGroup: TitleGroup | undefined;
	const titleFileStatus = function (message: string) {
		const status = element('title-file-status');
		status.textContent = message;
		status.hidden = !message;
	};
	const steamSaveIssue = function (save: SlotSave) {
		if (save.steamStorage === 'rejected') return 'This Steam save is unsupported or unreadable. It was left untouched.';
		return save.steamStorage === 'unavailable' ? 'Steam company storage is unavailable. Relaunch from Steam to try again.' : undefined;
	};
	const refreshTitleCompany = function () {
		if (!titleGroup || titleGroup === 'simulator') return;
		const save = companies.get(titleGroup);
		const mode = slotName(titleGroup);
		const company = save.company;
		element('title-mode-heading').textContent = mode;
		element('title-continue').hidden = !company;
		if (company) {
			const deployment = company.deployed && company.active ? ` · ${company.active.title} · Restart sortie` : '';
			const storage = !companies.isSaved(titleGroup) ? ' · Session only · storage unavailable' : save.requiresReplacement ? ' · Confirm backup recovery' : save.recovered ? ' · Backup recovered' : '';
			element('title-summary').textContent = `${company.companyName ? company.companyName + ' · ' : ''}Day ${company.day} · ${savedLocation(company)}${deployment}${storage}`;
		}
		const start = element('title-new');
		start.classList.toggle('title-primary', !company);
		start.classList.toggle('title-start-choice', Boolean(company));
		element('title-new-label').textContent = `New ${mode}`;
		element('title-new-detail').textContent = save.requiresReplacement
			? `${steamSaves ? 'Steam' : 'Local'} save incompatible or unreadable. Confirm to start over.`
			: steamSaveIssue(save) ?? (titleGroup === 'career' ? 'Start aboard the Wayfarer.' : 'Chapter One · Stolen Freedom');
	};
	const setTitleGroup = function (group: TitleGroup | undefined) {
		if (demo && group && group !== 'simulator') return;
		titleGroup = group;
		titlePicker.hidden = group !== 'simulator';
		titleMode.hidden = !group || group === 'simulator';
		titleDeck.hidden = !titleMode.hidden;
		titleDeck.inert = group === 'simulator';
		element('title-simulator').setAttribute('aria-expanded', String(group === 'simulator'));
		titleFileStatus('');
		refreshTitleCompany();
		screenRevision++;
	};
	const titleInitial = function () {
		if (alphaNoticePending) return element('alpha-continue');
		if (titleGroup === 'simulator') return element('title-intro');
		if (titleGroup) return element(companies.get(titleGroup).company ? 'title-continue' : 'title-new');
		return element(demo ? 'title-situation' : 'title-career');
	};
	const updateMenuHint = function () {
		const device = promptDevice();
		const steam = steamPrompts();
		const menuGlyph = function (action: Parameters<typeof renderGlyph>[1], stickDirections = true) { return renderGlyph(device, action, stickDirections, steam?.glyphs); };
		refreshNavigationGlyphs(container, device, steam);
		for (const node of container.querySelectorAll<HTMLElement>('[data-controller-bindings]')) {
			const names = node.dataset['controllerBindings']?.split(' ') ?? [];
			const bindings = names.flatMap(function (name) {
				const action = CONTROLLER_ACTIONS.find(function (action) { return action === name; });
				return action === undefined ? [] : [profile.settings.controller[action]];
			});
			render(steam ? html`<span>Set in Steam Input</span>` : html`${bindings.map(function (index) { return renderControllerButton(controllerFamily, index); })}`, node);
		}
		for (const node of container.querySelectorAll<HTMLElement>('[data-controller-button]')) render(renderControllerButton(controllerFamily, Number(node.dataset['controllerButton']), steam?.glyphs), node);
		const root = menu();
		const focusedElement = document.activeElement;
		const onChart = root?.matches('#starmap[data-view="route"]');
		const chartAiming = inputMode === 'gamepad' && onChart && focusedElement?.matches('.territory-viewport');
		if (root && focusedElement instanceof HTMLElement && root.contains(focusedElement) && focusedElement.matches('button, input, select, a')) lastMenuTarget = focusedElement;
		if (device === 'touch') { render(nothing, element('menu-input-hint')); return; }
		const target = root && lastMenuTarget?.isConnected && root.contains(lastMenuTarget) && availableMenuControl(lastMenuTarget) ? lastMenuTarget : undefined;
		const pick = root === squadOrdersRoot ? root.querySelector<HTMLElement>('.squad-map')?.dataset['pick'] : undefined;
		const pickingOrder = pick === 'move' || pick === 'attack';
		const adjustable = target instanceof HTMLInputElement && (target.type === 'range' || target.type === 'number');
		const directionLabel = adjustable ? '↑↓ Move · ←→ Adjust' : pickingOrder && target?.matches('.squad-map-confirm')
			? pick === 'move' ? 'Move cursor' : 'Choose target' : 'Navigate';
		const toggling = target?.matches('input[type="checkbox"], input[type="radio"]');
		const canSelect = !chartAiming && target && (target.matches('button, a') || toggling);
		const popoverId = root?.matches('.planet-popover:popover-open') ? root.id : nothing;
		const companyShortcuts = companyNavigationReady();
		const bumperLabel = root?.id === 'command-deck' ? 'Station' : root?.id === 'situation-team' ? 'Squad slot'
			: root && menuPageList(root) ? 'Page up/down' : undefined;
		const detailBack = shipDetailBack();
		const backToBridge = companyShortcuts && navigation.screen !== 'command-deck';
		const menuShortcut = canOpenGameMenu() && !isShipScreen(navigation.screen);
		const canGoBack = choicePicker.root || (navigation.auxiliary ? navigation.auxiliary !== 'save-conflict' && !(navigation.auxiliary === 'company-event' && campaign.events?.pending)
			: root === titlePicker || root === titleMode || detailBack || backToBridge || ['pause-panel', 'training-setup', 'training-result', 'situation-setup', 'situation-team', 'situation-result'].includes(navigation.screen));
		const backLabel = choicePicker.root || capture || pickingOrder || navigation.auxiliary === 'confirm' ? 'Cancel'
			: navigation.auxiliary === 'rig-bay-briefing' || navigation.auxiliary === 'dialogue' ? 'Pause' : !navigation.auxiliary && navigation.screen === 'pause-panel' ? 'Resume' : backToBridge && !detailBack ? 'Bridge' : 'Back';
		render(html`
			${root && !capture && menuControls(root).length > 1 ? html`<span class="menu-key">${menuGlyph('move', !onChart)}<span class="key-label">${directionLabel}</span></span>` : ''}
			${bumperLabel ? html`<span class="menu-key">${menuGlyph('previousDepartment')}${menuGlyph('nextDepartment')}<span class="key-label">${bumperLabel}</span></span>` : ''}
			${root?.id === 'situation-setup' ? html`<span class="menu-key">${menuGlyph('nextPage')}<span class="key-label">Configure team</span></span>` : ''}
			${root?.id === 'situation-team' ? html`<span class="menu-key">${menuGlyph('previousPage')}<span class="key-label">Mission</span></span>` : ''}
			${root && !onChart && inputMode === 'gamepad' && !capture && menuScrollArea(root) ? html`<span class="menu-key">${renderRightStickGlyph(steam?.glyphs)}<span class="key-label">Scroll</span></span>` : ''}
			${root?.matches('#confirm, .action-menu') && device === 'keyboard' && !capture && menuScrollArea(root) ? html`<span class="menu-key">${renderKeyboardBindings(['PageUp', 'PageDown'])}<span class="key-label">Scroll</span></span>` : ''}
			${canSelect && !capture ? html`<button class="menu-key" popovertarget=${popoverId} popovertargetaction="show" @click=${function (event: MouseEvent) {
				event.preventDefault();
				if (root && root === menu() && availableMenuControl(target)) { focusMenuControl(target); selectMenuControl(root, target); }
			}}>${device === 'keyboard' && toggling ? renderKeyboardBindings(['Space']) : menuGlyph('confirm')}<span class="key-label">Select</span></button>` : ''}
			${canGoBack ? html`<button class="menu-key" popovertarget=${popoverId} popovertargetaction="show" @click=${function (event: MouseEvent) { event.preventDefault(); back(); }}>${menuGlyph('back')}<span class="key-label">${backLabel}</span></button>` : ''}
			${menuShortcut ? html`<button class="menu-key" @click=${openGameMenu}>${menuGlyph('menu')}<span class="key-label">Game Menu</span></button>` : ''}
			${companyShortcuts ? html`<button class="menu-key" @click=${function () { showAuxiliary('handbook'); }}>${menuGlyph('help')}<span class="key-label">Handbook</span></button>` : ''}
			${companyShortcuts && hasRefitDraft() ? html`<button class="menu-key" @click=${discardDraft}>${menuGlyph('discard')}<span class="key-label">Discard draft</span></button>` : ''}
		`, element('menu-input-hint'));
	};
	const setInputMode = function (value: typeof inputMode) {
		const touchLayout = value === 'touch' || value === 'keyboard' && profile.settings.touchControls;
		if (container.classList.contains('touch-enabled') === touchLayout && inputMode === value && container.dataset['input'] === value && container.dataset['promptDevice'] === promptDevice() && container.classList.contains('couch-ui') === (value === 'gamepad' || profile.settings.couchUI)) return;
		if (!touchLayout) touchZoom.reset();
		if (inputMode !== value) { sprint.cancel(); arcadeThrottle.reset(); }
		if (inputMode === 'gamepad' && value !== 'gamepad' && menu()) {
			padInput.requireNeutral();
			clearTerritoryReticle(element('starmap'));
		}
		if (inputMode !== value && (value === 'touch' || inputMode === 'touch' || value === 'keyboard' && aimMode !== 'pointer')) {
			aimMode = value === 'keyboard' ? 'pointer' : value;
			pointer = undefined; acquiredTargetId = undefined; clearTouchFacing();
			if (value === 'keyboard') aim = touchAimPoint(state.player, state.player.turret);
			if (value === 'touch') touchTargeting.clear();
		}
		if (value !== 'touch') { touchTargeting.clear(); touchDrive.reset(); held.forEach(function (action, id) { if (action === 'touch-fire') held.delete(id); }); pending.delete('touch-fire'); }
		if (container.classList.contains('touch-enabled') !== touchLayout) { held.clear(); pending.clear(); }
		container.classList.toggle('touch-enabled', touchLayout);
		lastHud = 0;
		inputMode = value; container.dataset['input'] = value; container.dataset['promptDevice'] = promptDevice();
		container.classList.toggle('using-gamepad', value === 'gamepad');
		container.classList.toggle('couch-ui', value === 'gamepad' || profile.settings.couchUI);
		render(touchLayout ? '' : renderGlyph(promptDevice(), 'menu', true, steamPrompts()?.glyphs), element('pause-prompt'));
		renderControllerMappings();
		if (navigation.auxiliary === 'rig-bay-briefing') renderBayBriefing();
		if (navigation.auxiliary === 'fire-groups') showFireGroups();
		updateMenuHint();
		updateWorkspaceLayout(); updateDialogLayout();
	};
	const useCombatPointer = function () {
		// Steam Input can send mouse motion for trackpad or gyro aim alongside
		// controller movement and fire. Aim can change without changing the HUD.
		if (inputMode !== 'gamepad') setInputMode('keyboard');
	};
	const save = function () {
		if (situationSim) return;
		element('storage-status').textContent = sessionOnly ? 'Preferences last for this session.' : saveProfile(profile) ? 'Preferences are saved on this device.' : 'Device storage is unavailable. You can keep playing; records will last for this session.';
	};
	const rememberInstantActionBriefing = function () {
		if (profile.instantActionBriefed) return;
		profile.instantActionBriefed = true;
		save();
	};
	const updateSettings = function () {
		audio.setMix(profile.settings);
		for (const name of ['master', 'music', 'effects'] as const) {
			inputElement(`${name}-volume`).value = String(Math.round(profile.settings[name] * 100));
			element(`${name}-output`).textContent = `${Math.round(profile.settings[name] * 100)}%`;
		}
		inputElement('show-touch').checked = profile.settings.touchControls;
		inputElement('large-interface').checked = profile.settings.couchUI;
		inputElement('controller-vibration').checked = profile.settings.vibration;
		element('keyboard-sprint-mode').textContent = `KEYBOARD SPRINT: ${profile.settings.keyboardSprintMode.toUpperCase()}`;
		element('controller-sprint-mode').textContent = `CONTROLLER SPRINT: ${profile.settings.controllerSprintMode.toUpperCase()}`;
		element('leg-controls').textContent = `LEG CONTROLS: ${profile.settings.legControls.toUpperCase()}`;
		element('torso-aim').textContent = `CONTROLLER TORSO AIM: ${profile.settings.torsoAim.toUpperCase()}`;
		setInputMode(inputMode);
	};
	const screenSurface = function () {
		const screen = navigation.auxiliary ?? navigation.screen;
		if (screen === 'title' && alphaNoticePending) return 'alpha-interstitial';
		return screen === 'dialogue' ? 'intro' : screen;
	};
	const menu = function () {
		if (!startupCover.hidden) return undefined;
		if (choicePicker.root) return choicePicker.root;
		if (navigation.auxiliary) return element(screenSurface());
		if (navigation.screen === 'title') return alphaNoticePending ? alphaInterstitial : titleGroup === 'simulator' ? titlePicker : titleGroup ? titleMode : titleDeck;
		if (navigation.screen === 'playing') return undefined;
		const screen = element(navigation.screen);
		return navigation.screen === 'starmap' ? screen.querySelector<HTMLElement>('.planet-popover:popover-open') ?? screen : screen;
	};
	const syncScreen = function (focus = true) {
		screenRevision++;
		const aboardShip = isShipScreen(navigation.screen);
		if (aboardShip && !wasAboardShip && companies.openForPlay && !campaignSaved && (shipToast.hidden || shipToast.dataset['save'] !== 'unsaved')) {
			showShipToast('', 'unsaved');
		}
		wasAboardShip = aboardShip;
		if (capture && navigation.auxiliary !== 'settings') { capture = undefined; renderMappings(); }
		const ordersWasOpen = !squadOrdersRoot.hidden;
		const practice = training?.stage === 'range';
		const finishingSortie = sortieEnding?.owner === state && sortieEnding.reveal !== undefined;
		element('skip-rig-bay').textContent = bayLesson?.mode === 'acceptance' ? 'SKIP TEST' : 'SKIP TUTORIAL';
		element('skip-rig-bay').hidden = !bayLesson || bayLesson.stage === 'exit';
		element('reset').hidden = finishingSortie || !training && !escape && !situationSim;
		element('reset').textContent = bayLesson?.mode === 'breakout' ? 'RESTART BREAKOUT' : bayLesson?.mode === 'acceptance' ? 'RESTART TEST' : bayLesson ? 'RESTART TUTORIAL' : situationSim ? 'RESTART INSTANT ACTION' : escape ? 'RESTART ESCAPE' : practice ? 'RESET RANGE' : 'RESTART DRILLS';
		element('pause-training-loadout').hidden = !training;
		element('pause-squad-orders').hidden = !canIssueSquadOrders();
		element('pause-fire-groups').hidden = finishingSortie || Boolean(bayLesson || training && !practice) || state.loadout.length === 0;
		element('leave').hidden = finishingSortie;
		element('leave').textContent = bayLesson?.mode === 'acceptance' ? 'LEAVE TEST…' : situationSim ? 'LEAVE INSTANT ACTION…' : trialSeed !== undefined ? 'FIELD BRIEFING' : escape ? 'LEAVE ESCAPE…' : training ? 'LEAVE TRAINING…' : 'LEAVE SORTIE…';
		element('training-deploy').hidden = !companies.openForPlay || !campaign.active && !campaign.operations?.length;
		element('training-briefing').textContent = trainingOrigin === 'title' ? 'RETURN TO TITLE' : 'RETURN TO SHIP';
		if (navigation.screen === 'pause-panel') {
			updateHud();
			const contract = state.mission?.contract;
			const operation = bayLesson?.mode === 'acceptance' ? 'Acceptance test · B-17' : bayLesson?.mode === 'breakout' ? 'Breakout' : bayLesson ? 'Control check' : escape ? 'Stolen Freedom' : training ? 'Wayfarer training' : contract ? `${getPlanet(contract.planetId).name} / ${isLocalDispatch(contract) ? 'Local dispatch' : getFaction(contract.employer).shortName} · ${isContainment(contract) ? 'Containment' : MISSION_NAMES[contract.kind]}` : 'Relay 09';
			const detail = state.player.overheated ? `Shutdown / Restart at ${HEAT_RECOVERY}% heat`
				: training && training.stage !== 'range' && inputMode === 'touch'
					? trainingCopy(training.stage, false, { ...profile.settings, touch: true }).instruction : ui.status.textContent;
			const squad = state.squadmates.map(function (mate) { return `${mate.callsign} ${mate.hp > 0 ? Math.ceil(mate.hp) + '%' : 'DOWN'}`; });
			const p = state.player;
			const frame = rigFrame(state.frame, p.build);
			const weight = frameWeight(state.frame, state.loadout);
			const speedLimit = p.arcadeBacking || p.speed < 0 ? frame.reverseSpeed * weight.modifier : frame.speed * weight.modifier;
			const topSpeed = !p.overheated ? p.driveVectors?.speedLimit : undefined;
			const speed = `${Math.abs(p.speed).toFixed(0)} / ${(topSpeed ?? speedLimit * rigSpeedMultiplier(p.overheated, p.sprinting)).toFixed(0)} m/s`;
			const load = `${massLabel(weight.total)} / ${massLabel(weight.recommended)} REC · ${weight.modifier < .9999 ? 'OVERLOAD' : weight.modifier > 1.0001 ? 'LIGHT' : 'NOMINAL'}`;
			element('pause-mission').textContent = [operation, ui.phase.textContent, detail, `${frame.chassisName} ${frame.variant}`, speed, load, ...squad].filter(Boolean).join(' · ');
			updateRadar();
		}
		const pauseCopy = finishingSortie ? sortieEnding?.kind === 'pickup' ? 'Extraction in progress. Resume to finish the pickup.' : 'Your rig was disabled. Resume to finish the sortie.'
			: practice ? 'Change loadout to start a fresh run. Reset Range refills your selected ammunition and coolant.'
			: campaign.deployed && !training && !escape && !situationSim && !campaignSaved ? 'Storage unavailable. Progress lasts for this session only.'
			: '';
		element('pause-copy').textContent = pauseCopy;
		element('pause-copy').hidden = !pauseCopy;
		const surface = screenSurface();
		for (const id of ['title', 'alpha-interstitial', 'intro', 'rig-bay', 'rig-bay-briefing', 'rig-bay-controls', 'escape-result', 'command-deck', 'bridge', 'calendar', 'starmap', 'mechbay', 'market', 'engineering', 'pilots', 'jump', 'launch', 'game-menu', 'pause-panel', 'leave-sortie', 'squad-orders', 'fire-groups', 'result', 'training-setup', 'training-result', 'situation-setup', 'situation-team', 'situation-result', 'field-trial', 'settings', 'handbook', 'confirm', 'instant-action-training', 'company-event', 'save-conflict']) {
			const node = element(id); const visible = id === surface;
			const jumpBackdrop = id === 'command-deck' && surface === 'jump' && jumpPanel.hasAttribute('data-jump-view');
			node.hidden = !visible && !jumpBackdrop; node.inert = !visible || !startupCover.hidden;
		}
		if (navigation.screen !== 'rig-bay') clearRigPreviews();
		situationSetup.showInspection(navigation.screen === 'situation-team');
		teamHangar.releaseDetached();
		const modal = navigation.screen !== 'playing' || Boolean(navigation.auxiliary);
		if (modal) touchZoom.reset();
		container.classList.toggle('training-active', Boolean(training && !practice));
		container.classList.toggle('menu-open', modal); container.dataset['screen'] = navigation.auxiliary ?? navigation.screen;
		syncDialogueSurface();
		renderBayBriefing();
		if (!ordersWasOpen && !squadOrdersRoot.hidden) squadOrders.open(state);
		else if (ordersWasOpen && squadOrdersRoot.hidden) squadOrders.close();
		if (surface === 'title') refreshTitleCompany();
		updateMenuHint();
		element('hud').inert = modal; canvas.inert = modal;
		resetInput(); lastHud = 0;
		updateWorkspaceLayout(); updateDialogLayout();
		if (!focus) return;
		const root = menu();
		if (navigation.auxiliary === 'company-event' && root) {
			root.querySelector<HTMLElement>('.event-dispatch')?.scrollTo(0, 0);
			root.querySelector<HTMLButtonElement>('button:enabled')?.focus({ preventScroll: true });
			updateMenuHint(); updateDialogLayout();
			return;
		}
		if (root === squadOrdersRoot) {
			if (!root.contains(document.activeElement)) menuControls(root)[0]?.focus();
			updateMenuHint(); updateDialogLayout();
			return;
		}
		const initial = root?.querySelector<HTMLElement>('[data-menu-initial]') ?? (
			navigation.auxiliary === 'save-conflict' ? element('reload-company') : navigation.auxiliary === 'settings' ? element('master-volume') : navigation.auxiliary === 'handbook' ? root?.querySelector<HTMLElement>('[data-dialog-tab][aria-pressed="true"]') : navigation.auxiliary === 'confirm' ? root?.querySelector<HTMLElement>('#repair-target:enabled, #repay-amount:enabled') ?? element('confirm-cancel') : navigation.screen === 'title' ? titleInitial() : surface === 'intro' ? element(element('intro-begin').hidden ? 'intro-advance' : 'intro-begin') : navigation.screen === 'escape-result' ? element('escape-retry') : navigation.screen === 'bridge' ? element('bridge') : navigation.screen === 'result' ? element('restart') : navigation.screen === 'field-trial' ? element('field-deploy') : navigation.screen === 'training-setup' ? element('training-frame') : navigation.screen === 'training-result' ? element('result-training-loadout') : navigation.screen === 'situation-setup' ? element('situation-mission') : root?.querySelector<HTMLElement>('[aria-current="page"]') ?? root?.querySelector<HTMLElement>('button'));
		if (root?.classList.contains('workspace')) focusWorkspace(root);
		else focusMenuControl(initial ?? canvas);
		updateMenuHint(); updateDialogLayout();
	};
	const setStartupCovered = function (covered: boolean) {
		startupCover.hidden = !covered;
		element('mobile-fullscreen').inert = covered;
	};
	const fadeStartup = async function (node: HTMLElement, direction: 'in' | 'out') {
		node.dataset['fade'] = direction;
		await Promise.allSettled(node.getAnimations().map(function (animation) { return animation.finished; }));
	};
	const revealStartupScreen = async function () {
		syncScreen(false);
		await fadeStartup(startupCover, 'out');
		if (abort.signal.aborted) return;
		setStartupCovered(false);
		delete startupCover.dataset['fade'];
		syncScreen();
	};
	let stopped = false;
	const transition = function (operation: Promise<void>, after: () => void = syncScreen) {
		choicePicker.close(false); pauseCinematicClock();
		screenRevision++; resetInput();
		void operation.then(function () { if (!stopped) after(); }).catch(function (error: unknown) {
			console.error(error); const node = element('error'); node.textContent = 'Could not change screen. Reload to recover.'; node.hidden = false;
		});
	};
	const updateDifficulty = function () {
		for (const input of container.querySelectorAll<HTMLInputElement>('input[data-difficulty]')) input.checked = input.value === profile.settings.difficulty;
	};
	const startLaunch = function () {
		cinematicElapsed = 0;
		presentation.setLaunchTime(0);
		// Prepare the fleet and embark the squad before the 17-second clock
		// starts so the first close-up runs for its full duration.
		if (state.mission) presentation.prepare(state, aim, gaits);
		audio.beginSortie(); transition(navigation.setScreen('launch')); unlockSound();
	};
	const finishLaunch = function () {
		if (navigation.screen !== 'launch' || navigation.transitioning || navigation.auxiliary || campaignConflict || contextLost || document.hidden || !focused) return;
		transition(navigation.setScreen('playing'));
	};
	const sortieAim = function () {
		const mission = state.mission;
		return { ...((mission?.contract.kind === 'assassination' || mission?.convoy ? missionNavigation(state)?.point : undefined) ?? mission?.map.objective ?? state.player) };
	};
	world.onScreenExit('launch', function () {
		presentation.setLaunchTime(undefined);
		audio.reset();
	});
	const launchLive = function (next: Campaign, restarting = false) {
		if (contextLost || navigation.auxiliary) return;
		if (!next.active || !next.deployed || !restarting && next === campaign) return;
		const mech = getOwnedMech(next, next.deployed.frameId);
		if (!mech) return;
		const squadmates: SquadmateOptions[] = [];
		for (const member of next.deployed.wing) {
			const rig = getOwnedMech(next, member.frameId);
			const { callsign, specialty } = getPilot(member.pilotId);
			if (!rig || specialty === 'commander') return;
			squadmates.push({
				pilotId: member.pilotId, callsign, specialty, experienceBonus: getPilotStats(next, member.pilotId).bonus,
				coordination: pilotCoordination(next, member.pilotId, next.lineup),
				frameId: rigFrameId(rig.frameId), build: rig.build, loadout: rig.loadout, reserves: rig.reserves, integrity: member.integrity,
			});
		}
		const initial = createMissionState(next.active, { difficulty: profile.settings.difficulty, frame: rigFrameId(mech.frameId), build: mech.build, loadout: mech.loadout, reserves: mech.reserves, integrity: mech.integrity, coolantCharges: next.deployed.coolantCharges, squadmates });
		if (!restarting && !replaceCampaign(next)) return;
		presentation.resetZoom(); training = undefined;
		state = combatRuntime.attach(initial);
		presentation.setSortieTransports(state, {
			aboard: next.transports,
			b17Pilot: mech.frameId === B17_RIG_ID ? 'player' : next.deployed.wing.find(function (member) { return member.frameId === B17_RIG_ID; })?.pilotId,
			assigned: getTransportsById(next.transports, next.liveTransportIds ?? []),
		});
		gaits = createGaits(state); aimMode = defaultAimMode();
		aim = sortieAim();
		pointer = undefined;
		message = squadmates.length ? '' : `${rigName(mech.frameId)} ON SURFACE · ${isContainment(next.active) ? 'CONTAINMENT' : MISSION_NAMES[next.active.kind].toUpperCase()}`;
		messageUntil = message ? 5 : 0;
		terminalUntil = 0;
		startLaunch();
	};
	const start = function () {
		if (navigation.screen === 'pilots' && element('pilots').dataset['view'] === 'squad') launchLive(beginDeployment(campaign));
	};
	const showTrainingSetup = function () {
		const screen = navigation.screen;
		const fromShip = navigation.auxiliary === 'game-menu' && isShipScreen(screen) && !workspaceNavigationLocked(element(screen));
		if (navigation.transitioning || campaignConflict || navigation.auxiliary && !fromShip) return;
		if (screen === 'title' || fromShip) {
			trainingOrigin = screen;
			if (fromShip) auxiliaryOpeners.delete('game-menu');
		}
		resetAudioForMenuEntry(); transition(navigation.setScreen('training-setup'));
	};
	const startTraining = function (setup?: TrainingSetup) {
		if (contextLost) return;
		escape = false;
		presentation.resetZoom();
		training = createTraining(setup); state = combatRuntime.attach(training.state, training); gaits = createGaits(state);
		if (setup && state.loadout.some(function (mount) { return getWeapon(mount.weapon).kind === 'missile'; })) presentation.setZoom(MIN_COMBAT_ZOOM);
		aimMode = defaultAimMode(); pointer = undefined; aim = { x: state.player.x, y: 450 };
		message = ''; messageUntil = 0; terminalUntil = 0;
		audio.beginSortie(); transition(navigation.setScreen('playing', true)); unlockSound();
	};
	const showSituationSetup = function () {
		if (!situationSim) {
			situationSetup.open();
			situationSim = { settings: profile.settings, storageStatus: element('storage-status').textContent ?? '' };
			profile.settings = structuredClone(profile.settings);
			element('storage-status').textContent = 'Preference changes apply only while Instant Action is open.';
		}
		resetAudioForMenuEntry(); transition(navigation.setScreen('situation-setup'));
	};
	const startSituation = function (replay = false) {
		if (!situationSim || contextLost || navigation.transitioning || !replay && navigation.screen !== 'situation-team') return;
		const run = replay && situationSim.run ? situationSim.run : {
			setup: situationSetup.selection,
			seed: situationSetup.surveyedSeed ?? crypto.getRandomValues(new Uint32Array(1))[0] ?? 0, difficulty: profile.settings.difficulty,
		};
		situationSim.run = run;
		training = undefined; escape = false;
		presentation.resetZoom(); state = combatRuntime.attach(createSituationMission(run.setup, run.seed, run.difficulty));
		gaits = createGaits(state); aim = sortieAim(); pointer = undefined;
		aimMode = defaultAimMode();
		message = ''; messageUntil = 0; terminalUntil = 0;
		startLaunch();
	};
	const showFieldTrial = function (seed: number, outcome: 'playing' | 'won' | 'lost' = 'playing') {
		if (!defensePacing) {
			const url = new URL(location.href);
			url.searchParams.set('field-trial', String(seed)); history.replaceState(history.state, '', url);
		}
		trialSeed = seed;
		transition(navigation.setScreen('field-trial'), function () {
			state = combatRuntime.attach(createFieldTrial(seed, defensePacing));
			if (!state.mission) throw new Error('Missing field trial mission');
			const map = state.mission.map;
			gaits = createGaits(state); presentation.resetZoom();
			pointer = undefined; aim = { ...map.objective };
			aimMode = defaultAimMode();
			audio.reset(); message = ''; messageUntil = 0; terminalUntil = 0;
			const titles = defensePacing ? { playing: 'Long approach', won: 'Relay secured', lost: 'Sortie failed' }
				: { playing: 'Courier recovery', won: 'Recorder extracted', lost: 'Frame disabled' };
			element('field-trial-title').textContent = titles[outcome];
			element('field-trial-kicker').textContent = defensePacing ? 'GALEWARD / DEFENSE TRIAL' : 'SLAGRUN / FIELD TRIAL';
			element('field-trial-objective').textContent = defensePacing ? 'R · Relay' : 'R · Recorder';
			element('field-trial-contacts').hidden = !defensePacing;
			element('field-defense-orders').hidden = !defensePacing;
			element('field-recovery-orders').hidden = defensePacing;
			element('field-generate').hidden = defensePacing;
			element('field-deploy').textContent = outcome === 'playing' ? 'DEPLOY →' : 'REPLAY FIELD →';
			element('field-trial-seed').textContent = `SEED ${seed} · ${(map.width / 1000).toFixed(2)} × ${(map.height / 1000).toFixed(2)} KM`;
			drawFieldSurvey(element('field-survey-map'), map);
			syncScreen();
		});
	};
	const steamKeyboard = desktop?.steamKeyboard;
	let keyboardShown = false;
	const showCompanyKeyboard = function () {
		if (!steamKeyboard) return;
		focusMenuControl(companyName);
		const bounds = companyName.getBoundingClientRect();
		const pixels = function (size: number) { return Math.max(0, Math.round(size * window.devicePixelRatio)); };
		keyboardShown = steamKeyboard.show(pixels(bounds.left), pixels(bounds.top), pixels(bounds.width), pixels(bounds.height));
		element('name-keyboard-status').hidden = keyboardShown;
	};
	companyName.addEventListener('blur', function () {
		if (document.activeElement === companyName) return;
		if (keyboardShown) steamKeyboard?.dismiss();
		keyboardShown = false;
		element('name-keyboard-status').hidden = true;
	}, listenerOptions);
	const currentDialogue = function () {
		if (navigation.auxiliary === 'dialogue') return fieldDialogue?.sequence;
		if (navigation.screen === 'intro' && !navigation.auxiliary) return introDialogue;
		return undefined;
	};
	const renderDialogue = function (view: ReturnType<Dialogue['frame']>, intro: boolean, source = '') {
		const line = element('intro-line');
		const speaker = storySpeaker(source);
		const text = view.fullText;
		const emphasis = intro ? text.indexOf('gracious') : -1;
		const contact = element('story-contact');
		if (contact.dataset['speaker'] !== speaker) {
			contact.dataset['speaker'] = speaker;
			contact.hidden = !speaker;
			if (speaker) renderContact(contact, speaker);
		}
		element('story-registration').hidden = !isRegistration(source) || view.action === 'REVEAL TEXT';
		element('story-salvage').hidden = !isSalvageLine(source) || view.action === 'REVEAL TEXT';
		line.classList.toggle('story-slate', view.fullText.includes('  /  '));
		// Invisible characters reserve the wrapping and height while the line types.
		if (line.textContent !== text) line.replaceChildren(...Array.from(text, function (character, index) {
			const span = document.createElement(emphasis >= 0 && index >= emphasis && index < emphasis + 'gracious'.length ? 'em' : 'span');
			span.textContent = character;
			return span;
		}));
		let characterOffset = 0;
		for (const span of line.children) {
			if (!(span instanceof HTMLElement)) continue;
			characterOffset += span.textContent.length;
			span.style.visibility = characterOffset <= view.text.length ? 'visible' : 'hidden';
		}
		line.style.opacity = String(view.opacity);
		const label = element('intro-advance-label');
		if (label.textContent !== view.action) label.textContent = view.action;
	};
	const syncDialogueSurface = function () {
		const sequence = currentDialogue();
		if (!sequence) return;
		const intro = navigation.auxiliary !== 'dialogue';
		const waiting = intro && narrativeWaiting;
		element('intro-begin').hidden = !waiting;
		element('story-stage').hidden = waiting;
		element('intro-advance').hidden = waiting;
		element('intro-menu').textContent = intro ? 'MENU' : 'PAUSE';
		const view = sequence.frame();
		renderDialogue(view, intro, sequence.lines[view.index]);
	};
	const prepareNarrative = function (part: typeof narrativePart, waiting: boolean) {
		narrativePart = part;
		narrativeWaiting = waiting;
		const onShip = campaign.meridian?.scene === part;
		element('intro').classList.toggle('on-bridge', onShip);
		if (part === 'home') companyName.value = campaign.companyName ?? '';
		if (part === 'epilogue' && campaign.meridian?.b17 === 'pending') {
			const recovered = resolveBlackstepSalvage(campaign, true);
			const cost = quoteRepair(recovered, B17_RIG_ID)?.cost;
			render(html`<button class="primary" ?disabled=${recovered === campaign} @click=${function () {
				if (replaceCampaign(recovered)) {
					render('B-17 aboard. Rebuild in Engineering, then fit weapons in the Rig Bay.', element('story-salvage'));
					focusMenuControl(element('intro-advance'));
				}
			}}>RECOVER B-17</button>${recovered === campaign ? 'No free berth.' : 'One berth · 0% hull' + (cost ? ' · ' + cost.toLocaleString() + ' CR for full repairs.' : '.')}
				Continue to leave the claim open in Campaign contracts.`, element('story-salvage'));
		}
		introDialogue = storyDialogue(narrativeLines(part, campaign, demo), onShip ? 'manual' : 'timed');
	};
	const playStory = function (part: NarrativePart) {
		escape = false; bayLesson = undefined; queueBayBriefing(undefined);
		prepareNarrative(part, false);
		audio.reset(); transition(navigation.setScreen('intro'));
	};
	const queueBayBriefing = function (stage: BayStage | undefined) {
		bayBriefing = isBayBriefingStage(stage) ? stage : undefined;
		const lines = bayLesson?.mode === 'acceptance' ? ACCEPTANCE_BRIEFING_LINES : demo ? DEMO_BAY_BRIEFING_LINES : BAY_BRIEFING_LINES;
		fieldDialogue = bayBriefing && bayBriefing !== 'overheat' ? {
			sequence: storyDialogue(lines[bayBriefing], 'manual'),
			onComplete: function () { transition(navigation.showAuxiliary('rig-bay-briefing')); },
		} : undefined;
	};
	const startIntro = function (origin: EscapeOrigin = 'campaign') {
		escapeOrigin = origin;
		bayLesson = undefined; queueBayBriefing(undefined); bayCleared = false; clearEscapeFade();
		training = undefined; escape = false;
		prepareNarrative(meridianOpening() ? 'cold' : 'before', audio.status() === 'locked' || audio.status() === 'unavailable');
		audio.reset(); transition(navigation.setScreen('intro'));
	};
	const loadEscapeScene = function (insideBay: boolean) {
		training = undefined; escape = true;
		const acceptance = insideBay && narrativePart === 'cold';
		bayLesson = insideBay ? createBayLesson(acceptance ? 'acceptance' : meridianOpening() ? 'breakout' : 'training') : undefined;
		queueBayBriefing(bayLesson?.stage);
		presentation.resetZoom();
		state = combatRuntime.attach(acceptance ? createAcceptanceTest()
			: insideBay ? createEscapeBay(introFrame, meridianOpening()) : createEscape(introFrame, meridianOpening()));
		gaits = createGaits(state);
		aimMode = defaultAimMode(); pointer = undefined;
		aim = touchAimPoint(state.player, state.player.turret);
		message = ''; messageUntil = 0; terminalUntil = 0; lastHud = 0;
		audio.reset();
	};
	const startEscape = function (insideBay = false) {
		if (contextLost) return;
		clearEscapeFade();
		// Attach after leaving the narrative system's screen scope. Otherwise ECS
		// would assign the borrowed rig to 'intro' and remove it on screen exit.
		transition(navigation.setScreen('playing'), function () {
			loadEscapeScene(insideBay); syncScreen(); unlockSound();
		});
	};
	const continueBayTrial = function (): boolean {
		if (!playing() || !bayLesson?.continueTrial(state, inputMode)) return false;
		queueBayBriefing(bayLesson.stage);
		resetInput(); lastHud = 0;
		aimMode = defaultAimMode(); pointer = undefined;
		aim = touchAimPoint(state.player, state.player.turret);
		audio.cue('confirm'); canvas.focus({ preventScroll: true });
		return true;
	};
	const beginEscapeFade = function () {
		if (escapeFade) return;
		if (bayLesson?.mode === 'acceptance') { playStory('incident'); return; }
		escapeFade = { elapsed: 0, switched: false };
		resetInput();
		fadeMask.style.opacity = '0'; fadeMask.hidden = false;
	};
	const stepEscapeFade = function (dt: number) {
		if (!escapeFade || !battlefieldActive()) return;
		const fadeOut = .42, fadeIn = .55;
		escapeFade.elapsed += dt;
		if (!escapeFade.switched && escapeFade.elapsed >= fadeOut) {
			bayCleared = true;
			loadEscapeScene(false);
			escapeFade.switched = true;
			// Hold opaque for the first render of the new field.
			escapeFade.elapsed = fadeOut;
		}
		if (escapeFade.elapsed >= fadeOut + fadeIn) { clearEscapeFade(); lastHud = 0; return; }
		fadeMask.style.opacity = String(escapeFade.switched ? 1 - (escapeFade.elapsed - fadeOut) / fadeIn : escapeFade.elapsed / fadeOut);
	};
	let pausedTargetId: number | undefined;
	const setPaused = function (paused: boolean) {
		if (campaignConflict) return;
		if (paused) silenceAudio();
		if (paused && (navigation.screen === 'playing' || navigation.screen === 'launch')) {
			// Only touch may resume following a moving contact.
			pausedTargetId = aimMode === 'touch' ? state.player.targetId : undefined;
			element('pause-mission').hidden = true;
			element('pause-status').setAttribute('aria-expanded', 'false');
			transition(navigation.pause());
		}
		else if (!paused && navigation.screen === 'pause-panel' && !contextLost) {
			aimMode = defaultAimMode();
			transition(navigation.resume(), function () {
				syncScreen();
				if (pausedTargetId === undefined || inputMode !== 'touch' || !companies.openForPlay || !campaign.deployed || training || escape) return;
				const target = playerCombatTargets(state, true).find(function (contact) { return contact.id === pausedTargetId; });
				if (!target) return;
				acquiredTargetId = target.id; touchTargeting.track(target.id);
				aimMode = 'touch'; pointer = undefined;
				aim = { x: target.body.x, y: target.body.y };
			});
			unlockSound();
		}
	};
	const showAuxiliary = function (value: RuntimeAuxiliary) {
		if (value === 'handbook') {
			const paused = navigation.screen === 'pause-panel';
			for (const node of element('handbook').querySelectorAll<HTMLElement>('[data-keyboard-binding]')) {
				const action = ACTIONS.find(function (name) { return name === node.dataset['keyboardBinding']; });
				if (!action) continue;
				const bindings = profile.settings.keyboard[action].filter(function (code) { return !paused || keyboardAction(code) === action; });
				node.textContent = paused && action === 'dash' && !duelBoost(state) ? 'No boost'
					: paused && action === 'coolant' && !state.coolantCharges ? 'No charge'
					: bindings.map(combatKeyLabel).join(' / ') || 'Unbound';
			}
		}
		const root = menu();
		const current = document.activeElement;
		const opener = current instanceof HTMLElement && root?.contains(current) ? current : lastMenuTarget;
		if (opener && root?.contains(opener)) auxiliaryOpeners.set(value, opener);
		else auxiliaryOpeners.delete(value);
		transition(navigation.showAuxiliary(value));
	};
	const openGameMenu = function () {
		if (!canOpenGameMenu()) return;
		const screen = navigation.screen;
		const department = screen === 'command-deck' ? 'Bridge' : SHIP_SECTIONS.find(function (section) { return section.id === screen; })?.label;
		element('game-menu-return').textContent = department ? `RETURN TO ${department.toUpperCase()}` : meridianOpening() ? 'CONTINUE CAMPAIGN' : 'CONTINUE ESCAPE';
		element('game-menu-title-exit').textContent = !department && escapeOrigin === 'instant-action' ? 'CONTINUE TO INSTANT ACTION…' : 'RETURN TO TITLE…';
		element('game-menu-training').hidden = !isShipScreen(screen) || workspaceNavigationLocked(element(screen));
		element('game-menu-storage').hidden = campaignSaved || !companies.openForPlay;
		showAuxiliary('game-menu');
	};
	const closeAuxiliary = function () {
		const closing = navigation.auxiliary;
		if (!closing || campaignConflict || closing === 'company-event' && campaign.events?.pending) return;
		const returnFocus = auxiliaryOpeners.get(closing);
		auxiliaryOpeners.delete(closing);
		capture = undefined; renderMappings();
		confirmedAction = undefined;
		transition(navigation.closeAuxiliary(), function () {
			syncScreen(false);
			if (returnFocus && menu()?.contains(returnFocus)) {
				revealWorkspaceElement(returnFocus);
				updateDialogLayout(returnFocus);
				if (availableMenuControl(returnFocus)) { focusMenuControl(returnFocus); return; }
			}
			syncScreen();
		});
	};
	const renderBayBriefing = function () {
		const briefing = navigation.auxiliary === 'rig-bay-briefing' ? bayBriefing : undefined;
		container.classList.toggle('bay-objective-focus', briefing === 'arcade');
		if (!briefing) return;
		const copy = bayBriefingCopy(briefing, escapePrompts(), bayLesson?.overheatSeen ?? false, bayLesson?.mode);
		element('bay-briefing-title').textContent = copy.title;
		element('bay-briefing-next').textContent = briefing === 'overheat' ? 'Resume' : 'Take controls';
		render(html`
			<dl class="bay-controls-summary">${copy.controls.map(function ({ action, input, detail }) {
				return html`<div><dt>${action}</dt><dd><b>${input}</b><small>${detail}</small></dd></div>`;
			})}</dl>
			<p class="bay-briefing-note">${copy.note}</p>
		`, element('bay-briefing-copy'));
		lastHud = 0;
	};
	const advanceBayBriefing = function () {
		if (!bayBriefing || navigation.auxiliary !== 'rig-bay-briefing' || campaignConflict || contextLost) return;
		if (bayBriefing === 'overheat') bayLesson?.resumeAfterOverheat();
		bayBriefing = undefined;
		closeAuxiliary();
	};
	const showBayPreference = function (choice: 'legs' | 'torso') {
		const legs = choice === 'legs';
		const alternate = legs ? profile.settings.legControls === 'tank' : profile.settings.torsoAim === 'rotate';
		element('rig-bay-controls-title').textContent = legs ? 'Which drive mode?' : 'Which torso aim?';
		const options = legs
			? [['Arcade', 'Choose a direction. Release to slow down.'], ['Tank', 'Steer the legs separately. Throttle stays set until you change it.']]
			: [['Point', 'Point the right stick where you want to aim.'], ['Rotate', 'Turn the torso with the right stick. Release to hold its angle.']];
		for (const [index, labels] of options.entries()) {
			const button = element(index === 0 ? 'rig-bay-standard' : 'rig-bay-alternate');
			const title = button.querySelector('b'), detail = button.querySelector('small');
			if (title) title.textContent = labels[0] ?? '';
			if (detail) detail.textContent = labels[1] ?? '';
			button.toggleAttribute('data-menu-initial', alternate === (index === 1));
		}
		showAuxiliary('rig-bay-controls');
	};
	const chooseBayPreference = function (alternate?: boolean) {
		if (navigation.auxiliary !== 'rig-bay-controls' || !bayLesson?.choice || campaignConflict) return;
		if (alternate !== undefined) {
			if (bayLesson.choice === 'legs') profile.settings.legControls = alternate ? 'tank' : 'arcade';
			else profile.settings.torsoAim = alternate ? 'rotate' : 'point';
			applyControlSettings();
		}
		bayLesson.choose();
		queueBayBriefing(bayLesson.stage);
		aimMode = defaultAimMode(); pointer = undefined;
		closeAuxiliary();
	};
	const openSquadOrders = function () {
		if (navigation.transitioning || navigation.auxiliary || campaignConflict || contextLost || !canIssueSquadOrders()) return false;
		auxiliaryOpeners.set('squad-orders', element('pause-squad-orders'));
		silenceAudio();
		transition(navigation.openSquadOrders());
		return true;
	};
	const backFromSquadOrders = function () {
		if (navigation.auxiliary === 'squad-orders' && !navigation.transitioning && !squadOrders.cancelPick()) closeAuxiliary();
	};
	const openConfirmation = function (action: () => void, label: string, title: string) {
		element('confirm-context').textContent = 'CURRENT OPERATION';
		element('confirm-action').removeAttribute('data-menu-initial');
		element('confirm-cancel').textContent = 'CANCEL';
		confirmedAction = action; element('confirm-action').textContent = label; element('confirm-title').textContent = title; showAuxiliary('confirm');
	};
	const confirm = function (action: () => void, label: string, copy: string | TemplateResult = 'The current operation will be lost. Your recorded results and settings will be kept.', title = 'ABANDON THIS RUN?') {
		render(typeof copy === 'string' ? html`<p id="confirm-copy" data-dialog-text>${copy}</p>` : copy, element('confirm-details'));
		element('confirm-action').removeAttribute('disabled');
		openConfirmation(action, label, title);
	};
	const stopForConflict = function () {
		campaignConflict = true; silenceAudio(); padInput.suspend(); transition(navigation.showAuxiliary('save-conflict'));
	};
	const fieldCondition = function () {
		return checkpointDeployment(campaign, state.player.hp, state.coolantCharges, state.squadmates.flatMap(function (mate) {
			const rig = campaign.deployed?.wing.find(function (member) { return member.pilotId === mate.pilotId; });
			return rig ? [{ frameId: rig.frameId, hp: mate.hp, build: mate.build }] : [];
		}), state.player.build);
	};
	const resetEditor = function () {
		const mech = getOwnedMech(aboard());
		editor = { loadout: [...(mech?.loadout ?? [])], reserves: [...(mech?.reserves ?? [])], slot: null };
	};
	const replaceCampaign = function (updated: Campaign, notice?: string): boolean {
		if (demo || !companies.openForPlay || situationSim || escapeOrigin !== 'campaign' || campaignConflict) return false;
		const next = enableContractBoards(updated);
		if (!companies.write(next)) { stopForConflict(); return false; }
		const current = getOwnedMech(aboard()); const upcoming = getOwnedMech(aboard(next));
		const installedChanged = current?.frameId !== upcoming?.frameId || current?.loadout.some(function (weapon, index) { return weapon !== upcoming?.loadout[index]; }) || current?.reserves.some(function (rounds, index) { return rounds !== upcoming?.reserves[index]; });
		campaign = next;
		if (installedChanged) resetEditor();
		if (campaignSaved && !companies.saved && campaign.deployed) {
			message = 'DEVICE STORAGE UNAVAILABLE · PROGRESS IS TEMPORARY'; messageUntil = state.time + 8;
		}
		campaignSaved = companies.saved;
		if (isShipScreen(navigation.screen) || notice !== undefined) showShipToast(notice ?? '', campaignSaved ? 'saved' : 'unsaved');
		if (navigation.screen === 'title') refreshTitleCompany();
		return true;
	};
	const refreshEvent = function () {
		const presented = campaign;
		renderCompanyEvent(element('company-event'), campaign, function (id) {
			if (navigation.auxiliary !== 'company-event' || navigation.transitioning || campaignConflict || presented !== campaign) return;
			const next = resolveCompanyEvent(campaign, presented.day, id);
			if (next === campaign || !replaceCampaign(next)) return;
			refreshShip();
			refreshEvent();
			syncScreen();
		}, closeAuxiliary);
	};
	const presentShipDecision = function () {
		if (!campaign.events?.pending || !isShipScreen(navigation.screen) || navigation.auxiliary || campaignConflict) return;
		refreshEvent();
		showAuxiliary('company-event');
	};
	const updateCompany = function (next: Campaign, notice: string, nextScreen?: ShipScreen, clearDraft = false) {
		if (next === campaign || !replaceCampaign(next, notice)) return;
		if (clearDraft) resetEditor();
		if (nextScreen && nextScreen !== 'bridge') {
			transition(navigation.setScreen(nextScreen), function () {
				refreshCompany();
				if (nextScreen === 'engineering') selectWorkspacePane(element('engineering'), 'orders');
				syncScreen(); presentShipDecision();
			});
		}
		else { refreshShip(); presentShipDecision(); }
	};
	const discardDraft = function () {
		if (!hasRefitDraft()) return;
		confirm(function () { resetEditor(); showShipToast('Staged changes discarded.'); refreshShip(); }, 'DISCARD DRAFT', 'Installed equipment stays unchanged. Purchased weapons stay in inventory. No work order is queued.', 'DISCARD REFIT DRAFT?');
	};
	const focusCompany = function (selector: string, fallback?: string) {
		const target = element('mechbay').querySelector<HTMLElement>(selector) ?? (fallback ? element('mechbay').querySelector<HTMLElement>(fallback) : null);
		if (target) { revealWorkspaceElement(target); target.focus({ preventScroll: true }); }
	};
	const finishMountSelection = function (draft: RefitDraft, slot: number, notice?: string) {
		editor = { ...draft, slot: null };
		if (notice) showShipToast(notice);
		refreshCompany();
		focusCompany(`[data-loadout-slot="${slot}"]`);
	};
	const reviewContract = function (id: string) {
		destination = aboard().planetId;
		selectedContract = id;
		briefingOrigin = 'board';
		navigateShip('bridge', undefined, false, undefined, function () {
			const bridge = element('bridge');
			selectWorkspacePane(bridge, 'board', true);
			const row = Array.from(bridge.querySelectorAll<HTMLButtonElement>('.contract-card')).find(function (card) { return card.value === id; });
			row?.click();
		});
	};
	const plotStoryCourse = function (planet: PlanetId) {
		if (campaign.active) return;
		destination = planet; selectedContract = undefined;
		navigateShip('starmap', 'route', true);
	};
	const showCommandDeck = function (ship = aboard(), id = shipId, focus = lastBridgeStation) {
		commandDeck.show(ship, id, focus, { reviewContract, locate: plotStoryCourse, department: function (screen, view) {
			if (view === 'journal') readingLead = undefined;
			if (view === 'board') { destination = ship.planetId; selectedContract = undefined; }
			navigateShip(screen, view);
		}, openGameMenu });
	};
	const refreshShip = function () {
		if (navigation.screen === 'command-deck') showCommandDeck();
		else if (navigation.screen === 'bridge' || navigation.screen === 'starmap') refreshCampaign();
		else if (navigation.screen === 'calendar') refreshCalendar();
		else refreshCompany();
	};
	const frameCurrentTransit = function () {
		if (navigation.screen !== 'starmap') return;
		const ship = aboard();
		if (ship.transit) frameTransitRoute(element('starmap'), ship.planetId, ship.transit.destination);
	};
	const openDayOrders = function () {
		resetClock(); clockTarget = 'day'; navigateShip('calendar');
	};
	const selectCarrier = function (id: CarrierId, onSelected: () => void) {
		const local = carrierCompany(campaign, id);
		if (campaign.active || !local || shipId === id) return;
		const select = function () {
			shipId = id;
			destination = local.transit?.destination ?? local.planetId;
			selectedContract = undefined;
			editedOperation = undefined;
			resetEditor();
			onSelected();
		};
		if (hasRefitDraft()) confirm(select, 'DISCARD & SWITCH', 'Switching carriers discards the unqueued refit.', 'SWITCH CARRIERS?'); else select();
	};
	const editOperation = function (id: string, mode: 'edit' | 'stage' = 'edit') {
		const op = getPlannedOperation(campaign, id);
		if (!op) return;
		const edit = function () {
			editedOperation = op.contract.id;
			const root = element('pilots');
			clearAssignmentPicker(root);
			const ready = mode === 'stage' && inputMode === 'gamepad' && canCommitFleetDay(campaign);
			const start = ready ? '#company-deploy[data-menu-initial]' : '#squad-contract, [data-form-squad], [data-choose-pilot="0"]';
			if (navigation.screen !== 'pilots') {
				navigateShip('pilots', 'squad', false, start);
				return;
			}
			refreshCompany();
			selectWorkspacePane(root, 'squad');
			const target = root.querySelector<HTMLElement>(start);
			if (target) { revealWorkspaceElement(target); target.focus({ preventScroll: true }); }
		};
		if (shipId === op.shipId) edit();
		else selectCarrier(op.shipId, edit);
	};
	const changeAssignment = function (change: AssignmentChange) {
		const before = campaign;
		const plan = planAssignmentChange(before, change);
		if (!plan || plan.target.shipId !== shipId) return;
		confirm(function () {
			if (before !== campaign || !replaceCampaign(plan.next)) return;
			editOperation(plan.target.contract.id);
		}, plan.label.toUpperCase(), html`<p data-dialog-text>${plan.previous}</p><p data-dialog-text>${plan.upcoming}</p>`, `${plan.label.toUpperCase()}?`);
	};
	const shipClockControls = function (): ShipClockControls {
		const before = campaign, owner = shipId;
		const review = reviewShipClock(before, clockTarget, owner, clockResumeTarget);
		const lastEntry = shipClockLog(before, owner);
		const ready = function () {
			return navigation.screen === 'calendar' && campaign === before && shipId === owner && companyNavigationReady() && companies.openForPlay;
		};
		return {
			review, editOperation, notice: clockNotice, ...(lastEntry ? { lastEntry } : {}),
			select: function (id) {
				if (!ready() || !review.targets.some(function (target) { return target.id === id; })) return;
				if (clockResumeTarget !== id) { clockResumeTarget = undefined; clockNotice = ''; }
				clockTarget = id; refreshCalendar(); updateMenuHint();
			},
			commit: function () {
				if (!ready() || review.issue || !review.waiting && pauseForFleetRefit()) return;
				const target = review.selected;
				const next = executeShipClock(before, target.id);
				if (next === before) return;
				const reason = shipClockStopReason(before, next, target);
				clockResumeTarget = reason && target.scheduled ? target.id : undefined;
				clockTarget = clockResumeTarget;
				if (reason) clockNotice = next.deployed ? '' : `Stopped on day ${next.day} before day ${target.day}. ${reason}`;
				else {
					const result = shipClockOutcome(before, next) ?? (target.scheduled ? target.label + '.' : undefined);
					clockNotice = result ? `Day ${next.day} · ${result}` : '';
				}
				finishFleetAction(before, next);
			},
		};
	};
	const refreshCalendar = function () {
		const header = renderShipHeader(aboard(), 'calendar', { navigate: navigateShip, shipId, openGameMenu });
		render(html`${header}${renderCalendar(shipClockControls(), campaign.day)}`, element('calendar'));
	};
	const openOperations = function () {
		destination = aboard().planetId;
		navigateShip('bridge', 'operations');
	};
	const removeStagedOperation = function (id: string) {
		const operation = getPlannedOperation(campaign, id);
		if (!operation) return;
		confirm(function () {
			const next = removeOperation(campaign, id);
			if (next === campaign || !replaceCampaign(next)) return;
			editedOperation = undefined;
			openOperations();
		}, 'REMOVE FROM DAY ORDERS', `${operation.contract.title} returns to the board and its pilots, rigs, and transports become available.`, 'REMOVE STAGED CONTRACT?');
	};
	const refreshCompany = function () {
		if (!isShipScreen(navigation.screen) || navigation.screen === 'command-deck' || navigation.screen === 'bridge' || navigation.screen === 'starmap' || navigation.screen === 'calendar') return;
		const root = element(navigation.screen); const previousFocus = document.activeElement;
		const focusIndex = menuControls(root).findIndex(function (item) { return item === previousFocus; });
		const operation = campaign.operations?.find(function (op) { return op.shipId === shipId && op.contract.id === editedOperation; }) ?? campaign.operations?.find(function (op) { return op.shipId === shipId; });
		const local = aboard();
		const companyAtRender = campaign;
		const updateLocal = function (next: Campaign, notice: string, screen?: ShipScreen, discard = false) {
			if (companyAtRender === campaign && !local.transit && next !== local) updateCompany(mergeCarrier(campaign, shipId, next), notice, screen, discard);
		};
		const lineup = operation?.lineup ?? local.preferredLineup ?? local.lineup;
		renderCompany(root, local, navigation.screen, editor, {
			picker: choicePicker, fleetCampaign: campaign, shipId,
			skin: profile.settings.mechSkin,
			operation, editOperation, changeAssignment, reviewDayOrders: openDayOrders,
			formSquad: function (formation) {
				if (operation && campaign === companyAtRender) updateCompany(formSquad(campaign, operation.contract.id, formation), 'Squad and transports assigned.');
			},
			addTeam: function () {
				destination = local.planetId;
				selectedContract = undefined;
				navigateShip('bridge', 'board', false, '.contract-card[data-available="true"]');
			},
			removeOperation: function () { if (operation) removeStagedOperation(operation.contract.id); },
			selectSkin: function (skin, focusFaction) {
				if (local.deployed) return;
				profile.settings.mechSkin = skin;
				presentation.setSkin(skin);
				save();
				refreshCompany();
				focusCompany(focusFaction ? `[data-livery-faction="${focusFaction}"]` : `[data-mech-skin="${skin}"]`);
			},
			navigate: navigateShip,
			selectFrame: function (id) { if (local.transit) return; const select = function () { updateLocal(selectFrame(local, id), 'Rig selected.'); }; if (hasRefitDraft() && id !== local.selectedFrame) confirm(select, 'DISCARD & SELECT RIG', 'Changing rigs discards this unqueued refit. Installed equipment is unchanged.', 'DISCARD REFIT DRAFT?'); else select(); },
			editSlot: function (slot) {
				if (local.deployed || local.transit || workOrderFor(local, local.selectedFrame) || !getHardpoints(rigFrameId(local.selectedFrame))[slot]) return;
				editor = { ...editor, slot };
				refreshCompany();
				const choices = root.querySelector<HTMLElement>('[data-pane="loadout"] .paged-content');
				choices?.scrollTo({ top: 0 });
				if (inputMode === 'touch') choices?.focus({ preventScroll: true });
				else focusCompany('[data-equip-weapon]:enabled:not([data-equip-weapon="empty"]), [data-buy-for-mount]:enabled', '[data-close-mount-picker]');
			},
			setWeapon: function (weapon) {
				if (editor.slot === null || local.deployed || local.transit || workOrderFor(local, local.selectedFrame) || !getHardpoints(rigFrameId(local.selectedFrame))[editor.slot]) return;
				const slot = editor.slot;
				if (weapon !== null && (!canEquipWeapon(rigFrameId(local.selectedFrame), slot, weapon) || availableMountWeapons(local, local.selectedFrame, editor.loadout, slot, weapon) <= 0)) return;
				const installed = getOwnedMech(local);
				const staged = stageMountWeapon(editor, slot, weapon);
				const reserves = installed?.loadout[slot] === weapon && editor.loadout[slot] !== weapon
					? staged.reserves.map(function (rounds, index) { return index === slot ? installed.reserves[index] ?? rounds : rounds; })
					: staged.reserves;
				finishMountSelection({ ...staged, reserves }, slot, 'Loadout updated. Queue any remaining changes to apply them.');
			},
			buyWeaponForMount: function (id) {
				const shown = local; const draft = editor; const slot = draft.slot; const rig = shown.selectedFrame;
				const hardpoint = slot === null ? undefined : getHardpoints(rigFrameId(rig))[slot];
				if (slot === null || !hardpoint) return;
				const purchase = buyWeaponForMount(shown, rig, draft, slot, id);
				if (!purchase) {
					showShipToast('This offer cannot be bought for this mount.');
					return;
				}
				const weapon = getWeapon(id);
				confirm(function () {
					if (companyAtRender !== campaign || local.transit || editor !== draft || navigation.screen !== 'mechbay' || !replaceCampaign(mergeCarrier(campaign, shipId, purchase.campaign), `${weapon.name} purchased. Added to refit draft.`)) return;
					finishMountSelection(purchase.draft, slot);
					presentShipDecision();
				}, 'BUY & ADD TO REFIT', html`<div class="mount-purchase-receipt"><dl class="mount-purchase-terms">
					<div><dt>Fitting target</dt><dd>${rigName(rig)} · Weapon ${weaponNumber(rigFrameId(rig), slot)}</dd></div>
					<div><dt>Cost</dt><dd class="mount-purchase-cost">${(shown.credits - purchase.campaign.credits).toLocaleString()} CR</dd></div>
					<div><dt>Balance after purchase</dt><dd>${purchase.campaign.credits.toLocaleString()} CR</dd></div>
				</dl><p id="confirm-copy">Add this weapon to the ${hardpoint.name.toLowerCase()} refit draft. No work order is queued.</p></div>`, `BUY ${weapon.name}?`);
			},
			closePicker: function () { const slot = editor.slot; editor = { ...editor, slot: null }; refreshCompany(); focusCompany(`[data-loadout-slot="${slot}"]`, '[data-loadout-slot]'); },
			discardRefit: discardDraft,
			setReserve: function (slot, rounds) {
				const weapon = editor.loadout[slot];
				if (!weapon || !isReserve(weapon, rounds, getOwnedMech(local)?.build) || local.deployed || local.transit) return;
				const focused = document.activeElement;
				const choice = focused instanceof HTMLElement ? focused.dataset['ammoChoice'] : undefined;
				editor = { ...editor, reserves: editor.reserves.map(function (current, index) { return index === slot ? rounds : current; }) };
				showShipToast('Ammunition staged. Apply the draft before deployment.');
				refreshCompany();
				focusCompany(`[data-ammo-choice="${choice ?? ''}"]:not(:disabled)`, `[data-ammunition-slot="${slot}"] button:not(:disabled)`);
			},
			queueRefit: function () {
				if (local.transit) return;
				const days = refitDays(getOwnedMech(local)?.loadout ?? [], editor.loadout);
				if (days === 0) { updateLocal(queueRefit(local, local.selectedFrame, editor.loadout, editor.reserves), 'Ammunition load saved. 0 CR · no calendar time.', undefined, true); return; }
				confirm(function () { updateLocal(queueRefit(local, local.selectedFrame, editor.loadout, editor.reserves), 'Refit queued. Open Calendar to advance to completion.', 'engineering', true); }, 'QUEUE REFIT', `${days} calendar days. Ready day ${local.day + days}. ${loadSummary(rigFrameId(local.selectedFrame), editor.loadout, editor.reserves, getOwnedMech(local)?.build)} The frame cannot deploy until work finishes.`, 'QUEUE THIS REFIT?');
			},
			tradeGear: function (item, sell) {
				const next = sell ? sellEnhancement(local, item) : buyEnhancement(local, item);
				if (next === local) return;
				const amount = Math.abs(next.credits - local.credits).toLocaleString();
				confirm(function () {
					updateLocal(next, sell ? `${gearName(item)} sold.` : `${gearName(item)} in stores. Fit in Rig Bay → Workshop.`);
				}, sell ? 'SELL ONE' : 'BUY ONE', `${amount} CR · ${next.credits.toLocaleString()} CR remaining. ${sell ? 'Remove one copy from stores.' : 'Installation is a separate workshop order.'}`, `${sell ? 'SELL' : 'BUY'} ${gearName(item)}?`);
			},
			workshop: function (id, plan) {
				const mech = getOwnedMech(local, id);
				if (!mech || hasRefitDraft()) return;
				const quote = quoteWorkshop(mech, plan);
				if (!quote?.days) return;
				confirm(function () {
					updateLocal(queueWorkshop(local, id, plan), `${rigName(id)} in Engineering until day ${local.day + quote.days}.`, 'engineering', true);
				}, 'CONFIRM WORK', html`<div class="workshop-review">
					${quote.lines.map(function (line) { return html`<div class="workshop-line"><span>${line.description}</span><b>${line.days}d · ${line.cost.toLocaleString()} CR</b></div>`; })}
					<p>${quote.cost.toLocaleString()} CR today · ${(local.credits - quote.cost).toLocaleString()} CR remaining. No deployment until day ${local.day + quote.days}.</p>
					<p>${buildDetails(quote.target)}</p></div>`, `REFIT ${rigName(id)}?`);
			},
			buyFrame: function (id) {
				const shown = local;
				const purchase = buyFrame(shown, id);
				if (purchase === shown) return;
				const offer = getFrameOffer(shown, id);
				confirm(function () {
					if (companyAtRender === campaign) updateLocal(purchase, `${rigName(id)} purchased at ${offer.integrity}% hull integrity. Select it in the Rig Bay or repair it in Engineering.`);
				}, 'BUY RIG', html`<p id="confirm-copy" data-dialog-text>${buildDetails(offer.build)}. ${offer.price.toLocaleString()} CR as-is at ${offer.integrity}% hull integrity. Full hull repair costs ${offer.restorationCost.toLocaleString()} CR in Engineering. Includes standard ammunition and ${offer.loadout.map(function (weapon) { return getWeapon(weapon).name; }).join(', ')}.</p>`, `BUY ${rigName(id)}?`);
			},
			buyTransport: function (kind) {
				const shown = local;
				const purchase = buyTransport(shown, kind);
				if (purchase === shown) return;
				const craft = TRANSPORTS[kind];
				confirm(function () {
					if (companyAtRender === campaign) updateLocal(purchase, `${craft.name} embarked. Assign it to a staged contract in Pilots → Squad.`);
				}, 'BUY TRANSPORT', `${(shown.credits - purchase.credits).toLocaleString()} CR for ${craft.seats} rig ${craft.seats === 1 ? 'seat' : 'seats'}. Adds ${TRANSPORT_MONTHLY_UPKEEP} CR to the monthly bill.`, `BUY ${craft.name.toUpperCase()}?`);
			},
			buyWeapon: function (id) {
				const shown = local;
				const purchase = buyWeapon(shown, id);
				if (purchase === shown) return;
				confirm(function () {
					if (companyAtRender === campaign) updateLocal(purchase, `${getWeapon(id).name} purchased. Fit it in the Rig Bay.`);
				}, 'BUY WEAPON', `${(shown.credits - purchase.credits).toLocaleString()} CR. Delivered to stores. Installation requires a separate refit.`, `BUY ${getWeapon(id).name}?`);
			},
			sellRig: function (id) {
				const shown = local;
				const rig = getOwnedMech(shown, id);
				const quote = quoteRigSale(shown, id);
				if (!rig || !quote || quote.issue) return;
				const guns = rig.loadout.flatMap(function (weapon) { return weapon ? [getWeapon(weapon).name] : []; });
				const stores = guns.length ? `Returned to stores: ${guns.join(', ')}.` : 'The hull is empty.';
				const draft = id === shown.selectedFrame && hasRefitDraft() ? ' Selling this rig also discards its unqueued refit.' : '';
				const price = `${quote.price.toLocaleString()} CR`;
				confirm(function () {
					if (companyAtRender === campaign) updateLocal(sellRig(shown, id), `${rigName(id)} hull sold for ${price}.`);
				}, 'SELL HULL', `${price} for the hull at ${Math.ceil(rig.integrity)}% integrity, including ${quote.extras.toLocaleString()} CR for installed enhancements sold with it. ${stores} Any pilots assigned to this rig will need another rig.${draft}`, `SELL ${rigName(id)} HULL?`);
			},
			sellWeapon: function (id) {
				const shown = local;
				const quote = quoteWeaponSale(shown, id);
				if (quote.issue) return;
				const name = getWeapon(id).name;
				const price = `${quote.price.toLocaleString()} CR`;
				const drafted = editor.loadout.filter(function (weapon) { return weapon === id; }).length;
				const clearDraft = hasRefitDraft() && drafted >= availableWeapons(shown, id, shown.selectedFrame);
				const draft = clearDraft ? ' Your unqueued refit needs this copy. Selling it discards that draft.' : '';
				confirm(function () {
					if (companyAtRender === campaign) updateLocal(sellWeapon(shown, id), `${name} sold for ${price}.`, undefined, clearDraft);
				}, 'SELL ONE', `Sell one spare copy for ${price}.${draft}`, `SELL ${name}?`);
			},
			financeLaunch: function () {
				const quote = launchLoanQuote(companyAtRender);
				if (!quote || campaign !== companyAtRender || shipId !== 'wayfarer') return;
				confirm(function () {
					if (campaign === companyAtRender) updateCompany(financeLaunch(campaign), 'Emergency loan approved. Funds reserved for launch.');
				}, 'FINANCE LAUNCH', `Launch balance ${quote.fee.toLocaleString()} CR. Pay ${quote.paid.toLocaleString()} CR at departure and reserve the shortfall for launch only. ${loanSummary(quote)}`, 'EMERGENCY LOAN?');
			},
			repayLoan: function () {
				if (!local.repairDebt || campaign !== companyAtRender || shipId !== 'wayfarer') return;
				const debt = local.repairDebt;
				const limit = Math.min(debt, local.credits);
				if (limit < 1) return;
				let amount = limit;
				const remaining = function () {
					return `After payment · ${(debt - amount).toLocaleString()} CR owed · ${(local.credits - amount).toLocaleString()} CR in company funds. No penalty.`;
				};
				confirm(function () {
					if (campaign === companyAtRender) updateCompany(repayLoan(campaign, amount), `${amount.toLocaleString()} CR repaid.`);
				}, 'REPAY LOAN', html`<div class="repair-estimate">
					<div class="slider-setting"><label for="repay-amount">PAY NOW</label><output for="repay-amount">${amount.toLocaleString()} CR</output>
						<input type="range" id="repay-amount" min="1" max=${limit} step="1" .value=${String(amount)} ?disabled=${limit === 1} @input=${function (event: Event) {
							if (!(event.currentTarget instanceof HTMLInputElement)) return;
							amount = event.currentTarget.valueAsNumber;
							const output = element('confirm-details').querySelector('output');
							if (output) output.value = `${amount.toLocaleString()} CR`;
							element('confirm-copy').textContent = remaining();
						}}></div>
					<p id="confirm-copy">${remaining()}</p>
				</div>`, 'REPAY EMERGENCY LOAN?');
			},
			repair: function (id) {
				const shown = local;
				const mech = getOwnedMech(shown, id);
				if (!mech) return;
				const submit = element('confirm-action');
				const schedule = prepareRepairEstimate(element('confirm-details'), submit, shown, mech, function (target) {
					if (companyAtRender === campaign) updateLocal(queueRepair(shown, id, target), `${rigName(id)} queued for repair to ${target}% hull.`, 'engineering');
				});
				const action = mech.integrity === 0 ? 'REBUILD' : 'REPAIR';
				if (schedule) openConfirmation(schedule, submit.textContent, `${action} ${rigName(id)}?`);
			},
			cancelWork: function (id) {
				if (local.transit) return;
				const order = workOrderFor(local, id);
				const refund = order?.kind === 'workshop' ? ` ${order.cost.toLocaleString()} CR refunded.` : order?.kind === 'repair' && order.payment?.paid ? ` ${order.payment.paid.toLocaleString()} CR refunded.` : '';
				confirm(function () { updateLocal(cancelWorkOrder(local, id), 'Work order cancelled. Original equipment and condition retained.'); },
					'CANCEL WORK ORDER', `Installed weapons and current integrity are retained. Reserved equipment returns to stores. Elapsed calendar time remains spent.${refund}`, `CANCEL ${rigName(id)} WORK?`);
			},
			hire: function (id) {
				const pilot = getPilot(id);
				confirm(function () { updateLocal(hirePilot(local, id), `${pilot.callsign} joined the roster.`); }, 'HIRE PILOT', `${pilot.name} · ${pilot.price.toLocaleString()} CR signing fee · ${PILOT_MONTHLY_UPKEEP} CR monthly salary. Assign a rig in Pilots → Squad.`, `HIRE ${pilot.callsign.toUpperCase()}?`);
			},
			dismiss: function (id) {
				if (local.transit) return;
				const pilot = getPilot(id);
				confirm(function () { updateLocal(dismissPilot(local, id), `${pilot.callsign} left the roster.`); }, 'DISMISS PILOT', `${pilot.callsign} leaves the company and frees their rig assignment.${pilot.home ? ` They can sign on again at ${getPlanet(pilot.home).name}.` : ''} The hiring fee is spent.`, `DISMISS ${pilot.callsign.toUpperCase()}?`);
			},
			assignPilot: function (slot, id) {
				const assignment = { pilotId: id, frameId: id ? lineup[slot]?.frameId ?? null : null };
				const next = campaign.active ? assignPilot(campaign, slot, id) : assignOperationSlot(campaign, operation?.contract.id, slot, assignment, shipId);
				updateCompany(next, id ? `${getPilot(id).callsign} assigned.` : 'Squad slot cleared.');
			},
			assignRig: function (slot, id) {
				const next = campaign.active ? assignRig(campaign, slot, id) : assignOperationSlot(campaign, operation?.contract.id, slot, { pilotId: lineup[slot]?.pilotId ?? null, frameId: id }, shipId);
				updateCompany(next, id ? `${rigName(id)} assigned.` : 'Rig assignment cleared.');
			},
			assignTransports: function (ids) {
				if (operation) updateCompany(assignOperationTransports(campaign, operation.contract.id, ids), 'Transport assignment updated.');
			},
			setTerms: function (id, terms) {
				updateCompany(setContractTerms(campaign, id, terms), 'Contract terms updated.');
			},
			assignLead: function (id) {
				if (operation) updateCompany(assignOperationLead(campaign, operation.contract.id, id), `${getPilot(id).callsign} will lead this sortie.`);
			},
			deploy: function () {
				if (!canDeploySquad(campaign)) return;
				if (hasRefitDraft() && campaign.lineup.some(function (slot) { return slot.frameId === campaign.selectedFrame; })) {
					confirm(openRefitDraft, 'OPEN RIG BAY', 'Queue or discard the staged loadout before deploying that rig.', 'REFIT DRAFT PENDING'); return;
				}
				const squad = campaign.lineup.flatMap(function (slot) { return slot.pilotId && slot.frameId ? [`${getPilot(slot.pilotId).callsign} / ${rigName(slot.frameId)}`] : []; });
				confirm(start, 'DEPLOY SQUAD', `${squad.join(' · ')}. ${deploymentSummary(campaign, campaign.lineup)}. No refund for abort or loss. Rigs load their selected ammunition and retain damage after the sortie.`, 'DEPLOY ON THIS CONTRACT?');
			},
			openGameMenu,
		});
		if (focusIndex >= 0 && (!(previousFocus instanceof HTMLElement) || !previousFocus.isConnected || previousFocus.matches(':disabled'))) {
			const items = menuControls(root); items[Math.min(focusIndex, items.length - 1)]?.focus({ preventScroll: true });
		}
	};
	const openRefitDraft = function () {
		navigateShip('mechbay', 'loadout');
	};
	const pauseForFleetRefit = function (): boolean {
		const affected = hasRefitDraft() && reviewFleetDay(campaign).entries.some(function ({ operation: op }) {
			return op.shipId === shipId && op.lineup.some(function (seat) { return seat.frameId === aboard().selectedFrame; });
		});
		if (affected) confirm(openRefitDraft, 'OPEN RIG BAY', 'Queue or discard the staged loadout before deploying that rig.', 'REFIT DRAFT PENDING');
		return Boolean(affected);
	};
	const finishFleetAction = function (before: Campaign, next: Campaign) {
		if (campaign !== before || next === before) return;
		editedOperation = undefined;
		if (next.deployed) { launchLive(next); return; }
		if (!replaceCampaign(next)) return;
		if (next.lastOperationDay?.[0]?.day === next.day && next.lastOperationDay !== before.lastOperationDay) {
			showDayDebrief(next.lastOperationDay, performance.now(), 'settlement', undefined, before);
		} else if (next.planetId !== before.planetId) {
			const origin = getPlanet(before.planetId), target = getPlanet(next.planetId);
			cinematicElapsed = 0;
			jumpArrival = {
				departure: presentation.createJumpDeparture(origin, next.transports),
				transmission: Boolean(getTransmission(next)?.offers.some(function (step) { return step.contract.planetId === target.id; })),
			};
			// Prepare the actual deck behind the jump so the arriving view and the
			// eventual station menu share the same live canvas and controls.
			showCommandDeck(next, 'wayfarer', 'starmap');
			element('jump-location').textContent = origin.name;
			element('jump-copy').textContent = `DEPARTURE ORBIT · DAY ${next.day - tripDays(origin.id, target.id)}`;
			transition(navigation.setScreen('jump'));
		} else {
			refreshCalendar(); focusWorkspace(element('calendar')); presentShipDecision();
		}
	};
	const refreshCampaign = function () {
		const actions: BridgeActions = {
			salvageBlackstep: function (recover) {
				const resolve = function () {
					updateCompany(resolveBlackstepSalvage(campaign, recover), recover ? 'B-17 aboard. Repairs available in Engineering.' : 'Salvage claim released.');
				};
				if (recover) resolve();
				else confirm(resolve, 'RELEASE CLAIM', 'The yard will break down B-17 for parts. This cannot be undone.', 'RELEASE B-17?');
			},
			setTerms: function (id, terms) {
				const next = setContractTerms(campaign, id, terms);
				if (next !== campaign && replaceCampaign(next)) refreshCampaign();
			},
			shipId,
			selectCarrier: function (id) { selectCarrier(id, refreshCampaign); },
			commissionCarrier: function (pilot) {
				const before = campaign;
				const next = commissionCarrier(before, pilot);
				if (next === before) return;
				confirm(function () { if (campaign === before && replaceCampaign(next)) refreshCampaign(); }, 'COMMISSION SHIP',
					`Promote ${getPilot(pilot).callsign} and purchase a command ship for ${(before.credits - next.credits).toLocaleString()} CR.`, 'COMMISSION CARRIER?');
			},
			transferFunds: function (id, direction, amount) {
				const next = transferShipFunds(campaign, id, direction, amount);
				if (next !== campaign && replaceCampaign(next)) refreshCampaign();
			},
			setPriority: function (id, kind) {
				const next = setPriority(campaign, id, kind);
				if (next !== campaign && replaceCampaign(next)) refreshCampaign();
			},
			setPayoutPolicy: function (id, policy) {
				const next = setShipPayoutPolicy(campaign, id, policy);
				if (next !== campaign && replaceCampaign(next)) refreshCampaign();
			},
			setFactionRule: function (scope, axis, faction, value) {
				const next = setFactionRule(campaign, scope, axis, faction, value);
				if (next !== campaign && replaceCampaign(next)) refreshCampaign();
			},
			transferAsset: function (from, to, asset) {
				const next = transferAsset(campaign, from, to, asset);
				if (next === campaign) return;
				const previous = campaign;
				const transfer = function () { if (campaign === previous && replaceCampaign(next)) refreshCampaign(); };
				const consumesDraft = shipId === from && hasRefitDraft() && (asset.kind === 'rig' && asset.id === aboard().selectedFrame
					|| asset.kind === 'weapon' && editor.loadout.filter(function (weapon) { return weapon === asset.id; }).length > availableWeapons(aboard(next), asset.id, aboard().selectedFrame));
				if (consumesDraft) confirm(function () { transfer(); resetEditor(); }, 'TRANSFER & DISCARD', 'This transfer discards the unqueued refit.', 'TRANSFER ASSET?'); else transfer();
			},
			picker: choicePicker,
			navigate: navigateShip,
			openBoard: function () { destination = aboard().planetId; navigateShip('bridge', 'board'); },
			editOperation, changeAssignment,
			openLastReport: function () {
				if (campaign.lastOperationDay) showDayDebrief(campaign.lastOperationDay, performance.now(), 'review');
				else if (campaign.lastResult) showDebrief(campaign.lastResult, performance.now(), 'review');
			},
			selectPlanet: function (id) {
				if (campaign.active) return;
				destination = id; selectedContract = undefined;
				refreshCampaign();
			},
			readingLead,
			readLead: function (id) {
				readingLead = id;
				refreshCampaign();
				const detail = element('bridge').querySelector<HTMLElement>('[data-track-lead]');
				detail?.focus({ preventScroll: true });
			},
			trackLead: function (id) {
				const next = trackLead(campaign, id);
				if (next !== campaign && replaceCampaign(next, id ? 'Tracking updated.' : 'Automatic guidance restored.')) refreshCampaign();
			},
			reviewContract,
			previewContract: function (id) { selectedContract = id; },
			selectContract: function (id, origin, opener) {
				if (origin === 'journal' || storyOffers(campaign).some(function (step) { return step.contract.id === id; })) destination = campaign.planetId;
				selectedContract = id;
				briefingOrigin = origin;
				refreshCampaign();
				const bridge = element('bridge');
				inspectWorkspacePane(bridge, 'briefing', opener);
				bridge.querySelector('[data-pane="briefing"] .paged-content')?.scrollTo(0, 0);
			},
			plotStoryCourse,
			financeTravel: function (planet) {
				const before = campaign;
				const quote = travelLoanQuote(before, planet);
				if (!quote || shipId !== 'wayfarer') return;
				const launch = !quote.ready ? 'No rig will be ready. Look for Full support on arrival.'
					: quote.launch ? `Reserve ${quote.launch.toLocaleString()} CR for one solo launch.` : 'A solo launch is already prepaid.';
				confirm(function () {
					if (before !== campaign) return;
					const next = financeTravel(before, planet);
					if (next === before || !replaceCampaign(next)) return;
					destination = planet;
					openDayOrders();
				}, 'FINANCE & DEPART', `Pay ${quote.paid.toLocaleString()} CR toward the ${quote.fare.toLocaleString()} CR fare to ${getPlanet(planet).name} and depart now. ${launch} ${loanSummary(quote)} Postings may change in transit.`, 'EMERGENCY LOAN?');
			},
			orderShip: function (id, order) {
				const next = setFleetOrder(campaign, id, order);
				if (next === campaign || !replaceCampaign(next)) return;
				if (order?.kind === 'travel') {
					destination = order.destination;
					openDayOrders();
				} else refreshCampaign();
			},
			sign: function (contract) {
				const before = campaign;
				const next = signForLater(before, contract);
				if (before === next) return;
				confirm(function () {
					if (before === campaign && replaceCampaign(next)) refreshCampaign();
				}, 'SIGN FOR LATER', `Reserve “${contract.title}” while you travel or refit. Stage it here when ready. Abandonment costs reputation. If the employer withdraws, you can take another assignment or 20% compensation.`, 'SIGN THIS ASSIGNMENT?');
			},
			resolveSigned: function (id, replacement) {
				const before = campaign;
				const quote = cancellationQuote(before);
				const next = resolveCommitment(before, id, replacement);
				if (!quote || before === next) return;
				const copy = replacement
					? `${getFaction(replacement.employer).name} · ${replacement.title} · Tier ${replacement.tier} · ${replacement.reward} CR. ${replacement.briefing} ${replacementBriefing(before, replacement)} Accepting replaces the withdrawal payment. Review and stage this assignment on the board.`
					: quote.gross ? `${quote.gross} CR compensation − ${quote.share} sponsorship − ${quote.withheld} loan = ${quote.net} CR. No reputation loss.` : `Release this assignment for ${quote.loss} company reputation. No payment.`;
				confirm(function () {
					if (before !== campaign || !replaceCampaign(next)) return;
					selectedContract = replacement?.id;
					refreshCampaign();
				}, replacement ? 'ACCEPT REPLACEMENT' : quote.gross ? 'CLAIM PAYMENT' : 'ABANDON', copy, 'CLOSE ASSIGNMENT?');
			},
			sponsorTravel: function (planet) {
				const before = campaign;
				const next = sponsorTravel(before, planet);
				if (before === next) return;
				confirm(function () {
					if (before !== campaign || !replaceCampaign(next)) return;
					destination = planet;
					openDayOrders();
				}, 'ACCEPT & DEPART', `Dispatch covers ${next.transit?.fare} CR to ${getPlanet(planet).name}. The next commander-led contract pays 15% less. Choosing Full support replaces that deduction with 65%, or 50% on Lifeline.`, 'SPONSORED PASSAGE?');
			},
			sponsorLaunch: function (contract, kind) {
				const before = campaign;
				const quote = sponsoredLaunch(before, contract, kind);
				if (!quote) return;
				const warning = commitsChoice(before, contract) ? choiceWarning + ' ' : '';
				confirm(function () {
					if (before === campaign) launchLive(quote.launched);
				}, 'ACCEPT & LAUNCH', `${warning}Solo Jackleg with boost · ${quote.fee} CR launch. Success pays ${quote.gross} CR − ${quote.share} CR sponsorship − ${quote.withheld} CR debt = ${quote.net} CR. Loaner returns after extraction, loss or withdrawal. Regular standing and reputation effects apply.`, 'SPONSORED SORTIE?');
			},
			stage: function (contract, confirmEmpty) {
				if (navigation.screen !== 'bridge' || navigation.auxiliary || destination !== aboard().planetId || !canAcceptContract(campaign, contract, shipId)) return;
				const before = campaign;
				const next = stageOperation(before, contract.id, shipId);
				if (next === before) return;
				const stage = function () {
					if (before !== campaign || !replaceCampaign(next, `Staged “${contract.title}”.`)) return;
					editOperation(contract.id, 'stage');
				};
				if (confirmEmpty) {
					confirm(stage, 'STAGE EMPTY', `“${contract.title}” will have no pilots. All squads wait until you fill its lineup or remove it from day orders.`, 'STAGE WITHOUT A SQUAD?');
				} else stage();
			},
			deploy: function () { navigateShip('pilots', 'squad'); },
			abandon: function () {
				const contract = campaign.active;
				if (!contract) return;
				const cost = reputationChange(campaign, contract.tier, false, true);
				const impact = isLifeline(contract) ? 'Check the local board to try again.' : isContainment(contract) ? 'Aborting lets the colony grow.'
					: contract.nonState ? 'No opposing faction or border changes.' : 'The standing penalty remains and the opposition gains local influence.';
				confirm(abortSortie, 'ABORT & RETURN TO SHIP', `No payment or favor. ${cost} company reputation. ${impact}`, 'ABORT THIS CONTRACT?');
			},
			openGameMenu,
		};
		renderBridge(element('bridge'), campaign, destination, selectedContract, actions, briefingOrigin);
		renderStarmap(element('starmap'), campaign, destination, actions);
	};
	const navigateShip = function (target: ShipScreen, view?: ShipView, focusRoute = false, reveal?: string, settle?: () => void) {
		if (campaignConflict || navigation.auxiliary || navigation.transitioning || editor.slot !== null) return;
		const source = navigation.screen;
		if (isShipScreen(source) && source !== 'command-deck') {
			rememberWorkspaceFocus(element(source));
			if (target === 'command-deck') lastBridgeStation = source;
		}
		training = undefined; escape = false; state = combatRuntime.attach(createState({ difficulty: profile.settings.difficulty })); gaits = createGaits(state);
		editor = { ...editor, slot: null };
		pointer = undefined; presentation.resetZoom(); resetAudioForMenuEntry();
		transition(navigation.setScreen(target), function () {
			refreshShip();
			syncScreen();
			settle?.();
			const root = element(target);
			if (view) selectWorkspacePane(root, view, view === 'transmission' || view === 'loadout' || view === 'operations');
			if (view === 'transmission') root.querySelector<HTMLElement>('[data-pane="transmission"] .pane-actions button')?.focus({ preventScroll: true });
			if (view === 'board' && !reveal) {
				const signed = root.querySelector<HTMLElement>('[data-signed]');
				if (signed) revealWorkspaceElement(signed);
			}
			const action = reveal ? root.querySelector<HTMLElement>(reveal) : undefined;
			if (action) { revealWorkspaceElement(action); action.focus({ preventScroll: true }); }
			if (aboard().transit && target === 'starmap' && !focusRoute) frameCurrentTransit();
			if (focusRoute) {
				focusTerritoryMap(root, destination);
				if (!aboard().transit && destination !== aboard().planetId) {
					root.querySelector<HTMLButtonElement>(`[data-system="${destination}"]`)?.click();
					root.querySelector<HTMLElement>('.planet-popover:popover-open .planet-actions .primary')?.focus({ preventScroll: true });
				}
			}
			presentShipDecision();
		});
	};
	const toShip = function (settle?: () => void) { destination = aboard().transit?.destination ?? aboard().planetId; selectedContract = undefined; navigateShip('command-deck', undefined, false, undefined, settle); };
	const toStarmap = function () { destination = aboard().transit?.destination ?? aboard().planetId; selectedContract = undefined; navigateShip('starmap', 'route', !aboard().transit); };
	const toTransmission = function () { destination = campaign.planetId; selectedContract = undefined; navigateShip('bridge', 'transmission'); };
	const finishJump = function (automatic = false) {
		if (!jumpArrival || navigation.screen !== 'jump' || navigation.transitioning || navigation.auxiliary || campaignConflict || contextLost || !focused || document.hidden) return;
		if (jumpArrival.transmission && getTransmission(campaign)?.offers.some(function (step) { return step.contract.planetId === campaign.planetId; })) toTransmission();
		else {
			if (shipId === 'wayfarer') lastBridgeStation = 'starmap';
			toShip(automatic && shipId === 'wayfarer' ? commandDeck.arrivalHandoff() : undefined);
		}
	};
	const resetForMenu = function () {
		clearShipToast(); resetClock();
		companies.close();
		editor = { ...editor, slot: null };
		clearAssignmentPicker(element('pilots'));
		auxiliaryOpeners.clear();
		sortieEnding = undefined;
		escapeOrigin = 'campaign';
		bayLesson = undefined; queueBayBriefing(undefined); clearEscapeFade();
		training = undefined; escape = false; state = combatRuntime.attach(createState({ difficulty: profile.settings.difficulty })); gaits = createGaits(state); resetAudioForMenuEntry();
	};
	const toTitle = function (focusId?: 'title-training' | 'title-situation' | 'title-intro') {
		resetForMenu();
		transition(navigation.setScreen('title'), function () {
			for (const slot of companySlots) if (companies.changed(companies.get(slot))) refreshSlot(slot);
			setTitleGroup(focusId && focusId !== 'title-situation' ? 'simulator' : undefined);
			syncScreen(!focusId);
			if (focusId) element(focusId).focus();
		});
	};
	const leaveEscape = function () {
		if (escapeOrigin !== 'instant-action') { toTitle(escapeOrigin === 'training' ? 'title-intro' : undefined); return; }
		resetForMenu();
		showSituationSetup();
	};
	const confirmLeaveEscape = function (fromSetup = false) {
		if (escapeOrigin === 'instant-action') {
			confirm(leaveEscape, 'CONTINUE TO INSTANT ACTION', 'You can play the Training Mission again from the title screen.', 'LEAVE TRAINING?');
			return;
		}
		const copy = demo ? 'You can play the Training Mission again from the title screen.'
			: fromSetup ? 'The escape will restart from the beginning when you return. Company progress is untouched.'
			: 'The escape can be restarted from the title screen. Company progress is untouched.';
		confirm(leaveEscape, 'RETURN TO TITLE', meridianOpening() ? 'Continue will restart the opening from the beginning.' : copy, meridianOpening() ? 'LEAVE THE OPENING?' : 'LEAVE THE ESCAPE?');
	};
	const confirmReturnToTitle = function () {
		if (navigation.auxiliary !== 'game-menu') return;
		if (isEscapeSetup(navigation.screen) && !(meridianOpening() && campaign.meridian?.scene)) {
			confirmLeaveEscape(true);
			return;
		}
		const storage = campaignSaved ? 'Company progress is saved on this device.' : 'Storage unavailable. Progress lasts for this session only.';
		confirm(toTitle, 'RETURN TO TITLE', storage + (hasRefitDraft() ? ' Your unqueued refit draft is kept in this session.' : ''), 'RETURN TO TITLE?');
	};
	const leaveTraining = function () { if (trainingOrigin === 'title') toTitle('title-training'); else navigateShip(trainingOrigin); };
	const leaveSituation = function () {
		if (!situationSim) return;
		profile.settings = situationSim.settings;
		element('storage-status').textContent = situationSim.storageStatus;
		situationSim = undefined;
		updateSettings(); updateDifficulty(); renderMappings(); syncControllerMappings();
		toTitle('title-situation');
	};
	const back = function (menuAtRoot = false) {
		if (navigation.transitioning || choicePicker.close()) return;
		if (capture) { cancelKeyCapture(); return; }
		if (navigation.auxiliary === 'squad-orders') { backFromSquadOrders(); return; }
		if (navigation.auxiliary === 'rig-bay-briefing' || navigation.auxiliary === 'dialogue') { setPaused(true); return; }
		if (navigation.auxiliary === 'rig-bay-controls') { chooseBayPreference(); return; }
		if (navigation.auxiliary) { closeAuxiliary(); return; }
		if (navigation.screen === 'title' && titleGroup) {
			const opener = element(`title-${titleGroup}`);
			setTitleGroup(undefined);
			opener.focus();
			return;
		}
		if (navigation.screen === 'launch') { finishLaunch(); return; }
		if (navigation.screen === 'jump') { finishJump(); return; }
		if (navigation.screen === 'training-setup' || navigation.screen === 'training-result') { leaveTraining(); return; }
		if (navigation.screen === 'situation-setup') { leaveSituation(); return; }
		if (navigation.screen === 'situation-team') { showSituationSetup(); return; }
		if (navigation.screen === 'situation-result') { showSituationSetup(); return; }
		const detailBack = shipDetailBack();
		if (detailBack) { detailBack(); return; }
		if (companyNavigationReady() && navigation.screen !== 'command-deck') { navigateShip('command-deck'); return; }
		if (isShipScreen(navigation.screen) || isEscapeSetup(navigation.screen)) {
			if (menuAtRoot) openGameMenu();
			return;
		}
		setPaused(navigation.screen === 'playing');
	};
	const listen = function (id: string, callback: () => void) { element(id).addEventListener('click', function () { if (!navigation.transitioning) callback(); }, listenerOptions); };
	listen('alpha-continue', async function () {
		if (!alphaNoticePending || !startupCover.hidden) return;
		alphaInterstitial.inert = true;
		setStartupCovered(true);
		await fadeStartup(startupCover, 'in');
		if (abort.signal.aborted) return;
		alphaNoticePending = false;
		await revealStartupScreen();
	});
	const openTitleGroup = function (group: TitleGroup) {
		setTitleGroup(group);
		titleInitial().focus();
	};
	listen('title-simulator', function () { openTitleGroup('simulator'); });
	listen('title-mode-back', back);
	listen('title-picker-back', back);
	const useCompany = function (company: Campaign) {
		if (company === campaign) return;
		campaign = company; shipId = 'wayfarer'; resetClock();
		lastBridgeStation = 'starmap';
		destination = campaign.planetId; selectedContract = undefined; readingLead = undefined; editedOperation = undefined; resetEditor();
	};
	const refreshSlot = function (slot: CompanySlot) {
		companies.refresh(slot);
		if (slot === companies.current.slot) {
			useCompany(companies.current.company ?? createCampaign());
			campaignSaved = companies.saved;
		}
	};
	let openingCompany = false;
	const showSteamSaveIssue = function (save: SlotSave) {
		const issue = steamSaveIssue(save);
		if (!issue) return false;
		openTitleGroup(save.slot);
		titleFileStatus(`${slotName(save.slot)} · ${issue}`);
		return true;
	};
	const selectCompany = async function (expected: SlotSave, enter: () => void, action: 'continue' | 'new' | 'replace' | 'recover') {
		if (demo || openingCompany || contextLost || navigation.screen !== 'title') return;
		const consent = action === 'replace' || action === 'recover' ? 'replace' : undefined;
		if (!(consent && expected.rejectedRevision) && showSteamSaveIssue(expected)) return;
		openingCompany = true;
		const revision = screenRevision;
		try {
			const result = await companies.open(expected, function () { return !stopped && !contextLost && navigation.screen === 'title' && !navigation.auxiliary && revision === screenRevision; }, consent);
			if (result === 'cancelled') return;
			if (result !== 'opened') {
				if (result === 'stale') refreshSlot(expected.slot);
				if (showSteamSaveIssue(companies.get(expected.slot))) return;
				openTitleGroup(expected.slot);
				titleFileStatus(result === 'busy' ? `${slotName(expected.slot)} is open in another tab. Return that company to the title or close its tab to continue here.` : steamSaves ? 'That company save changed. Review the slot and try again.' : 'That company changed in another tab. Its latest save is ready to select.');
				return;
			}
			if (expected.company) useCompany(expected.company);
			campaignSaved = companies.saved;
			if (action === 'continue' || action === 'recover') {
				const stocked = enableContractBoards(campaign);
				if ((action === 'recover' || stocked !== campaign) && !replaceCampaign(stocked)) return;
			}
			titleFileStatus(''); setTitleGroup(undefined);
			enter();
		} finally { openingCompany = false; }
	};
	const continueCompany = function (save: SlotSave, action: 'continue' | 'recover') {
		void selectCompany(save, function () {
			if (campaign.deployed) launchLive(campaign, true);
			else if (!campaign.introComplete) startIntro();
			else if (campaign.meridian?.scene) playStory(campaign.meridian.scene);
			else if (campaign.active) navigateShip('pilots', 'squad');
			else if (campaign.transit) { destination = campaign.transit.destination; navigateShip('calendar'); }
			else if (campaign.operations?.length) openOperations();
			else if (!campaign.trackedLead && campaign.mode === 'campaign' && getTransmission(campaign)?.offers.length) toTransmission();
			else toShip();
		}, action);
	};
	const replacementWarning = function (save: SlotSave) {
		const mode = slotName(save.slot);
		const other = save.slot === 'campaign' ? 'Career' : 'Campaign';
		return `The ${steamSaves ? 'Steam' : 'local'} ${mode} save is incompatible or unreadable. ${other} and settings will be kept.${steamSaves ? ' Steam Cloud can sync this replacement to other devices.' : ''}`;
	};
	const hailDrywellYard = function () {
		commandDeck.introduceObjective();
		const { contact } = missionTransmission(secondSeat);
		confirm(function () { reviewContract(secondSeat.id); }, 'REVIEW CONTRACT →', html`
			${contactMessage(contact, yardCall)}
			<span class="yard-saved">Saved to Company log → Objectives</span>
			<strong class="yard-reward">${secondSeat.reward.toLocaleString()} CR · Specter A at 65% · Drop pod</strong>
		`, secondSeat.title);
		element('confirm-context').textContent = 'INCOMING TRANSMISSION';
		element('confirm-action').setAttribute('data-menu-initial', '');
		element('confirm-cancel').textContent = 'MAYBE LATER';
	};
	const startCompany = function (slot: CompanySlot) {
		const save = companies.get(slot);
		if (!save.rejectedRevision && showSteamSaveIssue(save)) return;
		const start = function (action: 'new' | 'replace') {
			void selectCompany(save, function () {
				if (!replaceCampaign(slot === 'campaign' ? createMeridianCampaign() : createCampaign(undefined, slot), slot === 'career' ? '' : undefined)) return;
				destination = campaign.planetId; selectedContract = undefined; readingLead = undefined; editedOperation = undefined;
				lastBridgeStation = 'starmap';
				resetEditor();
				if (slot === 'career') toShip(hailDrywellYard); else startIntro();
			}, action);
		};
		if (!save.company && !save.requiresReplacement) { start('new'); return; }
		const mode = slotName(slot);
		const copy = save.requiresReplacement || !save.company
			? `${replacementWarning(save)} Permanently replace this save with a new ${mode} company?`
			: `Replace your day ${save.company.day} ${mode} company${steamSaves ? '' : ' on this device'} with a fresh start?${steamSaves ? ' Steam Cloud can sync this replacement to other devices.' : ''}`;
		confirm(function () { start('replace'); }, `START NEW ${mode.toUpperCase()}`, copy, `REPLACE ${mode.toUpperCase()} COMPANY?`);
	};
	listen('title-campaign', function () { if (!demo) openTitleGroup('campaign'); });
	listen('title-career', function () { openTitleGroup('career'); });
	listen('title-new', function () {
		if (titleGroup && titleGroup !== 'simulator') startCompany(titleGroup);
	});
	listen('title-continue', function () {
		if (!titleGroup || titleGroup === 'simulator') return;
		const save = companies.get(titleGroup);
		if (!save.company) return;
		if (!save.requiresReplacement) { continueCompany(save, 'continue'); return; }
		const source = companies.isSaved(save.slot) ? 'backup' : 'session';
		confirm(function () { continueCompany(save, 'recover'); }, 'REPLACE AND CONTINUE',
			`${replacementWarning(save)} Replace this save with the day ${save.company.day} company from this ${source}?`, `RECOVER ${slotName(save.slot).toUpperCase()}?`);
	});
	listen('title-situation', function () {
		if (alphaNoticePending || navigation.screen !== 'title' || navigation.auxiliary || titleGroup) return;
		if (profile.instantActionBriefed || companies.get('campaign').company?.introComplete) showSituationSetup();
		else showAuxiliary('instant-action-training');
	});
	const acceptInstantActionBriefing = function (next: () => void) {
		if (navigation.auxiliary !== 'instant-action-training') return;
		rememberInstantActionBriefing();
		auxiliaryOpeners.delete('instant-action-training');
		next();
	};
	listen('instant-action-train', function () {
		acceptInstantActionBriefing(function () { startIntro('instant-action'); });
	});
	listen('instant-action-continue', function () { acceptInstantActionBriefing(showSituationSetup); });
	const showSituationTeam = function () {
		if (navigation.screen === 'situation-setup' && !navigation.transitioning) transition(navigation.setScreen('situation-team'));
	};
	listen('situation-next', showSituationTeam);
	listen('situation-mission-step', back);
	listen('situation-team-back', back);
	listen('situation-launch', function () { startSituation(); });
	listen('situation-back', leaveSituation);
	listen('situation-replay', function () { startSituation(true); });
	listen('situation-edit', showSituationSetup);
	listen('situation-exit', leaveSituation);
	listen('title-training', showTrainingSetup);
	listen('training-launch', function () { startTraining(trainingSetup()); });
	listen('training-guided', function () { startTraining(); });
	listen('training-back', leaveTraining);
	listen('field-deploy', function () { if (trialSeed !== undefined && !contextLost) startLaunch(); });
	listen('skip-launch', finishLaunch);
	listen('skip-jump', finishJump);
	listen('field-generate', function () { if (!defensePacing && trialSeed !== undefined) showFieldTrial((trialSeed + 0x9e3779b9) >>> 0); });
	listen('pause-training-loadout', showTrainingSetup);
	listen('result-training-loadout', showTrainingSetup);
	listen('title-intro', function () { startIntro('training'); });
	listen('intro-begin', function () {
		unlockSound(); narrativeWaiting = false; syncDialogueSurface();
		focusMenuControl(element('intro-advance'));
	});
	listen('escape-retry', startEscape);
	listen('bay-continue', continueBayTrial);
	listen('bay-briefing-next', advanceBayBriefing);
	listen('bay-briefing-pause', function () { setPaused(true); });
	listen('rig-bay-standard', function () { chooseBayPreference(false); });
	listen('rig-bay-alternate', function () { chooseBayPreference(true); });
	listen('intro-menu', function () {
		if (navigation.auxiliary === 'dialogue') setPaused(true);
		else openGameMenu();
	});
	for (const id of ['rig-bay-menu', 'escape-result-menu']) listen(id, openGameMenu);
	listen('game-menu-return', closeAuxiliary);
	listen('game-menu-training', showTrainingSetup);
	listen('game-menu-title-exit', confirmReturnToTitle);
	listen('escape-change-rig', function () { audio.reset(); transition(navigation.setScreen('rig-bay')); });
	for (const id of INTRO_FRAMES) listen(`intro-${id}`, function () {
		introFrame = id;
		prepareNarrative('after', false);
		transition(navigation.setScreen('intro'));
	});
	listen('title-settings', function () { showAuxiliary('settings'); });
	listen('title-handbook', function () { showAuxiliary('handbook'); });
	if (desktop) {
		element('title-quit').hidden = false;
		listen('title-quit', function () {
			confirm(desktop.quit, 'QUIT GAME', 'Exit Heavy Rig?', 'QUIT HEAVY RIG?');
		});
	}
	listen('training-deploy', function () { if (companies.openForPlay && (campaign.active || campaign.operations?.length)) navigateShip('pilots', 'squad'); });
	listen('training-briefing', leaveTraining);
	listen('restart', function () {
		if (campaign.meridian?.scene) { playStory(campaign.meridian.scene); return; }
		const contract = campaign.lastResult?.contract;
		if (contract && storyFor(campaign, contract)?.step) toTransmission();
		else if (contract && isCharter(contract)) { destination = aboard().planetId; navigateShip('bridge', 'journal'); }
		else if (contract && isLifeline(contract)) toShip();
		else if (campaign.lastOperationDay) openOperations();
		else toShip();
	});
	listen('toggle-radar', function () { toggleRadar(); canvas.focus({ preventScroll: true }); });
	listen('pause-radar', function () { if (toggleRadar()) setPaused(false); });
	listen('resume', function () { setPaused(false); });
	listen('pause', function () { setPaused(true); });
	listen('pause-status', function () {
		const mission = element('pause-mission');
		mission.hidden = !mission.hidden;
		element('pause-status').setAttribute('aria-expanded', String(!mission.hidden));
		updateDialogLayout();
		updateMenuHint();
	});
	listen('sortie-to-title', function () {
		confirm(toTitle, 'RETURN TO TITLE', 'This attempt ends without settling the contract. Continue your company to restart the same sortie from launch.', 'RETURN TO TITLE?');
	});
	listen('leave-sortie-back', closeAuxiliary);
	const confirmAbortSortie = function () {
		confirm(abortSortie, 'ABORT & RETURN TO SHIP', `${campaign.active?.id === MERIDIAN_RESCUE ? 'The yard restores your rigs to their starting condition.' : 'The squad returns with its current damage.'} The aborted mission earns no payment or favor.${campaign.active ? ' Company reputation ' + reputationChange(campaign, campaign.active.tier, false, true) + '.' : ''} The day advances once.${campaign.active && isContainment(campaign.active) ? ' Aborting lets the colony grow.' : ''}${campaign.committedCrew?.length ? ' Other crews finish their contracts.' : ''}`, 'ABORT THIS CONTRACT?');
	};
	listen('sortie-abort', confirmAbortSortie);
	listen('open-squad-orders', openSquadOrders);
	listen('pause-squad-orders', openSquadOrders);
	const showFireGroups = function () {
		syncFireGroups();
		renderFireGroups(element('fire-groups'), fireGroups, function (number) {
			const binding = FIRE_BINDINGS[number - 1];
			return binding && inputMode !== 'touch' ? combatPrompt(binding.action) : undefined;
		}, function (preferred) {
			armedTouchTriggers = fireGroups.arm(preferred);
			profile.settings.fireGroups = fireGroups.preferences();
			save();
		}, closeAuxiliary, function () { return sessionOnly ? 'Preferences last for this session.' : element('storage-status').textContent; });
	};
	listen('pause-fire-groups', function () { showFireGroups(); showAuxiliary('fire-groups'); });
	listen('skip-rig-bay', function () {
		if (!bayLesson || navigation.screen !== 'pause-panel' || navigation.auxiliary) return;
		queueBayBriefing(undefined);
		bayLesson.skip(state);
		setPaused(false);
	});
	listen('reset', function () {
		if (situationSim) confirm(function () { startSituation(true); }, 'RESTART INSTANT ACTION', 'Start this sortie again with fresh rigs and the same terrain.', 'RESTART THIS SORTIE?');
		else if (bayLesson?.mode === 'breakout') confirm(function () { startEscape(true); }, 'RESTART BREAKOUT', 'Start back inside the Rig Bay with this rig.', 'RESTART BREAKOUT?');
		else if (bayLesson?.mode === 'acceptance') confirm(function () { startEscape(true); }, 'RESTART TEST', 'Return B-17 to the start of the acceptance test.', 'RESTART TEST?');
		else if (bayLesson) confirm(function () { startEscape(true); }, 'RESTART TUTORIAL', 'Run through the Rig Bay controls again. Saved preferences stay in place.', 'RESTART THE TUTORIAL?');
		else if (escape) confirm(startEscape, 'RESTART ESCAPE');
		else if (training?.stage === 'range') startTraining(trainingSetup());
		else if (training) confirm(startTraining, 'RESTART DRILLS');
	});
	listen('leave', function () {
		if (situationSim) confirm(showSituationSetup, 'RETURN TO INSTANT ACTION SETUP', 'The current run ends. Your mission and squad selections are kept for the next deployment.', 'LEAVE THIS SORTIE?');
		else if (trialSeed !== undefined) showFieldTrial(trialSeed);
		else if (escape) confirmLeaveEscape();
		else if (state.mission && !training && campaign.deployed) showAuxiliary('leave-sortie');
		else if (state.mission && !training) confirmAbortSortie();
		else confirm(leaveTraining, trainingOrigin === 'title' ? 'RETURN TO TITLE' : 'RETURN TO SHIP', demo ? 'The current training session ends.' : 'Leave the simulator? Company progress is untouched.', 'LEAVE TRAINING?');
	});
	listen('result-company', function () {
		const reports = campaign.lastOperationDay ?? (campaign.lastResult ? [campaign.lastResult] : []);
		if (reports.some(returnedDamaged)) navigateShip('engineering', 'condition');
		else if (campaign.repairDebt && shipId === 'wayfarer') navigateShip('engineering', 'calendar');
		else navigateShip('mechbay', 'loadout');
	});
	listen('result-starmap', toStarmap);
	listen('confirm-action', function () {
		const action = confirmedAction; confirmedAction = undefined;
		auxiliaryOpeners.delete('confirm');
		transition(navigation.closeAuxiliary(), function () { syncScreen(false); action?.(); if (!navigation.transitioning) { const root = menu(); if (root?.classList.contains('workspace')) focusWorkspace(root); updateMenuHint(); } });
	});
	listen('confirm-cancel', closeAuxiliary);
	listen('reload-company', function () { window.location.reload(); });
	window.addEventListener('storage', function (event) {
		if (demo || sessionOnly || campaignConflict || steamSaves) return;
		for (const slot of companySlots) {
			const key = companySlotKey(slot);
			if (event.key !== null && event.key !== CAMPAIGN_STORAGE_KEY && event.key !== key && event.key !== key + ':backup') continue;
			const active = companies.openForPlay && slot === companies.current.slot;
			if ((!active && navigation.screen !== 'title') || !companies.changed(companies.get(slot))) continue;
			if (active) { stopForConflict(); return; }
			refreshSlot(slot);
			refreshTitleCompany();
		}
	}, listenerOptions);
	for (const id of ['pause-settings', 'game-menu-settings']) listen(id, function () { showAuxiliary('settings'); });
	for (const id of ['pause-controls', 'game-menu-handbook']) listen(id, function () { showAuxiliary('handbook'); });
	const renderMappings = function () {
		const root = element('keyboard-mappings'); const focusedAction = root.querySelector('button:focus')?.getAttribute('data-action'); root.replaceChildren();
		for (const action of ACTIONS) {
			const button = document.createElement('button'); button.className = 'secondary'; button.type = 'button';
			button.dataset['action'] = action;
			const arcadeLabels: Partial<Record<Action, string>> = { forward: 'Move up', back: 'Move down', left: 'Move left', right: 'Move right' };
			button.textContent = `${profile.settings.legControls === 'arcade' ? arcadeLabels[action] ?? LABELS[action] : LABELS[action]}: ${capture === action ? 'PRESS KEY / MOUSE · ESC CANCEL' : profile.settings.keyboard[action].map(keyLabel).join(' / ') || 'Unbound'}`;
			button.addEventListener('click', function () { capture = action; renderMappings(); }); root.append(button); if (capture === action || focusedAction === action) button.focus();
		}
	};
	const cancelKeyCapture = function () {
		if (!capture) return;
		capture = undefined; renderMappings(); updateMenuHint();
	};
	element('settings').addEventListener('focusin', function (event) {
		if (event.target instanceof HTMLElement && event.target.dataset['action'] !== capture) cancelKeyCapture();
	}, listenerOptions);
	const assignKey = function (code: string) {
		if (!capture) return;
		for (const action of ACTIONS) profile.settings.keyboard[action] = profile.settings.keyboard[action].filter(function (key) { return key !== code; });
		profile.settings.keyboard[capture] = [code]; capture = undefined; resetInput(); save(); renderMappings();
	};
	element('keyboard-mappings').addEventListener('mousedown', function (event) {
		const row = event.target instanceof Element ? event.target.closest<HTMLElement>('button[data-action]') : null;
		if (!capture || row?.dataset['action'] !== capture || navigation.auxiliary !== 'settings') return;
		event.preventDefault(); event.stopPropagation(); consumedMouseButtons.add(event.button); assignKey(`Mouse${event.button}`);
	}, listenerOptions);
	const renderControllerMappings = function () {
		const mappings = element('controller-mappings');
		const steam = Boolean(steamPrompts());
		const explanation = mappings.parentElement?.querySelector<HTMLElement>('[data-dialog-text]');
		if (explanation) explanation.hidden = steam;
		element('reset-controller').hidden = steam;
		if (steam) {
			render(html`<p>Rebind this controller in Steam → Controller Layout. Standard gamepads still use the mappings saved in Heavy Rig.</p>`, mappings);
			return;
		}
		render(CONTROLLER_ACTIONS.map(function (action) {
			const options = CONTROLLER_BUTTONS.map(function (index) {
				const assigned = CONTROLLER_ACTIONS.filter(function (other) { return other !== action && profile.settings.controller[other] === index; });
				return { value: index, label: controllerButtonLabel(controllerFamily, index), detail: assigned.length ? `Swap with ${assigned.map(function (other) { return LABELS[other]; }).join(', ')}` : '' };
			});
			return choicePicker.field(`mapping-${action}`, LABELS[action], profile.settings.controller[action], options, function (next) {
				const previous = profile.settings.controller[action];
				for (const other of CONTROLLER_ACTIONS) {
					if (other !== action && profile.settings.controller[other] === next) profile.settings.controller[other] = previous;
				}
				profile.settings.controller[action] = next;
				resetInput(); save(); syncControllerMappings();
			});
		}), mappings);
	};
	const syncControllerMappings = function () { renderControllerMappings(); updateMenuHint(); };
	const applyControlSettings = function () {
		capture = undefined; resetInput(); aimMode = defaultAimMode(); save(); renderMappings(); updateSettings();
	};
	listen('leg-controls', function () {
		profile.settings.legControls = profile.settings.legControls === 'arcade' ? 'tank' : 'arcade';
		applyControlSettings();
	});
	listen('torso-aim', function () {
		profile.settings.torsoAim = profile.settings.torsoAim === 'point' ? 'rotate' : 'point';
		applyControlSettings();
	});
	for (const [id, key] of [['keyboard-sprint-mode', 'keyboardSprintMode'], ['controller-sprint-mode', 'controllerSprintMode']] as const) {
		listen(id, function () {
			profile.settings[key] = profile.settings[key] === 'hold' ? 'toggle' : 'hold';
			applyControlSettings();
		});
	}
	listen('reset-keyboard', function () { capture = undefined; profile.settings.keyboard = defaultKeyboard(); resetInput(); save(); renderMappings(); });
	listen('reset-controller', function () {
		if (steamPrompts()) return;
		profile.settings.controller = defaultController(); resetInput(); save(); syncControllerMappings();
	});
	renderMappings();
	for (const tab of element('settings').querySelectorAll('[data-dialog-tab]')) tab.addEventListener('click', function () { capture = undefined; renderMappings(); }, listenerOptions);
	listen('close-settings', function () { capture = undefined; renderMappings(); closeAuxiliary(); }); listen('close-handbook', closeAuxiliary);
	listen('sound', function () {
		if (audio.status() !== 'running') { muted = false; audio.setMuted(false); unlockSound(); }
		else { muted = !muted; audio.setMuted(muted); }
	});
	for (const input of container.querySelectorAll<HTMLInputElement>('input[data-difficulty]')) input.addEventListener('change', function () {
		if (!isDifficulty(input.value)) return;
		profile.settings.difficulty = input.value; save(); updateDifficulty();
	}, listenerOptions);
	for (const name of ['master', 'music', 'effects'] as const) inputElement(`${name}-volume`).addEventListener('input', function () {
		profile.settings[name] = Number(inputElement(`${name}-volume`).value) / 100; updateSettings(); save(); unlockSound();
	}, listenerOptions);
	inputElement('show-touch').addEventListener('change', function () { profile.settings.touchControls = inputElement('show-touch').checked; updateSettings(); save(); }, listenerOptions);
	inputElement('large-interface').addEventListener('change', function () { profile.settings.couchUI = inputElement('large-interface').checked; updateSettings(); save(); }, listenerOptions);
	inputElement('controller-vibration').addEventListener('change', function () { profile.settings.vibration = inputElement('controller-vibration').checked; updateSettings(); save(); if (!profile.settings.vibration) void feedback.stop(); }, listenerOptions);
	element('handbook').tabIndex = -1;
	coarsePointer.addEventListener('change', updateSettings, listenerOptions);
	window.addEventListener('resize', function () { if (inputMode === 'touch') resetInput(); if (navigation.screen === 'bridge') refreshCampaign(); else if (navigation.screen === 'market') refreshCompany(); }, listenerOptions);
	const returnedDamaged = function ({ squad, contract }: CampaignResult) {
		return squad?.some(function (member) { return (contract.id === MERIDIAN_RESCUE ? member.startingIntegrity : member.integrity) < 100; });
	};
	const rigReport = function (member: DeployedPilot, earnedWin: boolean) {
		const condition = member.integrity <= 0 ? 'disabled' : member.integrity < 100 ? 'damaged' : 'intact';
		const integrity = `${Math.ceil(member.startingIntegrity)}% → ${Math.ceil(member.integrity)}%`;
		const owner = carrierIds(campaign).find(function (id) {
			const ship = carrierCompany(campaign, id);
			return ship && (getOwnedMech(ship, member.frameId)?.integrity ?? 100) < 100 && !workOrderFor(ship, member.frameId);
		});
		const repair = !campaign.meridian?.scene && condition !== 'intact' && owner;
		return html`<article class="sortie-rig" data-condition=${condition}>
			<div><strong>${getPilot(member.pilotId).callsign}</strong><small>${rigName(member.frameId)} · ${condition === 'disabled' ? 'DISABLED / RECOVERED' : 'RETURNED'}</small>${earnedWin && member.pilotId !== 'player' ? html`<small>+1 pilot win</small>` : ''}</div>
			<output>${integrity}</output>${repair ? html`<button class="secondary" @click=${function () { shipId = repair; resetEditor(); navigateShip('engineering', 'condition', false, `[data-repair-frame="${member.frameId}"]`); }}>REPAIR →</button>` : ''}
		</article>`;
	};
	const reportContent = function (content: ReturnType<typeof html> | null) {
		const anchor = element('result-operations');
		if (anchor.parentElement) render(content, anchor.parentElement, { renderBefore: anchor });
	};
	const transportReport = function ({ transportIds, contract }: CampaignResult) {
		const craft = getTransportsById([...campaign.transports, ...(campaign.carriers ?? []).flatMap(function (ship) { return ship.transports; })], transportIds ?? []);
		return html`${craft.length ? html`<p class="day-report-checks" data-transport-report data-dialog-text>Insertion &amp; pickup · ${craft.map(transportName).join(' + ')}</p>` : ''}
			${contract.id === MERIDIAN_RESCUE ? html`<p class="day-report-checks" data-dialog-text>Yard coverage · Battle damage shown below. Your rigs have been restored to their starting condition at no charge.</p>` : ''}`;
	};
	const fieldLeadReport = function (result: CampaignResult) {
		const { fieldLead, won } = result;
		if (!fieldLead) return '';
		const lead = reportedLead(campaign, result);
		const name = getPilot(fieldLead.pilotId).callsign;
		const fee = `${fieldLead.fee.toLocaleString()} CR`;
		const payment = !won ? 'no fee earned' : fieldLead.pilotId === 'player' ? `${fee} fee included in company pay` : `${fee} personal fee paid`;
		const credit = lead ? leadProgress(lead, won) : fieldLead.pilotId === 'player' && campaign.pilots.length > 1 ? 'No hired pilot earned a lead win on this mission' : '';
		return html`<p class="day-report-checks" data-field-lead-report data-dialog-text>Field lead ${name} · ${payment}${credit ? html`<strong>${credit}</strong>` : ''}</p>`;
	};
	const loanBalanceReport = function () {
		return campaign.repairDebt ? html`<p class="day-report-checks" data-dialog-text>Current emergency loan balance · ${campaign.repairDebt.toLocaleString()} CR. Repay early in Engineering → Upkeep &amp; log.</p>` : '';
	};
	const deductionsReport = function (result: CampaignResult) {
		const { payout, sponsorDeduction = 0, repairRepayment = 0 } = result;
		if (!sponsorDeduction && !repairRepayment) return '';
		const lines = [
			`Gross ${(payout + sponsorDeduction).toLocaleString()} CR`,
			sponsorDeduction ? `Sponsor −${sponsorDeduction.toLocaleString()} CR` : '',
			repairRepayment ? `Emergency loan −${repairRepayment.toLocaleString()} CR` : '',
			`Net ${netPayment(result).toLocaleString()} CR before upkeep`,
		];
		return html`<p class="day-report-checks" data-deductions data-dialog-text>${lines.filter(Boolean).join(' · ')}</p>`;
	};
	const objectiveLoss = function () {
		const mission = state.mission;
		if (mission?.acquisitionTime === 0) return 'The targeting deadline expired.';
		if (mission?.convoy && mission.convoy.haulers.filter(function (hauler) { return hauler.hp > 0; }).length < mission.required) return 'Two haulers were destroyed. The column could not deliver its freight.';
		if (mission?.contract.kind === 'defend' && state.relay <= 0) return 'The relay was destroyed.';
		return 'Your rig was disabled.';
	};
	const warzoneReport = function ({ contract, won, crew, warzoneBonus: bonus }: CampaignResult) {
		if (!contract.warzone) return '';
		if (!won) return html`<p class="day-report-checks" data-warzone-report data-dialog-text>Warzone bonus · 0 CR. Successful extraction required.</p>`;
		const lines = bonus ? warzoneBreakdown(bonus.kills) : [];
		const earned = bonus ? warzoneBonus(bonus.kills) : 0;
		const payment = bonus && bonus.paid < earned ? ` earned · ${bonus.paid.toLocaleString()} CR credited at the company balance limit` : '';
		return html`<p class="day-report-checks" data-warzone-report data-dialog-text>${crew ? 'Crew withdrew at quota. ' : ''}Warzone bonus · ${earned.toLocaleString()} CR${payment}${lines.length ? ` (${lines.join(' / ')})` : ''}</p>`;
	};
	const diplomacyReport = function (result: CampaignResult) {
		const changes = result.diplomaticChanges;
		return changes ? html`<p class="day-report-checks" data-dialog-text>Diplomatic standing · ${Object.entries(changes).map(function ([faction, value]) {
			return `${faction.toUpperCase()} ${value > 0 ? '+' : ''}${value}`;
		}).join(' / ')}</p>` : '';
	};
	const territoryReport = function ({ contract, territory, won }: CampaignResult) {
		if (!territory) return '';
		const { employerDelta, opponentDelta } = territory;
		const employer = getFaction(contract.employer).name;
		const opponent = getFaction(contract.opponent).name;
		const delta = function (value: number) { return value < 0 ? `−${-value}` : value > 0 ? `+${value}` : '0'; };
		return html`<p class="day-report-checks" data-territory-report data-dialog-text>Local influence · ${employer} ${delta(employerDelta)} · ${opponent} ${delta(opponentDelta)}</p>
			${won && isArmoredReserveRaid(contract) ? html`<p class="day-report-checks" data-reserve-report data-dialog-text>Armored reserve disrupted. ${opponent} tank arrivals delayed by ${TANK_DELAY_SECONDS} seconds on the next eligible defense you lead here.</p>` : ''}`;
	};
	const frontReport = function ({ front }: CampaignResult) {
		if (!front) return '';
		const before = front.ownerBefore ? getFaction(front.ownerBefore).name : 'Unclaimed';
		const after = front.ownerAfter ? getFaction(front.ownerAfter).name : 'Unclaimed';
		return html`${front.ownerBefore !== front.ownerAfter ? html`<p class="day-report-checks" data-dialog-text>Control changed · ${before} → ${after}</p>` : ''}
			${front.wentQuiet ? html`<p class="day-report-checks" data-dialog-text>The front went quiet.</p>` : ''}`;
	};
	const openReport = function (reputationEarned: number, mode: DebriefMode) {
		// Only settled contracts earn company reputation, so the latest report also works after a reload.
		if (campaign.meridian?.scene) {
			element('restart').textContent = 'HEAR FROM THE CREW →';
			element('result-company').hidden = true;
			element('result-starmap').hidden = true;
		}
		const previousRank = companyRank({ companyReputation: Math.max(0, campaign.companyReputation - reputationEarned) });
		const currentRank = companyRank(campaign);
		const promoted = currentRank > previousRank;
		const banner = element('result-promotion');
		const newRank = element('promotion-to');
		for (const animation of banner.getAnimations({ subtree: true })) animation.cancel();
		banner.hidden = !promoted;
		element('promotion-from').textContent = `Rank ${previousRank}`;
		newRank.textContent = `Rank ${currentRank}`;
		element('record-feedback').textContent = campaignSaved ? 'CAMPAIGN SAVED ON THIS DEVICE' : 'STORAGE UNAVAILABLE · CAMPAIGN CONTINUES FOR THIS SESSION';
		transition(navigation.setScreen('result'), function () {
			syncScreen();
			if (!promoted || mode === 'review') return;
			audio.cue('promotion');
			banner.animate([{ backgroundPosition: '100% 0, 0 0' }, { backgroundPosition: '0% 0, 0 0' }], { duration: 1050, easing: 'ease-out' });
			element('promotion-chevron').animate([
				{ opacity: 0, translate: '0 10px' },
				{ opacity: 1, translate: '0 -3px', filter: 'drop-shadow(0 0 6px currentColor)', offset: 0.55 },
				{ translate: '0 0', filter: 'none' },
			], { duration: 650, easing: 'ease-out' });
			newRank.animate([
				{ opacity: 0, transform: 'translateY(6px) scale(0.85)' },
				{ opacity: 1, transform: 'scale(1.12)', offset: 0.6 },
				{ transform: 'none' },
			], { delay: 180, duration: 600, easing: 'ease-out', fill: 'backwards' });
		});
	};
	const dangerReport = function (before: Campaign | undefined, planet: PlanetId) {
		if (!before) return '';
		const prior = getSystemIntel(before, planet);
		const next = getSystemIntel(campaign, planet);
		if (next.danger === prior.danger) return '';
		return html`<p class="day-report-checks" data-dialog-text>${getPlanet(planet).name} · ${prior.danger} → ${next.danger}. Fronts shifted during the operation. New postings now draw from T${next.tiers[0]}–T${next.tiers.at(-1)}.</p>`;
	};
	const showDayDebrief = function (results: readonly CampaignResult[], now: number, mode: DebriefMode, fieldReport?: ReturnType<typeof getOperationReport>, before?: Campaign) {
		const first = results[0];
		if (!first) return;
		const relief = isLifeline(first.contract);
		const step = storyFor(campaign, first.contract)?.step;
		const won = results.filter(function (mission) { return mission.won; }).length;
		const payment = results.reduce(function (total, mission) { return total + netPayment(mission); }, 0);
		const reputation = results.reduce(function (total, mission) { return total + mission.companyReputation; }, 0);
		const damage = results.some(returnedDamaged);
		terminalUntil = now + 1600;
		element('result-title').textContent = `DAY ${first.day} DEBRIEF`;
		element('result-story').hidden = !step;
		element('result-story').textContent = step ? first.won ? step.success : `${getContact(step.contact).name} is holding the job for you. Retry from Campaign contracts when ready.` : '';
		element('result-copy').textContent = `${won} of ${results.length} contracts completed. All pilots recovered.`;
		element('result-difficulty').textContent = '';
		element('result-score').textContent = `${payment.toLocaleString()} CR`;
		element('result-rank').textContent = `${won}/${results.length}`;
		const heading = element('result-score').previousElementSibling; if (heading) heading.textContent = results.some(function (mission) { return mission.shipId && mission.shipId !== 'wayfarer'; }) ? 'NET FLEET PAY' : 'NET COMPANY PAY';
		element('result-stats').hidden = true;
		element('result-stats').replaceChildren();
		reportContent(html`${results.map(function (mission, index) {
			const { contract, crew, squad } = mission;
			const cost = contract.nonState ? contract.nonState + ' · no standing cost' : isContainment(contract) ? 'Civil relief' : `${getFaction(contract.opponent).shortName} standing cost at signing: ${contract.hostility}`;
			const standing = isLocalDispatch(contract) ? 'Local dispatch · No standing cost' : `+${mission.favor} favor with ${getFaction(contract.employer).shortName} · ${cost}`;
			return html`<article class="day-report-line" data-operation-result=${contract.id} data-outcome=${mission.won ? 'won' : 'lost'}>
				<div><span class="eyebrow">${carrierName(mission.shipId ?? 'wayfarer')} · ${crew ? 'Crew only' : 'Player-led'} · ${getPlanet(contract.planetId).name}</span><h3>${contract.title}</h3></div>
				<strong>${mission.won ? 'Complete' : mission.aborted ? 'Aborted' : 'Failed'}</strong>
				<small>${netPayment(mission).toLocaleString()} CR · ${standing} · ${mission.companyReputation > 0 ? '+' : ''}${mission.companyReputation} company reputation</small>
			</article>
			${contactReply(storyFor(campaign, mission.contract)?.progress, mission)}
			${isContainment(contract) ? html`<p class="day-report-checks" data-dialog-text>${mission.won ? 'One nest eliminated.' : 'The brood held the site.'} ${campaign.day === mission.day ? infestationIntel(campaign, contract.planetId) || 'System cleared.' : ''}</p>` : ''}
			${isCharter(contract) ? html`<p class="day-report-checks" data-dialog-text>${charterReport(campaign, mission)}</p>` : ''}
			${isLifeline(contract) ? html`<p class="day-report-checks" data-dialog-text>${mission.won ? 'Outstanding bills are paid from company funds at day’s end.' : 'Check the local board for another job. Lifeline stays available while stranded.'}</p>` : ''}
			${mission.termsReceipt ? html`<p class="day-report-checks" data-dialog-text>${receiptText(mission.termsReceipt)}</p>` : ''}
			${territoryReport(mission)}${diplomacyReport(mission)}
			${frontReport(mission)}
			${results.findIndex(function (item) { return item.contract.planetId === contract.planetId; }) === index ? dangerReport(before, contract.planetId) : ''}
			${fieldLeadReport(mission)}
			${transportReport(mission)}
			${deductionsReport(mission)}
			${warzoneReport(mission)}
			${crew ? html`<p class="day-report-checks" data-dialog-text>Objective ${rollText(crew.objective)}. Extraction ${rollText(crew.extraction)}.</p>`
				: fieldReport ? html`<p class="day-report-checks" data-dialog-text>${!mission.won && !mission.aborted ? objectiveLoss() + ' ' : ''}${fieldReport.kills} eliminated · ${formatTime(fieldReport.time)} field time</p>` : ''}
			${squad?.map(function (member) {
				const service = pilotServiceReport(campaign, member.pilotId, mission.day);
				return html`${rigReport(member, mission.won)}${service ? html`<p class="day-report-checks" data-dialog-text>${service}</p>` : ''}`;
			})}`;
		})}${loanBalanceReport()}${campaign.day === first.day && (campaign.infestation?.clearedDay === first.day || !campaign.infestation?.clearedDay && nextHatching(first.day - 1) === first.day || first.day === WARNING_DAY) ? html`<p class="day-report-checks" data-dialog-text>${invasionBulletin(campaign)}</p>` : ''}${campaign.history?.filter(function (record) { return record.day === first.day; }).map(function (record) {
			return html`<p class="day-report-checks" data-dialog-text>◆ Company first · ${distinctions[record.kind]} · ${getPlanet(record.planetId).name}</p>`;
		})}${campaign.day === first.day ? frontNews(campaign, first.day - 1).map(function (news) {
			return html`<p class="day-report-checks" data-dialog-text>${news}</p>`;
		}) : ''}${campaign.lastFleetActivity?.filter(function (activity) { return activity.day === first.day; }).map(function (activity) {
			return html`<p class="day-report-checks" data-dialog-text>${carrierName(activity.shipId)} · ${activity.message}</p>`;
		})}${campaign.commandDecisions?.filter(function (entry) { return entry.day === first.day; }).map(function (entry) {
			return html`<p class="day-report-checks" data-dialog-text>${carrierName(entry.shipId)} · ${entry.message}</p>`;
		})}`);
		const funds = relief ? `CURRENT COMPANY FUNDS ${campaign.credits.toLocaleString()} CR · ` : '';
		element('result-upgrades').textContent = `${funds}${reputation > 0 ? '+' : ''}${reputation} COMPANY REPUTATION · RANK ${companyRank(campaign)} / 15`;
		element('restart').textContent = step ? 'CAMPAIGN CONTRACTS →' : isCharter(first.contract) ? 'COMPANY LOG →' : relief ? 'RETURN TO SHIP →' : 'OPERATIONS →';
		element('result-company').hidden = !damage && !(campaign.repairDebt && shipId === 'wayfarer');
		element('result-company').textContent = 'ENGINEERING →';
		element('result-starmap').hidden = true;
		openReport(reputation, mode);
	};
	const showDebrief = function (result: CampaignResult, now: number, mode: DebriefMode, report?: ReturnType<typeof getOperationReport>, before?: Campaign) {
		const { contract, won, aborted, favor, companyReputation } = result;
		const step = storyFor(campaign, contract)?.step;
		const squad = result.squad ?? [];
		const damage = returnedDamaged(result);
		terminalUntil = now + 1600;
		element('result-title').textContent = won ? 'CONTRACT COMPLETE.' : aborted ? 'CONTRACT ABORTED.' : 'CONTRACT FAILED.';
		element('result-story').hidden = !step;
		element('result-story').textContent = step ? won ? step.success : `${getContact(step.contact).name} is holding the job for you. Retry from Campaign contracts when ready.` : '';
		const failure = aborted ? 'The company withdrew.' : report ? objectiveLoss() : 'The sortie was lost.';
		element('result-copy').textContent = won
			? `${getPlanet(contract.planetId).name} extraction complete.`
			: failure;
		element('result-difficulty').textContent = report ? state.difficulty.toUpperCase() : '';
		element('result-score').textContent = `${netPayment(result).toLocaleString()} CR`;
		element('result-rank').textContent = won ? '✓' : '×';
		const heading = element('result-score').previousElementSibling; if (heading) heading.textContent = 'NET COMPANY PAY';
		const stats = [...(report ? [[String(report.kills), 'ELIMINATED'], [formatTime(report.time), 'FIELD TIME']] : []), [`+${favor}`, 'EMPLOYER FAVOR']];
		element('result-stats').hidden = false;
		element('result-stats').replaceChildren(...stats.map(function ([value, label]) { const node = document.createElement('div'); const strong = document.createElement('b'); const small = document.createElement('small'); strong.textContent = value ?? ''; small.textContent = label ?? ''; node.append(strong, small); return node; }));
		const upgrades = element('result-upgrades');
		reportContent(html`${contactReply(storyFor(campaign, result.contract)?.progress, result)}${dangerReport(before, contract.planetId)}${frontReport(result)}${territoryReport(result)}${diplomacyReport(result)}${fieldLeadReport(result)}${transportReport(result)}${deductionsReport(result)}${loanBalanceReport()}${warzoneReport(result)}${squad.map(function (member) { return rigReport(member, won); })}`);
		const funds = step || isLifeline(contract) ? `COMPANY FUNDS ${campaign.credits.toLocaleString()} CR · ` : '';
		const consequence = contract.nonState ? contract.nonState + ' · no opposing faction penalty.' : isLifeline(contract) ? 'Local relief · No standing cost.' : `${getFaction(contract.opponent).name}: −${contract.hostility} reputation applied on acceptance.`;
		upgrades.textContent = isContainment(contract) ? invasionBulletin(campaign) : `${funds}DAY ${result.day} · ${companyReputation > 0 ? '+' : ''}${companyReputation} COMPANY REPUTATION · RANK ${companyRank(campaign)} / 15. ${consequence}`;
		element('restart').textContent = step ? 'CAMPAIGN CONTRACTS →' : 'RETURN TO SHIP →';
		element('result-company').hidden = !step && !damage && !(campaign.repairDebt && shipId === 'wayfarer');
		element('result-company').textContent = damage || campaign.repairDebt && shipId === 'wayfarer' ? 'ENGINEERING →' : 'RIG BAY →';
		element('result-starmap').hidden = !step;
		openReport(companyReputation, mode);
	};
	const afterSortieEnding = function (now: number, reveal: (now: number) => void) {
		if (sortieEnding?.owner === state) sortieEnding.reveal = reveal;
		else reveal(now);
	};
	const showResult = function (now: number) {
		if (situationSim || training || escape || !state.mission) return;
		const claim = state.mission.warzone && { contractId: state.mission.contract.id, kills: state.mission.warzone.extraKills };
		const before = campaign;
		const next = settleContract(fieldCondition(), state.outcome === 'won', claim, state.mission?.meridian?.b17Destroyed === true, state.mission?.salvageBuild);
		if (next === campaign || !next.lastResult || !replaceCampaign(next)) return;
		const report = getOperationReport(state);
		const result = next.lastResult;
		afterSortieEnding(now, function (at) {
			if (next.lastOperationDay) showDayDebrief(next.lastOperationDay, at, 'settlement', report, before);
			else showDebrief(result, at, 'settlement', report, before);
		});
	};
	const showSituationResult = function (now: number) {
		const mission = state.mission;
		if (!mission) return;
		const report = getOperationReport(state);
		terminalUntil = now + 1600;
		const won = state.outcome === 'won';
		element('situation-result-title').textContent = won ? 'MISSION COMPLETE' : 'MISSION FAILED';
		element('situation-result-copy').textContent = won ? 'Objective secured. Extraction complete.' : objectiveLoss();
		element('situation-kills').textContent = String(report.kills);
		if (mission.warzone) {
			const kills = mission.warzone.extraKills;
			const rows = warzoneBreakdown(kills);
			const label = !won && rows.length ? 'Bounties forfeited' : 'Simulated bonus';
			element('situation-result-copy').textContent += ` ${label} · ${warzoneBonus(kills).toLocaleString()} CR.${rows.length ? ` ${rows.join(' / ')}.` : ''}`;
		}
		element('situation-time').textContent = formatTime(report.time);
		transition(navigation.setScreen('situation-result'));
	};
	const abortSortie = function () {
		const report = campaign.deployed && state.mission ? getOperationReport(state) : undefined;
		const before = campaign;
		const next = abandonContract(report ? fieldCondition() : campaign);
		if (next === campaign || !replaceCampaign(next)) return;
		const result = next.lastResult;
		if (next.lastOperationDay) showDayDebrief(next.lastOperationDay, performance.now(), 'settlement', report, before);
		else if (result) showDebrief(result, performance.now(), 'settlement', report, before);
		else toShip();
	};
	container.addEventListener('focusin', function (event) { if (event.target instanceof HTMLElement && !event.target.closest('.menu-controls')) updateMenuHint(); }, listenerOptions);
	container.addEventListener('workspacechange', updateMenuHint, listenerOptions);
	const stepMenu = function (root: HTMLElement, section: 'topic' | 'page', delta: number) {
		if (navigation.transitioning) return false;
		if (root === squadOrdersRoot && section === 'topic') return squadOrders.stepContact(delta);
		if (section === 'topic') {
			const list = menuPageList(root);
			if (list) { jumpMenuList(list, delta); audio.cue('focus'); return true; }
			if (root.id === 'situation-team') { situationSetup.stepSlot(delta); audio.cue('focus'); return true; }
		}
		if (section === 'page' && root.id === 'situation-setup' && delta > 0) { showSituationTeam(); return true; }
		if (section === 'page' && root.id === 'situation-team' && delta < 0) { back(); return true; }
		if (root.classList.contains('modal')) return stepDialogNavigation(root, section, delta);
		if (!companyNavigationReady()) return false;
		if (root.id === 'command-deck' && section === 'topic') {
			const stations = menuControls(root).filter(function (button) { return button.hasAttribute('data-bridge-station'); });
			const active = stations.findIndex(function (button) { return button === document.activeElement; });
			const target = stations[(Math.max(0, active) + delta + stations.length) % stations.length];
			if (!target) return false;
			focusMenuControl(target);
			audio.cue('focus');
			return true;
		}
		if (!root.classList.contains('workspace')) return false;
		if (section === 'topic') return stepWorkspacePage(root, delta);
		cycleWorkspaceView(root, delta);
		return true;
	};
	const directMenu = function (root: HTMLElement, direction: MenuDirection) {
		if (root === squadOrdersRoot && squadOrders.moveCursor(direction)) return;
		const current = document.activeElement;
		if ((direction === 'left' || direction === 'right') && current instanceof HTMLInputElement && (current.type === 'range' || current.type === 'number') && root.contains(current)) {
			const cash = current.matches('[data-transfer-cash], [data-payout-amount="limit"], #repay-amount');
			const steps = inputMode === 'gamepad' && cash ? 100 : inputMode === 'gamepad' && root.id === 'settings' ? 5 : 1;
			if (direction === 'right') current.stepUp(steps); else current.stepDown(steps);
			current.dispatchEvent(new Event('input', { bubbles: true }));
		} else if (root.classList.contains('workspace')) moveWorkspaceFocus(root, direction);
		else if (root.id === 'command-deck') commandDeck.moveFocus(direction);
		else if (root.id !== 'situation-team' || !situationSetup.moveTeamFocus(direction)) moveMenuFocus(root, direction);
		if (current !== document.activeElement) audio.cue('focus');
	};
	const rigCode = ['ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight'];
	let rigCodeInput: string[] = [];
	window.addEventListener('keydown', function (event) {
		if (!startupCover.hidden) return;
		if (event.target === companyName && event.code !== 'Escape') {
			if (event.key === 'Enter' && !event.isComposing && !event.repeat) { event.preventDefault(); updateDialogue(0, true); }
			return;
		}
		if (rigTestActive && event.target instanceof Element && event.target.closest('#rig-test-panel')) return;
		if (event.code === 'Enter' && !event.repeat && continueBayTrial()) { event.preventDefault(); return; }
		if (capture) rigCodeInput = [];
		setInputMode('keyboard'); if (event.isTrusted) unlockSound();
		if (capture) {
			const row = document.activeElement;
			if (navigation.auxiliary === 'settings' && row instanceof HTMLElement && row.dataset['action'] === capture && availableMenuControl(row)) {
				event.preventDefault();
				if (event.code === 'Escape') { if (!event.repeat) cancelKeyCapture(); }
				else if (!event.repeat && validKey(event.code)) assignKey(event.code);
				return;
			}
			cancelKeyCapture();
		}
		if (alphaNoticePending || capture || navigation.auxiliary || campaignConflict || trialSeed !== undefined || situationSim || training || navigation.screen === 'training-setup' || event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLElement && event.target.isContentEditable) {
			rigCodeInput = [];
		} else if (!event.repeat) {
			rigCodeInput = [...rigCodeInput, event.code].slice(-rigCode.length);
			if (rigCode.every(function (code, index) { return code === rigCodeInput[index]; })) {
				rigCodeInput = [];
				updateCompany(applyRigCheat(campaign), 'Cheat enabled: all rigs unlocked and 1,000,000 credits added.');
			}
		}
		if (event.code === 'Escape') { event.preventDefault(); if (!event.repeat) back(true); return; }
		const root = menu();
		if (root) {
			if (root.id === 'starmap' && handleTerritoryZoomKey(root, event)) return;
			if (root.matches('#confirm, .action-menu') && (event.code === 'PageUp' || event.code === 'PageDown')) {
				const area = menuScrollArea(root);
				if (area) {
					event.preventDefault();
					area.scrollTop += Math.max(48, area.clientHeight * .8) * (event.code === 'PageUp' ? -1 : 1);
					return;
				}
			}
			const direction = event.code === 'ArrowUp' ? 'up' : event.code === 'ArrowDown' ? 'down'
				: event.code === 'ArrowLeft' ? 'left' : event.code === 'ArrowRight' ? 'right' : undefined;
			if (direction) { event.preventDefault(); directMenu(root, direction); return; }
			if (['KeyQ', 'KeyE', 'KeyZ', 'KeyC'].includes(event.code)) {
				event.preventDefault();
				if (!event.repeat) stepMenu(root, event.code === 'KeyQ' || event.code === 'KeyE' ? 'topic' : 'page', event.code === 'KeyQ' || event.code === 'KeyZ' ? -1 : 1);
				return;
			}
			if (companyNavigationReady() && ['KeyH', 'F1', 'KeyX'].includes(event.code)) {
				event.preventDefault();
				if (!event.repeat) {
					if (event.code === 'KeyH') showAuxiliary('handbook');
					else if (event.code === 'F1') showAuxiliary('settings');
					else if (hasRefitDraft()) discardDraft();
				}
				return;
			}
			if (event.code === 'Enter' && event.target instanceof HTMLInputElement && event.target.matches('[type="radio"], [type="checkbox"]')) {
				event.preventDefault(); if (!event.repeat) event.target.click(); return;
			}
		}
		// Purchases and work orders require a fresh confirmation press.
		if (root && event.repeat && (event.code === 'Enter' || event.code === 'Space')) { event.preventDefault(); return; }
		if (root && event.code === 'Tab') {
			const items = root.classList.contains('workspace') ? workspaceControls(root) : menuControls(root); const first = items[0]; const last = items.at(-1);
			if (event.shiftKey && (document.activeElement === first || !root.contains(document.activeElement))) { event.preventDefault(); last?.focus(); }
			else if (!event.shiftKey && (document.activeElement === last || !root.contains(document.activeElement))) { event.preventDefault(); first?.focus(); }
			return;
		}
		if (!playing()) return;
		if (event.target instanceof HTMLInputElement) return;
		const action = keyboardAction(event.code); if (!action) return;
		event.preventDefault();
		if (action === 'indicator-info') { if (!event.repeat) toggleIndicatorInfo(); return; }
		if (event.repeat && !keys.has(event.code)) return;
		keys.add(event.code); if (!event.repeat) pending.add(action);
	}, listenerOptions);
	window.addEventListener('keyup', function (event) { const action = keyboardAction(event.code); if (action) keys.delete(event.code); }, listenerOptions);
	let menuPointer: { id: number; device: 'touch' | 'keyboard'; control: Element } | undefined;
	const finishMenuPointer = function () {
		if (!menuPointer) return;
		const { device } = menuPointer;
		menuPointer = undefined;
		setInputMode(device);
	};
	// A chart drag or pinch can start on a marker but will not finish as a click.
	container.addEventListener('chartgesture', finishMenuPointer, listenerOptions);
	container.addEventListener('pointerdown', function (event) {
		if (event.isTrusted) unlockSound();
		// The battlefield picks the displayed scene before a touch reveals its dock.
		if (event.target === canvas && event.pointerType === 'touch') return;
		if (event.target === canvas && playing()) { useCombatPointer(); return; }
		const target = event.target instanceof Element ? event.target : undefined;
		const device = event.pointerType === 'touch' || target?.closest('#touch, #touch-zoom') && !target.closest('#touch-nearest, #touch-next') ? 'touch' : 'keyboard';
		const control = target?.closest('button, input, select, a, label');
		menuPointer = undefined;
		// Changing the couch layout between down and up can move a different row
		// under the pointer. Let a tap finish against the layout the player saw.
		if (device !== inputMode && control && (menu() || control === ui.bayContinue) && event.button === 0) {
			menuPointer = { id: event.pointerId, device, control }; return;
		}
		setInputMode(device);
	}, { ...listenerOptions, capture: true });
	container.addEventListener('click', function (event) {
		if (event.isTrusted && event.detail > 0) finishMenuPointer();
	}, listenerOptions);
	window.addEventListener('pointercancel', function (event) { if (menuPointer?.id === event.pointerId) finishMenuPointer(); }, listenerOptions);
	window.addEventListener('pointerup', function (event) {
		if (menuPointer?.id === event.pointerId && (!(event.target instanceof Node) || !menuPointer.control.contains(event.target))) finishMenuPointer();
	}, listenerOptions);
	container.addEventListener('click', function (event) {
		const button = event.target instanceof Element ? event.target.closest('button') : null;
		const root = menu();
		if (!button || !root) return;
		// Some touch browsers activate a button without giving it focus.
		if (event.detail > 0 && root.contains(button) && document.activeElement !== button) button.focus({ preventScroll: true });
		audio.cue(button.matches('#close-settings, #close-handbook, #confirm-cancel') ? 'back' : 'confirm');
	}, { ...listenerOptions, capture: true });
	let reopenCompanyOnBack = false;
	window.addEventListener('pagehide', function (event) {
		reopenCompanyOnBack = event.persisted && companies.openForPlay && campaignSaved;
		if (!event.persisted || reopenCompanyOnBack) companies.close();
	}, listenerOptions);
	window.addEventListener('pageshow', function (event) {
		if (!event.persisted) return;
		if (reopenCompanyOnBack) window.location.reload();
		else if (companies.openForPlay && campaign.deployed && !campaignConflict) toTitle();
	}, listenerOptions);
	window.addEventListener('blur', function () { focused = false; padInput.suspend(); resetInput(); setPaused(true); }, listenerOptions);
	window.addEventListener('focus', function () { focused = true; padInput.suspend(); }, listenerOptions);
	document.addEventListener('visibilitychange', function () { padInput.suspend(); if (document.hidden) { silenceAudio(); resetInput(); setPaused(true); } }, listenerOptions);
	canvas.addEventListener('webglcontextlost', function (event) {
		event.preventDefault(); contextLost = true; padInput.suspend(); resetInput(); setPaused(true);
		const error = element('error'); error.textContent = 'Graphics interrupted. Waiting for recovery…'; error.hidden = false;
	}, listenerOptions);
	canvas.addEventListener('webglcontextrestored', function () { contextLost = false; presentation.resetTerrainBake(); padInput.suspend(); element('error').hidden = true; previous = 0; }, listenerOptions);
	const updatePointer = function (event: PointerEvent) {
		if (!playing()) return;
		const rect = canvas.getBoundingClientRect(); const point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
		if (event.pointerType === 'touch') {
			// A browser may deliver the touch to the canvas when the marker has
			// just moved. Still use the actual box, before picking a new aim.
			if (event.type === 'pointerdown' && aimMode === 'touch' && !facingMarker.hidden) {
				const box = facingMarker.getBoundingClientRect();
				if (event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom) {
					clearTouchFacing();
					return;
				}
			}
			// Pick the scene the player actually tapped before revealing the dock
			// changes its viewport. Carry world position/identity across takeover.
			const contacts = event.type === 'pointerdown' ? touchContacts() : undefined;
			const ground = presentation.toGround(point);
			const revealingDock = !container.classList.contains('touch-enabled');
			setInputMode('touch'); aimMode = 'touch'; pointer = undefined;
			if (revealingDock) { const next = canvas.getBoundingClientRect(); refreshHudObstructions(); presentation.resize(state, next.width, next.height); }
			if (contacts) {
				clearTouchFacing();
				if (touchTargeting.select(point, contacts) === 'ground' && ground) {
					touchAimPointer = event.pointerId;
					touchFacing.select(ground, state.player, Boolean(mortarProfile(state.frame)));
				}
			} else if (touchAimPointer === event.pointerId && ground) touchFacing.select(ground, state.player, Boolean(mortarProfile(state.frame)));
			return;
		}
		useCombatPointer();
		const field = canvas.getBoundingClientRect();
		pointer = { x: event.clientX - field.left, y: event.clientY - field.top }; aimMode = 'pointer';
	};
	canvas.addEventListener('pointermove', updatePointer, listenerOptions);
	canvas.addEventListener('pointerleave', function (event) {
		if (event.pointerType !== 'touch' && aimMode === 'pointer') pointer = undefined;
	}, listenerOptions);
	for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) canvas.addEventListener(type, function (event) {
		if (touchAimPointer === event.pointerId) touchAimPointer = undefined;
	}, listenerOptions);
	canvas.addEventListener('wheel', function (event) {
		if (!playing() || event.ctrlKey || event.metaKey) return;
		event.preventDefault(); presentation.zoomWithWheel(event); useCombatPointer();
	}, { ...listenerOptions, passive: false });
	container.addEventListener('wheel', function (event) {
		if (inputMode === 'gamepad' && event.target instanceof Element && event.target.closest('.territory-viewport')) setInputMode('keyboard');
	}, { ...listenerOptions, passive: true });
	// Keep native long-press menus, selection, and dragging off the game UI.
	for (const type of ['contextmenu', 'selectstart', 'dragstart']) {
		container.addEventListener(type, function (event) {
			if (event.target instanceof Element && event.target.closest('input, textarea, [contenteditable="true"]')) return;
			event.preventDefault();
		}, listenerOptions);
	}
	canvas.addEventListener('auxclick', function (event) { event.preventDefault(); }, listenerOptions);
	canvas.addEventListener('pointerdown', function (event) {
		if (!playing()) return;
		updatePointer(event);
		canvas.focus({ preventScroll: true });
		if (event.pointerType === 'touch') { event.preventDefault(); canvas.setPointerCapture(event.pointerId); }
	}, listenerOptions);
	// Pointerdown only fires for the first mouse button in a chord. Mouse events
	// report every press/release, so all four groups remain independent.
	canvas.addEventListener('mousedown', function (event) {
		const binding = keyboardAction(`Mouse${event.button}`);
		if (!binding || !playing()) return;
		event.preventDefault();
		if (binding === 'indicator-info') { consumedMouseButtons.add(event.button); toggleIndicatorInfo(); return; }
		mouseButtons.add(event.button); consumedMouseButtons.add(event.button); pending.add(binding);
	}, listenerOptions);
	window.addEventListener('mouseup', function (event) {
		// Chromium handles side-button history on mouseup, before auxclick.
		if (consumedMouseButtons.has(event.button) || event.target === canvas) event.preventDefault();
		mouseButtons.delete(event.button); consumedMouseButtons.delete(event.button);
	}, listenerOptions);
	const release = function (event: PointerEvent) { const action = held.get(event.pointerId); held.delete(event.pointerId); if (event.type === 'pointercancel') { mouseButtons.clear(); if (action) pending.delete(action); } };
	window.addEventListener('pointerup', release, listenerOptions); window.addEventListener('pointercancel', release, listenerOptions);
	for (const button of container.querySelectorAll<HTMLButtonElement>('[data-control]')) {
		const action = button.dataset['control']; if (!action) continue;
		const trigger = GROUPS[weaponButtons.indexOf(button)];
		const armTouch = function () {
			if (trigger === undefined || !container.classList.contains('touch-enabled')) return false;
			if (armedTouchTriggers.has(trigger)) armedTouchTriggers.delete(trigger); else armedTouchTriggers.add(trigger);
			lastHud = 0;
			return true;
		};
		button.addEventListener('pointerdown', function (event) {
			if (!playing() || event.button !== 0) return;
			event.preventDefault();
			if (armTouch()) return;
			button.setPointerCapture(event.pointerId); held.set(event.pointerId, action); pending.add(action);
		}, listenerOptions);
		button.addEventListener('click', function (event) {
			if (event.detail !== 0 || !playing() || armTouch()) return;
			pending.add(action); canvas.focus({ preventScroll: true });
		}, listenerOptions);
		button.addEventListener('lostpointercapture', release, listenerOptions);
	}
	const keysForPrompt = function (action: Action) {
		const bindings = profile.settings.keyboard[action].filter(function (code) { return keyboardAction(code) === action; });
		const mouse = bindings.find(function (code) { return code.startsWith('Mouse'); });
		const key = bindings.find(function (code) { return code.startsWith('Digit'); }) ?? bindings.find(function (code) { return !code.startsWith('Mouse'); });
		return [key, mouse].filter(function (code) { return code !== undefined; });
	};
	const combatPrompt = function (action: Action & keyof ControllerBindings) {
		return inputMode === 'gamepad' ? renderControllerButton(controllerFamily, combatBindings()[action], gameplayGlyphs()) : renderKeyboardBindings(keysForPrompt(action));
	};
	let shownWarzoneKills: WarzoneKills | undefined;
	const updateHud = function () {
		const p = state.player;
		const touchLayout = container.classList.contains('touch-enabled');
		container.classList.toggle('acceptance-test', bayLesson?.mode === 'acceptance');
		touchDecay.hidden = touchTank();
		touchHeadlights.hidden = !touchLayout || state.mission?.map.timeOfDay !== 'night' || !playing() || p.hp <= 0;
		touchHeadlights.toggleAttribute('disabled', p.overheated);
		touchHeadlights.setAttribute('aria-pressed', String(p.headlightsOn && !p.overheated));
		setHudText(touchHeadlightsState, p.headlightsOn && !p.overheated ? 'ON' : 'OFF');
		syncFireGroups();
		const showRelay = !training && (!state.mission || state.mission.contract.kind === 'defend');
		const pickup = sortieEnding?.owner === state && sortieEnding.kind === 'pickup' ? sortieEnding : undefined;
		container.classList.toggle('pickup-active', pickup !== undefined);
		const drill = training && training.stage !== 'range' ? training.stage : undefined;
		const drillSlot = trainingFireSlot(drill);
		const practice = training?.stage === 'range';
		if (training) container.dataset['trainingStage'] = training.stage;
		else delete container.dataset['trainingStage'];
		const prompts = escapePrompts();
		const drillCopy = drill ? trainingCopy(drill, inputMode === 'gamepad', prompts) : undefined;
		const bayPractice = bayLesson?.practice(state, inputMode);
		const bayHeatDrill = isBayHeatStage(bayLesson?.stage);
		const sprinting = playing() && Boolean(p.sprinting) && !p.overheated;
		const contact = p.targetId === undefined ? undefined : playerCombatTargets(state, true).find(function (target) { return target.id === p.targetId; });
		const closeMissileTarget = contact !== undefined && insideMissileMinimumRange(distance(p, contact.body));
		const armedSlots = new Set([...armedTouchTriggers].flatMap(fireGroups.members));
		const armedMounts = fireGroups.rows.filter(function (row) { return armedSlots.has(row.slot) && usableMount(row.mount); });
		const touchMountReady = touchLayout && armedMounts.some(function (row) { return !closeMissileTarget || row.weapon.kind !== 'missile'; });
		const task = bayLesson ? bayPrompt(bayLesson.stage, prompts, bayPractice, {
			overheated: p.overheated, sprinting, sprintArmed: sprint.requested,
			overheatSeen: bayLesson.overheatSeen, tanksRemaining: bayTanksRemaining(state), touchMountReady, testedCannons: bayLesson.testedCannons,
		}, bayLesson.mode) : combatTask(state, {
			pickupTime: pickup?.elapsed, escapeGuide: escape ? escapeMessage(state.time, prompts, meridianOpening(), state.player) : undefined,
			drill: drillCopy, practice,
		});
		const escapeRadio = escape && !bayLesson && meridianOpening() && storySpeaker(task.detail);
		const transmission = escapeRadio ? task.detail : meridianRadio(state);
		if (transmission && radio.dataset['line'] !== transmission) {
			const speaker = storySpeaker(transmission);
			renderContact(radio, speaker, transmission.slice(speaker ? speaker.length + 3 : 0));
			radio.dataset['line'] = transmission;
		}
		radio.hidden = !transmission;
		setHudText(ui.phase, task.title);
		const rivalCue = duelCue(state, inputMode);
		setHudText(ui.status, escapeRadio ? 'Head southeast to the green beacon.' : drill && inputMode === 'touch' ? touchDrillCue[drill] : rivalCue ? `${task.detail} · ${rivalCue}` : task.detail);
		if (bayHoldProgress) {
			const progress = bayPractice?.direction?.progress ?? bayLesson?.holdProgress;
			bayHoldProgress.hidden = progress === undefined || !playing();
			bayHoldProgress.value = progress ?? 0;
		}
		ui.bayContinue.hidden = !bayPractice?.canContinue || !playing();
		const continuePrompt = ui.bayContinue.querySelector<HTMLElement>('.combat-prompt');
		if (continuePrompt && !ui.bayContinue.hidden) render(inputMode === 'touch' ? nothing : renderGlyph(promptDevice(), 'confirm', true, steamPrompts()?.glyphs), continuePrompt);
		const extraKills = state.mission?.stage === 'extract' ? state.mission.warzone?.extraKills : undefined;
		if (extraKills !== shownWarzoneKills) {
			shownWarzoneKills = extraKills;
			ui.warzoneTally.hidden = !extraKills;
			render(extraKills ? html`<strong>Bonus ${warzoneBonus(extraKills).toLocaleString()} CR</strong>${warzoneBreakdown(extraKills).map(function (line) { return html`<span>${line}</span>`; })}` : null, ui.warzoneTally);
		}
		const target = drill || bayLesson || pickup ? undefined : contact;
		const solutions = target || aimMode === 'pointer' || state.mission?.contract.duel ? playerFiringSolution(state, p.targetId, aim) : [];
		ui.scope.hidden = !target;
		render(target ? targetReadout(state, target, touchLayout ? 'STOP' : combatPrompt('stop'), solutions) : nothing, ui.scope);
		render(armorGauge(p.armor, state.time), ui.armor);
		setHudText(ui.stripHull, `${Math.max(0, Math.ceil(p.hp))}%`);
		ui.stripHullFill.style.width = `${Math.max(0, p.hp)}%`;
		setHudText(ui.stripHeat, `${Math.ceil(p.heat)}%`);
		ui.stripHeatFill.style.width = `${p.heat}%`;
		ui.stripHeatFill.style.background = p.heat > 80 ? 'var(--danger)' : 'var(--amber)';
		const backing = p.arcadeBacking || p.throttle < 0;
		setHudText(ui.stripDrive, p.overheated ? 'OFFLINE' : `${Math.abs(p.throttle) < 0.005 ? 'N' : backing ? 'REV' : 'FWD'} ${Math.round(Math.abs(p.throttle) * 100)}%`);
		ui.stripRelay.hidden = !showRelay;
		if (showRelay) setHudText(ui.stripRelay, `Relay ${Math.max(0, Math.ceil(state.relay))}%`);
		const boost = pickup ? undefined : duelBoost(state);
		boostPanel.hidden = !boost || touchLayout;
		touchDash.hidden = !boost;
		if (boost) {
			const recovery = (p.boostReadyAt ?? 0) - state.time;
			const lock = p.heat + boost.heat >= HEAT_LOCK && !(rigStats(p.build).coolant && state.coolantCharges);
			const status = p.overheated ? 'OFFLINE' : boosting(p, state.time) ? 'ACTIVE' : recovery > 0 ? recovery.toFixed(1) + 's' : lock ? 'WILL SHUT DOWN' : Math.abs(p.speed) < .5 ? 'STEER' : 'READY';
			const glyphs = gameplayGlyphs();
			const dashIndex = combatBindings().dash;
			const key = inputMode !== 'gamepad' ? keysForPrompt('dash').map(keyLabel).join(' / ').toUpperCase() || 'UNBOUND' : glyphs ? glyphs[dashIndex]?.label ?? 'UNBOUND'
				: controllerButtonLabel(controllerFamily, dashIndex);
			setHudText(boostStatus, `DASH +${boost.heat}% HEAT · ${status} · ${key}`);
			boostPanel.toggleAttribute('data-hot', p.overheated || lock);
			touchDash.toggleAttribute('disabled', p.overheated || recovery > 0);
			touchDash.toggleAttribute('data-hot', p.overheated || lock);
			setHudText(dashStatus, status === 'READY' ? `+${boost.heat}%` : status === 'WILL SHUT DOWN' ? 'HOT!' : status);
		}
		const sprintStatus = p.overheated ? 'LOCK' : sprinting ? 'ACTIVE' : sprint.requested ? 'ARMED' : 'OFF';
		const sprintArmed = !touchLayout && sprintStatus === 'ARMED';
		setHudText(ui.stripDriveLabel, p.armor?.front === 0 ? 'Drive −30%' : arcadeThrottle.decay ? sprintArmed ? 'Sprint armed' : 'Drive' : sprintArmed ? 'Decay off · Sprint armed' : 'Decay off');
		touchSprint.setAttribute('aria-pressed', String(sprint.requested));
		touchSprint.toggleAttribute('disabled', p.overheated || bayLesson?.canSprint === false);
		const touchSprintStatus = touchSprint.querySelector('small');
		if (touchSprintStatus) setHudText(touchSprintStatus, sprintStatus);
		container.classList.toggle('reactor-locked', p.overheated);
		container.classList.toggle('hull-critical', p.hp < 30);
		const hardpoints = getHardpoints(state.frame);
		let missileRangeWarning = false;
		for (const index of GROUPS) {
			const button = weaponButtons[index];
			if (!button) continue;
			const binding = FIRE_BINDINGS[index];
			const group = fireGroups.group(index);
			const members = fireGroups.assigned(index);
			// A broken or dry member must not mask the guns still in action.
			const ready = members.filter(function (row) { return usableMount(row.mount); });
			const row = ready.find(function ({ mount }) { return mount.firing || (firePulses.get(mount) ?? 0) > state.time; })
				?? ready.find(function ({ slot, mount }) { return !mount.cooldown && !solutionWarning(solutions.find(function (s) { return s.slot === slot; }), touchLayout); })
				?? ready[0] ?? members[0];
			button.hidden = !row;
			if (!row) { button.disabled = true; continue; }
			const { slot, mount, weapon } = row;
			const mortar = mortarProfile(state.frame, slot);
			const armed = touchLayout && armedTouchTriggers.has(index);
			button.classList.toggle('armed', armed);
			button.setAttribute('aria-pressed', String(armed));
			const multiple = members.length > 1;
			const badge = button.querySelector('.group-badge');
			if (badge) {
				const sequence = members.map(function (member) { return member.number; }).join(group.mode === 'link' ? '+' : '→');
				const mode = group.mode.toUpperCase();
				setHudText(badge, !multiple ? '' : !touchLayout ? `${mode} ${sequence}` : members.length > 5 ? `${mode} ×${members.length}` : sequence);
			}
			button.disabled = Boolean(bayLesson && !bayLesson.canFire || drill && drill !== 'combined' && slot !== drillSlot);
			const dry = !mount.offline && !usableMount(mount);
			const warning = solutionWarning(solutions.find(function (entry) { return entry.slot === slot; }), touchLayout);
			const mortarAim = mortar && ('elevation' in aim ? aim : contact?.body ?? aim);
			const mortarStatus = mortarAim ? artilleryAimStatus(state, mortarAim) : undefined;
			const laserElapsed = mount.laserElapsed ?? 0;
			const charge = p.charges?.find(function (entry) { return entry.slot === slot; });
			const charging = Boolean(charge) || laserElapsed > 0 && laserElapsed < LASER_CHARGE_SECONDS;
			const trigger = active(binding.action) || currentPad?.fire[index] || armed && active('touch-fire');
			const tooClose = closeMissileTarget && weapon.kind === 'missile' && !dry && !button.disabled;
			if (trigger && closeMissileTarget && !button.disabled && ready.some(function (member) { return member.weapon.kind === 'missile'; })) missileRangeWarning = true;
			const reloading = reloadingBelt(mount);
			const belt = weapon.kind === 'bullet' ? Math.min(mount.rounds, BELT_SIZE - (mount.beltSpent ?? 0)) : undefined;
			const firing = !charging && !reloading && !mount.offline && !warning && !dry && !tooClose && !button.disabled && !p.overheated && !sprinting && playing() && Boolean(mount.firing || (firePulses.get(mount) ?? 0) > state.time || !multiple && weapon.kind !== 'laser' && trigger);
			button.classList.toggle('empty', dry); button.classList.toggle('firing', firing); button.classList.toggle('locked', p.overheated || sprinting || Boolean(mount.offline));
			const mapped = touchLayout ? '' : ` ${profile.settings.keyboard[binding.action].filter(function (code) { return keyboardAction(code) === binding.action; }).map(keyLabel).join(' / ') || 'Unbound'}, controller ${controllerButtonLabel(controllerFamily, profile.settings.controller[binding.action])}.`;
			const description = members.map(function (member) {
				const socket = hardpoints[member.slot];
				const mortar = mortarProfile(state.frame, member.slot);
				const family = mortar ? `ARTILLERY · ${HARROW_MIN_RANGE}–${HARROW_MAX_RANGE} M` : socket && WEAPON_FAMILY_LABELS[socket.family];
				const range = member.weapon.kind === 'missile' ? ` · ${MISSILE_MIN_RANGE}–${member.weapon.range} M` : '';
				const ammo = member.weapon.ammunition ? ` · ${member.mount.rounds} rounds` : '';
				return `${member.number} · ${member.name} T${member.weapon.tier} · ${socket?.name} · ${family}${range}${ammo}${member.mount.offline ? ' · OFFLINE' : ''}`;
			}).join('\n');
			button.title = `Group ${index + 1}${multiple ? ' · ' + group.mode.toUpperCase() : ''}\n${description}`;
			button.setAttribute('aria-label', `${touchLayout ? 'Arm' : 'Fire'} ${button.title}${mapped}`);
			const same = members.every(function (member) { return member.name === row.name; });
			const model = touchLayout ? mortar ? 'MORTAR' : compactWeaponName(weapon) : row.name;
			const showCount = multiple && (!touchLayout || model.length <= 4);
			const name = !same ? 'MIXED' : showCount ? `${members.length}×${model}` : touchLayout ? model : `${row.name} · T${weapon.tier}`;
			const title = button.querySelector('b');
			if (title) {
				setHudText(title, touchLayout ? `${index + 1}·${name}` : `${index + 1} · ${name}`);
				title.classList.toggle('compact', touchLayout && name.length >= 7);
			}
			const prompt = button.querySelector<HTMLElement>('.weapon-prompt');
			if (prompt) render(touchLayout || button.disabled ? '' : combatPrompt(binding.action), prompt);
			const rounds = members.reduce(function (total, member) { return total + member.mount.rounds; }, 0);
			const ammunitionLabel = same ? weapon.ammunition ? `${rounds}${touchLayout ? '' : ' RDS'}` : 'ENERGY' : `${ready.length}/${members.length} ONLINE`;
			const ammunition = button.querySelector('.weapon-ammo'); if (ammunition) setHudText(ammunition, touchLayout && !multiple ? `${ammunitionLabel} T${weapon.tier}` : ammunitionLabel);
			const status = button.disabled ? 'DRILL LOCK' : mount.offline ? `OFF ${Math.ceil(mount.cooldown)}s` : dry ? 'NO AMMO' : reloading ? `RELOAD ${mount.cooldown.toFixed(1)}s` : p.overheated ? 'SHUTDOWN' : sprinting ? (touchLayout ? 'SPRINT' : 'SPRINT LOCK') : tooClose ? 'TOO CLOSE' : warning ? warning : charging ? 'CHARGING' : mortarStatus ?? (belt !== undefined ? `BELT ${belt}` : mount.cooldown > 0 ? `CD ${mount.cooldown.toFixed(1)}s` : firing ? 'FIRING' : 'READY');
			button.dataset['resourceState'] = dry ? 'dry' : p.overheated || sprinting || mount.offline ? 'heat' : warning || tooClose ? 'range' : mount.cooldown > 0 ? 'cooldown' : 'ready';
			const label = button.querySelector('em'); if (label) setHudText(label, status);
			const progress = mount.offline ? 0 : reloading ? 1 - mount.cooldown * rigStats(p.build).fireRate / BELT_RELOAD : belt !== undefined ? belt / BELT_SIZE : charge ? chargeProgress(charge, state.time) : charging ? laserElapsed / LASER_CHARGE_SECONDS : Math.max(0, 1 - mount.cooldown * rigStats(p.build).fireRate / Math.max(.01, mountInterval(state.frame, slot, weapon)));
			const fill = button.querySelector('i'); if (fill) fill.style.width = `${progress * 100}%`;
			button.style.setProperty('--weapon-color', weapon.color);
		}
		const emergency = rigStats(p.build).coolant;
		const coolantLocked = p.overheated || state.coolantCharges <= 0 || Boolean(drill && drill !== 'coolant');
		element('coolant').toggleAttribute('disabled', coolantLocked);
		element('touch-coolant').toggleAttribute('disabled', coolantLocked);
		setHudText(element('touch-coolant-value'), emergency && state.coolantCharges ? 'AUTO' : p.build && !emergency ? 'NO KIT' : `${state.coolantCharges} LEFT`);
		const touchFiring = touchMountReady && active('touch-fire') && !p.overheated && !sprinting;
		touchFireButton.classList.toggle('firing', touchFiring);
		touchFireButton.toggleAttribute('disabled', p.overheated || sprinting || !GROUPS.some(function (index) {
			const button = weaponButtons[index];
			return armedTouchTriggers.has(index) && button && !button.hidden && !button.disabled && fireGroups.assigned(index).some(function (row) { return usableMount(row.mount); });
		}));
		setHudText(element('touch-fire-status'), p.overheated || sprinting || bayLesson && !bayLesson.canFire ? 'LOCKED' : 'HOLD');
		setHudText(ui.coolant, emergency && state.coolantCharges ? 'AUTO' : p.build && !emergency ? '—' : `×${state.coolantCharges}`);
		element('open-squad-orders').hidden = !canIssueSquadOrders();
		const occupied = Object.values(combatBindings());
		for (const [button, node] of [[DPAD_UP, radarShortcut], [VIEW_BUTTON, ordersShortcut]] as const) {
			render(inputMode === 'gamepad' && !touchLayout && !occupied.includes(button) ? renderControllerButton(controllerFamily, button, gameplayGlyphs()) : nothing, node);
		}
		setHudText(ui.message, !playing() ? '' : inputMode === 'gamepad' && currentPad?.connected && !currentPad.ready ? 'RELEASE CONTROLLER INPUTS TO ARM CONTROLS'
			: p.overheated && !bayHeatDrill ? `SHUTDOWN / RESTART AT ${HEAT_RECOVERY}%` : breachWarning(state) || (showRelay && state.relay < 30 ? 'RELAY INTEGRITY CRITICAL'
				: sprinting && !bayHeatDrill ? 'SPRINT ACTIVE / WEAPONS OFFLINE' : missileRangeWarning ? rivalCue.toUpperCase() || `MISSILE TARGET TOO CLOSE / ${MISSILE_MIN_RANGE} M MIN` : !drill && !escape && state.time < messageUntil ? message : ''));
		const coolantPrompt = element('coolant').querySelector<HTMLElement>('.combat-prompt');
		if (coolantPrompt) render(touchLayout || coolantLocked ? nothing : combatPrompt('coolant'), coolantPrompt);
		updateRadar();
		refreshHudObstructions();
		const audioState = audio.status(); const needsGesture = audioState === 'locked' || audioState === 'pending';
		const soundState = audioState === 'unavailable' ? 'UNAVAILABLE' : needsGesture ? 'ENABLE SOUND' : muted ? 'SOUND OFF' : 'SOUND ON';
		if (lastSoundState !== soundState) { lastSoundState = soundState; ui.sound.textContent = soundState; ui.sound.setAttribute('aria-label', needsGesture ? 'Click to enable audio' : audioState === 'unavailable' ? 'Retry audio' : muted ? 'Unmute sound' : 'Mute sound'); ui.sound.setAttribute('aria-pressed', String(muted)); }
		const audioStatus = needsGesture && inputMode === 'gamepad' ? 'Audio needs a click or key press in this browser.' : audioState === 'unavailable' ? 'Audio device unavailable. Click or press a key to retry.' : '';
		if (element('audio-status').textContent !== audioStatus) element('audio-status').textContent = audioStatus;
	};
	const audioFrame = function (now: number) {
		const combat = playing();
		const finishing = sortieEnding?.owner === state && battlefieldActive();
		const result = finishing || navigation.screen === 'result' || navigation.screen === 'situation-result';
		const launching = navigation.screen === 'launch';
		const jumping = navigation.screen === 'jump' && jumpArrival !== undefined && !navigation.transitioning && !navigation.auxiliary;
		const briefing = usesMenuScore(navigation.screen);
		const audibleMenu = (launching && !navigation.transitioning && !navigation.auxiliary) || briefing || (result && (finishing || now < terminalUntil + 30000));
		const narrating = navigation.screen === 'intro' && !narrativeWaiting && !navigation.transitioning && !navigation.auxiliary;
		const jogging = narrating && (narrativePart === 'before' && [1, 2].includes(introDialogue.frame().index)
			|| narrativePart === 'cold' && introDialogue.frame().index === 1);
		return { speed: combat ? state.player.speed : 0, laser: combat && !!state.beam, heat: state.player.heat,
			...(combat || finishing ? { combatZoom: presentation.getZoom() } : {}),
			theme: escape && !bayLesson ? 'pursuit' as const : 'standard' as const,
			alarm: combat && escape && !bayLesson,
			extracting: state.mission?.stage === 'extract',
			jumpTime: jumping && cinematicStartedAt !== undefined ? cinematicTimeNow() : undefined,
			launchTime: launching && cinematicStartedAt !== undefined ? cinematicTimeNow() : undefined,
			...(jogging ? {
				jogTime: introDialogue.elapsed - introDialogue.duration(0, 1),
				jogDuration: introDialogue.duration(1, narrativePart === 'cold' ? 2 : 3) - 0.05,
			} : {}),
			hatchTime: narrating && narrativePart === 'after' ? introDialogue.elapsed : undefined,
			active: !contextLost && focused && !document.hidden && !campaignConflict && (combat || audibleMenu), uiActive: !contextLost && focused && !document.hidden,
			phase: launching ? 'launch' as const : briefing ? 'briefing' as const : result ? 'result' as const : 'combat' as const,
			intensity: bayLesson ? 0 : Math.min(1, state.enemies.length / 5 + (state.wave - 1) * 0.08), danger: Math.max(0, 1 - Math.min(state.player.hp, state.relay) / 50),
			// Crew dispatch and saved reports need the settled result, even without a live battlefield.
			victory: navigation.screen === 'result' ? campaign.lastResult?.won === true : state.outcome === 'won' };
	};
	let frameTime = 0;
	let makeInput = function (): GroupControls { return { drive: 0, stop: false, turn: 0, aim, fire: [false, false, false, false], coolant: false }; };
	world.addSystem('orbital-jump').inScreens(['jump']).inPhase('render').setProcess(function () {
		if (!jumpArrival || navigation.transitioning || !focused || document.hidden || contextLost || campaignConflict) return;
		const elapsed = cinematicTimeNow();
		if (elapsed >= JUMP_DURATION) {
			// The company screen attaches its own entities. Leave this screen-scoped
			// system before navigating so the jump's cleanup cannot remove them.
			queueMicrotask(function () { finishJump(true); }); return;
		}
		if (elapsed < JUMP_BRIDGE_CUT) {
			jumpArrival.departure?.render(elapsed);
			// Give the first draw (including shader compilation) its full opening hold.
			cinematicStartedAt ??= performance.now() - elapsed * 1000;
			return;
		}
		if (jumpArrival.departure) {
			jumpArrival.departure.dispose();
			delete jumpArrival.departure;
			jumpPanel.dataset['jumpView'] = 'bridge';
			syncScreen(false);
		}
		if (jumpPanel.dataset['jumpView'] === 'bridge' && elapsed >= JUMP_ORBIT_START) {
			jumpPanel.dataset['jumpView'] = 'arrival';
			element('jump-location').textContent = getPlanet(campaign.planetId).name;
			element('jump-copy').textContent = `ARRIVAL ORBIT · DAY ${campaign.day}`;
		}
		const frame = bridgeJumpFrame(elapsed), showStations = !jumpArrival.transmission && shipId === 'wayfarer';
		commandDeck.drawJump(frame, frameTime, showStations);
		jumpPanel.style.setProperty('--jump-caption', String(showStations ? 1 - frame.stations : 1));
		cinematicStartedAt ??= performance.now() - elapsed * 1000;
	});
	world.addSystem('mission-launch').inScreens(['launch']).inPhase('preUpdate').setProcess(function () {
		if (navigation.transitioning || !focused || document.hidden || contextLost || campaignConflict) return;
		if (cinematicStartedAt === undefined) {
			// Schedule launch effects against the cinematic clock before drawing the first shot.
			cinematicStartedAt = performance.now() - cinematicElapsed * 1000;
			audio.update(audioFrame(frameTime));
		}
		const elapsed = cinematicTimeNow();
		const dockHeight = portrait.matches && container.classList.contains('touch-enabled') ? touchDock.offsetHeight : 0;
		presentation.setLaunchTime(launchSceneTime(elapsed), dockHeight);
		if (elapsed >= LAUNCH_DURATION) finishLaunch();
	});
	const updateDialogue = function (dt: number, advance = false) {
		if (navigation.transitioning || !focused || document.hidden || contextLost || campaignConflict) return;
		const sequence = currentDialogue();
		const intro = navigation.auxiliary !== 'dialogue';
		if (!sequence || intro && narrativeWaiting) return;
		const previous = sequence.frame().index;
		const { view, revealed } = sequence.update(dt, advance);
		if (previous !== view.index && isAmbush(sequence.lines[view.index] ?? '')) audio.ambush();
		renderDialogue(view, intro, sequence.lines[view.index]);
		if (revealed) { audio.update(audioFrame(frameTime)); audio.typeText(revealed); }
		if (!view.done) return;
		if (!intro && fieldDialogue) {
			const { onComplete } = fieldDialogue;
			fieldDialogue = undefined;
			onComplete();
		} else if (narrativePart === 'before' || narrativePart === 'incident') transition(navigation.setScreen('rig-bay'));
		else if (narrativePart === 'cold' || narrativePart === 'after') startEscape(!bayCleared);
		else if (campaign.meridian?.scene) {
			const { scene, ...meridian } = campaign.meridian;
			const name = companyName.value.replace(/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/gu, '').trim();
			if (!replaceCampaign({ ...campaign, meridian, ...(scene === 'home' && name ? { companyName: name } : {}) })) return;
			if (scene === 'rescue') navigateShip('pilots', 'recruitment');
			else if (scene === 'epilogue') {
				destination = 'cinder'; selectedContract = undefined;
				navigateShip('starmap', 'route', true);
			} else if (scene === 'home') toShip();
			else toTransmission();
		}
	};
	listen('intro-advance', function () { updateDialogue(0, true); });
	world.addSystem('dialogue').inScreens(['intro', 'dialogue']).inPhase('preUpdate').setProcess(function ({ dt }) { updateDialogue(dt); });
	world.addSystem('browser-input').inPhase('preUpdate').setProcess(function ({ dt }) {
		const now = frameTime;
		const revisionAtFrame = screenRevision;
		stepEscapeFade(dt);
		const rect = canvas.getBoundingClientRect(); const width = rect.width; const height = rect.height;
		presentation.resize(state, width, height);
		let pads: readonly (Gamepad | null)[] = [];
		let pollFailed = false;
		try { pads = navigator.getGamepads?.() ?? []; } catch { pollFailed = true; /* Embedding policy can restrict gamepad access. */ }
		const inputActive = focused && !document.hidden && !contextLost;
		if (!inputActive) padInput.suspend();
		const mapRoot = menu();
		const mapActive = mapRoot?.matches('#starmap[data-view="route"]');
		const steamPads = window.heavyRigDesktop?.steamInput?.snapshot(playing() ? 'gameplay' : 'menu');
		const allPads: readonly (GamepadSnapshot | null)[] = steamPads?.length ? [...pads, ...steamPads] : pads;
		const pad = padInput.read(allPads, now, profile.settings.controller, !mapActive);
		const steamChanged = currentPad?.steamInput?.glyphKey !== pad.steamInput?.glyphKey || currentPad?.steamInput?.context !== pad.steamInput?.context;
		const rotateAim = (bayLesson?.torso(profile.settings.torsoAim) ?? profile.settings.torsoAim) === 'rotate';
		currentPad = pad;
		updateFullscreenShortcut(container.classList.contains('touch-enabled') && hasTouch(), allPads.some(function (candidate) { return Boolean(candidate?.connected); }));
		if (pad.lost) { controllerLost = true; setInputMode(primaryPointer.matches ? 'touch' : 'keyboard'); setPaused(true); }
		feedback.update(pads.find(function (candidate) { return candidate?.index === pad.index; }) ?? undefined, playing() && profile.settings.vibration && inputMode === 'gamepad');
		if (pad.claimed) {
			controllerLost = false;
			if (pad.tookOver) { sprint.cancel(); arcadeThrottle.reset(); lastHud = 0; }
			else audio.cue('confirm');
		}
		if (pad.promptActivity && focused && !document.hidden) {
			controllerFamily = detectControllerFamily(pad.id ?? '');
			if (pad.claimed || !pointer && aimMode === 'pointer') aimMode = 'gamepad';
			setInputMode('gamepad');
		}
		if (steamChanged && inputMode === 'gamepad') {
			render(renderGlyph(promptDevice(), 'menu', true, steamPrompts()?.glyphs), element('pause-prompt'));
			renderControllerMappings(); updateMenuHint(); lastHud = 0;
		}
		reportControllerInput?.(now, allPads, pad, {
			screen: navigation.auxiliary ?? navigation.screen, focused, hidden: document.hidden, contextLost, pollFailed,
			prompts: promptDevice(), aim: aimMode,
		});
		container.dataset['controllerState'] = pad.connected ? 'connected' : controllerLost ? 'disconnected' : pad.available ? 'available' : 'none';
		const controllerStatus = pad.connected ? 'CONTROLLER CONNECTED' : controllerLost ? 'CONTROLLER LOST · USE A CONTROLLER TO RECONNECT' : 'PRESS ANY CONTROLLER BUTTON TO CONNECT';
		if (element('controller-status').textContent !== controllerStatus) element('controller-status').textContent = controllerStatus;
		if (fieldDialogue && battlefieldActive()) { showAuxiliary('dialogue'); return; }
		if (bayBriefing && battlefieldActive()) { showAuxiliary('rig-bay-briefing'); return; }
		if (bayLesson?.choice && battlefieldActive()) { showBayPreference(bayLesson.choice); return; }
		if (pad.pause && !navigation.transitioning && focused && !document.hidden && !contextLost) {
			audio.cue('back');
			if (choicePicker.root || capture || navigation.auxiliary || menu()?.matches('.planet-popover:popover-open')) back();
			else if (canOpenGameMenu()) openGameMenu();
			else setPaused(navigation.screen === 'playing');
			return;
		}
		const root = menu();
		if (root && !navigation.transitioning && inputMode === 'gamepad' && pad.connected && screenRevision === revisionAtFrame && focused && !document.hidden && !contextLost) {
			if (pad.back) { audio.cue('back'); back(); return; }
			if (capture) return;
			if (pad.department && stepMenu(root, 'topic', pad.department)) return;
			if (pad.page && stepMenu(root, 'page', pad.page)) return;
			if (pad.help && companyNavigationReady()) { showAuxiliary('handbook'); return; }
			if (pad.discard && companyNavigationReady() && hasRefitDraft()) { discardDraft(); return; }
			const rotation = root.id === 'mechbay' ? hangarRotation : root.id === 'situation-team' && situationSetup.inspectedFrame ? teamRotation : undefined;
			const turningRig = rotation && Math.abs(pad.menuRightX) > Math.abs(pad.scroll);
			if (turningRig) rotation.turnWithStick(pad.menuRightX, dt);
			if (pad.direction) directMenu(root, pad.direction);
			else {
				if (mapActive) moveTerritoryReticle(root, pad.menuX, pad.menuY, pad.scroll, dt);
				if (pad.confirm && !(mapActive && selectTerritoryReticle(root))) {
					const current = document.activeElement;
					if (current === companyName && root.contains(companyName) && availableMenuControl(companyName)) showCompanyKeyboard();
					else if (!(current instanceof HTMLElement) || !selectMenuControl(root, current)) {
						if (root.classList.contains('workspace')) focusWorkspace(root);
						else { const first = menuControls(root)[0]; if (first) focusMenuControl(first); }
					}
				} else if (!mapActive && !turningRig && pad.scroll) scrollMenu(root, pad.scroll, dt);
			}
		}
		const combatInput = playing() && screenRevision === revisionAtFrame;
		if (combatInput && pad.dashPressed && duelBoost(state)) pending.add('dash');
		if (combatInput && pad.confirm && continueBayTrial()) return;
		if (combatInput && pad.squadOrders && openSquadOrders()) return;
		if (combatInput && pad.tacticalMap) toggleRadar();
		if (combatInput && pad.zoom) presentation.cycleZoom();
		if (combatInput && pad.indicatorInfo) toggleIndicatorInfo();
		if (combatInput && (pending.delete('headlights') || pad.headlightsPressed) && state.player.hp > 0 && !state.player.overheated) {
			state.player.headlightsOn = !state.player.headlightsOn;
			lastHud = 0;
		}
		// Apply zoom and drift before all mouse, touch and controller ground picking.
		const framing = (!escape || bayLesson) && aimMode === 'touch'
			? touchTargeting.resolveCombat(state)?.point : undefined;
		presentation.updateCamera(state, aimMode === 'pointer' ? pointer : undefined, hudObstructions, dt, framing);
		if (combatInput) {
			const arcade = inputMode === 'touch' ? !touchTank()
				: (bayLesson?.legs(profile.settings.legControls) ?? profile.settings.legControls) === 'arcade';
			const gamepadArcade = inputMode === 'gamepad' && arcade;
			if (!gamepadArcade) arcadeThrottle.reset();
			const stop = active('stop') || pad.stop;
			const padDrive = gamepadArcade ? arcadeThrottle.sample(pad, stop, pad.throttleDecayPressed) : pad;
			if (gamepadArcade && pad.throttleDecayPressed) lastHud = 0;
			const keyboardSprintPressed = pending.delete('sprint');
			const touchSprintPressed = pending.delete('touch-sprint');
			const keyboardSprintHeld = [...keys].some(function (code) { return keyboardAction(code) === 'sprint'; })
				|| [...mouseButtons].some(function (button) { return keyboardAction(`Mouse${button}`) === 'sprint'; });
			const wasRequested = sprint.requested;
			const sprintBlocked = bayLesson?.canSprint === false || state.player.overheated || stop;
			if (inputMode === 'gamepad') sprint.sample(profile.settings.controllerSprintMode, pad.sprintHeld, pad.sprintPressed, sprintBlocked);
			else if (inputMode === 'touch') sprint.sample('toggle', false, touchSprintPressed, sprintBlocked);
			else sprint.sample(profile.settings.keyboardSprintMode, keyboardSprintHeld, keyboardSprintPressed, sprintBlocked);
			if (sprint.requested !== wasRequested) lastHud = 0;
			const stickAim = rotateAim ? undefined : pad.pointDirection;
			const assistRange = coneRange(state);
			const inAssistRange = function (point: Point, assistDistance: number) {
				if (assistDistance < CONE_NEAR_RANGE) return true;
				if (!withinWeaponRange(assistDistance, assistRange)) return false;
				return isContactVisible(presentation.toScreen(point, targetElevation(point)), width, height, hudObstructions);
			};
			if (stickAim || rotateAim && pad.aimX !== 0) aimMode = 'gamepad';
			const stickOrigin = presentation.toScreen(state.player);
			const pointed = stickAim ? presentation.toGround({ x: stickOrigin.x + stickAim.x * 380, y: stickOrigin.y + stickAim.y * 380 }) : undefined;
			const ray = aimMode === 'pointer' && pointer ? presentation.reticleRay(pointer) : undefined;
			const pointerGround = ray && { x: ray.end.x, y: ray.end.y };
			const arcadeMouseAim = arcade && state !== movementFacingYard ? pointerGround : undefined;
			const canPick = pointer && isContactVisible(pointer, width, height, pointerObstructions);
			syncFireGroups();
			const movementHeading = function (x: number, y: number, length: number) {
				if (!length) return;
				const origin = presentation.toScreen(state.player);
				const point = presentation.toGround({ x: origin.x + x / length * 380, y: origin.y + y / length * 380 });
				return point && Math.atan2(point.y - state.player.y, point.x - state.player.x);
			};
			makeInput = function (): GroupControls {
				let centerTorso = false;
				let faceAim = Boolean(pointed);
				if (aimMode === 'pointer') {
					// Re-evaluate moving contacts every step, even with a stationary mouse.
					const contact = ray && canPick ? mouseAim(state, ray, inAssistRange, arcadeMouseAim !== undefined) : undefined;
					acquiredTargetId = contact?.id;
					aim = contact?.aim ?? pointerGround ?? { x: aim.x, y: aim.y };
				} else if (aimMode === 'gamepad') {
					const p = state.player;
					const direction = pointed ?? touchAimPoint(p, p.turret);
					aim = { x: direction.x, y: direction.y, controller: true };
					acquiredTargetId = coneTarget(state, inAssistRange);
				} else {
					const locked = touchTargeting.resolveCombat(state);
					acquiredTargetId = locked?.id;
					const trackedAim = locked?.point ?? touchFacing.resolve(state.player, arcade);
					centerTorso = trackedAim === undefined;
					faceAim = arcade && trackedAim !== undefined;
					if (trackedAim) aim = { x: trackedAim.x, y: trackedAim.y };
				}
				if (centerTorso) {
					acquiredTargetId = undefined;
					aim = touchAimPoint(state.player, state.player.angle);
				}
				if (active('stop') || pad.stop) touchDrive.stop();
				const touch = touchDrive.read();
				const touchFire = container.classList.contains('touch-enabled') && active('touch-fire');
				const x = Math.max(-1, Math.min(1, Number(active('right')) - Number(active('left')) + padDrive.turn + touch.turn));
				const y = Math.max(-1, Math.min(1, Number(active('back')) - Number(active('forward')) - padDrive.drive - touch.drive));
				const length = Math.hypot(x, y);
				const boost = pending.has('dash') && duelBoost(state) !== undefined;
				const heading = arcade ? movementHeading(x, y, length) : undefined;
				// Cruise can keep commanding a heading after the pilot releases the stick.
				let boostHeading: number | null = null;
				if (boost) {
					const held = touchDrive.readHeld();
					const dx = Number(active('right')) - Number(active('left')) + pad.turn + held.turn;
					const dy = Number(active('back')) - Number(active('forward')) - pad.drive - held.drive;
					boostHeading = movementHeading(dx, dy, Math.hypot(dx, dy)) ?? null;
				}
				return {
					...(arcade ? { throttleTarget: Math.min(1, length), ...(heading === undefined ? {} : { heading }) } : {}),
					...(arcadeMouseAim ? { arcadeMouseAim } : {}),
					...(state !== movementFacingYard && faceAim ? { faceAim } : {}),
					...(aimMode === 'gamepad' && !pointed ? { turretTurn: rotateAim ? pad.aimX : 0 } : {}),
					...(centerTorso ? { centerTorso } : {}),
					boost, boostHeading,
					sprint: sprint.requested, drive: -y, stop: active('stop') || pad.stop, turn: x, aim, ...(acquiredTargetId !== undefined ? { targetId: acquiredTargetId } : {}),
					fire: groupFire(function (index) {
						return active(FIRE_BINDINGS[index].action) || pad.fire[index] || touchFire && armedTouchTriggers.has(index);
					}), coolant: active('coolant') || pad.coolant,
				};
			};
			runtimeInput.sample(makeInput());
		}
		combatRuntime.setEnabled(playing() && screenRevision === revisionAtFrame);
	});
	world.addSystem('combat-feedback').setEventHandlers({
		combatStepFinished: function ({ data }) {
			audio.update(audioFrame(frameTime)); audio.play(data.events, data.weaponCues);
			feedback.play(data.events, frameTime);
		},
	});
	const sampleFootfalls = createFootfallSampler(presentation.footfall);
	let previousStage = training?.stage;
	let previousFrame = state.frame;
	let previousMissionStage = state.mission?.stage;
	let bayStep: BayStep | undefined;
	combatRuntime.setControls(function () {
		const input = fireGroups.resolve(state, runtimeInput.consume(makeInput()), playerFiringSolution);
		if (!bayLesson) {
			bayStep = undefined;
			return input;
		}
		const { turret } = state.player;
		const manualAim = inputMode === 'touch' ? touchFacing.active()
			: inputMode === 'gamepad' ? aimMode === 'gamepad' && Boolean(input.faceAim || input.turretTurn)
				: aimMode === 'pointer' && pointer !== undefined;
		bayStep = {
			time: state.time, turret, fire: input.fire, sprint: Boolean(input.sprint),
			drive: inputMode === 'touch' ? { ...touchDrive.readHeld(), stop: input.stop } : input,
			aimX: inputMode === 'gamepad' && manualAim ? currentPad?.aimX ?? 0 : 0, manualAim, device: inputMode,
		};
		return bayLesson.prepare(input);
	});
	combatRuntime.setHooks({
		beforeStep: function () {
			if (rigTestActive) { state.spawnIn = Infinity; state.intermission = 0; }
			previousStage = training?.stage;
			previousFrame = state.frame; previousMissionStage = state.mission?.stage;
		},
		afterStep: function () {
			const now = frameTime;
			// A grouped shot can start and finish between two HUD updates.
			for (const mount of state.loadout) if (mount.firing) firePulses.set(mount, state.time + .1);
			const changedDrill = training?.stage !== previousStage ? training?.stage : undefined;
			const movedToDrillLane = changedDrill === 'missiles' || changedDrill === 'evade';
			const resetGaits = state.frame !== previousFrame || movedToDrillLane;
			gaits = resetGaits ? createGaits(state) : advanceGaits(gaits, state);
			if (state.player.overheated && sprint.requested) { sprint.cancel(); lastHud = 0; }
			pending.clear();
			if (bayLesson && bayStep) {
				const stage = bayLesson.stage;
				const result = bayLesson.finishStep(state, bayStep);
				if (result === 'leave-bay') { beginEscapeFade(); return; }
				if (result) {
					queueBayBriefing(result);
					resetInput();
				}
				if (stage !== bayLesson.stage) {
					lastHud = 0; audio.cue('confirm');
				}
			}
			if (changedDrill) {
				if (movedToDrillLane) clearTouchFacing();
				if (changedDrill === 'missiles') {
					presentation.setZoom(MIN_COMBAT_ZOOM); pointer = undefined;
					acquiredTargetId = undefined;
					aimMode = defaultAimMode(); aim = touchAimPoint(state.player, state.player.turret);
				} else if (previousStage === 'missiles') presentation.resetZoom();
				audio.cue('confirm');
				// A drill can unlock a different armed group; require a fresh trigger
				// press so a held touch cannot fire through the next instruction.
				held.forEach(function (action, id) { if (action === 'touch-fire') held.delete(id); });
				pending.delete('touch-fire'); runtimeInput.clear();
			}

			if (sampleFootfalls(state, gaits, resetGaits)) audio.footstep(getFrame(state.frame).chassisId);
			if (state.mission?.stage === 'extract' && previousMissionStage !== 'extract') {
				message = state.mission.warzone ? 'EVAC OPEN · EXTRACT ANY TIME OR STAY FOR BOUNTIES' : 'OBJECTIVE COMPLETE · REACH EXTRACTION AND HOLD FOR 3 SECONDS';
				messageUntil = state.time + 7;
			}
			if (state.events.includes('coolant')) { message = 'COOLANT PURGE / REACTOR STABILIZING'; messageUntil = state.time + 2; }
			const playerDown = state.outcome === 'lost' && state.player.hp <= 0;
			if (playerDown || state.events.includes('rig-defeat')) armorBursts.start(state, state.time);
			if (playerDown) {
				sortieEnding = { owner: state, kind: 'fall', startedAt: frameTime, elapsed: 0 };
				resetInput();
			}
			if ((!escape || meridianOpening()) && !training && state.mission && state.outcome === 'won') {
				sortieEnding = { owner: state, kind: 'pickup', startedAt: frameTime, elapsed: 0 };
				resetInput();
			}
			if (escape && state.outcome === 'won') {
				rememberInstantActionBriefing();
				if (escapeOrigin !== 'campaign') { leaveEscape(); return; }
				const opening = !campaign.introComplete && campaign.mode === 'campaign';
				const escaped = completeEscape(campaign, introFrame);
				if (!campaign.introComplete && !replaceCampaign(meridianOpening() ? recordMeridianEscape(escaped, introFrame) : escaped)) return;
				if (opening && meridianOpening()) afterSortieEnding(now, function () { playStory('home'); });
				else if (opening) toTransmission();
				else toShip();
			}
			else if (escape && state.outcome === 'lost') afterSortieEnding(now, function () { audio.reset(); transition(navigation.setScreen('escape-result')); });
			else if (training?.stage === 'complete') transition(navigation.setScreen('training-result'));
			else if (trialSeed !== undefined && state.outcome !== 'playing') {
				const seed = trialSeed, outcome = state.outcome;
				afterSortieEnding(now, function () { showFieldTrial(seed, outcome); });
			}
			else if (situationSim && state.outcome !== 'playing') afterSortieEnding(now, showSituationResult);
			else if (!training && state.outcome !== 'playing') showResult(now);
		},
	});
	const battlefieldVisible = function () {
		return !contextLost && (navigation.screen === 'launch' || navigation.screen === 'playing' || navigation.screen === 'pause-panel' || navigation.screen === 'escape-result' || navigation.screen === 'result' || navigation.screen === 'training-result' || navigation.screen === 'situation-result' || navigation.screen === 'field-trial');
	};
	// The terminal combat tick settles the campaign. Only the final shot and
	// result reveal run on foreground frame time after combat has stopped.
	const advanceSortieEnding = function (dt: number) {
		if (sortieEnding?.owner !== state) sortieEnding = undefined;
		if (!sortieEnding) return 0;
		if (battlefieldActive() && frameTime > sortieEnding.startedAt) {
			const duration = sortieEnding.kind === 'pickup' ? PICKUP_DURATION : RIG_DEFEAT_SECONDS;
			const previous = sortieEnding.elapsed;
			sortieEnding.elapsed = Math.min(duration, previous + dt);
			if (sortieEnding.kind === 'pickup') {
				if (previous < PICKUP_LAND_AT && sortieEnding.elapsed >= PICKUP_LAND_AT) audio.launchCue('land');
				if (previous < PICKUP_LIFT_AT && sortieEnding.elapsed >= PICKUP_LIFT_AT) audio.launchCue('lift');
			}
			if (sortieEnding.elapsed === duration && sortieEnding.reveal) {
				const reveal = sortieEnding.reveal;
				delete sortieEnding.reveal;
				reveal(frameTime);
			}
		}
		return sortieEnding.elapsed;
	};
	world.addSystem('battlefield-presentation').inPhase('postUpdate').before(transform3DSystems.propagate).setProcess(function ({ dt }) {
		if (battlefieldVisible()) {
			world.enableSystemGroup(presentation.rendererGroup);
			const elapsed = advanceSortieEnding(dt);
			const pickupElapsed = sortieEnding?.kind === 'pickup' ? elapsed : undefined;
			const defeatElapsed = sortieEnding?.kind === 'fall' ? elapsed : 0;
			presentation.prepare(state, aim, gaits, false, hudObstructions, inputMode === 'gamepad' || profile.settings.couchUI, false, defeatElapsed, pickupElapsed, indicatorInfo);
			if (navigation.screen === 'launch') return;
			const contacts = touchContacts();
			const touchTracking = aimMode === 'touch' && acquiredTargetId !== undefined;
			const markedId = aimMode === 'touch' ? acquiredTargetId : state.player.targetId;
			const locked = contacts.find(function (contact) { return contact.id === markedId; });
			const groundAnchor = aimMode === 'touch' ? touchFacing.anchor() : undefined;
			const lockScreen = locked?.screen ?? (groundAnchor ? presentation.toScreen(groundAnchor) : undefined);
			const rect = canvas.getBoundingClientRect();
			const visible = playing() && lockScreen !== undefined && isContactVisible(lockScreen, rect.width, rect.height, hudObstructions);
			trackingMarker.hidden = !visible || !locked;
			facingMarker.hidden = !visible || Boolean(locked);
			if (visible && lockScreen) {
				const marker = locked ? trackingMarker : facingMarker;
				const field = container.getBoundingClientRect();
				marker.style.left = `${rect.left - field.left + lockScreen.x}px`;
				marker.style.top = `${rect.top - field.top + lockScreen.y}px`;
			}
			setHudText(touchTargetStatus, state.player.overheated ? 'WEAPONS OFFLINE'
				: locked ? `TRACKING / ${locked.label}` : touchTracking ? 'TRACKING / OFF SCREEN'
				: aimMode === 'touch' ? touchFacing.active() ? 'FACING LOCK / TAP BOX' : 'FORWARD / TAP TO AIM' : 'MANUAL / TAP A HOSTILE');
			const noContacts = !playerCombatTargets(state).length;
			for (const action of ['touch-nearest', 'touch-next'] as const) element(action).toggleAttribute('disabled', noContacts);
		} else world.disableSystemGroup(presentation.rendererGroup);
	});
	world.addSystem('browser-feedback').inPhase('render').setPriority(-100).setProcess(function () {
		const now = frameTime;
		audio.update(audioFrame(now));
		if (navigation.screen === 'command-deck' && !navigation.auxiliary && focused && !document.hidden) commandDeck.draw(now);
		if (battlefieldActive()) {
			const elapsed = sortieEnding?.owner === state && sortieEnding.kind === 'fall' ? sortieEnding.elapsed : 0;
			const cue = armorBursts.advance(state, state.time + elapsed);
			if (cue) audio.armorBurst(cue);
		}
		if (navigation.screen === 'rig-bay' && !navigation.auxiliary && focused && !document.hidden) {
			for (const id of INTRO_FRAMES) {
				const modelCanvas = element(`intro-${id}`).querySelector('canvas');
				if (!modelCanvas || modelCanvas.dataset['hangarFailed'] === 'true') continue;
				let view = rigPreviews.get(id);
				if (!view) {
					try { view = createHangarPreview(modelCanvas); rigPreviews.set(id, view); }
					catch (error: unknown) { view?.dispose(); view = undefined; modelCanvas.dataset['hangarFailed'] = 'true'; console.warn('Rig preview unavailable', error); }
				}
				view?.setFrame(id, undefined, profile.settings.mechSkin); view?.render();
			}
		}
		if (navigation.screen === 'mechbay' && !navigation.auxiliary && focused && !document.hidden) {
			const modelCanvas = element('mechbay').querySelector<HTMLCanvasElement>('[data-hangar-frame]');
			if (modelCanvas && modelCanvas.clientWidth > 0 && modelCanvas.clientHeight > 0) {
				const view = hangar.forCanvas(modelCanvas);
				const bay = element('mechbay');
				const frame = rigFrameId(aboard().selectedFrame);
				const slot = editor.slot ?? Number(bay.dataset['inspectionSlot'] ?? weaponSlots(frame)[0]);
				view?.setFrame(frame, editor.loadout.flatMap(function (weapon, index) { return weapon === null ? [] : [index]; }), aboard().selectedFrame === B17_RIG_ID ? 'B-17' : profile.settings.mechSkin);
				view?.render(bay.dataset['view'] === 'loadout' && slot < editor.loadout.length ? slot : null, hangarRotation.yaw);
			}
		}
		if (navigation.screen === 'situation-team' && !navigation.auxiliary && !choicePicker.root && focused && !document.hidden) {
			teamHangar.releaseDetached();
			const modelCanvas = element('situation-team').querySelector<HTMLCanvasElement>('[data-hangar-frame]');
			const frame = situationSetup.inspectedFrame;
			if (modelCanvas && modelCanvas.clientWidth && modelCanvas.clientHeight && isFrameId(frame)) {
				const view = teamHangar.forCanvas(modelCanvas);
				if (view) {
					const skin = profile.settings.mechSkin;
					const setStockFrame = function (id: FrameId) {
						// Instant Action stocks every mount on the chosen variant.
						view.setFrame(id, undefined, skin);
					};
					const portraits = situationSetup.thumbnailFrames.flatMap(function (id) {
						setStockFrame(id);
						const image = view.thumbnail();
						// Remember an unavailable portrait too, so a graphics error does not recur every frame.
						return [[id, image ?? ''] as const];
					});
					situationSetup.setThumbnails(portraits);
					setStockFrame(frame);
					view.render(null, teamRotation.yaw);
				}
			}
		}
		if (navigation.screen === 'market' && !navigation.auxiliary && focused && !document.hidden) {
			marketPreview.releaseDetached();
			const canvas = element('market').querySelector<HTMLCanvasElement>('canvas[data-market-model]');
			const model = canvas?.dataset['marketModel'];
			if (canvas && canvas.clientWidth && canvas.clientHeight && isFrameId(model)) {
				const view = marketPreview.forCanvas(canvas);
				view?.setFrame(model, canvas.hasAttribute('data-market-hull') ? [] : undefined, profile.settings.mechSkin);
				view?.render();
			}
		}
		if (battlefieldVisible()) presentation.drawOverlay(indicatorInfo);
		if (now - lastHud > 80 || lastHud === 0) { updateHud(); lastHud = now; }
	});
	const tick = function (now: number) {
		if (stopped) return;
		const elapsed = previous ? Math.min((now - previous) / 1000, 0.1) : 0; previous = now;
		frameTime = now;
		world.update(elapsed);
		frame = requestAnimationFrame(tick);
	};
	updateSettings(); updateDifficulty(); refreshCampaign();
	if (desktop) unlockSound();
	if (sessionOnly) {
		startupLoader.hidden = true;
		setStartupCovered(false);
	}
	if (rigTestActive) {
		const rigTest = mountRigTest(container, profile.settings, function (initial, facing) {
			training = undefined; escape = false;
			state = combatRuntime.attach(initial); gaits = createGaits(state);
			if (trialParams.has('dash')) state.player.build = { ...starterBuild(), equipment: [{ kind: 'boost', quality: 'Standard', condition: 'functional' }] };
			movementFacingYard = facing === 'movement' ? state : undefined;
			presentation.resetZoom(); pointer = undefined; aim = { x: 900, y: 450 };
			if (rigTrialFrame === 'guided-missiles') {
				aim = { x: state.player.x + Math.cos(state.player.turret) * 500, y: state.player.y + Math.sin(state.player.turret) * 500 };
			}
			const scout = facing ? initial.enemies[0] : undefined;
			if (scout) aim = { x: scout.x, y: scout.y };
			aimMode = defaultAimMode();
			message = ''; messageUntil = 0; terminalUntil = 0;
			audio.reset(); transition(navigation.setScreen('playing', true));
		}, function () { return state; }, presentation);
		onCleanup(rigTest);
	} else if (trialSeed !== undefined) showFieldTrial(trialSeed);
	else if (reserveTrialSeed !== undefined) showSituationSetup();
	else if (startupCover.hidden) syncScreen();
	else {
		await fadeStartup(startupLoader, 'out');
		startupLoader.hidden = true;
		await revealStartupScreen();
	}
	frame = requestAnimationFrame(tick);
	return function () {
		if (stopped) return; stopped = true;
		cancelAnimationFrame(frame); abort.abort(); resetInput();
	};
});
if (import.meta.hot) import.meta.hot.dispose(shutdown);

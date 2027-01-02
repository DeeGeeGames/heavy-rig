import type { ChassisId } from './frames';
import type { CombatEvent } from './simulation';
import { launchCues, type LaunchCue } from './launch-timing';
import type { FeedbackFamily, WeaponCue } from './weapon-feedback';
import { firingReportTime, reserveImpactOnsets, type FireReport } from './audio-timing';
import type { ArmorBurst } from './rig-defeat-audio';
import { createInductionCoil } from './induction-coil';
import { clampCombatZoom, MAX_COMBAT_ZOOM } from './shared/camera-zoom';
import { createSoundtrack, loadAudio } from './soundtrack';

// Ground Pound contains six −6 dB takes per chassis, each padded to 750 ms.
const FOOTSTEP_BANK: Readonly<Record<ChassisId, number>> = {
	kestrel: 0, specter: 1, rook: 2, longbow: 3, morrow: 4,
	warden: 5, harrow: 6, bastion: 7, maul: 8, blackstep: 9, sidelifter: 9,
};

export type AudioPhase = 'briefing' | 'launch' | 'combat' | 'result';
export type AudioTheme = 'standard' | 'pursuit';
export type AudioCue = 'focus' | 'confirm' | 'back' | 'unavailable' | 'promotion';
export type AudioStatus = 'locked' | 'pending' | 'running' | 'unavailable';
export interface AudioFrame {
	speed: number;
	laser: boolean;
	heat: number;
	active: boolean;
	uiActive?: boolean;
	combatZoom?: number;
	phase?: AudioPhase;
	intensity?: number;
	danger?: number;
	victory?: boolean;
	extracting?: boolean;
	alarm?: boolean;
	theme?: AudioTheme;
	/** Seconds on the orbital jump cinematic's clock. */
	jumpTime?: number | undefined;
	/** Seconds on the mission launch cinematic's clock. */
	launchTime?: number | undefined;
	/** Seconds since the Rig Bay line started; undefined stops the recorded footsteps. */
	jogTime?: number | undefined;
	/** Total narrative footstep window, including its two-second fades. */
	jogDuration?: number;
	/** Seconds since the saddle narrative started; undefined stops the hatch. */
	hatchTime?: number | undefined;
}
export interface AudioMix { master: number; music: number; effects: number }
export const DEFAULT_AUDIO_MIX: Readonly<AudioMix> = { master: 0.8, music: 0.55, effects: 0.85 };

type Bus = 'music' | 'effects' | 'contact' | 'ui' | 'alarm' | 'narrative';
type ImpactCue = Extract<WeaponCue, { type: 'impact' }>;
const VOICE_LIMITS: Readonly<Record<Bus, number>> = { music: 48, effects: 40, contact: 32, ui: 8, alarm: 40, narrative: 40 };
// Upgraded launchers can fire successive rounds about 82 ms apart.
const EVENT_INTERVALS: Readonly<Partial<Record<CombatEvent, number>>> = { 'machine-gun': 0.07, rocket: 0.07, missile: 0.07, impact: 0.07, explosion: 0.1 };
const FIRE_FAMILIES: Readonly<Partial<Record<CombatEvent, FeedbackFamily>>> = { 'machine-gun': 'bullet', cannon: 'cannon', rocket: 'rocket', missile: 'missile' };
interface Recording {
	file: string;
	buffer?: AudioBuffer;
	loading?: boolean;
}
interface Voice {
	source: OscillatorNode | AudioBufferSourceNode;
	nodes: AudioNode[];
	bus: Bus;
}
interface Synth {
	context: AudioContext;
	master: GainNode;
	music: GainNode;
	effects: GainNode;
	ui: GainNode;
	musicInput: GainNode;
	musicEcho: DelayNode;
	effectsInput: GainNode;
	engine: OscillatorNode;
	engineFilter: BiquadFilterNode;
	engineGain: GainNode;
	mechanical: AudioBufferSourceNode;
	mechanicalGain: GainNode;
	laser: ReturnType<typeof createInductionCoil>;
	noise: AudioBuffer;
	nodes: AudioNode[];
}
interface Tone {
	at: number;
	frequency: number;
	endFrequency?: number;
	duration: number;
	volume: number;
	type?: OscillatorType;
	attack?: number;
	hold?: number;
	cutoff?: number;
	endCutoff?: number;
	pan?: number;
	detune?: number;
	bus?: Bus;
}
interface Noise {
	at: number;
	duration: number;
	volume: number;
	frequency: number;
	offset?: number;
	playbackRate?: number;
	attack?: number;
	hold?: number;
	type?: BiquadFilterType;
	pan?: number;
	bus?: Bus;
}
const clamp = function (value: number, low = 0, high = 1) {
	return Number.isFinite(value) ? Math.max(low, Math.min(high, value)) : low;
};
const frequency = function (midi: number) { return 440 * 2 ** ((midi - 69) / 12); };
const SIXTEENTH = 60 / 96 / 4;
const CHORDS = [
	{ root: 38, notes: [50, 57, 60, 64] }, // D minor ninth
	{ root: 34, notes: [50, 53, 57, 60] }, // B-flat major seventh / ninth
	{ root: 41, notes: [48, 53, 57, 64] }, // F major seventh
	{ root: 36, notes: [48, 55, 62, 64] }, // C suspended / added ninth
];
const FIGURE = [0, 2, 1, 3, 2, 1, 3, 2];
const PURSUIT_SIXTEENTH = 60 / 144 / 4;
const PURSUIT_CHORDS = [
	{ root: 38, notes: [50, 57, 62, 65] }, // D minor, held over the running bass
	{ root: 34, notes: [50, 58, 62, 65] }, // B-flat / D
	{ root: 39, notes: [51, 58, 62, 67] }, // E-flat major seventh: the flat second adds pressure
	{ root: 33, notes: [49, 57, 58, 64] }, // A with a flat ninth, pulling back into D minor
];
const PURSUIT_PULSE = [0, 12, 0, 0, 7, 0, 12, 0, 0, 12, 0, 7, 0, 12, 7, 12];
const PURSUIT_MOTIF = [
	[62, 0, 62, 65, 0, 63, 62, 0],
	[0, 57, 60, 62, 0, 60, 57, 0],
	[62, 0, 65, 67, 0, 65, 63, 0],
	[64, 0, 61, 64, 0, 70, 69, 61],
];

// The game frame schedules synthesized notes against the audio clock.
export const createAudio = function () {
	let synth: Synth | undefined;
	let disposed = false;
	let muted = false;
	let active = false;
	let zoomGain = 1;
	let uiActive = false;
	let unlocking = false;
	let unavailable = false;
	let mix: AudioMix = { ...DEFAULT_AUDIO_MIX };
	let phase: AudioPhase = 'combat';
	let theme: AudioTheme = 'standard';
	let intensity = 0;
	let nextWarning = 0;
	let nextAlarm = 0;
	let nextMusic = 0;
	let musicStep = 0;
	let musicDuckUntil = 0;
	let lastCue = -10;
	let nextContact = 0;
	let lastBlastContact = -10;
	let lastBlastTail = -10;
	let lastArmorBurst = -10;
	let foregroundTail = false;
	let contactSerial = 0;
	const jog: Recording = { file: 'boots-concrete-cleaned.wav' };
	const hatch: Recording = { file: 'mech-hatch-close.wav' };
	const jumpSound: Recording = { file: 'jump-field-lock.flac' };
	const launchMusic: Recording = { file: 'chain-drive.mp3' };
	const strobe: Recording = { file: 'strobe-warm.wav' };
	let strobeTake = 0;
	const footsteps: Recording = { file: 'ground-pound.flac' };
	let stepTake = 0;
	const recordings = [jog, hatch, jumpSound, launchMusic, footsteps, strobe];
	const soundtrack = createSoundtrack();
	let launchEffectsScheduled = false;
	let jogVoice: Voice | undefined;
	let hatchVoice: Voice | undefined;
	let hatchComplete = false;
	let jumpVoice: Voice | undefined;
	let jumpComplete = false;
	const recordingRequests = new AbortController();
	const voices = new Set<Voice>();
	const lastEvent = new Map<CombatEvent, number>();
	const lastReport = new Map<CombatEvent, FireReport>();

	const finish = function (voice: Voice) {
		voice.source.onended = null;
		voice.source.disconnect();
		for (const node of voice.nodes) node.disconnect();
		voices.delete(voice);
		if (jogVoice === voice) jogVoice = undefined;
		if (hatchVoice === voice) hatchVoice = undefined;
		if (jumpVoice === voice) jumpVoice = undefined;
	};
	const stopVoice = function (voice: Voice) {
		try { voice.source.stop(); } catch { /* A scheduled source can already have ended. */ }
		finish(voice);
	};
	const clearVoices = function (bus?: Bus) {
		for (const voice of voices) if (!bus || voice.bus === bus || (bus === 'effects' && voice.bus === 'contact')) stopVoice(voice);
		if (!bus || bus === 'music') soundtrack.pause();
		if (!bus || bus === 'effects') {
			synth?.laser.clear();
			launchEffectsScheduled = false;
			nextContact = 0; lastBlastContact = -10; lastBlastTail = -10; lastArmorBurst = -10; foregroundTail = false; contactSerial = 0;
			lastReport.clear();
		}
	};
	const register = function (voice: Voice, at: number, duration: number | undefined, offset = 0) {
		// Salvos share the effects fader but have their own voice budget so they cannot cut off a warning or player gun report.
		const sameBus = [...voices].filter(function (entry) { return entry.bus === voice.bus; });
		if (sameBus.length >= VOICE_LIMITS[voice.bus]) {
			const oldest = sameBus[0]; if (oldest) stopVoice(oldest);
		}
		voices.add(voice);
		voice.source.onended = function () {
			if (hatchVoice === voice) hatchComplete = true;
			if (jumpVoice === voice) jumpComplete = true;
			finish(voice);
		};
		if ('buffer' in voice.source) voice.source.start(at, offset);
		else voice.source.start(at);
		if (duration !== undefined) voice.source.stop(at + duration + 0.025);
	};
	const envelope = function (gain: GainNode, at: number, duration: number, volume: number, attack = 0.006, hold = 0) {
		const rise = Math.min(attack, duration * 0.4);
		gain.gain.setValueAtTime(0.0001, at);
		gain.gain.linearRampToValueAtTime(Math.max(0.0001, volume), at + rise);
		gain.gain.setValueAtTime(Math.max(0.0001, volume), at + Math.min(duration * 0.75, rise + hold));
		gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
	};
	const tone = function (sound: Tone) {
		if (!synth) return;
		const { context } = synth;
		const bus = sound.bus ?? 'effects';
		const source = context.createOscillator();
		const gain = context.createGain();
		const filter = context.createBiquadFilter();
		const pan = context.createStereoPanner();
		source.type = sound.type ?? 'sine';
		source.detune.value = sound.detune ?? 0;
		source.frequency.setValueAtTime(Math.max(15, sound.frequency), sound.at);
		if (sound.endFrequency !== undefined) source.frequency.exponentialRampToValueAtTime(Math.max(15, sound.endFrequency), sound.at + sound.duration);
		filter.type = 'lowpass'; filter.Q.value = bus === 'music' ? 0.7 : 0.4;
		filter.frequency.setValueAtTime(sound.cutoff ?? 16000, sound.at);
		if (sound.endCutoff !== undefined) filter.frequency.exponentialRampToValueAtTime(Math.max(30, sound.endCutoff), sound.at + sound.duration);
		pan.pan.value = sound.pan ?? 0;
		envelope(gain, sound.at, sound.duration, sound.volume, sound.attack, sound.hold);
		source.connect(filter).connect(gain).connect(pan).connect(bus === 'music' ? synth.musicInput : bus === 'ui' ? synth.ui : synth.effectsInput);
		register({ source, nodes: [filter, gain, pan], bus }, sound.at, sound.duration);
	};
	const noise = function (sound: Noise) {
		if (!synth) return;
		const { context } = synth;
		const source = context.createBufferSource();
		const gain = context.createGain();
		const filter = context.createBiquadFilter();
		const pan = context.createStereoPanner();
		const bus = sound.bus ?? 'effects';
		source.buffer = synth.noise; source.loop = true;
		if (sound.playbackRate !== undefined) source.playbackRate.value = sound.playbackRate;
		filter.type = sound.type ?? 'lowpass'; filter.Q.value = 0.7;
		filter.frequency.setValueAtTime(sound.frequency, sound.at);
		filter.frequency.exponentialRampToValueAtTime(Math.max(60, sound.frequency * 0.4), sound.at + sound.duration);
		pan.pan.value = sound.pan ?? 0;
		envelope(gain, sound.at, sound.duration, sound.volume, sound.attack, sound.hold);
		source.connect(filter).connect(gain).connect(pan).connect(bus === 'music' ? synth.musicInput : bus === 'ui' ? synth.ui : synth.effectsInput);
		register({ source, nodes: [filter, gain, pan], bus }, sound.at, sound.duration, sound.offset);
	};
	const mixLevels = function () {
		if (!synth) return;
		const at = synth.context.currentTime;
		synth.master.gain.setTargetAtTime(!muted ? mix.master * 0.72 : 0, at, 0.012);
		synth.music.gain.setTargetAtTime(active ? mix.music * (at < musicDuckUntil ? 0.55 : 1) : 0, at, 0.04);
		synth.effects.gain.setTargetAtTime(active ? mix.effects * zoomGain : 0, at, 0.025);
		synth.ui.gain.setTargetAtTime(uiActive ? mix.effects : 0, at, 0.012);
	};
	const setMix = function (value: AudioMix) {
		mix = { master: clamp(value.master), music: clamp(value.music), effects: clamp(value.effects) };
		if (mix.music === 0) clearVoices('music');
		if (mix.effects === 0) { clearVoices('effects'); clearVoices('ui'); clearVoices('alarm'); clearVoices('narrative'); }
		mixLevels();
	};
	const setMuted = function (value: boolean) {
		muted = value;
		if (muted) clearVoices();
		mixLevels();
	};
	const reset = function () {
		clearVoices(); lastEvent.clear();
		soundtrack.rewind();
		hatchComplete = false; jumpComplete = false;
		nextWarning = 0; nextAlarm = 0; nextMusic = 0; musicStep = 0; intensity = 0; musicDuckUntil = 0; lastCue = -10;
	};
	const beginSortie = function () {
		reset();
		soundtrack.beginSortie();
	};

	const preload = async function (context: AudioContext, recording: Recording) {
		if (recording.buffer || recording.loading) return;
		recording.loading = true;
		const buffer = await loadAudio(context, recording.file, recordingRequests.signal);
		if (buffer && !disposed) recording.buffer = buffer;
		recording.loading = false;
	};
	const unlock = async function (): Promise<boolean> {
		if (disposed || typeof globalThis.AudioContext !== 'function') { unavailable = true; return false; }
		let opening: AudioContext | undefined;
		unlocking = true; unavailable = false;
		try {
			if (!synth) {
				const context = new AudioContext({ latencyHint: 'interactive' }); opening = context;
				const master = context.createGain(); master.gain.value = 0;
				const compressor = context.createDynamicsCompressor();
				compressor.threshold.value = -16; compressor.knee.value = 15; compressor.ratio.value = 3;
				compressor.attack.value = 0.004; compressor.release.value = 0.18;
				master.connect(compressor).connect(context.destination);
				const music = context.createGain(); music.gain.value = mix.music; music.connect(master);
				const effects = context.createGain(); effects.gain.value = mix.effects; effects.connect(master);
				const ui = context.createGain(); ui.gain.value = 0; ui.connect(master);
				const musicInput = context.createGain(); musicInput.connect(music);
				const effectsInput = context.createGain(); effectsInput.connect(effects);
				// A short, filtered tempo echo gives the score space without an asset download.
				const echoSend = context.createGain(); echoSend.gain.value = 0.13;
				const echo = context.createDelay(1); echo.delayTime.value = SIXTEENTH * 3;
				const echoFilter = context.createBiquadFilter(); echoFilter.frequency.value = 1800;
				const feedback = context.createGain(); feedback.gain.value = 0.26;
				musicInput.connect(echoSend).connect(echo).connect(echoFilter).connect(music);
				echoFilter.connect(feedback).connect(echo);
				const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
				const samples = buffer.getChannelData(0);
				let seed = 84151;
				for (let index = 0; index < samples.length; index++) {
					seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
					samples[index] = seed / 2147483648 - 1;
				}
				const engine = context.createOscillator(); engine.type = 'sawtooth'; engine.frequency.value = 38;
				const engineFilter = context.createBiquadFilter(); engineFilter.frequency.value = 105;
				const engineGain = context.createGain(); engineGain.gain.value = 0;
				engine.connect(engineFilter).connect(engineGain).connect(effectsInput);
				const mechanical = context.createBufferSource(); mechanical.buffer = buffer; mechanical.loop = true;
				const mechanicalFilter = context.createBiquadFilter(); mechanicalFilter.type = 'bandpass'; mechanicalFilter.frequency.value = 420; mechanicalFilter.Q.value = 1.2;
				const mechanicalGain = context.createGain(); mechanicalGain.gain.value = 0;
				mechanical.connect(mechanicalFilter).connect(mechanicalGain).connect(effectsInput);
				const laser = createInductionCoil(context, effectsInput);
				const nodes = [master, compressor, music, effects, ui, musicInput, effectsInput, echoSend, echo, echoFilter, feedback, engineFilter, engineGain, mechanicalFilter, mechanicalGain];
				synth = { context, master, music, effects, ui, musicInput, musicEcho: echo, effectsInput, engine, engineFilter, engineGain, mechanical, mechanicalGain, laser, noise: buffer, nodes };
				engine.start(); mechanical.start();
			}
			const current = synth;
			for (const recording of recordings) void preload(current.context, recording);
			await current.context.resume();
			return !disposed && current.context.state === 'running';
		} catch {
			unavailable = true;
			if (opening && !synth && opening.state !== 'closed') {
				try { await opening.close(); } catch { /* An unavailable device can reject cleanup. */ }
			}
			return false;
		} finally { unlocking = false; }
	};
	const status = function (): AudioStatus {
		if (disposed || unavailable) return 'unavailable';
		if (synth?.context.state === 'running') return 'running';
		return unlocking ? 'pending' : 'locked';
	};
	const cue = function (kind: AudioCue) {
		if (!synth || disposed || !uiActive || muted || mix.effects === 0 || mix.master === 0 || synth.context.state !== 'running') return;
		const at = synth.context.currentTime;
		if (kind === 'focus' && at - lastCue < 0.07) return;
		lastCue = at;
		if (kind === 'promotion') {
			for (const [beat, note] of [62, 69, 74].entries()) {
				tone({ at: at + beat * 0.12, frequency: frequency(note), duration: 0.22, volume: 0.14, type: 'triangle', cutoff: 2800, bus: 'ui' });
			}
			// Land on an open fifth over the debrief score's D pedal.
			for (const note of [74, 81]) {
				tone({ at: at + 0.42, frequency: frequency(note), duration: 0.6, hold: 0.07, volume: 0.11, type: 'triangle', cutoff: 2800, bus: 'ui' });
			}
			return;
		}
		const note = kind === 'focus' ? 74 : kind === 'confirm' ? 69 : kind === 'back' ? 62 : 45;
		tone({ at, frequency: frequency(note), endFrequency: frequency(note + (kind === 'confirm' ? 7 : kind === 'unavailable' ? -3 : 0)), duration: kind === 'focus' ? 0.055 : 0.16, volume: kind === 'focus' ? 0.065 : 0.1, type: 'triangle', cutoff: 2200, bus: 'ui' });
		if (kind === 'confirm') tone({ at: at + 0.07, frequency: frequency(81), duration: 0.16, volume: 0.06, type: 'sine', bus: 'ui' });
	};
	const footstep = function (chassis: ChassisId) {
		if (!synth || disposed || !active || phase !== 'combat' || muted || mix.effects === 0 || mix.master === 0 || synth.context.state !== 'running') return;
		if (!footsteps.buffer) return;
		const source = synth.context.createBufferSource();
		source.buffer = footsteps.buffer;
		source.connect(synth.effectsInput);
		const offset = (FOOTSTEP_BANK[chassis] * 6 + stepTake) * .75;
		stepTake = (stepTake + 1) % 6;
		register({ source, nodes: [], bus: 'effects' }, synth.context.currentTime, .69, offset);
	};
	const launchCue = function (kind: LaunchCue, when?: number) {
		if (!synth || disposed || !active || muted || mix.effects === 0 || mix.master === 0 || synth.context.state !== 'running') return;
		const at = when ?? synth.context.currentTime;
		if (kind === 'latch' || kind === 'land') {
			const landing = kind === 'land';
			tone({ at, frequency: landing ? 84 : 190, endFrequency: landing ? 26 : 53, type: 'triangle', duration: landing ? 0.46 : 0.16, volume: 0.29 });
			noise({ at: at + 0.025, duration: landing ? 0.48 : 0.1, volume: landing ? 0.2 : 0.14, frequency: landing ? 490 : 1800 });
			return;
		}
		const lift = kind === 'lift';
		tone({ at, frequency: lift ? 48 : 83, endFrequency: lift ? 137 : 38, type: 'sawtooth', cutoff: 350, endCutoff: lift ? 950 : 210, duration: lift ? 1.65 : 0.8, attack: 0.14, hold: 0.2, volume: 0.13 });
		noise({ at, duration: lift ? 1.9 : 0.85, volume: 0.21, frequency: lift ? 1200 : 750 });
	};
	const updateJog = function (time: number | undefined, duration: number | undefined) {
		const jogBuffer = jog.buffer;
		const enabled = time !== undefined && Number.isFinite(time) && time >= 0 && synth && jogBuffer && uiActive && !muted && mix.effects > 0 && mix.master > 0 && synth.context.state === 'running';
		if (!enabled) { if (jogVoice) stopVoice(jogVoice); return; }
		if (jogVoice || !synth || !jogBuffer || time === undefined) return;
		const end = duration ?? jogBuffer.duration / 1.5;
		if (!Number.isFinite(end) || time >= end) return;
		const offset = time * 1.5;
		if (offset >= jogBuffer.duration) return;
		const source = synth.context.createBufferSource(); source.buffer = jogBuffer;
		source.playbackRate.value = 1.5;
		const at = synth.context.currentTime;
		const fade = Math.min(2, end / 2);
		const volume = 0.1875;
		const gain = synth.context.createGain();
		gain.gain.setValueAtTime(volume * Math.max(0, Math.min(1, time / fade, (end - time) / fade)), at);
		if (time < fade) gain.gain.linearRampToValueAtTime(volume, at + fade - time);
		if (time < end - fade) gain.gain.setValueAtTime(volume, at + end - fade - time);
		gain.gain.linearRampToValueAtTime(0, at + end - time);
		source.connect(gain).connect(synth.ui);
		jogVoice = { source, nodes: [gain], bus: 'narrative' };
		register(jogVoice, at, end - time, offset);
	};
	const updateHatch = function (time: number | undefined) {
		const hatchBuffer = hatch.buffer;
		if (time === undefined) hatchComplete = false;
		const enabled = time !== undefined && Number.isFinite(time) && time >= 0 && synth && hatchBuffer && uiActive && !muted && mix.effects > 0 && mix.master > 0 && synth.context.state === 'running';
		if (!enabled) { if (hatchVoice) stopVoice(hatchVoice); return; }
		if (hatchComplete || hatchVoice || !synth || !hatchBuffer || time === undefined || time >= hatchBuffer.duration) return;
		const source = synth.context.createBufferSource(); source.buffer = hatchBuffer;
		source.connect(synth.ui);
		hatchVoice = { source, nodes: [], bus: 'narrative' };
		register(hatchVoice, synth.context.currentTime, hatchBuffer.duration - time, time);
	};
	const updateJump = function (time: number | undefined) {
		if (time === undefined) {
			jumpComplete = false;
			if (jumpVoice) stopVoice(jumpVoice);
			return;
		}
		const buffer = jumpSound.buffer;
		if (!synth || !buffer || jumpVoice || jumpComplete || !Number.isFinite(time) || time < 0 || time >= buffer.duration) return;
		// One recording spans both perspectives. Seek on late decode or resume
		// without replaying the departure over the bridge view.
		const at = synth.context.currentTime;
		const source = synth.context.createBufferSource(); source.buffer = buffer;
		const gain = synth.context.createGain();
		gain.gain.setValueAtTime(0, at);
		gain.gain.linearRampToValueAtTime(1, at + 0.01);
		source.connect(gain).connect(synth.effectsInput);
		jumpVoice = { source, nodes: [gain], bus: 'effects' };
		register(jumpVoice, at, buffer.duration - time, time);
	};
	const typeText = function (text: string) {
		if (!synth || disposed || !uiActive || muted || mix.effects === 0 || mix.master === 0 || synth.context.state !== 'running') return;
		const at = synth.context.currentTime;
		for (const [index, character] of [...text].filter(function (value) { return !/\s/u.test(value); }).entries()) {
			const pitch = 1100 + character.charCodeAt(0) % 5 * 110;
			// A short data-terminal chirp with a mechanical edge, under effects volume.
			tone({ at: at + index * 0.04, frequency: pitch, endFrequency: pitch * 0.68, duration: 0.028, volume: 0.045, type: 'square', attack: 0.002, cutoff: 2600, bus: 'ui' });
			noise({ at: at + index * 0.04, duration: 0.018, volume: 0.025, frequency: 4200, type: 'bandpass', bus: 'ui' });
		}
	};

	const updateLaunch = function (time: number | undefined) {
		if (!synth || time === undefined || !Number.isFinite(time) || time < 0) return;
		if (launchEffectsScheduled || mix.effects === 0) return;
		const at = synth.context.currentTime;
		for (const cue of launchCues) {
			if (cue.at >= time) launchCue(cue.kind, at + cue.at - time);
		}
		launchEffectsScheduled = true;
	};
	const clearFallback = function () {
		clearVoices('music');
		nextMusic = 0;
		musicStep = 0;
	};
	const scoreStep = function (at: number, frame: AudioFrame) {
		const bar = Math.floor(musicStep / 16); const beat = musicStep % 16;
		const chord = CHORDS[Math.floor(bar / 2) % CHORDS.length]; if (!chord) return;
		const combat = phase === 'combat';
		const resolved = phase === 'result' && frame.victory;
		const root = resolved ? 38 : chord.root;
		const notes = resolved ? [50, 57, 62, 65] : chord.notes;
		const energy = combat ? intensity : 0;
		if (beat === 0) {
			for (const [index, note] of notes.entries()) {
				tone({ at, frequency: frequency(note), duration: SIXTEENTH * 21, volume: 0.047, type: 'sawtooth', attack: 0.55, hold: 0.9, cutoff: 620 + energy * 420, endCutoff: 340, detune: index % 2 ? 5 : -5, pan: (index - 1.5) * 0.4, bus: 'music' });
			}
			if (!combat) tone({ at, frequency: frequency(root), duration: SIXTEENTH * 22, volume: 0.09, type: 'sine', attack: 0.35, hold: 0.8, bus: 'music' });
		}
		// Sparse answer phrases alternate with the faster combat ostinato.
		const noteEvery = combat && energy > 0.5 ? 2 : 4;
		if (beat % noteEvery === 0) {
			const figureIndex = FIGURE[(Math.floor(beat / 2) + (bar % 4 >= 2 ? 2 : 0)) % FIGURE.length] ?? 0;
			const note = notes[figureIndex] ?? 57;
			tone({ at, frequency: frequency(note + 12), duration: combat ? 0.34 : 0.95, volume: combat ? 0.044 + energy * 0.025 : 0.036, type: 'triangle', attack: 0.015, cutoff: 2100, pan: beat % 8 === 0 ? -0.4 : 0.4, bus: 'music' });
		}
		if (!combat) return;
		if (beat === 0 || beat === 6 || beat === 8 || beat === 14 || (energy > 0.65 && (beat === 3 || beat === 11))) {
			const lift = beat === 14 && bar % 2 === 1 ? 7 : 0;
			tone({ at, frequency: frequency(root + lift), duration: beat === 0 || beat === 8 ? 0.42 : 0.24, volume: 0.16, type: 'sawtooth', cutoff: 360 + energy * 480, endCutoff: 100, bus: 'music' });
			tone({ at, frequency: frequency(root + lift - 12), duration: 0.3, volume: 0.12, bus: 'music' });
		}
		if (energy < 0.12) return;
		if (beat === 0 || beat === 8 || (energy > 0.65 && (beat === 6 || beat === 14))) {
			tone({ at, frequency: 120, endFrequency: 38, duration: 0.25, volume: 0.35, bus: 'music' });
			noise({ at, duration: 0.025, volume: 0.085, frequency: 1700, bus: 'music' });
		}
		if (beat === 4 || beat === 12) {
			noise({ at, duration: 0.19, volume: 0.14 + energy * 0.08, frequency: 1900, type: 'highpass', pan: 0.08, bus: 'music' });
			tone({ at, frequency: 175, endFrequency: 115, duration: 0.14, volume: 0.1, type: 'triangle', bus: 'music' });
			tone({ at: at + 0.015, frequency: 690, endFrequency: 480, duration: 0.08, volume: 0.035, type: 'triangle', pan: -0.15, bus: 'music' });
		}
		if (beat % 2 === 0 || energy > 0.72) noise({ at, duration: beat === 10 ? 0.17 : 0.045, volume: beat % 4 === 2 ? 0.075 : 0.035, frequency: 6700, type: 'highpass', pan: beat % 4 < 2 ? -0.3 : 0.3, bus: 'music' });
		if (bar % 4 === 3 && beat >= 13 && energy > 0.4) tone({ at, frequency: 130 - (beat - 13) * 18, endFrequency: 55, duration: 0.18, volume: 0.15, type: 'triangle', pan: (beat - 14) * 0.25, bus: 'music' });
	};
	const pursuitStep = function (at: number) {
		const bar = Math.floor(musicStep / 16) % 16; const beat = musicStep % 16;
		const section = Math.floor(bar / 4);
		const chord = PURSUIT_CHORDS[section]; if (!chord) return;
		// The chase keeps moving even before the guards engage. Combat opens the
		// filter slightly, while the sixteen-bar phrase supplies its own build.
		const energy = 0.65 + intensity * 0.35;
		const secondHalf = bar % 4 >= 2;
		const offset = PURSUIT_PULSE[beat] ?? 0;
		tone({ at, frequency: frequency(chord.root + offset), duration: PURSUIT_SIXTEENTH * 0.85, volume: beat % 4 === 0 ? 0.16 : 0.105, type: 'sawtooth', attack: 0.003, cutoff: (beat % 4 === 0 ? 1000 : 650) * energy, endCutoff: 160, bus: 'music' });
		if (beat % 4 === 0) tone({ at, frequency: frequency(chord.root - 12), duration: 0.19, volume: 0.13, bus: 'music' });
		// Short, low brass-like chord strikes replace the regular score's soft pads.
		if (beat === 0 || beat === 10 && secondHalf) {
			for (const [index, note] of chord.notes.entries()) {
				tone({ at, frequency: frequency(note), duration: beat === 0 ? 0.72 : 0.35, volume: 0.038, type: 'sawtooth', attack: 0.035, cutoff: 1050, endCutoff: 320, detune: index % 2 ? 6 : -6, pan: (index - 1.5) * 0.28, bus: 'music' });
			}
		}
		// The call and answer gains a high octave late in each four-bar section.
		if (beat % 2 === 0) {
			const note = PURSUIT_MOTIF[section]?.[(beat / 2 + (bar % 2) * 4) % 8] ?? 0;
			if (note > 0) {
				tone({ at, frequency: frequency(note), duration: PURSUIT_SIXTEENTH * 2.7, volume: 0.065, type: 'sawtooth', attack: 0.012, cutoff: 1600, endCutoff: 650, pan: -0.18, bus: 'music' });
				if (secondHalf) tone({ at, frequency: frequency(note + 12), duration: PURSUIT_SIXTEENTH * 1.6, volume: 0.023, type: 'triangle', cutoff: 2100, pan: 0.24, bus: 'music' });
			}
		}
		// Heavy downbeats, a syncopated pickup and a dry industrial backbeat.
		if (beat === 0 || beat === 6 || beat === 8 || beat === 14 && secondHalf) {
			tone({ at, frequency: 138, endFrequency: 36, duration: 0.23, volume: 0.32, bus: 'music' });
			noise({ at, duration: 0.025, volume: 0.075, frequency: 2100, bus: 'music' });
		}
		if (beat === 4 || beat === 12) {
			noise({ at, duration: 0.13, volume: 0.19, frequency: 1850, type: 'highpass', pan: 0.1, bus: 'music' });
			tone({ at, frequency: 188, endFrequency: 112, duration: 0.14, volume: 0.11, type: 'triangle', bus: 'music' });
			for (const partial of [437, 701]) tone({ at, frequency: partial, duration: 0.065, volume: 0.025, type: 'square', cutoff: 1800, pan: -0.12, bus: 'music' });
		}
		if (beat % 2 === 0 || secondHalf) noise({ at, duration: beat === 10 ? 0.1 : 0.028, volume: beat % 4 === 2 ? 0.052 : 0.025, frequency: 6200, type: 'highpass', pan: beat % 4 < 2 ? -0.35 : 0.35, bus: 'music' });
		if (bar % 4 === 3 && beat >= 13) {
			tone({ at, frequency: 165 - (beat - 13) * 25, endFrequency: 55, duration: 0.14, volume: 0.13, type: 'triangle', pan: (beat - 14) * 0.25, bus: 'music' });
			noise({ at, duration: 0.055, volume: 0.06, frequency: 2100, type: 'bandpass', bus: 'music' });
		}
	};

	const update = function (frame: AudioFrame) {
		active = frame.active;
		zoomGain = frame.combatZoom === undefined ? 1 : Math.sqrt(clampCombatZoom(frame.combatZoom) / MAX_COMBAT_ZOOM);
		uiActive = frame.uiActive ?? frame.active;
		if (!synth || disposed) return;
		const { context, engine, engineFilter, engineGain, mechanicalGain, laser } = synth;
		const at = context.currentTime;
		const audible = active && !muted && mix.master > 0 && context.state === 'running';
		const nextPhase = frame.phase ?? 'combat';
		const nextTheme = frame.theme ?? 'standard';
		if (phase !== nextPhase || theme !== nextTheme) {
			if (phase === 'launch' && nextPhase !== phase) clearVoices('effects');
			phase = nextPhase; theme = nextTheme; clearVoices('music'); nextMusic = 0; musicStep = 0;
			synth.musicEcho.delayTime.setValueAtTime((theme === 'pursuit' ? PURSUIT_SIXTEENTH : SIXTEENTH) * 3, at);
		}
		mixLevels();
		updateJog(frame.jogTime, frame.jogDuration);
		updateHatch(frame.hatchTime);
		updateJump(audible && mix.effects > 0 ? frame.jumpTime : undefined);
		const driving = audible && phase === 'combat';
		const alarm = driving && frame.alarm && mix.effects > 0;
		if (!alarm) { clearVoices('alarm'); nextAlarm = 0; }
		else if (at >= nextAlarm) {
			// A rising/falling facility siren and a short two-tone security bell.
			tone({ at, frequency: 360, endFrequency: 780, duration: 1.25, volume: 0.095, type: 'sawtooth', attack: 0.12, cutoff: 1200, pan: -0.35, bus: 'alarm' });
			tone({ at: at + 1.2, frequency: 780, endFrequency: 360, duration: 1.25, volume: 0.095, type: 'sawtooth', attack: 0.1, cutoff: 1200, pan: -0.35, bus: 'alarm' });
			for (const offset of [0, 0.3]) tone({ at: at + offset, frequency: offset === 0 ? 1040 : 820, duration: 0.18, volume: 0.075, type: 'square', cutoff: 1800, pan: 0.4, bus: 'alarm' });
			nextAlarm = at + 2.6;
		}
		const speed = clamp(Math.abs(frame.speed) / 90);
		engine.frequency.setTargetAtTime(34 + speed * 31, at, 0.1);
		engineFilter.frequency.setTargetAtTime(95 + speed * 105, at, 0.1);
		engineGain.gain.setTargetAtTime(driving ? 0.035 + speed * 0.055 : 0, at, 0.06);
		mechanicalGain.gain.setTargetAtTime(driving ? speed * 0.045 : 0, at, 0.08);
		laser.update(at, driving && frame.laser && mix.effects > 0, clamp(frame.heat, 0, 100));
		if (!uiActive) clearVoices('ui');
		if (!audible) { clearVoices('music'); clearVoices('effects'); nextMusic = 0; return; }
		if (phase === 'launch') {
			if (mix.music > 0) soundtrack.launch(context, synth.music, launchMusic.buffer, frame.launchTime);
			updateLaunch(frame.launchTime);
			return;
		}
		if (driving && mix.effects > 0 && (frame.danger ?? 0) > 0.4 && at >= nextWarning) {
			tone({ at, frequency: 440, duration: 0.13, volume: 0.07, type: 'triangle' });
			tone({ at: at + 0.18, frequency: 330, duration: 0.13, volume: 0.06, type: 'triangle' });
			nextWarning = at + 4;
		}
		if (mix.music === 0 || soundtrack.update(context, synth.music, frame, clearFallback)) return;
		intensity += (clamp(frame.intensity ?? 0.3) - intensity) * 0.025;
		if (nextMusic < at - 0.2 || nextMusic === 0) nextMusic = at + 0.035;
		// Bound catch-up work after a slow frame; normal frames schedule 0–2 notes.
		for (let scheduled = 0; nextMusic < at + 0.16 && scheduled < 4; scheduled++) {
			if (theme === 'pursuit') pursuitStep(nextMusic); else scoreStep(nextMusic, frame);
			nextMusic += theme === 'pursuit' ? PURSUIT_SIXTEENTH : SIXTEENTH; musicStep++;
		}
	};

	const claimBlastTail = function (now: number, foreground = true) {
		// Staggered rockets arrive about 100 ms apart. Give one boom to a six-round volley; rearm during sustained fire.
		const sameVolley = now - lastBlastContact <= 0.12;
		lastBlastContact = now;
		if (sameVolley && now - lastBlastTail < 0.55 && (foregroundTail || !foreground)) return false;
		lastBlastTail = now;
		foregroundTail = foreground;
		return true;
	};

	const explosion = function (at: number, full: boolean, cue?: ArmorBurst) {
		const rate = cue?.rate ?? 1;
		const bus = cue ? 'contact' : 'effects';
		const voice = function (volume: number, pan = 0) {
			if (!cue) return { volume, pan };
			// Apply the preview's per-channel gains to each mono layer before
			// the shared effects compressor. StereoPannerNode uses equal power.
			const angle = (pan + 1) * Math.PI / 4;
			const left = Math.cos(angle) * cue.left, right = Math.sin(angle) * cue.right;
			return { volume: volume * Math.hypot(left, right), pan: 4 * Math.atan2(right, left) / Math.PI - 1 };
		};
		const attack = 0.006 / rate;
		if (full) {
			noise({ at, duration: 0.8 / rate, frequency: 1600 * rate, ...voice(0.75), attack, playbackRate: rate, bus });
			tone({ at, frequency: 105 * rate, endFrequency: 23 * rate, duration: 0.65 / rate, ...voice(0.55), attack, bus });
		}
		noise({ at: at + 0.14 / rate, duration: 0.7 / rate, frequency: 520 * rate, ...voice(0.28, 0.2), attack, playbackRate: rate, bus });
		noise({ at: at + 0.28 / rate, duration: 0.35 / rate, frequency: 3200 * rate, type: 'bandpass', ...voice(0.12, -0.25), attack, playbackRate: rate, bus });
	};
	const armorBurst = function (cue: ArmorBurst) {
		if (!synth || disposed || !active || muted || mix.effects === 0 || mix.master === 0 || synth.context.state !== 'running') return;
		const at = synth.context.currentTime;
		if (at - lastArmorBurst < 0.06) return;
		lastArmorBurst = at;
		explosion(at, true, cue);
	};

	const hitsPlayer = function (cue: ImpactCue) {
		return cue.target === 0 || cue.affected?.includes(0) === true;
	};
	const contactPriority = function (cue: ImpactCue) {
		if (hitsPlayer(cue)) return 2;
		return cue.shooter === 0 || cue.family === 'artillery' ? 1 : 0;
	};
	const playContact = function (cue: ImpactCue, now: number, at: number, layers: number) {
		const foreground = contactPriority(cue) > 0;
		const variant = (contactSerial++ % 4) / 3;
		const level = foreground ? 1 : 0.45;
		// In the isometric camera, right is ground +X, -Y. Keep hits on the listener centered.
		const pan = cue.shooter === 0 ? (cue.direction.x - cue.direction.y) * Math.SQRT1_2 * 0.42 : 0;
		const hitNoise = function (sound: Noise) { if (layers-- > 0) noise({ ...sound, pan, bus: 'contact', volume: level * sound.volume }); };
		const hitTone = function (sound: Tone) { if (layers-- > 0) tone({ ...sound, pan, bus: 'contact', volume: level * sound.volume }); };
		const light = cue.family === 'bullet';
		const explosive = cue.family === 'missile' || cue.family === 'rocket' || cue.family === 'artillery';
		if (cue.surface === 'armor') {
			if (light) {
				hitNoise({ at, frequency: 710 + variant * 110, duration: 0.07, volume: 0.42, attack: 0.003, hold: 0.006, offset: variant * 0.35 });
				hitTone({ at: at + 0.003, frequency: 158 + variant * 18, duration: 0.06, volume: 0.15, attack: 0.004 });
				return;
			}
			if (cue.family === 'cannon') {
				hitNoise({ at, duration: 0.103, frequency: 3200, volume: 0.61 });
				hitTone({ at, frequency: 202, endFrequency: 68, duration: 0.22, volume: 0.55, type: 'triangle' });
				hitTone({ at: at + 0.005, frequency: 408, endFrequency: 293, duration: 0.33, volume: 0.23 });
				hitTone({ at: at + 0.013, frequency: 716, endFrequency: 620, duration: 0.21, volume: 0.105 });
				hitTone({ at: at + 0.016, frequency: 85, endFrequency: 37, duration: 0.25, volume: 0.23 });
				hitNoise({ at: at + 0.078, duration: 0.22, frequency: 790, volume: 0.22 });
				return;
			}
			hitNoise({ at, duration: 0.09, frequency: 2550 + variant * 1000, volume: 0.48, type: 'bandpass' });
			hitTone({ at, frequency: 210 + variant * 70, endFrequency: 75, duration: 0.13, volume: 0.29, type: 'triangle' });
		} else if (cue.surface === 'wood') {
			hitNoise({ at, duration: light ? 0.033 : 0.065, frequency: light ? 860 : 2300, type: 'bandpass', volume: light ? 0.22 : 0.46 });
			hitTone({ at, frequency: light ? 245 : 340, endFrequency: light ? 120 : 140, duration: light ? 0.046 : 0.085, type: 'triangle', volume: light ? 0.12 : 0.26 });
			if (!explosive) return;
		} else {
			const concrete = cue.surface === 'concrete';
			const grit = concrete ? 1 : 0.63;
			hitNoise({ at, duration: light ? 0.059 : 0.14, frequency: (light ? 1120 : 1460) * grit, volume: light ? 0.34 : 0.61 });
			hitTone({ at, frequency: light ? 165 : 150, endFrequency: light ? 75 : 52, duration: light ? 0.065 : 0.21, volume: light ? 0.18 : 0.39, type: 'triangle' });
			hitNoise({ at: at + 0.055, duration: light ? 0.045 : 0.15, frequency: (light ? 1420 : 2860) * grit, volume: (light ? 0.08 : 0.25) * grit, type: 'bandpass' });
			if (light) return;
			if (!explosive) {
				hitNoise({ at: at + 0.12, duration: 0.17, frequency: 1900 * grit, volume: 0.24 * grit, type: 'bandpass' });
				return;
			}
		}
		// The crack belongs to each round, while nearby detonations share the low decay.
		if (!claimBlastTail(now, foreground)) return;
		layers = 3;
		const heavy = cue.heavy || cue.family === 'artillery';
		if (cue.surface === 'armor') {
			hitNoise({ at: at + 0.012, duration: heavy ? 0.72 : 0.42, frequency: heavy ? 1200 : 1650, volume: heavy ? 0.64 : 0.53 });
			hitTone({ at, frequency: 111, endFrequency: 33, duration: heavy ? 0.58 : 0.32, volume: heavy ? 0.59 : 0.44 });
		} else {
			hitNoise({ at: at + 0.12, duration: heavy ? 0.29 : 0.17, frequency: cue.surface === 'concrete' ? 1900 : 1200, volume: 0.24, type: 'bandpass' });
			hitTone({ at, frequency: 99, endFrequency: 32, duration: heavy ? 0.56 : 0.33, volume: heavy ? 0.56 : 0.35 });
			hitNoise({ at: at + 0.023, duration: heavy ? 0.63 : 0.37, frequency: 900, volume: heavy ? 0.65 : 0.49 });
		}
	};

	const particleCannon = function (at: number) {
		tone({ at, frequency: 720, endFrequency: 110, duration: 0.36, volume: 0.21, type: 'sawtooth', cutoff: 2600, endCutoff: 500 });
		tone({ at, frequency: 147, endFrequency: 42, duration: 0.5, volume: 0.3, type: 'triangle' });
		noise({ at: at + 0.015, duration: 0.18, volume: 0.17, frequency: 4200, type: 'bandpass' });
	};
	const ambush = function () {
		if (!synth || disposed || !uiActive || muted || !mix.master || !mix.effects || synth.context.state !== 'running') return;
		const at = synth.context.currentTime;
		particleCannon(at);
		particleCannon(at + .19);
		explosion(at + .66, true);
	};

	const play = function (events: readonly CombatEvent[], cues: readonly WeaponCue[] = []) {
		if (!synth || disposed || muted || !active || mix.master === 0 || synth.context.state !== 'running') return;
		if (events.length === 0 && cues.length === 0) return;
		if (phase === 'combat' && events.some(function (event) {
			return event === 'player-hit' || event === 'relay-hit' || event === 'ppc' || event === 'pulse-laser' || event === 'plasma-cannon' || event === 'scattergun' || FIRE_FAMILIES[event] !== undefined;
		})) soundtrack.contact();
		if (mix.effects === 0) return;
		const now = synth.context.currentTime;
		const contacts = cues.filter(function (cue) { return cue.type === 'impact'; });
		const reports = new Set<CombatEvent>();
		const artillery = contacts.filter(function (contact) { return contact.family === 'artillery'; }).length;
		let ordinary = contacts.length - artillery;
		let voicedExplosions = artillery + events.filter(function (event) { return event === 'rig-defeat'; }).length;
		for (const event of events) {
			// Artillery contacts and defeated rigs have their own audio. Consume
			// one matching generic event each so other explosions still play.
			if (event === 'rig-defeat') continue;
			if (event === 'impact' && ordinary > 0) { ordinary--; continue; }
			if (event === 'explosion' && voicedExplosions > 0) { voicedExplosions--; continue; }
			const family = FIRE_FAMILIES[event];
			const launch = family && cues.find(function (cue) { return cue.type === 'fire' && cue.shooter === 0 && cue.family === family; });
			let at = now;
			if (launch) {
				if (reports.has(event)) continue;
				reports.add(event);
				at = firingReportTime(now, launch.time, lastReport.get(event));
				lastReport.set(event, { time: launch.time, onset: at });
			} else if (now - (lastEvent.get(event) ?? -10) < (EVENT_INTERVALS[event] ?? 0.03)) continue;
			lastEvent.set(event, at);
			switch (event) {
				case 'player-hit': {
					const materialHit = contacts.some(hitsPlayer);
					musicDuckUntil = at + 0.4;
					if (!materialHit) tone({ at, frequency: 76, endFrequency: 27, duration: 0.3, volume: 0.4, type: 'triangle' });
					noise({ at, duration: 0.2, volume: materialHit ? 0.18 : 0.32, frequency: 800, type: 'bandpass' });
					break;
				}
				case 'relay-hit':
					musicDuckUntil = at + 0.65;
					tone({ at, frequency: 620, endFrequency: 430, duration: 0.12, volume: 0.12, type: 'triangle' });
					tone({ at: at + 0.17, frequency: 620, endFrequency: 430, duration: 0.18, volume: 0.1, type: 'triangle' });
					break;
				case 'artillery':
					tone({ at, frequency: 880, endFrequency: 330, duration: 0.32, volume: 0.13, type: 'triangle' });
					tone({ at: at + 0.36, frequency: 660, endFrequency: 220, duration: 0.32, volume: 0.1, type: 'triangle' });
					break;
				case 'machine-gun': {
					// Take a different slice of the noise buffer for each stroke of a burst.
					const offset = at % 1;
					noise({ at, frequency: 960, duration: 0.085, volume: 0.34, attack: 0.0025, hold: 0.006, offset, pan: -0.12 });
					tone({ at, frequency: 106, endFrequency: 86, duration: 0.083, volume: 0.19, type: 'triangle', cutoff: 420, attack: 0.002, hold: 0.005 });
					noise({ at: at + 0.024, frequency: 640, duration: 0.042, volume: 0.25, attack: 0.002, offset: offset + 0.29, pan: -0.2 });
					break;
				}
				case 'pulse-laser': {
					if (!strobe.buffer) break;
					const source = synth.context.createBufferSource();
					source.buffer = strobe.buffer;
					source.connect(synth.effectsInput);
					// Six Warm takes, each padded to 200 ms.
					register({ source, nodes: [], bus: 'effects' }, at, .15, strobeTake * .2);
					strobeTake = (strobeTake + 1) % 6;
					break;
				}
				case 'plasma-cannon':
					tone({ at, frequency: 166, endFrequency: 37, duration: .56, volume: .5, type: 'triangle' });
					tone({ at, frequency: 320, endFrequency: 68, duration: .4, volume: .24, type: 'sawtooth', cutoff: 870, endCutoff: 180 });
					noise({ at, frequency: 690, duration: .38, volume: .34, type: 'bandpass' });
					break;
				case 'scattergun':
					noise({ at, frequency: 3800, duration: .11, volume: 1.35, attack: .001, hold: .01 });
					tone({ at, frequency: 122, endFrequency: 45, duration: .23, volume: .62, type: 'triangle' });
					noise({ at: at + .18, frequency: 1850, duration: .08, volume: .36, type: 'bandpass' });
					noise({ at: at + .255, frequency: 3200, duration: .05, volume: .31, type: 'bandpass' });
					break;
				case 'ppc':
					particleCannon(at);
					break;
				case 'cannon':
					// Let the short crack clear before the bass and reflections arrive.
					noise({ at, frequency: 5600, duration: 0.032, volume: 1.4, attack: 0.0005, hold: 0.005 });
					noise({ at: at + 0.002, frequency: 1600, duration: 0.044, volume: 1.6, attack: 0.0006, hold: 0.007, offset: 0.91 });
					noise({ at: at + 0.016, frequency: 1150, duration: 0.25, volume: 1, attack: 0.004, hold: 0.014, offset: 0.22 });
					tone({ at: at + 0.017, frequency: 88, endFrequency: 58, duration: 0.29, volume: 0.66, type: 'triangle', attack: 0.004, hold: 0.022 });
					noise({ at: at + 0.05, frequency: 700, duration: 0.32, volume: 0.63, attack: 0.008, hold: 0.015, pan: -0.14 });
					noise({ at: at + 0.082, frequency: 1150, duration: 0.13, volume: 0.23, type: 'bandpass', pan: 0.17 });
					break;
				case 'rocket':
				case 'missile': {
					const heavy = cues.some(function (cue) { return cue.type === 'fire' && cue.shooter === 0 && cue.family === event && cue.heavy; });
					if (event === 'rocket') {
						noise({ at, duration: 0.25, volume: 0.24, frequency: 980, type: 'bandpass' });
						tone({ at, frequency: 96, endFrequency: 48, duration: 0.18, volume: 0.18, type: 'triangle' });
					} else {
						noise({ at, duration: 0.32, volume: 0.22, frequency: 2400, type: 'bandpass', pan: 0.18 });
						tone({ at, frequency: 115, endFrequency: 420, duration: 0.24, volume: 0.09, type: 'sawtooth', cutoff: 950, pan: -0.18 });
					}
					noise({ at: at + 0.012, duration: event === 'missile' ? 0.28 : 0.16, frequency: heavy ? 1050 : 1680, volume: 0.32, pan: -0.36 });
					break;
				}
				case 'impact':
					noise({ at, duration: 0.13, volume: 0.34, frequency: 3600, type: 'bandpass' });
					tone({ at, frequency: 560, endFrequency: 155, duration: 0.11, volume: 0.16, type: 'triangle' });
					tone({ at, frequency: 105, endFrequency: 47, duration: 0.16, volume: 0.16 });
					break;
				case 'explosion':
					explosion(at, claimBlastTail(at));
					break;
				case 'coolant':
					noise({ at, duration: 0.95, volume: 0.33, frequency: 4800, type: 'highpass', pan: -0.25 });
					noise({ at: at + 0.06, duration: 0.8, volume: 0.28, frequency: 3600, type: 'bandpass', pan: 0.25 });
					tone({ at, frequency: 780, endFrequency: 260, duration: 0.4, volume: 0.07 });
					break;
				case 'objective-complete':
					for (const [index, note] of [74, 81, 86].entries()) tone({ at: at + index * 0.085, frequency: frequency(note), duration: 0.24, volume: 0.12, type: 'triangle', cutoff: 2200 });
					break;
				case 'overheat':
					for (let index = 0; index < 3; index++) tone({ at: at + index * 0.19, frequency: 230, endFrequency: 195, duration: 0.12, volume: 0.15, type: 'square', cutoff: 850 });
					noise({ at, duration: 0.7, volume: 0.13, frequency: 2400, type: 'highpass' });
					break;
				case 'wave':
					noise({ at, duration: 0.075, volume: 0.08, frequency: 1800, type: 'bandpass' });
					tone({ at, frequency: frequency(62), duration: 0.2, volume: 0.15, type: 'triangle' });
					tone({ at: at + 0.23, frequency: frequency(69), duration: 0.45, volume: 0.13, type: 'triangle' });
					break;
				case 'victory':
					for (const [index, note] of [62, 65, 69, 74].entries()) tone({ at: at + index * 0.16, frequency: frequency(note), duration: 0.85, volume: 0.14, type: 'triangle', attack: 0.025, cutoff: 1800, pan: (index - 1.5) * 0.15 });
					break;
				case 'defeat':
					tone({ at, frequency: frequency(50), endFrequency: frequency(38), duration: 1.2, volume: 0.22, type: 'sawtooth', cutoff: 600, endCutoff: 130 });
					tone({ at: at + 0.3, frequency: frequency(45), endFrequency: frequency(33), duration: 1, volume: 0.16, type: 'triangle' });
					noise({ at, duration: 0.9, volume: 0.13, frequency: 1400 });
					break;
			}
		}
		contacts.sort(function (a, b) { return contactPriority(b) - contactPriority(a); });
		const foreground = contacts.filter(function (contact) { return contactPriority(contact) > 0; }).length;
		// Four six-round banks fit in the contact bus. For a broadside, thin out the
		// layers of each attack so the first rounds survive until they are heard.
		const { first, count: audible, spacing } = reserveImpactOnsets(now, nextContact, foreground);
		const layers = audible > 12 ? 1 : audible > 6 ? 2 : Infinity;
		contacts.forEach(function (contact, index) {
			if (index < audible) {
				const onset = first + index * spacing;
				playContact(contact, now, onset, layers);
				nextContact = onset + spacing;
			} else if (index >= foreground && nextContact <= now + 0.045) {
				const onset = Math.max(now, nextContact);
				playContact(contact, now, onset, Infinity);
				nextContact = onset + 0.022;
			}
		});
	};

	const dispose = async function () {
		if (disposed) return;
		disposed = true; active = false; clearVoices();
		recordingRequests.abort();
		soundtrack.release();
		for (const recording of recordings) delete recording.buffer;
		if (!synth) return;
		const current = synth; synth = undefined;
		for (const source of [current.engine, current.mechanical]) {
			source.stop(); source.disconnect();
		}
		for (const node of current.nodes) node.disconnect();
		if (current.context.state !== 'closed') await current.context.close();
	};
	return { unlock, status, cue, launchCue, footstep, typeText, ambush, setMuted, setMix, reset, beginSortie, update, play, armorBurst, dispose };
};

import type { AudioFrame } from './audio';

const ROTATION = ['red-clay', 'cut-bank', 'relay-blackout', 'iron-dividend'] as const;
type Song = typeof ROTATION[number] | 'wayfarer-come-in' | 'homebound' | 'empty-seat';

export const loadAudio = async function (context: AudioContext, file: string, signal: AbortSignal) {
	try {
		const response = await fetch(`./audio/${file}`, { signal });
		if (!response.ok) throw new Error(`HTTP ${response.status}`);
		const data = await response.arrayBuffer();
		if (signal.aborted) return;
		const buffer = await context.decodeAudioData(data);
		return signal.aborted ? undefined : buffer;
	} catch (error) {
		if (!signal.aborted) console.warn(`Could not load ${file}.`, error);
		return undefined;
	}
};

interface Track {
	song: Song;
	request: AbortController;
	startedLoading: number;
	loop: boolean;
	base?: AudioBuffer;
	drive?: AudioBuffer;
	loadingDrive: boolean;
	failed?: boolean;
}

const loadTrack = function (context: AudioContext, song: Song) {
	const request = new AbortController();
	const loop = song !== 'homebound' && song !== 'empty-seat';
	const layered = loop && song !== 'wayfarer-come-in';
	const track: Track = { song, request, loop, startedLoading: context.currentTime, loadingDrive: layered };
	void loadAudio(context, `${song}.mp3`, request.signal).then(function (base) {
		if (request.signal.aborted) return;
		if (base) track.base = base;
		else { track.failed = true; request.abort(); }
	});
	if (layered) {
		void loadAudio(context, `${song}-drive.mp3`, request.signal).then(function (drive) {
			track.loadingDrive = false;
			if (drive && !request.signal.aborted) track.drive = drive;
		});
	}
	return track;
};

const startPart = function (context: AudioContext, destination: GainNode, buffer: AudioBuffer, loop: boolean, at: number, offset: number, level: number) {
	const source = context.createBufferSource();
	source.buffer = buffer;
	source.loop = loop;
	const gain = context.createGain();
	gain.gain.setValueAtTime(0, at);
	gain.gain.linearRampToValueAtTime(level, at + 0.025);
	source.connect(gain).connect(destination);
	source.onended = function () { source.disconnect(); gain.disconnect(); };
	source.start(at, offset);
	const stop = function () {
		const now = context.currentTime;
		gain.gain.cancelScheduledValues(now);
		gain.gain.setTargetAtTime(0, now, 0.005);
		source.stop(now + 0.025);
	};
	return { context, gain: gain.gain, start: at, stop };
};

interface Playback {
	origin: number;
	base: ReturnType<typeof startPart>;
	drive: ReturnType<typeof startPart> | undefined;
	level: number;
}

export const createSoundtrack = function () {
	let next = 0;
	let sortie: typeof ROTATION[number] = ROTATION[0];
	let track: Track | undefined;
	let playing: Playback | undefined;
	let launchPart: ReturnType<typeof startPart> | undefined;
	// Elapsed musical time keeps the contact hold and the two sources together through pauses.
	let elapsed = 0;
	let contactUntil = 0;
	const position = function () {
		return playing ? Math.max(elapsed, playing.base.context.currentTime - playing.origin) : elapsed;
	};
	const pause = function () {
		launchPart?.stop();
		launchPart = undefined;
		if (!playing) return;
		elapsed = position();
		playing.base.stop();
		playing.drive?.stop();
		playing = undefined;
	};
	const rewind = function () {
		pause();
		elapsed = 0;
		contactUntil = 0;
	};
	const release = function () {
		rewind();
		track?.request.abort();
		track = undefined;
	};
	const beginSortie = function () {
		release();
		sortie = ROTATION[next] ?? ROTATION[0];
		next = (next + 1) % ROTATION.length;
	};
	const contact = function () { contactUntil = position() + 8; };
	const prepare = function (context: AudioContext, song: Song = sortie) {
		if (track?.song !== song) {
			release();
			track = loadTrack(context, song);
		}
		return track;
	};
	const launch = function (context: AudioContext, destination: GainNode, buffer: AudioBuffer | undefined, time: number | undefined) {
		// Keep the combat layers loading independently of the one-shot launch score.
		prepare(context);
		if (!buffer || launchPart || time === undefined || !Number.isFinite(time) || time < 0 || time >= buffer.duration) return;
		// Late loads and resumes join the cinematic at its current position.
		launchPart = startPart(context, destination, buffer, false, context.currentTime, time, 1);
	};
	const update = function (context: AudioContext, destination: GainNode, frame: AudioFrame, clearFallback: () => void) {
		const song = frame.phase === 'briefing' ? 'wayfarer-come-in'
			: frame.phase === 'result' ? (frame.victory ? 'homebound' : 'empty-seat')
			: frame.theme === 'pursuit' ? 'relay-blackout' : sortie;
		const current = prepare(context, song);
		const at = context.currentTime;
		// Avoid a flash of synthesized music on a warm load. Fall back for a slow or failed request.
		if (!current.failed && (!current.base || current.loadingDrive) && at - current.startedLoading < 0.75) return true;
		if (!current.base) return false;
		if (frame.laser) contact();
		const level = frame.theme === 'pursuit' || position() < contactUntil ? 1 : frame.extracting ? 0.68 : 0.36;
		// Schedule both sources ahead of the audio thread on a single clock.
		const start = at + 0.02;
		if (!playing) {
			if (!current.loop && elapsed >= current.base.duration) return true;
			clearFallback();
			const base = startPart(context, destination, current.base, current.loop, start, elapsed % current.base.duration, 1);
			playing = { base, drive: undefined, level, origin: start - elapsed };
		}
		// A late rhythm part can join on the correct beat. Never let a mismatched loop drift.
		if (!playing.drive && current.drive && current.drive.length === current.base.length) {
			const offset = (start - playing.origin) % current.base.duration;
			playing.drive = startPart(context, destination, current.drive, true, start, offset, level);
			playing.level = level;
		} else if (playing.drive && playing.level !== level) {
			playing.drive.gain.setTargetAtTime(level, Math.max(at, playing.drive.start + 0.025), level > playing.level ? 0.3 : 1.4);
			playing.level = level;
		}
		return true;
	};
	return { beginSortie, launch, update, contact, pause, rewind, release };
};

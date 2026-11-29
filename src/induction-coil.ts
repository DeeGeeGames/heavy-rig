// The audition was level-matched to the previous ARC at the effects input.
const MIX_TRIM = 0.915;

export const createInductionCoil = function (context: BaseAudioContext, output: AudioNode) {
	const stops = new Set<() => void>();
	const strike = function (at: number, initialHeat: number) {
		const mix = new GainNode(context, { gain: MIX_TRIM });
		mix.connect(output);
		const heat = new ConstantSourceNode(context, { offset: initialHeat });
		const pitch = new ConstantSourceNode(context, { offset: 217 });
		pitch.offset.setTargetAtTime(118, at, 0.053);
		const bend = new GainNode(context);
		pitch.connect(bend);

		const modulate = function (source: AudioNode, amount: number, parameter: AudioParam) {
			source.connect(new GainNode(context, { gain: amount })).connect(parameter);
		};
		modulate(heat, 0.75, pitch.offset);
		const sources: AudioScheduledSourceNode[] = [heat, pitch];
		const winding = function (type: OscillatorType, ratio: number, destination: AudioNode) {
			const oscillator = new OscillatorNode(context, { type, frequency: 0 });
			modulate(bend, ratio, oscillator.frequency);
			oscillator.connect(destination);
			sources.push(oscillator);
			return oscillator;
		};
		const tails: { gain: AudioParam; seconds: number }[] = [];
		const layer = function (peak: number, attack: number, settle: number, sustain: number, release: number) {
			const level = new GainNode(context, { gain: 0 });
			level.gain.setValueAtTime(0, at);
			level.gain.linearRampToValueAtTime(peak, at + attack);
			level.gain.exponentialRampToValueAtTime(peak * sustain, at + settle);
			// A separate release gain lets a tap end during the attack without a jump in level.
			const tail = new GainNode(context);
			level.connect(tail).connect(mix);
			tails.push({ gain: tail.gain, seconds: release });
			return level;
		};

		winding('triangle', 1, layer(0.055, 0.012, 0.130, 0.70, 0.190));
		const hum = new GainNode(context, { gain: 0.65 });
		hum.connect(layer(0.102, 0.007, 0.130, 0.83, 0.172));
		const carrier = winding('sine', 3.02, hum);
		const flux = new GainNode(context, { gain: 443 });
		flux.gain.setTargetAtTime(258, at, 0.115);
		modulate(heat, 1.9, flux.gain);
		winding('sine', 2, flux);
		flux.connect(carrier.frequency);

		const cavity = new BiquadFilterNode(context, { type: 'bandpass', frequency: 2170, Q: 2.5 });
		cavity.frequency.setTargetAtTime(1160, at, 0.078);
		modulate(heat, 8.5, cavity.frequency);
		winding('sawtooth', 2.005, cavity);
		cavity.connect(layer(0.124, 0.007, 0.106, 0.79, 0.150));

		// One pulse drives both the electric hum and the metallic resonance.
		const pulse = new OscillatorNode(context, { frequency: 10.4 });
		pulse.frequency.setTargetAtTime(12.9, at, 0.27);
		modulate(heat, 0.12, pulse.frequency);
		modulate(pulse, 0.34, hum.gain);
		modulate(pulse, 345, cavity.frequency);
		sources.push(pulse);
		for (const source of sources) source.start(at);

		let endsAt = Infinity;
		const stopSources = function (when: number) {
			endsAt = when;
			for (const source of sources) source.stop(when);
		};
		const stop = function () {
			const now = context.currentTime;
			const end = Math.min(endsAt, now + 0.008);
			if (end <= now) return;
			mix.gain.setValueAtTime(MIX_TRIM, now);
			mix.gain.linearRampToValueAtTime(0, end);
			stopSources(end);
		};
		stops.add(stop);
		heat.onended = function () { mix.disconnect(); stops.delete(stop); };
		const release = function (when: number) {
			bend.gain.setTargetAtTime(0.59, when, 0.049);
			for (const tail of tails) tail.gain.setTargetAtTime(0, when, tail.seconds / Math.log(1000));
			stopSources(when + 0.2);
		};
		return { heat: heat.offset, release };
	};

	let held: ReturnType<typeof strike> | undefined;
	const update = function (at: number, firing: boolean, heat: number) {
		if (!firing) {
			held?.release(at);
			held = undefined;
		} else if (held) {
			held.heat.setTargetAtTime(heat, at, 0.008);
		} else {
			held = strike(at, heat);
		}
	};
	const clear = function () {
		held = undefined;
		for (const stop of stops) stop();
		stops.clear();
	};
	return { update, clear };
};

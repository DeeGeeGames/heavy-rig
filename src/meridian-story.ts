import { html, render } from 'lit-html';
import type { Campaign } from './campaign';
import { createDialogue } from './dialogue';
import { BREAKOUT_LINES, COLD_OPEN_LINES, INTRO_LINES, SADDLE_LINES } from './intro';
import { bindPilotPortrait } from './pilot-portraits/portrait';
import { getPilot } from './pilots';

type BridgeScene = NonNullable<NonNullable<Campaign['meridian']>['scene']>;
export type NarrativePart = 'before' | 'after' | 'cold' | 'incident' | BridgeScene;

const ambush = 'Convoy · Two hits through the lead cab! Get off the road! Get off the—';
const salvage = 'Iona · We’ve got a salvage claim on B-17. Bare hull, no guns. It’ll cost a fortune to bring it back.';
export const isSalvageLine = function (line: string) { return line === salvage; };
const register = 'Iona · The registry wants a company name. What do I put down?';

export const narrativeLines = function (part: NarrativePart, campaign: Campaign): readonly string[] {
	switch (part) {
		case 'before': return INTRO_LINES;
		case 'after': return SADDLE_LINES;
		case 'cold': return [...COLD_OPEN_LINES, 'MERIDIAN  /  SIX WEEKS EARLIER'];
		case 'incident': return [
			'CONTRACT COMPLETE  /  AWAITING PAYMENT',
			'Convoy · Yard dispatch, this is Six. We’ve got a rig on the road. White stripe. Is that one of ours?',
			ambush,
			'Flint · Commander? What the hell are you doing?',
			'Commander · I’m standing on the service deck.',
			'Flint · Then who’s in the Blackstep?',
			'Voss · Security, detain the mercenary.',
			'Iona · Commander? We’re losing your signal. Commander!',
			'MERIDIAN  /  PRESENT DAY',
			...BREAKOUT_LINES,
		];
		case 'home': return [
			'Iona · Wayfarer to stolen rig. We got your signal, Commander.',
			'CHAPTER ONE  /  STOLEN FREEDOM',
			'Iona · Six weeks. Do you have any idea how expensive it is to keep this ship in orbit for six weeks?',
			'Commander · Good to see you too.',
			'Iona · The others left. I sold our last two rigs to keep the lights on. We’ve got 750 credits left.',
			'Commander · And a rig.',
			'Iona · Apparently.',
			'Iona · Engineering patched it up. Voss put your name on the kill order. The Combine says you murdered the drivers.',
			'Commander · Why that convoy?',
			'Iona · They had the deeds to the yard. Every worker on Meridian was about to become a part owner.',
			'Commander · Flint opened my cell. She knows I didn’t do it.',
			'Iona · She sent your signal, too. Now they’re hunting her down at the freight terminal. I’ve marked the job on the bridge.',
			register,
		];
		case 'rescue': {
			const delivery = campaign.meridian?.delivery;
			const rig = campaign.meridian?.starter === 'kestrel' ? 'Specter' : 'Kestrel';
			return [
				'Flint · You know, I was planning to retire from the test-pilot business anyway. Got any openings?',
				'Commander · Depends. What happened to your rig?',
				delivery?.rig === false ? 'Iona · No free berth. We had to leave the rig behind.' :
					`Iona · We hauled her ${rig} aboard at 65% integrity. Engineering can patch it up.`,
				delivery?.pod === false ? 'Iona · We had no room for another drop pod.' : 'Iona · We got her drop pod, too. We can put two rigs on the ground again.',
				'Flint · Five hundred gets you my signature. And a lead. I copied the yard cameras before Voss wiped them. The freight drivers know where the tape went.',
				'Iona · Hire Flint in Recruitment if you want her on your wing. Pick a rig for her in Squad before you launch.',
			];
		}
		case 'freight': return [
			'Flint · The courier took the tape to Cinder. I’d feel better about that if anyone could raise her.',
			'Iona · Two bids just came in for the same yard. The workers found a copy of the deed. They need cover while they file it.',
			'Flint · My father welded the roof on that place. He still has to pay rent for his bench.',
			'Iona · The Accord wants the site for a relay. They’ll clear the workers out before you hit the registry. They’ll also make our warrant disappear.',
			'Commander · And if we do that, who owns the yard?',
			'Flint · Anyone but us.',
		];
		case 'epilogue': return [
			campaign.meridian?.verdict === 'freeholds'
				? 'Flint · The first thing they did was take the locks off the tool cages. They’ll knock a fifth off our repair bills here on Meridian.'
				: 'Iona · The workers got out. The Accord fenced off the yard. Our warrant’s gone, and their specialist energy stock is open to us on Meridian.',
			...(campaign.meridian?.b17 === 'pending' ? [salvage] : []),
			'Iona · Commander. I found Flint’s courier.',
			'Commander · Where?',
			'Iona · Cinder. Or what’s left of it. The Accord’s offering a recovery contract. They want the flight recorder.',
			'Flint · That recorder could clear your name.',
			'Iona · Which makes me wonder why the Accord wants it so badly.',
			'CHAPTER ONE COMPLETE  /  STOLEN FREEDOM',
			'CHAPTER TWO  /  THE CINDER SIGNAL',
		];
	}
};

export const isAmbush = function (line: string) { return line === ambush; };
export const isRegistration = function (line: string) { return line === register; };

const contact = function (speaker: string) {
	switch (speaker) {
		case 'Flint': return { name: 'Mara “Flint” Venn', role: 'Test pilot', pilot: getPilot('flint') };
		case 'Iona': return { name: 'Iona Vale', role: 'Wayfarer signals', pilot: { id: 'iona', gender: 'female' } } as const;
		case 'Voss': return { name: 'Halden Voss', role: 'Combine director', pilot: { id: 'voss', gender: 'male' } } as const;
		case 'Unknown': return { name: 'Unknown', role: 'Broken signal', pilot: undefined };
		case 'Commander': return { name: speaker, role: 'Wayfarer', pilot: getPilot('player') };
		default: return { name: speaker, role: 'Meridian', pilot: undefined };
	}
};

export const storySpeaker = function (line: string) {
	const delimiter = line.indexOf(' · ');
	return delimiter < 0 ? '' : line.slice(0, delimiter);
};
// Keep the speaker off the typewriter clock, including the terminal sound.
export const storyDialogue = function (lines: readonly string[], pacing: 'timed' | 'manual') {
	const text = lines.map(function (line) {
		const speaker = storySpeaker(line);
		return speaker ? line.slice(speaker.length + 3) : line;
	});
	return Object.assign(createDialogue(text, pacing), { lines });
};

export const renderContact = function (root: HTMLElement, speaker: string, message?: string) {
	const { name, role, pilot } = contact(speaker);
	render(html`${pilot ? html`<img ${bindPilotPortrait(pilot)} alt="">` : ''}
		<div><b>${name}</b>${message ? html`<span>${message}</span>` : html`<small>${role}</small>`}</div>`, root);
};

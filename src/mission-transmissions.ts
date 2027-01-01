import type { Contract, FactionId, MissionKind } from './campaign-types';
import type { AuthoredStep } from './contract-chains';
import { isContainment } from './infestation';
import { isLifeline, isMeridianPatrol } from './lifeline';
import { getContact, primaryContacts, type MissionContact } from './mission-contacts';
import { mixSeed } from './universe';

interface Transmission {
	readonly contact: MissionContact;
	readonly pitch: string;
	readonly onWin?: string;
	readonly onLoss?: string;
}

type Representative = typeof primaryContacts[FactionId];
type Subject = MissionKind | 'duel' | 'warzone' | 'containment' | 'reconciliation' | 'won' | 'lost';
type Reply = Required<Pick<Transmission, 'onWin' | 'onLoss'>>;
type Voice = Readonly<Record<Subject, readonly [string, string]>> & {
	readonly containmentReply: Reply;
	readonly reconciliationReply: Reply;
};

// Keep these motives independent of the orders and terms. The same speaker
// may be hiring against a rival power, an occupying garrison or a pirate band.
const voices = {
	abadi: {
		defend: [
			'That relay is the only warning those settlements get before a raid. I’ve got family out there, Commander.',
			'The folks who put up that mast passed a hat to pay for it. They’ve passed it again to hire you.',
		],
		escort: [
			'I know those drivers by the sound of their engines. I’d like to hear them coming up the road again.',
			'One of those drivers taught me to double-clutch. She’ll tell you she can make the run alone. She can’t.',
		],
		demolition: [
			'That plant runs day and night. Every shift turns out more of what they use to push us off our land.',
			'They took the ground, put up a fence and sent us a bill for the fence. I want that plant gone.',
		],
		assassination: [
			'Every time we get a road open, the same commander sends a patrol to close it.',
			'That officer has a list of settlements to visit. I’ve seen what was left of the first one.',
		],
		clearance: [
			'People used to walk that stretch to market. Now even the water truck needs armor.',
			'We’ve been sending the kids the long way round. I’d like to give them their road back.',
		],
		raid: [
			'They’ve got stores to last the season. We’ve got enough to make them regret keeping it all above ground.',
			'Our crews can stand up to a patrol. It’s the fresh one that comes in behind it that breaks us.',
		],
		recovery: [
			'We’ve been guessing where they’ll turn up next. That little box could save us a lot of empty chairs.',
			'Our scouts risked their necks to find that cache. I promised we’d get some use out of it.',
		],
		acquisition: [
			'Our gunners can hit a fence post from here. I need them certain whose fence it is.',
			'I’ve got people counting on a clean strike. Give our gunners marks they can trust.',
		],
		duel: [
			'One rig has a whole road scared still. The drivers have started sleeping in their cabs.',
			'That pilot charges a toll in water. The next truck through is carrying the last of ours.',
		],
		warzone: [
			'Every gun you draw out there is one less pointing at our homes. Watch your way back.',
			'We can hold the town if you keep their reserves busy. Come home when you’ve done enough.',
		],
		containment: [
			'The road started moving under the evac trucks. I’m still on the line with the lead driver.',
			'There’s a whole settlement waiting on the wrong side of that nest. I gave them your call sign.',
		],
		reconciliation: [
			'You’ve got some fences to mend here. Bringing back what the smugglers took would be a start.',
			'The crews agreed to hear you out if you bring their cargo home. That took some doing.',
		],
		containmentReply: { onWin: 'One less nest for those families to pass on the way out.', onLoss: 'The drivers are turning back. I’ll stay on the radio with them.' },
		reconciliationReply: { onWin: 'The crews got their cargo. I made sure they knew who brought it.', onLoss: 'The crews are still waiting for their shipment.' },
		won: ['I read your company name out at the meeting. You should’ve heard the room.', 'The watch just stood down. First hot supper in days.'],
		lost: ['I’ll put the word out. Nobody goes back out there alone.', 'I’ve got some hard calls to make. Glad your people made it back.'],
	},
	pike: {
		defend: [
			'I priced a replacement relay. Then I priced a day without one. You’ll find your fee quite safe.',
			'The mast is cheap. The hours we lose while the line is down are ruinous.',
		],
		escort: [
			'That load is already on the production schedule. A late delivery idles an entire shift.',
			'I have three trucks on the books and a yard full of people on the clock. I dislike paying people to wait.',
		],
		demolition: [
			'Their plant is running at capacity. I’d like that figure revised down to zero.',
			'My engineers put the lead time on a replacement at six months. We could do a great deal with six months.',
		],
		assassination: [
			'Command staff take years to train. Their vehicles, regrettably, are much easier to replace.',
			'One competent officer is costing us more than the rest of that outfit combined. I’ve circled the expense.',
		],
		clearance: [
			'Security losses have overtaken payroll. I’ve been given considerable latitude to correct that.',
			'I can’t put a survey crew on that ground while those guns are active. The drills are already rented.',
		],
		raid: [
			'A full depot costs the same to hit as an empty one. Our timing is excellent.',
			'They buy in bulk. Sensible, right up until someone gets the addresses.',
		],
		recovery: [
			'I’ve spent a fortune trying to reconstruct those records. The original just turned up.',
			'Our auditors want a paper trail. The only copy is sitting in that cache.',
		],
		acquisition: [
			'We can afford the shells. We cannot afford to rebuild everything around the target.',
			'The last crew gave us coordinates to the nearest kilometer. My demolition budget is a little tighter than that.',
		],
		duel: [
			'One pilot has stopped an entire freight shift. I almost admire the efficiency.',
			'Every idle truck on that road is billing us by the hour. The rig at the junction is the common expense.',
		],
		warzone: [
			'Their reserves look inexhaustible. I’ve seen the invoices. They’re not.',
			'I’ve priced the reserve units individually. You can decide when the wear on your rigs outweighs the return.',
		],
		containment: [
			'I signed off on an evacuation this morning. The road collapsed under the first truck. I need that nest dealt with.',
			'The crews are worth more to us than the mine. Get the nest off their escape route.',
		],
		reconciliation: [
			'Return the missing consignment and I can make a case for putting you back on the vendor list.',
			'Recover the stolen cargo. A credit on your side of the ledger would help my argument considerably.',
		],
		containmentReply: { onWin: 'One nest down. I’m sending the survey crew’s hazard claims straight through.', onLoss: 'The nest held. I’m requisitioning another set of ground scanners.' },
		reconciliationReply: { onWin: 'I have a receipt for the cargo. That gives us something to discuss.', onLoss: 'The consignment is still on my books as a loss.' },
		won: ['Under estimate. I’m keeping your number.', 'I’ve struck a line from tomorrow’s loss report. A rare pleasure.'],
		lost: ['I’ll reopen the contingency fund.', 'I’m carrying this one over to the next shift. They’ll be delighted.'],
	},
	sen: {
		defend: [
			'Whoever holds that relay decides what gets through. I’d like us to keep the microphone.',
			'Most of the traffic through that relay is perfectly ordinary. The rest is why I called you.',
		],
		escort: [
			'Someone has been listening to dispatch. Let’s give them a rather different convoy than they expect.',
			'We went to some trouble to keep this shipment off the air. Apparently we missed a channel.',
		],
		demolition: [
			'The plant manager reports directly to command. I’d like to hear how they explain the loss.',
			'They’ve assured their people that site is beyond our reach. I’d welcome a brief correction.',
		],
		assassination: [
			'We’ve spent weeks putting a name to that voice. Now we have a position to go with it.',
			'Listen to their net long enough and you learn which voice everyone waits for. We’ve marked it.',
		],
		clearance: [
			'Every patrol in the district files a radio check. I’m looking forward to a quiet evening.',
			'They’re using these positions to watch the approaches. We have traffic coming through that values its privacy.',
		],
		raid: [
			'An obliging quartermaster sent the entire supply list in the clear. We’ve plotted the entries for you.',
			'They can change their codes overnight. Moving all those supplies takes rather longer.',
		],
		recovery: [
			'Someone went to considerable trouble to keep that data off the network. Naturally, I’m interested.',
			'I have two accounts of what happened here. That cache should tell me which of my sources is lying.',
		],
		acquisition: [
			'Our orbital picture contains a few very convincing decoys. I’d prefer a second opinion from the ground.',
			'The signal from each beacon will settle a small dispute between our analysts and the people firing the guns.',
		],
		duel: [
			'That pilot keeps broadcasting an open challenge. I’ve taken the liberty of forwarding it to you.',
			'Every driver reports the same rig at the crossing. For once, my sources agree.',
		],
		warzone: [
			'Their reserve channel just lit up. I’d like to know how deep that roster really goes.',
			'Every unit they send after you gives away another call sign. We’ll be listening.',
		],
		containment: [
			'We’ve isolated the clicking under the distress call. It’s coming from beneath the evacuation route.',
			'I can still hear the evac crews. So can the thing under the road.',
		],
		reconciliation: [
			'Bring back the stolen cargo. I may be able to get someone to answer when you call again.',
			'Recover that consignment and I’ll reopen a channel. What you say on it is up to you.',
		],
		containmentReply: { onWin: 'That clicking stopped on one of the channels. I can hear the evac crews again.', onLoss: 'I’ve lost the road sensors. The nest is still transmitting loud and clear.' },
		reconciliationReply: { onWin: 'The cargo has been accounted for. I’ve passed your name along.', onLoss: 'My contacts won’t take this any further without the shipment.' },
		won: ['Confirmation came in from the other side first. They sound quite upset.', 'The official account will leave your name out. You’ll have my thanks in private.'],
		lost: ['I’ll see what we can learn from the traffic afterward.', 'The other side is telling quite a story. I’d like your version.'],
	},
	ortiz: {
		defend: [
			'Our people report in through that relay. I need to know what they see.',
			'When I give an order, I expect an answer. That requires a working uplink.',
		],
		escort: [
			'The column has its route. My next move depends on what rolls off those trucks at the far end.',
			'Three haulers. No armor worth mentioning. You’re the heavy element of this convoy.',
		],
		demolition: [
			'They can outproduce us here. They have one plant to thank for that.',
			'My advance stalls as long as that plant keeps feeding the line. Take it out of the equation.',
		],
		assassination: [
			'Their commander keeps a tight grip on the field. Let’s see how the units below handle a little initiative.',
			'We’ve identified the officer who broke our last advance. You have the mark.',
		],
		clearance: [
			'Our next column needs room to maneuver. Those positions have the approaches covered.',
			'Last patrol through here took fire from both flanks. I won’t send another until the ground is clear.',
		],
		raid: [
			'Their supply posts are spread thin. Hit them before the garrisons can cover for each other.',
			'I want their next advance to run dry before it starts. These stores make it possible.',
		],
		recovery: [
			'Our scouts found a gap in their screen. The file in that cache should tell me whether to push through it.',
			'I have units ready to move and an incomplete picture of the ground ahead. That cache fills the gap.',
		],
		acquisition: [
			'The guns are laid in. Your beacons give us the last correction before we fire.',
			'Strike crews are standing by. Put the marks on the ground and I’ll handle the rest.',
		],
		duel: [
			'One hostile rig controls the junction. You have the weight to shift it.',
			'That pilot has the range on every approach. Make the first shot count.',
		],
		warzone: [
			'Force them to commit their reserves here. I want their other positions short of armor.',
			'They’ll reinforce as fast as you can cut them down. Keep a line open to pickup.',
		],
		containment: [
			'The evacuation column is halted. The matriarch is under the route. You’re my best shot at opening it.',
			'We drew the drones away twice. Both times the nest sent more. Go for the source.',
		],
		reconciliation: [
			'The smugglers took our cargo. Recover it and I’ll request a review of your record.',
			'You want another chance with this command. Start by bringing that stolen load back.',
		],
		containmentReply: { onWin: 'Matriarch kill confirmed. I’m updating the evac crews.', onLoss: 'The nest is still active. I’ve ordered the column to hold.' },
		reconciliationReply: { onWin: 'Cargo secured. Your service goes on the record.', onLoss: 'No cargo, no change to your record.' },
		won: ['Confirmed. The next watch can stand down.', 'Good work. Your crew gets a mention in my dispatch.'],
		lost: ['Operation closed. I’ll pull the forward teams back.', 'I need your field report before I commit another unit.'],
	},
	pell: {
		defend: [
			'A shipper without a relay has to take a buyer at their word. Can you imagine?',
			'I’ve paid good money for reports from that relay. I expect them to keep coming.',
		],
		escort: [
			'I sold that cargo twice on the way here. Be a shame if it never made it to the third buyer.',
			'Three drivers, three loads, one very nervous freight broker. That last one would be me.',
		],
		demolition: [
			'That outfit has been undercutting every yard in the district. I hear they’ve only got the one plant.',
			'The owners of that plant turned down my offer. Our competitors have made a much more interesting one.',
		],
		assassination: [
			'That commander has a knack for finding my best cargo. The insurers are starting to ask questions.',
			'One officer has cost me six good runs. The captains clubbed together for this one.',
		],
		clearance: [
			'There’s a fine road through there. Pity about all the guns pointed at it.',
			'I’ve got a queue of freighters bidding for the first run through. Somebody has to open the bidding.',
		],
		raid: [
			'Take those stores off the market and watch who comes knocking at my door tomorrow.',
			'They’ve been stockpiling along our routes. I know because we hauled half of it for them.',
		],
		recovery: [
			'Someone left a very valuable bit of information lying around. I’d like first refusal.',
			'I know a buyer for what’s in that cache. I’d rather they didn’t meet the seller.',
		],
		acquisition: [
			'My captains want a clean strike before they sail. The strike crews want better marks. Here we are.',
			'I’ve seen what a loose shot does to a freight yard. Those beacons are cheap insurance.',
		],
		duel: [
			'One rig at a crossroads and suddenly everybody’s paying a toll. I wish I’d thought of it.',
			'The detour costs more in fuel than the freight’s worth. Time to buy the short road back.',
		],
		warzone: [
			'The captains put up a bounty fund. The longer you keep those reserves busy, the more trade we slip through.',
			'My advice? Keep an eye on the repair bill while you’re counting bounties.',
		],
		containment: [
			'My drivers are packing evacuees into empty freight bins. Now there’s a nest between them and the port.',
			'I’ve got every spare hauler running people out. Can’t get a single one past that nest.',
		],
		reconciliation: [
			'Find my missing cargo and I’ll get you a seat at the table again. I can promise you a chair, at least.',
			'The smugglers have my goods. You’ve got a reputation to repair. I see a deal here.',
		],
		containmentReply: { onWin: 'One fewer nest. I’ll take every bit of good news I can get.', onLoss: 'The road’s still crawling. I’ll find somewhere to put these people up.' },
		reconciliationReply: { onWin: 'Goods received. I’ll see who’s willing to talk.', onLoss: 'Hard to put in a good word with the goods still missing.' },
		won: ['I owe you a drink. Keep the receipt.', 'I’ve had two captains ask who I hired. Told them to get in line.'],
		lost: ['I’ll call the insurers. They know my voice by now.', 'There goes my margin. At least your crew got out.'],
	},
	quinn: {
		defend: [
			'That mast carries the watch bell to the outer halls. In the quiet before a raid, a minute is a lifetime.',
			'When the relay goes silent we seal the gates. Some of our people are still outside.',
		],
		escort: [
			'We give shelter to every driver who reaches our gates. Today I need someone to meet them on the road.',
			'The drivers left tokens with the watch before they set out. I intend to give them back in person.',
		],
		demolition: [
			'They built that place to feed the guns at our doors. Let the furnaces go cold.',
			'We still carry the scars of what that plant makes. Take away their means to make more.',
		],
		assassination: [
			'The one who ordered the attack on our gates is in the field. The watch remembers.',
			'That commander knows our sentry changes by heart. We have stood the same watch too long.',
		],
		clearance: [
			'We buried a watchman for every week they held those approaches. I’ve dug my last grave for them.',
			'Our gates have been shut since the first patrol appeared. There are families on both sides.',
		],
		raid: [
			'Each store they fill buys them another week at our walls. Shorten the siege.',
			'The last time we broke their line they came back supplied by morning. We’ve found the stores.',
		],
		recovery: [
			'Our watchers marked that cache before they withdrew. Bring back what they found.',
			'Someone knows the way past our outer watch. The records in that cache may tell us how.',
		],
		acquisition: [
			'Our gunners can see the glow of the sanctuary from their posts. Give them true marks so they can fire without fear.',
			'The watch has one chance to strike cleanly. We’ll sight along the lights you leave us.',
		],
		duel: [
			'A lone challenger stands on the road to our gate. Will you answer?',
			'The same rig turns away every traveler. Let this one meet its equal.',
		],
		warzone: [
			'They send fresh armor in waves. Blunt the first and the watch can breathe again.',
			'The longer they face you, the longer our walls stand. Mind you leave enough armor for the road home.',
		],
		containment: [
			'The children can hear it scratching under the road. We have to move them before the next hatch.',
			'We opened the sanctuary to the whole valley. Now the brood holds the only road in.',
		],
		reconciliation: [
			'Bring back what was taken from our stores. I’ll speak your name at the gate.',
			'The watch remembers its debts. Return the stolen cargo and let us owe you one.',
		],
		containmentReply: { onWin: 'One matriarch falls. We’ll sound the bell for the crews who went in.', onLoss: 'I can still feel them under the floor. We’ll keep the gates open for stragglers.' },
		reconciliationReply: { onWin: 'The stores are whole again. I gave the watch your name.', onLoss: 'The stores are still short. We have little to discuss.' },
		won: ['The watch has a place for your name beside the gate.', 'Tonight I can let the younger ones sleep. Thank you.'],
		lost: ['We’ll set a second watch tonight.', 'The gates will stay barred a while longer.'],
	},
} as const satisfies Record<Representative, Voice>;

// Derive the sender and wording from the posting alone. Looking at the
// current day, local ruler or standing here would change signed jobs on load.
export const missionTransmission = function (contract: Contract, story?: AuthoredStep): Transmission {
	if (story) return { contact: getContact(story.contact), pitch: story.pitch, ...(story.reply ? { onWin: story.reply } : {}) };
	switch (contract.id) {
		case 'charter:recovery': return {
			contact: getContact('sato'),
			pitch: 'My salvage crew left a flight recorder in the dry wash. Get it back and you can have the Specter taking up space in my yard.',
			onWin: 'I took a look at that recorder. Wait till the crews hear what’s on it.',
		};
		case 'charter:freeholds': return {
			contact: getContact('abadi'),
			pitch: 'The recorder proves this yard belongs to the crews. Now there’s an Accord scout hunting the only people who can swear to it.',
			onWin: 'Nell just handed the yard keys to the first shift. You should’ve heard the cheering.',
		};
		case 'charter:accord': return {
			contact: getContact('sen'),
			pitch: 'The Accord needs a relay here. A claim filed by the yard crews would make the lease quite impossible.',
			onWin: 'The lease went through. I believe our first transmission from the yard ought to be a thank you.',
		};
	}
	if (isLifeline(contract)) return {
		contact: getContact('iona'),
		pitch: 'Local dispatch just called. A relief convoy lost its route data. They only asked if we could help, Commander. Nobody asked which side we’re on.',
	};
	if (isMeridianPatrol(contract)) return {
		contact: getContact('sato'),
		pitch: 'Smugglers walked off with my freight manifest. I’d like to know what’s in those crates before I let them through the yard.',
	};
	const id = primaryContacts[contract.employer];
	const voice = voices[id];
	const subject = isContainment(contract) ? 'containment' : contract.reconciliation ? 'reconciliation'
		: contract.duel ? 'duel' : contract.warzone ? 'warzone' : contract.kind;
	const pitch = voice[subject][mixSeed(contract.seed, 73) % 2 === 0 ? 0 : 1];
	const contact = getContact(id);
	// A short personal acknowledgment on roughly one in three ordinary jobs.
	const reply = mixSeed(contract.seed, 181) % 6;
	if (reply >= 2) return { contact, pitch };
	if (subject === 'containment') return { contact, pitch, ...voice.containmentReply };
	if (subject === 'reconciliation') return { contact, pitch, ...voice.reconciliationReply };
	const index = reply === 0 ? 0 : 1;
	return { contact, pitch, onWin: voice.won[index], onLoss: voice.lost[index] };
};

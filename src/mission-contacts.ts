import type { FactionId } from './campaign-types';

// A portrait belongs to the person. A contract can be relayed by someone
// outside the paying faction, including a member of the player's crew.
const contacts = {
	abadi: { name: 'Enzo Abadi', role: 'Freeholds Dispatch', faction: 'freeholds', gender: 'male' },
	pike: { name: 'Oren Pike', role: 'Combine Procurement', faction: 'combine', gender: 'male' },
	sen: { name: 'Marek Sen', role: 'Accord Field Office', faction: 'accord', gender: 'male' },
	ortiz: { name: 'Andreas Ortiz', role: 'Directorate Operations', faction: 'directorate', gender: 'male' },
	pell: { name: 'Silas Pell', role: 'Exchange Freight', faction: 'exchange', gender: 'male' },
	quinn: { name: 'Leila Quinn', role: 'Covenant Watch', faction: 'covenant', gender: 'female' },
	voss: { name: 'Halden Voss', role: 'Combine Director', faction: 'combine', gender: 'male' },
	iona: { name: 'Iona Vale', role: 'Wayfarer Signals', faction: null, gender: 'female' },
	flint: { name: 'Mara “Flint” Venn', role: 'Test Pilot', faction: null, gender: 'female' },
	sato: { name: 'Nell Sato', role: 'Drywell Yard', faction: null, gender: 'female' },
} as const satisfies Record<string, { name: string; role: string; faction: FactionId | null; gender: 'female' | 'male' }>;

export type ContactId = keyof typeof contacts;
export const getContact = function (id: ContactId) { return { id, ...contacts[id] }; };
export type MissionContact = ReturnType<typeof getContact>;

// Voss directs the manhunt on Drywell. The Combine's routine contracts
// come through procurement, even while that story is in progress.
export const primaryContacts = {
	freeholds: 'abadi', combine: 'pike', accord: 'sen',
	directorate: 'ortiz', exchange: 'pell', covenant: 'quinn',
} as const satisfies Record<FactionId, ContactId>;

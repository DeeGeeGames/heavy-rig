import { SQUAD_SIZE } from './pilots';

export const CARRIER_RIG_BERTHS = 12;
export const CARRIER_TRANSPORT_SEATS = 12;
export const TRANSPORT_MONTHLY_UPKEEP = 150;
export const TRANSPORTS = {
	pod: { name: 'Drop pod', seats: 1, price: 1000 },
	shuttle: { name: 'Landing shuttle', seats: 2, price: 2000 },
	dropship: { name: 'Squad dropship', seats: 4, price: 4000 },
} as const;

export type TransportKind = keyof typeof TRANSPORTS;
export type TransportId = `transport-${number}`;
export interface OwnedTransport {
	readonly id: TransportId;
	readonly kind: TransportKind;
}

export const isTransportId = function (value: unknown): value is TransportId {
	return typeof value === 'string' && /^transport-[1-9][0-9]*$/.test(value) && Number.isSafeInteger(Number(value.slice('transport-'.length)));
};
export const isTransportKind = function (value: unknown): value is TransportKind {
	return typeof value === 'string' && Object.hasOwn(TRANSPORTS, value);
};
export const isOwnedTransport = function (value: unknown): value is OwnedTransport {
	return typeof value === 'object' && value !== null && 'id' in value && isTransportId(value.id) && 'kind' in value && isTransportKind(value.kind);
};
export const starterTransports = function (): readonly OwnedTransport[] { return [{ id: 'transport-1', kind: 'pod' }]; };
export const transportSeats = function (craft: readonly OwnedTransport[]): number {
	return craft.reduce(function (seats, hull) { return seats + TRANSPORTS[hull.kind].seats; }, 0);
};
export const transportName = function (craft: OwnedTransport): string {
	return `${TRANSPORTS[craft.kind].name} ${craft.id.slice('transport-'.length).padStart(2, '0')}`;
};
export const getTransportsById = function (transports: readonly OwnedTransport[], ids: readonly TransportId[]): readonly OwnedTransport[] {
	return ids.flatMap(function (id) { return transports.find(function (hull) { return hull.id === id; }) ?? []; });
};

// With one-, two- and four-seat craft, take the smallest craft that finishes
// the lift. Otherwise take the largest available and fill the remaining seats.
export const minimumTransportComplement = function (available: readonly OwnedTransport[], rigCount: number): readonly OwnedTransport[] | undefined {
	if (!Number.isInteger(rigCount) || rigCount < 1 || rigCount > SQUAD_SIZE) return;
	const smallestFirst = [...available].sort(function (a, b) { return TRANSPORTS[a.kind].seats - TRANSPORTS[b.kind].seats; });
	const selected: OwnedTransport[] = [];
	let remaining = rigCount;
	while (remaining > 0) {
		const fitting = smallestFirst.find(function (hull) { return TRANSPORTS[hull.kind].seats >= remaining; });
		if (fitting) return [...selected, fitting];
		const largest = smallestFirst.pop();
		if (!largest) return;
		selected.push(largest);
		remaining -= TRANSPORTS[largest.kind].seats;
	}
	return selected;
};

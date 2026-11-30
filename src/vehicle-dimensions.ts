export const VEHICLE_ALTITUDE = { helicopter: 100, vtol: 135, tank: 0 } as const;
export type VehicleKind = keyof typeof VEHICLE_ALTITUDE;
export const VEHICLE_SCALE = { helicopter: .8, vtol: 1, tank: .75 } as const;

export const isVehicleKind = function (kind: string): kind is VehicleKind {
	return kind === 'helicopter' || kind === 'vtol' || kind === 'tank';
};

// Resize around the tank's ground contact or the aircraft's flight origin,
// so scaling the airframe doesn't lower its cruising altitude.
export const vehicleElevation = function (kind: VehicleKind, localHeight: number) {
	return VEHICLE_ALTITUDE[kind] + localHeight * VEHICLE_SCALE[kind];
};

export const VEHICLE_TARGET_ELEVATION = {
	// Aircraft retain their targeting height and obstacle clearance.
	helicopter: VEHICLE_ALTITUDE.helicopter + 12,
	vtol: VEHICLE_ALTITUDE.vtol + 12,
	tank: vehicleElevation('tank', 30),
};

import type { WeaponId } from './arsenal';

export type ChassisId = 'warden' | 'kestrel' | 'maul' | 'longbow' | 'morrow' | 'rook' | 'bastion' | 'harrow' | 'specter' | 'blackstep' | 'sidelifter';
// Unsuffixed identifiers denote the A variants.
type ReplacementId = 'rook-lancer' | 'rook-escort' | 'morrow-saturation' | 'morrow-pursuer';
export type FrameId = ChassisId | `${ChassisId}-b` | `${ChassisId}-c` | ReplacementId;
export type VariantLetter = 'A' | 'B' | 'C';
export interface FrameDefinition {
	id: FrameId; name: string; chassisId: ChassisId; chassisName: string; variant: VariantLetter; variantName: string;
	designation: string; role: string; description: string; tradeoff: string; price: number;
	starter: WeaponId; color: string; mass: number; recommendedMass: number;
	speed: number; reverseSpeed: number; acceleration: number; turnRate: number; turretRate: number;
	cooling: number; incomingDamage: number;
	size: number; stride: number; suspension: number; recoil: number;
}
type ChassisDefinition = Omit<FrameDefinition, 'id' | 'name' | 'chassisId' | 'variant' | 'variantName'>;
const CHASSIS: Readonly<Record<ChassisId, ChassisDefinition>> = {
	warden: { chassisName: 'RIVET', price: 10000, designation: '08', role: 'Line fighter', description: 'A balanced siege chassis. Accurate shells and steady handling hold the relay line.', tradeoff: 'Balanced armor and mobility; no specialized advantage.', starter: 'autocannon', color: '#d7ad61', mass: 80, recommendedMass: 122, speed: 90, reverseSpeed: 48, acceleration: 1.5, turnRate: 0.525, turretRate: 1.15, cooling: 12, incomingDamage: 1, size: 1, stride: 1, suspension: 1, recoil: 1 },
	kestrel: { chassisName: 'JACKLEG', price: 8000, designation: '21', role: 'Skirmisher', description: 'A compact pursuit rig. Rapid tracers and quick tracking reward flanking and constant movement.', tradeoff: '30% more incoming damage and a smaller cooling plant.', starter: 'machine-gun', color: '#8dddc8', mass: 40, recommendedMass: 50, speed: 125, reverseSpeed: 65, acceleration: 2.2, turnRate: 0.75, turretRate: 1.55, cooling: 10, incomingDamage: 1.3, size: 0.86, stride: 0.78, suspension: 0.7, recoil: 0.45 },
	maul: { chassisName: 'MAUL', price: 15000, designation: '34', role: 'Brawler', description: 'Twin four-rocket Hailstorm gauntlets breach clustered targets while two recessed machine guns maintain pressure between volleys.', tradeoff: '22% less incoming damage; slow hull and turret traverse.', starter: 'cluster-rockets-4', color: '#ed9c75', mass: 100, recommendedMass: 136, speed: 82, reverseSpeed: 40, acceleration: 2, turnRate: 0.41, turretRate: 0.95, cooling: 11, incomingDamage: 0.78, size: 1.12, stride: 1.08, suspension: 1.3, recoil: 1.25 },
	longbow: { chassisName: 'LONGBOW', price: 12000, designation: '16', role: 'Precision gunner', description: 'A tall particle-gun platform. Line up piercing shots and use the oversized cooling plant to sustain fire.', tradeoff: '25% faster cooling; 12% more incoming damage and slow tracking.', starter: 'ppc', color: '#b7a8ed', mass: 65, recommendedMass: 80, speed: 86, reverseSpeed: 42, acceleration: 1.5, turnRate: 0.475, turretRate: 0.9, cooling: 15, incomingDamage: 1.12, size: 1.04, stride: 1, suspension: 0.85, recoil: 1.4 },
	morrow: { chassisName: 'MORROW', price: 13000, designation: '52', role: 'Missile support', description: 'A mobile salvo carrier. Guided Trident warheads converge on targets and burst into nearby enemies.', tradeoff: 'Guided area fire and quick traverse; 10% more incoming damage.', starter: 'cluster-missiles', color: '#b7d98b', mass: 70, recommendedMass: 100, speed: 88, reverseSpeed: 48, acceleration: 1.7, turnRate: 0.575, turretRate: 1.25, cooling: 12, incomingDamage: 1.1, size: 0.98, stride: 0.95, suspension: 1.05, recoil: 0.8 },
	rook: { chassisName: 'RATCHET', price: 11000, designation: '37', role: 'Medium raider', description: 'A compact three-mount raider. Two arm weapons and a dorsal launcher bridge the light and line chassis.', tradeoff: '20% more incoming damage; three mounts compete for a modest operating weight and cooling plant.', starter: 'autocannon', color: '#e2bf89', mass: 55, recommendedMass: 82, speed: 95, reverseSpeed: 52, acceleration: 1.9, turnRate: 0.6, turretRate: 1.3, cooling: 12, incomingDamage: 1.2, size: 0.94, stride: 0.92, suspension: 0.9, recoil: 0.85 },
	bastion: { chassisName: 'BASTION', price: 15600, designation: '63', role: 'Defensive anchor', description: 'Interlocking plates shelter twin cannons and two inner Rattlers. Face incoming fire to cover an approach.', tradeoff: 'Front armor cuts damage inside a 110° arc. Attackers on the flanks bypass the plates.', starter: 'autocannon', color: '#bcad83', mass: 96, recommendedMass: 135, speed: 81, reverseSpeed: 38, acceleration: 1.9, turnRate: 0.36, turretRate: 0.925, cooling: 13, incomingDamage: 1.06, size: 1.09, stride: 0.84, suspension: 0.8, recoil: 1.1 },
	harrow: { chassisName: 'HARROW', price: 16400, designation: '46', role: 'Siege artillery', description: 'Stop to brace the dorsal mortar, then fire at the reticle to drop a delayed shell over cover. A flank gun covers the minimum range.', tradeoff: 'The cradle needs stationary setup and a target at least 200 m away. Moving breaks the brace.', starter: 'autocannon', color: '#cb855b', mass: 94, recommendedMass: 125, speed: 83, reverseSpeed: 40, acceleration: 1.8, turnRate: 0.41, turretRate: 0.75, cooling: 12, incomingDamage: 1.12, size: 1.06, stride: 0.89, suspension: 1.1, recoil: 1.35 },
	specter: { chassisName: 'SPECTER', price: 11600, designation: '19', role: 'Reconnaissance', description: 'A protected survey head identifies threats and their range beyond the ordinary radar plot. A compact laser and gun cover a scouting pass.', tradeoff: 'Light armor and limited hardpoints reward distance and early contact.', starter: 'laser', color: '#8cbcad', mass: 43, recommendedMass: 60, speed: 118, reverseSpeed: 61, acceleration: 2.1, turnRate: 0.71, turretRate: 1.475, cooling: 11, incomingDamage: 1.28, size: 0.86, stride: 0.87, suspension: 0.72, recoil: 0.5 },
	blackstep: { chassisName: 'BLACKSTEP', price: 16000, designation: '74', role: 'Heavy assault', description: 'Punch through the front rank with twin particle cannons. Keep up pressure with the roof autocannon and two cheek guns.', tradeoff: 'Heavy armor and slow traverse. Firing both particle cannons together uses most of the heat margin.', starter: 'autocannon', color: '#dcb98b', mass: 105, recommendedMass: 145, speed: 78, reverseSpeed: 36, acceleration: 2.1, turnRate: 0.4, turretRate: 0.9, cooling: 14, incomingDamage: 0.88, size: 1.14, stride: 1.05, suspension: 1.05, recoil: 1.2 },
	sidelifter: { chassisName: 'SIDELIFTER', price: 16000, designation: '68', role: 'Heavy escort', description: 'Cover a convoy with guided six-missile salvos. Use the roof autocannon and twin cheek guns against rigs that slip inside missile range.', tradeoff: 'The heavy hull turns slowly. Keep the cab facing the approach before fast targets close in.', starter: 'autocannon', color: '#dcb98b', mass: 95, recommendedMass: 140, speed: 82, reverseSpeed: 42, acceleration: 1.9, turnRate: 0.425, turretRate: 1, cooling: 13, incomingDamage: 0.94, size: 1.14, stride: 1.05, suspension: 1.05, recoil: 1.1 },
};
interface VariantDefinition {
	readonly id?: ReplacementId;
	readonly letter: VariantLetter;
	readonly name: string;
	readonly price?: number;
	readonly role?: string;
	readonly description?: string;
	readonly tradeoff?: string;
	readonly starter?: WeaponId;
	readonly structuralMass?: number;
	readonly turretRate?: number;
}
const VARIANTS: Readonly<Record<ChassisId, readonly VariantDefinition[]>> = {
	warden: [
		{ letter: 'A', name: 'Line' },
		{ letter: 'B', name: 'Battery', price: 11200, role: 'Gun and energy battery', description: 'Twin side guns support two shoulder energy banks. Alternate sustained gun pressure with selected beam or particle attacks.', tradeoff: 'Four mounts share one reactor; simultaneous energy fire rapidly exhausts the cooling margin.' },
		{ letter: 'C', name: 'Combined', price: 11400, role: 'Three-family line fighter', description: 'Two ballistic guns, an energy shoulder and a launcher shoulder provide responses to different ranges and target formations.', tradeoff: 'Broad equipment coverage adds weight and divides its energy and ordnance banks.' },
	],
	kestrel: [
		{ letter: 'A', name: 'Skirmisher' },
		{ letter: 'B', name: 'Spark', price: 9000, role: 'Beam skirmisher', description: 'A light machine gun accompanies a compact laser. Use mobile beam attacks and gunfire between bursts.', tradeoff: '30% more incoming damage; the small cooling plant limits laser use.' },
		{ letter: 'C', name: 'Stinger', price: 8800, role: 'Ordnance skirmisher', description: 'A light machine gun and compact two-round launcher combine tracking fire with limited ordnance.', tradeoff: '30% more incoming damage; extra ammunition strongly affects the speed of this light chassis.' },
	],
	maul: [
		{ letter: 'A', name: 'Breacher' },
		{ letter: 'B', name: 'Twin Hammer', price: 15200, role: 'Armored gun platform', starter: 'autocannon', description: 'Twin cannon gauntlets deliver heavy hits. Two recessed lasers and a pair of shoulder guns punish exposed targets.', tradeoff: '22% less incoming damage; slow traverse and shared heat limit simultaneous cannon and laser fire.' },
		{ letter: 'C', name: 'Furnace', price: 15800, role: 'Armored gun and beam fighter', starter: 'autocannon', description: 'Cannon and particle gauntlets combine heavy impact with a recessed laser and compact two-round rocket launcher.', tradeoff: '22% less incoming damage; four mixed weapons share a modest cooling plant and finite ordnance.' },
	],
	longbow: [
		{ letter: 'A', name: 'Marksman' },
		{ letter: 'B', name: 'Rifleman', price: 13000, role: 'Cannon and beam marksman', starter: 'machine-gun', structuralMass: 3, description: 'A long ballistic main arm is supported by a compact offhand laser.', tradeoff: '12% more incoming damage; auxiliary mounting structure adds a fixed 3T even with its weapon removed.' },
		{ letter: 'C', name: 'Overwatch', price: 13400, role: 'Particle and ordnance marksman', starter: 'laser', structuralMass: 3, description: 'The energy main arm gains a compact offhand two-round launcher for guided or explosive support.', tradeoff: '12% more incoming damage; fixed 3T auxiliary structure and carried ordnance reduce mobility.' },
	],
	morrow: [
		{ letter: 'A', name: 'Salvo' },
		{ letter: 'B', name: 'Prism', price: 13800, role: 'Twin energy carrier', starter: 'laser', description: 'Large emitter and accelerator assemblies replace the twin silo launchers. Choose beams, particle bolts, or one of each.', tradeoff: '10% more incoming damage; two energy mounts still share a single cooling plant.' },
		{ letter: 'C', name: 'Convergence', price: 13600, role: 'Energy and ordnance carrier', starter: 'ppc', description: 'An energy pod and launcher pod combine precision fire with guided or explosive attacks.', tradeoff: '10% more incoming damage; manage both shared heat and finite ordnance.' },
		{ id: 'morrow-saturation', letter: 'B', name: 'Saturation', price: 13800, role: 'Area rocket carrier', starter: 'cluster-rockets-6', description: 'Two wide six-cell Hailstorm racks stagger explosive rounds across a firing lane. Lead groups and aim between their front ranks.' },
		{ id: 'morrow-pursuer', letter: 'C', name: 'Pursuer', price: 13600, role: 'Pursuit carrier', starter: 'stream-missiles', turretRate: 1.625, description: 'Twin Needle pairs reacquire quickly against moving targets. The chin Rattler covers a retreat inside missile range.' },
	],
	rook: [
		{ letter: 'A', name: 'Raider' },
		{ letter: 'B', name: 'Flare', price: 12000, role: 'Energy raider', starter: 'laser', description: 'Two energy arms and a compact dorsal launcher deliver selected bursts while repositioning.', tradeoff: '20% more incoming damage; firing both energy arms rapidly overheats the shared reactor.' },
		{ letter: 'C', name: 'Ranger', price: 11800, role: 'Three-family raider', starter: 'machine-gun', description: 'One ballistic arm, one energy arm and a compact dorsal launcher provide a flexible medium loadout.', tradeoff: '20% more incoming damage; less concentrated armament than a four-mount line chassis.' },
		{ id: 'rook-lancer', letter: 'B', name: 'Lancer', price: 12000, role: 'Precision cavalry', starter: 'ppc', description: 'Punch through a flank with the left accelerator, then hold pursuit with the right gun and dorsal guided pair.' },
		{ id: 'rook-escort', letter: 'C', name: 'Escort', price: 11800, role: 'Mobile escort', starter: 'machine-gun', turretRate: 1.725, description: 'Fast traverse keeps a gun, tracking beam and guided pair on crossing aircraft and scouts.' },
	],
	bastion: [
		{ letter: 'A', name: 'Bulwark' },
		{ letter: 'B', name: 'Gatekeeper', price: 16000, starter: 'laser', role: 'Close defense', description: 'Sweep the entrance with the left beam and twin inner Rattlers. Stagger four rockets from the right casemate into groups.' },
		{ letter: 'C', name: 'Sentinel', price: 16200, role: 'Overwatch anchor', description: 'Cover open ground with a cannon and guided missiles. Alternate the two inner pulse lasers to manage heat.' },
	],
	harrow: [
		{ letter: 'A', name: 'Bombard' },
		{ letter: 'B', name: 'Barrage', price: 16900, role: 'Area artillery', description: 'Brace and walk three smaller impacts across the reticle. The close-defense gun stays available while repositioning.' },
		{ letter: 'C', name: 'Demolisher', price: 17500, role: 'Fortification assault', description: 'Heavy mortar shells deal extra damage to facilities. A deck scattergun and flank Rattler cover the approach.' },
	],
	specter: [
		{ letter: 'A', name: 'Pathfinder' },
		{ letter: 'B', name: 'Disruptor', price: 12200, starter: 'machine-gun', role: 'Targeting interference', description: 'Close within the jammer radius and hostile weapons take longer to cycle. Twin defensive guns cover the withdrawal.' },
		{ letter: 'C', name: 'Designator', price: 12600, role: 'Target designation', description: 'Hold a selected enemy in the forward arc to mark it. The laser and allied weapons exploit the mark while the guided pair acquires.' },
	],
	blackstep: [
		{ letter: 'A', name: 'Pile Driver' },
		{ letter: 'B', name: 'Salvo', price: 16800, role: 'Heavy rocket carrier', description: 'Twin six-cell rocket racks scatter explosives into a group. The roof autocannon handles single targets between salvos.', tradeoff: 'The stock rocket load exceeds the recommended tonnage. Carry fewer rounds to recover speed.' },
		{ letter: 'C', name: 'Fireguard', price: 15800, role: 'Heavy direct fire', description: 'Back the left laser and roof cannon with three Rattlers. Twin deck pods fire paired rockets into clusters.', tradeoff: 'Seven weapons share one reactor. The stock pods carry 45 paired volleys before running dry.' },
	],
	sidelifter: [
		{ letter: 'A', name: 'Escort' },
		{ letter: 'B', name: 'Barrage', price: 17500, role: 'Heavy missile carrier', starter: 'stream-missiles-6', description: 'Lock a target and stream six guided missiles from the roof. Fire the cab-side rack into groups for a second six-round burst.', tradeoff: 'Both launchers need a lock. Inside minimum range only the two cheek guns can fire.' },
		{ letter: 'C', name: 'Interceptor', price: 15000, role: 'Heavy direct fire', starter: 'ppc', description: 'Strike a priority target with the roof particle cannon, then lead its escorts with four unguided rockets. Twin cheek guns cover the reload.', tradeoff: 'The particle cannon and rocket rack build heat quickly. Stagger their shots to keep firing.' },
	],
};
export const CHASSIS_IDS: readonly ChassisId[] = ['warden', 'kestrel', 'maul', 'longbow', 'morrow', 'rook', 'bastion', 'harrow', 'specter', 'blackstep', 'sidelifter'];
export const FRAMES: readonly FrameDefinition[] = CHASSIS_IDS.flatMap(function (chassisId): FrameDefinition[] {
	const chassis = CHASSIS[chassisId];
	return VARIANTS[chassisId].map(function (variant): FrameDefinition {
		const id: FrameId = variant.id ?? (variant.letter === 'A' ? chassisId : `${chassisId}-${variant.letter === 'B' ? 'b' : 'c'}`);
		const { chassisName } = chassis;
		return { ...chassis, id, chassisId, variant: variant.letter, variantName: variant.name,
			name: `${chassisName} ${variant.letter} · ${variant.name.toUpperCase()}`, designation: `${chassis.designation}${variant.letter}`,
			price: variant.price ?? chassis.price, role: variant.role ?? chassis.role,
			description: variant.description ?? chassis.description, tradeoff: variant.tradeoff ?? chassis.tradeoff,
			starter: variant.starter ?? chassis.starter, turretRate: variant.turretRate ?? chassis.turretRate, mass: chassis.mass + (variant.structuralMass ?? 0) };
	});
});

// Extra turning authority falls away as the rig reaches cruising speed.
export const pivotRate = function (frame: FrameDefinition, speed: number) {
	const slow = 1 - Math.min(1, Math.abs(speed) / frame.speed);
	return frame.turnRate * (1 + 2.6 * slow * slow);
};
export const MAX_PIVOT_RATE = Math.max(...FRAMES.map(function (frame) { return pivotRate(frame, 0); }));

// These retired B/C contracts are retained for historical designs and tools.
const retired = new Set<FrameId>(['morrow-b', 'morrow-c', 'rook-b', 'rook-c']);
export const PLAYABLE_FRAMES: readonly FrameDefinition[] = FRAMES.filter(function (frame) {
	return !retired.has(frame.id);
});

export const getFrame = function (id: FrameId): FrameDefinition {
	const frame = FRAMES.find(function (candidate) { return candidate.id === id; });
	if (!frame) throw new RangeError(`Unknown Heavy Rig frame: ${id}`);
	return frame;
};

export const bareChassisMass = function (frameId: FrameId): number { return CHASSIS[getFrame(frameId).chassisId].mass; };

// Mounted weapons deal armor points. Use the bare chassis tonnage so fitting
// equipment, including a variant's extra mounting structure, can't buy armor.
export const rigIntegrityDamage = function (frameId: FrameId, weaponDamage: number): number {
	const armorPoints = 25 * bareChassisMass(frameId);
	return weaponDamage * 100 / armorPoints;
};

import { getFrame, type ChassisId, type FrameId } from './frames';

export const HEADLIGHT_OPTICS = {
	flood: { reach: 720, horizontal: .64, vertical: .48, tilt: 18 * Math.PI / 180 },
	search: { reach: 1395, horizontal: .25, vertical: .34, tilt: 12 * Math.PI / 180 },
} as const;
export type HeadlightKind = keyof typeof HEADLIGHT_OPTICS;

// Lateral offsets are in mission metres. A narrow pelvis has one central flood.
// The height fractions fit each lamp to its authored armour surface.
type Mount = readonly [lateral: number, heightFraction: number];
const mounts: Readonly<Record<ChassisId, { flood: Mount; search: Mount }>> = {
	warden:    { flood: [9, .45],  search: [6, .38] },
	kestrel:   { flood: [0, .45],  search: [4, .53] },
	maul:      { flood: [11, .18], search: [8, .58] },
	longbow:   { flood: [0, .18],  search: [5, .52] },
	morrow:    { flood: [13, .45], search: [6, .21] },
	rook:      { flood: [0, .18],  search: [5, .40] },
	bastion:   { flood: [14, .25], search: [11, .62] },
	harrow:    { flood: [12, .45], search: [-19, .42] },
	specter:   { flood: [0, .92],  search: [4, .40] },
	blackstep: { flood: [16, .45], search: [4, .20] },
	sidelifter: { flood: [16, .45], search: [0, .16] },
};

export const headlightMounts = function (frame: FrameId) { return mounts[getFrame(frame).chassisId]; };
export const floodOffsets = function (offset: number) { return offset ? [-offset, offset] : [0]; };
export const floodSplay = function (side: number) { return Math.sign(side) * 7 * Math.PI / 180; };

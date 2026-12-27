import { fogFreshness, type BattlefieldFog } from './battlefield-fog';
import type { MissionRuntime } from './campaign-types';

const createMask = function (fog: BattlefieldFog) {
	const canvas = document.createElement('canvas');
	canvas.width = fog.columns;
	canvas.height = fog.rows * 2;
	const ink = canvas.getContext('2d');
	if (!ink) return undefined;
	const image = ink.createImageData(canvas.width, canvas.height);
	// Top half removes saturation. Bottom half darkens remembered terrain and
	// completely covers terrain which the squad has never seen.
	for (let offset = fog.lastSeen.length * 4; offset < image.data.length; offset += 4) {
		image.data[offset] = 10;
		image.data[offset + 1] = 19;
		image.data[offset + 2] = 24;
	}
	return { ink, image, time: -Infinity };
};

const masks = new WeakMap<BattlefieldFog, NonNullable<ReturnType<typeof createMask>>>();

export const drawTacticalMapFog = function (ctx: CanvasRenderingContext2D, mission: MissionRuntime, time: number, x: number, y: number, width: number, height: number) {
	const fog = mission.fog;
	if (!fog) return;
	let mask = masks.get(fog);
	if (!mask) {
		mask = createMask(fog);
		if (!mask) {
			ctx.fillStyle = '#0a1318';
			ctx.fillRect(x, y, width, height);
			return;
		}
		masks.set(fog, mask);
	}
	const { ink, image } = mask;
	if (mask.time !== time) {
		let changed = false;
		const coverOffset = fog.lastSeen.length * 4;
		// Fractional map edges can sample a neighbouring cell. Skip the rest
		// of the padding used only by the 3D scenery.
		const { borderCells, columns, rows, lastSeen } = fog;
		const skip = Math.max(0, borderCells - 1);
		for (let row = skip; row < rows - skip; row++) {
			const end = (row + 1) * columns - skip;
			for (let index = row * columns + skip; index < end; index++) {
				const seen = lastSeen[index] ?? -1;
				const alpha = index * 4 + 3;
				const grey = seen < 0 ? 0 : Math.round(255 * (1 - fogFreshness(seen, time)));
				const cover = seen < 0 ? 255 : Math.round(grey * .2);
				if (image.data[alpha] === grey && image.data[coverOffset + alpha] === cover) continue;
				image.data[alpha] = grey;
				image.data[coverOffset + alpha] = cover;
				changed = true;
			}
		}
		if (changed) ink.putImageData(image, 0, 0);
		mask.time = time;
	}
	const columns = mission.map.width / fog.cellSize, rows = mission.map.height / fog.cellSize;
	ctx.save();
	ctx.imageSmoothingEnabled = false;
	ctx.globalCompositeOperation = 'saturation';
	ctx.drawImage(ink.canvas, fog.borderCells, fog.borderCells, columns, rows, x, y, width, height);
	ctx.globalCompositeOperation = 'source-over';
	ctx.drawImage(ink.canvas, fog.borderCells, fog.rows + fog.borderCells, columns, rows, x, y, width, height);
	ctx.restore();
};

import { Matrix4, PerspectiveCamera, Vector3 } from 'three';

// Match the aspect and sightline of the fixed Wayfarer lift artwork.
const HANGAR_ASPECT = 248 / 200;
// One transform for the deck artwork, the animated table and gameplay-sized rigs.
export const HANGAR_RIG_SCALE = .038;
export const HANGAR_DECK_HEIGHT = .18;
export const configureHangarCamera = function (camera: PerspectiveCamera, scale = 1) {
	camera.aspect = HANGAR_ASPECT;
	camera.filmGauge = 36;
	camera.setFocalLength(46);
	camera.position.set(7.65, 5.3, 12.4).multiplyScalar(scale);
	camera.lookAt(0, 2.85 * scale, 0);
	camera.updateMatrixWorld();
};
const stripe = function (x: number, z: number, angle: number, length: number, width: number, height: number) {
	const alongX = Math.cos(angle), alongZ = Math.sin(angle);
	return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(function ([end, side]) {
		return new Vector3(x + end * length / 2 * alongX - side * width / 2 * alongZ, height,
			z + end * length / 2 * alongZ + side * width / 2 * alongX);
	});
};

export const createHangarLift = function (canvas: HTMLCanvasElement) {
	const ink = canvas.getContext('2d');
	if (!ink) return;
	const camera = new PerspectiveCamera();
	configureHangarCamera(camera);
	const projection = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
	const rotation = new Matrix4(), transform = new Matrix4(), point = new Vector3();

	const lattice: Vector3[][] = [], ticks: Vector3[][] = [], indices: Vector3[][] = [], bolts: Vector3[][] = [];
	for (let i = -6; i <= 6; i++) {
		const offset = i * .55;
		const length = 2 * Math.sqrt(3.76 ** 2 - offset ** 2);
		lattice.push(stripe(0, offset, 0, length, .035, .178), stripe(offset, 0, Math.PI / 2, length, .035, .178));
	}
	for (let i = 0; i < 54; i++) {
		const angle = i * 2 * Math.PI / 54, x = Math.cos(angle), z = Math.sin(angle);
		const major = i % 3 === 0;
		(major ? indices : ticks).push(stripe(4.02 * x, 4.02 * z, angle, major ? .25 : .13, .05, .111));
		if (major) bolts.push(Array.from({ length: 6 }, function (_, side) {
			const corner = angle + side * Math.PI / 3;
			return new Vector3(3.6 * x + .048 * Math.cos(corner), .177, 3.6 * z + .048 * Math.sin(corner));
		}));
	}
	// Paired paint marks give the otherwise repeating grid a visible bearing.
	const bearing = [stripe(3.47, -.18, 0, .46, .19, .18), stripe(3.47, .10, 0, .46, .10, .18)];
	const fill = function (polygons: readonly Vector3[][], color: string, width: number, height: number) {
		ink.beginPath();
		for (const polygon of polygons) {
			for (const [i, vertex] of polygon.entries()) {
				point.copy(vertex).applyMatrix4(transform);
				const x = (1 + point.x) * width / 2, y = (1 - point.y) * height / 2;
				if (i === 0) ink.moveTo(x, y);
				else ink.lineTo(x, y);
			}
			ink.closePath();
		}
		ink.fillStyle = color;
		ink.fill();
	};
	return function (yaw: number, width: number, height: number) {
		if (canvas.width !== width) canvas.width = width;
		if (canvas.height !== height) canvas.height = height;
		transform.multiplyMatrices(projection, rotation.makeRotationY(yaw));
		ink.clearRect(0, 0, width, height);
		fill(lattice, '#93a9c2', width, height);
		fill(ticks, '#b4ae96', width, height);
		fill(indices, '#bc925d', width, height);
		fill(bolts, '#a9aea3', width, height);
		fill(bearing, '#d2a05d', width, height);
		if (canvas.hidden) canvas.hidden = false;
	};
};

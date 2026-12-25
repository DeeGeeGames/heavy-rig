// Use the same projection for borders, routes, markers and pilot controls.
// Taper the displacement to zero at the frame. Jump quotes and supply lines
// continue to use physical coordinates, including for in-flight saves.
export const chartPoint = function (x: number, y: number) {
	return {
		x: x + Math.min(1, x / 10, (100 - x) / 10) * 1.8 * Math.sin(.18 * y + .08 * x),
		y: y + Math.min(1, y / 10, (100 - y) / 10) * 2.9 * Math.sin(.27 * x - .06 * y),
	};
};

export const chartPanLimit = function (chartSize: number, viewportSize: number) {
	return Math.max(0, (chartSize - viewportSize) / 2);
};

// On a short or narrow screen, a fixed 3× ceiling can still leave adjacent
// systems closer than the diameter of a marker.
export const chartZoomLimit = function (stageWidth: number) {
	return Math.max(3, 1400 / Math.max(1, stageWidth));
};

export const chartMarkerScale = function (width: number) {
	return Math.max(.47, Math.min(1, width / 900));
};

export const placeChartReticle = function (point: number, chartSize: number, viewportSize: number, inset = 0) {
	const limit = chartPanLimit(chartSize, viewportSize);
	const reach = Math.min(chartSize / 2, limit + Math.max(0, viewportSize / 2 - inset));
	const target = Math.max(-reach, Math.min(reach, point * chartSize));
	// Pan under the center until the chart reaches its stop. Any remaining
	// movement goes to the reticle, so the camera never reveals space past it.
	const pan = limit && target ? Math.max(-limit, Math.min(limit, -target)) : 0;
	return { pan, reticle: target + pan };
};

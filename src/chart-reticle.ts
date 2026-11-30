export const chartPanLimit = function (chartSize: number, viewportSize: number) {
	return Math.max(0, (chartSize - viewportSize) / 2);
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

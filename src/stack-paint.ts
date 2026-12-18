import type { IUniform, MeshStandardMaterial } from 'three';

// The same plate can be fitted to two rigs with different liveries. Keep
// uniforms (including the live socket occupancy) with the owning material.
interface StackPaint {
	uniforms: Record<string, IUniform>;
	shader: string;
}
export const stackPaint = new WeakMap<MeshStandardMaterial, StackPaint>();

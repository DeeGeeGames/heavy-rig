import { stackPaint } from './stack-paint';
import { Color, type IUniform, type Mesh, type MeshStandardMaterial, type Object3D, type Vector2 } from 'three';
import type { AuthoredChassis } from './authored-mech';
import { paintColorForZone, type PaintSide, type PaintZone, type SolidMechPaint } from './mech-paint';
import { mechPlateShader } from './mech-skin-material';

export const authoredPaintZone = function (mesh: Mesh): { zone: PaintZone; side: PaintSide } {
	// A replacement cartridge inherits its socket's side and paint area. A glTF
	// mesh with multiple materials can add an extra unnamed level below the rig.
	let joint: Object3D | null = mesh;
	while (joint && !joint.name.startsWith('rig_')) joint = joint.parent;
	const name = joint?.name ?? '';
	const side = name.includes('left') ? 'left' : name.includes('right') ? 'right' : 'center';
	if (name.startsWith('rig_leg_')) return { zone: 'leg', side };
	if (name.startsWith('rig_mount_')) return { zone: name.includes('shoulder') || name.endsWith('-silo') || name.endsWith('-deck') ? 'shoulder' : 'arm', side };
	return { zone: name === 'rig_pelvis' ? 'pelvis' : 'hull', side: 'center' };
};

// Fixed fairings and pauldrons belong to the torso mesh. These coordinates
// come from the pixel_mechs authoring recipes, in native rig_torso space.
const fixedArmor = {
	kit: `
		if (abs(position.x) > shoulderEdge && position.y > 0.) return position.x < 0. ? rightShoulder : leftShoulder;
	`,
	warden: `
		// The two pale cheek fairings sit outboard of the narrow pale nose panel.
		if (plate.x > 1.5 && abs(position.x) > .05) {
			if (position.x < 0. && emptyShoulders.y > .5) return rightShoulder;
			if (position.x > 0. && emptyShoulders.x > .5) return leftShoulder;
		}
	`,
	kestrel: `
		// The four cross-sections of each fairing have distinct longitudinal stations.
		vec4 stations = abs(position.z - vec4(-.2228, -.1418, .0112, .1062));
		if (any(lessThan(stations, vec4(.0002)))) return position.x < 0. ? rightShoulder : leftShoulder;
		if (abs(position.x) > .169) return position.x < 0. ? rightArm : leftArm;
	`,
	maul: `
		// The breastplate ends at 156.5 mm. The pauldrons and their inner lugs
		// start beyond 163.5 mm, above the arm braces except for the lowest lip.
		if (abs(position.x) > .160) {
			if (position.y > .183 || abs(position.y - .155) < .0002) return position.x < 0. ? rightShoulder : leftShoulder;
			return position.x < 0. ? rightArm : leftArm;
		}
	`,
};

export const applySolidPlatePaint = function (material: MeshStandardMaterial, mesh: Mesh, chassis: AuthoredChassis, paint: SolidMechPaint, emptyShoulders?: Vector2): void {
	const { zone, side } = authoredPaintZone(mesh);
	const masked = mesh.geometry.hasAttribute('_mech_paint');
	const fixed = zone !== 'hull' ? undefined : masked && (mesh.name.startsWith('plates_rig_torso') || mesh.parent?.name === 'plates_rig_torso') ? 'kit'
		: chassis === 'kestrel' || chassis === 'maul' || chassis === 'warden' && emptyShoulders ? chassis : undefined;
	const pigment = function (area: PaintZone, flank: PaintSide) { return { value: new Color(paintColorForZone(paint, area, flank)) }; };
	const stripe = paint.serial === 'B-17' && zone === 'hull';
	material.userData['mechSkin'] = 'solid';
	material.customProgramCacheKey = function () { return `solid-plates:${fixed ?? 'part'}:${masked}:${stripe}`; };
	const uniforms: Record<string, IUniform> = {};
	uniforms['partPaint'] = pigment(zone, side);
	let fixedZones = '';
	if (fixed) {
		uniforms['leftShoulder'] = pigment('shoulder', 'left');
		uniforms['rightShoulder'] = pigment('shoulder', 'right');
		fixedZones = 'uniform vec3 leftShoulder, rightShoulder;';
		if (fixed === 'kit') {
			mesh.geometry.computeBoundingBox();
			const box = mesh.geometry.boundingBox;
			uniforms['shoulderEdge'] = { value: box ? Math.max(-box.min.x, box.max.x) * .6 : Infinity };
			fixedZones += '\nuniform float shoulderEdge;';
		} else if (emptyShoulders) {
			uniforms['emptyShoulders'] = { value: emptyShoulders };
			fixedZones += '\nuniform vec2 emptyShoulders;';
		} else {
			uniforms['leftArm'] = pigment('arm', 'left');
			uniforms['rightArm'] = pigment('arm', 'right');
			fixedZones += '\nuniform vec3 leftArm, rightArm;';
		}
	}
	const coat = `uniform vec3 partPaint;
${fixedZones}
${mechPlateShader(masked)}
vec3 solidArmorColor(vec2 plate, vec3 position) {
	${fixed ? fixedArmor[fixed] : ''}
	return partPaint;
}`;
	const shade = masked ? 'plate.y' : '(plate.y < 1. ? .79 : 1.)';
	stackPaint.set(material, {
		uniforms,
		shader: `${coat}
			attribute vec3 plateCorner;
			vec3 stackCoat(vec3 paint, vec3 local) {
				vec2 plate = mechPlate(sourceColor);
				if (plate.x < .5) return paint;
				${stripe ? 'if (abs(local.x + .5 * local.z) < .042) return vec3(.98, .97, .94);' : ''}
				return sRGBTransferOETF(vec4(solidArmorColor(plate, plateCorner) * ${shade}, 1.)).rgb;
			}`,
	});
	material.onBeforeCompile = function (shader) {
		Object.assign(shader.uniforms, uniforms);
		shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${coat}`)
			.replace('#include <color_vertex>', `#include <color_vertex>
vec2 plate = mechPlate(color.rgb);
if (plate.x > .5) vColor.rgb = solidArmorColor(plate, position) * ${shade};
${stripe ? 'if (plate.x > .5 && abs(position.x + .5 * position.z) < .042) vColor.rgb = vec3(.96, .94, .9);' : ''}`);
	};
};

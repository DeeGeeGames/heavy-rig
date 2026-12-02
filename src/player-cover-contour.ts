import {
	AdditiveBlending, Box3, Color, DepthTexture, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, NearestFilter, OrthographicCamera,
	PlaneGeometry, ShaderMaterial, SkinnedMesh, UnsignedIntType, Vector2, Vector4, WebGLRenderTarget,
	type Material, type Object3D, type WebGLRenderer,
} from 'three';
import { BATTLEFIELD_CELL_WORLD_UNITS } from './solid-ink-grid';

export interface BuildingCover {
	readonly bounds: readonly Box3[];
	readonly roots: readonly Object3D[];
	readonly parent?: Object3D;
}

export const standingBuildingCover = function (parent: Object3D, standing: Object3D): BuildingCover {
	parent.updateWorldMatrix(true, true);
	const bounds = new Box3().setFromObject(standing).applyMatrix4(parent.matrixWorld.clone().invert());
	return { bounds: [bounds], roots: [standing], parent };
};

// Red records the full rig. Only building fragments in front of it can add
// green at the same texel. The mask depth then belongs to the foreground roof.
export const createPlayerCoverContour = function (renderer: WebGLRenderer) {
	const mask = new WebGLRenderTarget(1, 1, { minFilter: NearestFilter, magFilter: NearestFilter });
	mask.depthTexture = new DepthTexture(1, 1, UnsignedIntType);
	const roofs = new ShaderMaterial({
		blending: AdditiveBlending, transparent: true, depthWrite: true,
		vertexShader: `void main(){
			#include <begin_vertex>
			#include <project_vertex>
		}`,
		fragmentShader: 'void main(){gl_FragColor=vec4(0.,1.,0.,1.);}',
	});
	const uniforms = {
		mask: { value: mask.texture }, depths: { value: mask.depthTexture }, texel: { value: new Vector2() },
		used: { value: new Vector2() }, rect: { value: new Vector4() }, depthBias: { value: 0 },
	};
	const outline = new ShaderMaterial({
		uniforms, transparent: true, depthWrite: false, toneMapped: false,
		vertexShader: `uniform vec2 used; uniform vec4 rect; varying vec2 at;
			void main(){at=uv*used; gl_Position=vec4(rect.xy + position.xy*rect.zw,0.,1.);}`,
		fragmentShader: `uniform sampler2D mask, depths; uniform vec2 texel; uniform float depthBias; varying vec2 at;
			void main(){
				vec2 here=texture2D(mask,at).rg;
				if(here.r>.5 && here.g<.5) discard;
				float inside=1., outside=0.; vec2 roofAt=at;
				for(int i=0;i<8;i++){
					float angle=6.2831853*float(i)/8.;
					vec2 next=at+1.65*texel*vec2(cos(angle),sin(angle));
					vec2 sampleMask=texture2D(mask,next).rg;
					inside=min(inside,sampleMask.r);
					if(sampleMask.r*sampleMask.g>.5){outside=1.; if(here.g<.5)roofAt=next;}
				}
				if(here.r>.5 && inside<.5) gl_FragColor=vec4(.61,.91,.84,.99);
				else if(here.r<.5 && outside>.5) gl_FragColor=vec4(.09,.16,.18,.88);
				else discard;
				// Other rigs or scenery in front of the roof still cover the indicator.
				gl_FragDepth=max(0.,texture2D(depths,roofAt).r-depthBias);
			}`,
	});
	const overlay = new Mesh(new PlaneGeometry(2, 2), outline);
	overlay.frustumCulled = false;
	const rigMaterials: MeshBasicMaterial[] = [];
	const originals = new Map<Mesh, Material | Material[]>();
	let usedMaterials = 0;
	const hullMaterial = function (source: Material) {
		const visible = source.visible && source.colorWrite && source.depthWrite;
		for (let i = 0; i < usedMaterials; i++) {
			const paint = rigMaterials[i];
			if (paint && paint.side === source.side && paint.visible === visible
				&& paint.clippingPlanes === source.clippingPlanes && paint.clipIntersection === source.clipIntersection) return paint;
		}
		let paint = rigMaterials[usedMaterials++];
		if (!paint) {
			paint = new MeshBasicMaterial({ color: 0xff0000, fog: false, toneMapped: false });
			rigMaterials.push(paint);
		}
		paint.side = source.side; paint.visible = visible;
		paint.clippingPlanes = source.clippingPlanes; paint.clipIntersection = source.clipIntersection;
		return paint;
	};
	const maskCamera = new OrthographicCamera(), projection = new Matrix4(), localToClip = new Matrix4(), crop = new Matrix4();
	const rigBounds = new Box3(), projected = new Box3(), clear = new Color();
	const overlapsRig = function (bounds: Box3) {
		projected.copy(bounds).applyMatrix4(localToClip);
		return projected.min.z <= rigBounds.max.z && projected.max.x >= rigBounds.min.x && projected.min.x <= rigBounds.max.x
			&& projected.max.y >= rigBounds.min.y && projected.min.y <= rigBounds.max.y;
	};

	return {
		draw: function (player: Object3D, groups: readonly BuildingCover[], camera: OrthographicCamera, width: number, height: number) {
			if (!player.visible || !groups.length) return;
			projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
			// The main scene has just drawn these world transforms. Project only
			// fitted, visible mesh bounds so an empty slot cannot enlarge the mask.
			rigBounds.makeEmpty();
			player.traverseVisible(function (node) {
				if (!(node instanceof Mesh)) return;
				const source = node instanceof InstancedMesh || node instanceof SkinnedMesh ? node : node.geometry;
				if (!source.boundingBox) source.computeBoundingBox();
				if (!source.boundingBox) return;
				localToClip.multiplyMatrices(projection, node.matrixWorld);
				rigBounds.union(projected.copy(source.boundingBox).applyMatrix4(localToClip));
			});
			if (rigBounds.isEmpty()) return;
			const { min, max } = rigBounds;
			const occluders: Object3D[] = [];
			for (const group of groups) {
				if (group.parent && !group.parent.visible) continue;
				localToClip.copy(projection);
				if (group.parent) localToClip.multiply(group.parent.matrixWorld);
				if (!group.bounds.some(overlapsRig)) continue;
				for (const root of group.roots) if (root.visible) occluders.push(root);
			}
			if (!occluders.length) return;

			// Reserve in blocks so a turning barrel does not reallocate the target.
			// The three-pixel margin keeps contour taps inside the active viewport.
			const left = Math.floor((min.x + 1) * width / 2) - 3, right = Math.ceil((max.x + 1) * width / 2) + 3;
			const bottom = Math.floor((min.y + 1) * height / 2) - 3, top = Math.ceil((max.y + 1) * height / 2) + 3;
			if (right <= 0 || top <= 0 || left >= width || bottom >= height) return;
			const w = right - left, h = top - bottom;
			if (mask.width < w || mask.height < h) mask.setSize(Math.max(mask.width, Math.ceil(w / 32) * 32), Math.max(mask.height, Math.ceil(h / 32) * 32));
			// Clear the entire allocation, including spare texels neighborhood taps
			// can reach after the rig shrinks. The viewport still crops every draw.
			mask.viewport.set(0, 0, w, h);
			uniforms.texel.value.set(1 / mask.width, 1 / mask.height);
			uniforms.used.value.set(w / mask.width, h / mask.height);
			const rect = uniforms.rect.value.set((left + right) / width - 1, (bottom + top) / height - 1, w / width, h / height);
			// Allow for the nearest world-space depth texel of a baked roof.
			uniforms.depthBias.value = 2 * BATTLEFIELD_CELL_WORLD_UNITS / (camera.far - camera.near);
			crop.makeScale(1 / rect.z, 1 / rect.w, 1).setPosition(-rect.x / rect.z, -rect.y / rect.w, 0);
			maskCamera.copy(camera, false);
			maskCamera.projectionMatrix.premultiply(crop);
			maskCamera.projectionMatrixInverse.copy(maskCamera.projectionMatrix).invert();

			const target = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
			const autoClear = renderer.autoClear, resetStats = renderer.info.autoReset, shadows = renderer.shadowMap.autoUpdate, alpha = renderer.getClearAlpha();
			renderer.getClearColor(clear);
			try {
				renderer.autoClear = false; renderer.info.autoReset = false; renderer.shadowMap.autoUpdate = false;
				renderer.setRenderTarget(mask); renderer.setClearColor(0, 0); renderer.clear();
				player.traverseVisible(function (node) {
					if (!(node instanceof Mesh)) return;
					originals.set(node, node.material);
					node.material = Array.isArray(node.material) ? node.material.map(hullMaterial) : hullMaterial(node.material);
				});
				renderer.render(player, maskCamera);
				// Draw the original instanced meshes directly. Their parent group is
				// hidden when the normal scene uses a cached terrain color/depth atlas.
				for (const root of occluders) {
					root.traverseVisible(function (node) {
						if (node instanceof Mesh) { originals.set(node, node.material); node.material = roofs; }
					});
					renderer.render(root, maskCamera);
				}
				renderer.setRenderTarget(target, face, mip);
				renderer.render(overlay, camera);
			} finally {
				for (const [mesh, material] of originals) mesh.material = material;
				originals.clear();
				for (const material of rigMaterials) material.clippingPlanes = null;
				usedMaterials = 0;
				renderer.setRenderTarget(target, face, mip); renderer.setClearColor(clear, alpha);
				renderer.autoClear = autoClear; renderer.info.autoReset = resetStats; renderer.shadowMap.autoUpdate = shadows;
			}
		},
		dispose: function () {
			for (const paint of rigMaterials) paint.dispose();
			mask.dispose(); outline.dispose(); roofs.dispose(); overlay.geometry.dispose();
		},
	};
};

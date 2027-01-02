# Blackstep

This page describes the approved source, three base sockets and packed files.
The [current loader](../../asset-production.md#package-for-the-current-loader)
also articulates the forefeet and fits extra weapons by variant. A adds two
cheek guns. C adds the cheeks and two deck pods. B retains the three base
positions. Check the [physical slot order](../../README.md#what-the-game-requires)
before using the original three-weapon concept as a reference.

[The approved A concept and four views](../../chassis/blackstep/design.json)
led to one Tripo Studio geometry export. [Generation provenance](generated-source/generation.json) pins the unchanged export and input views. The [accepted neutral articulation](articulation/approval.json) keeps the short hip-to-knee link pointing rearward and the long shin coming forward. Both hips move independently of the knees and ankles.

All three [approved fitted models](fitted/approval.json) share one olive-and-sand body and an AC/38 roof mount. A has two TEMPEST particle cannons. B replaces them with two HAILSTORM/6 launchers, each with six measured exits. C uses an own-left ARC laser and an own-right RATTLER, whose barrel cluster shares one simulated origin. The waist shell stays with the pelvis so the hull can traverse without sweeping the tall hip guards.

## Playable kit

[Runtime kit](runtime-kit.json) identifies the approved base and cartridge bundle. The packing tool reads the three exact fitted GLBs, reduces the surfaces without moving pivots and muzzles, and writes one base asset and one bundle of alternate arm cartridges. A [local graphite relief](runtime-receiver/recipe.json) notches the inner rear of each shared forearm receiver for hip clearance while the rig moves and aims across its body. It is visible from the rear and below. The fitted art remains unchanged. The approved playable build adds a step-driven rise at the waist across all three fits, using the same pose for planted-foot solving, the visible torso and firing origins.

The packer balances the olive swatch's red and green channels so the battlefield shader assigns it to the moss ramp. The sand panels keep their original swatch.

The packer calls the [split foot builder](../../../../scripts/mech-design/build-blackstep-feet.py)
with Python 3. It fits two forward pads and a rear spur to each original ankle.
The original body, arms, joint positions, timing clips and weapon geometry
are shared with the previous playable revision.

```sh
git lfs pull
bun install --frozen-lockfile
bun scripts/mech-design/build-blackstep-kit.mjs --out design/mechs/generated/blackstep-kit
cmp design/mechs/generated/blackstep-kit/pixel.glb public/assets/mechs/blackstep/pixel.glb
cmp design/mechs/generated/blackstep-kit/variants.glb public/assets/mechs/blackstep/variants.glb
```

## Authoring

Use fresh output directories. The articulation and fit recipes were verified with Blender 5.2.3 LTS. The retained receiver relief was exported with glTF Blender I/O 5.3.43. Exporter builds can change metadata or reorder mesh data. The packer uses the pinned GLBs, not new Blender exports. These local tools never regenerate the Tripo source or modify the approved fits.

```sh
blender -b --python-exit-code 1 --python scripts/mech-design/blender/build_blackstep_articulation.py -- \
  --repo "$PWD" --recipe design/mechs/assets/blackstep/articulation/recipe.json \
  --out design/mechs/generated/blackstep-rig-rebuild
blender -b --python-exit-code 1 --python scripts/mech-design/blender/assemble_blackstep_family.py -- \
  --repo "$PWD" --output design/mechs/generated/blackstep-fits-rebuild \
  --palette scripts/mech-design/blender/blackstep_palette.py \
  --clearance scripts/mech-design/blender/blackstep_clearance.py
blender -b --python-exit-code 1 --python scripts/mech-design/blender/build_blackstep_receiver_relief.py -- \
  design/mechs/assets/blackstep/fitted/blackstep-a.glb \
  design/mechs/generated/blackstep-receiver-rebuild/relief.glb
```

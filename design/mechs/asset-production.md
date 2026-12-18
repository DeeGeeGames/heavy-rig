# Producing a playable rig family

Start with the [design brief and current mounts](README.md). Decide which parts
are shared and how the variants differ before building a body. Choose the
method that fits the available source.

## Choose a production method

| Starting point | How to build it | Example |
| --- | --- | --- |
| A new shape described well by broad planes | Author the body, pivots, paint, sockets and cartridges directly. Render the turnaround from the assembly. | [Rook recipe](../../scripts/mech-design/pixel_mechs/rook.py) and [assembly review](chassis/rook/assembled-turnaround/review.md) |
| A sculpt or imported shape worth preserving | Repair and articulate one source, fit the variants locally, then pack the shared parts and alternate cartridges. | [Blackstep](assets/blackstep/README.md) |
| An existing playable family | Resume its exact recipe. Change the smallest appropriate assembly and rebuild affected exports. | [Family records and commands](assets/README.md) |

For a **direct build**, the six plate-built families use
[build-roster-kits.py](../../scripts/mech-design/build-roster-kits.py). Use a
`pixel_mechs/<id>.py` recipe for the palette and paint mask, pelvis, torso,
hip, knee, ankle, sockets, base slot counts, body and cartridges. Coordinates
are in millimeters, Y up, +Z forward, +X own-left. The packer converts to meters,
shares identical fittings and accepts variant braces. Add the family to
`FAMILIES` when implementing it. A separate dense master, uploaded turnaround,
texture bake and reduction pass are unnecessary for this route.

For **imported geometry**, follow the [view and upload rules](visual-consistency.md#when-four-views-are-needed)
if generating a source from images. Preserve the raw export unchanged. Record
the exact inputs, provider, settings, visibility, job ID, cost and output hash.
Inspect the sides, rear and underside for fused links, missing surfaces, weak
connections and false openings. Account for all source geometry, including
parts replaced or removed. Use the [Blender inventory and rigid packager](../../scripts/mech-design/blender/README.md#inventory-and-package-a-new-source)
where applicable. Freeze the reviewed mapping before repairs. Use the
[optimization procedure](game-optimization.md) when measurements justify
reduction, rebuilding or baking. Measure pivots, clearances and cost per source.
The older Warden P2 recipe and its component budgets apply to that source.

## Modular consistency rules

- Keep one shared revision of the body, armor, cockpit, legs, rig and gait per
  family. Assemble variants from it. Avoid independently generated bodies.
  Record intentional local differences, such as Longbow B/C's fixed offhand
  brace. Check shared geometry and transforms on the exports.
- Define each socket's parent, pivot, orientation, attachment, clearance,
  supported equipment and physical slot. Distinguish fixed supports, any
  moving receiver and the removable cartridge. A variant may replace a whole
  housing or only its insert. An empty slot should keep the intended supports
  without leaving a firing weapon visible.
- Map the muzzle and each indexed exit to real geometry. A socket pivot sits
  behind the muzzle. A launcher can cycle several shots through fewer openings.
  [Warden A](assets/warden/pixel/manifest.json) maps six of each launcher's
  eight visible cells to indexed exits.
  Keep visible apertures, simulation exits and salvo sizes distinct.
- Stock cartridges describe variant fittings. A compatible refit can share the
  same housing and exits across models and tiers. Check family, clearance,
  visibility and firing with legal alternatives and empty neighbors.
- Review affected variants after shared changes. Generate matched views from
  the fitted assemblies, including hidden connections and underside. Keep
  source-shape, articulation, fitted art and playable approval scoped to the
  revisions actually shown.

## Package for the current loader

The normal game and model viewer use `public/assets/mechs/<id>/pixel.glb` and
`variants.glb`. [game-assets.ts](../../src/game-assets.ts) loads the families.
[authored-mech.ts](../../src/authored-mech.ts) pairs each alternate bundle with
its base, assembles playable frames and registers rendering and combat origins
together. Warden, Kestrel and Maul have dedicated adapters. Their high-detail
`game-ready.glb` files supply authoring data for the playable shells.

For the shared [cartridge loader](../../src/mech-cartridges.ts) used by the other
families, check these interfaces when adding a new family.

| Part | Current contract |
| --- | --- |
| Body | The loader expects rigid groups, including `rig_pelvis` and `rig_torso`. Set the waist origin and runtime height from the neutral model. |
| Legs | The current solver takes two direct pelvis → thigh → shin → foot chains. Use `rig_leg_left_thigh`, `rig_leg_left_shin`, `rig_leg_left_foot` and their right-side equivalents. Keep unit local scale on the pelvis and joints, nonzero link lengths, a clear forward or rearward knee bend at rest and real sole geometry. |
| Sockets | The plate packer uses the `rig_mount_` prefix. Parent each base socket directly to `rig_torso` with its zero-based `mountSlot`. Keep socket transforms on the base and independent socket tracks out of clips. |
| Fits | Store `fit_a` on the base and `fit_b`, `fit_c` and the matching `baseSha256` on the bundle. Each fit lists cartridge names in base slot order. Reuse A parts where appropriate. |
| Cartridges | Set `socket` to the exact parent socket name. The shared loader accepts integer `tubeCount` values of 1–12 for launchers, 0–12 for `dorsal-artillery` and zero otherwise. |
| Exits | Supply a forward `<id>_muzzle` and one `<id>_tube_<n>` node per indexed exit, starting at zero. Preserve empty anchor nodes during packing. |
| Finish | Use vertex colors and the material suffix ` plate colors`. The packer writes `_MECH_PAINT` for paintable surfaces. Check the [paint zones](../../src/authored-paint.ts) with original, custom and faction finishes. |
| Motion | Supply positive-duration `walk`, `run` and `backward` clips with nonzero `nativeUnitsPerSecond` or `nominalForwardSpeed`. The fixed-step [gait](../../src/authored-gait.ts) solves live leg contacts. Inspect the actual motion in play. |

**Inspect the assembled rig.** Two parts of the current model are built at
load time and can be missing from a standalone GLB review.

- [Auxiliary weapons](../../src/authored-auxiliaries.ts) are appended after
  the packed cartridges. Keep `baseMountCount` slots in the packed layout and
  include the extras exactly once in the final `getHardpoints` order. For
  example, Blackstep C's three packed positions plus two cheeks and two deck
  pods make seven. Model locks restrict replacements, while each weapon can
  still be removed.
- [Forefoot articulation](../../src/authored-forefoot.ts) splits one indexed
  plate mesh per foot at a measured ankle-local +Z station. Set `ballStation`
  for the new chassis. Keep a single plate material and mesh child per foot
  for this path. Check that each supporting forefoot stays planted as its heel
  rises and both shoes settle flat after braking. Check the seam, paint and
  ground contact on slopes.

## When integrating a new family

1. Register the chassis, frame IDs, roles and tradeoffs in
   [frames.ts](../../src/frames.ts), its anatomy in [style.json](style.json)
   and the physical slots, stock models and reserves in
   [hardpoints.ts](../../src/hardpoints.ts). Preserve saved IDs and slot order.
   Check dealer fits, hull values, refits, inventory and existing saves. Keep
   specialist behavior explicit in [frame tactics](../../src/frame-tactics.ts).
2. Map every fitted weapon to a usable default [fire group](../../src/fire-groups.ts),
   including sparse fits and weapons beyond number four. Verify the Rig Bay
   numbers, Link and Chain, ammunition and heat. Check allied and hostile use
   where applicable.
3. Set the loader's height and locomotion profile, fallback
   [frame rig](../../src/frame-rig.ts), [geometry](../../src/low-poly-chassis.ts)
   and [weapon origins](../../src/weapon-rig.ts). Check headlights, footstep
   selection, defeat joints and dropship clearance. Preserve the procedural
   fallback for missing, invalid or mismatched assets.
4. Sweep the [current traverse limits](../../src/torso-arc.ts) while moving.
   Keep the visible torso and firing origins on the same
   [simulation pose](../../src/authored-pose.ts). Test ARC beam tracking at
   the measured socket, including moving receivers. Check pivots, projectiles
   and indexed exits while turning, reversing and on uneven ground. A neutral
   straight ray alone cannot establish clearance.

## Verify and retain

Run the relevant [asset checks and rebuilds](assets/README.md) and
`bun run check`. Check [authored variants](../../tests/authored-variants.test.ts),
[fire groups](../../tests/fire-groups.test.ts) and [fallback models](../../tests/variant-models.test.ts)
when changing those interfaces. Verify that the intended factories loaded.
A working fallback can mask a broken kit.

Use `dist/models-study.html` for matched motion and game-angle comparisons.
Run `bun run test:rigs`, then open
`http://localhost:3003/index.html?rig-test=blackstep-c` with the desired
frame ID for the production handling yard. Compare **All mounts loaded** with
**Empty mounts**. Check walk, run, sprint, steering, braking, reverse, independent
aim and fire. Inspect mixed refits, livery and framing in the Rig Bay and
firing range, then the affected launch and combat sequences. Stop the preview
after review. Report simulated checks separately from physical input, audio,
balance, owner acceptance and measured hardware performance.

Retain only the approved step and necessary inputs under `chassis/<id>/` and
`assets/<id>/`. Keep recipes, hashes, provenance, accepted limitations and
approval scope together. Update [the manifest](assets/manifest.json) for changed
checkpoints and include a reproducible build check for new kits. Follow
[Git LFS tracking](../../.gitattributes). Keep drafts and validation captures
under ignored `design/mechs/generated/` or outside the repo. Restore and verify
the retained files independently of rebuilding them. An unchanged hash
establishes file identity, while runtime review covers the assembled result.

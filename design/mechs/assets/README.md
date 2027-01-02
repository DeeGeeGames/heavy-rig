# Playable rigs and retained authoring inputs

For a new design, start with the [design guide](../README.md) and
[production methods](../asset-production.md). For an existing family, check
`chassis/<id>/design.json` in the parent directory. Follow `activeGameDerivative`
or, for Rook and Morrow, `assembledTurnaround`. The [manifest](manifest.json)
pins checkpoint paths, sizes and SHA-256 hashes. The normal game loads
`public/assets/mechs/<id>/pixel.glb` and `variants.glb`.

The [finish references](playable-a-lineup.png), [first nine fits](playable-variants.png),
[27-rig lineup](field-roster.png), [Practice crops](field-roster-practice.png),
[Situation Sim sortie](field-roster-squad.png) and [measurements](field-roster.json)
show earlier revisions. Check [current hardpoints](../../../src/hardpoints.ts)
and [runtime assembly](../asset-production.md#package-for-the-current-loader)
for later additions, including auxiliary weapons and articulated forefeet.

## Restore and check

Run from the repository root. Use a fresh ignored output path for each rebuild.
The verifier checks the files listed in the manifest. The builders below
separately check that the retained inputs reproduce the playable files.

```sh
git lfs install --local
git lfs pull
bun install --frozen-lockfile
python3 scripts/mech-design/verify-assets.py
```

## Rook, Longbow, Morrow, Bastion, Harrow and Specter

Each [plate recipe](../../../scripts/mech-design/pixel_mechs/) defines the outline,
paint mask, joints, receivers and cartridges. Use `--check` to compare all six
families byte for byte, or `--family` and `--out` for a local inspection build.
The [Longbow](longbow/runtime-kit.json) and [Bastion](bastion/runtime-kit.json)
records identify the current playable versions. Their original turnarounds
document the earlier geometry.

```sh
python3 scripts/mech-design/build-roster-kits.py --check
python3 scripts/mech-design/build-roster-kits.py --family rook --out design/mechs/generated/rook-inspection
```

## Blackstep

The [Blackstep packer and comparison commands](blackstep/README.md#playable-kit)
use the same runtime cartridge format with a separate sculpted source, fitted
exports, split feet and directly authored Split Deck upper hull. Compare both output files.

## Sidelifter

The [three fitted assemblies](../chassis/sidelifter/design.json) retain the rear cab, armless hull and split feet. The [packer](../../../scripts/mech-design/build-sidelifter-kit.py) keeps the Escort body and cheek guns across all fits. Barrage replaces the roof cannon with a six-cell launcher. Interceptor replaces both main weapons. Slots run from the left roof cradle to the right cab rack, then the left and right cheeks.

```sh
python3 scripts/mech-design/build-sidelifter-kit.py --out design/mechs/generated/sidelifter-kit
cmp design/mechs/generated/sidelifter-kit/pixel.glb public/assets/mechs/sidelifter/pixel.glb
cmp design/mechs/generated/sidelifter-kit/variants.glb public/assets/mechs/sidelifter/variants.glb
```

## Warden, Kestrel and Maul

| Playable family | A-model triangles | Selected silhouette | High-detail source |
| --- | ---: | --- | --- |
| [Warden](warden/pixel/manifest.json) | 4,542 | Low wedge, extended nose and tapered gun arms | [39,748 triangles](warden/game-ready/README.md) |
| [Kestrel](kestrel/pixel/manifest.json) | 3,183 | Lean cockpit and forearm housings above reverse-jointed legs | [42,796 triangles](kestrel/game-ready/README.md) |
| [Maul](maul/pixel/manifest.json) | 5,936 | Swept shoulder guards, hydraulic gauntlets and braced feet | [50,718 triangles](maul/game-ready/README.md) |

Warden B and C change the shoulder weapons. Kestrel B and C replace the right gun with a laser or a two-exit launcher. Maul keeps the two inboard positions from its [four-mount design](maul/pixel/four-mount-review.json). Maul B also equips two outer shoulder guns at runtime. Maul and Bastion share a [foot recipe](../../../scripts/mech-design/pixel_mechs/strike_foot.py) with a separate heel and one continuous steel toe plate.

To reproduce the game models from the retained high-detail inputs, run both builders from the repository root. Use fresh output directories. Each builder verifies the resulting SHA-256 hashes against the current selection. The variant tests exercise the shared rig, cartridge sockets and alignment of rendered exits with simulation firing origins.

```sh
python3 scripts/mech-design/build-pixel-mechs.py --out design/mechs/generated/approved-pixel-rebuild
python3 scripts/mech-design/build-pixel-variants.py --out design/mechs/generated/approved-variant-rebuild
```

## Warden source history

The high-detail Warden authoring build reads the following inputs.

- `warden/game-ready/source.glb`: unchanged P2.0 source generated from approved views.
- `warden/optimization/{pod,right-pod}/pod.glb`: approved geometry and embedded bakes.
- The selected recipe and shared gait implementation named by the game-ready package.

Keep the packed `pod.blend` files and original pod comparisons to refine or
rebake those modules. The right pod recipe also reads
`warden/components/physical-origins.json`. Approved component comparisons remain
complete so their existing review builder can still reproduce the review page.

Other retained Blender files under `modular-assembly`, `repaired-chassis`,
`articulation-base`, `guards`, `interfaces` and `motions` are editable historical
checkpoints. They preserve useful earlier assembly and animation work; they are
not additional inputs to the selected P2 build. Original generated body and
launcher-donor models remain unchanged as provenance and potential module sources.

Superseded dense-master GLB exports, component bundles, per-frame matrix traces
and the old guard GIF are indexed in [archived-outputs.json](warden/archived-outputs.json).
Historical audit tools and detailed repair/gimbal reports use the same archive index.
Their original hashes and containing Git revisions are preserved; per-file revisions
override the top-level revision. Narrative reviews are indexed in
[Warden history](../history/warden/README.md). Historical
approval records label archived artifact paths with `storage: git-history`.
To recover PR ancestry after a squash merge or branch deletion, run
`git fetch origin refs/pull/69/head`. To run the complete historical workflow,
use a separate checkout at the archive revision,
restore its LFS files and use its original manifest and commands. No Git history
or shared LFS object storage is pruned by this cleanup.

New candidates and validation evidence belong in ignored `design/mechs/generated/`.
Retain the advancing result, necessary inputs, recipe, compact validation summary
and approval record. Regenerate derivative exports instead of retaining duplicate
review packages for every animation and intermediate assembly step.

The selected-export [modularity proof](warden/game-ready/modularity-proof.md) retains
only the exact owner-approved alternate/empty GLBs, nine matched review stills
and compact approval/fingerprint evidence in `warden/game-ready/modularity/`.
These are authoring experiments, not installed production configurations.

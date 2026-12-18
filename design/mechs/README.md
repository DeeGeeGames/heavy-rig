# Creating a Heavy Rig chassis

A **chassis** is the shared body, joints and stance. A **variant** is a frame with
its own hardpoints, stock equipment and gameplay role. A **refit** changes what
is installed on an existing frame. Start with the decision the owner wants to
make. A silhouette study can precede a frame ID, prices, balance or a 3D model.

| Task | Where to start | What to review |
| --- | --- | --- |
| Explore a new chassis or proposed mount layout | Describe its role, silhouette, leg geometry and proposed equipment in a draft brief | The requested shapes, connections and weapon positions |
| Illustrate a registered frame | [Compose a request](#compose-a-request) against the current checkout | The image against the actual loadout and [family references](visual-consistency.md) |
| Change a fit on an existing 3D chassis | Follow `chassis/<id>/design.json` to the selected model and [assemble the modules](asset-production.md#modular-consistency-rules) | The fitted geometry, unchanged body, empty sockets and exits |
| Produce a playable family | [Choose the production method](asset-production.md) and use the [rebuild commands](assets/README.md) | The exported assets **and** the assembled rigs in the production build |

Keep work within the requested stage. Approval of a concept covers that image.
It grants no permission to change gameplay, upload a model or replace game assets.

## Start with the design

Describe the silhouette from the combat camera and in profile. Specify the
cockpit, weight distribution, hip → knee → ankle direction, foot support, main
weapon masses and what stays on the body when weapons come off. Explain what
distinguishes the variants. Use A with a fully fitted representative loadout
as the usual starting point unless the owner requests another study.

For an **unregistered design**, work in ignored `design/mechs/generated/`.
Record proposed mounts by location, family and intended equipment. Label
assumptions, including any new capability. Compare against the same visual
references and review against that brief. [Blackstep's exploration](chassis/blackstep/concept/a/exploration-request.json)
predates its registered frame. It shows the level of detail useful for a leg
study. It is historical input, outside the CLI schema. Avoid borrowing another
frame's contract or adding a playable frame just to make a prompt. Reconcile
the selected design with the real frame and mounts when implementation is
authorized. Resolve discrepancies before claiming a gameplay match.

## What the game requires

- **Identity.** Use `PLAYABLE_FRAMES` in [frames.ts](../../src/frames.ts) for the
  live roster. The current format has A, B and C on each chassis. A uses the
  unsuffixed ID. Read the actual B/C IDs. Rook uses `rook-lancer` and
  `rook-escort`. Morrow uses `morrow-saturation` and `morrow-pursuer`.
  `FRAMES`, the composer and the offline builder also include their retired
  `-b` and `-c` prototypes.
- **Equipment.** [hardpoints.ts](../../src/hardpoints.ts) defines the ordered
  sockets, allowed models and stock packages. A hardpoint accepts one weapon
  in its family up to its size limit, subject to any model lock. A locked
  mount still accepts every tier of that model and can be emptied. Check
  [arsenal.ts](../../src/arsenal.ts) for models and ammunition and
  [frame-tactics.ts](../../src/frame-tactics.ts) for special behavior.
  Harrow's dorsal mortar uses AC/38 ammunition. Specter's sensor is part of
  the chassis.
- **Controls.** Four [fire groups](../../src/fire-groups.ts) can operate more
  than four weapons. `MAX_MOUNTS` follows the roster. Blackstep C currently
  has seven mounts. Saved equipment and prompt requests use physical slot
  order from `getHardpoints`. `weaponSlots` controls display order. Blackstep
  stores the roof first but numbers the forearms 1 and 2 and the roof 3.
- **Load and mass.** `stockPackage` supplies the fully fitted tier 0 loadout
  and starting reserves. Some start below capacity. Refits can leave sockets
  empty and change reserves. Recommended mass affects
  [speed](../../src/combat-resources.ts) and allows overload. The
  [Market](../../src/market.ts) separately builds complete randomized dealer
  packages within 110% of recommended mass. A concept can show a different
  legal fit.

These are the current implementation boundaries. A design can explore a
different body plan or equipment system. Flag any change the game would need.
For example, both knee directions work with today's two-legged
[solver](asset-production.md#package-for-the-current-loader). Extra pairs
of legs would require new motion and assembly support.

## Compose a request

The [style guide](style.json) supplies art direction and the
[composer](../../scripts/mech-design/prompt.ts) adds the selected equipment.
Framing, pose, lighting and proportions guide the image. The [original V3.1
specification](source/original-v3.1-spec.md) is historical. Use the actual
assembled model for current anatomy and the live hardpoints for equipment,
even where an older concept or the procedural fallback differs.

From the repository root with Bun 1.3.14 and Git LFS installed, use a fresh
output directory for each run. The [Warden example](chassis/warden/baseline-request.json)
illustrates a legal concept fit.

```sh
git lfs pull
bun install --frozen-lockfile
bun run mech:prompt design/mechs/chassis/warden/baseline-request.json design/mechs/generated/warden-example
```

Use `schemaVersion: 1`, `mode` (`baseline` or `variant`), `variantId`,
`background` (`Transparent` or `White`), `details` and a `loadout` entry per
physical slot, including auxiliaries. Use a compatible **model ID** without a
quality suffix and integer `rounds` from zero to capacity. Energy weapons take
zero. An empty slot is `{"weaponId": null, "rounds": 0}`. The `details` field
cannot change the mount contract. Variant edits also require `baselineId`.

To inspect a current stock fit before filling out a request, change the ID in
this example. The rows are in physical order.

```sh
bun -e '
import { getHardpoints, stockPackage, weaponNumber } from "./src/hardpoints";
const id = "blackstep-c";
const { loadout, reserves } = stockPackage(id);
console.table(getHardpoints(id).map(function (mount, slot) {
  return { slot, number: weaponNumber(id, slot), mount: mount.id,
    weaponId: loadout[slot], rounds: reserves[slot] };
}));'
```

The CLI writes `request.json`, `prompt.txt`, `contract.json` and
`attachments.json`. Baselines also get a pending `family-review.json`.
Inspect the prompt for chassis-specific details. Attach the actual files,
then follow the [visual review](visual-consistency.md). The CLI composes text
and checks data. It cannot inspect an image or grant approval.

**Check the weapon descriptions before generation.** The composer can
describe a Strobe (`pulse-laser`) as an unguided rocket pod, including in
the Bastion C stock fit. Use an energy emitter with no launch apertures.
Keep the original output and the corrected wording actually submitted.

`bun run mech:builder` writes an offline snapshot to
`design/mechs/generated/builder.html`. Its fully fitted preset picks the first
compatible model and default reserves per slot. For example, it gives a
Blackstep C deck pod 360 rounds where the stock package carries 90.
Export the request and run the CLI for verified attachments and review records.
Rebuild after catalog, reference or approval changes.

## Reuse and approval

For a concept edit **before a 3D body exists**, attach the active approved
baseline PNG as the edit target. Derive each sibling directly from that image.
Keep the body, pose, camera and finish. Change only the agreed fittings and
structural exceptions. With a 3D body, render the actual assembly instead.

The CLI checks the baseline ID, approval, image and request hashes, source
chassis and [gameplay signature](../../scripts/mech-design/catalog.ts).
The signature covers the chassis family and weapon catalog. Changes can
block an edit even when the silhouette still fits. The builder excludes such
baselines. An approved image can remain a valid style reference in the meantime.

If blocked, compare the original request, image and contract with the current
slots, compatible models and ammo. Record the differences and get explicit
revalidation for reuse or a revised baseline if needed. Preserve the original
decision and signature. [Rook](chassis/rook/design.json) records a scoped
revalidation. Never refresh hashes to clear a warning. Recheck affected
derivatives and views when their source or contract changes.

Keep only the approved result of each step and its necessary inputs. For a new
registered baseline, retain the PNG, exact request, submitted prompt, contract,
attachments and review under `chassis/<id>/concept/<variant>/`. In `design.json`,
set `chassisId`, `baselines`, `variants` and, after explicit owner approval,
`activeBaseline`. The approved entry needs `id`, `status: "approved"`,
repository-relative `image` and `request`, `imageSha256`, `requestSha256`,
`contractSignature` and a dated `approval` stating its scope. Record each
derivative's frame ID, parent ID and hash, inputs, output hash and separate
decision. Historical delegations applied to the recorded work only.

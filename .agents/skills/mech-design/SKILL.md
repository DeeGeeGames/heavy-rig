---
name: mech-design
description: Design Heavy Rig chassis, review concept images and variants, and prepare shared 3D bodies and weapon fittings. Follow the requested stage and current gameplay contracts.
---

Read [the design guide](../../../design/mechs/README.md) and the selected
`design/mechs/chassis/<id>/design.json` when present. Work within the requested
stage. Art approval alone does not authorize gameplay changes or asset replacement.

## Choose the starting point

- **New silhouette or proposed equipment.** Record the role, anatomy, stance
  and proposed mounts as a draft brief. An unregistered concept can come before
  a catalog entry. Check it against the brief and label any assumptions. Use a
  live contract once the frame exists.
- **Registered concept.** Look up the exact ID in `PLAYABLE_FRAMES` and all
  physical slots in `getHardpoints`. The prompt catalog includes retired IDs.
  Use a representative fully fitted A by default. Four fire groups can control
  more than four weapons. Include auxiliary slots in physical order even when
  player-facing numbers differ.
- **Existing 3D body.** Follow `activeGameDerivative` or `assembledTurnaround`
  to the selected model and verify the relevant hashes. Assemble variants from
  that shared body and interchangeable fittings. Render review angles from
  the assembly. Keep historical high-detail sources separate from playable
  assets.

## Concepts and review

Follow [visual consistency](../../../design/mechs/visual-consistency.md).
For registered requests run `bun run mech:prompt <request.json> <new-output-directory>`
from the repository root. Read the emitted prompt, contract and attachments.
Use the image-generation tool with the actual references. Preserve the real
output and any transparency. Report unavailable tooling instead of substituting
a diagram or another provider.

Before a 3D body exists, derive sibling image edits directly from the same
approved baseline PNG. Resolve stale signatures through explicit revalidation.
Review family resemblance and mount accuracy separately. Count assemblies,
check own-left and own-right, empty interfaces and physical connections.
Report occlusion and correct concrete defects. Show the actual candidate.

## Modeling and acceptance

Read [asset production](../../../design/mechs/asset-production.md) for 3D work.
Direct plate construction and fitted imported geometry both support the shared
kit. Use approved separate directional inputs for multi-view generation.
Honor the authorized upload scope and cost. Use the
[optimization procedure](../../../design/mechs/game-optimization.md) for
measured source repairs or reductions. Validate the actual exported files and,
for integration, the assembled production models with runtime fittings and gait.

Keep candidates and transient evidence in ignored `design/mechs/generated/`.
Record explicit owner decisions for the exact revision and stage. Approval
of one image, component, variant or preview covers only what was presented.
Respect any preview-before-commit instruction. Retain the selected result per
step, necessary sources, recipe, hashes and scoped approval. Verify the asset
manifest and relevant rebuilds when promoting a result.

# Reviewing a new rig design

## Use references for specific decisions

The [playable Warden, Kestrel and Maul lineup](assets/playable-a-lineup.png)
sets the finish. Use the close Rig Bay row to judge broad armor planes, edge
treatment and blocks of paint. Use the Practice row to judge what survives at
combat size. The [three approved concepts](visual-references.json) show how
mechanisms connect. Their fine surface detail, proportions and weapon counts
belong to those designs.

Give each chassis its own silhouette, palette and stance. Forward or rearward
knees, a low carrier without arms, an offset cockpit and asymmetric weapons all
have precedents here. A shared finish leaves room for a different construction.
Use a clean, full-resolution concept with readable joints and a small visor
accent. Check the game camera separately. Avoid painting a pixel grid into
the source.

For a registered baseline, [run the composer](README.md#compose-a-request).
It verifies the lineup hash and the active reference IDs, chassis, approvals,
paths and PNG hashes. Investigate missing LFS files or changed approvals before
changing a reference. Attach the actual PNGs in `attachments.json` to the image
generator. A path in a prompt cannot attach a file. For an unregistered study
use the same reference set manually.

Record the purpose of any owner-supplied reference, such as knee direction or
footprint. Preserve the actual submitted prompt, image inputs and hashes,
including edits or combined reference sheets. Respect the scope of permission
for private inputs. [Blackstep](chassis/blackstep/concept/a/attachments.json)
records the roles and hashes of private references without redistributing them.
For a sibling image edit, the approved same-chassis PNG is the edit target.

## Review the image

Inspect the actual result beside the references at matched framing. Keep
two reviews distinct.

1. **Family resemblance.** Compare paint against dark mechanisms, facets and
   bevels, joint construction, and the silhouette at range. Check the requested
   identity, including the direction of both thigh and shin links. In the
   baseline's `family-review.json`, fill in the candidate path and SHA-256 and
   give each criterion a `pass`, `fail` or `uncertain` with specific evidence.
2. **Mounts.** Check every location against the request and current contract
   or the clearly labeled proposal. Use the rig's own left and right. Count a
   pod, barrel array or emitter bank as one assembly. Record asymmetry, empty
   interfaces, supports, added or missing weapons and any occlusion. Separate
   visible holes, simulated firing exits, shots per cycle and carried rounds.
   Check the cockpit, armor, legs and fixed attachments for drift on variants.

Correct visible defects and use another angle to resolve uncertainty where
needed. Mark hidden surfaces as unseen. Show the owner the image, comparison
and mount findings. Record the decision against the exact image. One explicit
decision can cover both the baseline and its presented comparison. A changed
image needs fresh review. Keep older approvals within their recorded scope.

## When four views are needed

For **multi-view image-to-3D generation**, finish the family review and obtain
approval of the baseline first. Use that actual image to derive four separate
PNGs with matched neutral pose, scale, camera height, materials and lighting.
Use orthographic or near-orthographic framing. Front and back establish width
and connections. Own-left faces image-left and own-right faces image-right.
Label files outside the images. A contact sheet is useful for comparison.
Supply individual files to the generator.

Compare profiles for the same knee direction, joint centers and equipment.
Check arm and pod supports, waist, hips, ankles, soles and the proposed rear
and underside where visible. A far-side weapon may disappear in profile.
Correct contradictions without adding hardware to expose concealed parts.

Keep exact prompts, input and output hashes, the parent baseline, applicable
request or brief, and review together in the draft. Get explicit approval
of the **complete view set** before upload. Retain the selected views and
manifest under `chassis/<id>/turnaround/<variant>/`. Directional prompts are
manual.

The owner permits public model generation and uploads for approved rig work.
Honor narrower instructions for the specific run and any private inputs.
[Blackstep](chassis/blackstep/turnaround/a/manifest.json) allowed one private
run with those exact views. Check the authorized provider, visibility, number
of runs and cost before sending anything. View approval alone does not
authorize spending credits or sharing unrelated material.

For **directly authored or already assembled geometry**, render the views from
the fitted body. Include oblique, underside and game-angle views where useful.
[Rook's assembled turnaround](chassis/rook/assembled-turnaround/review.md)
shows how the view set can follow modeling. There is no need to generate
four new concept images or upload a body to swap cartridges.

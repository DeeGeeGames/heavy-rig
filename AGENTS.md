# Heavy Rig

- Browser-first standalone game with optional Steam desktop packaging for Windows and Linux x64. No backend. Preserve the standalone web build.
- Use Bun 1.3.14, its native HTML dev server, bundler, test runner, and file APIs.
- Keep gameplay under `src/`, tests under `tests/`, and static files under `public/`.
- Preserve fixed-step simulation, independent turret aim, persistent throttle, and keyboard/gamepad/touch controls.
- Use strict TypeScript without `any`, non-null assertions, or unchecked casts. Prefer function expressions and tabs.
- Use the ECSpresso skill for ECS behavior changes. Prefer published plugin APIs.
- Run `bun run check` and verify visible changes against a production preview.
- Report simulated inputs separately from physical controller/touch, audio, performance, and balance acceptance.
- Add or change tests only for meaningful regression protection; ask the owner if their value is uncertain.
- Keep assets relative, saves namespaced, and unrelated edits intact.
- Deliver through PRs against protected `master`; never bypass protection or merge without every required check succeeding for the current head.
- Release task-created processes and browser tabs; preserve shared/user resources.

## Mech design and production

For chassis concepts, visual variants or model production, read `.agents/skills/mech-design/SKILL.md` and start at `design/mechs/README.md`. Review mounts at every step. Use the proposed brief for an unregistered design and current gameplay hardpoints for a registered frame. Approved images and design records establish appearance and approval scope. Keep candidates as drafts until explicit owner approval. Do not replace game assets as part of concept-image approval.

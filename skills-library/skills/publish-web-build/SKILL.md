---
name: publish-web-build
description: Ship a playable web build safely after each milestone - type check and build, commit and push, publish privately (artifact host or static hosting), keep hashed assets in sync, write release notes, and never make anything public or spend money without the owner's say-so.
---
# Publish a web build

## Pre-flight
1. `npm run check && npm run build` pass.
2. The review gate passed (`review-gate`).
3. `vite.config.ts` has `base: './'` so the build runs from any path.
4. CREDITS.md lists every third-party asset (`asset-licensing-originality`).

## Commit and push
Commit with a message that says what players get ("Mole M3: upgrade grid, crew, rail cart"); push the working branch with retries on network errors. Open a PR only if the owner wants PRs.

## Publish privately
- **Claude artifact host**: `publish_files` with `index.html` + `assets/*` from `dist/`. On republish pass the live `base_version`, send the new hashed files, and `remove` the old hashed names (from `list_files` or the last publish). Unchanged big assets (textures) stay; don't resend them.
- **Static hosting** (Pages, Netlify, itch.io draft): upload `dist/` as a private/draft project. Anything public needs the owner's explicit OK first.
- Never change visibility/sharing yourself; tell the owner how if they ask.

## Release notes (to the owner, short bullets)
- What's new (player-facing words), with the link.
- What's still rough.
- What's next.
- How to test on their device (e.g. "open on your iPhone, portrait").

## Record
Save the version id, asset names and commit hash in project notes/memory so the next publish can remove the right files.

## Rollback
Keep the previous version id; if the new build breaks on the owner's device, republish the previous `dist/` from its commit.

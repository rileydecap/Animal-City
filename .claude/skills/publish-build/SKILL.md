---
name: publish-build
description: Commit, push and republish the private Animal City playable artifact after a milestone, keeping hashed asset files in sync.
---
# Publish the playable build

The playable build is a private artifact (slug in project memory `/game-design.md`, currently `18a1dfe5-6ad8-4b2d-9705-14e5736a54b3`). Never make it public or share it without Riley's say-so.

1. `npm run check && npm run build`, then `ls dist/assets` to get the new hashed names (`index-XXXX.js`, `index-XXXX.css`).
2. Commit with the session attribution lines and `git push -u origin <branch>` (retry network errors with backoff). No PR unless asked.
3. `get_artifact` (or your last publish result) for the live `version`.
4. `publish_files` with `slug`, `base_version`, files `index.html`, `assets/index-*.js`, `assets/index-*.css` (absolute paths under `dist/`), and `remove` the previous hashed names (they are listed in the last publish or `list_files`). Textures under `assets/textures` and `CREDITS.md` stay; only send them if changed.
5. Record the new version and asset names in your notes; update project memory with the milestone status and commit hash.
6. Tell Riley in a short bullet message with the artifact link: what's new, what's still rough, what's next.

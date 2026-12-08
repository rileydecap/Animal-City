#!/usr/bin/env bash
# Install the game-dev skill library and studio agents.
#   bash skills-library/install.sh          -> into this repo's .claude/
#   bash skills-library/install.sh --user   -> into ~/.claude/ (all projects)
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
dest="$(pwd)/.claude"; [ "${1:-}" = "--user" ] && dest="$HOME/.claude"
mkdir -p "$dest/skills" "$dest/agents"
for d in "$here"/skills/*/; do n=$(basename "$d"); mkdir -p "$dest/skills/$n"; cp -R "$d". "$dest/skills/$n/"; done
cp "$here"/agents/*.md "$dest/agents/"
echo "Installed $(ls "$here"/skills | wc -l) skills and $(ls "$here"/agents | wc -l) agents into $dest"

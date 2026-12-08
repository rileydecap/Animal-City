---
name: asset-licensing-originality
description: Use third-party assets and references safely - CC0/permissive sources, recording every asset in CREDITS.md, checking licences before use, what to do when downloads are blocked, and keeping characters, names and art original rather than copying existing games.
---
# Assets, licences and originality

## Sources (check reachability first; proxies often block CDNs)
CC0: Poly Haven (HDRIs, textures, models), ambientCG (PBR materials), Kenney (props, UI, audio), Quaternius (low-poly models), freesound.org CC0 filter (audio). Fonts: Google Fonts with OFL. Always re-read the licence on the asset page; some freesound items are CC-BY (credit required) or NC (no commercial).

## Record every asset
`public/assets/CREDITS.md`:
```
| File | Source URL | Author | Licence | Changes |
| assets/textures/waternormals.jpg | three.js examples | three.js authors | MIT | none |
```
No row = the asset doesn't ship.

## When downloads are blocked
Generate procedurally (`tsl-procedural-materials`, `baked-procedural-textures`, `procedural-audio`). Note in CLAUDE.md which hosts are blocked so future agents don't waste time.

## Originality (hard rule)
- Original names, characters, logos, UI and level layouts. No recreations of existing games' characters, art, music, maps or distinctive UI, even "renamed".
- Genres and mechanics are free to use (flying delivery, stealth, digging, life sim). Specific expression is not.
- No real brands on signs/products; invent ones (Greyline Developments).
- No real people's likeness or names.

## Money and publishing
Never buy assets or subscriptions, and never publish publicly, without the owner's explicit OK.

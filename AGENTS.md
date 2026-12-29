# Maintainer Contract for ai-dev-kit

When maintaining or updating this repository in any fresh session:

1. Read `DESIGN.md` and `kit-manifest.json` first — they are the complete source of truth for the architecture, skill selection criteria, and exclusion rules.
2. Run `node bin/init.mjs --check-upstream` to detect upstream skill renames, removals, or newly added skills before proposing updates.
3. Keep all upstream package names and skill lists declarative inside `kit-manifest.json`; never hardcode skill names in `bin/init.mjs`.
4. Keep `templates/AGENTS.md` concise (< 50 lines) and tool/language-agnostic.

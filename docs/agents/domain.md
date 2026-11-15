# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase.

## Before exploring, read these

- **`CONTEXT.md`** at the repo root (official domain glossary for Palmedex / FUKKM terminology).
- **`docs/adr/`**: read ADRs that touch the area you're about to work in.

*(Note: `CONTEXT-MAP.md` and directory `context.md` files belong to the repo's ICM navigation protocol; use them to locate files alongside `CONTEXT.md`.)*

If any domain doc doesn't exist yet, **proceed silently**. Don't flag its absence; don't suggest creating it upfront. `/domain-modeling` (reached via `/grill-with-docs` and `/improve-codebase-architecture`) updates `CONTEXT.md` and `docs/adr/` when terms or decisions are resolved.

## File structure

Single-context repo:

```
/
├── CONTEXT.md
├── docs/adr/
│   ├── 0001-rebranding-to-palmedex-medication-reference-tool.md
│   └── ...
└── src/
```

## Use the glossary's vocabulary

When your output names a domain concept (in an issue title, a refactor proposal, a hypothesis, a test name), use the term as defined in `CONTEXT.md`. Don't drift to synonyms the glossary explicitly avoids.

If the concept you need isn't in `CONTEXT.md` yet, that's a signal: either you're inventing language the project doesn't use (reconsider) or there's a real gap (note it for `/domain-modeling`).

## Flag ADR conflicts

If your output contradicts an existing ADR, surface it explicitly rather than silently overriding:

> _Contradicts ADR-0002 (…), but worth reopening because…_

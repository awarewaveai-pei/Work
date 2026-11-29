# oracle fallback: written adversarial self-review -- 2026-11-30 (card R4-J)

- target: `969a13e73..d3fa59179` (banner textPos enum -> continuous 0..1)
- oracle: codex BLOCKED (`scripts/oracle-quota.ps1 -Action check -Tool codex` exit 3, until 2026-12-01 05:51); codex-oracle
  is the only cross-model reviewer for a Claude-written change, so none was run.
- ORACLE_WAIVED: codex quota circuit breaker open (exit 3); replaced by the self-review below + a bit-identity check
  against HEAD's layout code. Mutation evidence not done: the change touches no privacy / visibility / erasure /
  consent / ownership guard (card brief limits mutations to those).

## Claims checked (each re-derived from the code, not the commit message)
1. Presets unchanged -- `banner-layout.ts` place3/mix return the endpoints exactly (w<=0 -> a, w>=1 -> z); centred-product
   branch keeps the old top / center / bottom pTop expressions. Proof by execution: HEAD's banner-layout.ts +
   composition.ts copied to a temp test, 1728 combos (12 sizes x 3 pictures x 4 product places x 3 presets x baked x
   typeAuto) -> `toEqual` identical apart from the new `textTravel` key. Temp files deleted.
2. Never through the product / outside the safe band -- every stackTop is a convex mix of the old preset places, which
   are already inside [t, bottom place]; centred product switches sides at 0.5 instead of passing through. Overlap
   matrix (a) and the 9:16 band test now include 0.3 / 0.7: green.
3. One field -- grep `textPos` in B: no enum literal left outside tests and the legacy-string mapping (`textPosOf`).
   Legacy strings reach the layout only through `textPosOf` (layout, AI design sanitizer, sanitizeLayout).
4. Per size (R4-I) -- slider and Shift-drag both write through `editShown` (StepText `place`, BannerStudio pointer move),
   so the other picked sizes get pinned; R4-I path test with `{ textPos: 0.3 }` green.
5. Drag side effects -- Shift-drag only starts on a stack key without its own drag; changing textPos drops the stack
   keys' drags via applySemantic, same as pressing 上／中／下 before (existing behaviour, not new).

## Residual
- Centred product: the stack jumps over the product at 0.5 (geometry; documented in the layout comment).
- The AI prompt (lib/script-forge/modules.ts) still asks for "top|center|bottom"; sanitizers map it. Out of card scope.

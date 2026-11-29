# oracle fallback: written adversarial self-review -- 2026-11-30 (card R4-K)

- target: `8b500d9da..0fb365ab7` (banner: drag keeps sizes, clause breaks, priceScale / ctaScale, CTA_GAP, 已微調 removed)
- oracle: codex BLOCKED (`scripts/oracle-quota.ps1 -Action check -Tool codex` exit 3, until 2026-12-01 05:51); not run.
- ORACLE_WAIVED: codex quota circuit breaker open (exit 3); replaced by the self-review below + one mutation.
- Mutation: `layoutBanner` drag branch disabled (`const dragged = false`) -> 5 named tests red ("drag headline / subtext /
  price / badge / cta on 4:5"); restored from HEAD (`git diff --quiet` clean) -> 11/11 R4-K green.

## Claims checked (re-derived from the code)
1. Every sizeLayout return carries FROZEN -- paths: settle (compose layouts), strong-mark grid (compose layouts),
   binary search / orphan loop (compose layouts), `share === undefined` and `from` branches (spread copies, FROZEN copied
   explicitly). So `FROZEN.get(A)!` in layoutBanner cannot be undefined.
2. Drag pass freezes all size inputs that read positions: type (A.headlineSize / subtextSize / textShare / balance), wrap
   width (`wrapW`, headline + subtitle, all three subtitle wrap branches), product scale (`kOf`, both productAt and the
   shared-column branch), logo height (`frozen.logoH`, the top-corner recompute skipped). Badge / price / CTA / trust
   sizes depend only on hs / ss / their scale -> frozen through hs / ss.
3. No positions = byte-identical path: `layoutBanner` returns `sizeLayout(f)` directly when positions is empty and no
   R4-K scale is set (old designs: absent scale = clampField undefined -> 1 -> `own()` false). Test "old design without
   priceScale / ctaScale is unchanged" green.
4. Clause rule applies on every path because it lives in compose (search, settle, hand-set, drag pass); chosen only
   when clause lines <= max(greedy lines, maxLines) -> never more lines than the size allows when greedy fit.
5. Per size: new fields are in SIZE_KEYS and written via `set` = editShown -> other picked sizes pinned (test: other
   sizes' layouts equal after each control).

## Residual (reported, not fixed)
- Title with a strong mark that used to sit on one line now breaks after the mark (intended by card #2; changes the
  look of existing comma titles).
- Couplings kept: price now-size = title x 0.78 x priceScale; CTA / badge / trust / price-was follow the subtitle size.
  The title / subtitle px sliders therefore move those too; their own sliders move only themselves.
- With automatic type the title already fills its room, so a bigger price / CTA shrinks all type to stay inside (fit
  rule) -- "only that element" holds when there is room (hand type or a short stack).
- A dragged element still takes no part in avoidance (existing invariant): dragged over the stack it overlaps it.
- The SVG / editor export draws the same lines (no squeeze was kept).

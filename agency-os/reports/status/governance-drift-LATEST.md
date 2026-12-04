# Governance Docs Drift - 2026-11

- Generated: 2026-11-12 19:38:15 +08:00
- Overall: **PASS**
- Scope: 4 long-term governance documents

## Status by check

| Check | Status |
|-------|--------|
| existence | PASS |
| mtime_drift | PASS |
| cross_reference | PASS |
| footer_present | PASS |
| mcp_set_consistency | PASS |

## Documents

| Doc | Path | Last modified (UTC) |
|-----|------|----------------------|
| Inventory | agency-os/docs/operations/cursor-mcp-and-plugin-inventory.md | 2026-11-12 11:28 |
| RoutingSpec | lobster-factory/docs/MCP_TOOL_ROUTING_SPEC.md | 2026-10-25 21:24 |
| RoutingMatrix | lobster-factory/docs/ROUTING_MATRIX.md | 2026-10-25 21:24 |
| Traceability | agency-os/docs/operations/TOOLS_DELIVERY_TRACEABILITY.md | 2026-10-25 21:42 |

## Findings

- mcp_set_consistency: shared=19 ; only_in_inventory=0 ; only_in_spec=0
- mtime_drift: span=18 days (youngest=2026-11-12; oldest=2026-10-25)
  - Inventory: 2026-11-12 (age 0 days)
  - RoutingSpec: 2026-10-25 (age 18 days)
  - RoutingMatrix: 2026-10-25 (age 18 days)
  - Traceability: 2026-10-25 (age 18 days)

## Notes

- This is an **informational snapshot**, not a build gate. WARN means the docs are out of lockstep but not necessarily broken; FAIL means a structural problem (missing file, span > 180 days).
- mcp_set_consistency uses a known-name allowlist; if a new MCP is added to registry, update the script.
- Designed for monthly invocation by `AgencyOS-MonthlyReview` routine; also runnable manually.
- Owner doc: this script. Trigger: `scripts\check-governance-docs-drift.ps1`.

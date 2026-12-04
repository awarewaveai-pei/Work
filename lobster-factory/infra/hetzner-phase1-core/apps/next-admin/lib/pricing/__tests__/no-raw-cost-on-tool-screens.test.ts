// A customer must never read what a call costs us (lib/pricing/viewer-money.ts). Every screen a product door can show
// (the tools, the door-only video pages, the shared tool components) prints money through useViewerMoney: a line that
// writes NT$ / US$ itself fails here. Staff-only screens (ops, the model comparison, the edit guide) are not doors.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..", "..", "..");
const SCREENS = ["app/(shell)/tools", "app/video", "components"];
const STAFF_ONLY = ["app/(shell)/tools/ai-models/", "app/(shell)/tools/edit-guide/"];
// A line may carry the sign when it goes through the viewer, is a comment, or is the customer's own selling price
// (a placeholder example, the print-on-demand price fields).
const THROUGH_VIEWER = /money\.(text|twd|batch)\(|viewerText\(|viewerTwd\(|twdCost\b/;
const OWN_PRICE = /placeholder=|priceNow|priceWas/;
const OWN_PRICE_FILES = ["app/(shell)/tools/publish/", "app/(shell)/tools/content/CostChip.tsx"];

function tsx(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === "__tests__" || name === "node_modules" ? [] : tsx(p);
    return /\.tsx$/.test(name) && !/\.test\.tsx$/.test(name) ? [p] : [];
  });
}

describe("tool screens never print our cost themselves", () => {
  it("every NT$ / US$ on a door's screens goes through useViewerMoney", () => {
    const bad: string[] = [];
    for (const file of SCREENS.flatMap((d) => tsx(join(ROOT, d)))) {
      const rel = relative(ROOT, file).replace(/\\/g, "/");
      if ([...STAFF_ONLY, ...OWN_PRICE_FILES].some((s) => rel.startsWith(s))) continue;
      readFileSync(file, "utf8").split("\n").forEach((line, i) => {
        if (!/(NT|US)\$/.test(line) || /^\s*(\/\/|\*|\/\*|\{\/\*)/.test(line)) return;
        if (THROUGH_VIEWER.test(line) || OWN_PRICE.test(line)) return;
        bad.push(`${rel}:${i + 1}: ${line.trim().slice(0, 120)}`);
      });
    }
    expect(bad).toEqual([]);
  });

  it("the session cost chip shows a customer credits, not cost", () => {
    const src = readFileSync(join(ROOT, "app/(shell)/tools/content/CostChip.tsx"), "utf8");
    expect(src).toContain("useViewerMoney");
    expect(src).toContain("creditsForCost");
  });
});

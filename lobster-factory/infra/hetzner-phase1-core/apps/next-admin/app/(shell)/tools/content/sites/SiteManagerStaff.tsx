"use client";
// Staff-only (/tools/content/sites): SiteManager plus the schedule's text-road buttons. A content door page renders
// SiteManager without this file, so its import closure names no /api/tools/sub-worker or /api/tools/codex-laptop
// (same split as ../ContentStudioStaff.tsx); `owner` comes from the server page (lib/tarot/subscription-owner.ts).
import SiteManager, { type TextRoadControl } from "./SiteManager";
import TextModelButtons from "./TextModelButtons";

export default function SiteManagerStaff({ owner, heading }: { owner: boolean; heading?: React.ReactNode }) {
  const textRoad: TextRoadControl = (p) => <TextModelButtons {...p} owner={owner} />;
  return <SiteManager textRoad={textRoad} heading={heading} />;
}

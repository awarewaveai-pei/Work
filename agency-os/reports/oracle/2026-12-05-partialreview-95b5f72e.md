# codex-oracle review -- 2026-12-05 14:01:54 +08:00

- mode: `review`
- scope: whole repo
- target: `7a9df56e3`
- context: E3 per-character voice. Conditions: NA rejects voiceAssetId not same-org audio (400); charge once, estimate=actual on mixed episode; VS accepts only voice_url (https) that NA resolved, refuses caller voice_path; speaker must be in shot characterIds else narrator; emotion only to styled providers (not ElevenLabs); old episodes NA->VS body byte-identical; cut_joins untouched.
- exit: 0 | elapsed: 102739ms | answer: 618B
- files-reviewed: lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/api/internal/video/workbench/quick-render/route.test.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/api/internal/video/workbench/quick-render/route.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/content/blocks/video-render.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/content/video/__tests__/render-client-voice.test.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/content/video/draft-render.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/content/video/render-client.ts, lobster-factory/infra/hetzner-phase1-core/apps/video-service/pipeline.py, lobster-factory/infra/hetzner-phase1-core/apps/video-service/server.py, lobster-factory/infra/hetzner-phase1-core/apps/video-service/tests/test_e3_scene_voice.py, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/backend/quick-render.cjs, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/backend/speech.cjs, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/scripts/projects-0.js, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/shared/episode-spine.js, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/shared/story-cast.js, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/tests/e3-character-voice.cjs, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/tests/gate.cjs
- deletions-reviewed: (none)

> Codex output, NOT verified truth. R0 requires the caller to confirm every
> `file:line` before acting on it. Archived so that SKIPPING the oracle is
> visible -- not so that its findings are trusted.

---

FINDING 1: Edge 故障轉用 Gemini 後，Gemini 音檔仍被視為角色指定的 Edge 聲線
  file:line   -> lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/shared/story-cast.js:491
  confidence  -> CONFIRMED
  scenario    -> 角色選 Edge 聲線，Edge 回傳 5xx；`speech.cjs:161-164` 改由 Gemini 配音，但完成的步驟仍保留以 Edge 設定產生的 `voiceKey`。`spokenLine` 因此取回 Gemini 音檔供成片使用，介面也顯示指定角色聲線已配好。
  why missed  -> 新測試使用直接成功的語音工作，沒有走現有的供應商 fallback。

TOTAL: 1 findings
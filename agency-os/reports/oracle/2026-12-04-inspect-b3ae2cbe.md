# codex-oracle inspect -- 2026-12-04 15:41:52 +08:00

- mode: `inspect`
- scope: whole repo
- target: `working tree (staged + unstaged + untracked)`
- context: (none given)
- exit: 0 | elapsed: 112820ms | answer: 6481B
- files-reviewed: (n/a for this mode)
- deletions-reviewed: (none)

> Codex output, NOT verified truth. R0 requires the caller to confirm every
> `file:line` before acting on it. Archived so that SKIPPING the oracle is
> visible -- not so that its findings are trusted.

---

{
  "design": {
    "eyebrow": "設計編輯器",
    "title": "把活動圖與商品圖做好",
    "sub": "你可以修好照片、排出不同尺寸的活動圖，或把設計放進商品模型圖。需要畫標誌與圖形時，也有向量編輯器可用。",
    "tasks": [
      {
        "title": "交出照片",
        "text": "放入要修的照片，帶回去背、調色後的圖片。"
      },
      {
        "title": "交出活動內容",
        "text": "填入圖片與文字，帶回適合不同版位的橫幅。"
      },
      {
        "title": "交出商品設計",
        "text": "選擇設計圖與產品，帶回可展示的模型圖。"
      }
    ],
    "features_title": "從原圖做到可交付的設計",
    "features": [
      {
        "name": "我的設計",
        "text": "你可以找回已存的圖片並下載，接著用於交稿或商品展示。"
      },
      {
        "name": "批次下載",
        "text": "你可以選取多張已存圖片並打包下載，整理一組交付素材。"
      },
      {
        "name": "照片去背",
        "text": "你可以選取照片中的圖片去背，取得適合疊在新背景上的素材。"
      },
      {
        "name": "局部填補",
        "text": "你可以標出照片要修改的區域，生成填補後的圖片。"
      },
      {
        "name": "邊緣遮罩",
        "text": "你可以替圖片選擇邊緣筆刷，做出帶透明邊的素材。"
      },
      {
        "name": "多尺寸橫幅",
        "text": "你可以用同一份活動內容選擇多個尺寸，帶回各版位的橫幅。"
      },
      {
        "name": "橫幅排字",
        "text": "你可以調整標題、字距與文字底襯，讓背景上的活動訊息更清楚。"
      },
      {
        "name": "橫幅匯出",
        "text": "你可以把完成的橫幅下載成 PNG、JPG 或 WebP，也能保留可編輯圖層。"
      },
      {
        "name": "商品合成",
        "text": "你可以選設計圖與產品，取得可下載的商品合成圖。"
      },
      {
        "name": "服飾預覽",
        "text": "你可以把設計用於 T 恤、帽 T 或大學 T，先看商品呈現。"
      },
      {
        "name": "向量範本",
        "text": "你可以從範本開始編輯向量圖，省去從空白畫面起稿。"
      },
      {
        "name": "向量去背",
        "text": "你可以在向量編輯器處理置入圖片的背景，再繼續排版。"
      },
      {
        "name": "向量輸出",
        "text": "你可以匯出畫板或儲存可再編輯的向量文件，方便後續修改。"
      }
    ],
    "steps_title": "從素材開始，做到能使用",
    "steps": [
      {
        "title": "放入素材",
        "text": "上傳照片或設計圖，或從我的設計找回已存作品。"
      },
      {
        "title": "完成畫面",
        "text": "依需求修圖、排橫幅、製作模型圖或編輯向量圖。"
      },
      {
        "title": "下載成品",
        "text": "檢查預覽後選擇格式，下載要交付或上架的圖片。"
      }
    ],
    "faq": [
      {
        "q": "我只有一張商品照片，可以從哪裡開始？",
        "a": "你可以先到修圖編輯器去背或調色，再把圖片用於橫幅。"
      },
      {
        "q": "同一張活動圖能做不同尺寸嗎？",
        "a": "橫幅編輯器可以選擇多個尺寸，並讓你逐張微調後下載。"
      },
      {
        "q": "模型圖能放到哪些商品上？",
        "a": "你可以從頁面提供的產品清單選擇；程式也列有 T 恤、帽 T、大學 T、馬克杯與提袋。"
      },
      {
        "q": "完成後還能再改嗎？",
        "a": "橫幅可下載保留圖層的檔案；向量編輯器也能儲存可再編輯的文件。"
      },
      {
        "q": "使用 AI 修圖會用到點數嗎？",
        "a": "編輯器中的 AI 操作會呼叫對應的生成服務；使用前請看畫面顯示的點數資訊。"
      }
    ],
    "cta_title": "把下一張圖做出來",
    "cta_sub": "登入我的帳戶，從照片、活動內容或商品設計開始。"
  },
  "inventory": [
    "設計入口包含我的設計、專業修圖、橫幅、模型圖與專業向量 — lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/portal/products.ts:96",
    "我的設計可選取多張圖片打包下載 — lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/designs/DesignsGallery.tsx:1258",
    "我的設計可下載單張圖片 — lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/designs/DesignsGallery.tsx:1362",
    "專業修圖提供去背、生成填補、邊緣遮罩及批次匯出面板 — lobster-factory/infra/hetzner-phase1-core/apps/next-admin/public/photo-pro-dock/dock.js:11",
    "專業修圖可開啟 PSD、PNG、JPEG、WebP 與 SVG 文件 — lobster-factory/infra/hetzner-phase1-core/apps/next-admin/public/editor-shared/ctx-photocraft.js:504",
    "橫幅可選多個尺寸並逐張微調 — lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/steps/StepSize.tsx:47",
    "橫幅可調字距與文字底襯 — lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/steps/StepText.tsx:98",
    "橫幅可下載 PNG、JPG、WebP、PSD 與 SVG — lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/steps/StepExport.tsx:176",
    "模型圖可選設計圖與產品後生成 — lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/mockup/MockupStudio.tsx:948",
    "模型圖合成結果可下載 — lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/mockup/MockupStudio.tsx:899",
    "模型圖產品定義包含 T 恤、帽 T、大學 T — lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/studio/mockup-prompt.ts:17",
    "模型圖產品定義包含馬克杯與提袋 — lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/studio/printful-mockup.ts:58",
    "專業向量提供範本、去背、WebP 與批次匯出面板 — lobster-factory/infra/hetzner-phase1-core/apps/next-admin/public/vector-pro-dock/dock.js:8",
    "專業向量可匯出整個畫板並儲存 .vectorcraft 文件 — lobster-factory/infra/hetzner-phase1-core/apps/next-admin/public/editor-shared/ctx-vectorcraft.js:182"
  ]
}
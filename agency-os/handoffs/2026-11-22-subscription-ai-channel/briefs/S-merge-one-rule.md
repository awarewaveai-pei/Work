# S-merge　「接受外部交稿」與「今天交了幾篇」只留一份規則

先讀 `briefs/COMMON.md`、`briefs/S1-S2-site-list-and-brief.md`、`briefs/S3-site-intake-settings.md`。S1+S2（`4431dedac`、`e009119c3`）與 S3（`42a447cce`）都已在 main。路徑相對 next-admin。

## 問題
兩張卡各寫了一份同樣的規則：
- S3：`lib/content/brand-voice.ts` 的 `externalIntakeOn()`、`externalDailyCount()`，`lib/content/topics/store.ts` 的 `externalTopicsSince()`，收件處用**台北時間**算「今天」，**兩個入口的交稿都算**。
- S1+S2：`lib/content/topics/intake-sites.ts` 自己讀這兩個欄位、自己算當天篇數，用**組織自己的時區**算「今天」。

兩份並存，之後一定會漂移，而且兩邊算出來的數字現在就可能不一樣。

## 操作者的規則（監工 11-30 決定）
- 「每天幾篇」只算 **MCP（GPT）交的稿**（`source_ref.submitted_via = 'mcp'`）。網頁表單是人親手交的，不吃這個額度。
- 「今天」用**組織自己的時區**，跟自動產文的每日上限用同一個函式（找 `brandDay` 或現有的同等函式，不要自己寫）。

## 要做
1. 只留 S3 那一套讀值函式（`externalIntakeOn`、`externalDailyCount`）和一個計數函式。計數函式要加上「只算 mcp」和「組織時區的今天」。
2. `intake-sites.ts`（`get_sites`／`get_brief` 的「今天還可交幾篇」）和收件處的上限檢查，都改用這一套。刪掉 `intake-sites.ts` 裡自己寫的那份。
3. 刪掉的東西逐一列在回報裡。

## 測試（只寫這些）
- 網頁交的稿不佔額度：當天已有 N 篇網頁稿時，MCP 仍可交，`get_brief` 顯示的剩餘篇數也正確。
- 時區：用一個不在台北時區的組織，在台北已過午夜、該組織還沒過午夜時，算出來的今天正確。
- `get_brief` 的剩餘篇數和收件處的擋下時機一致。
- `npx tsc --noEmit` ＋ **全套** `npm test`，在前景跑完。

## 邊界
不改 probe、不改設定頁、不加 migration、不部署、不 push。要等全套跑完並 commit 後才結束。commit 用 pathspec。

回報（繁體中文）：FILES／刪掉了什麼／TESTS（全套數字）／COMMITS／RISKS／一句結論。

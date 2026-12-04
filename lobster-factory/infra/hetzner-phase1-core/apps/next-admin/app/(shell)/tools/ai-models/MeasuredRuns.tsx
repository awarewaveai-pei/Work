// 實測紀錄 tab of /tools/ai-models — real paid/free runs (article text/images, copy, banner copy, video, music, speech/audio).
// Every figure is a recorded run (WORKLOG heading or bake-off folder in the source line); no catalog value is read or changed here.
// Each test is its own sub-tab (?tab=measured&test=<key>), grouped by category; rows inside a test stay cheapest first.
// Region-edit (圖片局部編輯) is on /tools/edit-guide section 十一, not repeated here. Styles: .mr-* in app/globals.css.
import Link from "next/link";
import { MUSIC_RATES, musicUsd } from "@/lib/ai/cost-model";
import { nt } from "@/lib/studio/model-options";
import { bakeoffHref, type BakeoffSlug } from "./bakeoff-pages";
import BannerCopyBakeoff from "./BannerCopyBakeoff";
import LocalImageModes from "./LocalImageModes";

/** NT$ of one song from the app's own music price table, so a list price here cannot drift from the app. */
const songNt = (id: keyof typeof MUSIC_RATES) => `NT$${nt(musicUsd(id)).toFixed(2)}`;

type Verdict = "good" | "bad" | "todo";
type Row = { date: string; model: string; asked: string; money: string; result: string; src: string; verdict?: Verdict; plain?: boolean; rank?: number;
  /** A control run (old method on a model already listed): shown, but not counted as a model. */
  control?: boolean };
type CategoryKey = "text" | "image" | "video" | "audio";
type Shot = { img: string; model: string; how: string; facts: string; result: string; verdict?: Verdict; prompt?: string; promptNote?: string };
type Group = {
  key: string; category: CategoryKey; title: string; subtitle?: string;
  /** The one question the test answers, and what was decided — shown on the overview card and the test header. */
  question: string; conclusion?: string;
  /** Only for a test without rows (its results live in `page` or `body`); otherwise both come from the rows. */
  date?: string; models?: number;
  /** What one counted row is (default 個模型); e.g. the ElevenLabs rows are API features, not distinct models. */
  unit?: string;
  intro?: string; rows: Row[];
  /** A test that renders its own results, drawn under the header. */
  body?: React.ReactNode;
  /** The body carries its own summary, so the header shows no facts/conclusion/method. */
  ownSummary?: true;
  /** Other tests or tools this one belongs with, linked under the header. */
  related?: { label: string; href: string }[];
  /** Runs with a picture: one card each (picture, method, result, the prompt sent), in collapsible sections. */
  shots?: { title: string; note?: string; open?: boolean; items: Shot[] }[];
  image?: { src: string; alt: string; caption: string };
  /** The exact prompts sent, shown in collapsed blocks under the rows. */
  prompts?: { label: string; text: string }[];
  /** The full bake-off page, embedded in a sandboxed iframe from the staff-only bakeoff route. */
  page?: BakeoffSlug;
};

const CATEGORIES: { key: CategoryKey; label: string }[] = [
  { key: "text", label: "文字" },
  { key: "image", label: "圖片" },
  { key: "video", label: "影片" },
  { key: "audio", label: "音訊" },
];

const W9 = "2026-11-13（續9）影音工作台三張卡整合：音樂生成接三模型、圖片局部編輯器補齊、新工具破框貼文動畫";
const W12 = "2026-11-13（續12）ElevenLabs 免費額度接進配音、字幕辨識、音軌分離、去配樂・重配音效";
const W5 = "2026-11-14（續5）破框：入口邊開格、照參考改寫提示詞、頁面畫鎖定遮罩（任務自己的輸入）";

const ART = "agency-os/reports/model-bakeoff/2026-11-article/（key.json、editor-review.md）";

const ARTIMG = "agency-os/reports/model-bakeoff/2026-11-article-image/（runs.json、image-bakeoff.html）";

const BANNERIMG = "banner 實測：agency-os/handoffs/2026-11-26-banner-pro-design/PLAN-R4.md（R4-N）、commit 4791f386a／362a2a0ea；監工 2026-12-03／12-04 正式站與筆電實跑";
const LOCALIMG = "agency-os/reports/model-bakeoff/2026-12-local-image/（runs.json、img/）；原始檔筆電 D:\\AI\\bench\\U1";
// The banner prompts the laptop runs were sent, verbatim: D:\tmp\l9run\scene.txt, product.txt, edit.txt (R4-N2),
// edit-r4n4.txt (R4-N4 = the live guideBasePrompt for this scene, no text area); R4-N3 = guideBasePrompt at 4f41ac3ba.
const BN_SCENE = "Photorealistic advertising photo, 16:9: a sunlit aromatherapy and art therapy studio, wooden table with dried lavender, a watercolor palette and brushes, plants by the window, the left half calm for a headline, no text, no letters, no logos.";
const BN_PHOTO = "Photorealistic advertising photo, 16:9: place the dropper bottle from the reference image, unchanged (same shape, label and colours), standing on a wooden table at the right third of the picture, about one third of the picture height tall, in a sunlit aromatherapy and art therapy studio with dried lavender, a watercolor palette and plants; the left half calm for a headline; no text, no letters, no logos.";
const BN_EDIT_HEAD = "It shows one product on a plain flat grey background. The grey is NOT part of the scene and NOT a wall or a backdrop: it is only an empty placeholder, replace ALL of it. Replace the entire grey background with this scene: A sunlit aromatherapy and art therapy studio: wooden table with dried lavender, a watercolor palette and brushes, plants by the window. Keep the product exactly as it is: the same size, the same position in the frame, the same shape, label, text and colors -- unchanged, not moved, not resized, not redrawn, not relabeled. ";
const BN_R4N2 = `Edit this image. ${BN_EDIT_HEAD}Make it stand on a real surface of the scene with a soft contact shadow beneath it, and light it to match the scene. Photorealistic advertising photo; add no text, letters or logos anywhere.`;
const BN_TAIL = "Make it stand on a real surface of the scene -- a table, counter or shelf -- with a soft contact shadow beneath it, and light it to match the scene's light direction and color temperature. Photorealistic advertising photo; add no text, letters or logos anywhere. Keep clean negative space for a headline.";
const BN_R4N4 = `Edit this image. ${BN_EDIT_HEAD}${BN_TAIL}`;
const BN_R4N3 = `Edit image 1. ${BN_EDIT_HEAD}Image 2 is the same product photographed at full detail: copy its label, text and colors exactly onto the product in image 1, without moving or resizing it. Image 2 is only that detail source -- draw nothing else from it. ${BN_TAIL}`;
const BN_GUIDED = "Image 2 is a LAYOUT GUIDE ONLY: it shows this same product at the exact size and position it must have in the new picture. Match that size and position precisely. Render a completely new photorealistic scene around it; do NOT copy the guide's grey background, flat lighting or empty look.";
const BN = (f: string) => `/guides/banner-laptop/${f}.webp`;
// Prompts of the 2026-11-30 story-video runs, verbatim from the run scripts (D:\tmp\video-story-test\prompts\run4.py, real2.py, real1.py).
const PAPERCUT_STYLE = "Hand-cut paper art, single sheet scissored and knifed into flat silhouettes and hollowed lattice patterns, tiny fibers feathering the cut edges, layers casting faint shadow. Flat folk ornament built from interlocking solids and holes. Cinnabar red, paper white, black, gold, blue-green. Folk-inspired, flat, decorative.";
const PAPERCUT_PROMPT = [
  `Art style: ${PAPERCUT_STYLE} Every frame of the whole video is drawn in this art style.`,
  "Every frame, from the first to the last, is a full-bleed 16:9 shot of the scene described below with the character in it, with no black bars, no split screen and no text.",
  "{圖1} is the design sheet of the character Xiao Ye: keep her face, black shoulder-length bob, cream oversized sweater, dark trousers and the dark blue tarot card with gold stars. {圖2} shows the paper-cut art style and texture to use. The sheets' plain backgrounds and layouts are not part of the picture and are replaced entirely by the scene.",
  "Scene: at night by the window, Xiao Ye brings the tarot card close to her chest; fine gold light rises from the card face, gold stars lift off the card one by one as if carried by an unseen wind and drift out along the window; the dark room is cut by starlight into layered paper-like edges of light and shadow, mysterious and gentle.",
  "Sound: quiet night room tone, a soft rustle of paper, a gentle twinkling chime as the stars drift away. No speech, no singing.",
].join("\n");
const LIVE_PROMPT = [
  "Art style: photorealistic live-action film, shot on a cinema camera, natural skin texture, real room, soft practical lighting. Every frame of the whole video is live-action, not animation or illustration.",
  "Every frame, from the first to the last, is a full-bleed 16:9 shot of the scene described below with the character in it, with no black bars, no split screen and no text.",
  "{圖1} is the design sheet of the character Xiao Ye: keep her face, black shoulder-length bob with bangs, cream oversized sweater, dark trousers and the dark blue tarot card with a gold star. The sheet's plain background and layout are not part of the picture and are replaced entirely by the scene.",
  "Scene: at night by the window of her small apartment, Xiao Ye brings the tarot card close to her chest; fine gold light rises from the card face, small glowing gold stars lift off the card one by one as if carried by an unseen wind and drift out of the open window into the night sky over the city; the dark room is lit softly by the starlight, mysterious and gentle.",
  "Sound: quiet night room tone, distant city hum, a gentle twinkling chime as the stars drift away. No speech, no singing.",
].join("\n");
const FLUX_PROMPT = "Turn this illustration into a photorealistic studio photograph of a real young East Asian woman: same black shoulder-length bob with bangs, same cream oversized knit sweater, dark wide trousers, white sneakers, holding the same dark blue tarot card with a gold star. Full body, standing, plain light background, natural skin texture, soft studio light, 50mm photo. Not an illustration.";
const REF_SYNTAX = "{圖1}／{圖2} 的寫法：Seedance 2.0 [Image1]／[Image2]；Kling 4.0 Flash @image_1／@image_2；Kling 3.0 Omni <<<image_1>>>／<<<image_2>>>；Gemini Omni「The first reference image」（只有一張時寫 The reference image）。";
const STORY_SRC_P = "監工直呼 Replicate／Google API，prediction id 在 D:\\tmp\\video-story-test\\sound-test\\runs.json；實扣＝操作者貼的 Replicate 帳單；2026-11-29 列＝WORKLOG 2026-11-29 影片工作台故事片人物一致批 0–3";
const BREAKOUT_SRC = "監工直呼 Replicate／Google API，prediction id 與用量在 D:\\tmp\\video-story-test\\breakout-test\\w13\\runs.json；Replicate＝計費秒數×頁面標價（Seedance US$0.09／秒、Kling US$0.094／秒）；Gemini＝回應用量×GEMINI_VIDEO_RATES（估算）";
const BREAKOUT_ASK_X = "小夜主圖（插畫，無真人）做成 IG 貼文；主角小夜拿著塔羅牌從照片走出來、往下越過按讚列；5 秒、720p、9:16";
const BREAKOUT_ASK_L = "沒有人的拿鐵照片（重新生成的，不是 11-15 那張）做成 IG 貼文；鯊魚往下衝出照片；5 秒、720p、9:16";
const BREAKOUT_PROMPT_X = "Locked-off screen recording of one social media post, framed as the first frame throughout; no camera move, zoom, scroll or cut. Only the photo is a live 3D scene: the subject — 照片裡的女孩小夜拿著塔羅牌，從照片裡走出來，往下跨過按讚列 — (in the photo or emerging from it) bursts out through the photo's border in full 3D toward the viewer, covering part of the interface below. Realistic scale and perspective, lighting matching the photo; debris or motion blur only at the photo edge. The interface (header, icons, likes, caption, navigation) is a flat printed layer frozen pixel for pixel from the first frame: same words, numbers and icons, no new text or logo, hidden only where the subject passes in front. Still for one second, then a sudden fast breakout, then a slow push toward the viewer.";
const BREAKOUT_PROMPT_L = "Locked-off screen recording of one social media post, framed as the first frame throughout; no camera move, zoom, scroll or cut. Only the photo is a live 3D scene: the subject — 一隻鯊魚張大嘴，捲著浪花從照片裡往下朝鏡頭衝出來 — (in the photo or emerging from it) bursts out through the photo's border in full 3D toward the viewer, covering part of the interface below. Realistic scale and perspective, lighting matching the photo; debris or motion blur only at the photo edge. The interface (header, icons, likes, caption, navigation) is a flat printed layer frozen pixel for pixel from the first frame: same words, numbers and icons, no new text or logo, hidden only where the subject passes in front. Still for one second, then a sudden fast breakout, then a slow push toward the viewer.";
const STORY_SRC_L = "監工直呼 API，D:\\tmp\\video-story-test\\real-test\\runs.json；Kling 實扣＝頁面標價 US$0.094/秒×5 秒";
const STORY_ASK_P = "專案「實測｜深夜的塔羅牌」鏡頭 2（小夜拿塔羅牌近胸前、金星飄出窗外），兩張角色圖（立繪＋剪紙風），同一段英文提示詞，5 秒、720p、16:9、要求有聲";
const STORY_ASK_L = "同一鏡頭，只用一張真人照片立繪當角色圖，真人風英文提示詞，5 秒、720p、16:9、要求有聲";

const href = (key?: string) => (key ? `/tools/ai-models?tab=measured&test=${key}` : "/tools/ai-models?tab=measured");

const GROUPS: Group[] = [
  {
    key: "article-image",
    category: "image",
    title: "文章配圖",
    question: "哪一個來源畫得出符合文章內容的圖？",
    conclusion: "GPT-Image-2 低、Nano Banana 2.1、FLUX dev 三個沒有出錯；預設維持 FLUX schnell，另留 GPT-Image-2 低、Nano Banana 2.1、Codex 免費生圖可選。",
    page: "image",
    intro: "2026-11-25 正式站。目的：哪一個來源畫得出符合文章內容的圖。寫文章的 AI 為每張圖寫一句英文畫面描述，同一組描述給六個來源各畫一次，封面套上統一版型；另用改版前的做法畫一組對照。照新做法畫的每一張都跟它那一段有關；操作者看過後判定 GPT-Image-2 低、Nano Banana 2.1、FLUX dev 三個沒有出錯。中文一篇、英文一篇（「workplace burnout」），六個來源在兩篇上都是完整的四張。免費圖庫沒有測。操作者的決定（2026-11-25）：預設維持 FLUX schnell；另外保留 GPT-Image-2 低、Nano Banana 2.1 和 Codex 免費生圖可以選，之後再測一次再決定要不要換。FLUX dev 和 FLUX 2 Klein 4B 不放進文章的選單。",
    rows: [
      { date: "2026-11-25", model: "Codex 免費生圖（ChatGPT 訂閱）", asked: "「職場倦怠」一篇文章的封面底圖＋三張內文圖，同一句英文畫面描述、照片感", money: "實扣 NT$0", result: "四張都跟段落有關。每張 42–55 秒，四張共 3 分 14 秒，沒有被額度擋下。只能本人按、筆電要開著；排程用不了。操作者：留著當免費選項。英文文章也測過四張（每張 50–59 秒），同樣貼題。", src: ARTIMG, plain: true },
      { date: "2026-11-25", model: "FLUX 2 Klein 4B", asked: "「職場倦怠」一篇文章的封面底圖＋三張內文圖，同一句英文畫面描述、照片感", money: "實扣 NT$0.06／張", result: "四張都跟段落有關，每張約 8 秒。操作者沒有列入「沒出錯」的三個。英文文章也測過四張，同樣貼題。", src: ARTIMG, plain: true },
      { date: "2026-11-25", model: "FLUX schnell（原本的預設）", asked: "「職場倦怠」一篇文章的封面底圖＋三張內文圖，同一句英文畫面描述、照片感", money: "實扣 NT$0.10／張", result: "四張都跟段落有關，每張 5–8 秒，最快。操作者沒有列入「沒出錯」的三個。英文文章也測過四張，同樣貼題。", src: ARTIMG, plain: true },
      { date: "2026-11-25", model: "GPT-Image-2 低", asked: "「職場倦怠」一篇文章的封面底圖＋三張內文圖，同一句英文畫面描述、照片感", money: "實扣 NT$0.64／張", result: "操作者判定沒有出錯。每張 15–18 秒。英文文章「workplace burnout」也測過四張，同樣貼題。", src: ARTIMG, plain: true, verdict: "good" },
      { date: "2026-11-25", model: "FLUX dev", asked: "「職場倦怠」一篇文章的封面底圖＋三張內文圖，同一句英文畫面描述、照片感", money: "實扣 NT$0.80／張", result: "操作者判定沒有出錯。每張 8–12 秒。英文文章也測過四張，同樣貼題。", src: ARTIMG, plain: true, verdict: "good" },
      { date: "2026-11-25", model: "Nano Banana 2.1", asked: "「職場倦怠」一篇文章的封面底圖＋三張內文圖，同一句英文畫面描述、照片感", money: "實扣 NT$1.82／張", result: "操作者判定沒有出錯。每張 28–33 秒，最貴也最慢。英文文章也測過四張，同樣貼題（三張內文圖是補畫的）。", src: ARTIMG, plain: true, verdict: "good" },
      { date: "2026-11-25", model: "對照：改版前的做法（FLUX schnell＋中文替代文字）", asked: "同一篇文章的封面底圖＋三張內文圖，但只給每張圖的中文替代文字，沒有英文畫面描述", money: "實扣 NT$0.10／張", result: "四張都跟文章無關：封面畫成寺廟與湖景，「跟主管談工作量」那一段畫成熱氣球和小花。問題出在只給替代文字，不在模型。", src: ARTIMG, plain: true, verdict: "bad", control: true },
    ],
  },
  {
    key: "local-image",
    category: "image",
    title: "筆電免費生圖（三種模式）",
    question: "文字生圖、參考圖生圖、人像不變生圖，各用哪個免費模型？",
    conclusion: "操作者判定（2026-12-03）：寫實照片 Z-Image Turbo＞FLUX.2 klein 4B＞ChatGPT 訂閱；打光照片 ChatGPT 訂閱＞FLUX.2 klein 4B＞Z-Image Turbo；參考圖顏色最接近 FLUX.2 klein 4B＞ChatGPT 訂閱＞Qwen-Image-Edit；參考圖細節多 ChatGPT 訂閱＞FLUX.2 klein 4B＞Qwen-Image-Edit；人像不變 ChatGPT 訂閱＞Qwen-Image-Edit＞FLUX.2 klein 4B。",
    intro: "2026-12-03 筆電實跑，27 張全部 NT$0。目的：影片工作台要加「筆電（免費）生圖」，先決定三種模式各用哪個模型。三句場景提示（夜市、辦公室、海灘）在三種模式、四個模型逐字相同；三種模式只差給不給圖、提示最後多不多一句。Z-Image 不能吃圖，只做文字生圖；Qwen-Image-Edit 一定要給圖，不做文字生圖；所以每種模式各比 3 個。本機模型（RTX 5060 8 GB、WSL 裡的 ComfyUI）同一個 seed 42、1344×768；Codex 走同一台筆電登入的 ChatGPT 訂閱，雲端生成。參考圖是一張先生成的水彩插畫；人像的臉是 AI 生成的虛構人物。秒數＝送出到拿到圖，本機第一張含載入模型。每張圖的「通過／有缺點／出錯」是監工看圖的判斷，理由寫在圖下。",
    related: [
      { label: "Banner 放商品（同一批筆電模型）", href: href("banner-local") },
      { label: "文章配圖", href: href("article-image") },
    ],
    body: <LocalImageModes />,
    rows: [
      { date: "2026-12-03", model: "Z-Image Turbo（筆電本機）", asked: "文字生圖三張（只能文字生圖）", money: "NT$0", result: "三張都清楚、寫實，每張 8–11 秒。檔案 4.5 GB（另需文字編碼器 8.0 GB），Apache-2.0。操作者：寫實照片第一、打光照片第三。", src: LOCALIMG, plain: true },
      { date: "2026-12-03", model: "FLUX.2 klein 4B（筆電本機）", asked: "三種模式各三張", money: "NT$0", result: "文字生圖三張都照提示，8–17 秒（第一張含載入）。參考圖生圖 3 張有 2 張套上水彩風格，辦公室那張畫成照片，14–18 秒。人像不變三張都像同一人、臉型略圓，14–21 秒。一個模型三種模式都能做，換模式不用換模型。操作者：參考圖顏色最接近第一；寫實、打光、參考圖細節都第二；人像不變第三。", src: LOCALIMG, plain: true, verdict: "good" },
      { date: "2026-12-03", model: "Qwen-Image-Edit 2511（Q4＋4 步加速，筆電本機）", asked: "參考圖生圖、人像不變各三張", money: "NT$0", result: "參考圖生圖三張都畫成漫畫風，海灘把參考圖的房子搬進來，63–102 秒。人像不變三張都像，但 82–136 秒；稍早單項測試曾把同一人畫兩次、一隻貓畫成兩隻。操作者：人像不變第二；參考圖兩項都第三。", src: LOCALIMG, plain: true },
      { date: "2026-12-03", model: "Codex 生圖（ChatGPT 訂閱）", asked: "三種模式各三張", money: "NT$0（訂閱額度）", result: "文字生圖細節最多，82–118 秒。參考圖生圖水彩最像參考圖，但辦公室窗外搬進了參考圖的港口，41–355 秒。人像不變五官最像測試臉，49–57 秒。要筆電開著、本人登入；訂閱額度用完會停。操作者：打光照片、參考圖細節多、人像不變都第一；參考圖顏色第二；寫實照片第三。", src: LOCALIMG, plain: true, verdict: "good" },
    ],
  },
  {
    key: "banner-local",
    category: "image",
    title: "Banner 放商品",
    date: "2026-12-03 – 2026-12-04",
    models: 4,
    question: "Banner 要放商品照時，筆電免費模型怎麼送圖，商品大小、位置才會照規範（高 33%、中心 75%／72%）？",
    conclusion: "筆電用 Qwen-Image-Edit，只給比例位置圖當底圖改圖：97 秒，大小位置照規範，但標籤小字會變形。FLUX.2 klein 不照位置圖，只用在沒有商品的場景。Z-Image 會在圖上寫字，不放商品。GPT 訂閱附上位置圖也照規範。",
    intro: "同一個主題（陽光下的芳療與藝術治療工作室，商品是一瓶薰衣草精油），每次換一種送圖方式。比例位置圖＝banner 先把去背商品照放在灰底上，擺在規範的大小和位置，再交給模型。大小、位置是監工在圖上量的（圖上綠色格線是量測用）。全部 NT$0；放商品的那幾次另付量商品的去背約 NT$0.1。",
    related: [
      { label: "筆電免費生圖（三種模式）", href: href("local-image") },
      { label: "Banner 工具", href: "/tools/banner" },
    ],
    shots: [
      {
        title: "現在用的做法：只給比例位置圖",
        open: true,
        note: "Banner 的「合成產品到場景」送筆電模型時，只送這張位置圖當底圖，提示要模型把灰底換成場景、商品不動。",
        items: [
          { img: BN("guide"), model: "比例位置圖（送給模型的底圖）", how: "banner 自動產生", facts: "規範：商品高 33%，中心 75%／72%", result: "灰底只是占位，模型要把灰色全部換成場景。", promptNote: "這張圖本身不用 prompt。" },
          { img: BN("qwen-r4n4"), model: "Qwen-Image-Edit 2511", how: "只給位置圖（R4-N4，正式站實跑）", facts: "97 秒｜高 34%｜中心 76%／74%", verdict: "good", result: "大小、位置照規範；標籤字變形（LAVENDER 像 LAYRENDER），小字看不清。", prompt: BN_R4N4 },
          { img: BN("klein-r4n4"), model: "FLUX.2 klein 4B", how: "只給位置圖（同一張圖、同一段提示，筆電引擎直跑）", facts: "30 秒｜高 51%｜中心 51%／60%", verdict: "bad", result: "不照位置圖：商品變大、跑到中間；標籤字變形（LAVENDER 變 LOVBIUER）。放商品的 banner 不用 klein。", prompt: BN_R4N4 },
        ],
      },
      {
        title: "試過、沒採用的做法",
        note: "照時間倒序。每一次只改送圖方式或提示。",
        items: [
          { img: BN("qwen-r4n3"), model: "Qwen-Image-Edit 2511", how: "位置圖當底圖＋原商品照當第二張（R4-N3，想讓標籤變清楚）", facts: "121 秒｜高 63%｜中心 54%／54%", result: "標籤「LAVENDER／essential oil 30 ml」清楚；但商品又變大、跑回正中間。多給一張圖商品就跑位，所以改回只給位置圖。", prompt: BN_R4N3 },
          { img: BN("qwen-r4n2"), model: "Qwen-Image-Edit 2511", how: "位置圖當底圖改圖（R4-N2，提示較短）", facts: "106 秒｜高 32%｜中心 77%／73%", verdict: "good", result: "大小、位置照規範；標籤小字變糊。同設定第一次 116 秒引擎失敗（沒計費），重試成功。R4-N4 只把提示寫得更完整。", prompt: BN_R4N2 },
          { img: BN("qwen-photo-guide"), model: "Qwen-Image-Edit 2511", how: "商品照當第一張＋位置圖當第二張（跟 GPT 同一種送法）", facts: "233 秒｜高 56%｜中心 73%／62%", verdict: "bad", result: "標籤完整，比不附位置圖時小，但沒照位置圖；233 秒接近 4 分鐘上限。", prompt: BN_GUIDED, promptNote: "合成提示（banner-design.ts compositePrompt）中間加這一段；其餘句子同 GPT 生圖，位置句依版面帶數字。" },
          { img: BN("qwen-photo"), model: "Qwen-Image-Edit 2511", how: "只給商品照，提示寫位置（沒有位置圖）", facts: "114 秒｜高 70%｜中心約 73%", verdict: "bad", result: "商品和標籤完整保留，但太大（規範 33%）。", prompt: BN_PHOTO },
          { img: BN("klein-photo"), model: "FLUX.2 klein 4B", how: "只給商品照，提示寫位置（沒有位置圖）", facts: "36 秒｜高 75%｜中心約 72%", verdict: "bad", result: "太大，標籤字「LAVENDER」不見了（商品變樣）。", prompt: BN_PHOTO },
          { img: BN("zimage-text"), model: "Z-Image Turbo", how: "只用文字畫場景（它不能吃圖）", facts: "35 秒｜1344×768", verdict: "bad", result: "場景寫實好看，但提示寫了 no text 仍在圖上寫「Aromatherapy and Art Terapy」（拼錯）。不能放商品照。", prompt: BN_SCENE },
        ],
      },
    ],
    rows: [
      { date: "2026-12-03", model: "Codex 生圖（ChatGPT 訂閱）", asked: "banner 一鍵設計三張場景＋商品照，有／沒有比例位置圖", money: "NT$0（訂閱額度）", result: "沒附圖時要求 33%／18%，實畫平均 61%／57%（不照百分比）；附比例位置圖後三張高 33–36%、中心約 75%／68–72%，照圖畫。" , src: BANNERIMG, plain: true },
    ],
  },
  {
    key: "article-text",
    category: "text",
    title: "文章生成",
    question: "哪一個模型寫的文章最接近可以直接上線？",
    conclusion: "選定 GPT-6.2 sol 為文章預設：盲評第 2 名，一篇 NT$1.96。",
    page: "article",
    intro: "2026-11-22 正式站，同一題目同一條件各一篇；操作者選定 GPT-6.2 sol 為文章預設。名次是繁中編輯盲評（12 篇）；第 1–4 名輕修可上，第 9–12 名接近重寫。",
    rows: [
      { rank: 8, date: "2026-11-22", model: "Claude Haiku 5.5", asked: "「職場倦怠」一篇文章，同題目同條件", money: "實扣 NT$0.08", result: "只有常識，沒有東西可帶走；乾淨安全。耗時 24 秒、2,621 字、SEO 59 分、未查證標記 0 處。", src: ART },
      { rank: 9, date: "2026-11-22", model: "GPT-6 luna", asked: "「職場倦怠」一篇文章，同題目同條件", money: "實扣 NT$0.13", result: "安全過頭，免責聲明蓋過內容。耗時 55 秒、4,297 字、SEO 82 分、未查證標記 0 處。", src: ART, verdict: "bad" },
      { rank: 12, date: "2026-11-22", model: "GPT-5.4 nano", asked: "「職場倦怠」一篇文章，同題目同條件", money: "實扣 NT$0.25", result: "用語不像台灣、引用標記滿篇、標題農場味，需重寫。耗時 33 秒、5,298 字、SEO 64 分、未查證標記 1 處。", src: ART, verdict: "bad" },
      { rank: 11, date: "2026-11-22", model: "GPT-5.4 mini", asked: "「職場倦怠」一篇文章，同題目同條件", money: "實扣 NT$0.71", result: "連結原始碼外露、內容重複、缺專線。耗時 23 秒、3,801 字、SEO 68 分、未查證標記 5 處。", src: ART, verdict: "bad" },
      { rank: 5, date: "2026-11-22", model: "GPT-6.1 terra", asked: "「職場倦怠」一篇文章，同題目同條件", money: "實扣 NT$1.02", result: "穩、克制、實用；要刪掉 5 處「待查」字樣。耗時 82 秒、4,328 字、SEO 77 分、未查證標記 6 處。", src: ART },
      { rank: 2, date: "2026-11-22", model: "GPT-6.2 sol（選定為文章預設）", asked: "「職場倦怠」一篇文章，同題目同條件", money: "實扣 NT$1.96", result: "話術具體、查對請假規則；要刪 6 處「年份未核」外露標記。耗時 80 秒、4,338 字、SEO 86 分、未查證標記 0 處。", src: ART, verdict: "good" },
      { rank: 3, date: "2026-11-22", model: "Claude Sonnet 5.5", asked: "「職場倦怠」一篇文章，同題目同條件", money: "實扣 NT$2.16", result: "最貼題、篇幅最剛好；有一處媒體歸屬寫錯。耗時 46 秒、3,576 字、SEO 68 分、未查證標記 0 處。", src: ART, verdict: "good" },
      { rank: 10, date: "2026-11-22", model: "GPT-5.4", asked: "「職場倦怠」一篇文章，同題目同條件", money: "實扣 NT$2.88", result: "假經驗口吻、空泛引用、後段灌水。耗時 84 秒、4,978 字、SEO 73 分、未查證標記 3 處。", src: ART, verdict: "bad" },
      { rank: 1, date: "2026-11-22", model: "GPT-6.2 astra", asked: "「職場倦怠」一篇文章，同題目同條件", money: "實扣 NT$6.68", result: "最像真人編輯寫的，話術可直接用，零杜撰。耗時 105 秒、4,117 字、SEO 82 分、未查證標記 3 處。", src: ART, verdict: "good" },
      { rank: 4, date: "2026-11-22", model: "Claude Opus 5.5（原預設）", asked: "「職場倦怠」一篇文章，同題目同條件", money: "實扣 NT$8.03", result: "最完整、台灣資源最齊；太長、套話多。耗時 119 秒、5,221 字、SEO 86 分、未查證標記 7 處。", src: ART, verdict: "good" },
      { rank: 7, date: "2026-11-22", model: "GPT-5.5", asked: "「職場倦怠」一篇文章，同題目同條件", money: "實扣 NT$8.72", result: "內容好但寫到一半被截斷；門檻數字自創。耗時 164 秒、4,850 字、SEO 77 分、未查證標記 3 處。", src: ART },
      { rank: 6, date: "2026-11-22", model: "Claude Fable 5.1", asked: "「職場倦怠」一篇文章，同題目同條件", money: "實扣 NT$19.56", result: "結構與切題滿分，但杜撰數字與引用最多。耗時 167 秒、5,437 字、SEO 82 分、未查證標記 13 處。", src: ART },
    ],
  },
  {
    key: "copy-tasks",
    category: "text",
    title: "八種文案",
    // The day the results were committed (4066ff696, K16); results.json carries no run timestamps.
    date: "2026-11-23",
    models: 5,
    question: "八種文案工作（標題、社群貼文、商品文案等）各用哪個模型寫得好？",
    page: "copy",
    intro: "八種文案工作（標題、社群貼文、商品文案等）各用多個模型實際跑過的完整比較：每一種的原文、花費與耗時都在下面的頁面裡。",
    rows: [],
  },
  {
    key: "banner-copy",
    category: "text",
    title: "橫幅文案",
    date: "2026-11-26",
    models: 12,
    question: "橫幅「促銷」語氣的標題＋副標，哪個模型寫得能直接用？",
    conclusion: "促銷文案用 Claude Sonnet 5.5：推薦的三個裡最便宜（NT$0.14）、最快（6 秒）；目前預設 GPT-6.2 sol 沒有促銷感。主題沒給折扣時 Claude 會自編「85折」等數字，用前要換成真的。",
    rows: [],
    body: <BannerCopyBakeoff />,
    ownSummary: true,
  },
  {
    key: "breakout-video",
    category: "video",
    title: "破框貼文動畫",
    question: "哪一個影片模型能讓主角乾淨衝出貼文照片框？",
    conclusion: "破框工具可選 Gemini Omni、Seedance 2.0 Fast、Seedance 2.0 Mini（2026-11-30 起）：三個都衝出過照片框；Kling 4.0 Flash 兩次都沒衝出，已從破框拿掉。Seedance 會重畫介面，工具收尾時把頭像、按讚列、導覽列蓋回工具畫的那版；Gemini 沒有第一格（照片當參考圖），影片第一格不是貼文時不鎖定、照原樣交付並註明。",
    intro: "同一個流程（IG 貼文、照片當第一格、5 秒、9:16），主角要往下衝出照片。貼文文字列由我們鎖定。2026-11-30 六支：直接呼叫供應商 API，結果是模型原始輸出（沒經過工具的鎖定還原）；貼文畫面照工具版型重畫，提示詞用工具的 breakout-rules prompt()；Seedance 無聲，Kling、Gemini 有聲（關不掉）。",
    rows: [
      { date: "2026-11-30", model: "Seedance 2.0 Mini（小夜，破框頁）", asked: "破框頁實跑：小夜照片、IG 貼文 9:16、生成音效，主角往下越過按讚列（job 159f9465）", money: "實扣 NT$14.4（US$0.45＝標價）",
        result: "衝出 ✓：第 60 格越過按讚列。介面被改 ✗（修之前）：第 30 格起頭像「A」變人臉、空心愛心變紅、導覽列圖示換掉、多一條進度條。原因：模型把整張貼文放大 2%、整層調灰，工具把每一格都當成主角進來而全部放行。修好後用同一支影片重跑收尾：頭像、愛心、導覽列每一格都是工具畫的那版，越過按讚列的腿照影片顯示。",
        src: "線上 job 159f9465（org 39ad4149）；修前修後抽格 D:\\tmp\\video-story-test\\breakout-test\\w14\\before-after.jpg", plain: true },
      { date: "2026-11-30", model: "Gemini Omni（小夜）", asked: BREAKOUT_ASK_X, money: "約 NT$11.3（照用量估算）", result: "照片不是第一格（只能當參考圖），但第 0 格跟貼文一樣。照片變成牆上的畫框，玻璃碎開，小夜走出來，到第 119 格蓋過圖示列和文字；沒被蓋到的標題、按讚數、文字沒變。", src: BREAKOUT_SRC, plain: true, verdict: "good" },
      { date: "2026-11-30", model: "Seedance 2.0 Mini（小夜）", asked: BREAKOUT_ASK_X, money: "NT$14.4（計費 5 秒×標價）", result: "小夜衝出照片框、往下越過按讚列；但第 60 格起模型重畫了介面（紅色愛心、換了導覽列圖示），之後鏡頭推到只剩她的腿。", src: BREAKOUT_SRC, plain: true },
      { date: "2026-11-30", model: "Kling 4.0 Flash（小夜）", asked: BREAKOUT_ASK_X, money: "NT$15.0（計費 5.04 秒×標價）", result: "沒衝出：小夜一直在照片裡，只是照片內放大。貼文介面每一格都沒變。", src: BREAKOUT_SRC, plain: true, verdict: "bad" },
      { date: "2026-11-30", model: "Gemini Omni（拿鐵）", asked: BREAKOUT_ASK_L, money: "約 NT$11.3（照用量估算）", result: "照片不是第一格（只能當參考圖）。鯊魚從咖啡杯衝出照片框；但第 30 格起頂端多了一條新標題列（帳號名＋台北市）和輪播點，第 90 格起水花蓋滿下方的文字列和導覽列。", src: BREAKOUT_SRC, plain: true, control: true },
      { date: "2026-11-30", model: "Seedance 2.0 Mini（拿鐵）", asked: BREAKOUT_ASK_L, money: "NT$14.4（計費 5 秒×標價）", result: "鯊魚衝出照片框、往下蓋過按讚列；但第 30 格起模型重畫了介面（紅色愛心、換了導覽列圖示、帳號名變 café、留言列字變了）。", src: BREAKOUT_SRC, plain: true, control: true },
      { date: "2026-11-30", model: "Kling 4.0 Flash（拿鐵）", asked: BREAKOUT_ASK_L, money: "NT$15.0（計費 5.04 秒×標價）", result: "沒衝出：鯊魚從咖啡杯冒出、越來越大，但一直在照片框裡。貼文介面每一格都沒變。", src: BREAKOUT_SRC, plain: true, control: true, verdict: "bad" },
      { date: "2026-11-13/14", model: "Runway Gen-4 Turbo", asked: "照片裡的主角衝出貼文框，真跑 5 次", money: "實扣 NT$8.00，標價 NT$8.00（一致）",
        result: "5 次主角都沒離開照片。文字列「12.4K／389／127」在第 0／30／60／90／119 格完全相同（有鎖定時）。", src: W5, verdict: "bad" },
      { date: "2026-11-15", model: "Luma Ray 3.2", asked: "同一個流程，從工具頁面送出", money: "實扣 NT$9.60，標價 NT$9.60（一致）", result: "鯊魚出現了，但沒有乾淨衝出照片框，後段變成一層霧蓋過貼文。同一天另用全英文提示詞直接在 Replicate 跑一次：第 30 格衝出照片框，之後模型把貼文下方的文字整塊抹掉（這次扣款沒對帳）。", src: "Replicate 帳單畫面與各次 prediction 回應（WORKLOG 沒寫）", verdict: "bad", plain: true },
      { date: "2026-11-15", model: "Grok Imagine Video", asked: "5 秒、720p、9:16，用有人物的貼文照片", money: "估約 NT$11.20（依模型頁牌價估，實扣沒對帳）", result: "接受有人物的照片。鯊魚的鰭越過照片下緣，蓋到圖示列。", src: "Replicate 帳單畫面與各次 prediction 回應（WORKLOG 沒寫）", verdict: "bad", plain: true },
      { date: "2026-11-15", model: "Seedance 2.0 Fast", asked: "同一個流程，兩次", money: "第一次沒收費；第二次帳單約 NT$24.00", result: "第一次失敗（E005）：照片裡有看起來像真人的人物。第二次用沒有人的拿鐵照片，5 秒、720p、無聲，鯊魚乾淨地衝出照片框。2026-11-30 起接進破框工具（只用在破框）。", src: "Replicate 帳單畫面與各次 prediction 回應（WORKLOG 沒寫）", verdict: "good", plain: true },
      { date: "尚未實測", model: "Veo 3.1 Fast", asked: "—", money: "—", result: "還沒跑。", src: W5, verdict: "todo" },
    ],
    image: { src: "/guides/breakout-2026-11-30.jpg", alt: "2026-11-30 破框貼文動畫六支的第 0、30、60、90、119 格", caption: "2026-11-30 六支：每列一張照片＋一個模型，第 0／30／60／90／119 格。" },
    prompts: [
      { label: "送出的提示詞：小夜（breakout-rules prompt() 組出）", text: BREAKOUT_PROMPT_X },
      { label: "送出的提示詞：拿鐵（breakout-rules prompt() 組出）", text: BREAKOUT_PROMPT_L },
    ],
  },
  {
    key: "story-papercut",
    category: "video",
    title: "故事片・剪紙風",
    question: "專案畫風是剪紙時，哪個影片模型能用角色圖生出「同一個人＋剪紙風＋有聲音」？",
    conclusion: "剪紙風用 Seedance 2.0 Mini（畫風最準、5 秒 NT$14.4）；Gemini Omni 最便宜、最照描述，但畫風變柔和插畫。",
    intro: "2026-11-30，直接呼叫供應商 API（不經工作台）。專案「實測｜深夜的塔羅牌」鏡頭 2（小夜把塔羅牌拿近胸前，金色星星從牌上飄出窗外），兩張角色圖（小夜立繪＋剪紙風那張），同一段英文提示詞，5 秒、720p、16:9、要求有聲。五支都有音軌。另列 2026-11-29 在工作台裡跑的五支（提示詞不同，做為對照）。",
    rows: [
      { date: "2026-11-30", model: "Gemini Omni", asked: STORY_ASK_P, money: "約 NT$11.5（照用量估算）", result: "最照描述（開窗、星星飄出），人物一致、有聲；畫風是柔和插畫，只有窗框和牆上掛飾有剪紙花樣。", src: STORY_SRC_P, plain: true },
      { date: "2026-11-30", model: "Seedance 2.0 Mini", asked: STORY_ASK_P, money: "實扣 NT$14.4", result: "剪紙風、人物一致、有聲；背景幾乎照抄剪紙那張角色圖，旁邊多了窗簾。", src: STORY_SRC_P, plain: true, verdict: "good" },
      { date: "2026-11-30", model: "Kling 4.0 Flash", asked: STORY_ASK_P, money: "實扣 NT$15.0", result: "人物一致、動作最自然、有聲；完全不是剪紙風（一般動畫）。", src: STORY_SRC_P, plain: true },
      { date: "2026-11-30", model: "Seedance 2.0 Mini（工作台，4 秒）", asked: "工作台內：專案「實測｜深夜的塔羅牌」鏡頭 2「用角色圖直接生」，4 秒（job 3005a6ed）", money: "實扣 NT$11.5（US$0.36＝標價）", result: "剪紙風、人物一致、有聲。", src: "線上 job 3005a6ed；agency-os/handoffs/2026-11-29-video-story-consistency/DISPATCH.md 批 5", plain: true },
      { date: "2026-11-30", model: "Seedance 2.0 Fast", asked: STORY_ASK_P, money: "實扣 NT$24.0", result: "把剪紙角色圖當成牆上的一幅畫，左右兩側黑，人物站在畫裡。", src: STORY_SRC_P, plain: true, verdict: "bad" },
      { date: "2026-11-30", model: "Kling 3.0 Omni", asked: STORY_ASK_P, money: "實扣 NT$36.2", result: "背景剪紙、人物偏立體、拍成近景；最貴。", src: STORY_SRC_P, plain: true },
      { date: "2026-11-29", model: "Runway Gen-4 Turbo", asked: "工作台內：從鏡頭畫面開始，5 秒", money: "實扣 NT$8.0", result: "從鏡頭畫面開始 5 秒：幾乎不動，畫風完全保留，沒有聲音。", src: STORY_SRC_P, plain: true, control: true },
      { date: "2026-11-29", model: "Gemini Omni（2 張角色圖，6 秒）", asked: "工作台內：用角色圖直接生，6 秒", money: "實扣 NT$13.8", result: "專案「用角色圖直接生」第一支成功。", src: STORY_SRC_P, plain: true, control: true },
      { date: "2026-11-29", model: "Gemini Omni（3 張參考圖，8 秒）", asked: "工作台內：3 張參考圖，8 秒", money: "實扣 NT$18.4", result: "人物全程一致、動作多，畫風偏立體紙雕。", src: STORY_SRC_P, plain: true, control: true },
      { date: "2026-11-29", model: "Veo 3.1（2 張角色圖，8 秒）", asked: "工作台內：2 張角色圖，8 秒", money: "實扣 NT$51.2", result: "第 0–2 秒是角色設定圖本身加黑邊，之後才是剪紙場景；已修（W8）。", src: STORY_SRC_P, plain: true, verdict: "bad", control: true },
      { date: "2026-11-29", model: "Veo 3.1（修黑邊後）", asked: "工作台內：修掉開頭黑邊後重跑", money: "實扣 NT$51.2", result: "開頭正常，但剪紙專案變真人實拍；提示詞已改（W9），尚未重測。", src: STORY_SRC_P, plain: true, verdict: "bad", control: true },
    ],
    image: { src: "/guides/story-papercut-frames.jpg", alt: "剪紙風故事片五個模型的畫面", caption: "2026-11-30 五支：每列一個模型，每秒一格。" },
    prompts: [
      { label: "送出的提示詞（2026-11-30 五支，英文原文）", text: `${REF_SYNTAX}\n\n${PAPERCUT_PROMPT}` },
    ],
  },
  {
    key: "story-live",
    category: "video",
    title: "故事片・真人風",
    question: "要真人風格時，哪個影片模型能用真人照片的角色圖生出同一個人？",
    conclusion: "真人風用 Gemini Omni（最像真人、最照描述、5 秒約 NT$11.4）；Seedance 不收真人照片角色圖。",
    intro: "2026-11-30，先用 FLUX Kontext Pro 把小夜插畫立繪轉成真人照片立繪（約 NT$1.3），再用它當唯一一張角色圖，同一鏡頭、真人風提示詞，5 秒、720p、要求有聲。",
    rows: [
      { date: "2026-11-30", model: "Seedance 2.0 Mini", asked: STORY_ASK_L, money: "NT$0（沒扣）", result: "被擋：The input or output was flagged as sensitive (E005)，不收看起來像真人的角色圖。", src: STORY_SRC_L, plain: true, verdict: "bad" },
      { date: "2026-11-30", model: "Gemini Omni", asked: STORY_ASK_L, money: "約 NT$11.4（照用量估算）", result: "真人實拍感、臉和衣服一致、照描述演（窗邊、星星飄出窗外、城市夜景）、有聲。", src: STORY_SRC_L, plain: true, verdict: "good" },
      { date: "2026-11-30", model: "Kling 4.0 Flash", asked: STORY_ASK_L, money: "實扣 NT$15.0", result: "真人、臉一致、有聲；開頭照抄立繪「舉牌微笑」的姿勢，最後一秒自己跳成背影的另一個鏡頭。", src: STORY_SRC_L, plain: true },
    ],
    image: { src: "/guides/story-live-frames.jpg", alt: "真人風故事片兩個模型的畫面（Seedance 被擋，沒有畫面）", caption: "2026-11-30 兩支（Seedance 被擋）：每列一個模型，每秒一格。" },
    prompts: [
      { label: "送出的提示詞：影片（英文原文）", text: `${REF_SYNTAX}\n\n${LIVE_PROMPT}` },
      { label: "送出的提示詞：FLUX Kontext Pro 轉真人照片立繪（英文原文）", text: FLUX_PROMPT },
    ],
  },
  {
    key: "music",
    category: "audio",
    title: "音樂生成",
    question: "哪一個音樂模型可以接進音樂生成？",
    conclusion: "Lyria 3 Clip 可用；Eleven Music 要付費方案，目前不接；Lyria 3.5 還沒測。",
    rows: [
      { date: "2026-11-13", model: "Lyria 3 Clip", asked: "生成一首歌", money: `實扣 ${songNt("lyria-3-clip-preview")}，標價 ${songNt("lyria-3-clip-preview")}（一致）`, result: "成功。", src: W9, verdict: "good" },
      { date: "尚未實測", model: "Lyria 3.5", asked: "—", money: `標價 ${songNt("lyria-3.5")}／首`, result: "還沒跑。", src: W9, verdict: "todo" },
      { date: "2026-11-13", model: "Eleven Music", asked: "生成音樂（免費方案帳號）", money: "實扣 0 點", result: "被拒：402 paid_plan_required。這個模型需要付費的 ElevenLabs 方案，目前不接。", src: W12, verdict: "bad" },
    ],
  },
  {
    key: "voice",
    category: "audio",
    title: "語音與音效",
    subtitle: "ElevenLabs 免費方案（每月 10,000 點）",
    unit: "項 API",
    question: "ElevenLabs 免費方案的四項語音 API 能不能用？",
    conclusion: "四項都成功，全在免費額度內；人聲分離最耗點數（5 秒 100 點）。",
    intro: "每一項都是透過 API 真的呼叫一次，回應全部 200，實扣 NT$0.00（免費額度內）。",
    rows: [
      { date: "2026-11-13", model: "Scribe v2（字幕辨識）", asked: "辨識一段台灣國語", money: "3 點", result: "成功，但回傳簡體字。現在由我們的路由轉成繁體。", src: W12, verdict: "good" },
      { date: "2026-11-13", model: "Text-to-speech（配音）", asked: "把一段文字念出來", money: "4 點", result: "成功。", src: W12, verdict: "good" },
      { date: "2026-11-13", model: "Sound effects（音效）", asked: "依描述生成一個音效", money: "10 點", result: "成功。", src: W12, verdict: "good" },
      { date: "2026-11-13", model: "Voice isolation（人聲分離）", asked: "分離 5 秒音檔的人聲", money: "100 點", result: "成功。5 秒就用掉 100 點，是這四項裡最貴的。", src: W12, verdict: "good" },
    ],
  },
];

/** Tests in category order (文字 → 圖片 → 影片 → 音訊); the sub-nav and the overview both read this. */
const TESTS: Group[] = CATEGORIES.flatMap((c) => GROUPS.filter((g) => g.category === c.key));
export const TEST_KEYS = TESTS.map((t) => t.key);

const VERDICT: Record<Verdict, { label: string; badge: string }> = {
  good: { label: "通過", badge: "badge-green" },
  bad: { label: "未通過", badge: "badge-red" },
  todo: { label: "待測", badge: "badge-gray" },
};

const srcLabel = (r: Row) => (r.plain || r.src === ART ? r.src : `WORKLOG ${r.src}`);
/** The value when every row carries the same one, else null (then each row shows its own). */
const shared = (rows: Row[], pick: (r: Row) => string): string | null =>
  rows.length > 0 && rows.every((r) => pick(r) === pick(rows[0])) ? pick(rows[0]) : null;
/** The value most rows carry when that is more than half of them, else null; rows that differ show their own. */
const usual = (rows: Row[], pick: (r: Row) => string): string | null => {
  const n = new Map<string, number>();
  for (const r of rows) n.set(pick(r), (n.get(pick(r)) ?? 0) + 1);
  const [v, c] = [...n].sort((a, b) => b[1] - a[1])[0] ?? ["", 0];
  return c * 2 > rows.length ? v : null;
};
/** Rows that were actually run (a 待測 row is a model still to try). One row can hold several runs of that model, so this counts models, not runs. */
const ran = (rows: Row[]) => rows.filter((r) => r.verdict !== "todo");
const spanOf = (dates: string[]) => {
  const ds = [...new Set(dates)].sort();
  return ds.length === 0 ? null : ds.length === 1 ? ds[0] : `${ds[0]} – ${ds[ds.length - 1]}`;
};
const dateOf = (g: Group) => g.date ?? (g.rows.length ? spanOf(ran(g.rows).map((r) => r.date)) ?? "尚未實測" : null);
const unitOf = (g: Group) => g.unit ?? "個模型";
const modelsOf = (g: Group) => g.models ?? (g.rows.length ? ran(g.rows).filter((r) => !r.control).length : null);
const catLabel = (k: CategoryKey) => CATEGORIES.find((c) => c.key === k)?.label ?? k;

function Tally({ rows }: { rows: Row[] }) {
  return (
    <span className="mr-tally">
      {(["good", "bad", "todo"] as const).map((k) => [k, rows.filter((r) => r.verdict === k).length] as const).filter(([, n]) => n > 0).map(([k, n]) => (
        <span key={k} className={`mr-tally-item mr-tally-item--${k}`}>{VERDICT[k].label} {n}</span>
      ))}
    </span>
  );
}

function SubNav({ active }: { active: string | null }) {
  const cls = (on: boolean) => (on ? "mr-nav-item mr-nav-item--active" : "mr-nav-item");
  return (
    <nav className="mr-nav" aria-label="實測項目">
      <div className="mr-nav-group">
        <Link href={href()} className={cls(active === null)} aria-current={active === null ? "page" : undefined}>總覽</Link>
      </div>
      {CATEGORIES.map((c) => (
        <div key={c.key} className="mr-nav-group">
          <span className="mr-nav-label">{c.label}</span>
          {TESTS.filter((g) => g.category === c.key).map((g) => {
            const n = modelsOf(g);
            return (
              <Link key={g.key} href={href(g.key)} className={cls(active === g.key)} aria-current={active === g.key ? "page" : undefined}>
                {g.title}{n !== null ? <span className="tab-count">{n}</span> : null}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

function Overview() {
  return (
    <div>
      <div className="mr-cards">
        {TESTS.map((g) => {
          const meta = [dateOf(g), modelsOf(g) !== null ? `${modelsOf(g)} ${unitOf(g)}` : null].filter(Boolean).join(" · ");
          return (
            <Link key={g.key} href={href(g.key)} className="mr-card">
              <span className="mr-card-meta"><span className="mr-card-cat">{catLabel(g.category)}</span>{meta}</span>
              <span className="mr-card-title">{g.title}</span>
              <span className="mr-card-q">{g.question}</span>
              {g.conclusion ? <span className="mr-card-conclusion">{g.conclusion}</span> : <span className="mr-card-q">各模型的成品、花費與耗時並排在完整比較頁。</span>}
              <span className="mr-card-foot">{g.rows.length ? <Tally rows={g.rows} /> : <span />}<span className="mr-card-more">看紀錄 →</span></span>
            </Link>
          );
        })}
      </div>
      <p className="mr-note">
        圖片局部編輯器的五顆鈕比較在 <Link href="/tools/edit-guide">改圖怎麼挑</Link> 第十一節，這裡不重複。
      </p>
    </div>
  );
}

function FullPage({ g, slug }: { g: Group; slug: BakeoffSlug }) {
  return (
    <section className="mr-embed">
      <div className="mr-embed-bar">
        <span className="mr-embed-label">完整比較頁</span>
        <a href={bakeoffHref(slug)} target="_blank" rel="noopener" className="btn btn-secondary">另開完整頁面</a>
      </div>
      <iframe src={bakeoffHref(slug)} sandbox="allow-scripts" title={`${g.title}：完整比較頁`} loading="lazy" className="mr-embed-frame" />
    </section>
  );
}

function TestDetail({ g }: { g: Group }) {
  // a test drawn as picture cards says per card what was done; its few text rows carry their own
  const asked = g.shots ? null : usual(g.rows, (r) => r.asked);
  const allAsked = g.shots ? null : shared(g.rows, (r) => r.asked);
  const src = usual(g.rows, srcLabel);
  const date = shared(g.rows, (r) => r.date);
  const models = modelsOf(g);
  return (
    <article>
      <header className="mr-head">
        <span className="mr-eyebrow">{catLabel(g.category)}{g.subtitle ? ` · ${g.subtitle}` : ""}</span>
        <h3 className="mr-title">{g.title}</h3>
        <p className="mr-q">{g.question}</p>
        {g.related?.length ? (
          <nav className="mr-related" aria-label="相關">
            <span className="mr-related-label">相關</span>
            {g.related.map((l) => <Link key={l.href} href={l.href}>{l.label}</Link>)}
          </nav>
        ) : null}
        {g.ownSummary ? null : (
          <>
            {dateOf(g) || models !== null || g.rows.length ? (
              <dl className="mr-facts">
                {dateOf(g) ? <div><dt>日期</dt><dd>{dateOf(g)}</dd></div> : null}
                {models !== null ? <div><dt>已測</dt><dd>{models} {unitOf(g)}</dd></div> : null}
                {g.rows.length ? <div><dt>判定</dt><dd><Tally rows={g.rows} /></dd></div> : null}
              </dl>
            ) : null}
            {g.conclusion ? <p className="mr-conclusion"><span className="mr-conclusion-label">結論</span>{g.conclusion}</p> : null}
            {asked ? <div className="mr-method"><p><strong>{allAsked ? "每個模型做的事" : "多數模型做的事"}</strong>{asked}{allAsked ? "" : "（不同的另在該列註明）"}</p></div> : null}
            {g.intro ? (
              <details className="mr-howto">
                <summary>怎麼測的</summary>
                <p>{g.intro}</p>
              </details>
            ) : null}
          </>
        )}
      </header>

      {g.page ? <FullPage g={g} slug={g.page} /> : null}
      {g.body ?? null}
      {g.shots?.map((sec) => (
        <details key={sec.title} className="mr-sec" open={sec.open}>
          <summary><span className="mr-sec-title">{sec.title}</span><span className="mr-sec-sub">{sec.items.length} 張</span></summary>
          <div className="mr-sec-body">
            {sec.note ? <p className="mr-sec-hint">{sec.note}</p> : null}
            <div className="mr-shots">
              {sec.items.map((x) => (
                <figure key={x.img} className="mr-shot">
                  <img src={x.img} alt={`${x.model}：${x.how}`} loading="lazy" />
                  <figcaption>
                    <span className="mr-shot-head">
                      <b>{x.model}</b>
                      {x.verdict ? <span className={`card-badge ${VERDICT[x.verdict].badge}`}>{x.verdict === "good" ? "照規範" : "不照規範"}</span> : null}
                    </span>
                    <span className="mr-shot-how">{x.how}</span>
                    <span className="mr-shot-facts">{x.facts}</span>
                    <span className="mr-shot-result">{x.result}</span>
                    {x.prompt ? (
                      <details className="mr-prompt">
                        <summary>送出的 prompt</summary>
                        {x.promptNote ? <p>{x.promptNote}</p> : null}
                        <pre>{x.prompt}</pre>
                      </details>
                    ) : x.promptNote ? <span className="mr-shot-how">{x.promptNote}</span> : null}
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        </details>
      ))}

      {g.rows.length && (g.body || g.shots) ? <h4 className="mr-list-cap">{g.shots ? "沒有圖的紀錄" : "各模型總評"}</h4> : null}
      {g.rows.length ? (
        <div className="mr-list">
          <div className="mr-row mr-row--head" aria-hidden="true">
            <span>模型</span><span>實扣／標價</span><span>結果</span>
          </div>
          {g.rows.map((r, i) => {
            const meta = [!date ? r.date : null, r.asked !== asked && r.asked !== "—" ? `做了：${r.asked}` : null, srcLabel(r) !== src ? `出處：${srcLabel(r)}` : null].filter(Boolean);
            return (
              <div key={i} className={`mr-row${r.verdict === "todo" ? " mr-row--todo" : ""}`}>
                <div className="mr-model">
                  <span className="mr-model-name">{r.model}</span>
                  <span className="mr-model-tags">
                    {r.verdict ? <span className={`card-badge ${VERDICT[r.verdict].badge}`}>{VERDICT[r.verdict].label}</span> : null}
                    {r.rank ? <span className="mr-rank">盲評第 {r.rank} 名</span> : null}
                  </span>
                </div>
                <div className="mr-money">{r.money}</div>
                <div className="mr-result">
                  <p>{r.result}</p>
                  {meta.length ? <p className="mr-row-meta">{meta.join(" · ")}</p> : null}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {g.image ? (
        <figure className="mr-figure">
          <img src={g.image.src} alt={g.image.alt} />
          <figcaption>{g.image.caption}</figcaption>
        </figure>
      ) : null}

      {g.prompts?.map((p) => (
        <details key={p.label} className="mr-prompts">
          <summary>{p.label}</summary>
          <pre>{p.text}</pre>
        </details>
      ))}

      {src ? <p className="mr-source">{shared(g.rows, srcLabel) ? "出處" : "其餘各列出處"}：{src}</p> : null}
    </article>
  );
}

export default function MeasuredRuns({ test }: { test?: string } = {}) {
  const g = TESTS.find((t) => t.key === test) ?? null;
  const dated = TESTS.flatMap((t) => (t.date ? t.date.split(" – ") : ran(t.rows).map((r) => r.date)));
  return (
    <div className="mr">
      <div className="mr-intro">
        <h2 className="mr-h2">實測紀錄</h2>
        <p>
          只放真的跑過的紀錄：哪個模型、實際扣多少、結果如何。共 {TESTS.length} 項測試（{spanOf(dated)}），分文字、圖片、影片、音訊四類，每項一頁。
          出處是 WORKLOG 的日期標題或 bake-off 資料夾，在 repo 搜那一行就找得到。
        </p>
      </div>
      <SubNav active={g ? g.key : null} />
      {g ? <TestDetail g={g} /> : <Overview />}
    </div>
  );
}

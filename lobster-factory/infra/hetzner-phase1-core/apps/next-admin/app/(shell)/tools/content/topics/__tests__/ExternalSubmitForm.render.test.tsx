// @vitest-environment jsdom
//
// W2 「交付外部稿件」: body picture N goes with IMAGE_PLACEHOLDER_N in the order the list shows (moving a picture moves its
// slot); a resend after a refusal carries the same requestId; refusals are shown in Chinese.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ExternalSubmitForm } from "../ExternalSubmitForm";

const png = (name: string) => new File([new Uint8Array([1])], name, { type: "image/png" });
const MD = ["<!-- CONTENT_META_START -->", "SEO_TITLE: t", "META_DESC: d", "<!-- CONTENT_META_END -->",
  ...[1, 2, 3].map((n) => `![${n}](IMAGE_PLACEHOLDER_${n} "s")`)].join("\n");

function stubFetch(answers: Array<[number, unknown]>) {
  const sent: FormData[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url.startsWith("/api/content/topics?")) return new Response(JSON.stringify({ ok: true, topics: [], channels: ["facebook", "threads"] }));
    sent.push(init!.body as FormData);
    const [status, body] = answers.shift()!;
    return new Response(JSON.stringify(body), { status });
  }));
  return sent;
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("ExternalSubmitForm (W2)", () => {
  it("pictures go with the placeholders in the shown order; a resend keeps the requestId; refusals are Chinese", async () => {
    const sent = stubFetch([[400, { ok: false, error: "正文有 3 個圖片佔位符，內文圖卻交了 2 張，數量要一樣" }],
      [403, { ok: false, code: "not_entitled" }], [202, { ok: true, topicId: "t1", status: "generating", created: true, missingSocial: ["threads"] }]]);
    const done = vi.fn();
    render(<ExternalSubmitForm siteId="s1" month="2026-11" statusText={() => "製作中"} onDone={done} />);
    fireEvent.click(screen.getByRole("button", { name: "交付外部稿件" }));
    expect(await screen.findByLabelText("Facebook")).toBeTruthy();   // one box per connected channel

    fireEvent.change(screen.getByLabelText(/^文章/), { target: { value: MD } });
    fireEvent.change(screen.getByLabelText(/^內文圖/), { target: { files: [png("a.png"), png("b.png"), png("c.png")] } });
    fireEvent.change(screen.getByLabelText(/^封面底圖/), { target: { files: [png("cover.png")] } });
    fireEvent.click(screen.getByRole("button", { name: "上移 c.png" }));   // c becomes picture 2
    const slots = screen.getByRole("list", { name: "內文圖順序" }).textContent ?? "";
    expect(slots).toMatch(/第 1 張 → IMAGE_PLACEHOLDER_1.*a\.png.*第 2 張 → IMAGE_PLACEHOLDER_2.*c\.png.*第 3 張 → IMAGE_PLACEHOLDER_3.*b\.png/);
    fireEvent.change(screen.getByLabelText("Facebook"), { target: { value: "臉書文字" } });

    fireEvent.click(screen.getByRole("button", { name: "交稿" }));
    expect((await screen.findByRole("alert")).textContent).toBe("正文有 3 個圖片佔位符，內文圖卻交了 2 張，數量要一樣");
    expect((sent[0].getAll("body_images") as File[]).map((f) => f.name)).toEqual(["a.png", "c.png", "b.png"]);
    expect(JSON.parse(String(sent[0].get("social")))).toEqual({ facebook: "臉書文字" });

    fireEvent.click(screen.getByRole("button", { name: "交稿" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("這個帳號沒有「文章生成」權限，不能交稿"));
    fireEvent.click(screen.getByRole("button", { name: "交稿" }));
    expect((await screen.findByRole("status")).textContent).toContain("這些頻道沒有文字：Threads");
    const ids = sent.map((f) => f.get("requestId"));
    expect(new Set(ids).size).toBe(1);
    expect(String(ids[0])).toMatch(/^[A-Za-z0-9_-]{8,100}$/);
    expect(done).toHaveBeenCalledWith("t1");
  });
});

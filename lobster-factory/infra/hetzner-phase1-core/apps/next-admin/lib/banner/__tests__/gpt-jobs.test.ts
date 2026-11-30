import { beforeEach, describe, expect, it } from "vitest";
import { _resetGptJobs, addStep, answerStep, closeJob, latestCode, nextStep, readStep } from "../gpt-jobs";

describe("banner GPT 訂閱 jobs (lib/banner/gpt-jobs.ts)", () => {
  beforeEach(() => _resetGptJobs());

  it("one code per click: the text step, then the picture step on the same code; ChatGPT takes them in order", async () => {
    const a = addStep("owner", null, { kind: "text", system: "s", prompt: "p" });
    expect(a.code).toMatch(/^BN-[A-Z0-9]{5}$/);
    const t = await nextStep(a.code);
    expect(t !== null && t !== "none" && t.id).toBe(a.step);
    expect(answerStep(a.code, a.step, { text: '{"headline":"x"}' })).toBeNull();
    expect(readStep("owner", a.code, a.step)).toMatchObject({ state: "done", text: '{"headline":"x"}' });
    const waiting = nextStep(a.code, 5_000); // ChatGPT asks for the next step before the page adds it
    const b = addStep("owner", a.code, { kind: "images", prompts: [{ prompt: "p1", aspect: "16:9" }, { prompt: "p2", aspect: "16:9" }], refs: [] });
    expect(b.code).toBe(a.code);
    const s2 = await waiting;
    expect(s2 !== null && s2 !== "none" && s2.id).toBe(b.step);
    expect(answerStep(a.code, b.step, { images: ["https://x/1.webp"] })).toBe("images_required_2");
    expect(answerStep(a.code, b.step, { images: ["https://x/1.webp", "https://x/2.webp"] })).toBeNull();
    expect(await nextStep(a.code)).toBe("none");
  });

  it("only the actor who opened a job reads it or adds to it; another actor gets a new code (ownership guard)", () => {
    const a = addStep("owner", null, { kind: "text", system: "s", prompt: "p" });
    expect(readStep("someone-else", a.code, a.step)).toBeNull();
    expect(closeJob("someone-else", a.code)).toBe(false);
    expect(addStep("someone-else", a.code, { kind: "text", system: "s", prompt: "p" }).code).not.toBe(a.code);
  });

  it("停止: a closed job takes no answer and gives ChatGPT nothing more", async () => {
    const a = addStep("owner", null, { kind: "text", system: "s", prompt: "p" });
    expect(closeJob("owner", a.code)).toBe(true);
    expect(answerStep(a.code, a.step, { text: "x" })).toBe("job_stopped");
    expect(await nextStep(a.code)).toBe("none");
    expect(readStep("owner", a.code, a.step)).toMatchObject({ state: "failed", error: "stopped" });
  });

  it("只說「做 banner」：抓最新一筆還有待做步驟的工作；全做完的不算；沒有工作＝null", () => {
    expect(latestCode()).toBeNull();
    const old = addStep("owner", null, { kind: "text", system: "s", prompt: "p" });
    answerStep(old.code, old.step, { text: "x" });
    closeJob("owner", old.code);
    const now = addStep("owner", null, { kind: "text", system: "s", prompt: "p" });
    expect(latestCode()).toBe(now.code);
  });
});

// Card G1b: the job-history limit never drops a job of an episode a one-click run is moving -- its tick settles that
// episode from these records (a vendor failure it has not read yet, the spend it adds up). Old jobs of other episodes
// still go. Pure node, no vendor: the startup save is the one that prunes.
const assert = require("node:assert/strict"), fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "vw-g1b-"));
const job = (id, link) => ({ id, type: "video", status: "failed", error: "vendor said no", createdAt: new Date().toISOString(), input: link ? { link } : {} });
const moving = { projectId: "p1", episodeId: "e1" }, stopped = { projectId: "p1", episodeId: "e2" };
// oldest first: one job of the moving episode, one of a stopped one, one unlinked, then 100 newer finished jobs
fs.writeFileSync(path.join(dataDir, "jobs.json"), JSON.stringify([job("run-old", moving), job("stopped-old", stopped), job("plain-old"),
  ...Array.from({ length: 100 }, (_, i) => job("new-" + i))]));
fs.writeFileSync(path.join(dataDir, "state.json"), JSON.stringify({ revision: 1, projects: [{ id: "p1", episodes: [
  { id: "e1", autoRun: { runId: "r1", status: "running" } }, { id: "e2", autoRun: { runId: "r0", status: "stopped" } }] }] }));
try {
  const api = require("../backend/api.cjs").createApi({ dataDir, env: { VW_JOB_HISTORY_LIMIT: "100" }, fetchImpl: () => { throw Error("no vendor in this test"); } });
  const kept = JSON.parse(fs.readFileSync(path.join(dataDir, "jobs.json"), "utf8")).map((j) => j.id);
  assert(kept.includes("run-old"), "the moving episode's failed job was pruned before its run read it");
  assert(!kept.includes("stopped-old") && !kept.includes("plain-old"), "the history limit kept old jobs it should drop");
  assert.equal(kept.length, 101);
  api.close?.();
} finally {
  fs.rmSync(dataDir, { recursive: true, force: true });
}
console.log("g1b history keeps run ok");

import { describe, expect, it } from "vitest";
import { orgList, orgListName } from "../org-list";
import { fakeOrgsDb, SOULFUL_PAIR } from "./fake-orgs-db";

describe("orgList: the one client list", () => {
  it("lists active organizations only by default", async () => {
    const { sb } = fakeOrgsDb(SOULFUL_PAIR);
    const { data } = await orgList(sb, "id, slug, name");
    expect((data as Array<{ id: string }>).map((r) => r.id)).toEqual([SOULFUL_PAIR[0].id]);
  });

  it("includeInactive lists the inactive one too, and its name carries 已停用", async () => {
    const { sb, reads } = fakeOrgsDb(SOULFUL_PAIR);
    const { data } = await orgList(sb, "id, slug, name", { includeInactive: true });
    expect(reads[0].columns).toContain("status");
    const names = (data as unknown as Array<{ slug: string; name: string; status: string }>).map(orgListName);
    expect(names).toEqual(["Soulful Expression Art Therapy", "Soulful Expression Art Therapy（已停用）"]);
  });
});

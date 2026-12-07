import { call } from "../helpers/route";
import { describe, expect, it } from "vitest";
import { POST as respond } from "@/app/api/approvals/[id]/respond/route";
import { panelFor } from "@/server/cc/client";
import { registerUser } from "../helpers/users";

/** Freigabe erteilen (eigene Datei, weil jede Testdatei mit frischen Beispieldaten beginnt). */

const APPROVAL = "90000000-0000-4000-8000-000000000001";

describe("Freigabe erteilen", () => {
  it("ohne Kommentar: freigegeben, Kommentar bleibt leer – ein zweiter Versuch ergibt 409", async () => {
    const user = await registerUser("test", { name: "Ana Test" });
    const post = (json: unknown) => call(respond, `/api/approvals/${APPROVAL}/respond`, { token: user.token, json, params: { id: APPROVAL } });

    const res = await post({ decision: "approve" });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ status: "approved", respondedBy: "Ana Test", comment: null });
    expect((await post({ decision: "approve" })).status).toBe(409);
    expect((await post({ decision: "changes", comment: "ipak ne" })).status).toBe(409);

    const stored = (await panelFor(user.user).getApprovals()).items[0];
    expect(stored).toMatchObject({ status: "approved", comment: null, respondedBy: "Ana Test" });
    expect(stored?.respondedAt).toBe(res.json.respondedAt);
  });
});

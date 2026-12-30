import { describe, expect, it } from "vitest";
import { sortForInviting } from "@/server/follows/recent-contacts";

const user = (id: string, isFollowing = false) => ({ id, isFollowing });

describe("the order of the invite pickers", () => {
  it("puts the latest one-to-one messages first, then followed people, then other followers", () => {
    const users = [user("new"), user("followed", true), user("old-chat"), user("last-chat"), user("followed-2", true)];
    expect(sortForInviting(users, ["last-chat", "stranger", "old-chat"]).map((u) => u.id))
      .toEqual(["last-chat", "old-chat", "followed", "followed-2", "new"]);
  });

  it("keeps the newest follows first when nobody wrote yet", () => {
    expect(sortForInviting([user("b", true), user("a", true)], []).map((u) => u.id)).toEqual(["b", "a"]);
  });
});

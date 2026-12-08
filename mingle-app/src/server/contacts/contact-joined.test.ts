import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  avoidFindMany: vi.fn(),
  notificationFindMany: vi.fn(),
  notificationCreate: vi.fn(),
  blockFindMany: vi.fn(),
  push: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    contactAvoid: { findMany: mocks.avoidFindMany },
    userNotification: { findMany: mocks.notificationFindMany, create: mocks.notificationCreate },
    userBlock: { findMany: mocks.blockFindMany },
  },
}));
vi.mock("@/server/push-notifications", () => ({ sendPushNotificationForUserNotification: mocks.push }));

import { CONTACT_JOINED_MAX_RECIPIENTS, notifyContactsOfNewMember } from "./contact-joined";
import { CONTACT_JOINED_COPY_LOCALES } from "@/i18n/contact-joined-copy";

// Owner, 2026-12-08: friends who synced contacts hear when someone in them joins, in the app's notifications.
describe("contact joined notification", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.notificationFindMany.mockResolvedValue([]);
    mocks.blockFindMany.mockResolvedValue([]);
    mocks.notificationCreate.mockImplementation(async ({ data }) => ({ id: `n-${data.recipientId}` }));
    mocks.push.mockResolvedValue(undefined);
  });

  it("notifies everyone who has the number, once each, skipping blocks", async () => {
    mocks.avoidFindMany.mockResolvedValue([{ ownerId: "a" }, { ownerId: "b" }, { ownerId: "c" }]);
    mocks.notificationFindMany.mockResolvedValue([{ recipientId: "b" }]);
    mocks.blockFindMany.mockResolvedValue([{ blockerId: "c", blockedId: "new" }]);
    await expect(notifyContactsOfNewMember("new", "h".repeat(64))).resolves.toBe(1);
    expect(mocks.notificationCreate).toHaveBeenCalledWith({ data: { recipientId: "a", actorId: "new", type: "contact_joined" }, select: { id: true } });
    expect(mocks.push).toHaveBeenCalledWith("n-a");
    expect(mocks.avoidFindMany.mock.calls[0][0].where).toMatchObject({ contactHash: "h".repeat(64), ownerId: { not: "new" } });
  });

  it("sends nothing for a number saved by too many people (a shop or shared line)", async () => {
    mocks.avoidFindMany.mockResolvedValue(Array.from({ length: CONTACT_JOINED_MAX_RECIPIENTS + 1 }, (_, index) => ({ ownerId: `o${index}` })))
    await expect(notifyContactsOfNewMember("new", "h".repeat(64))).resolves.toBe(0);
    expect(mocks.notificationCreate).not.toHaveBeenCalled();
  });

  it("never throws into the number check", async () => {
    mocks.avoidFindMany.mockRejectedValue(new Error("db down"));
    await expect(notifyContactsOfNewMember("new", "h".repeat(64))).resolves.toBe(0);
  });

  it("has copy for all 15 app languages", () => {
    expect(CONTACT_JOINED_COPY_LOCALES).toHaveLength(15);
  });
});

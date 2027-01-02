import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const {
  mockGetServerSession,
  mockUserFindUnique,
  mockUserBlockFindMany,
  mockIsStaffViewer,
} = vi.hoisted(() => ({
  mockIsStaffViewer: vi.fn(),
  mockGetServerSession: vi.fn(),
  mockUserFindUnique: vi.fn(),
  mockUserBlockFindMany: vi.fn(),
}));

vi.mock("next-auth", () => ({
  getServerSession: mockGetServerSession,
}));

vi.mock("@/lib/auth-options", () => ({
  getAuthOptions: () => ({}),
}));

// The leaving questions (owner, 2026-12-01): staff see what the account answered.
const mockReadLatestAccountExitSurvey = vi.hoisted(() => vi.fn(async (): Promise<unknown> => null));
vi.mock("@/server/account-exit-survey", () => ({ readLatestAccountExitSurvey: mockReadLatestAccountExitSurvey }));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: mockUserFindUnique },
    userBlock: { findMany: mockUserBlockFindMany },
  },
}));

vi.mock("@/server/staff-viewer", () => ({ isStaffViewer: mockIsStaffViewer }));
vi.mock("@/server/profile-bio", () => ({ getPublishedBioText: async (_id: string, bio: string | null) => bio, readPublishedBioText: async () => undefined }));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  // Background work after the response (bio translations, names) is not run here.
  after: () => undefined,
}));
vi.mock("@/server/name-transliteration", () => ({
  nameLanguageOf: () => null,
  readNameTransliterations: async () => new Map(),
  fillNameTransliterations: async () => 0,
}));


import { GET } from "@/app/api/users/[userId]/route";

describe("/api/users/[userId] route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetServerSession.mockResolvedValue({ user: { id: "viewer_123" } });
    mockUserBlockFindMany.mockResolvedValue([]);
    mockIsStaffViewer.mockResolvedValue(false);
    mockUserFindUnique.mockResolvedValue({
      id: "user_456",
      handle: "mina.song",
      image: null,
      name: "미나",
      bio: "Hello",
      nationality: "ko",
      primaryLanguages: ["ko"],
      _count: { followerRelations: 4, followingRelations: 2 },
      followerRelations: [{ followerId: "viewer_123" }],
      followingRelations: [{ followingId: "viewer_123" }],
    });
  });

  it("resolves a public profile by handle while keeping the internal id private", async () => {
    mockUserFindUnique.mockReset();
    mockUserFindUnique
      .mockResolvedValueOnce(null) // no account with that id
      .mockResolvedValueOnce(null) // the reader's languages
      .mockResolvedValueOnce({
        id: "user_456",
        handle: "mina.song",
        image: null,
        name: "미나",
        bio: "Hello",
        nationality: "ko",
        primaryLanguages: ["ko"],
        _count: { followerRelations: 4, followingRelations: 2 },
        followerRelations: [{ followerId: "viewer_123" }],
        followingRelations: [{ followingId: "viewer_123" }],
      });

    const response = await GET(new NextRequest("https://example.com/ko/users/@Mina.Song"), {
      params: Promise.resolve({ userId: "@Mina.Song" }),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      id: "user_456",
      handle: "mina.song",
      image: null,
      name: "미나",
      bio: "Hello",
      nationality: "ko",
      nationalityCountry: "KR",
      primaryLanguages: ["ko"],
      interestLanguages: [],
      location: null,
      followersCount: 4,
      followingCount: 2,
      isFollowing: true,
      followsViewer: true,
      isBlocked: false,
    });
    expect(mockUserFindUnique).toHaveBeenNthCalledWith(1, expect.objectContaining({ where: { id: "@Mina.Song" } }));
    expect(mockUserFindUnique).toHaveBeenNthCalledWith(3, expect.objectContaining({ where: { handle: "mina.song" } }));
    // Read before it is known whose profile this is: the reader's own blocks.
    expect(mockUserBlockFindMany).toHaveBeenCalledWith({
      where: { OR: [{ blockerId: "viewer_123" }, { blockedId: "viewer_123" }] },
      select: { blockerId: true, blockedId: true, createdAt: true },
    });
  });

  it("keeps a profile closed to a member it blocked, but opens it for staff with a note that they are blocked", async () => {
    const blockedAt = new Date("2026-12-11T16:00:12.000Z");
    mockUserBlockFindMany.mockResolvedValue([
      { blockerId: "somebody_else", blockedId: "viewer_123", createdAt: new Date() },
      { blockerId: "user_456", blockedId: "viewer_123", createdAt: blockedAt },
    ]);

    const refused = await GET(new NextRequest("http://localhost/api/users/user_456"), { params: Promise.resolve({ userId: "user_456" }) });
    expect(refused.status).toBe(403);
    expect(await refused.json()).toEqual({ error: "user_unavailable" });
    expect(mockIsStaffViewer).toHaveBeenCalledWith("viewer_123");

    mockIsStaffViewer.mockResolvedValue(true);
    // The same member again, then the reader (whose handle the note names).
    const user = await mockUserFindUnique()
    mockUserFindUnique.mockReset();
    mockUserFindUnique
      .mockResolvedValueOnce(user)
      .mockResolvedValueOnce({ defaultDisplayLanguage: null, primaryLanguages: ["ko"], defaultConversationLanguages: [], handle: "royce" });
    const staff = await GET(new NextRequest("http://localhost/api/users/user_456"), { params: Promise.resolve({ userId: "user_456" }) });
    expect(staff.status).toBe(200);
    const body = await staff.json();
    expect(body).toMatchObject({ id: "user_456", isBlocked: false, staffBlockedByUser: { blockedAt: blockedAt.toISOString(), viewerHandle: "royce" } });
  });

  it("does not mix this profile up with somebody else the reader blocked", async () => {
    mockUserBlockFindMany.mockResolvedValue([{ blockerId: "viewer_123", blockedId: "user_789", createdAt: new Date() }]);
    const response = await GET(new NextRequest("http://localhost/api/users/user_456"), { params: Promise.resolve({ userId: "user_456" }) });
    expect(response.status).toBe(200);
    expect((await response.json()).isBlocked).toBe(false);
  });

  it("never tells an ordinary reader about a block", async () => {
    mockUserBlockFindMany.mockResolvedValue([{ blockerId: "viewer_123", blockedId: "user_456", createdAt: new Date() }]);
    const response = await GET(new NextRequest("http://localhost/api/users/user_456"), { params: Promise.resolve({ userId: "user_456" }) });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.isBlocked).toBe(true);
    expect(body.staffBlockedByUser).toBeUndefined();
  });

  it("marks an official account's public profile and asks the DB for the flag", async () => {
    mockUserFindUnique.mockReset();
    mockUserFindUnique.mockResolvedValueOnce({
      id: "user_456",
      handle: "mingle",
      image: null,
      name: "HashChat",
      bio: null,
      nationality: null,
      primaryLanguages: [],
      isOfficial: true,
      _count: { followerRelations: 0, followingRelations: 0 },
      followerRelations: [], followingRelations: [],
    });

    const response = await GET(new NextRequest("https://example.com/ko/users/user_456"), {
      params: Promise.resolve({ userId: "user_456" }),
    });

    expect((await response.json()).isOfficial).toBe(true);
    expect(mockUserFindUnique.mock.calls[0][0].select.isOfficial).toBe(true);
  });

  it("shows an operator account's public profile like an ordinary one", async () => {
    mockUserFindUnique.mockReset();
    mockUserFindUnique.mockResolvedValueOnce({
      id: "op",
      handle: "mingle.mina",
      image: null,
      name: "Mina",
      bio: null,
      nationality: null,
      primaryLanguages: [],
      isOfficial: false,
      isOperator: true,
      _count: { followerRelations: 0, followingRelations: 0 },
      followerRelations: [], followingRelations: [],
    });

    const operatorProfile = await (await GET(new NextRequest("https://example.com/ko/users/op"), {
      params: Promise.resolve({ userId: "op" }),
    })).json();

    expect(operatorProfile).not.toHaveProperty("isOperator");
    expect(operatorProfile).not.toHaveProperty("isOfficial");
    expect(mockUserFindUnique.mock.calls[0][0].select).toMatchObject({ isOperator: true, isOfficial: true });

    // The default fixture (an ordinary member) carries neither flag.
    mockUserFindUnique.mockReset();
    mockUserFindUnique.mockResolvedValueOnce({
      id: "user_456",
      handle: "mina.song",
      image: null,
      name: "미나",
      bio: null,
      nationality: null,
      primaryLanguages: [],
      isOfficial: false,
      isOperator: false,
      _count: { followerRelations: 0, followingRelations: 0 },
      followerRelations: [], followingRelations: [],
    });
    const memberProfile = await (await GET(new NextRequest("https://example.com/ko/users/user_456"), {
      params: Promise.resolve({ userId: "user_456" }),
    })).json();
    expect(memberProfile).not.toHaveProperty("isOperator");
    expect(memberProfile).not.toHaveProperty("isOfficial");
  });

  it("returns only the calculated age on an ordinary public profile", async () => {
    mockUserFindUnique.mockReset();
    mockUserFindUnique.mockResolvedValueOnce({
      id: "user_456",
      handle: "mina.song",
      image: null,
      name: "미나",
      bio: null,
      nationality: null,
      primaryLanguages: [],
      birthDate: new Date("1990-01-01T00:00:00.000Z"),
      isOfficial: false,
      isOperator: false,
      _count: { followerRelations: 0, followingRelations: 0 },
      followerRelations: [], followingRelations: [],
    });

    const response = await GET(new NextRequest("https://example.com/ko/users/user_456"), {
      params: Promise.resolve({ userId: "user_456" }),
    });
    const profile = await response.json();

    expect(response.status).toBe(200);
    expect(mockUserFindUnique.mock.calls[0][0].select.birthDate).toBe(true);
    expect(Number.isSafeInteger(profile.age)).toBe(true);
    expect(profile).not.toHaveProperty("birthDate");
    expect(profile).not.toHaveProperty("isOperator");
    expect(profile).not.toHaveProperty("isOfficial");
  });

  it("continues to resolve legacy internal user IDs", async () => {
    const response = await GET(new NextRequest("https://example.com/ko/users/user_456"), {
      params: Promise.resolve({ userId: "user_456" }),
    });

    expect(response.status).toBe(200);
    expect(mockUserFindUnique).toHaveBeenNthCalledWith(1, expect.objectContaining({ where: { id: "user_456" } }));
    // The second read is the viewer's own languages (the name written for them).
    expect(mockUserFindUnique).toHaveBeenNthCalledWith(2, expect.objectContaining({ where: { id: "viewer_123" } }));
    expect(mockUserFindUnique).toHaveBeenCalledTimes(2);
  });

  const withdrawnUser = {
    id: "user_456",
    handle: "khaka",
    image: null,
    name: "K HAKA",
    bio: null,
    nationality: "ko",
    primaryLanguages: ["ko"],
    isActive: false,
    isDeleted: false,
    deactivatedAt: new Date("2026-12-01T00:54:00Z"),
    withdrawnAt: new Date("2026-12-01T00:54:00Z"),
    deletedAt: null,
    dormantAt: null,
    _count: { followerRelations: 0, followingRelations: 0 },
    followerRelations: [], followingRelations: [],
  };

  it("keeps a withdrawn account's profile closed to an ordinary user", async () => {
    mockUserFindUnique.mockResolvedValue(withdrawnUser);

    const response = await GET(new NextRequest("http://localhost/api/users/user_456"), { params: Promise.resolve({ userId: "user_456" }) });

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "user_not_found" });
  });

  it("opens a withdrawn account's profile for staff, with its state", async () => {
    mockUserFindUnique.mockResolvedValue(withdrawnUser);
    mockIsStaffViewer.mockResolvedValue(true);
    mockReadLatestAccountExitSurvey.mockResolvedValueOnce({ action: "withdraw", satisfied: false, reasons: ["hard_to_use"], answeredAt: "2026-12-01T00:54:00.000Z" });

    const response = await GET(new NextRequest("http://localhost/api/users/user_456"), { params: Promise.resolve({ userId: "user_456" }) });

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.name).toBe("K HAKA");
    expect(body.staffAccountStatus).toEqual({
      code: "withdrawal_pending",
      deactivatedAt: "2026-12-01T00:54:00.000Z",
      withdrawnAt: "2026-12-01T00:54:00.000Z",
      deletedAt: null,
      dormantAt: null,
      exitSurvey: { action: "withdraw", satisfied: false, reasons: ["hard_to_use"], answeredAt: "2026-12-01T00:54:00.000Z" },
    });
  });

  it("tells staff, and nobody else, that an account is dormant", async () => {
    const dormant = { ...withdrawnUser, isActive: true, deactivatedAt: null, withdrawnAt: null, dormantAt: new Date("2026-11-25T07:00:00Z") };
    mockUserFindUnique.mockResolvedValue(dormant);

    const plain = await GET(new NextRequest("http://localhost/api/users/user_456"), { params: Promise.resolve({ userId: "user_456" }) });
    expect(plain.status).toBe(200);
    expect((await plain.json()).staffAccountStatus).toBeUndefined();

    mockIsStaffViewer.mockResolvedValue(true);
    const staff = await GET(new NextRequest("http://localhost/api/users/user_456"), { params: Promise.resolve({ userId: "user_456" }) });
    expect((await staff.json()).staffAccountStatus).toMatchObject({ code: "dormant", dormantAt: "2026-11-25T07:00:00.000Z" });
  });

  it("refuses a reader with no app login, unless the browser holds an admin session (read-only)", async () => {
    mockGetServerSession.mockResolvedValue(null);
    const refused = await GET(new NextRequest("http://localhost/api/users/user_456"), { params: Promise.resolve({ userId: "user_456" }) });
    expect(refused.status).toBe(401);
    expect(mockIsStaffViewer).toHaveBeenCalledWith("");

    mockIsStaffViewer.mockResolvedValue(true);
    mockUserFindUnique.mockResolvedValue({
      id: "user_456", handle: "mina.song", image: null, name: "미나", bio: "Hello", nationality: "ko", primaryLanguages: ["ko"],
      _count: { followerRelations: 4, followingRelations: 2 }, followerRelations: [], followingRelations: [],
    });
    const staff = await GET(new NextRequest("http://localhost/api/users/user_456"), { params: Promise.resolve({ userId: "user_456" }) });
    expect(staff.status).toBe(200);
    expect(await staff.json()).toMatchObject({ id: "user_456", name: "미나", isFollowing: false, isBlocked: false });
    expect(mockUserBlockFindMany).not.toHaveBeenCalled();
    expect(mockUserFindUnique).toHaveBeenCalledTimes(1);
  });

  it("does not ask who the reader is for an active account", async () => {
    await GET(new NextRequest("http://localhost/api/users/user_456"), { params: Promise.resolve({ userId: "user_456" }) });
    expect(mockIsStaffViewer).not.toHaveBeenCalled();
  });
});

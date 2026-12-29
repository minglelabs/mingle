import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { send } = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("@aws-sdk/client-s3", async (importOriginal) => ({
  ...await importOriginal<typeof import("@aws-sdk/client-s3")>(),
  S3Client: class { send = send; },
}));

import { getProfileImage } from "./profile-image-storage";

describe("reading a stored profile photo", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    for (const name of ["ACCOUNT_ID", "ACCESS_KEY_ID", "SECRET_ACCESS_KEY", "BUCKET_NAME"]) vi.stubEnv(`CLOUDFLARE_R2_${name}`, "set");
    vi.stubEnv("CLOUDFLARE_R2_PUBLIC_URL", "https://photos.example.dev");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("returns its bytes and its type", async () => {
    send.mockResolvedValue({ ContentType: "image/JPEG; charset=x", Body: { transformToByteArray: async () => new Uint8Array([7]) } });
    expect(await getProfileImage("profiles/u/p.jpg")).toEqual({ body: new Uint8Array([7]), contentType: "image/jpeg" });
    expect(send.mock.calls[0][0].input).toEqual({ Bucket: "set", Key: "profiles/u/p.jpg" });
  });

  it("tells a photo that is gone from storage that does not answer", async () => {
    send.mockRejectedValueOnce(Object.assign(new Error("NoSuchKey"), { $metadata: { httpStatusCode: 404 } }));
    expect(await getProfileImage("profiles/u/p.jpg")).toBeNull();
    send.mockRejectedValueOnce(Object.assign(new Error("SlowDown"), { $metadata: { httpStatusCode: 503 } }));
    await expect(getProfileImage("profiles/u/p.jpg")).rejects.toThrow("SlowDown");
    vi.stubEnv("CLOUDFLARE_R2_BUCKET_NAME", "");
    vi.stubEnv("R2_BUCKET_NAME", "");
    await expect(getProfileImage("profiles/u/p.jpg")).rejects.toThrow("profile_image_storage_not_configured");
  });
});

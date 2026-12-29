import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");

// The server (resolvePushPhotoFields) and the two apps agree on these names only here.
describe("a person's photo on a push, in the apps", () => {
  const server = read("src/server/push-notifications.ts");
  const ios = read("rn/ios/MinglePush/NotificationService.swift");
  const android = read("rn/android/app/src/main/java/com/minglelabs/mingle/rn/MingleFirebaseMessagingService.kt");

  it("reads the fields the server sends", () => {
    for (const field of ["actorImage", "photoTitle", "photoBody"]) {
      expect(server).toContain(`${field}:`);
      expect(ios).toContain(`"${field}"`);
      expect(android).toContain(`"${field}"`);
    }
  });

  it("ships the iOS extension inside the app, which may show a sender's photo", () => {
    const project = read("rn/ios/mingle.xcodeproj/project.pbxproj");
    expect(project).toContain("MinglePush.appex in Embed Foundation Extensions");
    expect(project).toContain("PRODUCT_BUNDLE_IDENTIFIER = com.minglelabs.mingle.rn.push;");
    expect(read("rn/ios/MinglePush/Info.plist")).toContain("com.apple.usernotifications.service");
    expect(read("rn/ios/mingle/mingle.entitlements")).toContain("com.apple.developer.usernotifications.communication");
  });
});

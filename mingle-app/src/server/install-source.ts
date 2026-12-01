import { prisma } from "@/lib/prisma";
import { parseInstallReferrer, parseInstallSourceDetail } from "@/lib/install-source";

/**
 * Keeps where an account's app install came from (@/lib/install-source): one
 * event-log row per account, the first one sent wins. Read by staff.
 */
export const INSTALL_SOURCE_EVENT = "install_source";

export async function recordInstallSource(userId: string, raw: unknown): Promise<"recorded" | "already" | "invalid"> {
  const detail = parseInstallSourceDetail(raw);
  if (!detail || !userId) return "invalid";
  const existing = await prisma.appEventLog.findFirst({
    where: { userId, eventType: INSTALL_SOURCE_EVENT },
    select: { id: true },
  });
  if (existing) return "already";
  await prisma.appEventLog.create({
    data: {
      userId,
      eventType: INSTALL_SOURCE_EVENT,
      metadata: { store: detail.store, referrer: detail.referrer, ...parseInstallReferrer(detail.referrer) },
    },
  });
  return "recorded";
}

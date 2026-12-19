import { NextResponse, type NextRequest } from "next/server";
import {
  isOnboardingLogStep,
  isOnboardingRunId,
  ONBOARDING_LOG_PLATFORMS,
  ONBOARDING_STEP_EVENT,
  type OnboardingLogPlatform,
} from "@/lib/onboarding-funnel-steps";
import { prisma } from "@/lib/prisma";
import { readRequestIp } from "@/server/identity/links";
import { rateLimitGuard } from "@/server/rate-limit/rate-limit";

export const runtime = "nodejs";

const BOT = /bot|crawl|spider|headless|lighthouse|preview/i;

/**
 * An onboarding screen was reached, before sign-in (src/lib/onboarding-step-log.ts).
 * One row per run and screen: the row's id is made of both. The address is
 * only used to limit requests; nothing that names a person is stored.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const limited = rateLimitGuard("onboarding_step", readRequestIp(request.headers) ?? "unknown");
  if (limited) return limited;
  const body = await request.json().catch(() => null) as { run?: unknown; step?: unknown; platform?: unknown } | null;
  if (!isOnboardingRunId(body?.run) || !isOnboardingLogStep(body?.step)
    || !ONBOARDING_LOG_PLATFORMS.includes(body?.platform as OnboardingLogPlatform)) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }
  if (!BOT.test(request.headers.get("user-agent") ?? "")) {
    await prisma.appEventLog.createMany({
      data: [{
        id: `onb_${body.run}_${body.step}`,
        eventType: ONBOARDING_STEP_EVENT,
        platform: body.platform as OnboardingLogPlatform,
        metadata: { run: body.run, step: body.step },
      }],
      skipDuplicates: true,
    });
  }
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } });
}

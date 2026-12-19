import { ONBOARDING_FUNNEL_STEPS, ONBOARDING_HAVE_ACCOUNT, ONBOARDING_STEP_EVENT } from "@/lib/onboarding-funnel-steps";
import { prisma } from "@/lib/prisma";

/**
 * Where people leave the onboarding (owner, 2026-12-19). One run is one
 * device's pass through the questions (src/lib/onboarding-step-log.ts). A run
 * counts an hour after it started, for the last screen it ever reached:
 * someone who came back and finished did not leave.
 */
export const ONBOARDING_FUNNEL_DAYS = 14;

export type OnboardingFunnelGroup = "app" | "web";
/** How many runs ended at `last` (an index into ONBOARDING_FUNNEL_STEPS). */
export type OnboardingLastStepRow = { group: OnboardingFunnelGroup; last: number; runs: number };
export type OnboardingFunnelCell = { reached: number; left: number };
export type OnboardingFunnelRow = { step: (typeof ONBOARDING_FUNNEL_STEPS)[number] } & Record<OnboardingFunnelGroup, OnboardingFunnelCell>;

const STEP_LIST = ONBOARDING_FUNNEL_STEPS.map((step) => `'${step}'`).join(", ");

const LAST_STEP_SQL = `with runs as (
    select l."metadata"->>'run' as run,
      min(l."created_at") as started,
      case when min(l."platform") = 'web' then 'web' else 'app' end as grp,
      max(array_position(array[${STEP_LIST}]::text[], l."metadata"->>'step')) - 1 as last,
      bool_or(l."metadata"->>'step' = '${ONBOARDING_HAVE_ACCOUNT}') as had_account
    from "app"."app_event_logs" as l
    where l."event_type" = '${ONBOARDING_STEP_EVENT}'
      and l."created_at" >= (now() at time zone 'utc') - interval '${ONBOARDING_FUNNEL_DAYS} day'
    group by 1
  )
  select grp as "group", last::int as last, count(*)::int as runs
  from runs
  where not had_account and last is not null and started <= (now() at time zone 'utc') - interval '1 hour'
  group by 1, 2`;

/** A later screen counts for every screen before it: women are not asked their height, invitees not where they heard of the app. */
export function buildOnboardingFunnel(rows: readonly OnboardingLastStepRow[]): OnboardingFunnelRow[] {
  const finished = ONBOARDING_FUNNEL_STEPS.length - 1;
  const cell = (group: OnboardingFunnelGroup, index: number): OnboardingFunnelCell => {
    const sum = (match: (last: number) => boolean) => rows
      .filter((row) => row.group === group && match(row.last))
      .reduce((total, row) => total + row.runs, 0);
    return { reached: sum((last) => last >= index), left: index === finished ? 0 : sum((last) => last === index) };
  };
  return ONBOARDING_FUNNEL_STEPS.map((step, index) => ({ step, app: cell("app", index), web: cell("web", index) }));
}

export async function loadOnboardingFunnel(): Promise<OnboardingFunnelRow[]> {
  return buildOnboardingFunnel(await prisma.$queryRawUnsafe<OnboardingLastStepRow[]>(LAST_STEP_SQL));
}

/** Exposed for a read-only check against production. */
export const __ONBOARDING_FUNNEL_SQL_FOR_CHECKS = LAST_STEP_SQL;

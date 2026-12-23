# Agent QA

An AI agent (Claude Code or Kiro) tests the HashChat 2.3.0 app the way the product owner would. It drives the connected iPhone by hand (or an iOS
Simulator when the phone is not connected or is busy), judges what
it sees against the owner's recorded taste, and hands back a report with screenshots and a short manual checklist.
Run it with the `/qa` skill ([`.claude/skills/qa/SKILL.md`](../../../.claude/skills/qa/SKILL.md)).

This complements the deterministic Appium suite in [`../mobile-ui`](../mobile-ui/README.md). That suite proves
known regressions stay fixed. Agent QA judges whether the app *feels* right, catches what nobody wrote a test for,
and scores translation quality.

## Pieces

| File | Purpose |
| --- | --- |
| [taste.md](taste.md) | The owner's UX rules (T1–T27), each traced to entries in [the UI/UX history](../../docs/ui-ux-codex-thread-history.md). |
| [rubric.md](rubric.md) | Verdicts, severity anchors, the translation 1–5 scale, responsiveness thresholds. |
| [scenarios/](scenarios) | 54 scenarios with frontmatter (`id`, `priority`, `environment`, `tags`, `taste`, `paths`, `history`). `environment` is `device` (the agent runs it end to end), `assisted` (parts need a person: speaking, AirPods) or `manual-only`. |
| [hash-rush-web-issues-coverage.md](hash-rush-web-issues-coverage.md) | Every row of the web game's UI/UX issue list (`minglelabs/hash-rush` `docs/UIUX-ISSUES.md`) mapped to a Hash Rush scenario step, or why it does not apply in the app. |
| [fixtures/](fixtures) | Inputs the scenarios type or send. |
| `local/` | Gitignored: the local QA account, the device session and the Appium log. |
| `runs/` | Gitignored: screenshots, notes, `results.json` and `report.html` per run. |

Scripts in `mingle-app/scripts/`:

| Script | Purpose |
| --- | --- |
| `qa-agent-scenarios.mjs list \| select \| check` | Lists the catalog, selects scenarios for a diff, and validates frontmatter, path globs, history headings and taste ids. |
| `qa-room-navigation.mjs [--base <url>] [--engine webkit\|chrome]` | Opens rooms from notifications (also with the app started by one) and rows and swipes back, in the iPhone's and the Android app's browser engine; fails when the wrong screen shows or the page is asked for again. No account and no phone needed, safe against production, about 20 seconds. Run it after a change to rooms, history or the Next.js version. |
| `qa-agent-report.mjs <run-dir>` | Turns a run's `results.json` and screenshots into one self-contained `report.html` for publishing. |
| `i18n-audit.mjs` (+ `src/i18n/i18n-coverage.test.ts`) | Static i18n check run at the start of every `/qa`: hardcoded UI copy, and strings missing in any of the 15 UI locales. `pnpm test:qa:i18n`. Also runs in CI. |
| `qa-text-overflow.mjs` | The in-WebView scanner behind `qa-agent-device.mjs overflow`: clipped, off-screen, escaping, wrapped and overlapping text, per UI locale. `pnpm qa:i18n:long-labels` lists the labels most likely to overflow. |
| `qa-agent-device.mjs` | Drives the connected iPhone over Appium XCUITest (real-device mode, WDA signed with the team ID): `devices`, `servers`, `build` (Release + QA bridge, local URLs, AdMob test units), `install`, `start`, `screenshot`, `tap`, `long-press`, `swipe`, `type`, `alert`, `snapshot`, `eval`, `app`, `logs`, `stop`. |

## Running

1. Start devbox in this worktree on a Cloudflare tunnel slot nobody else uses (the agent asks before starting it):
   ```bash
   VAULT_ADDR=http://127.0.0.1:8200 scripts/devbox up --profile device --tunnel-provider cloudflare --tunnel-slot 3
   ```
   The phone then reaches it at `https://mingle-app-devbox-<slot>.minglelabs.app` on any network. The device profile
   uses a remote database, so the agent reads app data through the app's API.
   Vault `secret/mingle/dev` carries the coin keys (`COIN_BILLING_ENABLED=shadow`, `IAP_ALLOW_SANDBOX=1`, store
   keys), so the Hash store and sandbox purchases work on devbox for accounts listed in `COIN_ENFORCE_USER_IDS`
   (see `scenarios/hash-store-purchase.md`).
2. Connect the iPhone by USB, unlocked and trusted, with Developer Mode and Settings → Developer → Enable UI Automation on.
3. In Claude Code: `/qa` (scenarios for the current diff), `/qa all`, `/qa P0`, or `/qa <scenario-id>`.
4. Open the published report. Work through the manual checklist. Tell Claude where you disagree.

The phone is shared with other sessions. Claude checks that no other session is installing to it or running on
it before installing the QA build, which replaces whatever Mingle or HashChat build is on the phone (same bundle id).

## Calibration

The report is only as good as `taste.md`. When you overrule a verdict, Claude updates the matching rule or
severity anchor and notes the run it came from. After a few runs, the agent's verdicts should match yours.

## Adding a scenario

Copy an existing file in `scenarios/` and fill in the frontmatter. `paths` decides when `/qa` picks the scenario
for a diff, so list the source files whose changes it would catch. Then run:

```bash
node mingle-app/scripts/qa-agent-scenarios.mjs check
```

## Limits

- iPhone, Android phone (`--android`, over adb and UiAutomator2) or iOS Simulator (`--sim`). On the simulator, phone-only checks (real microphone,
  earphones, production ads, real performance) are reported as pending.
- The agent cannot speak, so speech accuracy is scored only with injected audio or when the owner reads the
  fixture sentences.
- QA builds show AdMob test ads.
- Appium screenshots are too slow to show dropped frames, so the scroll-jank verdict comes from
  `pnpm test:qa:ui:ios:scroll-fps`.

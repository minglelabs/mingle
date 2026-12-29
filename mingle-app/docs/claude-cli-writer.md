# Chat replies written by the Claude CLI

Owner, 2026-12-29. Chat replies of operator accounts and Hamzzi are written by
`claude -p` (Opus 5.6, the subscription) on the staff Mac, one call each time a
reply is due. Comments, replies under posts and new posts are the scheduled
Claude Code task `hashchat-operators` (scripts/operator-writer.mjs).

1. The server (src/server/llm/cli-writer.ts) puts the request in `app_llm_cli_jobs`.
2. `scripts/claude-cli-writer.mts` on the Mac looks every second, runs the CLI
   (no tools, no MCP, no settings, clean environment) and writes the answer back.
3. The server reads it, deletes the row and sends the message.

The API (Claude Haiku 5.5) writes instead when the Mac has not been heard from
for 45 s, nobody took the request in 8 s, there is no answer in 45 s, or the
answer is unusable. After three failures in a row (usage limit, signed out) the
Mac rests for ten minutes and the API writes meanwhile.

On the Mac it runs under launchd as `app.mingle.claude-cli-writer`, from the
checkout `.claude/worktrees/operator-writer`; it restarts every 12 hours and
then has that checkout's code. Log (times and results only, no texts):
`~/Library/Logs/app.mingle.claude-cli-writer.log`.

    launchctl kickstart -k gui/$(id -u)/app.mingle.claude-cli-writer   # restart with new code
    launchctl bootout gui/$(id -u)/app.mingle.claude-cli-writer        # stop: the API writes
    launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/app.mingle.claude-cli-writer.plist

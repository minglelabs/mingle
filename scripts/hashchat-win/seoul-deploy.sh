#!/usr/bin/env bash
# Rebuild and restart the Hash Seoul container (world server + page) on the Windows PC.
#
#   ~/hashchat/seoul-deploy.sh [ref]        # default: main
#
# fetch <ref> into its own folder (~/src/hash-seoul-deploy, a detached worktree
# of ~/src/mingle, so the app's checkout and branch are never touched) -> tag the
# running image as :prev -> build hash-seoul/ -> recreate the container ->
# check /health -> on failure, run the :prev image again.
#
# Settings: ~/hashchat/seoul.env (mode 600; never printed). Data (guestbook,
# guests' used seconds): ~/hashchat/seoul-data, mounted on /data.
# Public address: https://hashseoul-win.minglelabs.app (the hashchat-win tunnel -> 127.0.0.1:8100).
set -euo pipefail
umask 077

REF=${1:-main}
REPO=${MINGLE_REPO:-$HOME/src/mingle}
DIR=${SEOUL_DEPLOY_DIR:-$HOME/src/hash-seoul-deploy}
HC=$HOME/hashchat
IMAGE=hash-seoul:main
PREV=hash-seoul:prev
NAME=hash-seoul
PORT=8100
HASHCHAT=${SEOUL_HASHCHAT_URL:-https://mingle-2-0-0-production.up.railway.app}
LOG=$HC/seoul-deploy-$(date +%Y%m%d-%H%M%S).log

fail() { echo "seoul deploy failed: $*" >&2; echo "log: $LOG" >&2; exit 1; }
step() { echo "== $(date -u +%H:%M:%SZ) $*" >>"$LOG"; }

exec 9>"$HC/.seoul-deploy.lock"
flock -n 9 || fail "another Hash Seoul deploy is running"
[ -f "$HC/seoul.env" ] || fail "$HC/seoul.env is missing"
: >"$LOG"

# 1. Code, in its own folder.
step "fetch $REF"
git -C "$REPO" fetch -q origin "$REF" >>"$LOG" 2>&1 || fail "git fetch $REF"
REV=$(git -C "$REPO" rev-parse FETCH_HEAD)
if [ -d "$DIR" ]; then
  git -C "$DIR" checkout -q --force --detach "$REV" >>"$LOG" 2>&1 || fail "checkout"
  git -C "$DIR" clean -qfd hash-seoul >>"$LOG" 2>&1 || true
else
  git -C "$REPO" worktree add -q --detach "$DIR" "$REV" >>"$LOG" 2>&1 || fail "worktree add"
fi
cd "$DIR/hash-seoul"
# Before the Dockerfile was in the repository, a copy lived next to the settings.
[ -f Dockerfile ] || cp "$HC/seoul.Dockerfile" Dockerfile
[ -f .dockerignore ] || cp "$HC/seoul.dockerignore" .dockerignore 2>/dev/null || true

# 2. Keep the running image for rollback.
HAD_IMAGE=0
if docker image inspect "$IMAGE" >/dev/null 2>&1; then docker tag "$IMAGE" "$PREV"; HAD_IMAGE=1; fi

# 3. Build.
step "build ${REV:0:8}"
if ! docker build --progress=plain --build-arg VITE_HASHCHAT_API="$HASHCHAT" -t "$IMAGE" . >>"$LOG" 2>&1; then
  [ "$HAD_IMAGE" = 1 ] && docker tag "$PREV" "$IMAGE"
  fail "docker build (the container was not touched)"
fi

run() { # $1 = image
  # Asked to stop first (SIGTERM): the server writes what it holds (guestbook, hearts, parties) and exits in ~2 s.
  # A bare `rm -f` kills it at once, and whatever came in since its last save was lost.
  docker stop -t 15 "$NAME" >/dev/null 2>&1 || true
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  mkdir -p "$HC/seoul-data"
  docker run -d --name "$NAME" --restart unless-stopped --env-file "$HC/seoul.env" \
    -v "$HC/seoul-data:/data" -p "127.0.0.1:$PORT:$PORT" "$1" >>"$LOG" 2>&1
}
health() { # $1 = seconds to wait; prints the last status code
  local code=000 i
  for i in $(seq 1 "$1"); do
    code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 "http://127.0.0.1:$PORT/health" || true)
    [ "$code" = 200 ] && break
    sleep 1
  done
  echo "$code"
}

# 4. Swap. Everybody inside is dropped for a few seconds; the page reconnects by itself.
step "run"
run "$IMAGE" || fail "docker run"
CODE=$(health 60)
if [ "$CODE" != 200 ]; then
  docker logs --tail 40 "$NAME" >>"$LOG" 2>&1 || true
  if [ "$HAD_IMAGE" = 1 ]; then
    run "$PREV" && echo "rolled back to the previous image (health $(health 60))" >&2
  fi
  fail "health $CODE"
fi
echo "hash-seoul ${REV:0:8} image $(docker image inspect "$IMAGE" --format '{{.Id}}' | cut -c8-19) health $CODE"

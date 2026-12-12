#!/usr/bin/env bash
# The only things a deploy-only SSH key may run on the Windows PC. Its line in ~nam/.ssh/authorized_keys:
#
#   command="/home/nam/hashchat/seoul-deploy-gate.sh",restrict ssh-ed25519 AAAA... <name>
#
# `restrict` turns off port forwarding, agent and X11 forwarding and the terminal. `command=` runs this
# script whatever the client asked for; what it asked for arrives in $SSH_ORIGINAL_COMMAND.
#
# Allowed, word for word (nothing here is run through a shell):
#   ~/hashchat/seoul-deploy.sh [main]     deploy main. Not other branches: a branch deploy replaces the live site.
#   docker logs [--tail N] hash-seoul     the world server's log (N up to 2000, default 200)
#   deploy-log                            the end of the latest deploy's log (where a failed deploy says why)
#   echo ok                               a connection check
# Every request is written to ~/hashchat/seoul-deploy-gate.log.
#
# Install: cat scripts/hashchat-win/seoul-deploy-gate.sh | ssh hashchat-win 'cat > ~/hashchat/seoul-deploy-gate.sh && chmod 755 ~/hashchat/seoul-deploy-gate.sh'
set -euo pipefail
umask 077

HC=$HOME/hashchat
request=${SSH_ORIGINAL_COMMAND:-}
words=()
read -r -a words <<<"$request" || true
n=${#words[@]}
printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "${request:0:300}" >>"$HC/seoul-deploy-gate.log"

refuse() {
  echo "not allowed with this key: ${request:-<no command>}" >&2
  echo "allowed: ~/hashchat/seoul-deploy.sh main | docker logs --tail N hash-seoul | deploy-log | echo ok" >&2
  exit 1
}

case "${words[0]:-}" in
  '~/hashchat/seoul-deploy.sh' | "$HC/seoul-deploy.sh" | hashchat/seoul-deploy.sh | seoul-deploy.sh)
    if [ "$n" -eq 1 ] || { [ "$n" -eq 2 ] && [ "${words[1]}" = main ]; }; then
      exec "$HC/seoul-deploy.sh" main
    fi
    refuse
    ;;
  docker)
    tail=200
    if [ "$n" -eq 3 ] && [ "${words[1]}" = logs ] && [ "${words[2]}" = hash-seoul ]; then
      :
    elif [ "$n" -eq 5 ] && [ "${words[1]}" = logs ] && [ "${words[2]}" = --tail ] && [[ ${words[3]} =~ ^[0-9]{1,4}$ ]] && [ "${words[4]}" = hash-seoul ]; then
      tail=$((10#${words[3]}))
    elif [ "$n" -eq 5 ] && [ "${words[1]}" = logs ] && [ "${words[2]}" = hash-seoul ] && [ "${words[3]}" = --tail ] && [[ ${words[4]} =~ ^[0-9]{1,4}$ ]]; then
      tail=$((10#${words[4]}))
    else
      refuse
    fi
    [ "$tail" -le 2000 ] || tail=2000
    exec docker logs --tail "$tail" hash-seoul
    ;;
  deploy-log)
    [ "$n" -eq 1 ] || refuse
    latest=$(ls -1t "$HC"/seoul-deploy-2*.log 2>/dev/null | head -1 || true)
    if [ -z "$latest" ]; then
      echo "no deploy log yet"
      exit 0
    fi
    echo "== $(basename "$latest")"
    exec tail -n 150 "$latest"
    ;;
  echo)
    { [ "$n" -eq 2 ] && [ "${words[1]}" = ok ]; } || refuse
    echo ok
    ;;
  *)
    refuse
    ;;
esac

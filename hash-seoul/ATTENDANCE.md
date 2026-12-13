# Hash Seoul attendance

The single world server opens `SEOUL_DATA_DIR/attendance.sqlite` when the data directory and the internal secret are configured. Use Node 22.13+ with SQLite support. Check `/health` for `attendance: true`. Storage errors are reported without exposing event contents. Missing coverage cannot be recovered from this database.

A successful world hello starts a visit. WebSocket close ends it. Reconnecting, switching servers or opening a second tab starts another visit. Bots, rejected tickets and loading the web page alone never count. The per-visitor key is a keyed digest of ticket kind and subject. It can change when credentials rotate, a guest clears browser storage or switches devices. It is not a verified count of individual humans. No chat, nickname, voice, IP or raw subject goes into this table. Closed sessions are pruned daily after 90 days. Back up the SQLite database with a SQLite-aware tool while running.

## Daily export

From a trusted operator environment with the existing internal secret loaded, run this inside the server container. Do not put the secret in the URL, front-end code, or a shared file.

```sh
node --input-type=module -e '
const date=process.argv[1];
const url="http://127.0.0.1:"+process.env.PORT+"/internal/attendance?format=csv&date="+date;
const r=await fetch(url,{headers:{"x-seoul-internal-secret":process.env.SEOUL_INTERNAL_SECRET}});
if(!r.ok) throw Error(String(r.status));
process.stdout.write(await r.text());
' 2026-12-13 > attendance-2026-12-13.csv
```

GET /internal/attendance returns JSON by default. The date defaults to today in Seoul. Add instance=0 for Seoul 01, instance=1 for Seoul 02, etc. Without instance, all rooms are aggregated together.

Each report has a daily total and hourly rows through the current KST hour. Joins and leaves count connections, not users. Unique visitors include people already online at the start. Do not sum hourly unique counts or peaks. Peak and endOnline count connections. Average stay is the full duration of visits ending in that bucket, in seconds, including visits started before midnight. Disconnected counts abnormal socket closes, shutdown counts planned server stops, and interrupted counts estimated exits recovered after an unclean restart using the last 15-second checkpoint. Network timeouts can delay exit timestamps. No data predates deployment.

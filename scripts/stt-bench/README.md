# TinyASR vs Soniox

`bench.py` runs Telegram's TinyASR and Soniox on the same public recordings (FLEURS) and scores both.
`results/tiny.*.json` were made on 2026-12-30 with dkaraush/tinyasr at c2e03f2, on a 4-core Xeon with one thread per set, four sets at once.
`results/soniox.*.json` were made the same day from a Mac in Korea with stt-async-v6, three recordings at a time (more got 429); `took_s` includes the upload and asking once a second.
`results/soniox-live.ko.json`: the first 20 Korean recordings sent to stt-rt-v6 at speaking speed. `first_after_start_s` is from the start of the voice to the first text.

```bash
python3 -m venv .venv && .venv/bin/pip install numpy rapidfuzz whisper-normalizer websockets
.venv/bin/python bench.py fetch
for s in ko ja en zh ko-noisy mix; do SONIOX_API_KEY=... .venv/bin/python bench.py soniox $s; done
SONIOX_API_KEY=... .venv/bin/python bench.py live
.venv/bin/python bench.py score
```

To run TinyASR again: clone https://github.com/dkaraush/tinyasr, `cargo rustc --release --features c-api --crate-type cdylib`,
`gunzip -k models/*.gz`, then `TINYASR_DIR=<clone> python bench.py tiny ko`.

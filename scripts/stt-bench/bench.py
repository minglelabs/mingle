"""TinyASR (Telegram) vs Soniox on the same public recordings (FLEURS test split, CC BY 4.0).

  python bench.py fetch                 # FLEURS test audio, ko ja en zh (streams ~8 GB, keeps ~1.5 GB)
  python bench.py tiny SET              # needs a TinyASR checkout, see README.md
  SONIOX_API_KEY=... python bench.py soniox SET
  SONIOX_API_KEY=... python bench.py live     # first 20 of ko to the live model at speaking speed
  python bench.py score                 # table from results/*.json

SET: ko ja en zh | ko-noisy (other talkers at 5 dB) | mix (Korean, then English, in one recording)
"""
import concurrent.futures as cf, ctypes as C, io, json, os, re, struct, subprocess, sys, time, unicodedata, urllib.error, urllib.request, uuid, wave
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.environ.get('STT_BENCH_DATA', os.path.join(HERE, '.data'))
TINY = os.environ.get('TINYASR_DIR', '')
RESULTS = os.path.join(HERE, 'results')
FLEURS = {'ko': 'ko_kr', 'ja': 'ja_jp', 'en': 'en_us', 'zh': 'cmn_hans_cn'}
COUNT = {'ko': 200, 'ja': 150, 'en': 150, 'zh': 150, 'ko-noisy': 100, 'mix': 40}


def fetch():
    def one(code):
        os.makedirs(f'{DATA}/{code}', exist_ok=True)
        url = f'https://storage.googleapis.com/xtreme_translations/FLEURS102/{code}.tar.gz'
        # bsdtar (macOS) matches wildcards by itself; GNU tar has to be told.
        wild = [] if sys.platform == 'darwin' else ['--wildcards']
        curl = subprocess.Popen(['curl', '-sS', '--retry', '3', url], stdout=subprocess.PIPE)
        subprocess.run(['tar', 'xzf', '-', '-C', f'{DATA}/{code}', *wild, '*/audio/test/*', '*test.tsv'], stdin=curl.stdout, check=True)
    with cf.ThreadPoolExecutor(4) as pool:
        list(pool.map(one, FLEURS.values()))


def read_wav(path):
    b, i, fmt = open(path, 'rb').read(), 12, None
    while i < len(b):
        kind, size = b[i:i + 4], struct.unpack('<I', b[i + 4:i + 8])[0]
        if kind == b'fmt ': fmt = struct.unpack('<HHIIHH', b[i + 8:i + 24])
        if kind == b'data': break
        i += 8 + size + (size & 1)
    assert fmt[1] == 1 and fmt[2] == 16000, fmt
    raw = b[i + 8:i + 8 + size]
    if fmt[5] == 16: return np.frombuffer(raw, '<i2').astype(np.float32) / 32768
    return np.frombuffer(raw, {32: '<f4', 64: '<f8'}[fmt[5]]).astype(np.float32)


def utterances(lang, n):
    folder, rows = f'{DATA}/{FLEURS[lang]}/{FLEURS[lang]}', []
    for line in open(f'{folder}/test.tsv', encoding='utf-8'):
        cols = line.rstrip('\n').split('\t')
        rows.append((cols[1], cols[2].strip('"').replace('""', '"')))
    pick = sorted(np.random.default_rng(7).choice(len(rows), n, replace=False))
    return [(name, text, read_wav(f'{folder}/audio/test/{name}')) for name, text in (rows[i] for i in pick)]


def dataset(name):
    """(id, reference, samples) of each recording; the same every time."""
    if name in FLEURS: return utterances(name, COUNT[name])
    if name == 'mix':
        gap = np.zeros(8000, np.float32)
        level = lambda x: x * (0.05 / (np.sqrt(np.mean(x * x)) + 1e-9))
        return [(f'{a[0]}+{b[0]}', f'{a[1]}\n{b[1]}', np.concatenate([level(a[2]), gap, level(b[2])]))
                for a, b in zip(utterances('ko', 40), utterances('en', 40))]
    clean, out = utterances('ko', 100), []
    talkers = [x for _, _, x in utterances('ja', 40)]
    rng = np.random.default_rng(11)
    for name_, text, x in clean:
        noise = sum(np.resize(talkers[i], len(x)) for i in rng.choice(40, 6, replace=False))
        noise *= np.sqrt(np.mean(x * x) / np.mean(noise * noise)) * 10 ** (-5 / 20)
        y = x + noise
        out.append((name_, text, (y / max(1, np.abs(y).max())).astype(np.float32)))
    return out


def tiny(items, langs):
    lib = C.CDLL(f'{TINY}/target/release/libtinyasr.{"dylib" if sys.platform == "darwin" else "so"}')
    ptr, text, size = C.c_void_p, C.c_char_p, C.c_size_t
    for fn, ret, args in [('load_file', ptr, [text, text, text, size]), ('file_new', ptr, [ptr, text, C.c_uint32, text, size]),
                          ('file_push', None, [ptr, ptr, size]), ('file_finish', None, [ptr]), ('file_next', text, [ptr]), ('file_free', None, [ptr])]:
        f = getattr(lib, 'tinyasr_' + fn); f.restype, f.argtypes = ret, args
    err, lang = C.create_string_buffer(512), langs[0]
    name, code = {'en': ('en-ru-uk', b'en'), 'zh': ('zh', b'zh-Hans')}.get(lang, (lang, lang.encode()))
    model = lib.tinyasr_load_file(f'{TINY}/models/{name}.tzf'.encode(), f'{TINY}/models/silero_vad.onnx'.encode(), err, 512)
    assert model, err.value
    for key, _, x in items:
        t = time.perf_counter()
        f = lib.tinyasr_file_new(model, code, 0, err, 512)
        assert f, err.value
        lib.tinyasr_file_push(f, x.ctypes.data, len(x)); lib.tinyasr_file_finish(f)
        words = []
        while (r := lib.tinyasr_file_next(f)) is not None: words += json.loads(r)
        lib.tinyasr_file_free(f)
        out = ''.join(w['text'] if w.get('join') or i == 0 else ' ' + w['text'] for i, w in enumerate(words))
        yield key, out, time.perf_counter() - t


def soniox(items, langs):
    """The file API with the model the app's voice messages use (mingle-app/src/server/voice-message/soniox-transcribe.ts)."""
    key, waited = os.environ['SONIOX_API_KEY'].strip(), []

    def call(method, path, body=None, kind='application/json'):
        data = json.dumps(body).encode() if isinstance(body, dict) else body
        req = urllib.request.Request(f'https://api.soniox.com/v1{path}', data, {'Authorization': f'Bearer {key}', 'Content-Type': kind}, method=method)
        for wait in (5, 10, 20, 40, 60, 0):
            try:
                with urllib.request.urlopen(req, timeout=60) as r: return json.loads(r.read() or b'{}')
            except urllib.error.HTTPError as e:
                if e.code != 429 or not wait: raise
                print('429', method, path.split('/')[1], e.read()[:300].decode(), file=sys.stderr, flush=True)
                waited.append(wait); time.sleep(wait)

    def one(item):
        name, _, x = item
        buf = io.BytesIO()
        with wave.open(buf, 'wb') as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(16000); w.writeframes((np.clip(x, -1, 1) * 32767).astype('<i2').tobytes())
        edge, t = uuid.uuid4().hex, time.perf_counter()
        form = f'--{edge}\r\nContent-Disposition: form-data; name="file"; filename="a.wav"\r\nContent-Type: audio/wav\r\n\r\n'.encode() + buf.getvalue() + f'\r\n--{edge}--\r\n'.encode()
        file = call('POST', '/files', form, f'multipart/form-data; boundary={edge}')['id']
        job = call('POST', '/transcriptions', {'model': 'stt-async-v6', 'file_id': file, 'enable_language_identification': True, 'language_hints': langs})
        try:
            while job['status'] not in ('completed', 'error'):
                time.sleep(1); job = call('GET', f'/transcriptions/{job["id"]}')
            if job['status'] == 'error': raise RuntimeError(job.get('error_message'))
            return name, call('GET', f'/transcriptions/{job["id"]}/transcript')['text'], time.perf_counter() - t
        finally:
            call('DELETE', f'/transcriptions/{job["id"]}'); call('DELETE', f'/files/{file}')
    with cf.ThreadPoolExecutor(3) as pool: yield from pool.map(one, items)  # more at once and Soniox answers 429; the limit is shared with the app
    if waited: print(f'waited {sum(waited)} s for the rate limit: took_s is not the speed', file=sys.stderr)


def run(engine, name):
    items = dataset(name)
    langs = {'mix': ['ko', 'en'], 'ko-noisy': ['ko']}.get(name, [name])
    seconds = {k: len(x) / 16000 for k, _, x in items}
    refs = {k: r for k, r, _ in items}
    rows = [{'id': k, 'ref': refs[k], 'hyp': h, 'audio_s': round(seconds[k], 2), 'took_s': round(t, 3)} for k, h, t in {'tiny': tiny, 'soniox': soniox}[engine](items, langs)]
    os.makedirs(RESULTS, exist_ok=True)
    json.dump(rows, open(f'{RESULTS}/{engine}.{name}.json', 'w'), ensure_ascii=False, indent=0)
    print(engine, name, len(rows), 'done')


def speech_start(x):
    """Seconds until the voice begins: the first 60 ms that stay 20 dB above the quietest part and within 30 dB of the loudest."""
    db = 10 * np.log10(np.mean(x[:len(x) // 160 * 160].reshape(-1, 160) ** 2, 1) + 1e-10)
    loud = db > max(np.percentile(db, 5) + 20, np.percentile(db, 95) - 30) if np.ptp(db) > 20 else db > np.percentile(db, 95) - 15
    run = np.convolve(loud, np.ones(6), 'valid') >= 6
    return int(np.argmax(run)) / 100


def live(count=20):
    """Korean recordings sent to stt-rt-v6 as fast as they are spoken, with what mingle-stt sends for the app's
    default settings (mingle-stt/stt-server.ts sonioxConfig: 'end' segmentation, 3000 ms, tuning step 2)."""
    from websockets.sync.client import connect
    import threading
    config = {'model': 'stt-rt-v6', 'audio_format': 'pcm_s16le', 'sample_rate': 16000, 'num_channels': 1,
              'enable_language_identification': True, 'enable_speaker_diarization': True, 'enable_endpoint_detection': True,
              'endpoint_latency_adjustment_level': 1, 'endpoint_sensitivity': 0.5, 'max_endpoint_delay_ms': 3000, 'enable_agent_text_input': True}
    step, tail = 1600, 4  # 100 ms at a time, then 4 s of silence as after a real sentence

    def one(item):
        key, ref, x = item
        pcm = (np.clip(np.concatenate([x, np.zeros(16000 * tail, np.float32)]), -1, 1) * 32767).astype('<i2')
        with connect('wss://stt-rt.soniox.com/transcribe-websocket', max_size=None) as ws:
            ws.send(json.dumps({'api_key': os.environ['SONIOX_API_KEY'].strip(), **config}))
            began, late = time.perf_counter(), [0.0]

            def speak():
                for i in range(0, len(pcm), step):
                    wait = began + (i + step) / 16000 - time.perf_counter()  # a piece exists only once it has been said
                    if wait > 0: time.sleep(wait)
                    late[0] = max(late[0], -wait)
                    ws.send(pcm[i:i + step].tobytes())
                ws.send('')
            voice = threading.Thread(target=speak, daemon=True); voice.start()
            text, first, first_text, heard_at, last_final = '', None, None, None, None
            for raw in ws:
                now, msg = time.perf_counter() - began, json.loads(raw)
                if msg.get('error_code'): raise RuntimeError(f"{msg['error_code']} {msg.get('error_message')}")
                words = [t for t in msg.get('tokens', []) if not re.fullmatch(r'<\w+>', t['text'])]
                if first is None and any(t['text'].strip() for t in words): first, first_text, heard_at = now, ''.join(t['text'] for t in words), words[0].get('start_ms')
                final = ''.join(t['text'] for t in words if t.get('is_final'))
                if final: text, last_final = text + final, now
                if msg.get('finished'): break
            voice.join()
        start = speech_start(x)
        print(key, start, heard_at, round(first - start, 3), first_text, flush=True)
        return {'id': key, 'ref': ref, 'hyp': text.strip(), 'audio_s': round(len(x) / 16000, 2), 'speech_start_s': start,
                     'first_text_s': round(first, 3), 'first_text': first_text, 'first_token_start_ms': heard_at, 'first_after_start_s': round(first - start, 3),
                     'last_final_s': round(last_final, 3), 'late_s': round(late[0], 3)}
    with cf.ThreadPoolExecutor(4) as pool: rows = list(pool.map(one, dataset('ko')[:count]))
    json.dump(rows, open(f'{RESULTS}/soniox-live.ko.json', 'w'), ensure_ascii=False, indent=0)


def units(text, lang, words):
    text = unicodedata.normalize('NFKC', text)
    if lang == 'en':
        from whisper_normalizer.english import EnglishTextNormalizer
        text = EnglishTextNormalizer()(text)
    else:
        text = re.sub(r'\([^)]*\)', ' ', text)  # "비슈케크(Bishkek)": written, not read out
    text = ''.join(c if unicodedata.category(c)[0] in 'LNM' else ' ' for c in text.lower())
    return text.split() if words else list(text.replace(' ', ''))


def score():
    from rapidfuzz.distance import Levenshtein
    print(f'{"set":<9} {"engine":<7} {"n":>4} {"CER %":>14} {"WER %":>6} {"x realtime":>10}')
    for name in COUNT:
        for engine in ('tiny', 'soniox'):
            path = f'{RESULTS}/{engine}.{name}.json'
            if not os.path.exists(path): continue
            rows, lang = json.load(open(path)), name[:2]
            rate = {}
            for words in (False, True):
                pairs = [(units(r['ref'], lang, words), units(r['hyp'], lang, words)) for r in rows]
                e, n = np.array([Levenshtein.distance(a, b) for a, b in pairs]), np.array([len(a) for a, _ in pairs])
                pick = np.random.default_rng(1).integers(0, len(rows), (1000, len(rows)))
                rate[words] = (100 * e.sum() / n.sum(), *np.percentile(100 * e[pick].sum(1) / n[pick].sum(1), [2.5, 97.5]))
            cer = '%.1f (%.1f-%.1f)' % rate[False]
            wer = '%.1f' % rate[True][0] if lang in ('ko', 'en', 'mi') else '-'
            speed = sum(r['audio_s'] for r in rows) / sum(r['took_s'] for r in rows)
            print(f'{name:<9} {engine:<7} {len(rows):>4} {cer:>14} {wer:>6} {speed:>10.0f}')


if __name__ == '__main__':
    {'fetch': fetch, 'live': live, 'score': score}.get(sys.argv[1], lambda: run(sys.argv[1], sys.argv[2]))()

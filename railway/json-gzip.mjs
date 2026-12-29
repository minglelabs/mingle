import zlib from 'node:zlib';

// Next compresses its pages but not what its API routes answer (seen in
// production, 2026-12-29: the chat list of a member in 813 rooms left the server
// as 1.07 MB of plain JSON, 750 packets, again for every new message). The
// gateway does it instead, for JSON only: photos are compressed already, and a
// streamed answer (application/x-ndjson) must not wait in a buffer.

/** What fits in one packet anyway is sent as it is. */
export const MIN_GZIP_BYTES = 1400;

export function acceptsGzip(acceptEncoding) {
  return String(acceptEncoding ?? '').toLowerCase().split(',').some((entry) => {
    const [name, ...params] = entry.split(';').map((part) => part.trim());
    if (name !== 'gzip' && name !== '*') return false;
    const quality = params.find((param) => param.startsWith('q='));
    return quality === undefined || Number(quality.slice(2)) > 0;
  });
}

export function shouldGzipJson({ method, acceptEncoding, statusCode, headers }) {
  if (method === 'HEAD') return false;
  if (statusCode < 200 || statusCode === 204 || statusCode === 206 || statusCode === 304) return false;
  if (headers['content-encoding']) return false;
  if (/\bno-transform\b/i.test(String(headers['cache-control'] ?? ''))) return false;
  if (String(headers['content-type'] ?? '').split(';')[0].trim().toLowerCase() !== 'application/json') return false;
  const length = headers['content-length'] === undefined ? NaN : Number(headers['content-length']);
  if (Number.isFinite(length) && length < MIN_GZIP_BYTES) return false;
  return acceptsGzip(acceptEncoding);
}

function varyWithEncoding(vary) {
  const current = Array.isArray(vary) ? vary.join(', ') : String(vary ?? '');
  if (/(^|,)\s*(accept-encoding|\*)\s*(,|$)/i.test(current)) return current;
  return current ? `${current}, Accept-Encoding` : 'Accept-Encoding';
}

/** Sends `upstreamRes` to `res`, compressed once it turns out longer than one packet. */
export function sendJsonGzipped(upstreamRes, res, statusCode, headers) {
  const { 'content-length': _length, 'transfer-encoding': _transfer, ...rest } = headers;
  const outgoing = { ...rest, vary: varyWithEncoding(headers.vary) };
  let held = [];
  let heldBytes = 0;
  let gzip = null;

  upstreamRes.on('data', (chunk) => {
    if (gzip) {
      if (!gzip.write(chunk)) {
        upstreamRes.pause();
        gzip.once('drain', () => upstreamRes.resume());
      }
      return;
    }
    held.push(chunk);
    heldBytes += chunk.length;
    if (heldBytes < MIN_GZIP_BYTES) return;
    gzip = zlib.createGzip({ level: 6 });
    gzip.on('error', (error) => res.destroy(error));
    res.writeHead(statusCode, { ...outgoing, 'content-encoding': 'gzip' });
    gzip.pipe(res);
    gzip.write(Buffer.concat(held));
    held = [];
  });
  upstreamRes.on('end', () => {
    if (gzip) {
      gzip.end();
      return;
    }
    res.writeHead(statusCode, { ...outgoing, 'content-length': heldBytes });
    res.end(Buffer.concat(held));
  });
  // Cut off on the way: a failed request, never half an answer taken for a whole one.
  upstreamRes.on('aborted', () => res.destroy());
  upstreamRes.on('error', (error) => res.destroy(error));
  // The reader went away: stop reading for it.
  res.on('close', () => {
    if (!res.writableFinished) upstreamRes.destroy();
  });
}

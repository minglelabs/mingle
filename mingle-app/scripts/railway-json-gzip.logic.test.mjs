import assert from 'node:assert/strict'
import http from 'node:http'
import { after, before, test } from 'node:test'
import zlib from 'node:zlib'
import { acceptsGzip, MIN_GZIP_BYTES, sendJsonGzipped, shouldGzipJson } from '../../railway/json-gzip.mjs'

const json = { 'content-type': 'application/json' }
const ask = (over = {}) => shouldGzipJson({ method: 'GET', acceptEncoding: 'gzip, deflate, br', statusCode: 200, headers: json, ...over })

test('gzip only where the reader takes it', () => {
  assert.equal(acceptsGzip('gzip, deflate, br'), true)
  assert.equal(acceptsGzip('br;q=1.0, *;q=0.5'), true)
  assert.equal(acceptsGzip('gzip;q=0, br'), false)
  assert.equal(acceptsGzip('identity'), false)
  assert.equal(acceptsGzip(undefined), false)
})

test('JSON answers only', () => {
  assert.equal(ask(), true)
  assert.equal(ask({ headers: { 'content-type': 'application/json; charset=utf-8' } }), true)
  // The reader shows a streamed translation line by line: it may not wait in a buffer.
  assert.equal(ask({ headers: { 'content-type': 'application/x-ndjson; charset=utf-8' } }), false)
  assert.equal(ask({ headers: { 'content-type': 'text/event-stream' } }), false)
  assert.equal(ask({ headers: { 'content-type': 'image/jpeg' } }), false)
  assert.equal(ask({ headers: {} }), false)
})

test('left alone: already compressed, short, no body, not to be changed', () => {
  assert.equal(ask({ headers: { ...json, 'content-encoding': 'gzip' } }), false)
  assert.equal(ask({ headers: { ...json, 'content-length': '40' } }), false)
  assert.equal(ask({ headers: { ...json, 'content-length': '900000' } }), true)
  assert.equal(ask({ headers: { ...json, 'cache-control': 'private, no-transform' } }), false)
  assert.equal(ask({ method: 'HEAD' }), false)
  for (const statusCode of [204, 206, 304]) assert.equal(ask({ statusCode }), false)
  assert.equal(ask({ acceptEncoding: 'identity' }), false)
})

// A server that answers in parts, and the gateway's way of passing it on.
let app
let gateway
const listen = (server) => new Promise((resolve) => { server.listen(0, '127.0.0.1', () => resolve(server.address().port)) })
const big = JSON.stringify({ rooms: Array.from({ length: 4000 }, (_, id) => ({ id, title: `room ${id} 안녕 🍓`, languages: ['ko', 'en'] })) })
const small = JSON.stringify({ ok: true, name: '한' })
let appPort
let port

before(async () => {
  app = http.createServer((req, res) => {
    if (req.url === '/cut') {
      res.writeHead(200, json)
      res.write(big.slice(0, 5000))
      setTimeout(() => res.destroy(), 30)
      return
    }
    const body = Buffer.from(req.url === '/small' ? small : big)
    res.writeHead(200, { ...json, 'cache-control': 'private, no-store', 'set-cookie': ['a=1', 'b=2'], vary: 'rsc' })
    for (let at = 0; at < body.length; at += 60_001) res.write(body.subarray(at, at + 60_001))
    res.end()
  })
  appPort = await listen(app)
  gateway = http.createServer((req, res) => {
    http.get({ host: '127.0.0.1', port: appPort, path: req.url }, (upstream) => sendJsonGzipped(upstream, res, upstream.statusCode, upstream.headers))
  })
  port = await listen(gateway)
})
after(() => { gateway.close(); app.close() })

const get = (path) => new Promise((resolve, reject) => {
  http.get({ host: '127.0.0.1', port, path }, (res) => {
    const parts = []
    res.on('data', (part) => parts.push(part))
    res.on('end', () => resolve({ headers: res.headers, complete: res.complete, body: Buffer.concat(parts) }))
    res.on('error', reject)
  }).on('error', reject)
})

test('a long answer arrives whole and many times smaller', async () => {
  const { headers, body } = await get('/big')
  assert.equal(headers['content-encoding'], 'gzip')
  assert.equal(headers['content-length'], undefined)
  assert.equal(headers.vary, 'rsc, Accept-Encoding')
  assert.deepEqual(headers['set-cookie'], ['a=1', 'b=2'])
  assert.equal(zlib.gunzipSync(body).toString(), big)
  assert.ok(body.length * 5 < Buffer.byteLength(big), `${body.length} of ${Buffer.byteLength(big)}`)
})

test('a short answer goes out as it is, in one piece', async () => {
  const { headers, body } = await get('/small')
  assert.ok(body.length < MIN_GZIP_BYTES)
  assert.equal(headers['content-encoding'], undefined)
  assert.equal(headers['content-length'], String(Buffer.byteLength(small)))
  assert.equal(body.toString(), small)
})

test('an answer cut off on the way fails instead of ending early', async () => {
  await assert.rejects(get('/cut').then(({ complete, body }) => {
    if (!complete) throw new Error('cut')
    zlib.gunzipSync(body)
  }))
})

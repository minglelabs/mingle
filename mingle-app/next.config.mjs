import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const appRoot = dirname(fileURLToPath(import.meta.url));

/** @type {import("next").NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // heic-convert (libheif-js) loads its decoder at run time: keep it out of the server bundle.
  serverExternalPackages: ["heic-convert", "heic-decode", "libheif-js", "geoip-country"],
  devIndicators: false,
  outputFileTracingRoot: appRoot,
  // The Railway image ships only the traced standalone server, not the full
  // node_modules tree, so the image copies, exports and pulls much faster.
  output: process.env.MINGLE_NEXT_STANDALONE === "1" ? "standalone" : undefined,
  typescript: {
    // CI runs `tsc --noEmit` on every PR; the Railway build skips the repeat.
    ignoreBuildErrors: process.env.MINGLE_SKIP_BUILD_TYPECHECK === "1",
  },
  experimental: {
    // The proxy cuts request bodies at 10MB by default, which broke uploads of
    // big reference photos (/admin/operators/api/references, up to 30MB).
    proxyClientMaxBodySize: "32mb",
    staleTimes: {
      // How long a fully prefetched route stays usable without a server
      // round-trip. The native tab bar prefetches its tab roots (which carry no
      // server-loaded data) and relies on this so that a tab tap still commits
      // from memory after the app has sat in the background for hours.
      static: 60 * 60 * 24,
    },
  },
  async rewrites() {
    return [
      // Apps below 2.2.0 are force-updated: their own route trees are gone, but
      // they still ask their namespaced version-policy endpoint on launch. The
      // handler decides from the request body's clientVersion, not the URL, so
      // serving them from v2.2.0 returns the same force_update answer. Every
      // other pre-2.2.0 path is intentionally left to 404.
      {
        source: "/api/:platform(ios|android)/:version(v1\\.\\d+\\.\\d+|v2\\.[01]\\.\\d+)/client/version-policy",
        destination: "/api/:platform/v2.2.0/client/version-policy",
      },
      {
        source: "/.well-known/apple-app-site-association",
        destination: "/api/well-known/apple-app-site-association",
      },
      {
        source: "/.well-known/assetlinks.json",
        destination: "/api/well-known/assetlinks",
      },
      // 2.3.0 adds no server contract of its own (it ships the in-app purchase
      // store against the v2.2.0 routes), so it aliases the v2.2.0 tree too.
      // 2.3.1 (device-audio capture in earphone mode) adds none either.
      // 2.3.2 (Soniox agent text input for echo removal) adds none either.
      // 2.3.3 (store keywords) adds none either.
      // 2.3.4 (unsent-message push rewrite is server-side) adds none either.
      // 2.4.0 (contact sync, invite tickets, speak-first onboarding) adds web
      // features and new routes inside the v2.2.0 tree, so it aliases it too.
      // 2.4.1 (iOS: phone microphone with earphones, STT kept on across
      // earphone changes) adds none either.
      // 2.4.2 (share sheet: conversations as direct share targets) adds none
      // either. Nor does 2.4.3 (read-aloud plays while it arrives, Android
      // STT records as voice recognition).
      // 2.5.0 (voice talk with live interpreting, Hash Rush in rooms) keeps
      // its new routes inside the v2.2.0 tree too.
      // 2.6.0 (the app's own photo gallery with camera and albums, gallery-first
      // posting, voice talk posts) keeps its new routes inside the v2.2.0 tree too.
      ...['ios', 'android'].flatMap(platform => [
        { source: `/api/${platform}/v2.6.0`, destination: `/api/${platform}/v2.2.0` },
        { source: `/api/${platform}/v2.6.0/:path*`, destination: `/api/${platform}/v2.2.0/:path*` },
      ]),
      // 2.6.1: the 2.6.0 app with its native API namespace fixed (2.6.0 shipped asking for v2.5.0
      // and could not load). Same routes.
      ...['ios', 'android'].flatMap(platform => [
        { source: `/api/${platform}/v2.6.1`, destination: `/api/${platform}/v2.2.0` },
        { source: `/api/${platform}/v2.6.1/:path*`, destination: `/api/${platform}/v2.2.0/:path*` },
      ]),
      // 2.6.2: native texts in 15 languages and the Android install source. Same routes.
      ...['ios', 'android'].flatMap(platform => [
        { source: `/api/${platform}/v2.6.2`, destination: `/api/${platform}/v2.2.0` },
        { source: `/api/${platform}/v2.6.2/:path*`, destination: `/api/${platform}/v2.2.0/:path*` },
      ]),
      // 2.6.4: the store rating request and TikTok/X/Threads links outside the app. Same routes.
      ...['ios', 'android'].flatMap(platform => [
        { source: `/api/${platform}/v2.6.4`, destination: `/api/${platform}/v2.2.0` },
        { source: `/api/${platform}/v2.6.4/:path*`, destination: `/api/${platform}/v2.2.0/:path*` },
      ]),
      // 2.6.6: the call keeps its echo canceller, backing out of Google sign-in ends it. Same routes.
      ...['ios', 'android'].flatMap(platform => [
        { source: `/api/${platform}/v2.6.6`, destination: `/api/${platform}/v2.2.0` },
        { source: `/api/${platform}/v2.6.6/:path*`, destination: `/api/${platform}/v2.2.0/:path*` },
      ]),
      // 2.6.5: voice talk gets its connection back, and tells when it is lost. Same routes.
      ...['ios', 'android'].flatMap(platform => [
        { source: `/api/${platform}/v2.6.5`, destination: `/api/${platform}/v2.2.0` },
        { source: `/api/${platform}/v2.6.5/:path*`, destination: `/api/${platform}/v2.2.0/:path*` },
      ]),
      // 2.6.3: the iOS photo picker carousel and order strip. Same routes.
      ...['ios', 'android'].flatMap(platform => [
        { source: `/api/${platform}/v2.6.3`, destination: `/api/${platform}/v2.2.0` },
        { source: `/api/${platform}/v2.6.3/:path*`, destination: `/api/${platform}/v2.2.0/:path*` },
      ]),
      ...['ios', 'android'].flatMap(platform => [
        { source: `/api/${platform}/v2.5.0`, destination: `/api/${platform}/v2.2.0` },
        { source: `/api/${platform}/v2.5.0/:path*`, destination: `/api/${platform}/v2.2.0/:path*` },
      ]),
      ...['ios', 'android'].flatMap(platform => [
        { source: `/api/${platform}/v2.4.3`, destination: `/api/${platform}/v2.2.0` },
        { source: `/api/${platform}/v2.4.3/:path*`, destination: `/api/${platform}/v2.2.0/:path*` },
      ]),
      ...['ios', 'android'].flatMap(platform => [
        { source: `/api/${platform}/v2.4.2`, destination: `/api/${platform}/v2.2.0` },
        { source: `/api/${platform}/v2.4.2/:path*`, destination: `/api/${platform}/v2.2.0/:path*` },
      ]),
      ...['ios', 'android'].flatMap(platform => [
        { source: `/api/${platform}/v2.4.1`, destination: `/api/${platform}/v2.2.0` },
        { source: `/api/${platform}/v2.4.1/:path*`, destination: `/api/${platform}/v2.2.0/:path*` },
      ]),
      ...['ios', 'android'].flatMap(platform => [
        { source: `/api/${platform}/v2.4.0`, destination: `/api/${platform}/v2.2.0` },
        { source: `/api/${platform}/v2.4.0/:path*`, destination: `/api/${platform}/v2.2.0/:path*` },
      ]),
      ...['ios', 'android'].flatMap(platform => [
        { source: `/api/${platform}/v2.3.4`, destination: `/api/${platform}/v2.2.0` },
        { source: `/api/${platform}/v2.3.4/:path*`, destination: `/api/${platform}/v2.2.0/:path*` },
      ]),
      ...['ios', 'android'].flatMap(platform => [
        { source: `/api/${platform}/v2.3.3`, destination: `/api/${platform}/v2.2.0` },
        { source: `/api/${platform}/v2.3.3/:path*`, destination: `/api/${platform}/v2.2.0/:path*` },
      ]),
      ...['ios', 'android'].flatMap(platform => [
        { source: `/api/${platform}/v2.3.2`, destination: `/api/${platform}/v2.2.0` },
        { source: `/api/${platform}/v2.3.2/:path*`, destination: `/api/${platform}/v2.2.0/:path*` },
      ]),
      ...['ios', 'android'].flatMap(platform => [
        { source: `/api/${platform}/v2.3.1`, destination: `/api/${platform}/v2.2.0` },
        { source: `/api/${platform}/v2.3.1/:path*`, destination: `/api/${platform}/v2.2.0/:path*` },
      ]),
      ...['ios', 'android'].flatMap(platform => [
        { source: `/api/${platform}/v2.3.0`, destination: `/api/${platform}/v2.2.0` },
        { source: `/api/${platform}/v2.3.0/:path*`, destination: `/api/${platform}/v2.2.0/:path*` },
      ]),
      // 2.2.1 is a patch release: it keeps the v2.2.0 server contract while
      // using its own versioned namespace.
      ...['ios', 'android'].flatMap(platform => [
        { source: `/api/${platform}/v2.2.1`, destination: `/api/${platform}/v2.2.0` },
        { source: `/api/${platform}/v2.2.1/:path*`, destination: `/api/${platform}/v2.2.0/:path*` },
      ]),
    ];
  },
  // Named by version (card-2.webp): a new picture gets a new name, so phones keep it.
  async headers() {
    return [
      { source: '/hash-seoul/:file(.*-\\d+\\.webp)', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
    ];
  },
  turbopack: {
    root: appRoot,
  },
};

export default nextConfig;

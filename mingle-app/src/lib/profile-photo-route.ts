/**
 * Profile photos over our own address, for people whose network cuts off where
 * the photos live.
 *
 * A profile photo is not on our server: it is on the photo bucket's shared
 * Cloudflare address (`pub-….r2.dev`) or, for members who signed up with
 * Google, on Google's photo host. The app opens in countries that block those
 * two, so everything showed there except the photos (a member in Indonesia,
 * 2026-12-29). Asked from inside each country that day: `r2.dev` did not open
 * on half of the networks in Indonesia (the government's block page), in 6 of 14
 * tries in Turkey and 8 of 44 in Russia, Google's host on none in China.
 *
 * So `/api/profile-photos/<source>/<path>` hands out the same photo from our
 * server, and the inline script below (in the root layout, before anything
 * else draws) moves pictures over to it:
 * - from the first one, for a visitor from a country in `CUT_OFF_IN`;
 * - for anyone else, each photo that fails is asked from us once. Two in a row
 *   that only we could load, and the device uses our address for a week.
 *
 * It sits under every `<img>` on purpose: some 45 screens draw a profile photo,
 * and a new one must not have to know about this. Everyone else keeps loading
 * the photos directly, which costs our server nothing.
 */
export type ProfilePhotoSource = "stored" | "google";

export const PROFILE_PHOTO_ROUTE_PREFIX = "/api/profile-photos";
const GOOGLE_PHOTO_BASE = "https://lh3.googleusercontent.com/";
const STORAGE_KEY = "mingle.photoRoute";
const REMEMBER_MS = 7 * 24 * 60 * 60_000;
const MISSES_IN_A_ROW = 2;

const CUT_OFF_IN: Record<ProfilePhotoSource, readonly string[]> = {
  stored: ["ID", "RU", "TR"],
  google: ["CN"],
};

/** The only paths our address hands out: a member's photo in the bucket, and a Google account photo. */
const PHOTO_PATH: Record<ProfilePhotoSource, RegExp> = {
  stored: /^profiles\/[A-Za-z0-9_-]{1,64}\/[A-Za-z0-9_-]{1,128}\.(?:jpe?g|png|webp)$/,
  google: /^a-?\/[A-Za-z0-9_-]{1,256}=s\d{1,3}-c$/,
};

export function isProfilePhotoSource(value: unknown): value is ProfilePhotoSource {
  return value === "stored" || value === "google";
}

export function isProfilePhotoPath(source: ProfilePhotoSource, path: string): boolean {
  return PHOTO_PATH[source].test(path);
}

export function googlePhotoUrl(path: string): string {
  return `${GOOGLE_PHOTO_BASE}${path}`;
}

/** The bucket's public address with a slash at its end, or null when it is not set. */
export function storedPhotoBase(env: Readonly<Record<string, string | undefined>> = process.env): string | null {
  const raw = (env.CLOUDFLARE_R2_PUBLIC_URL?.trim() || env.R2_PUBLIC_URL?.trim() || "").replace(/\/+$/, "");
  try {
    return new URL(raw).protocol === "https:" ? `${raw}/` : null;
  } catch {
    return null;
  }
}

function photoSources(storedBase: string | null): Array<{ id: ProfilePhotoSource; from: string; to: string }> {
  return [
    ...(storedBase ? [{ id: "stored" as const, from: storedBase, to: `${PROFILE_PHOTO_ROUTE_PREFIX}/stored/` }] : []),
    { id: "google" as const, from: GOOGLE_PHOTO_BASE, to: `${PROFILE_PHOTO_ROUTE_PREFIX}/google/` },
  ];
}

export function isProfilePhotoCutOff(source: ProfilePhotoSource, country: string | null): boolean {
  return country !== null && CUT_OFF_IN[source].includes(country);
}

declare global {
  interface Window {
    /** Set by the inline script: the address to load a picture from on this device. */
    __MINGLE_PHOTO_ROUTE__?: (url: string) => string;
  }
}

/** For a photo address handed to something other than an `<img>` (the app shell): as the inline script would load it. */
export function reachablePhotoUrl(url: string): string {
  const route = typeof window === "undefined" ? undefined : window.__MINGLE_PHOTO_ROUTE__;
  return typeof route === "function" ? route(url) : url;
}

/**
 * Pictures get their address from React (`setAttribute`, `src`) or stand in the
 * server's HTML already; the three are covered separately. A picture's `load`
 * reaches the document but never the window, its `error` both.
 */
export function buildProfilePhotoRouteScript(args: { country: string | null; storedBase?: string | null }): string {
  const sources = photoSources(args.storedBase === undefined ? storedPhotoBase() : args.storedBase)
    .map((source) => ({ ...source, on: isProfilePhotoCutOff(source.id, args.country) }));
  return `(function(){try{
if(window.__MINGLE_PHOTO_ROUTE__)return;
var sources=${JSON.stringify(sources).replace(/</g, "\\u003c")},key=${JSON.stringify(STORAGE_KEY)},saved={};
try{saved=JSON.parse(localStorage.getItem(key))||{}}catch(e){}
sources.forEach(function(s){s.missed=0;if(Date.now()-saved[s.id]<${REMEMBER_MS})s.on=true});
var find=function(url){for(var i=0;i<sources.length;i++)if(url.indexOf(sources[i].from)===0)return sources[i];return null};
var ours=function(s,url){return s.to+url.slice(s.from.length)};
var route=function(url){var s=typeof url==="string"?find(url):null;return s&&s.on?ours(s,url):url};
var proto=HTMLImageElement.prototype,put=Element.prototype.setAttribute,src=Object.getOwnPropertyDescriptor(proto,"src");
Object.defineProperty(proto,"src",{configurable:true,enumerable:true,get:src.get,set:function(url){src.set.call(this,route(url))}});
proto.setAttribute=function(name,value){return put.call(this,name,name==="src"?route(value):value)};
window.__MINGLE_PHOTO_ROUTE__=route;
if(sources.some(function(s){return s.on})){
var written=new MutationObserver(function(changes){changes.forEach(function(change){change.addedNodes.forEach(function(node){
if(node.tagName!=="IMG")return;var url=node.getAttribute("src");if(url&&route(url)!==url)put.call(node,"src",route(url));
})})});
written.observe(document,{childList:true,subtree:true});
document.addEventListener("DOMContentLoaded",function(){written.disconnect()});
}
window.addEventListener("error",function(event){
var image=event.target;if(!image||image.tagName!=="IMG")return;
var url=image.getAttribute("src"),s=url?find(url):null;if(!s)return;
event.stopImmediatePropagation();
put.call(image,"src",ours(s,url));
},true);
document.addEventListener("load",function(event){
var image=event.target;if(!image||image.tagName!=="IMG")return;
var url=image.getAttribute("src")||"";
sources.forEach(function(s){
if(url.indexOf(s.from)===0)s.missed=0;
if(s.on||url.indexOf(s.to)!==0||++s.missed<${MISSES_IN_A_ROW})return;
s.on=true;saved[s.id]=Date.now();try{localStorage.setItem(key,JSON.stringify(saved))}catch(e){}
});
},true);
}catch(e){}})();`;
}

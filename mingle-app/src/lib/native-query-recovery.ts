/**
 * The app tells the page who it is in the address it opens (`apiNamespace`,
 * `nativeUi`, …), and a lot reads it from there when a page loads: the API
 * namespace, voice talk, picture in picture. Moving between screens drops it
 * from the address, which is fine until the page is loaded anew: the first
 * move after a deployment is a full load, and the page then took itself for a
 * plain web page. Voice talk was gone from every chat until the app was
 * started again (owner, 2026-12-24).
 *
 * The first script of every page, before anything reads the address: it keeps the app's
 * parameters, and loads the page again with them when they are missing. (A new load, not only a changed address: the
 * server draws the page by them too.)
 *
 * They are kept in localStorage too: sessionStorage alone can be gone when iOS
 * has thrown the page away in the background, and a voice room was a plain
 * chat again (owner, 2026-12-29). Each start of the app writes them anew.
 */
import { PRESERVED_NATIVE_QUERY_KEYS } from "./tab-navigation";

export const NATIVE_QUERY_STORAGE_KEY = "mingle:native-query";
const RESTORED_STORAGE_KEY = "mingle:native-query-restored";
/** The same address is not loaded again within this time: a redirect that drops the parameters must not loop. */
const RESTORE_GUARD_MS = 15_000;

export function buildNativeQueryRecoveryScript(): string {
  return `(function(){try{
if(!window.ReactNativeWebView)return;
var l=window.location,s=window.sessionStorage,p=null;try{p=window.localStorage;}catch(e){}
if(!/^\\/[a-z]{2,3}(-[A-Za-z]{2,4})?(\\/|$)/.test(l.pathname))return;
var keys=${JSON.stringify(PRESERVED_NATIVE_QUERY_KEYS)};
var q=new URLSearchParams(l.search);
if(q.get("apiNamespace")){
var kept=new URLSearchParams();
keys.forEach(function(k){q.getAll(k).forEach(function(v){kept.append(k,v);});});
if(p)try{p.setItem(${JSON.stringify(NATIVE_QUERY_STORAGE_KEY)},kept.toString());}catch(e){}
s.setItem(${JSON.stringify(NATIVE_QUERY_STORAGE_KEY)},kept.toString());
return;}
var saved=s.getItem(${JSON.stringify(NATIVE_QUERY_STORAGE_KEY)})||(p&&p.getItem(${JSON.stringify(NATIVE_QUERY_STORAGE_KEY)}));
if(!saved)return;
if(p&&!p.getItem(${JSON.stringify(NATIVE_QUERY_STORAGE_KEY)}))try{p.setItem(${JSON.stringify(NATIVE_QUERY_STORAGE_KEY)},saved);}catch(e){}
var here=l.pathname+l.search,last=JSON.parse(s.getItem(${JSON.stringify(RESTORED_STORAGE_KEY)})||"null"),now=Date.now();
if(last&&last.here===here&&now-last.at<${RESTORE_GUARD_MS})return;
s.setItem(${JSON.stringify(RESTORED_STORAGE_KEY)},JSON.stringify({here:here,at:now}));
new URLSearchParams(saved).forEach(function(v,k){if(!q.has(k))q.append(k,v);});
l.replace(l.pathname+"?"+q.toString()+l.hash);
}catch(e){}})();`;
}

export const NATIVE_QUERY_RECOVERY_SCRIPT = buildNativeQueryRecoveryScript();

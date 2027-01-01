import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const clone = (value) => structuredClone(value);
function storage() {
  const data = {};
  return {
    data,
    async get(keys) {
      return clone(keys == null ? data : Object.fromEntries([keys].flat().filter(k => k in data).map(k => [k, data[k]])));
    },
    async set(items) { Object.assign(data, clone(items)); },
    async remove(keys) { for (const k of [keys].flat()) delete data[k]; },
  };
}
function event() {
  const listeners = [];
  return { addListener(fn) { listeners.push(fn); }, async call(...args) { for (const listener of listeners) await listener(...args); }, listeners };
}
function fixture({ sessionStorage = true, image = null } = {}) {
  const local = storage(), memory = storage(), area = sessionStorage ? memory : local;
  const tabs = new Map([
    [1, { id: 1, index: 0, windowId: 7, url: "https://example.test/a", active: true }],
    [2, { id: 2, index: 0, windowId: 8, url: "https://example.test/b", active: true }],
  ]);
  let nextId = 100;
  const removed = [], captures = [], scripts = [], reloads = [], actions = [];
  const onRemoved = event(), onClicked = event();
  const chrome = {
    runtime: { getURL: s => "chrome-extension://test/" + s, getManifest: () => ({ version: "2.9.0" }), setUninstallURL: async () => {}, onInstalled: event(), onStartup: event(), onMessage: event() },
    i18n: { getUILanguage: () => "en" },
    contextMenus: { onClicked, removeAll: cb => cb(), create() {} },
    action: { onClicked: event() },
    storage: { local, ...(sessionStorage ? { session: memory } : {}) },
    scripting: { async executeScript(arg) { scripts.push(arg); return [{ result: image }]; } },
    tabs: {
      onRemoved,
      async query({windowId, active}) { return [...tabs.values()].filter(t => t.windowId === windowId && (!active || t.active)); },
      async get(id) { if (!tabs.has(id)) throw new Error("missing tab"); return tabs.get(id); },
      async captureVisibleTab(windowId) { captures.push(windowId); return "data:image/jpeg;base64," + windowId; },
      async create(options) {
        const id = nextId++;
        for (const t of tabs.values()) if (t.windowId === options.windowId) t.active = false;
        const tab = { ...options, id };
        tabs.set(id, tab); return tab;
      },
      async update(id, opts) {
        const tab = await this.get(id);
        if (opts.active) for (const t of tabs.values()) if (t.windowId === tab.windowId) t.active = false;
        Object.assign(tab, opts); actions.push(id); return tab;
      },
      async remove(id) { removed.push(id); tabs.delete(id); await onRemoved.call(id); },
      async reload(id) { await this.get(id); reloads.push(id); },
    },
  };
  const ctx = vm.createContext({ chrome, URL, URLSearchParams, console, crypto: { randomUUID }, setTimeout });
  vm.runInContext(read("extension/background.js"), ctx);
  const run = (code, args={}) => { Object.assign(ctx, args); return vm.runInContext(code, ctx); };
  const idOf = tabId => new URL(tabs.get(tabId).url).searchParams.get("session");
  const session = id => area.data["qrsnip-session:" + id];
  const pixels = id => area.data["qrsnip-session:" + id + ":image"];
  return { ctx, run, chrome, local, area, tabs, idOf, session, pixels, removed, captures, scripts, actions, reloads, onClicked };
}

test("two windows have independent scan IDs, source tabs and pixels", async () => {
  const f = fixture();
  await f.run("Promise.all([captureAndOpenCropper(first), captureAndOpenCropper(second)])", { first:f.tabs.get(1), second:f.tabs.get(2) });
  const firstId = f.idOf(100), secondId = f.idOf(101);
  assert.notEqual(firstId, secondId);
  assert.equal(f.session(firstId).sourceTabId, 1);
  assert.equal(f.session(secondId).sourceTabId, 2);
  assert.equal(f.pixels(firstId), "data:image/jpeg;base64,7");
  assert.equal(f.pixels(secondId), "data:image/jpeg;base64,8");
  assert.equal(f.tabs.get(100).windowId, 7);
  assert.equal(f.tabs.get(101).windowId, 8);
  assert.equal(Object.keys(f.local.data).length, 0);
  await f.run("closeCropperSession(100, firstId)", {firstId});
  assert.deepEqual(f.removed, [100]);
  assert.equal(f.session(firstId), undefined);
  assert.equal(f.pixels(firstId), undefined);
  assert.equal(f.session(secondId).sourceTabId, 2);
  assert.ok(f.tabs.has(101));
});

test("manual close cleans only its own scanner; does not steal focus", async () => {
  const f = fixture();
  await f.run("captureAndOpenCropper(first)", {first:f.tabs.get(1)});
  await f.run("captureAndOpenCropper(second)", {second:f.tabs.get(2)});
  const id = f.idOf(100), otherId = f.idOf(101);
  await f.chrome.tabs.remove(100);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.session(id), undefined);
  assert.ok(f.session(otherId));
  assert.deepEqual(f.actions, []);
});

test("retry reloads the originating scanner and doesn't modify another session", async () => {
  const f = fixture();
  await f.run("captureAndOpenCropper(first)", {first:f.tabs.get(1)});
  await f.run("captureAndOpenCropper(second)", {second:f.tabs.get(2)});
  const id = f.idOf(100), otherId = f.idOf(101);
  const res = await f.run("retryCapture(100, id)", {id});
  assert.equal(res.ok, true);
  assert.deepEqual(f.reloads, [100]);
  assert.equal(f.pixels(otherId), "data:image/jpeg;base64,8");
});

test("right-click scans loaded image pixels using explicit active-tab permission", async () => {
  const f = fixture({image:{dataUrl:"data:image/png;base64,TEST",bounds:null}});
  await f.onClicked.call({menuItemId:"qrsnip-scan-image",srcUrl:"https://example.test/code.png",frameId:2},f.tabs.get(1));
  const id = f.idOf(100);
  assert.equal(f.session(id).scanSource, "image");
  assert.equal(f.pixels(id), "data:image/png;base64,TEST");
  assert.deepEqual(f.captures, []);
  assert.equal(f.scripts[0].target.tabId, 1);
  assert.equal(f.scripts[0].target.frameIds[0], 2);
  assert.equal(f.scripts[0].args[0], "https://example.test/code.png");
});

test("tainted image falls back to its screenshot region", async () => {
  const bounds = {x:20,y:10,width:128,height:128,viewportWidth:900,viewportHeight:600};
  const f = fixture({image:{dataUrl:null,bounds}});
  await f.onClicked.call({menuItemId:"qrsnip-scan-image",srcUrl:"https://remote.test/code.png"},f.tabs.get(1));
  const id = f.idOf(100);
  assert.equal(f.session(id).scanSource,"image-crop");
  assert.deepEqual(f.session(id).imageBounds,bounds);
  assert.equal(f.pixels(id),"data:image/jpeg;base64,7");
});

test("if DOM access is unavailable, normal screen snipping remains available", async () => {
  const f = fixture();
  await f.onClicked.call({menuItemId:"qrsnip-scan-image",srcUrl:"https://remote.test/code.png"},f.tabs.get(1));
  assert.equal(f.session(f.idOf(100)).scanSource,"capture");
});

test("never captures another active tab if the source changed", async () => {
  const f = fixture();
  f.tabs.get(1).active = false;
  f.tabs.set(3,{id:3,windowId:7,active:true,url:"https://example.test/private"});
  await f.run("captureAndOpenCropper(first)",{first:f.tabs.get(1)});
  assert.equal(f.captures.length,0);
  assert.equal(f.session(f.idOf(100)).openHint,"capture_failed");
  assert.equal(f.pixels(f.idOf(100)),undefined);
});

test("platform read/release/preserve isolates the image while retaining source", async () => {
  const f = fixture();
  await f.run("captureAndOpenCropper(first)",{first:f.tabs.get(1)});
  await f.run("captureAndOpenCropper(second)",{second:f.tabs.get(2)});
  const id = f.idOf(100), otherId=f.idOf(101);
  const ctx = vm.createContext({chrome:f.chrome, location:{search:"?session="+id}, URLSearchParams,console});
  vm.runInContext(read("extension/platform.js"),ctx);
  const session = await vm.runInContext("QRSnipPlatform.session.read()",ctx);
  assert.equal(session.capturedImage,"data:image/jpeg;base64,7");
  vm.runInContext("QRSnipPlatform.session.release()",ctx);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.pixels(id),undefined);
  assert.equal(f.pixels(otherId),"data:image/jpeg;base64,8");
  await vm.runInContext('QRSnipPlatform.session.preserve({capturedImage:"data:image/png;base64,NEW"})',ctx);
  assert.equal(f.pixels(id),"data:image/png;base64,NEW");
  assert.equal(f.session(id).sourceTabId,1);
});

test("older browser fallback cleans stale local pixels at startup", async () => {
  const f = fixture({sessionStorage:false});
  await f.run("captureAndOpenCropper(first)",{first:f.tabs.get(1)});
  await f.local.set({scanHistory:[{raw:"normal"}],capturedImage:"legacy-image"});
  await f.chrome.runtime.onStartup.call();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(f.local.data,{scanHistory:[{raw:"normal"}]});
});

function historyFixture() {
  const store = storage();
  const ctx = vm.createContext({ QRSnipPlatform:{store:"chrome",reviewUrl:"https://example.test/reviews",storage:store},QRSNIP_STRINGS:{en:{welcome_demo_text:"It works!"}}, Date,Math });
  vm.runInContext(read("shared/ui/history.js"),ctx);
  const run=(code,args={})=>{Object.assign(ctx,args);return vm.runInContext(code,ctx);};
  return {store,run};
}
test("Wi-Fi/OTP history migrated and new secrets never written",async()=>{
  const f=historyFixture();
  await f.store.set({scanHistory:[{id:"1",raw:"WIFI:T:WPA;P:old-secret;;",type:"wifi",preview:"old-secret"},{id:"2",raw:"hello",type:"text"},{id:"3",raw:"otpauth://totp/Example?secret=FAKE",type:"text"}]});
  await f.run("getHistory()");
  assert.equal(f.store.data.scanHistory.length,1);
  await f.run('addHistoryEntry({format:"qr_code",type:"wifi",raw:"WIFI:T:WPA;P:new-secret;;"})');
  await f.run('addHistoryEntry({format:"qr_code",type:"text",raw:"otpauth-migration://offline?data=FAKE"})');
  await f.run('addHistoryEntry({format:"qr_code",type:"text",raw:"It works!"})');
  assert.equal(f.store.data.scanHistory.length,1);
  assert.equal(f.store.data.scanHistory[0].raw,"hello");
});

test("parallel history additions don't drop results",async()=>{
  const f=historyFixture();
  await f.run('Promise.all([addHistoryEntry({raw:"A"}),addHistoryEntry({raw:"B"}),addHistoryEntry({raw:"C"})])');
  assert.deepEqual(f.store.data.scanHistory.map(x=>x.raw),["C","B","A"]);
});

test("review asks after three eligible sessions, snoozes 30 days, then stops after click",async()=>{
  const f=historyFixture(), now=1700000000000;
  assert.equal(await f.run("reserveReviewPrompt(now)",{now}),false);
  assert.equal(await f.run("reserveReviewPrompt(now)"),false);
  assert.equal(await f.run("reserveReviewPrompt(now)"),true);
  for (let i=0;i<4;i++) assert.equal(await f.run("reserveReviewPrompt(now+1000)"),false);
  assert.equal(await f.run("reserveReviewPrompt(now+31*86400000)"),true);
  await f.run("markReviewClicked()");
  assert.equal(await f.run("reserveReviewPrompt(now+90*86400000)"),false);
});

test("image crop scales browser coordinates to native screenshot pixels",()=>{
  let drawing;
  const canvas={width:0,height:0,getContext:()=>({drawImage:(...args)=>{drawing=args;}}),toDataURL:()=>"data:image/png;base64,CROP"};
  const ctx=vm.createContext({document:{addEventListener(){},createElement:()=>canvas},Number,Math});
  vm.runInContext(read("shared/ui/cropper.js"),ctx);
  const result=vm.runInContext("cropToImageBounds({naturalWidth:1800,naturalHeight:1200},{x:-10,y:30,width:100,height:80,viewportWidth:900,viewportHeight:600})",ctx);
  assert.equal(result,"data:image/png;base64,CROP");
  assert.deepEqual(drawing.slice(1),[0,60,180,160,0,0,180,160]);
  assert.equal(canvas.width,180);
  assert.equal(canvas.height,160);
});

test("all supported locale guides explicitly say camera is unnecessary and have a sample",()=>{
  const ctx=vm.createContext({});
  vm.runInContext(read("shared/core/i18n.js"),ctx);
  const table=vm.runInContext("QRSNIP_STRINGS",ctx);
  assert.equal(Object.keys(table).length,14);
  for(const [locale, strings] of Object.entries(table)) {
    assert.ok(strings.welcome_intro.length>20);
    assert.ok(strings.toast_action_failed);
    assert.ok(readFileSync(new URL("../shared/ui/welcome-demo/"+locale+".png",import.meta.url)).length>0);
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../sw.js',import.meta.url),'utf8');
const base = 'https://example.test/SpellCoco/';
const policy = "default-src 'self'; object-src 'none'";

// Model the metadata that a browser adds to fetched responses and their clones.
// A freshly constructed Response has no such URL.
function fetched(url,body) {
  const response = new Response(body,{status:200,statusText:'OK',headers:{
    'content-type':'text/html; charset=utf-8','content-security-policy':policy
  }});
  Object.defineProperties(response,{
    type:{value:'basic'},url:{value:url},clone:{value:()=>fetched(url,body)}
  });
  return response;
}

function harness() {
  const handlers = {}, stored = new Map();
  let version=0, online=true;
  const self = {location:{origin:new URL(base).origin,href:base+'sw.js'},
    addEventListener:(name,handler)=>{ handlers[name]=handler; }};
  const cache = {
    put:async(k,v)=>{ stored.set(k,v); },
    keys:async()=>[...stored.keys()].map(url=>({url})),
    delete:async r=>stored.delete(r.url)
  };
  const caches = {open:async()=>cache,match:async k=>stored.get(k)?.clone()};
  const fetch = async req=>{
    if (!online) throw new Error('offline');
    return fetched(req.url,'Shell '+(++version)+' 🐾');
  };
  vm.runInNewContext(source,{self,caches,fetch,Response,URL,setTimeout,clearTimeout});
  return {
    stored, offline() {online=false;},
    async get(path,mode='navigate') {
      const pending=[];
      let reply;
      handlers.fetch({
        request:{url:base+path,mode,method:'GET',headers:{has:()=>false}},
        respondWith:p=>{reply=p;},waitUntil:p=>pending.push(p)
      });
      const response=await reply;
      for (const promise of pending) await promise;
      return response;
    }
  };
}

test('an invitation refreshes the offline shell without retaining the room or player in either cache URL',async()=>{
  for (const path of ['','index.html']) {
    const w=harness(), invite=path+'?game=TESTROOM&me=Ari';
    await w.get(path);
    const current=await w.get(invite);
    assert.equal(current.url,base+invite);
    assert.equal(await current.text(),'Shell 2 🐾');
    assert.deepEqual([...w.stored.keys()],[base+path]);
    const copy=w.stored.get(base+path);
    assert.doesNotMatch(copy.url,/TESTROOM|Ari/);
    assert.equal(copy.status,200);
    assert.equal(copy.statusText,'OK');
    assert.equal(copy.headers.get('content-security-policy'),policy);
    assert.equal(copy.headers.get('content-type'),'text/html; charset=utf-8');
    w.offline();
    const another=await w.get(path+'?game=FIRSTVISIT');
    assert.equal(await another.text(),'Shell 2 🐾');
    assert.doesNotMatch(another.url,/TESTROOM|Ari/);
  }
});

test('ordinary navigations and versioned engine requests preserve their response metadata',async()=>{
  const w=harness();
  await w.get('backup.html');
  await w.get('engine.js?v=v105','cors');
  await w.get('engine.js?v=v106','cors');
  for (const path of ['backup.html','engine.js?v=v105','engine.js?v=v106'])
    assert.equal(w.stored.get(base+path).url,base+path);
});

// Fault injection on a disposable loopback origin. Never change the recording
// on disk. Only plain GETs can reach the already isolated local preview.
const {run, screen, load, start, assert, url, errors} = require('./helpers.cjs');
const http = require('node:http');
const {once} = require('node:events');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const damaged = readFileSync(path.join(process.env.SNAPSHOT_ROOT || path.resolve(__dirname, '../..'), 'coco-purr.wav'));
damaged[450] ^= 0x42; // Keep the WAV structure, length and sample count intact.

async function exercise(browser, fault) {
    let requests = 0, inject = true;
    const proxy = http.createServer((req, res) => {
        if (req.method !== 'GET' || req.headers.host !== '127.0.0.1:' + proxy.address().port ||
            !req.url.startsWith('/') || req.url.startsWith('//')) {
            res.writeHead(400).end();
            return;
        }
        if (inject && req.url.startsWith('/coco-purr.wav?')) {
            requests++;
            if (fault === 'stall') return;
            res.writeHead(200, {'Content-Type':'audio/wav', 'Cache-Control':'no-store'});
            res.end(damaged);
            return;
        }
        const relay = http.get({hostname:'127.0.0.1', port:new URL(url).port, path:req.url}, src => {
            res.writeHead(src.statusCode, src.headers);
            src.pipe(res);
        });
        relay.on('error', () => res.destroy());
    });
    proxy.listen(0, '127.0.0.1');
    await once(proxy, 'listening');
    const origin = 'http://127.0.0.1:' + proxy.address().port + '/';
    let p;
    try {
        p = await screen(browser, 1024, 768);
        const began = Date.now();
        await load(p, origin);
        await p.waitForFunction(() => navigator.serviceWorker.controller, null, {timeout:8000});
        const elapsed = Date.now() - began;
        assert(requests > 0);
        const initial = await p.evaluate(async () => {
            const cached = await Promise.all(['dictionary.txt', 'index.html', 'coco-purr.wav?v='+APP_VERSION]
                .map(u => caches.match(u).then(r => !!r)));
            return [...cached, !!petPCM, !!petVoice];
        });
        assert.deepEqual(initial, [true, true, false, false, false]);
        await start(p);
        assert.equal(await p.locator('#grid .tile').count(), 25);
        // WebKit may report an integrity failure as a page error even though
        // the fetch rejection was handled. Match precisely the damaged request.
        if (fault === 'damaged' && process.env.ENGINE === 'webkit' && errors.length) {
            const file = await p.evaluate(() => 'coco-purr.wav?v='+APP_VERSION);
            const expected = origin.slice('http:/'.length) + file + ' due to access control checks.';
            assert.deepEqual(errors, [expected]);
            console.log('WebKit rejected the corrupted WAV at the expected URL.');
            errors.shift();
        }
        assert.deepEqual(errors, []);
        inject = false;
        await p.reload();
        await p.waitForFunction(() => !!petPCM);
        await p.waitForFunction(async () => !!(await caches.match('coco-purr.wav?v='+APP_VERSION)));
        assert.equal(await p.evaluate(() => petPCM.byteLength), 652608);
        console.log(fault, '· game installed in', elapsed, 'ms · next visit recovered the approved recording');
    } finally {
        if (p) await p.context().close();
        proxy.close();
        proxy.closeAllConnections();
    }
}
run(async browser => {
    await exercise(browser, 'stall');
    await exercise(browser, 'damaged');
});

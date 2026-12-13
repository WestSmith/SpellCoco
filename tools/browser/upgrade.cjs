// A v107.5 service worker may serve its cached document after a navigation
// timeout, while later requests for scripts and styles succeed at the new host.
// Supply those replies with two loopback snapshots. No live service is involved.
const { run, assert, screen, load, start, staged, shot, url } = require('./helpers.cjs');
const previous = 'http://127.0.0.1:' + Number(process.env.LEGACY_PORT || 4578) + '/';
run(async browser => {
    for (const [label, fresh] of [
        ['all', /\.(css|js)$/],
        ['scripts', /\.js$/],
        ['comfort', /\/comfort\.js$/],
        ['place', /\/place\.js$/],
        ['styles', /\.css$/]
    ]) {
        const p = await screen(browser, 1396, 823, {serviceWorkers: 'block'});
        const errors = [], files = [];
        p.on('pageerror', e => errors.push(e.stack || e.message));
        await p.route(previous + '**', async route => {
            const req = new URL(route.request().url());
            if (!fresh.test(req.pathname)) return route.continue();
            const response = await p.request.get(new URL(req.pathname + req.search, url).href);
            assert.equal(response.status(), 200);
            files.push(req.pathname);
            await route.fulfill({response});
        });
        await load(p, previous);
        assert.equal(await p.evaluate(() => APP_VERSION), 'v107.5');
        assert(files.length, 'Expected a fresh asset');
        assert.deepEqual(errors, [], label + ' at startup ' + errors.join(' '));
        await p.click('#open-practice');
        await p.waitForSelector('#practice-grid .tile');
        assert.equal(await p.evaluate(() => [...document.querySelectorAll('.practice-measure')].some(el =>
            el.getClientRects().length && getComputedStyle(el).visibility === 'visible')), false);
        await p.keyboard.press('Escape');
        await p.click('#pet-home');
        await start(p);
        await staged(p);
        await p.click('#coco-lounge');
        await p.waitForTimeout(160);
        assert(await p.evaluate(() => {
            const title = document.querySelector('#zoomies-title');
            return title.clientWidth >= 120 && title.clientHeight <= parseFloat(getComputedStyle(title).lineHeight) * 2.1;
        }), 'The old Zoomies description must have room to read horizontally');
        await shot(p, 'cached-' + label);
        for (const id of [13,19,24]) await p.click('#grid .tile[data-id="' + id + '"]');
        assert.equal(await p.innerText('#word-display'), 'PAW');
        await p.click('#btn-submit');
        await p.waitForFunction(() => game.players[0].score > 0 && game.turnIndex === 1);
        await p.waitForTimeout(200);
        await p.locator('.player-card').first().click();
        await p.locator('#modal-history').waitFor();
        assert.match(await p.innerText('#modal-history'), /PAW/);
        await p.keyboard.press('Escape');
        await p.locator('#modal-history').waitFor({state:'hidden'});
        assert.deepEqual(errors, [], label + ' during play ' + errors.join(' '));
        console.log(label, files.length, 'fresh assets, started, played PAW and opened scorecard');
        await p.context().close();
    }
});

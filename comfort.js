// Browser settings. No changes to CONFIG, serialized boards or the relay.
const Comfort = (() => {
    const key = 'spellcoco.comfort.v1';
    const setup = 'spellcoco.settings';
    const system = window.matchMedia('(prefers-reduced-motion: reduce)');
    const prefs = { still: false, contrast: false, numbers: false, wide: true, speech: 1, volume: 50 };
    const el = id => document.getElementById(id);
    const reduced = () => system.matches || prefs.still;

    function refresh() {
        document.body.classList.toggle('still', reduced());
        document.body.classList.toggle('strong-ink', prefs.contrast);
        document.body.classList.toggle('number-path', prefs.numbers);
        document.body.classList.toggle('compact-play', !prefs.wide);
        el('btn-mute').setAttribute('aria-pressed', String(soundEnabled));
        el('btn-mute').classList.toggle('active', soundEnabled);
        el('sound-toggle').checked = el('comfort-sound').checked = soundEnabled;
        showVolume();
        el('comfort-contrast').checked = prefs.contrast;
        el('comfort-numbers').checked = prefs.numbers;
        el('comfort-wide').checked = prefs.wide;
        el('comfort-speech').value = prefs.speech;
        el('comfort-motion').checked = reduced();
        el('comfort-motion').disabled = system.matches;
        el('motion-origin').textContent = system.matches ? 'On in system settings' : 'Still board and paused replays';
        if (reduced() && REPLAY.playing) replayToggle();
    }
    const unsaved = new Set();
    const temporary = 'Couldn’t save all settings. Changes may be lost on reload.';
    function report(name, saved) {
        if (saved) unsaved.delete(name); else unsaved.add(name);
        el('comfort-status').textContent = unsaved.size ? temporary : '';
        if (name === 'cloudAssist') el('cloud-setup-status').textContent = saved ? '' : temporary;
    }
    // Keep an unreadable record available for recovery. A preference edit
    // changes one field, even if this tab's copy of the others is stale.
    function read(k) {
        try {
            const data = JSON.parse(localStorage.getItem(k) ?? '{}');
            if (data && typeof data === 'object' && !Array.isArray(data)) return data;
        } catch {}
        return null;
    }
    function write(k, name, value) {
        const data = read(k);
        report(name, !!data && lsSet(k, {...data, [name]:value}));
    }
    function preference(name, value) {
        prefs[name] = value;
        write(key, name, value);
        refresh();
    }
    function cloud(on, edit = true) {
        el('cfg-cloud-assist').checked = el('comfort-cloud').checked = on;
        if (edit) write(setup, 'cloudAssist', on);
        game?.cloudPreferenceChanged(on);
    }
    function sound(on, edit = true) {
        soundEnabled = on;
        if (!on && typeof stopRecordedPurr === 'function') stopRecordedPurr();
        refresh();
        if (edit && on) initAudio(); else updateAudioPrompt();
        if (edit) write(setup, 'sound', on);
    }
    // Apply device choices only. Never import another tab's players or
    // rules into the current game, or write back while handling storage.
    function syncDevice(data) {
        if (typeof data?.sound === 'boolean' && !unsaved.has('sound') && data.sound !== soundEnabled)
            sound(data.sound, false);
        if (typeof data?.cloudAssist === 'boolean' && !unsaved.has('cloudAssist') &&
            data.cloudAssist !== el('cfg-cloud-assist').checked) cloud(data.cloudAssist, false);
    }
    function syncDisplay() {
        const data = read(key) || {};
        for (const k of ['still','contrast','numbers','wide'])
            if (!unsaved.has(k) && typeof data[k] === 'boolean') prefs[k] = data[k];
        if (!unsaved.has('speech') && [1, 1.75, 3].includes(data.speech)) prefs.speech = data.speech;
        if (!unsaved.has('volume') && Number.isFinite(data.volume) && data.volume >= 0 && data.volume <= 100)
            prefs.volume = data.volume;
        refresh();
    }
    function sync() {
        syncDevice(read(setup));
        syncDisplay();
    }
    function saveSetup() {
        const data = read(setup);
        if (!data) return false;
        syncDevice(data);
        const saved = lsSet(setup, {...data, ...currentSettings()});
        if (saved) for (const name of ['sound','cloudAssist']) if (unsaved.has(name)) report(name, true);
        return saved;
    }
    // A network callback can win the race with a queued storage event.
    // Check the stored opt-out before sending or accepting a cloud result.
    function cloudAllowed() {
        if (!unsaved.has('cloudAssist') && read(setup)?.cloudAssist === false &&
            el('cfg-cloud-assist').checked) cloud(false, false);
        return el('cfg-cloud-assist').checked;
    }
    function showVolume() {
        soundVolume = prefs.volume / 100;
        // A timed-out navigation can pair an older cached document with
        // this newer script. That page has the original tone generator.
        if (typeof updateRecordedPurr === 'function') updateRecordedPurr();
        el('volume-slider').value = el('comfort-volume').value = prefs.volume;
        el('volume-percent').textContent = prefs.volume + '%';
        for (const id of ['volume-slider', 'comfort-volume'])
            el(id).setAttribute('aria-valuetext', prefs.volume + '%');
    }
    function volume(v) {
        preference('volume', Math.max(0, Math.min(100, Number(v) || 0)));
    }
    function init() {
        for (const [id, k] of [['motion','still'], ['contrast','contrast'], ['numbers','numbers'], ['wide','wide']]) {
            const checkbox = el('comfort-' + id);
            checkbox.onchange = () => preference(k, checkbox.checked);
        }
        el('comfort-speech').onchange = e => preference('speech', Number(e.target.value));
        el('comfort-sound').onchange = e => sound(e.target.checked);
        el('comfort-cloud').checked = el('cfg-cloud-assist').checked;
        el('comfort-cloud').onchange = el('cfg-cloud-assist').onchange = e => cloud(e.target.checked);
        el('settings-body').addEventListener('focusin', e => {
            // A mouse press can focus before release. Scrolling then would
            // move the checkbox out from under the pointer and lose the click.
            if (!e.target.matches(':focus-visible')) return;
            const available = Math.min(el('settings-body').clientHeight, el('modal-comfort').clientHeight) - 32;
            // Include the explanation when it fits. In very short windows
            // keep the control itself in view, even if the label is taller.
            for (const group of [e.target.closest('section'), e.target.closest('label')]) {
                if (!group || group.offsetHeight > available) continue;
                group.scrollIntoView({block:'nearest',inline:'nearest'});
                break;
            }
        });
        system.addEventListener?.('change', refresh);
        window.addEventListener('storage', e => {
            if (e.key === setup) {
                const data = read(setup);
                // A saved opt-out supersedes a temporary opt-in. An unsaved
                // opt-out stays off even if another tab saves unrelated rules.
                if (data?.cloudAssist === false && unsaved.has('cloudAssist')) report('cloudAssist', true);
                syncDevice(data);
                // Even if a second change already turned checks on again,
                // a request that predates the opt-out must stay cancelled.
                if (game?.cloudPending) {
                    let incoming;
                    try { incoming = JSON.parse(e.newValue); } catch { return; }
                    if (incoming?.cloudAssist === false) game.cloudPreferenceChanged(false);
                }
            } else if (e.key === key) syncDisplay();
        });
        window.addEventListener('pageshow', sync);
        document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
        sync();
    }
    return { init, sound, volume, reduced, saveSetup, cloudAllowed, speech: () => prefs.speech };
})();

// All modal surfaces, including nested history → definition and online prompts,
// share one focus stack. Observe class changes so relay-initiated changes also
// go through it. Existing Swap and Replay shortcuts remain in their own handlers.
function setupDialogs() {
    const app = document.getElementById('app');
    const dialogs = [...document.querySelectorAll('.modal')];
    if (!dialogs.length) return;
    const exits = {
        'modal-room': () => RoomTools.close(),
        'modal-history': closeHistoryModal,
        'modal-define': () => { DEF_PENDING = null; document.getElementById('modal-define').classList.add('hidden'); },
        'modal-wordreq': () => answerWordRequest(false),
        'modal-dict-confirm': () => closeDictConfirm(false),
        'modal-shuffle-confirm': closeShuffleConfirm,
        'modal-zoomies-confirm': closeZoomiesConfirm,
        'modal-comfort': () => document.getElementById('modal-comfort').classList.add('hidden')
    };
    // A collapsed details element can retain layout boxes for its children.
    // Only its summary can take focus, even when those boxes are non-empty.
    const visible = e => !!e?.getClientRects().length && !e.disabled &&
        !e.closest('[inert],details:not([open]) > :not(summary)');
    const stops = d => [...d.querySelectorAll('a[href],button,input,select,textarea,summary,[tabindex]')]
        .filter(e => e.tabIndex >= 0 && visible(e));
    // WebKit doesn't focus a pointer-activated button by default. Remember
    // the actual control before its click handler opens or closes a dialog.
    document.addEventListener('click', e => {
        const control=e.target?.closest?.('button,[role=button]');
        if (control && control!==document.activeElement && !control.matches('.tile') &&
            !control.closest('[inert]') && !control.disabled) control.focus({preventScroll:true});
    },true);
    let top = null;
    const openers = new Map();
    function sync() {
        const previous = top, opener = document.activeElement;
        const shown = dialogs.filter(d => !d.classList.contains('hidden'));
        top = shown.sort((a,b) => Number(getComputedStyle(a).zIndex) - Number(getComputedStyle(b).zIndex)).at(-1) || null;
        app.inert = !!top;
        for (const d of dialogs) d.inert = d !== top;
        if (top === previous) return;
        const back = openers.get(previous);
        const closing = previous && !shown.includes(previous);
        for (const d of dialogs) if (!shown.includes(d)) openers.delete(d);
        if (closing && back !== document.body && visible(back) && (!top || top.contains(back))) { back.focus(); return; }
        if (!top) {
            if (game && !game.over) {
                const card = back?.dataset?.seat;
                const target = card && app.querySelector('.player-card[data-seat="'+card+'"]');
                if (target) target.focus(); else game.focusTile(game._gridFocus || 0);
            }
            return;
        }
        if (!openers.has(top)) openers.set(top, opener);
        if (!top.contains(document.activeElement)) {
            const first = top.querySelector('[data-initial-focus]');
            const target = visible(first) ? first : (top.id === 'modal-start' || top.id === 'modal-gameover')
                ? top.querySelector('h1') : stops(top)[0];
            (target || top).focus({preventScroll:true});
            if (!closing) {
                top.querySelector('.modal-content').scrollTop = 0;
                if (top.id === 'modal-comfort') document.getElementById('settings-body').scrollTop = 0;
            }
        }
    }
    const observer = new MutationObserver(sync);
    for (const d of dialogs) {
        d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.tabIndex = -1;
        const heading = d.querySelector('h1,h2,h3');
        if (heading) {
            heading.id ||= d.id + '-title';
            heading.tabIndex = -1;
            d.setAttribute('aria-labelledby', heading.id);
        }
        observer.observe(d, {attributes:true, attributeFilter:['class']});
    }
    document.addEventListener('keydown', e => {
        if (!top || e.defaultPrevented) return;
        if (e.key === 'Escape') {
            const close = exits[top.id] || top.querySelector('[data-close]')?.onclick;
            if (close) { e.preventDefault(); close.call(top, e); }
            return;
        }
        if (e.key !== 'Tab') return;
        const list = stops(top);
        if (!list.length) { e.preventDefault(); top.focus(); return; }
        const active = document.activeElement;
        const i = list.indexOf(active);
        // A shortcut confirmation or a rejoin update focuses a message so
        // Enter cannot trigger an unintended action. Continue from there,
        // skipping any occupied seats, instead of jumping back to Home.
        if(i<0 && (active.id==='shortcut-title'||active.id==='join-status')){
            const after=list.findIndex(item=>active.compareDocumentPosition(item)&Node.DOCUMENT_POSITION_FOLLOWING);
            const slot=after<0?list.length:after;
            e.preventDefault();
            list[(slot+(e.shiftKey?-1:0)+list.length)%list.length].focus();
            return;
        }
        // Safari can skip buttons during native Tab navigation. A modal
        // always follows its own visible controls in document order.
        e.preventDefault();
        const next=i<0?(e.shiftKey?list.length-1:0):(i+(e.shiftKey?-1:1)+list.length)%list.length;
        list[next].focus();
    });
    sync();
}

// Browser settings. No changes to CONFIG, serialized boards or the relay.
const Comfort = (() => {
    const key = 'spellcoco.comfort.v1';
    const system = window.matchMedia('(prefers-reduced-motion: reduce)');
    const prefs = { still: false, contrast: false, numbers: false, speech: 1, volume: 50 };
    const el = id => document.getElementById(id);
    const reduced = () => system.matches || prefs.still;

    function refresh() {
        document.body.classList.toggle('still', reduced());
        document.body.classList.toggle('strong-ink', prefs.contrast);
        document.body.classList.toggle('number-path', prefs.numbers);
        el('btn-mute').setAttribute('aria-pressed', String(soundEnabled));
        el('btn-mute').classList.toggle('active', soundEnabled);
        el('sound-toggle').checked = el('comfort-sound').checked = soundEnabled;
        showVolume();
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
    function save() { report(key, lsSet(key, prefs)); }
    // Change just this preference. The open board may have been set up by
    // a friend, and their rules must not replace this browser’s saved game.
    function deviceSetting(name, value) {
        let cfg;
        try { cfg = JSON.parse(localStorage.getItem('spellcoco.settings') ?? '{}'); }
        catch { return report(name, false); }
        if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) return report(name, false);
        report(name, lsSet('spellcoco.settings', {...cfg, [name]:value}));
    }
    function cloud(on) {
        el('cfg-cloud-assist').checked = el('comfort-cloud').checked = on;
        deviceSetting('cloudAssist', on);
        game?.cloudPreferenceChanged(on);
    }
    function sound(on) {
        soundEnabled = on;
        refresh();
        if (on) initAudio(); else updateAudioPrompt();
        deviceSetting('sound', on);
    }
    function showVolume() {
        soundVolume = prefs.volume / 100;
        el('volume-slider').value = el('comfort-volume').value = prefs.volume;
        el('volume-percent').textContent = prefs.volume + '%';
        for (const id of ['volume-slider', 'comfort-volume'])
            el(id).setAttribute('aria-valuetext', prefs.volume + '%');
    }
    function volume(v) {
        prefs.volume = Math.max(0, Math.min(100, Number(v) || 0));
        showVolume();
        save();
    }
    function init() {
        const data = lsGet(key, null) || {};
        for (const k of ['still','contrast','numbers']) prefs[k] = data[k] === true;
        if ([1, 1.75, 3].includes(data.speech)) prefs.speech = data.speech;
        if (Number.isFinite(data.volume) && data.volume >= 0 && data.volume <= 100) prefs.volume = data.volume;
        for (const [id, k] of [['motion','still'], ['contrast','contrast'], ['numbers','numbers']]) {
            const checkbox = el('comfort-' + id);
            checkbox.checked = prefs[k];
            checkbox.onchange = () => { prefs[k] = checkbox.checked; refresh(); save(); };
        }
        el('comfort-speech').value = prefs.speech;
        el('comfort-speech').onchange = e => { prefs.speech = Number(e.target.value); save(); };
        el('comfort-sound').onchange = e => sound(e.target.checked);
        el('comfort-cloud').checked = el('cfg-cloud-assist').checked;
        el('comfort-cloud').onchange = el('cfg-cloud-assist').onchange = e => cloud(e.target.checked);
        el('settings-body').addEventListener('focusin', e => {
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
        refresh();
    }
    return { init, sound, volume, reduced, speech: () => prefs.speech };
})();

// All modal surfaces, including nested history → definition and online prompts,
// share one focus stack. Observe class changes so relay-initiated changes also
// go through it. Existing Swap and Replay shortcuts remain in their own handlers.
function setupDialogs() {
    const app = document.getElementById('app');
    const dialogs = [...document.querySelectorAll('.modal')];
    if (!dialogs.length) return;
    const exits = {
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
        // Saving a shortcut moves focus to its heading so a second Enter
        // cannot immediately remove it. Resume navigation at that heading.
        if(i<0 && active.id==='shortcut-title'){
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

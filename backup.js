// A backup page has no game, relay, analytics, push subscription or permission
// prompt. Preserve the source strings exactly, including older clients' fields.
// Only explicit confirmation in an empty browser may write them back.
const SpellCocoBackup = (() => {
    'use strict';
    const encode = s => new TextEncoder().encode(s);
    const header = encode('SpellCoco backup\n1\n');
    const maxBytes = 32 * 1024 * 1024, overhead = header.length + 16 + 12 + 16;
    const namespace = 'spellcoco.';
    const invalid = 'This backup is damaged or uses an unsupported format. Your games are unchanged.';
    const occupied = 'There’s already SpellCoco data here. Use an empty browser profile to restore. Keep your current games.';
    class Notice extends Error {}
    function requireValid(test, message = invalid) { if (!test) throw new Notice(message); }

    // "false" is written on first Home visit and "1" marks the old Zoomies
    // price migration. No saved setting, word, marker or game may be replaced.
    function fresh(entries) {
        return entries.every(([k,s]) =>
            k === namespace+'usual.v1' && s === 'false' || k === namespace+'zoom4' && s === '1');
    }
    const available=(store,entries)=>fresh(entries)&&store.getItem('spellcoco-device.history.v1')===null;
    function capture(store) {
        try {
            const rows = [];
            for (let i=0; i<store.length; i++) {
                const k = store.key(i);
                if (k?.startsWith(namespace)) rows.push([k,store.getItem(k)]);
            }
            return rows.sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0);
        } catch {
            throw new Notice('Browser storage is unavailable. Check your privacy settings, then open this page again.');
        }
    }
    const object = v => !!v && typeof v === 'object' && !Array.isArray(v);
    const count = n => Number.isSafeInteger(n) && n>=0;
    const seat = n => n===0 || n===1;
    const name = s => typeof s==='string' && s.length>0 && s.length<=64;
    const matches = (s,r) => typeof s==='string' && r.test(s);
    const room = s => matches(s,/^[A-Za-z0-9]{4,64}$/);
    const gameId = s => matches(s,/^[A-Za-z0-9]{4,24}$/);
    const pairId = s => matches(s,/^[a-f0-9]{32}$/);
    const players = ps => Array.isArray(ps) && ps.length===2 && ps.every(p=>name(p?.name) && count(p.score));
    const names = ns => Array.isArray(ns) && ns.length===2 && ns.every(name);
    const state = s => players(s?.players) && seat(s.turnIndex) && count(s.round) && s.round>=1
        && Array.isArray(s.tiles) && s.tiles.length===25 && s.tiles.every(t=>matches(t?.char,/^[A-Z]$/));
    const receipt = r => count(r?.q) && players(r.receipt?.players) && (r.receipt.id==null || gameId(r.receipt.id));
    const op = (m,kind) => m?.type==='__a' && m.op===kind && count(m.q) && state(m.state);
    const pair = p => pairId(p?.id) && ['online','solo','local'].includes(p.kind) && names(p.names)
        && Array.isArray(p.rows) && p.rows.every(r=>gameId(r?.id) && count(r.a) && count(r.b))
        && (p.kind!=='online' || seat(p.mine) && [p.secret,p.other].every(k=>matches(k,/^[a-f0-9]{64}$/)));
    const play = p => matches(p?.board,/^(?:[A-Z][.lLwW][.*]){25}$/) && count(p.score)
        && matches(p.word,/^[A-Z]{2,25}$/) && seat(p.by) && Array.isArray(p.ids) && p.ids.length===p.word.length
        && p.ids.every(i=>count(i) && i<25);
    function allowed(k,v) {
        switch (k) {
            case 'save': return object(v?.config) && state(v.state);
            case 'undo.v1': return matches(v,/^[a-z0-9]{24}$/);
            case 'stats': return object(v) && count(v.games) && object(v.wins);
            case 'settings': return object(v);
            case 'zoom4': return v===1;
            case 'push': return typeof v==='boolean';
            case 'comfort.v1': return object(v);
            case 'usual.v1': return v===false || ['local','host','solo'].includes(v?.mode) && object(v.cfg);
            case 'customWords': return Array.isArray(v) && v.every(w=>matches(w,/^[A-Z]{2,15}$/));
            case 'games': return object(v) && Object.entries(v).every(([code,g])=>room(code) && object(g));
            case 'favourites.v1': return Array.isArray(v) && v.every(d=>d?.v===1 && play(d.reply)
                && (d.first===null || play(d.first)) && Array.isArray(d.bonus) && d.bonus.length===26);
            case 'history.v1': return v?.v===1 && Array.isArray(v.pairs) && v.pairs.every(pair)
                && (v.baseline===null || object(v.baseline));
            case 'bindings.v1': return v?.v===1 && Array.isArray(v.matches)
                && (v.stopped===undefined || Array.isArray(v.stopped) && v.stopped.every(k=>matches(k,/^[A-Za-z0-9]{4,64}[/][A-Za-z0-9]{4,24}$/)))
                && v.matches.every(r=>gameId(r?.id)&&(r.auto===undefined||matches(r.auto,/^[a-f0-9]{16}$/))
                && seat(r.a) && pairId(r.pair) && names(r.names)
                && (['local','legacy'].includes(r.scope) || room(r.scope)));
        }
        if (/^gover\.[a-zA-Z0-9]{4,64}(?:\.(?:1|[a-zA-Z0-9]{4,24}))?$/.test(k))
            return v===1 || gameId(v);
        const [type,code,...extra] = k.split('.');
        if (extra.length || !room(code)) return false;
        switch (type) {
            case 'id': return name(v);
            case 'pending': return receipt(v) || op(v?.m,'move') && v.q===v.m.q;
            case 'start': return v?.code===code && op(v.m,'newgame') && v.q===v.m.q;
            case 'endings': return Array.isArray(v) && v.every(r=>receipt(r) || op(r,'move') && r.state.over);
        }
        return false;
    }
    // Fail closed on newer schemas and impossible values. Never use HTML
    // strings, object merging or property assignment on the decrypted data.
    function safe(v, depth=0) {
        if (depth>48) return false;
        if (typeof v==='string') return !/[<>\x00-\x08\x0b\x0c\x0e-\x1f]/.test(v);
        if (!v || typeof v!=='object') return typeof v!=='number' || Number.isFinite(v);
        if (Array.isArray(v)) return v.every(item=>safe(item,depth+1));
        return Object.keys(v).every(k=>!['__proto__','constructor','prototype'].includes(k)
            && safe(k,depth+1) && safe(v[k],depth+1));
    }
    function validate(entries) {
        requireValid(Array.isArray(entries) && entries.length>0 && entries.length<=50000);
        const seen = new Set(), values = new Map();
        for (const row of entries) {
            requireValid(Array.isArray(row) && row.length===2);
            const [key,raw] = row;
            requireValid(typeof key==='string' && key.startsWith(namespace) && !seen.has(key) && typeof raw==='string');
            seen.add(key);
            const suffix = key.slice(namespace.length);
            let value;
            try { value = JSON.parse(raw); } catch { throw new Notice(invalid); }
            requireValid(safe(value) && allowed(suffix,value));
            values.set(suffix,value);
        }
        requireValid(!fresh(entries),'There’s no saved progress in this file.');
        return values;
    }
    function summary(entries) {
        const data = validate(entries);
        const items = [], game = data.get('save')?.state;
        function add(n, label) { if (n) items.push(n+' '+label+(n===1?'':'s')); }
        if (game) items.push('Saved game in round '+game.round);
        add(data.get('favourites.v1')?.length,'favourite');
        add(data.get('customWords')?.length,'personal word');
        add(data.get('history.v1')?.pairs.reduce((total,p)=>total+p.rows.length,0),'album game');
        add(Object.keys(data.get('games') || {}).length,'online room');
        if (data.has('stats')) items.push('Records');
        if (data.has('settings') || data.has('comfort.v1')) items.push('Settings');
        return items.join(' · ') || 'Saved SpellCoco data';
    }

    // Version 1 has fixed parameters so a file cannot choose unbounded work.
    // Its only clear bytes are the format identifier, salt and nonce.
    async function key(password,salt) {
        requireValid(typeof password==='string' && [...password.trim()].length>=12,
            'Choose a password with at least 12 characters.');
        const secret = await crypto.subtle.importKey('raw',encode(password),'PBKDF2',false,['deriveKey']);
        return crypto.subtle.deriveKey({name:'PBKDF2',salt,hash:'SHA-256',iterations:600000},
            secret,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
    }
    const cipher = iv => ({name:'AES-GCM',iv,additionalData:header,tagLength:128});
    function checkSize(size) { requireValid(size>overhead && size<=maxBytes); }
    async function seal(entries,password,scope) {
        validate(entries);
        const plaintext = encode(JSON.stringify({format:1,created:Date.now(),scope,entries}));
        requireValid(plaintext.length+overhead<=maxBytes,'This backup is too large. Your games are unchanged.');
        const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
        const encrypted = await crypto.subtle.encrypt(cipher(iv),await key(password,salt),plaintext);
        const file = new Uint8Array(plaintext.length+overhead);
        file.set(header); file.set(salt,header.length); file.set(iv,header.length+16);
        file.set(new Uint8Array(encrypted),header.length+28);
        return file;
    }
    async function open(file,password,scope) {
        checkSize(file.length);
        requireValid(header.every((b,i)=>file[i]===b));
        const offset = header.length, salt = file.slice(offset,offset+16), iv = file.slice(offset+16,offset+28);
        const secret = await key(password,salt);
        let plain;
        try { plain = await crypto.subtle.decrypt(cipher(iv),secret,file.slice(offset+28)); }
        catch { throw new Notice('Check the password and make sure the file is complete. Nothing was restored.'); }
        let data;
        try { data = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(plain)); }
        catch { throw new Notice(invalid); }
        requireValid(data?.format===1 && count(data.created) && Number.isFinite(new Date(data.created).getTime()));
        requireValid(data.scope===scope,'Backups made in the local preview and the regular game stay separate.');
        validate(data.entries);
        return data;
    }

    // localStorage has no multi-key transaction. Take a second snapshot after
    // confirmation. On quota errors unwind just our writes, and never delete
    // a value another page has since changed.
    function restore(store,entries,before) {
        validate(entries);
        const start = capture(store);
        // A device-only authorization is never exported or inherited. This
        // also covers an otherwise empty profile with a leftover preference.
        requireValid(available(store,start)&&JSON.stringify(start)===JSON.stringify(before),occupied);
        const original = new Map(start), applied = [];
        try {
            for (const [k,v] of entries) {
                const old = original.get(k) ?? null;
                requireValid(store.getItem(k)===old);
                if (old===v) continue;
                store.setItem(k,v);
                applied.push([k,v,old]);
            }
            const expected = new Map([...start,...entries]), last = capture(store);
            requireValid(available(store,start)&&last.length===expected.size && last.every(([k,v])=>expected.get(k)===v));
        } catch {
            let clean = true;
            for (const [k,v,old] of applied.reverse()) {
                try {
                    if (store.getItem(k)!==v) { clean=false; continue; }
                    if (old===null) store.removeItem(k);
                    else store.setItem(k,old);
                    if (store.getItem(k)!==old) clean=false;
                } catch { clean=false; }
            }
            throw new Notice(clean
                ? 'Restore stopped. Check free space and close other SpellCoco tabs. No backup changes were kept.'
                : 'Restore was interrupted. Some data may remain. Keep the backup and try in another empty browser profile.');
        }
    }
    return {capture,fresh,available,summary,validate,checkSize,seal,open,restore,Notice,occupied};
})();

if (typeof module!=='undefined') module.exports = SpellCocoBackup;

if (typeof document!=='undefined') (() => {
    'use strict';
    const b = SpellCocoBackup, el = id => document.getElementById(id);
    const scope = ['127.0.0.1','localhost','[::1]'].includes(location.hostname) ? 'preview' : 'game';
    const status = message => { el('backup-status').textContent = message; };
    const error = message => { el('backup-error').textContent = message; };
    const text = (id,value) => { el(id).textContent = value; };
    const backupFields = ['backup-password','backup-confirm'];
    let store, url, inspected, busy = false, visit = 0;
    function clearDownload() {
        if (url) URL.revokeObjectURL(url);
        url = null;
        el('download-again').removeAttribute('href');
        el('download-again').hidden = true;
    }
    function forget() {
        inspected = null;
        for (const id of [...backupFields,'restore-password','backup-file']) {
            el(id).value = '';
            el(id).removeAttribute('aria-invalid');
            if (id!=='backup-file') el(id).type = 'password';
        }
        el('show-passwords').checked = el('show-restore-password').checked = false;
        text('restore-summary','');
        text('backup-date','');
        text('selected-file','');
        clearDownload();
    }
    function show(restore) {
        if (busy) return;
        forget();
        status(''); error('');
        el('show-export').setAttribute('aria-pressed',String(!restore));
        el('show-restore').setAttribute('aria-pressed',String(restore));
        el('export-pane').hidden = restore;
        el('restore-pane').hidden = !restore;
        el('restore-form').hidden = false;
        el('restore-preview').hidden = true;
        const local = b.capture(store), empty = b.fresh(local);
        text('restore-hint',b.available(store,local) ? 'Check the contents before you decide. Nothing changes until you confirm.'
            : 'You can check a file here. To protect your games, restore is available only in an empty browser profile.');
        el('backup-form').hidden = empty;
        if (empty) text('backup-summary','No saved games or settings yet. Play a game or save a preference first.');
        else try { text('backup-summary',b.summary(local)); }
        catch {
            text('backup-summary','Some data is unreadable or from a newer version. Keep this browser’s data intact and try the latest version.');
            el('backup-form').hidden = true;
        }
    }
    function invalid(id,message) {
        el(id).setAttribute('aria-invalid','true');
        el(id).focus();
        error(message);
    }
    function lock(value) {
        busy = value;
        for (const control of document.querySelectorAll('button,input')) control.disabled = value;
    }
    function report(e) {
        error(e instanceof b.Notice ? e.message : 'This browser couldn’t finish. Check storage and try again.');
    }
    async function run(message,retry,task) {
        if (busy) return;
        const page = visit;
        lock(true); error(''); status(message);
        try { await task(()=>page===visit); }
        catch (e) {
            if (page===visit) {
                lock(false);
                el(retry).focus();
                el(retry).select();
                status(''); report(e);
            }
        }
        finally { if (page===visit) lock(false); }
    }
    el('show-export').onclick = () => { if (el('export-pane').hidden) show(false); };
    el('show-restore').onclick = () => { if (el('restore-pane').hidden) show(true); };
    el('choose-again').onclick = () => { show(true); el('backup-file').focus(); };
    el('show-passwords').onchange = e => {
        for (const id of backupFields) el(id).type = e.target.checked ? 'text' : 'password';
    };
    el('show-restore-password').onchange = e => { el('restore-password').type = e.target.checked ? 'text':'password'; };
    el('backup-file').onchange = e => text('selected-file',e.target.files[0]?.name || '');
    for (const id of [...backupFields,'restore-password','backup-file']) {
        el(id).oninput = () => {
            el(id).removeAttribute('aria-invalid');
            error(''); status(''); clearDownload();
        };
    }
    el('backup-form').onsubmit = e => {
        e.preventDefault();
        const password = el('backup-password').value;
        if ([...password.trim()].length<12) return invalid('backup-password','Choose a password with at least 12 characters.');
        if (el('backup-confirm').value!==password) return invalid('backup-confirm','The passwords don’t match. Try typing the second one again.');
        run('Encrypting your backup…','backup-password',async active => {
            const entries = b.capture(store);
            const file = await b.seal(entries,password,scope);
            if (!active()) return;
            if (JSON.stringify(entries)!==JSON.stringify(b.capture(store)))
                throw new b.Notice('Your games changed during the backup. Close other SpellCoco tabs and try again.');
            forget();
            text('backup-summary',b.summary(entries));
            url = URL.createObjectURL(new Blob([file],{type:'application/octet-stream'}));
            const link = el('download-again');
            link.href = url;
            const now = new Date();
            const date = [now.getFullYear(),now.getMonth()+1,now.getDate()].map(n=>String(n).padStart(2,'0')).join('-');
            link.download = 'SpellCoco-'+date+'.spellcoco';
            link.hidden = false;
            status('Encrypted file ready. Check your downloads and keep the password separately.');
            link.focus();
            link.click();
        });
    };
    el('restore-form').onsubmit = e => {
        e.preventDefault();
        const file = el('backup-file').files[0], password = el('restore-password').value;
        if (!file) return invalid('backup-file','Choose your SpellCoco backup first.');
        if ([...password.trim()].length<12) return invalid('restore-password','Enter the full password you used to save this backup.');
        run('Checking your backup…','restore-password',async active => {
            b.checkSize(file.size);
            const data = await b.open(new Uint8Array(await file.arrayBuffer()),password,scope);
            if (!active()) return;
            forget(); status('');
            const before = b.capture(store), empty = b.available(store,before);
            text('backup-date',new Date(data.created).toLocaleString(undefined,{dateStyle:'long',timeStyle:'short'}));
            text('restore-summary',b.summary(data.entries));
            text('preview-hint',empty ? 'Close any other SpellCoco tabs. Restore these games and settings here?' : b.occupied);
            el('restore-confirm').hidden = !empty;
            if (empty) inspected = {before,entries:data.entries};
            el('restore-form').hidden = true;
            el('restore-preview').hidden = false;
            el('preview-title').focus();
        });
    };
    el('restore-confirm').onclick = () => {
        if (!inspected || busy) return;
        try {
            b.restore(store,inspected.entries,inspected.before);
            forget();
            el('actions').hidden = true;
            el('restore-done').hidden = false;
            el('done-title').focus();
        } catch (e) {
            inspected = null;
            el('restore-confirm').hidden = true;
            el('choose-again').focus();
            report(e);
        }
    };
    // A browser may keep the page alive in its Back/Forward cache.
    window.addEventListener('pagehide',()=>{ visit++; forget(); });
    window.addEventListener('pageshow',e=>{ if (e.persisted) location.reload(); });
    if (window.top!==window.self) {
        error('For privacy, open this page in its own tab.');
        return;
    }
    if (!window.isSecureContext || !window.crypto?.subtle) {
        error('Private backups need a secure connection and a browser with encryption support.');
        return;
    }
    try {
        store = window.localStorage;
        const local = b.capture(store);
        try { document.body.classList.toggle('strong',JSON.parse(store.getItem('spellcoco.comfort.v1'))?.contrast===true); }
        catch { /* show() explains unreadable data. */ }
        show(b.fresh(local));
        el('actions').hidden = false;
    } catch { error('Browser storage is unavailable. Check your privacy settings, then open this page again.'); }
})();

const {assert,screen,load,start,staged,shot,audit,run,errors}=require('./helpers.cjs');
const focus=p=>p.evaluate(()=>document.activeElement.id);
const active=p=>p.waitForFunction(()=>document.activeElement===document.querySelector('.preferences h2'));
const open=async(p,id)=>{
    const button=p.locator('#'+id);
    assert.equal(await button.getAttribute('aria-haspopup'),'dialog');
    assert.equal(await button.getAttribute('aria-controls'),'modal-comfort');
    assert.equal(await button.evaluate(e=>getComputedStyle(e).getPropertyValue('--icon')===getComputedStyle(e).getPropertyValue('--gear')),true);
    assert.equal(await p.getByRole('button',{name:'Settings',exact:true}).count(),1);
    await button.click();await active(p);
    assert(await p.getByRole('dialog',{name:'Settings',exact:true}).isVisible());
    assert.deepEqual(await p.locator('.preferences section:not(.hidden) h3').allTextContents(),['Accessibility','Sound','Dictionary']);
};
const close=async(p,id,escape=false)=>{
    if(escape)await p.keyboard.press('Escape');else await p.click('#settings-done');
    assert.equal(await focus(p),id);
};
const stored=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('spellcoco.settings')));
async function layout(b){
    const p=await screen(b,375,667,{isMobile:false,hasTouch:true});
    await load(p);
    await open(p,'home-comfort');
    assert(await p.isChecked('#comfort-cloud'));
    assert(await p.isDisabled('#comfort-motion'));
    if(process.env.AXE)await audit(p);
    const volume=p.locator('#comfort-volume');
    const bounds=await volume.boundingBox();
    assert(bounds.height>=44);
    await p.touchscreen.tap(bounds.x+.8*bounds.width,bounds.y+.5*bounds.height);
    assert(Number(await volume.inputValue())>70);
    await volume.focus();
    for(const [key,value] of [['Home','0'],['End','100'],['ArrowLeft','99']]){
        await p.keyboard.press(key);
        assert.equal(await p.inputValue('#volume-slider'),value);
        assert.equal(await p.textContent('#volume-percent'),value+'%');
    }
    if(b.browserType().name()==='chromium'){
        await p.emulateMedia({forcedColors:'active'});
        assert.notEqual(await volume.evaluate(e=>getComputedStyle(e).appearance),'none');
        await shot(p,'settings-system-colours');
        await p.emulateMedia({forcedColors:'none'});
    }
    await p.selectOption('#comfort-speech','3');
    for(const [width,height,scale] of [[375,667,100],[320,568,100],[1280,800,100],[390,844,200],[320,568,200],[600,320,200],[320,320,250],[384,180,150]]){
        const label=[width,height,scale].join('-');
        await p.setViewportSize({width,height});
        await p.evaluate(size=>{
            document.documentElement.style.fontSize=size+'%';
            let s=document.getElementById('enlarge');
            if(!s){s=document.createElement('style');s.id='enlarge';document.head.append(s)}
            s.textContent=size>100?'body *{font-weight:800!important;letter-spacing:.035em!important;line-height:1.4!important}':'';
        },scale);
        await p.evaluate(()=>document.fonts.ready);
        await p.keyboard.press('Escape');
        await open(p,'home-comfort');
        assert.equal(await p.evaluate(()=>document.getElementById('settings-body').scrollTop),0);
        await shot(p,'settings-'+label);
        const issues=await p.evaluate(()=>[...document.querySelectorAll('.preferences,.preferences *')].filter(e=>{
            if(!e.offsetWidth||getComputedStyle(e).display==='inline')return false;
            const r=e.getBoundingClientRect();
            return e.scrollWidth>e.clientWidth+2||r.left<0||r.right>innerWidth+1;
        }).map(e=>[e.id||e.tagName,e.clientWidth,e.scrollWidth]));
        assert.deepEqual(issues,[],label+' '+JSON.stringify(issues));
        if(height>=320){
            const done=await p.locator('#settings-done').boundingBox();
            assert(done.y>=0&&done.y+done.height<=height,label+' Done');
        }
        for(const name of ['contrast','numbers','wide','speech','sound','volume','cloud','done']){
            await p.keyboard.press('Tab');
            const id=name==='done'?'settings-done':'comfort-'+name;
            assert.equal(await focus(p),id,label);
            const location=await p.evaluate(()=>{
                const e=document.activeElement,r=e.getBoundingClientRect();
                return [r.top,r.bottom,e===document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)];
            });
            assert(location[0]>=0&&location[1]<=height&&location[2],label+' '+id+' '+JSON.stringify(location));
            if(name==='cloud')await shot(p,'words-'+label);
        }
        await p.keyboard.press('Tab');assert.equal(await focus(p),'comfort-contrast');
        await p.keyboard.press('Shift+Tab');assert.equal(await focus(p),'settings-done');
        if(width===320&&height===568&&scale===200&&process.env.AXE)await audit(p);
    }
    await close(p,'home-comfort',true);
    await p.context().close();
    console.log('Settings layout, visible focus and keyboard return passed at 8 sizes.');
}
async function preferences(b){
    const p=await screen(b,1280,800,{reducedMotion:'no-preference'});
    await load(p);
    await p.evaluate(()=>{
        lsSet('spellcoco.settings',{sound:false,cloudAssist:false,startGems:'6',untouched:'keep'});
    });
    await p.reload();await p.waitForFunction(()=>dictFileLoaded);
    await open(p,'home-comfort');
    assert(!await p.isChecked('#comfort-cloud'));
    assert(!await p.isChecked('#comfort-sound'));
    assert(!await p.isChecked('#comfort-motion'));
    assert(await p.isChecked('#comfort-wide'));
    await p.uncheck('#comfort-wide');
    assert(await p.evaluate(()=>document.body.classList.contains('compact-play')));
    await p.check('#comfort-motion');await p.check('#comfort-cloud');
    await p.focus('#comfort-volume');await p.keyboard.press('ArrowRight');
    assert.equal(await p.textContent('#volume-percent'),'51%');
    assert.equal(await p.getAttribute('#volume-slider','aria-valuetext'),'51%');
    await close(p,'home-comfort');
    assert.deepEqual(await stored(p),{sound:false,cloudAssist:true,startGems:'6',untouched:'keep'});
    await p.click('#open-setup');
    await p.click('#rules-words>summary');
    assert(await p.isChecked('#cfg-cloud-assist'));
    await p.click('#cfg-cloud-assist+.toggle-slider');
    await open(p,'start-comfort');
    assert(!await p.isChecked('#comfort-cloud'));
    await p.check('#comfort-sound');
    await close(p,'start-comfort',true);
    assert.deepEqual(await stored(p),{sound:true,cloudAssist:false,startGems:'6',untouched:'keep'});
    await p.reload();await p.waitForFunction(()=>dictFileLoaded);
    await open(p,'home-comfort');
    assert(!await p.isChecked('#comfort-cloud'));
    assert(await p.isChecked('#comfort-motion'));
    assert(!await p.isChecked('#comfort-wide'));
    assert(await p.evaluate(()=>document.body.classList.contains('compact-play')));
    await p.check('#comfort-wide');
    assert.equal(await p.inputValue('#comfort-volume'),'51');
    await p.evaluate(()=>{
        const original=Storage.prototype.setItem;
        Storage.prototype.setItem=function(k,v){
            if(k==='spellcoco.settings')throw Error('Simulated quota');
            return original.call(this,k,v);
        };
    });
    await p.check('#comfort-cloud');
    assert.match(await p.textContent('#comfort-status'),/Couldn’t save/);
    await p.check('#comfort-numbers');
    assert.match(await p.textContent('#comfort-status'),/Couldn’t save/);
    assert.equal((await stored(p)).cloudAssist,false);
    assert(await p.isChecked('#cfg-cloud-assist'));
    await p.context().close();
    console.log('Existing preferences, bidirectional sync, volume and storage failure passed.');
}
async function spelling(b){
    const p=await screen(b,1280,800);
    await load(p);await start(p);await staged(p);
    // TQ is adjacent and outside the local dictionary on this test board.
    for(const id of [0,5])await p.click('#grid .tile[data-id="'+id+'"]');
    const original=await p.evaluate(()=>{
        if(game.calculateCurrentScore().word!=='TQ'||isValidWord('TQ'))throw Error('bad fixture');
        window.lookups=[];
        fetchJson=(address)=>new Promise((resolve,reject)=>lookups.push({address,resolve,reject}));
        return game.serialize();
    });
    const select=async on=>{
        await open(p,'btn-comfort');
        await p.setChecked('#comfort-cloud',on);
        await close(p,'btn-comfort',true);
        assert.equal(await p.isEnabled('#btn-submit'),on);
        assert.deepEqual(await p.evaluate(()=>game.selection),[0,5]);
        assert.equal((await stored(p)).cloudAssist,on);
    };
    await select(false);
    await p.evaluate(()=>game.submitWord());
    assert.equal(await p.evaluate(()=>lookups.length),0);
    await select(true);
    await p.click('#btn-submit');
    assert(await p.evaluate(()=>game.cloudPending&&lookups.length===1));
    await select(false);await select(true);
    await p.evaluate(()=>lookups[0].reject(Error('late outage')));
    assert.equal(await p.evaluate(()=>lookups.length),1);
    await p.click('#btn-submit');await select(false);await select(true);
    await p.click('#btn-submit');
    await p.evaluate(()=>lookups[1].resolve({en:[{language:'English',partOfSpeech:'noun'}]}));
    assert(await p.evaluate(()=>game.cloudPending&&!isValidWord('TQ')&&lookups.length===3));
    assert.deepEqual(await p.evaluate(()=>game.serialize()),original);
    await p.evaluate(()=>lookups[2].reject(Error('mock primary unavailable')));
    await p.waitForFunction(()=>lookups.length===4);
    await p.evaluate(()=>lookups[3].resolve([{meanings:[]}]));
    await p.waitForFunction(()=>game.turns.length===1);
    assert.deepEqual(await p.evaluate(()=>[game.turns[0].steps.at(-1).word,isValidWord('TQ')]),['TQ',true]);
    await p.context().close();
    console.log('Active selection, delayed answers, opt-out, and one resubmission via the stub dictionary passed.');
}
async function tabs(browser){
    const board=await screen(browser,1280,800,{reducedMotion:'no-preference'});
    const home=await board.context().newPage();
    home.on('pageerror',e=>errors.push(e.message));
    await load(board);await load(home);
    await board.bringToFront();await start(board);await staged(board);
    for(const id of [0,5])await board.click('#grid .tile[data-id="'+id+'"]');
    const before=await board.evaluate(()=>{
        window.lookups=[];
        fetchJson=()=>new Promise((resolve,reject)=>lookups.push({resolve,reject}));
        return [game.serialize(),CONFIG,localStorage.getItem('spellcoco.save')];
    });
    await board.click('#btn-submit');
    assert(await board.evaluate(()=>game.cloudPending&&lookups.length===1));
    await home.bringToFront();await open(home,'home-comfort');
    await home.uncheck('#comfort-cloud');await home.uncheck('#comfort-sound');
    await home.check('#comfort-contrast');await home.selectOption('#comfort-speech','3');
    await home.press('#comfort-volume','End');
    await board.bringToFront();
    await board.waitForFunction(()=>!game.cloudPending&&!soundEnabled&&Comfort.speech()===3&&soundVolume===1);
    await board.evaluate(()=>lookups[0].reject(Error('simulated outage')));
    assert(await board.isDisabled('#btn-submit'));
    assert.equal(await board.evaluate(()=>lookups.length),1);
    assert.deepEqual(await board.evaluate(()=>[game.serialize(),CONFIG,localStorage.getItem('spellcoco.save')]),before);
    await open(board,'btn-comfort');
    for(const id of ['comfort-cloud','cfg-cloud-assist','comfort-sound','sound-toggle'])assert(!await board.isChecked('#'+id));
    assert(await board.isChecked('#comfort-contrast'));
    assert.equal(await board.textContent('#volume-percent'),'100%');
    await board.check('#comfort-numbers');await close(board,'btn-comfort');
    await board.evaluate(()=>saveSettings());
    assert.equal((await stored(board)).cloudAssist,false);
    await home.bringToFront();await home.waitForFunction(()=>document.getElementById('comfort-numbers').checked);
    await home.check('#comfort-cloud');await close(home,'home-comfort');
    await board.bringToFront();
    await board.waitForFunction(()=>!document.getElementById('btn-submit').disabled);
    assert.deepEqual(await board.evaluate(()=>[game.selection,game.turns.length,lookups.length]),[[0,5],0,1]);
    await board.context().close();
    console.log('Two tabs shared Settings and cancelled the pending lookup without changing the active game.');
}
run(async b=>{await layout(b);await preferences(b);await spelling(b);await tabs(b)});

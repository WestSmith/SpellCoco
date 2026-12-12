// A real offline launch on a disposable loopback origin. Stop the process
// before the navigation so WebKit still dispatches its service worker.
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');

module.exports = async function withTemporaryPreview(check) {
    const dir=mkdtempSync(path.join(tmpdir(),'spellcoco-offline-'));
    const args=[path.resolve(__dirname,'../preview.mjs'),'--port','0','--data',dir];
    if(process.env.SNAPSHOT_ROOT) args.push('--root',path.resolve(process.env.SNAPSHOT_ROOT));
    const child=spawn(process.execPath,args);
    const exited=once(child,'exit');
    async function stop() {
        if (child.exitCode===null && child.signalCode===null) child.kill('SIGTERM');
        await exited;
    }
    let log='';
    child.stderr.on('data',chunk=>{log+=chunk;});
    try {
        for await (const chunk of child.stdout) {
            log+=chunk;
            const match=log.match(/Game: (http:\/\/127\.0\.0\.1:\d+\/)/);
            if (match) return await check(match[1],stop);
        }
        throw Error('Preview failed to start. '+log);
    } finally {
        await stop();
        rmSync(dir,{recursive:true,force:true});
    }
};

// Render the existing Coco drawing at the four install sizes.
// Usage (with the same Playwright installation as the browser checks):
// node tools/browser/build-icons.cjs [source directory] [output directory]
const { chromium } = require('playwright');
const { readFileSync, writeFileSync, mkdirSync } = require('node:fs');
const { resolve, join } = require('node:path');
const { crc32, deflateSync } = require('node:zlib');
const root = resolve(process.argv[2] || join(__dirname, '../..'));
const out = resolve(process.argv[3] || root);
const portrait = readFileSync(join(root, 'coco-mark.svg'), 'utf8')
    .replace(/^<svg\b[^>]*>/, '').replace(/<\/svg>\s*$/, '');

function icon(nativeMask, maskable) {
    // The full square goes to the OS for masking. No second inset icon.
    // Max distance from the centre of the portrait (including ear tips,
    // whiskers and stroke) is less than 73 in the mark's 120-unit space.
    const scale = maskable ? 2.70 : 3.16;
    const frame = nativeMask ? '' : 'x="4" y="4" rx="112" stroke="url(#rim)" stroke-width="8"';
    const width = nativeMask ? 512 : 504;
    const star = (x,y,r,fill) => `<path transform="translate(${x} ${y}) scale(${r/12})"
        fill="${fill}" d="M0 -12Q1.8 -1.8 12 0Q1.8 1.8 0 12Q-1.8 1.8 -12 0Q-1.8 -1.8 0 -12Z"/>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
      <defs>
        <linearGradient id="night" x1="0" y1="0" x2="0" y2="1">
          <stop stop-color="#2b1d56"/><stop offset=".60" stop-color="#1a1549"/><stop offset="1" stop-color="#111338"/>
        </linearGradient>
        <linearGradient id="rim" x1="0" y1="0" x2="0" y2="1">
          <stop stop-color="#ff63aa"/><stop offset=".47" stop-color="#b37fe9"/><stop offset="1" stop-color="#6789ff"/>
        </linearGradient>
      </defs>
      <rect width="${width}" height="${width}" ${frame} fill="url(#night)"/>
      <g transform="translate(256 256) scale(${scale}) translate(-60 -60)"
         fill="none" stroke-linecap="round" stroke-linejoin="round">
        ${star(3,59,7.2,'#ff73b4')}
        ${star(119,48,7.5,'#ffd082')}
        <circle cx="40" cy="10" r="1.9" fill="#ff8bc4"/>
        <circle cx="79" cy="5" r="2.3" fill="#89aaff"/>
        <circle cx="12" cy="106" r="1.9" fill="#ffcc78"/>
        <circle cx="106" cy="105" r="2.2" fill="#c291fb"/>
        ${portrait}
      </g>
    </svg>`;
}

// Lossless RGBA, no indexed palette or image library. The long flat runs
// of the mark are smaller unfiltered than in the browser's default PNG.
function png(size, rgba) {
    function uint(n) { const b=Buffer.alloc(4); b.writeUInt32BE(n); return b; }
    function chunk(name, bytes) {
        const payload=Buffer.concat([Buffer.from(name),bytes]);
        return Buffer.concat([uint(bytes.length),payload,uint(crc32(payload))]);
    }
    const pitch = size * 4;
    if (rgba.length !== pitch * size) throw new Error('Incomplete icon pixels');
    const rows = Buffer.alloc((pitch + 1) * size);
    for (let i=0; i<size; i++) rgba.copy(rows, i*(pitch+1)+1, i*pitch, (i+1)*pitch);
    return Buffer.concat([
        Buffer.from('89504e470d0a1a0a', 'hex'),
        chunk('IHDR', Buffer.concat([uint(size),uint(size),Buffer.from([8,6,0,0,0])])),
        chunk('IDAT', deflateSync(rows,{level:9})),
        chunk('IEND', Buffer.alloc(0))
    ]);
}

async function render() {
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage();
        await page.route('**/*', route => route.abort());
        await page.setContent('<!doctype html><meta charset="utf-8"><title>SpellCoco icon renderer</title>');
        mkdirSync(out,{recursive:true});
        for (const [name, size, nativeMask=false, maskable=false] of [
            ['apple-touch-icon-180',180,true], ['icon-192',192], ['icon-512',512],
            ['icon-512-maskable',512,true,true]
        ]) {
            const rgba = await page.evaluate(async ({svg, size}) => {
                const img = new Image();
                img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
                await img.decode();
                const source = document.createElement('canvas');
                source.width = source.height = size * 4;
                source.getContext('2d').drawImage(img,0,0,source.width,source.height);
                const target = document.createElement('canvas');
                target.width = target.height = size;
                const ctx = target.getContext('2d');
                ctx.imageSmoothingQuality = 'high';
                ctx.drawImage(source,0,0,size,size);
                const data = ctx.getImageData(0,0,size,size).data;
                let raw = '';
                for (let i=0; i<data.length; i+=32768)
                    raw += String.fromCharCode(...data.subarray(i,i+32768));
                return btoa(raw);
            },{svg:icon(nativeMask,maskable), size});
            const bytes = png(size, Buffer.from(rgba,'base64'));
            writeFileSync(join(out,name+'.png'),bytes);
            console.log(name, size, bytes.length);
        }
    } finally {
        await browser.close();
    }
}
render().catch(err => { console.error(err); process.exitCode=1; });

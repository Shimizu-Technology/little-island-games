/**
 * How soon a 3D game answers a swipe, tap or key, in drawn frames. It plays the exported web app in a real
 * browser with the clock frozen, so a slow or busy computer can't change the answer.
 *
 *   npm run export:web
 *   node scripts/verify-game/latency.mjs [game[:input] ...]      (none: every check below)
 *
 * Playwright isn't one of the app's dependencies: install it globally, or point PLAYWRIGHT at its folder. CHROME
 * picks a browser other than Playwright's own. DIST is the export to play, and SHOTS a folder for pictures.
 *
 * It covers the app's own work, from the input event to the frame that shows it. It can't see the touch screen,
 * React Native's gesture handling on a phone or the display's own delay: those need a real device.
 */
import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, resolve } from 'node:path';
import { FRAME_LIMIT, response } from './compare.mjs';

const SIZE = { width: 390, height: 844 }, STEP = 16;
/** Longest wait for a page, sheet or board to load, in ms: long, because a busy computer loads slowly. */
const LOAD = 90_000;
/** Frames before anything is played, kept before and after the input, and how many a round may start early or late. */
const WARM = 15, BEFORE = 12, AFTER = 10, SLACK = 8, TRIES = 3;
/**
 * `start` is played first, then `settle` frames pass: where the round waits for a move, or, in Canoe Cargo, to land
 * the square first bundle, which looks the same turned. The wait is short on purpose: Crab Crossing's camera starts to
 * drift after 1.2 s without an input, and any touch stops it, which would pass for an answer. `off` marks a game
 * whose level 1 still plays in 2D: it has nothing to measure. Take it away when the game's 3D switch goes on.
 */
const CHECKS = {
  'lagoon-run': { inputs: ['left', 'right', 'up', 'down', 'key:ArrowLeft'] },
  'crab-crossing': { inputs: ['tap', 'up', 'left', 'right', 'key:ArrowUp'] },
  'rail-parade': { start: 'up', settle: 20, inputs: ['left', 'right', 'key:ArrowRight'] },
  'canoe-cargo': { start: 'down', settle: 40, inputs: ['tap', 'left', 'right', 'down', 'key:ArrowLeft'] },
  'palm-patrol': { inputs: ['left', 'right', 'key:ArrowLeft'] },
  'beach-ball': { off: true, inputs: ['left', 'right', 'key:ArrowLeft'] },
  'fruit-bat-flight': { off: true, start: 'tap', settle: 5, inputs: ['tap', 'key:Space'] },
};
const SWIPE = { tap: [0, 0], left: [-90, 0], right: [90, 0], up: [0, -90], down: [0, 90] };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.ttf': 'font/ttf', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };

function playwright() {
  const require = createRequire(import.meta.url);
  const places = [process.env.PLAYWRIGHT && resolve(process.env.PLAYWRIGHT), 'playwright'].filter(Boolean);
  try { places.push(join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(), 'playwright')); } catch { /* No global folder to look in. */ }
  for (const place of places) try { return require(place); } catch { /* Try the next place. */ }
  throw new Error('Playwright not found. Run `npm i -g playwright`, or set PLAYWRIGHT to its folder.');
}

/** Opens the export without a server: the browser's requests are answered from the folder. */
async function openApp(browser, dist) {
  const context = await browser.newContext({ viewport: SIZE, serviceWorkers: 'block' });
  await context.route('http://app.test/**', route => {
    let file = join(dist, decodeURIComponent(new URL(route.request().url()).pathname));
    if (!existsSync(file) || statSync(file).isDirectory()) file = join(dist, 'index.html');
    return route.fulfill({ status: 200, body: readFileSync(file), contentType: TYPES[extname(file)] ?? 'application/octet-stream' });
  });
  return context.newPage();
}

async function give(page, input) {
  if (input.startsWith('key:')) { await page.keyboard.down(input.slice(4)); return; }
  const [dx, dy] = SWIPE[input], x = SIZE.width / 2, y = SIZE.height * 2 / 3;
  await page.mouse.move(x, y); await page.mouse.down();
  if (dx || dy) await page.mouse.move(x + dx, y + dy, { steps: 4 });
  await page.mouse.up();
}

/** The 3D picture: the biggest canvas on the page that was asked for WebGL. A 2D game's canvas doesn't count. */
const has3D = page => page.evaluate(() => window.verify3D().length > 0);
/** Every third point of the 3D picture, in grey, as it was last drawn. */
const picture = page => page.evaluate(() => {
  const gl = window.verify3D()[0]?.gl;
  if (!gl) throw new Error('the 3D picture has gone');
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, p = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, p);
  let s = '';
  for (let y = 0; y < h; y += 3) for (let x = 0; x < w; x += 3) { const i = (y * w + x) * 4; s += String.fromCharCode((p[i] * 3 + p[i + 1] * 6 + p[i + 2]) / 10 | 0); }
  return btoa(s);
}).then(s => new Uint8Array(Buffer.from(s, 'base64')));

const tick = async (page, frames) => { for (let i = 0; i < frames; i++) await page.clock.runFor(STEP); };
/**
 * Plays level 1 up to its first moving frames, lets `skip` pass, then keeps `count` frames, giving `input` after
 * `before` of them. Null when no 3D picture came.
 */
async function play(browser, dist, { game, start, settle = 0, off }, { input, skip = 0, before = 0, count, shot }) {
  const page = await openApp(browser, dist);
  try {
    await page.clock.install({ time: new Date('2026-01-05T10:00:00') });
    await page.addInitScript(() => {
      let s = 12345;
      Math.random = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
      // Keep each drawn frame readable after the browser has shown it, and remember which canvases are 3D.
      const get = HTMLCanvasElement.prototype.getContext, made = new Map();
      HTMLCanvasElement.prototype.getContext = function (type, options) {
        if (!/webgl/.test(type)) return get.call(this, type, options);
        const gl = get.call(this, type, { ...options, preserveDrawingBuffer: true });
        if (gl) made.set(this, gl);
        return gl;
      };
      window.verify3D = () => [...made].filter(([c]) => c.isConnected).map(([c, gl]) => ({ gl, size: c.width * c.height })).sort((a, b) => b.size - a.size);
    });
    await page.goto(`http://app.test/arcade?game=${game}`);
    await page.getByRole('button', { name: /level 1,/i }).first().click({ timeout: LOAD });
    const go = page.getByRole('button', { name: /Show me & play|Let’s play/ }).first();
    const lesson = /Show me/.test(await go.innerText({ timeout: LOAD })), ready = page.getByRole('button', { name: /I’m ready/ }).first();
    await go.click({ timeout: LOAD });
    if (lesson) await ready.waitFor({ timeout: LOAD });
    // From here time moves only when told to.
    await page.clock.pauseAt(new Date('2026-01-05T10:20:00'));
    if (lesson) {
      await ready.click({ timeout: LOAD });
      // The lesson has a 3D picture of its own, so the sheet must be gone before the board's is looked for.
      for (let t = 0; await ready.count(); t += 100) { if (t > LOAD) throw new Error(`${game}: the Show me sheet didn’t close`); await page.waitForTimeout(100); await tick(page, 1); }
    }
    // The round's own time starts with its picture, so however long that takes to load, every round is the same age.
    for (let t = 0; !await has3D(page); t += 100) { if (t > (off ? 10_000 : LOAD)) return null; await page.waitForTimeout(100); await tick(page, 1); }
    await page.waitForTimeout(1500);
    await tick(page, WARM);
    if (start) { await give(page, start); await tick(page, settle); }
    await tick(page, skip);
    const frames = [];
    for (let i = 0; i < count; i++) {
      if (input && i === before) await give(page, input);
      await tick(page, 1);
      frames.push(await picture(page));
    }
    if (shot) await page.screenshot({ path: shot });
    return frames;
  } finally { await page.context().close(); }
}

/** Reads `game` or `game:input`, and refuses anything it doesn't know before a browser opens. */
function read(arg) {
  const at = arg.indexOf(':'), game = at < 0 ? arg : arg.slice(0, at), input = at < 0 ? null : arg.slice(at + 1);
  if (!Object.hasOwn(CHECKS, game)) throw new Error(`Unknown game "${game}". Known: ${Object.keys(CHECKS).join(', ')}`);
  if (input !== null && !Object.hasOwn(SWIPE, input) && !/^key:./.test(input)) throw new Error(`Unknown input "${input}". Known: ${Object.keys(SWIPE).join(', ')}, key:<name>`);
  return { game, ...CHECKS[game], inputs: input === null ? CHECKS[game].inputs : [input] };
}

const asked = process.argv.slice(2), wanted = (asked.length ? asked : Object.keys(CHECKS)).map(read);
const dist = resolve(process.env.DIST || 'dist'), shots = process.env.SHOTS;
if (!existsSync(join(dist, 'index.html'))) throw new Error(`No web export at ${dist}. Run \`npm run export:web\` first.`);
const { chromium } = playwright();
if (shots) mkdirSync(shots, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--enable-webgl', '--ignore-gpu-blocklist'] });
let failed = 0, measured = 0;
const fail = text => { failed++; console.log(`FAIL ${text}`); };
try {
  for (const check of wanted) {
    const { game, inputs, off } = check, shot = n => shots && join(shots, `${game}-${n.replaceAll(/[^a-zA-Z0-9]/g, '-')}.png`);
    const untouched = await play(browser, dist, check, { count: BEFORE + AFTER + SLACK * 2, shot: shot('untouched') });
    if (!untouched) {
      // Passed over quietly only where 2D is expected and the game wasn't asked for by name.
      if (off && !asked.length) console.log(`skip ${game}: level 1 is still 2D, so nothing was measured`);
      else fail(`${game}: no 3D picture came, so nothing was measured`);
      continue;
    }
    for (const input of inputs) {
      // Frames that match before the input prove the two rounds are the same one. If loading broke that, play it again.
      let r = { aligned: false, first: null, shares: [] };
      for (let i = 0; i < TRIES && !r.aligned; i++) {
        const run = await play(browser, dist, check, { input, skip: SLACK, before: BEFORE, count: BEFORE + AFTER, shot: shot(input) });
        if (run) r = response(untouched, run.slice(0, BEFORE), run.slice(BEFORE));
      }
      const shares = ` (changed ${r.shares.map(s => (s * 100).toFixed(2)).join(' ')} %)`;
      if (!r.aligned) { fail(`${game} ${input}: couldn't line up the rounds in ${TRIES} tries, so nothing was measured`); continue; }
      measured++;
      if (r.first === null) fail(`${game} ${input}: nothing changed in ${AFTER} frames${shares}`);
      else if (r.first > FRAME_LIMIT) fail(`${game} ${input}: frame ${r.first}${shares}`);
      else console.log(`ok   ${game} ${input}: frame ${r.first}${shares}`);
    }
  }
} finally { await browser.close(); }
console.log(`${measured} measured, ${failed} failed`);
process.exitCode = failed || !measured ? 1 : 0;

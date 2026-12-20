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
/**
 * `start` is played first: where the round waits for a move, or, in Canoe Cargo, to land the square first bundle,
 * which looks the same turned. A game whose level 1 still plays in 2D has no 3D picture to measure and is skipped.
 */
const CHECKS = {
  'lagoon-run': { inputs: ['left', 'right', 'up', 'down', 'key:ArrowLeft'] },
  'crab-crossing': { inputs: ['tap', 'up', 'left', 'right', 'key:ArrowUp'] },
  'rail-parade': { start: 'up', inputs: ['left', 'right', 'key:ArrowRight'] },
  'canoe-cargo': { start: 'down', inputs: ['tap', 'left', 'right', 'down', 'key:ArrowLeft'] },
  'palm-patrol': { inputs: ['left', 'right', 'key:ArrowLeft'] },
  'beach-ball': { inputs: ['left', 'right', 'key:ArrowLeft'] },
  'fruit-bat-flight': { start: 'tap', inputs: ['tap', 'key:Space'] },
};
const SWIPE = { tap: [0, 0], left: [-90, 0], right: [90, 0], up: [0, -90], down: [0, 90] };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.ttf': 'font/ttf', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };

function playwright() {
  const require = createRequire(import.meta.url);
  const places = [process.env.PLAYWRIGHT, 'playwright'].filter(Boolean);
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

class No3D extends Error {}
/** Every third point of the biggest canvas, in grey, as it was last drawn. */
const picture = page => page.evaluate(() => {
  const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0];
  const gl = c && (c.getContext('webgl2') || c.getContext('webgl'));
  if (!gl) throw new Error('the 3D picture has gone');
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, p = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, p);
  let s = '';
  for (let y = 0; y < h; y += 3) for (let x = 0; x < w; x += 3) { const i = (y * w + x) * 4; s += String.fromCharCode((p[i] * 3 + p[i + 1] * 6 + p[i + 2]) / 10 | 0); }
  return btoa(s);
}).then(s => new Uint8Array(Buffer.from(s, 'base64')));

/** Plays level 1 up to the first moving frames, lets `skip` pass, then keeps `count` frames, giving `input` after `before` of them. */
async function play(browser, dist, game, { start, input, skip = 0, before = 0, count, shot }) {
  const page = await openApp(browser, dist);
  try {
    await page.clock.install({ time: new Date('2026-01-05T10:00:00') });
    await page.addInitScript(() => {
      let s = 12345;
      Math.random = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
      // Keep each drawn frame readable after the browser has shown it.
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, options) { return get.call(this, type, /webgl/.test(type) ? { ...options, preserveDrawingBuffer: true } : options); };
    });
    await page.goto(`http://app.test/arcade?game=${game}`);
    await page.getByRole('button', { name: /level 1,/i }).first().click({ timeout: 60_000 });
    await page.getByRole('button', { name: /Show me & play|Let’s play/ }).first().click({ timeout: 60_000 });
    const ready = page.getByRole('button', { name: /I’m ready/ });
    await page.waitForTimeout(2500);
    // From here time moves only when told to. The first steps leave real time for the board to load.
    await page.clock.pauseAt(new Date('2026-01-05T10:20:00'));
    if (await ready.count()) await ready.first().click();
    for (let i = 0; i < 40; i++) { await page.waitForTimeout(i < 10 ? 300 : 20); await page.clock.runFor(STEP * 3); }
    if (!await page.locator('canvas').count()) throw new No3D();
    if (start) { await give(page, start); for (let i = 0; i < 40; i++) await page.clock.runFor(STEP); }
    for (let i = 0; i < skip; i++) await page.clock.runFor(STEP);
    const frames = [];
    for (let i = 0; i < count; i++) {
      if (input && i === before) await give(page, input);
      await page.clock.runFor(STEP);
      frames.push(await picture(page));
    }
    if (shot) await page.screenshot({ path: shot });
    return frames;
  } finally { await page.context().close(); }
}

const asked = process.argv.slice(2), dist = resolve(process.env.DIST || 'dist'), shots = process.env.SHOTS;
if (!existsSync(join(dist, 'index.html'))) throw new Error(`No web export at ${dist}. Run \`npm run export:web\` first.`);
if (shots) mkdirSync(shots, { recursive: true });
const wanted = (asked.length ? asked : Object.keys(CHECKS)).map(a => {
  const [game, ...rest] = a.split(':'), input = rest.join(':');
  if (!CHECKS[game]) throw new Error(`Unknown game ${game}. Known: ${Object.keys(CHECKS).join(', ')}`);
  if (input && !input.startsWith('key:') && !SWIPE[input]) throw new Error(`Unknown input ${input}. Known: ${Object.keys(SWIPE).join(', ')}, key:<name>`);
  return { game, inputs: input ? [input] : CHECKS[game].inputs };
});
const browser = await playwright().chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--enable-webgl', '--ignore-gpu-blocklist'] });
let failed = 0;
/** Frames kept before and after the input, and how many frames early or late a round may start and still be lined up. */
const BEFORE = 15, AFTER = 10, SLACK = 20, TRIES = 3;
try {
  for (const { game, inputs } of wanted) {
    const { start } = CHECKS[game], shot = n => shots && join(shots, `${game}-${n.replace(':', '-')}.png`);
    let untouched;
    try { untouched = await play(browser, dist, game, { start, count: BEFORE + AFTER + SLACK * 2, shot: shot('untouched') }); } catch (e) {
      if (!(e instanceof No3D)) throw e;
      // Skipped quietly only in a full run: asked for by name, not being measured is a failure.
      if (asked.length) failed++;
      console.log(`skip ${game}: level 1 doesn’t play in 3D in this export`);
      continue;
    }
    for (const input of inputs) {
      // Frames that match before the input prove the two rounds are the same one. If a slow load broke that, play it again.
      let r = { aligned: false, first: null, shares: [] };
      for (let i = 0; i < TRIES && !r.aligned; i++) {
        const run = await play(browser, dist, game, { start, input, skip: SLACK, before: BEFORE, count: BEFORE + AFTER, shot: shot(input) });
        r = response(untouched, run.slice(0, BEFORE), run.slice(BEFORE));
      }
      const ok = r.first !== null && r.first <= FRAME_LIMIT;
      if (!ok) failed++;
      const answer = !r.aligned ? `couldn’t line up the rounds in ${TRIES} tries, so nothing was measured` : r.first === null ? `nothing changed in ${AFTER} frames` : `frame ${r.first}`;
      console.log(`${ok ? 'ok  ' : 'FAIL'} ${game} ${input}: ${answer}${r.shares.length ? ` (changed ${r.shares.map(s => (s * 100).toFixed(2)).join(' ')} %)` : ''}`);
    }
  }
} finally { await browser.close(); }
process.exitCode = failed ? 1 : 0;

/* global __dirname */
// Execute the production Babel output, including live Draw2D closures and Sprite worklets.
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const assert = require('node:assert/strict');
const babel = require('@babel/core');
const root = path.resolve(__dirname, '..');
const transform = (source, file) => babel.transformSync(source, {
  filename: file, configFile: false, babelrc: false,
  plugins: ['react-native-worklets/plugin', ['@babel/plugin-transform-typescript', { isTSX: file.endsWith('.tsx'), allExtensions: true }], '@babel/plugin-transform-react-jsx', '@babel/plugin-transform-modules-commonjs'],
}).code;
const compile = (module, file) => module._compile(transform(fs.readFileSync(file, 'utf8'), file), file);
require.extensions['.ts'] = compile; require.extensions['.tsx'] = compile;
const native = new WeakSet(), visited = new WeakSet();
const host = value => { native.add(value); return value; };
const resources = [], alphas = [], cleanups = [], derived = [];
let worklets = 0, modifications = 0, fontLookups = 0, colors = 0;
function audit(value, label) {
  if (!value || !['object', 'function'].includes(typeof value) || visited.has(value) || native.has(value)) return;
  visited.add(value);
  if (typeof value === 'function') {
    assert.ok(value.__workletHash, `JS-only callable captured by ${label}`);
    worklets++; audit(value.__closure, `${label}.__closure`);
  } else for (const [name, child] of Object.entries(value)) audit(child, `${label}.${name}`);
}
function resource(kind, methods = {}) {
  const record = { kind, disposed: false }; resources.push(record);
  return host({ ...methods, dispose() { assert.ok(!record.disposed, `double dispose: ${kind}`); record.disposed = true; } });
}
const noop = () => {};
let failDraw = false;
const canvas = host(new Proxy({}, { get: (_, key) => key === 'drawRect' ? host(() => { if (failDraw) throw new Error('draw failed'); }) : host(noop) }));
const sprite = host({ width: host(() => 48), height: host(() => 32) });
const skia = host({
  Paint: host(() => resource('paint', { setAntiAlias: noop, setShader: noop, setColor: noop, setAlphaf: a => alphas.push(a), setStyle: noop, setStrokeWidth: noop })),
  PathBuilder: host({ Make: host(() => resource('builder', { moveTo: noop, lineTo: noop, close: noop, detach: () => resource('path') })) }),
  Font: host(face => { assert.ok(face); return resource('font', { setSize: noop, measureText: () => ({ width: 24 }) }); }),
  FontMgr: host({ System: host(() => { fontLookups++; return resource('manager', { matchFamilyStyle: () => resource('typeface') }); }) }),
  PictureRecorder: host(() => resource('recorder', { beginRecording: () => canvas, finishRecordingAsPicture: () => host({ picture: true }) })),
  Color: host(() => { colors++; return [0, 0, 0, 1]; }), XYWHRect: host((x, y, width, height) => ({ x, y, width, height })),
  RRectXY: host((rect, rx, ry) => ({ rect, rx, ry })), Shader: host({ MakeLinearGradient: host(() => resource('shader')) }),
});
const originalLoad = Module._load;
Module._load = function (id, parent, isMain) {
  if (id === 'react') {
    const react = originalLoad.call(this, id, parent, isMain);
    return { ...react,
      createElement: (type, props, ...children) => typeof type === 'function' ? type(props) : react.createElement(type, props, ...children),
      useEffect: fn => { const cleanup = fn(); if (cleanup) cleanups.push(cleanup); },
    };
  }
  if (id === 'react-native-reanimated') return {
    useSharedValue: value => host({ value, modify(fn) { modifications++; audit(fn, 'images.modify'); this.value = fn(this.value); } }),
    useFrameCallback: fn => { audit(fn, 'useFrameCallback'); fn({ timestamp: 16 }); return host({ setActive: noop }); },
    useDerivedValue: fn => { audit(fn, 'useDerivedValue'); derived.push(fn); return host({ value: fn() }); },
  };
  if (id === '@shopify/react-native-skia') return { Canvas: 'Canvas', Picture: 'Picture', useImage: () => sprite, Skia: skia, ClipOp: { Intersect: 1 }, PaintStyle: { Stroke: 1, Fill: 0 }, TileMode: { Clamp: 0 } };
  return originalLoad.call(this, id, parent, isMain);
};
for (const file of ['draw2d', 'particles', 'motion', 'skiaDraw2D.native']) audit(require(path.join(root, `src/gamekit/${file}.ts`)), file);
const { createSkiaDraw2D } = require(path.join(root, 'src/gamekit/skiaDraw2D.native.ts'));
// These methods execute inside the factory's runtime, never as separately cloned worklets.
assert.ok(!createSkiaDraw2D.__initData.code.includes('new global.Error'), 'per-frame nested worklet stack allocation');
const ctx = createSkiaDraw2D(canvas, { bat: sprite });
assert.ok(Object.values(ctx).every(method => !method.__workletHash), 'inner methods must not allocate worklet factories');
const beforeColors = colors;
ctx.save(); ctx.alpha(.25); ctx.fillRect(0, 0, 20, 10, 'red');
ctx.drawImage('bat', 0, 0, 48, 32, .5); ctx.restore(); ctx.fillRect(0, 0, 20, 10, 'red');
assert.deepEqual(alphas, [.25, .25, .125, 1], 'production opacity must share live lexical state');
assert.equal(colors - beforeColors, 3, 'parse each ink color once');
alphas.length = 0;
const { createParticlePool, drawParticles } = require(path.join(root, 'src/gamekit/particles.ts'));
const particles = createParticlePool(); particles.particles[0].life = .5; particles.particles[0].duration = 1;
drawParticles(ctx, particles); assert.deepEqual(alphas, [.5], 'production particle fade must reach paint alpha');
ctx.dispose();
const fixture = new Module(path.join(root, 'gamekit-audit-fixture.ts'));
fixture.filename = fixture.id;
fixture._compile(transform(`module.exports = function drawFrame(ctx, w, h) {
  'worklet';
  ctx.fillRect(0, 0, w, h, 'red'); ctx.fillText('20', 10, 20, 12, 'black');
  ctx.fillLinearRect(0, 0, 20, 20, 0, 0, 0, 20, ['red', 'blue']);
  ctx.fillPolygon([{x:0,y:0},{x:2,y:0},{x:1,y:2}], 'red'); ctx.drawImage('bat', 0, 0, 48, 32);
}`, fixture.filename), fixture.filename);
const { GameCanvas } = require(path.join(root, 'src/gamekit/GameCanvas.native.tsx'));
GameCanvas({ width: 390, height: 844, draw: fixture.exports, sprites: { bat: 1 } });
derived[0](); // Second recorded frame must reuse the runtime's font.
assert.equal(fontLookups, 1, 'CoreText enumeration must not repeat per frame');
failDraw = true; assert.throws(() => derived[0](), /draw failed/); failDraw = false;
for (const cleanup of cleanups.reverse()) cleanup();
assert.equal(modifications, 2, 'audit both Sprite images.modify callbacks');
assert.ok(resources.filter(r => r.kind !== 'font').every(r => r.disposed), 'all temporary Skia wrappers must be disposed on success and failure');
assert.equal(resources.filter(r => r.kind === 'font').length, 1, 'only the runtime font remains cached');
console.log(`${worklets} production worklets and complete callable closures passed; Sprite add/remove audited; opacity [0.25,0.25,0.125,1], zero nested Error factories, deterministic disposal and one runtime font verified.`);

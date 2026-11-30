/* global __dirname */
// Production transform + closure audit catches JS-only captures that plain TS tests cannot.
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const assert = require('node:assert/strict');
const babel = require('@babel/core');
const root = path.resolve(__dirname, '..');
const compile = (module, file) => {
  const result = babel.transformSync(fs.readFileSync(file, 'utf8'), {
    filename: file, configFile: false, babelrc: false,
    plugins: ['react-native-worklets/plugin', ['@babel/plugin-transform-typescript', { isTSX: file.endsWith('.tsx'), allExtensions: true }], '@babel/plugin-transform-react-jsx', '@babel/plugin-transform-modules-commonjs'],
  });
  module._compile(result.code, file);
};
require.extensions['.ts'] = compile;
require.extensions['.tsx'] = compile;
const native = new WeakSet();
const host = value => { native.add(value); return value; };
const paint = host({ setAntiAlias() {}, setShader() {}, setColor() {}, setAlphaf() {}, setStyle() {}, setStrokeWidth() {} });
const pathObject = host({ reset() {}, moveTo() {}, lineTo() {}, close() {} });
const font = host({ setSize() {}, measureText: () => ({ width: 24 }) });
const skia = host({
  Paint: host(() => paint), Path: host({ Make: host(() => pathObject) }), Font: host(face => { assert.ok(face); return font; }),
  FontMgr: host({ System: host(() => host({ matchFamilyStyle: host(() => host({})) })) }),
  PictureRecorder: host(() => host({ beginRecording: () => canvas, finishRecordingAsPicture: () => host({}) })),
  Color: host(() => [0, 0, 0, 1]), XYWHRect: host((x, y, width, height) => ({ x, y, width, height })),
  RRectXY: host((rect, rx, ry) => ({ rect, rx, ry })), Shader: host({ MakeLinearGradient: host(() => ({})) }),
});
const originalLoad = Module._load;
Module._load = function (id, parent, isMain) {
  if (id === 'react') return { ...originalLoad.call(this, id, parent, isMain), useEffect: fn => fn() };
  if (id === 'react-native-reanimated') return {
    useSharedValue: value => host({ value }),
    useFrameCallback: fn => { audit(fn, 'useFrameCallback'); fn({ timestamp: 16 }); return host({ setActive() {} }); },
    useDerivedValue: fn => { audit(fn, 'useDerivedValue'); return host({ value: fn() }); },
  };
  if (id === '@shopify/react-native-skia') return { Canvas: 'Canvas', Picture: 'Picture', useImage: () => null, Skia: skia, ClipOp: { Intersect: 1 }, PaintStyle: { Stroke: 1, Fill: 0 }, TileMode: { Clamp: 0 } };
  return originalLoad.call(this, id, parent, isMain);
};
const visited = new WeakSet();
let worklets = 0;
function audit(value, label) {
  if (!value || !['object', 'function'].includes(typeof value) || visited.has(value) || native.has(value)) return;
  visited.add(value);
  if (typeof value === 'function') {
    assert.ok(value.__workletHash, `JS-only callable captured by ${label}`);
    worklets++; audit(value.__closure, `${label}.__closure`);
  } else for (const [name, child] of Object.entries(value)) audit(child, `${label}.${name}`);
}
for (const file of ['draw2d', 'particles', 'motion', 'skiaDraw2D.native']) {
  const mod = require(path.join(root, `src/gamekit/${file}.ts`));
  audit(mod, file);
}
const canvas = host(new Proxy({}, { get: () => host(() => {}) }));
const { createSkiaDraw2D } = require(path.join(root, 'src/gamekit/skiaDraw2D.native.ts'));
const draw = createSkiaDraw2D(canvas, {});
audit(draw, 'Draw2D');
draw.save(); draw.alpha(.5); draw.fillRect(0, 0, 20, 10, 'red'); draw.restore();
const { createParticlePool, burst, stepParticles, drawParticles } = require(path.join(root, 'src/gamekit/particles.ts'));
const pool = createParticlePool(); burst(pool, 'sparkle', 10, 20); stepParticles(pool, 1 / 120); drawParticles(draw, pool);
const { GameCanvas } = require(path.join(root, 'src/gamekit/GameCanvas.native.tsx'));
// Reuse a compiled draw worklet as the callback; this one ignores its extra arguments.
GameCanvas({ width: 390, height: 844, draw: draw.save });
console.log(`${worklets} production gamekit worklets and their complete callable closures passed; native Skia host functions are explicit boundaries.`);

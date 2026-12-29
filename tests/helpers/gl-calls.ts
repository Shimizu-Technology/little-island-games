/**
 * A WebGL2 context that draws nothing and writes down every call three makes, for the tests of what a GL frame holds
 * (order p1.24). It answers as a working context does: shaders compile and link, and the getters give sensible values.
 *
 * On iOS, expo-gl queues each call for its GL thread. A call that must return a value (`BLOCKING`) sends the queue to
 * the GL thread there and then, and when the GL thread is behind, that send can show the frame as it stands: cleared to
 * the sky, with only what was drawn before the call (order p1.24, B1 and B2). So a frame must make no such call after its
 * clear, and none at all after the first frame.
 */
export const BLOCKING = new Set([
  'getProgramParameter', 'getShaderParameter', 'getProgramInfoLog', 'getShaderInfoLog', 'getActiveUniform', 'getActiveAttrib',
  'getUniformLocation', 'getAttribLocation', 'getUniformBlockIndex', 'getActiveUniformBlockParameter', 'getParameter', 'getError',
  'getExtension', 'getSupportedExtensions', 'getShaderPrecisionFormat', 'getContextAttributes', 'checkFramebufferStatus', 'isContextLost',
  'getActiveUniforms', 'getBufferParameter', 'getFramebufferAttachmentParameter', 'getRenderbufferParameter', 'getTexParameter', 'getIndexedParameter',
]);

export type GLCall = { name: string; args: unknown[] };

/** Each GL constant is a number of its own, given as three first reads it; the getters answer by its name. */
const NAMES = new Map<number, string>(), NUMBERS = new Map<string, number>();
const constant = (name: string) => { let n = NUMBERS.get(name); if (n === undefined) { n = 0x10000 + NUMBERS.size; NUMBERS.set(name, n); NAMES.set(n, name); } return n; };
const named = (n: number) => NAMES.get(n) ?? '';
const PARAMS: Record<string, unknown> = {
  VERSION: 'WebGL 2.0', SHADING_LANGUAGE_VERSION: 'WebGL GLSL ES 3.00', MAX_TEXTURE_IMAGE_UNITS: 16, MAX_VERTEX_TEXTURE_IMAGE_UNITS: 16,
  MAX_COMBINED_TEXTURE_IMAGE_UNITS: 32, MAX_TEXTURE_SIZE: 4096, MAX_CUBE_MAP_TEXTURE_SIZE: 4096, MAX_VERTEX_ATTRIBS: 16,
  MAX_VERTEX_UNIFORM_VECTORS: 1024, MAX_VARYING_VECTORS: 32, MAX_FRAGMENT_UNIFORM_VECTORS: 1024, MAX_SAMPLES: 4,
  MAX_VIEWPORT_DIMS: new Int32Array([4096, 4096]), MAX_3D_TEXTURE_SIZE: 2048, MAX_ARRAY_TEXTURE_LAYERS: 256,
  MAX_COLOR_ATTACHMENTS: 8, MAX_DRAW_BUFFERS: 8, MAX_UNIFORM_BUFFER_BINDINGS: 24,
  SCISSOR_BOX: new Int32Array([0, 0, 780, 1280]), VIEWPORT: new Int32Array([0, 0, 780, 1280]),
};

/** A context recording its calls into `calls`, sized w × h, with expo-gl's endFrameEXP. */
export function recordingGL(w = 780, h = 1280) {
  const calls: GLCall[] = [];
  let id = 0;
  const target: Record<string, unknown> = {
    drawingBufferWidth: w, drawingBufferHeight: h, contextId: 1, canvas: null,
    getParameter: (p: number) => PARAMS[named(p)] ?? 0,
    getExtension: () => null,
    getSupportedExtensions: () => [],
    getContextAttributes: () => ({ alpha: false, antialias: true, depth: true, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'default', failIfMajorPerformanceCaveat: false, xrCompatible: false }),
    getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
    getProgramParameter: (_p: unknown, q: number) => (named(q) === 'LINK_STATUS' || named(q) === 'DELETE_STATUS' ? true : 0),
    getShaderParameter: () => true,
    getProgramInfoLog: () => '', getShaderInfoLog: () => '',
    getActiveUniform: () => null, getActiveAttrib: () => null,
    getUniformLocation: () => ({}), getAttribLocation: () => -1,
    getError: () => 0, isContextLost: () => false,
    checkFramebufferStatus: () => constant('FRAMEBUFFER_COMPLETE'),
  };
  const gl = new Proxy(target, {
    get(t, key: string) {
      if (key === 'calls') return calls;
      if (key in t && typeof t[key] !== 'function') return t[key];
      const own = t[key] as ((...a: unknown[]) => unknown) | undefined;
      if (/^[A-Z0-9_]+$/.test(key)) return constant(key);
      return (...args: unknown[]) => {
        calls.push({ name: key, args });
        if (own) return own(...args);
        if (key.startsWith('create')) return { id: ++id };
        return undefined;
      };
    },
  });
  return gl as unknown as WebGL2RenderingContext & { endFrameEXP(): void; calls: GLCall[]; contextId: number };
}

/** The calls of each frame, cut at endFrameEXP. */
export function framesOf(calls: readonly GLCall[]): GLCall[][] {
  const out: GLCall[][] = [[]];
  for (const c of calls) { out.at(-1)!.push(c); if (c.name === 'endFrameEXP') out.push([]); }
  return out.filter(f => f.length);
}

/** The blocking calls a frame makes after its first clear: each one could show the frame part-drawn on iOS. */
export const blockingAfterClear = (frame: readonly GLCall[]) => {
  const clear = frame.findIndex(c => c.name === 'clear');
  return clear < 0 ? [] : frame.slice(clear + 1).filter(c => BLOCKING.has(c.name)).map(c => c.name);
};

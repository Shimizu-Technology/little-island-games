import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Guards the expo-gl patch (patches/README.md). Without its presentation log the frame meters quietly go back
// to JS timing, which can read 0.0% slow while the picture stands still. Without its drawn count GLStage
// quietly stops bounding the frames queued for the GL thread. Without its resize retry a turned iPad can keep a
// colour buffer at the size before the turn, so every 3D board draws squeezed until the next real size change.
// Without its single queued flush a slow GL thread (the Simulator) gets an ever longer queue of flushes, and the
// buffer resize queued behind them never runs during play.
const root = join(__dirname, '..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const TARGET = '57.0.5';
const PATCH = `patches/expo-gl+${TARGET}.patch`;
const ios = 'node_modules/expo-gl/ios', common = 'node_modules/expo-gl/common';
const between = (swift: string, start: string, end: string) => swift.slice(swift.indexOf(start), swift.indexOf(end, swift.indexOf(start)));

// The retry's own lines, as the patch adds them. Taking them out of the patch (the planted fault) fails the retry guards.
const RETRY = /if abs\(Double\(layerWidth\) - width\) > 1 \|\| abs\(Double\(layerHeight\) - height\) > 1 \{\s*let asked = newViewBuffersSize\s*DispatchQueue\.main\.async \{ \[weak self\] in\s*self\?\.settleViewBuffers\(asked: asked\)\s*\}\s*\}/;

describe('expo-gl presented-frame and drawn-frame patch', () => {
  it('targets the installed expo-gl version', () => {
    expect(JSON.parse(read('node_modules/expo-gl/package.json')).version, `patch targets expo-gl ${TARGET}; see patches/README.md`).toBe(TARGET);
  });
  it('counts a frame where the display link presents it, and opens the log before JS gets the context', () => {
    const view = read(`${ios}/GLView.swift`);
    expect(between(view, 'func drawGL()', '\n  }\n')).toMatch(/presentRenderbuffer[\s\S]*isRenderbufferPresented = true[\s\S]*PresentationLog\.shared\.presented\(glContext\.contextId, at: displayLink\.targetTimestamp\)/);
    expect(between(view, 'func maybeCallSurfaceCreated()', '\n  }\n')).toMatch(/loggedContextId = glContext\.contextId\s*PresentationLog\.shared\.open\(glContext\.contextId\)\s*onSurfaceCreate\?\(/);
    expect(between(view, 'func removeFromSuperview()', '\n  }\n')).toMatch(/PresentationLog\.shared\.close\(glContext\.contextId\)/);
  });
  it('closes the log again when the view is freed, so one opened after an early removal never stays behind', () => {
    const view = read(`${ios}/GLView.swift`), freed = between(view, '  deinit {', '\n  }\n');
    expect(freed).toMatch(/if let loggedContextId \{\s*PresentationLog\.shared\.close\(loggedContextId\)/);
    // `glContext` is lazy: touching it here would make a GL context for a view that never had one.
    expect(freed).not.toMatch(/glContext|eaglContext/);
    // The one open, so the saved ID covers every entry.
    expect(view.match(/PresentationLog\.shared\.open\(/g)).toHaveLength(1);
  });
  it('answers JS synchronously from the log alone', () => {
    const getter = between(read(`${ios}/ExpoGLModule.swift`), 'Function("getPresentedFrames")', '\n    }\n');
    expect(getter).toMatch(/^Function\("getPresentedFrames"\)[^\n]*\n\s*PresentationLog\.shared\.read\(contextId\)$/);
  });
  it('counts a frame on the GL thread, in the op after endFrameEXP marks the redraw, and nowhere else', () => {
    const draw = read(`${common}/EXWebGLMethodsDraw.cpp`), end = between(draw, 'NATIVE_METHOD(endFrameEXP)', 'return nullptr;');
    expect(end).toMatch(/ctx->addToNextBatch\(\[=\] \{ ctx->needsRedraw = true; \}\);\n(\s*\/\/[^\n]*\n)?\s*ctx->addToNextBatch\(\[=\] \{ ctx->framesDrawn\.fetch_add\(1, std::memory_order_relaxed\); \}\);\n\s*ctx->endNextBatch\(\);\n\s*ctx->flushOnGLThread\(\);/);
    const sources = ['EXGLNativeContext.h', 'EXGLContextManager.cpp', 'EXWebGLMethodsDraw.cpp', 'EXGLNativeApi.cpp', 'EXWebGLMethods.cpp', 'EXGLNativeContext.cpp'].map(f => read(`${common}/${f}`)).join('\n');
    expect(sources.match(/framesDrawn\.fetch_add|framesDrawn\+\+|framesDrawn \+=|framesDrawn =/g)).toEqual(['framesDrawn.fetch_add']);
    expect(read(`${common}/EXGLNativeContext.h`)).toMatch(/std::atomic<uint64_t> framesDrawn\{0\};/);
  });
  it('reads the count without waiting, and never through a context a destroy has freed', () => {
    const manager = read(`${common}/EXGLContextManager.cpp`), getter = between(manager, 'int64_t ContextGetFramesDrawn(', '\n}\n');
    // A shared lookup lock keeps the entry, a try-lock on the context never waits for a destroy, and `ctx` is read again under it.
    // A try-lock that fails is -2, busy, never -1: libc++'s try_lock_shared also fails while another thread is inside
    // lock_shared or unlock_shared, which the GL thread does on every flush, and -1 would switch the stage's check off.
    expect(getter).toMatch(/std::shared_lock lookup\(manager\.contextLookupMutex\);[\s\S]*std::shared_lock lock\(iter->second\.mutex, std::try_to_lock\);\s*if \(!lock\.owns_lock\(\)\) \{\s*return -2;\s*\}\s*if \(iter->second\.ctx == nullptr\) \{\s*return -1;[\s\S]*iter->second\.ctx->framesDrawn\.load\(/);
    expect(getter).not.toMatch(/ContextGet\(|getUniqueLockSafely|sleep|\.lock\(\)|lock_shared\(\)/);
    expect(between(read(`${common}/EXGLNativeApi.cpp`), 'long long EXGLContextGetFramesDrawn(', '\n}\n')).toMatch(/return ContextGetFramesDrawn\(exglCtxId\);$/);
    const swift = between(read(`${ios}/ExpoGLModule.swift`), 'Function("getFramesDrawn")', '\n    }\n');
    expect(swift).toMatch(/^Function\("getFramesDrawn"\) \{ \(contextId: UInt32\) -> Double\? in\n\s*let drawn = EXGLContextGetFramesDrawn\(contextId\)\n\s*return drawn == -1 \? nil : Double\(drawn\)$/);
  });
  it('asks for the size again when the colour buffer comes back another size than asked', () => {
    const view = read(`${ios}/GLView.swift`), resize = between(view, 'func resizeViewBuffersToWidth(', '\n  }\n');
    // Checked on the GL thread right after the read-back, before the MSAA and depth buffers copy the read-back size.
    expect(resize).toMatch(new RegExp(String.raw`GLenum\(GL_RENDERBUFFER_HEIGHT\),\s*&layerHeight\s*\)\s*(//[^\n]*\s*)*` + RETRY.source + String.raw`\s*// Set up MSAA`));
    expect(read(PATCH)).toMatch(new RegExp(RETRY.source.replace(/\\s\*/g, String.raw`\s*(?:\+\s*)?`)));
    // The retry resizes at the view's current size, as layoutSubviews does, after clearing the size that would skip it.
    const settle = between(view, 'func settleViewBuffers(asked: CGSize)', '\n  }\n');
    expect(settle).toMatch(/viewBuffersSize = \.zero\s*resizeViewBuffersToWidth\(width: contentScaleFactor \* frame\.size\.width, height: contentScaleFactor \* frame\.size\.height\)$/);
    // A removed view's context is destroyed, and a newer size has its own read-back.
    expect(settle).toMatch(/guard superview != nil, CGSizeEqualToSize\(viewBuffersSize, asked\) else \{\s*return/);
  });
  it('retries at most three times for one asked size, counting afresh only when a different size is asked for', () => {
    const view = read(`${ios}/GLView.swift`), settle = between(view, 'func settleViewBuffers(asked: CGSize)', '\n  }\n');
    expect(view).toMatch(/^  static let settleRetryLimit = 3$/m);
    expect(settle).toMatch(/guard settleRetries < GLView\.settleRetryLimit else \{\s*return\s*\}\s*settleRetries \+= 1\s*viewBuffersSize = \.zero\s*resizeViewBuffersToWidth\(/);
    // The count is reset in one place: where resizeViewBuffersToWidth takes a size other than the one being retried.
    // The retry itself asks for that same size, so it never resets its own count.
    expect(between(view, 'func resizeViewBuffersToWidth(', 'glContext.runAsync')).toMatch(/viewBuffersSize = newViewBuffersSize\s*(\/\/[^\n]*\s*)*if !CGSizeEqualToSize\(newViewBuffersSize, settleSize\) \{\s*settleSize = newViewBuffersSize\s*settleRetries = 0\s*\}/);
    expect(view.match(/settleRetries = |settleRetries \+= |settleRetries -= /g)).toEqual(['settleRetries = ', 'settleRetries += ']);
    expect(view.match(/settleSize = /g)).toEqual(['settleSize = ']);
    // Only the GL read-back asks for a retry; nothing else calls it, so nothing else can loop it.
    expect(view.match(/settleViewBuffers\(/g)).toHaveLength(2);
  });
  it('reads and writes the retry state and viewBuffersSize on the main thread only', () => {
    const view = read(`${ios}/GLView.swift`), resize = between(view, 'func resizeViewBuffersToWidth(', '\n  }\n');
    // Everything inside runAsync runs on the GL thread. The one hop back is DispatchQueue.main.async, and only it touches the retry.
    const onGL = resize.slice(resize.indexOf('glContext.runAsync')).replace(/^\s*\/\/.*$/gm, '').replace(/DispatchQueue\.main\.async \{ \[weak self\] in\s*self\?\.settleViewBuffers\(asked: asked\)\s*\}/, '');
    expect(onGL).not.toMatch(/viewBuffersSize|settleSize|settleRetries|settleViewBuffers/);
    expect(view.match(/DispatchQueue\.main\.async/g)).toHaveLength(1);
    expect(view.match(/self\?\.settleViewBuffers\(asked: asked\)/g)).toHaveLength(1);
    // viewBuffersSize is written before runAsync (main), in the main-thread retry, and nowhere else.
    expect(view.match(/viewBuffersSize = /g)).toHaveLength(2);
    expect(view).toMatch(/private var settleSize: CGSize = \.zero\n\s*private var settleRetries: Int = 0/);
  });
  it('keeps at most one flush queued on the GL queue, cleared as it starts, before it takes the backlog', () => {
    const context = read(`${ios}/EXGLContext.mm`), flush = between(context, '- (void)flush\n', '\n}\n');
    expect(flush).toMatch(/if \(_appIsBackgrounded\) \{\s*return;\s*\}\s*(\/\/[^\n]*\s*)*if \(_flushQueued\.exchange\(true\)\) \{\s*return;\s*\}\s*\[self runAsync:\^\{\s*(\/\/[^\n]*\s*)*self->_flushQueued\.store\(false\);\s*EXGLContextFlush\(self->_contextId\);/);
    // Set in one place and cleared in one place, so nothing else can leave it set and stop every flush.
    expect(context.match(/_flushQueued\.\w+\(/g)).toEqual(['_flushQueued.exchange(', '_flushQueued.store(']);
    expect(context).not.toMatch(/_flushQueued\s*=/);
    expect(context).toMatch(/@implementation EXGLContext\n\{\n(\s*\/\/[^\n]*\n)*\s*std::atomic<bool> _flushQueued;\n\}/);
    // The GL queue is never nil once made, so a set flag always has a flush coming to clear it.
    expect(context.match(/_glQueue = /g)).toEqual(['_glQueue = ']);
    // No lock, wait or dispatch of its own: the flag is the only addition.
    const added = read(PATCH).split(/^diff --git /m).find(f => f.startsWith(`a/${ios}/EXGLContext.mm`))!.split('\n').filter(l => l.startsWith('+') && !l.startsWith('+++') && !/^\+\s*\/\//.test(l)).join('\n');
    expect(added).toMatch(/_flushQueued\.exchange\(true\)/);
    expect(added).not.toMatch(/lock|wait|dispatch|sync|semaphore|EAGLContext|glFinish|glFlush|runAsync|sleep/i);
  });
  it('only adds lines, in the files it names, with no GL context, fence, wait or queue of its own', () => {
    const patch = read(PATCH);
    expect([...patch.matchAll(/^diff --git a\/(\S+)/gm)].map(m => m[1])).toEqual([
      ...['EXGLContextManager.cpp', 'EXGLContextManager.h', 'EXGLNativeApi.cpp', 'EXGLNativeApi.h', 'EXGLNativeContext.h', 'EXWebGLMethodsDraw.cpp'].map(f => `${common}/${f}`),
      `${ios}/EXGLContext.mm`,
      ...['ExpoGLModule', 'GLView', 'PresentationLog'].map(f => `${ios}/${f}.swift`),
    ]);
    expect(patch).not.toMatch(/^-(?!-- )/m);
    const added = patch.split('\n').filter(l => l.startsWith('+') && !/^\+\s*\/\//.test(l)).join('\n');
    // The resize retry's one hop back to the main queue is the only dispatch, and only in GLView.swift.
    const glView = patch.split(/^diff --git /m).find(f => f.startsWith(`a/${ios}/GLView.swift`)) ?? '';
    expect(glView.split('\n').filter(l => l.startsWith('+') && l.includes('Dispatch'))).toEqual(['+        DispatchQueue.main.async { [weak self] in']);
    expect(added.replace('DispatchQueue.main.async { [weak self] in', '')).not.toMatch(/EAGLContext|glFence|glClientWait|glWait|glFinish|glFlush|runAsync|Dispatch|\.sync|\.async|\.wait|Semaphore|renderbufferStorage/);
    // The C++ side adds no lock that waits for GL work (only the shared lookup lock, which GL work never holds
    // uniquely), and no sleep, flush or blocking batch.
    const cpp = patch.split(/^diff --git /m).filter(f => f.includes(`a/${common}/`)).join('\n').split('\n').filter(l => l.startsWith('+') && !/^\+\s*\/\//.test(l)).join('\n');
    expect(cpp).toMatch(/framesDrawn/);
    expect(cpp).not.toMatch(/\.lock\(\)|lock_shared\(\)|getUniqueLockSafely|sleep_for|addBlocking|future|flushOnGLThread|flush\(/);
  });
});

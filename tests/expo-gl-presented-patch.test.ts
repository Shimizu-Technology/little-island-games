import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Guards the expo-gl presented-frame patch (patches/README.md). Without it the frame meters quietly go back
// to JS timing, which can read 0.0% slow while the picture stands still.
const root = join(__dirname, '..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const TARGET = '57.0.5';
const PATCH = `patches/expo-gl+${TARGET}.patch`;
const ios = 'node_modules/expo-gl/ios';
const between = (swift: string, start: string, end: string) => swift.slice(swift.indexOf(start), swift.indexOf(end, swift.indexOf(start)));

describe('expo-gl presented-frame patch', () => {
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
  it('only adds lines, in iOS files, with no GL context, fence, wait or queue of its own', () => {
    const patch = read(PATCH);
    expect([...patch.matchAll(/^diff --git a\/(\S+)/gm)].map(m => m[1])).toEqual(['ExpoGLModule', 'GLView', 'PresentationLog'].map(f => `${ios}/${f}.swift`));
    expect(patch).not.toMatch(/^-(?!-- )/m);
    const added = patch.split('\n').filter(l => l.startsWith('+') && !/^\+\s*\/\//.test(l)).join('\n');
    expect(added).not.toMatch(/EAGLContext|glFence|glClientWait|glWait|glFinish|glFlush|runAsync|Dispatch|\.sync|\.wait/);
  });
});

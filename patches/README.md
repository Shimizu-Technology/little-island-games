# Dependency patches

`patch-package` applies these during `postinstall` (`npm ci` locally and on EAS). It runs with `--error-on-fail --error-on-warn`, so a patch that no longer applies, or that was made for a different package version, stops the install.

## expo-audio+57.0.5.patch

**Targets:** expo-audio 57.0.5 (Expo SDK 57). It changes `ios/AudioPlayer.swift` and `ios/AudioPlaylist.swift` and adds `ios/AudioStatusQueue.swift`. Android, web, `AudioModule.swift`, the audio session and the audio mode are unchanged.

**Problem.** Each player registers a periodic status observer with `addPeriodicTimeObserver(..., queue: nil)`, which means the main queue. AVFoundation fires that observer as soon as the player's rate changes, so on every `play()`. The observer builds a status event, and reading `-[AVPlayerItem currentTime]` waits on a MediaToolbox item lock (`itemfig_GetCurrentTime` → `__psynch_mutexwait`) that is contended while the player starts. On the iOS 18.5 simulator, the main thread spent about 4% of its time in that wait (613 of 14,143 samples over 20 seconds). It stalled UI frames on most Arcade tones: in the Lagoon Run W1-8 replay (seed 771), 56–58 of 117 pickup windows had a frame gap over 33.4 ms. The seek completion handler, which AVFoundation also calls on the main queue, made the same read.

The audio session was measured and ruled out. `setActive(true)` in `play()` took a median of 0.06 ms, on the JavaScript thread. Keeping the session active, with no deactivations, still left 56/117 slow windows.

**Patch.** Each player and playlist owns an `AudioStatusQueue`: one serial queue that every status producer uses. The periodic observer is delivered on it. Seek completion, playback end, KVO, loop changes, playlist changes and media-services reset queue their status on it, in the order they happen, and it builds and emits each status there, off the main queue. Seek still resumes JavaScript only after its status is emitted.

- **Generations.** A counter advances on `play()` (a replay), item replacement, player replacement after a media-services reset, and playlist changes. Each status remembers the generation it was queued in and is dropped if the generation moved on before it is emitted. The periodic observer captures the generation it was registered in, so callbacks from a removed observer that are still in flight are dropped.
- **Playlist edits.** Every track-list change (append, insert, remove, clear, rebuild) goes through `trackListChanged()`. If an observer is registered, it is re-registered for the new generation, so a continuing playback keeps reporting progress. `remove()` finishes its rebuild, and so its invalidation, before `play()` registers the observer.
- **Release.** `sharedObjectWillRelease()` first closes the queue for good, under its lock, before pending seeks are cancelled and the player is torn down. Statuses that are queued, being built, or submitted afterwards (late seek completions, KVO, a media-services reset) are all dropped, and later invalidations don't reopen it. Queued work still runs, so a seek still resumes JavaScript exactly once.
- **Terminal status.** After a `didJustFinish` status, the periodic observer of that generation emits nothing more, so completion is never followed by an older periodic status.
- **Snapshots.** A status takes its player reference under the queue's lock, the same lock `replacePlayer` holds when it assigns `ref`. It then reads that player and one current item without the lock, because those AVFoundation reads can block. A playlist's track list (`sources`, `playerItems`, `previousTrackIndex`) is read and written under the same lock. No AVFoundation call is made, and no object is released, while the lock is held.

Lock-screen updates already hop to the main queue in `MediaController`.

**Result.** With this version, the same replay had 0/117 slow pickup windows in three runs on iOS 18.5 and three on iOS 26.5, at 59.7–60.0 fps with a p99 of 16.7 ms. Status callbacks ran off the main queue in every logged case (384 of 384 on 18.5, 200 of 200 on 26.5). The evidence is in the 4.0 program artifacts (`v4/a2-audio/REPORT.md` and `FIX-REPORT.md`).

**Guards.**
- `tests/expo-audio-status-patch.test.ts` fails if the installed expo-audio is not 57.0.5, if the patch file, `AudioStatusQueue.swift` or the `postinstall` step is missing, if any periodic observer is delivered on the main queue, if a status producer bypasses the queue, if `ref` is assigned outside the snapshot lock, if release doesn't close the queue, if a playlist edit invalidates without re-registering its observer, or if the patch grows to touch the session, audio mode or playback.
- `tests/expo-audio-status-queue.test.ts` (macOS with Xcode; skipped on Linux CI) compiles the installed Swift files unchanged against host stand-ins in `tests/fixtures/expo-audio-status/` with ThreadSanitizer. It drives them as AVFoundation and `AudioModule` do: held and concurrent periodic reads during media-services resets, playback ending while a read is in flight, replay, release, seek, playlist rebuilds, progress after playlist edits, and statuses that arrive after release. The first version of this patch (98137a96) and unpatched expo-audio each fail seven of its eight scenarios; the second (a11e1020) fails the three for playlist edits and release.

**On an SDK upgrade.** The version check fails first. Read the new `AudioPlayer.swift` and `AudioPlaylist.swift`. If upstream no longer delivers status on the main queue, delete the patch, this section, both tests and the fixtures. Otherwise port the patch, regenerate it with `npx patch-package expo-audio`, change the target version in the tests, and repeat the iOS 18.5 replay measurement before shipping.

## expo-gl+57.0.5.patch

**Targets:** expo-gl 57.0.5 (Expo SDK 57). It only adds lines. It has four parts: a presentation log for the test-build frame meters, a drawn-frame count that GLStage uses to bound its frame queue, a single queued flush that keeps other GL work from waiting behind a growing queue of flushes, and a resize retry for a colour buffer that comes back a different size from the one asked for.

### Presentation log

It changes `ios/GLView.swift` and `ios/ExpoGLModule.swift` and adds `ios/PresentationLog.swift`.

**Problem.** The test-build frame meters timed JavaScript callbacks. `endFrameEXP()` only queues a frame, so those callbacks stay fast while the picture stands still, and a GPU stall could read 0.0% slow. expo-gl gives JavaScript no signal that a frame was shown: its fence calls are stubs, and a query blocks JavaScript.

**Patch.** `drawGL`, GLView's display-link callback, already decides when a finished frame is handed over to be shown. The patch notes the count and the display link's `targetTimestamp` there. `getPresentedFrames(contextId)` returns that count and the last eight times, synchronously. The notes sit behind a short lock in `PresentationLog`. There is no new GL context, fence, wait or queue. `src/arcade/kit3d/shownFrames.ts` reads them, starting the first time a frame meter asks. Family builds have no meter, so they never call it.

**Lifetime.** A view opens its notes just before JavaScript gets the GL context, and closes them in `removeFromSuperview()`. That open runs on the JavaScript thread, so a view removed early can open them after that close. `deinit` closes them again, using a saved context ID, so no notes outlive their view.

**What it can't see.** When iOS puts the frame on the glass. The GPU can finish a frame after it is handed over. A GPU that stays behind should block the GL queue, which delays the next frame and is counted, but one late frame that the system's buffers absorb is not.

### Drawn-frame count

It changes `common/EXGLNativeContext.h`, `common/EXWebGLMethodsDraw.cpp`, `common/EXGLContextManager.{h,cpp}`, `common/EXGLNativeApi.{h,cpp}` and `ios/ExpoGLModule.swift`.

**Problem.** `GLStage` sent a frame on every animation frame. `endFrameEXP()` (`common/EXWebGLMethodsDraw.cpp`) adds an op that sets `needsRedraw`, ends the batch and dispatches a flush to the GL thread's serial queue (`ios/EXGLContext.mm` `flush`). Each flush (`common/EXGLNativeContext.cpp` `EXGLContext::flush`) swaps out the whole backlog and runs every queued batch, then `glContextFlushed` blits once, and the display link presents once per blit. When the GL thread fell behind (an overloaded simulator), JavaScript kept queueing one frame per tick and a round froze for minutes while it drained. Because one presentation can stand for many frames, the presentation count can't measure that queue: a first fix that guessed from it let the queue grow without limit under uneven slow frames.

**Patch.** The C++ context gets an atomic `framesDrawn`. `endFrameEXP` adds a second op to the same batch, right after the `needsRedraw` op, that adds one to it, so it counts on the GL thread once every op of that frame has run. `ContextGetFramesDrawn` (`EXGLContextManager.cpp`), exposed as `EXGLContextGetFramesDrawn`, returns it, -1 if the context is gone, or -2 if the context's lock was busy for that read. It holds the shared lookup lock, takes the context's lock with a try-lock and reads `ctx` again under it: upstream's `ContextGet` reads `ctx` before it locks, so a destroy could free it in between. The read never waits for GL work. A try-lock can fail without any destroy: libc++'s `shared_mutex` guards its state with an inner mutex that every `lock_shared` and `unlock_shared` takes, and the GL thread takes the context lock on every flush. So a failed try-lock is busy (-2), not gone; `backlog.ts` keeps its last count for that tick instead of switching the check off. `getFramesDrawn(contextId)` returns the count synchronously on the JavaScript thread, -2 when busy, or null once the context is gone. `src/arcade/kit3d/backlog.ts` holds the next frame while frames sent minus frames drawn is two or more (see its comments for the limit and the half-second valve). Every iOS build with this patch reads it once per tick in play, and never while paused and idle.

**Other platforms.** The C++ is shared, so Android also counts, but it has no getter, and the web has no native side. Without `getFramesDrawn` (Android, web, an iOS build made before this part of the patch), or once it returns null, the stage never holds, as before.

### Single queued flush

It changes `ios/EXGLContext.mm` only.

**Problem.** After an iPad turned sideways and back upright, a 3D board could stay squeezed, about once in two runs on the iPad Simulator: the sand and sea stopped about two thirds of the way across and the picture was stretched up over the header. The drawn width was 977 of 1488 px, which is 1488/2266, the landscape aspect, so the colour buffer was still the landscape size while three drew to the upright layout. Every board on `src/arcade/kit3d/GLStage.tsx` could hit it.

`resizeViewBuffersToWidth` (`ios/GLView.swift`) sizes the colour buffer in a job on the GL thread's serial queue, from the layer's bounds when that job runs. Logged on the iPad Simulator (December 2026), every one of these jobs read the layer's current bounds; the jobs just ran 3 to 48 seconds after the turn that asked for them, often during the next orientation. The cause was the queue in front of them. Each `endFrameEXP` and each blocking GL call queues a flush (`-[EXGLContext flush]`). A flush runs every batch ended before it starts, so flushes queued behind it find nothing to do, but they still hold their place. The Simulator draws in software, about a frame a second on a busy Mac. JS queued two flushes per frame while one ran per frame, and `backlog.ts` saw frames drawn on time (the first flush drew the newest frames), so it never held. Counted with lldb during play, the flushes waiting went from 10 to 78 in a minute and kept growing. A resize queued at a turn waited behind all of them, so in play it never ran.

**Patch.** An atomic `_flushQueued` flag. `flush` queues a flush only if none is waiting (`exchange(true)`), and the queued block clears it as it starts, before `EXGLContextFlush` takes the backlog. A batch ended before the clear is in that backlog; one ended after it queues a new flush. So at most one flush waits, any other GL work (a buffer resize, a presentation) waits behind at most one, and every batch still runs. Blocking GL calls still get their batch run, by the waiting flush or a new one. There is no lock, wait or new queue. On a device, where a frame takes milliseconds, the queue was already empty, so nothing changes there.

**JavaScript.** `GLStage` drew its `RESIZE_STILLS` (12) paused stills after a turn all at once, without the backlog check, so on a slow GL thread they could all queue ahead of the resize and draw into the old buffer, and nothing drew after it caught up. Stills now wait for the same two-frame limit as play and are counted only when sent, so most of them draw after the resize (`tests/kit3d-gl-stage.test.tsx`).

### Resize retry

It changes `ios/GLView.swift` only.

**Problem.** The first reading of the squeeze was that `renderbufferStorage(from: layer)` could take the layer's bounds before a turn had settled them, while `viewBuffersSize` already said the new size, so no later `layoutSubviews` would resize it.

**What the logs showed.** In every logged resize the read-back size was the layer's size at that moment, and whenever it differed from the size asked for, a newer size had already been asked for, so the retry correctly left it to that resize. The squeeze came from the queue above, not from this. The retry stays as a bounded guard for a buffer that comes back the wrong size with no newer size asked for; it never fired in the Simulator runs.

**Patch.** Upstream already reads the colour buffer's size back (`layerWidth`, `layerHeight`) right after its storage is set. If either differs from the size asked for by more than 1 px (rounding), the GL thread queues `settleViewBuffers(asked:)` on the main queue with `DispatchQueue.main.async`. There, if the view is still in its superview and `viewBuffersSize` still equals that asked size, it clears `viewBuffersSize` to `.zero` and calls `resizeViewBuffersToWidth` again with the view's current `frame × contentScaleFactor`, as `layoutSubviews` does. A removed view (its context is destroyed) or a newer size (with its own read-back) is left alone.

**Bound.** At most `settleRetryLimit` (3) retries for one asked size. The count resets only in `resizeViewBuffersToWidth`, when a size other than the one being retried is asked for; the retry asks for that same size, so it can't reset its own count. A layer that never comes back the asked size (for example one larger than the GPU allows) stops after three tries. `viewBuffersSize` and the retry state are read and written on the main thread only, as upstream does with `viewBuffersSize`. There is no new GL context, fence, wait on GL work or lock; the one new dispatch is the asynchronous hop back to the main queue.

**Android.** Not affected by either part. Its `GLView` is a `TextureView`; the EGL window surface draws into the `SurfaceTexture`, whose buffer `TextureView` resizes on each size change, with no resize job queued behind flushes and no cached size that skips a later resize. Its `GLContext` runs flushes on its own GL thread, which is out of scope here.

### Guards and upgrades

**Guards.** `tests/expo-gl-presented-patch.test.ts` fails if the installed expo-gl is not 57.0.5, if the notes move out of the display link, if `deinit` stops closing them, if the count moves out of the `endFrameEXP` batch or is changed anywhere else, if the getter stops re-reading `ctx` under a try-lock, reports a busy try-lock as gone, or starts waiting, if `flush` queues a second flush while one waits, clears the flag anywhere but at the start of the queued flush, or adds a lock, wait or dispatch, if the resize retry check after the read-back is missing, if the retry loses its limit of three or its count is reset anywhere but a newly asked size, if the retry or its state is touched off the main thread, or if the patch removes a line, touches files other than these, or adds a GL context, fence, wait, queue, flush or a lock that waits for GL work. The one allowed dispatch is the retry's `DispatchQueue.main.async` in `GLView.swift`. With the retry lines taken out of the patch, four of these checks fail; with the single-flush lines taken out, its check fails. Without the patch the meters still work and say "(JS timing)", and the stage never holds. `tests/kit3d-backlog.test.ts` and `tests/kit3d-gl-stage.test.tsx` model the flush behaviour above.

**On an SDK upgrade.** The version check fails first. If `drawGL` still presents from a display link, and `endFrameEXP` still ends a batch and flushes it to a serial GL queue, port the patch, regenerate it with `npx patch-package expo-gl`, and change the version in the test. Then build for an iOS simulator (the C++ must compile), and check on a device that a round plays and pauses normally, and that a Pause sheet frame meter says "(screen)" and its seconds go up with play. For the single queued flush: if upstream's `flush` already coalesces, drop that part. For the resize retry: if upstream now sizes the colour buffer and records `viewBuffersSize` at the same moment, or re-checks the read-back size itself, drop it and its guards. Otherwise port both, and on an iPad Simulator turn a 3D board (Tall Order) sideways and back upright five times, checking each time, once the picture has settled, that the sand reaches both edges and nothing draws over the header.

## three+0.187.0.patch

**Targets:** three 0.187.0. It changes `build/three.core.js` (what Metro bundles) and `src/math/Color.js`.

**Problem.** three ships a table of about 150 CSS colour names (`_colorKeywords`, exposed as `Color.NAMES`) in every bundle. The word guard's partial-list check fails it: CI `Validate/export` on PR #161 (run 49970261271) reported `partial-list`. A locked local scan showed this table was the only finding in three, and `three.core.js` passes once the table is empty.

**Patch.** The table becomes an empty object. The shared 3D kit (`src/arcade/kit3d/`) and Lagoon Run's three.js code (`src/arcade/games/lagoon-run/three/`) pass every colour as a hex string or number, so nothing looks up a name. With the patch, `Color.setStyle('red')` and `setColorName` warn "Unknown color" and leave the colour unchanged, so pass hex values only. `tests/three-colour-names.test.ts` checks both.

## @shopify+react-native-skia+2.6.2.patch

**Targets:** @shopify/react-native-skia 2.6.2. It changes `external/reanimated/renderHelpers` in `src` (what Metro bundles on iOS and Android), `lib/module` and `lib/commonjs`.

**Problem.** Skia checks that Reanimated is version 3 or later by requiring `react-native-reanimated/package.json`. Metro then bundles that whole file, including its list of development tools. The native word scan (`check:words:release`) reported that list as `untraced-word-map` and blocked the build. The web export doesn't contain the file, so CI `Validate/export` passes without this patch.

**Patch.** The check reads `reanimatedVersion`, the same number, which Reanimated exports. An empty module still counts as "not installed". `tests/skia-reanimated-check.test.ts` checks the patched files and that Reanimated still exports its installed version.

**On an upgrade.** If upstream no longer requires `react-native-reanimated/package.json`, delete the patch, this section and the test.

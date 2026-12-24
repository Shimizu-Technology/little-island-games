/**
 * order p1.08 (issue #504): Tall Order holds phones upright while its screen is open, and closing it gives back the
 * app's own rotation; the iPad and the web play both ways (spec-tall-order L84). The play entry asks the shared screen
 * for that hold through `lockUpright`, picks its header from the window, and draws its rounds edge to edge, so the sand
 * reaches the screen's edges. The orientation module and the device are stand-ins for this file only.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const device = vi.hoisted(() => ({ os: 'ios' as 'ios' | 'android' | 'web', isPad: false, screen: { width: 393, height: 852 } }));
const orient = vi.hoisted(() => ({ calls: [] as string[], rejectLock: false }));
vi.mock('react-native', () => ({
  Platform: { get OS() { return device.os; }, get isPad() { return device.os === 'ios' && device.isPad; } },
  Dimensions: { get: () => device.screen },
}));
vi.mock('expo-screen-orientation', () => {
  return {
    OrientationLock: { DEFAULT: 0, PORTRAIT_UP: 3, LANDSCAPE: 5 },
    lockAsync: async (lock: number) => { orient.calls.push(`lock ${lock}`); if (orient.rejectLock) throw new Error('refused'); },
    unlockAsync: async () => { orient.calls.push('unlock'); },
  };
});

const settle = () => new Promise(r => setTimeout(r, 0));
beforeEach(() => { device.os = 'ios'; device.isPad = false; device.screen = { width: 393, height: 852 }; orient.calls = []; orient.rejectLock = false; });

describe('Tall Order holds phones upright', () => {
  it('locks an iPhone upright while the screen is open, and closing it gives back the app\'s own rotation', async () => {
    const { lockOrderUpright } = await import('../src/arcade/games/tall-order/play/upright');
    const release = lockOrderUpright();
    expect(release).toBeTypeOf('function');
    await settle();
    expect(orient.calls).toEqual(['lock 3']);
    release!();
    await settle();
    expect(orient.calls).toEqual(['lock 3', 'unlock']);
    // Planted fault: locking LANDSCAPE (5), or unlocking to a lock of its own, fails these two lines.
  });

  it('locks an Android phone, never an iPad, an Android tablet or the web', async () => {
    const { lockOrderUpright } = await import('../src/arcade/games/tall-order/play/upright');
    device.os = 'android';
    const release = lockOrderUpright();
    await settle();
    expect(orient.calls).toEqual(['lock 3']);
    release!();
    await settle();
    expect(orient.calls).toEqual(['lock 3', 'unlock']);
    orient.calls = [];
    device.screen = { width: 800, height: 1280 };
    expect(lockOrderUpright()).toBeUndefined();
    device.os = 'ios'; device.isPad = true;
    expect(lockOrderUpright()).toBeUndefined();
    device.os = 'web';
    expect(lockOrderUpright()).toBeUndefined();
    await settle();
    expect(orient.calls).toEqual([]);
  });

  it('ignores a refused lock, and a screen closed before the module loads never locks', async () => {
    const { lockOrderUpright } = await import('../src/arcade/games/tall-order/play/upright');
    orient.rejectLock = true;
    const release = lockOrderUpright();
    await settle();
    release!();
    await settle();
    expect(orient.calls).toEqual(['lock 3', 'unlock']);
    orient.calls = [];
    lockOrderUpright()!();
    await settle();
    expect(orient.calls).toEqual(['unlock']);
  });
});

describe('the play entry', () => {
  it('asks for the upright hold alone, picks its header from the window, and draws every round edge to edge', async () => {
    const { orderPlay } = await import('../src/arcade/games/tall-order/play/entry');
    const { lockOrderUpright } = await import('../src/arcade/games/tall-order/play/upright');
    expect(orderPlay.lockUpright).toBe(lockOrderUpright);
    expect(orderPlay.lockSideways).toBeUndefined();
    for (const level of [...orderPlay.levels, 'endless' as const]) {
      expect(orderPlay.edgeToEdge?.(level)).toBe(true);
      expect(orderPlay.headerMode?.(level, { width: 393, height: 852, players: 1, fontScale: 1, topInset: 59 })).toBe('controls');
      expect(orderPlay.headerMode?.(level, { width: 320, height: 800, players: 1 })).toBe('controls');
      expect(orderPlay.headerMode?.(level, { width: 744, height: 1133, players: 1, fontScale: 3.12, topInset: 24 })).toBe('overlay');
      expect(orderPlay.headerMode?.(level, { width: 1133, height: 744, players: 1, fontScale: 1, topInset: 24 })).toBe('controls');
    }
    // No view uses the in-flow header, which would push the sand below it.
  });
});

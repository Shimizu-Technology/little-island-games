import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Color } from 'three';

// patches/three+0.187.0.patch: three's CSS colour-name table tripped the export word guard.
describe('three ships without CSS colour names', () => {
  it('has an empty name table', () => {
    expect(Object.keys(Color.NAMES)).toEqual([]);
  });
  it('Lagoon Run, Crab Crossing (world and play), Fruit Bat Flight, Rail Parade (garden and play), Palm Patrol (3D and play), Canoe Cargo (harbor and play), Beach Ball (3D and play), Reef Builder (3D and play), Shell Song (3D scene and play) and kit3d never pass a colour name to three', () => {
    const dirs = [
      'src/arcade/games/lagoon-run/three',
      'src/arcade/games/crab-crossing/three',
      'src/arcade/games/crab-crossing/play',
      'src/arcade/games/fruit-bat-flight/three',
      'src/arcade/games/rail-parade/three',
      'src/arcade/games/rail-parade/play',
      'src/arcade/games/palm-patrol/three',
      'src/arcade/games/canoe-cargo/three',
      'src/arcade/games/beach-ball/three',
      'src/arcade/games/beach-ball/play',
      'src/arcade/games/reef-builder/three',
      'src/arcade/games/reef-builder/play',
      'src/arcade/games/shell-song/scene',
      'src/arcade/games/shell-song/play',
      'src/arcade/kit3d',
    ];
    // Palm Patrol's play folder arrives with its rules tickets, Canoe Cargo's with its first playable
    // board (CC1.06); each is checked as soon as it exists.
    const arriving = ['src/arcade/games/palm-patrol/play', 'src/arcade/games/canoe-cargo/play'];
    for (const dir of [...dirs, ...arriving.filter(d => existsSync(d))]) {
      const files = readdirSync(dir).filter(f => statSync(join(dir, f)).isFile() && /\.[jt]sx?$/.test(f));
      for (const f of files) {
        const src = readFileSync(join(dir, f), 'utf8');
        // Colour arguments are '#RRGGBB' strings or numbers; a bare word in a colour slot would now be ignored.
        expect(src.match(/(?:new Color|Light|Fog|color:)\s*\(?\s*'[a-z]+'/g) ?? [], `${dir}/${f}`).toEqual([]);
      }
    }
  });
  it('Shell Song\'s 3D scene and play folders write every colour as #RRGGBB hex', () => {
    for (const dir of ['src/arcade/games/shell-song/scene', 'src/arcade/games/shell-song/play']) {
      const files = readdirSync(dir).filter(f => statSync(join(dir, f)).isFile() && /\.[jt]sx?$/.test(f));
      expect(files.length, dir).toBeGreaterThan(0);
      for (const f of files) {
        const src = readFileSync(join(dir, f), 'utf8');
        for (const literal of src.match(/['"`]#[0-9A-Fa-f]{1,8}['"`]/g) ?? []) expect(literal, `${dir}/${f}`).toMatch(/^['"`]#[0-9A-F]{6}['"`]$/);
        expect(src.match(/(?:new Color|\.set|color:|Light)\s*\(?\s*['"`][a-z]+['"`]/g) ?? [], `${dir}/${f}`).toEqual([]);
      }
    }
  });
});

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
        expect(shellSongColourSlots(src).filter(v => !HEX6.test(v)), `${dir}/${f}`).toEqual([]);
      }
    }
  });
  it('reads Shell Song\'s colour slots in every form three takes a colour, in any case, and nothing else', () => {
    const bad = ["'red'", "'Red'", "'CORAL'", "'#abcdef'", "'#FFF'", '"white"', '`navy`'];
    const forms = [
      (v: string) => `new Color(${v})`, (v: string) => `new  color ( ${v} )`, (v: string) => `new Fog(${v}, 10, 90)`, (v: string) => `new FogExp2(${v}, 0.02)`,
      (v: string) => `new HemisphereLight(${v}, '#112233', 1)`, (v: string) => `new HemisphereLight('#112233', ${v}, 1)`, (v: string) => `new HemisphereLight('#112233', '#445566', ${v})`,
      (v: string) => `new AmbientLight(${v}, 0.4)`, (v: string) => `new DirectionalLight(${v}, 1)`, (v: string) => `new PointLight(${v})`, (v: string) => `new SpotLight(${v})`,
      (v: string) => `{ color: ${v} }`, (v: string) => `{ emissive: ${v} }`, (v: string) => `{ Specular : ${v} }`, (v: string) => `{ groundColor: ${v} }`, (v: string) => `{ skyColor: ${v} }`,
      (v: string) => `m.color.set(${v})`, (v: string) => `m.emissive.set(${v})`, (v: string) => `m.specular.setStyle(${v})`, (v: string) => `light.groundColor.set(${v})`, (v: string) => `r.setClearColor(${v})`,
    ];
    for (const form of forms) for (const v of bad) expect(shellSongColourSlots(form(v)).filter(x => !HEX6.test(x)), form(v)).toEqual([v.slice(1, -1)]);
    // Hex in its one spelling, colours held in names, and strings that are not colours pass.
    for (const ok of ["new Color('#A1B2C3')", 'new Color(look.skyTop)', 'new HemisphereLight(sky, ground, 0.8)', "{ color: '#00FF00' }", 'm.emissive.set(shellColour(slot, "lit"))', "map.set('key', 1)", "names.set('red', 2)", "{ name: 'coral' }", "new Map([['white', 1]])"]) {
      expect(shellSongColourSlots(ok).filter(x => !HEX6.test(x)), ok).toEqual([]);
    }
  });
});

const HEX6 = /^#[0-9A-F]{6}$/;
/**
 * Every string written where three takes a colour: a colour, fog or light constructor's arguments (all of them,
 * so both of HemisphereLight's), a colour-taking key (`color`, `emissive`, `specular`, `groundColor`, `skyColor`,
 * …), a colour's own `.set`/`.setStyle`, and `setClearColor`. Names and keys are matched in any case; a plain
 * `map.set('key', …)` is not a colour slot.
 */
function shellSongColourSlots(src: string): string[] {
  const strings = (args: string) => [...args.matchAll(/(['"`])([^'"`]*)\1/g)].map(m => m[2]);
  const out: string[] = [];
  for (const m of src.matchAll(/\bnew\s+(?:Color|Fog|FogExp2|HemisphereLight|AmbientLight|DirectionalLight|PointLight|SpotLight|RectAreaLight)\s*\(([^)]*)\)/gi)) out.push(...strings(m[1]));
  for (const m of src.matchAll(/\b(?:color|emissive|specular|groundColor|skyColor|sheenColor|specularColor|attenuationColor)\s*:\s*(['"`])([^'"`]*)\1/gi)) out.push(m[2]);
  for (const m of src.matchAll(/\b(?:color|emissive|specular|groundColor|skyColor|sheenColor|specularColor|attenuationColor|background)\s*\.\s*set(?:Style)?\s*\(\s*(['"`])([^'"`]*)\1/gi)) out.push(m[2]);
  for (const m of src.matchAll(/\bsetClearColor\s*\(\s*(['"`])([^'"`]*)\1/gi)) out.push(m[2]);
  return out;
}

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { hasEmail, privateNames, scanFile } from '../scripts/export-public.mjs';

// Names are never written here or printed: the guard's split list is the only source.
const scan = (text: string, name = 'scripts/guard-fixture.txt') => () => scanFile(name, Buffer.from(text));
const address = (...parts: string[]) => parts.join('');

describe('export privacy guard', () => {
  it('still refuses a real-looking address on an ordinary domain', () => {
    for (const text of [
      address('someone', '@', 'mail-host', '.com'),
      address('fixture', '@', 'invalid', '.local'),
      address('a', '@', 'notexample', '.com'),
      address('a', '@', 'example.invalid', '.evil.com'),
      address('a', '@', '2x.png', 's.com'),
      // An allowed match earlier on the line must not hide a real address after it.
      `require('./icon${address('@', '2x.png')}') // ${address('someone', '@', 'mail-host', '.com')}`,
      `${address('fixture', '@', 'example.invalid')} and ${address('someone', '@', 'mail-host', '.com')}`,
    ]) {
      expect(hasEmail(text)).toBe(true);
      expect(scan(text)).toThrow(/Privacy guard failed/);
    }
  });

  it('allows fixture addresses at reserved domains', () => {
    for (const domain of ['example.invalid', 'ci.test', 'site.example', 'dev.localhost', 'example.com', 'mail.example.net', 'EXAMPLE.ORG']) {
      const text = `git -c user.email=${address('fixture', '@', domain)} commit`;
      expect(hasEmail(text), domain).toBe(false);
      expect(scan(text), domain).not.toThrow();
    }
  });

  it('allows image density file names', () => {
    for (const file of ['x@2x.png', 'icon@3x.jpg', 'tile@2x.jpeg', 'hero@1x.webp']) {
      expect(hasEmail(`require('./${file}')`), file).toBe(false);
      expect(scan(`require('./${file}')`), file).not.toThrow();
    }
  });

  it('still refuses each private name in any case as a whole word, in text and file names', () => {
    expect(privateNames).toHaveLength(3);
    privateNames.forEach((name: string, i: number) => {
      const title = name[0].toUpperCase() + name.slice(1).toLowerCase();
      for (const [variant, text] of [['lower', name.toLowerCase()], ['upper', name.toUpperCase()], ['title', `Ask ${title}.`], ['possessive', `(${title}'s Q1)`]]) {
        expect(scan(text), `name ${i} ${variant}`).toThrow(/Privacy guard failed/);
      }
      expect(scan('', `tests/${name.toLowerCase()}-board.test.ts`), `name ${i} file`).toThrow(/Privacy guard failed/);
    });
  });

  it('keeps the names split in the guard source', () => {
    const source = readFileSync('scripts/export-public.mjs', 'utf8');
    for (const [i, name] of privateNames.entries()) expect(source.toLowerCase().includes(name.toLowerCase()), `name ${i}`).toBe(false);
  });
});

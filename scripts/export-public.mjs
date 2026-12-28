#!/usr/bin/env node
// A fresh source snapshot only. This tool never initializes Git or publishes anything.
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, posix, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const directories = ['src', 'assets', 'scripts', 'tests', 'modules', 'plugins', ...(['content', 'patches'].filter(d => existsSync(join(root, d))))];
const files = ['app.json', 'eas.json', 'package.json', 'package-lock.json', 'tsconfig.json',
  'eslint.config.js', 'vitest.config.mts', 'LICENSE', 'THIRD_PARTY_NOTICES.md'];
const optional = ['babel.config.js', 'babel.config.cjs', 'metro.config.js', 'metro.config.cjs'];
const excluded = new Set(['.git', 'node_modules', '.expo', 'dist', '__pycache__', 'artifacts', 'docs']);
// Split private-name sentinels so the guard itself can be shipped and scanned.
export const privateNames = [['sta', 'ssie'], ['le', 'on'], ['ca', 'mi']].map(parts => parts.join(''));
const privateName = new RegExp(`\\b(${privateNames.join('|')})\\b`, 'i');
const email = /[A-Z0-9._%+-]+@([A-Z0-9.-]+\.[A-Z]{2,})/gi;
// Reserved names (RFC 2606, RFC 6761) never deliver mail, so test fixtures may use them.
const reservedMailDomain = /(?:^|\.)(?:invalid|test|example|localhost)$|(?:^|\.)example\.(?:com|net|org)$/i;
// Image density suffixes (icon@2x.png) are file names, not addresses.
const imageDensity = /^\d+x\.(?:png|jpe?g|webp)$/i;
const secret = /-----BEGIN (?:[A-Z ]*PRIVATE KEY|OPENSSH PRIVATE KEY)-----|\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{12,}|sk-proj-[A-Za-z0-9_-]{16,}|xox[baprs]-[A-Za-z0-9-]{12,}|AKIA[A-Z0-9]{16}|eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,})/;
const credentialField = /["']?(?:ascApiKeyId|appStoreConnectApiKeyId|apiKeyId|api[_-]?key|access[_-]?token|auth[_-]?token|client[_-]?secret|password)["']?\s*[:=]\s*["'][^"'\s]{8,}["']/i;
const forbiddenFile = /(?:^|\/)(?:\.env(?:\..*)?|[^/]+\.(?:p8|p12|pem|key|mobileprovision)|credentials\.json)$/i;

// Library records whose hash-bound approved text still names a family member. (Where nothing else in a
// record names anyone, its unhashed decision note names family members by role instead:
// scripts/library/decision-note-roles.mjs.) The family app keeps them; this export leaves them out
// until the family re-approves reworded text. The list holds ids and paths only and is generated
// from scanFile by scripts/library/export-held.mjs.
export const HELD_PATH = 'content/library/export-held.json';
export const LIBRARY_ITEM_FILES = ['book-items', 'content-pass-items', 'exhibit-items', 'items', 'legacy-items', 'new-items']
  .map(name => `content/library/${name}.json`);
export const LIBRARY_RECORD_FILES = [...LIBRARY_ITEM_FILES, 'content/library/content-pass-language.json'];
const LIBRARY_SPEECH = 'scripts/learn/library.json', LIBRARY_RECEIPT = 'scripts/library/audio-receipt.json';
const SPOKEN_ACTIONS = 'content/library/spoken-actions.json', LEGACY_PROVENANCE = 'content/library/legacy-provenance.json';
// The authored speech slices that scripts/learn/library.json combines (content/library/AUTHORING.md).
const SPEECH_SLICES = ['book-speech', 'content-pass-speech', 'exhibit-speech', 'legacy-speech', 'new-speech']
  .map(name => `content/library/${name}.json`);
/** Speech keys the app derives from a Library id rather than naming them in a record: src/library/catalog.ts
 * (question and naming playback) and the topic picture description in content/library/spoken-actions.json. */
export const derivedSpeechKeys = id => ['image', 'question', 'name'].map(kind => `library-${kind}-${id}`);
const readJson = path => JSON.parse(readFileSync(join(root, path), 'utf8'));
let held;
/** Held ids and record files, plus the speech keys and pictures that only held items use. */
export function heldLibrary() {
  if (held) return held;
  held = { ids: new Set(), files: new Set(), speechKeys: new Set(), pictures: new Set() };
  if (!existsSync(join(root, HELD_PATH))) return held;
  const list = readJson(HELD_PATH);
  if (list.schemaVersion !== 1 || !Array.isArray(list.items) || !Array.isArray(list.files)) throw new Error('Invalid Library hold list');
  held.ids = new Set(list.items);
  held.files = new Set(list.files.map(file => file.path));
  const use = { held: { keys: new Set(), pictures: new Set() }, kept: { keys: new Set(), pictures: new Set() } };
  const collect = (value, into) => {
    if (Array.isArray(value)) value.forEach(child => collect(child, into));
    else if (value && typeof value === 'object') {
      if (typeof value.speechKey === 'string') into.keys.add(value.speechKey);
      if (typeof value.path === 'string' && typeof value.alt === 'string') into.pictures.add(value.path);
      Object.values(value).forEach(child => collect(child, into));
    }
  };
  const owner = id => held.ids.has(id) ? use.held : use.kept;
  for (const path of LIBRARY_ITEM_FILES) if (existsSync(join(root, path)) && !held.files.has(path))
    for (const item of readJson(path)) {
      collect(item, owner(item.id));
      derivedSpeechKeys(item.id).forEach(key => owner(item.id).keys.add(key));
    }
  // Each topic's spoken link actions and picture description belong to that topic.
  if (existsSync(join(root, SPOKEN_ACTIONS)))
    for (const [id, actions] of Object.entries(readJson(SPOKEN_ACTIONS))) Object.values(actions).forEach(key => owner(id).keys.add(key));
  // A held topic that replaced a legacy page falls back to that page in the catalog (src/library/catalog.ts),
  // which still asks for the id's derived question and naming speech.
  if (existsSync(join(root, LEGACY_PROVENANCE)))
    for (const envelope of Object.values(readJson(LEGACY_PROVENANCE))) if (held.ids.has(envelope.libraryId))
      [envelope.libraryId, envelope.legacyId].flatMap(derivedSpeechKeys).forEach(key => use.kept.keys.add(key));
  for (const category of readJson('content/library/categories.json')) use.kept.keys.add(category.speechKey);
  held.speechKeys = new Set([...use.held.keys].filter(key => !use.kept.keys.has(key)));
  held.pictures = new Set([...use.held.pictures].filter(path => !use.kept.pictures.has(path)));
  return held;
}
const heldOut = path => {
  const { files, speechKeys, pictures } = heldLibrary();
  return files.has(path) || pictures.has(path) || (/^assets\/audio\/[^/]+\.m4a$/.test(path) && speechKeys.has(path.slice(13, -4)));
};

export function isPrivateWordFile(name) {
  return name === 'scripts/qa' || name.startsWith('scripts/qa/') || name === 'tests/qa-matrix.test.ts' || ['scripts/ios-preview-bundle.mjs','tests/ios-preview-bundle.test.ts','tests/beep-artifact.test.ts','tests/reading-parity.test.ts','tests/solitaire-qa-alias.test.ts','tests/word-review-prompt-version.test.ts','tests/word-search-adoption.test.ts','tests/word-search-bake.test.ts','scripts/art/pictures/allowlist.mjs','scripts/art/pictures/check.mjs','scripts/art/pictures/render-check.mjs'].includes(name) || name === 'scripts/puzzles/words' || name.startsWith('scripts/puzzles/words/') || name.startsWith('scripts/words/') || name === 'scripts/words' || /(?:^|\/)words\/.*(?:\.draft\.|sources\.lock)/i.test(name) || /^tests\/(?:word-pipeline|helpers\/word-)/.test(name);
}
export function hasEmail(text) {
  for (const [, domain] of text.matchAll(email)) if (!reservedMailDomain.test(domain) && !imageDensity.test(domain)) return true;
  return false;
}
export function tree(dir, prefix = '') {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name), name = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (isPrivateWordFile(name)) return [];
    if (entry.isSymbolicLink()) throw new Error(`Symlinks are not exportable: ${name}`);
    if (entry.isDirectory()) return excluded.has(entry.name) ? [] : tree(path, name);
    if (!entry.isFile()) throw new Error(`Unsupported file: ${name}`);
    if (entry.name.endsWith('.pyc')) return [];
    return [name];
  });
}

export function scanFile(name, bytes) {
  if (forbiddenFile.test(name)) throw new Error(`Credential file: ${name}`);
  // Scan binary strings too: metadata must not carry private names or credentials.
  const text = /\.(?:m4a|wav|png|jpe?g)$/i.test(name)
    ? (bytes.toString('latin1').match(/[\x20-\x7e]{20,}/g) ?? []).join('\n')
    : bytes.toString('utf8');
  if (privateName.test(name) || privateName.test(text) || hasEmail(text) || /\/Users\//.test(text))
    throw new Error(`Privacy guard failed: ${name}`);
  if (secret.test(text) || credentialField.test(text)) throw new Error(`Secrets guard failed: ${name}`);
}

/** Every source path the export copies (README.md is added separately). */
export function publicPaths() {
  return [...files, ...optional.filter(f => existsSync(join(root, f))),
    ...directories.flatMap(d => tree(join(root, d), d))].filter(path => !heldOut(path));
}

/** Exported files that load a private module only where it exists (a guarded import). They ship and run, but the
 * module's types stay behind, so only the export's tsconfig.json leaves them out of its type check. */
export const UNCHECKED_IN_EXPORT = ['scripts/export-growth-audio.ts', 'tests/library-discovery-labs-engines.test.ts',
  'tests/pictures-integrity.test.ts', 'tests/pictures.test.ts', 'tests/word-search-pictures.test.ts', 'tests/word-search-starter.test.ts'];
/** The same files, and the JavaScript ones tsc does not check, each with the private modules it loads. The export
 * still lints them: only its eslint.config.js lets each file name exactly these modules. Any other unresolved
 * import there is still an error. */
export const GUARDED_IN_EXPORT = {
  'scripts/art/pictures/build.mjs': ['scripts/words/generated-admission.mjs'],
  'scripts/export-growth-audio.ts': ['scripts/words/generated-admission.mjs'],
  'scripts/library/build-index.mjs': ['scripts/words/generated-admission.mjs'],
  'tests/library-discovery-labs-engines.test.ts': ['scripts/words/artifact-views.mjs', 'scripts/words/density.mjs'],
  'tests/pictures-integrity.test.ts': ['scripts/art/pictures/check.mjs', 'scripts/art/pictures/render-check.mjs'],
  'tests/pictures.test.ts': ['scripts/art/pictures/check.mjs'],
  'tests/word-search-pictures.test.ts': ['scripts/puzzles/words/picture-bindings.mjs'],
  'tests/word-search-starter.test.ts': ['scripts/puzzles/words/generate.mjs', 'scripts/words/core.mjs'],
};
/** The module as the file imports it, matched whole: the rule tests its patterns against the import's own text. */
const importPattern = (file, module) => {
  const path = posix.relative(posix.dirname(file), module);
  return `^${(path.startsWith('.') ? path : `./${path}`).replace(/[.]/g, '\\.')}$`;
};
const LINT_OVERRIDE = `  // These files load a private module only where it exists, and the public repository leaves those modules out.
${Object.entries(GUARDED_IN_EXPORT).map(([file, modules]) => `  {
    files: ${JSON.stringify([file])},
    rules: { "import/no-unresolved": ["error", { ignore: ${JSON.stringify(modules.map(module => importPattern(file, module)))} }] },
  },
`).join('')}`;
/** The public repository has only `main`, so its catalog checks (scripts/published-refs.mjs) compare with that. */
export const PUBLIC_REFS = ['origin/main'];
// A project's own "exclude" replaces expo/tsconfig.base.json's, so the export repeats that list.
const BASE_EXCLUDE = ['node_modules', 'babel.config.js', 'metro.config.js', 'jest.config.js', 'android', 'ios'];

/** The bytes the export writes for a path: store identity and private scripts are stripped first. */
export function publicBytes(path) {
  let bytes = readFileSync(join(root, path));
  if (path === 'app.json') {
    const config = JSON.parse(bytes);
    delete config.expo.ios.appleTeamId;
    delete config.expo.extra?.eas;
    delete config.expo.owner;
    // Contributors build their own app; never point at the family app's store identity.
    if (config.expo.ios) config.expo.ios.bundleIdentifier = 'com.example.littleisland';
    if (config.expo.android) config.expo.android.package = 'com.example.littleisland';
    config.expo.version = '1.0.0';
    if (config.expo.ios?.buildNumber) config.expo.ios.buildNumber = '1';
    if (config.expo.android?.versionCode) config.expo.android.versionCode = 1;
    bytes = Buffer.from(JSON.stringify(config, null, 2) + '\n');
  } else if (path === 'package.json') {
    const config=JSON.parse(bytes);
    for(const key of Object.keys(config.scripts)) if(key.startsWith('qa:') || key.startsWith('check:words') || key.startsWith('deliver:') || ['ios:preview-bundle-prep','ios:preview-build','ios:restore-generated'].includes(key)) delete config.scripts[key];
    config.scripts.check=config.scripts.check.replace(' && npm run check:words:export','');
    config.littleIsland={...config.littleIsland,publishedRefs:PUBLIC_REFS};
    bytes=Buffer.from(JSON.stringify(config,null,2)+'\n');
  } else if (LIBRARY_ITEM_FILES.includes(path) && heldLibrary().ids.size) {
    // Leave held items out, with the links and collection memberships that point at them.
    const { ids } = heldLibrary(), items = JSON.parse(bytes);
    const kept = items.filter(item => !ids.has(item.id)).map(item => ({ ...item,
      ...(Array.isArray(item.links) ? { links: item.links.filter(link => link.kind !== 'item' || !ids.has(link.target)) } : {}),
      ...(Array.isArray(item.members) ? { members: item.members.filter(id => !ids.has(id)) } : {}) }));
    if (JSON.stringify(kept) !== JSON.stringify(items)) bytes = Buffer.from(JSON.stringify(kept, null, 2) + '\n');
  } else if ((path === LIBRARY_SPEECH || path === LIBRARY_RECEIPT || SPEECH_SLICES.includes(path)) && heldLibrary().speechKeys.size) {
    // Speech only held items use leaves with their recordings: the combined registration, its receipt
    // and the authored slices it was combined from.
    const config = JSON.parse(bytes), table = path === LIBRARY_RECEIPT ? config.clips : config;
    const before = Object.keys(table).length;
    for (const key of heldLibrary().speechKeys) delete table[key];
    if (Object.keys(table).length !== before) bytes = Buffer.from(JSON.stringify(config, null, 2) + '\n');
  } else if (path === SPOKEN_ACTIONS && heldLibrary().ids.size) {
    // Held topics' spoken actions leave with them.
    const actions = JSON.parse(bytes), before = Object.keys(actions).length;
    for (const id of heldLibrary().ids) delete actions[id];
    if (Object.keys(actions).length !== before) bytes = Buffer.from(JSON.stringify(actions, null, 2) + '\n');
  } else if (path === 'tsconfig.json') {
    const config = JSON.parse(bytes);
    config.exclude = [...new Set([...(config.exclude ?? BASE_EXCLUDE), ...UNCHECKED_IN_EXPORT])];
    bytes = Buffer.from(JSON.stringify(config, null, 2) + '\n');
  } else if (path === 'eslint.config.js') {
    const text = bytes.toString('utf8'), end = ']);\n';
    // An exported tree that exports again already has the override.
    if (!text.includes(LINT_OVERRIDE)) {
      if (!text.endsWith(end)) throw new Error('eslint.config.js no longer ends its defineConfig list as the export expects.');
      bytes = Buffer.from(text.slice(0, -end.length) + LINT_OVERRIDE + end);
    }
  } else if (path === 'eas.json') {
    const config = JSON.parse(bytes);
    delete config.submit; // Contributors supply their own account, team and store app.
    bytes = Buffer.from(JSON.stringify(config, null, 2) + '\n');
  }
  return bytes;
}

/** The README the export ships, as [source name, bytes]. */
export function publicReadme() {
  const source = existsSync(join(root, 'PUBLIC_README.md')) ? 'PUBLIC_README.md' : 'README.md';
  return [source, readFileSync(join(root, source))];
}

export function exportPublic(target) {
  if (!target) throw new Error('Usage: npm run export:public -- <new-target-directory>');
  const destination = resolve(target);
  const within = (parent, child) => {
    const path = relative(parent, child);
    return path === '' || (path !== '..' && !path.startsWith(`..${sep}`));
  };
  if (within(root, destination) || within(destination, root))
    throw new Error('Choose a target outside the source tree, not an ancestor of it.');
  if (existsSync(destination)) throw new Error('Target already exists; use a new directory.');
  mkdirSync(dirname(destination), { recursive: true });
  const canonical = join(realpathSync(dirname(destination)), basename(destination));
  if (within(root, canonical) || within(canonical, root)) throw new Error('Target resolves inside the source tree or its ancestor.');
  const staging = join(dirname(destination), `.${basename(destination)}-staging-${process.pid}`);
  if (existsSync(staging)) throw new Error('Staging directory already exists.');
  mkdirSync(staging);
  try {
    const paths = publicPaths();
    const receipt = JSON.parse(readFileSync(join(root, 'scripts/public-audio-receipt.json'), 'utf8'));
    const map = readFileSync(join(root, 'src/content/neuralAudio.ts'), 'utf8');
    const speech = new Set([...map.matchAll(/require\("\.\.\/\.\.\/assets\/(audio\/[^"\n]+\.m4a)"\)/g)].map(m => m[1]));
    // Island Home's generated cues (scripts/generate-home-sounds.py): exactly the files homeSound.ts requires.
    const homeTones = [...readFileSync(join(root, 'src/home/runtime/homeSound.ts'), 'utf8')
      .matchAll(/require\("\.\.\/\.\.\/\.\.\/assets\/(home\/[a-z-]+\.wav)"\)/g)].map(m => m[1]);
    const arcadeKitTones = [...readFileSync(join(root, 'src/arcade/audio.ts'), 'utf8')
      .matchAll(/require\(["']\.\.\/\.\.\/assets\/(arcade\/kit\/[a-z0-9-]+\.wav)["']\)/g)].map(m => m[1]);
    const tones = new Set([...arcadeKitTones, 'audio/tap.wav', 'audio/match.wav', 'audio/win.wav', ...homeTones,
      ...['song-loop', 'reef-loop', 'sticker', 'coral', 'clear', ...Array.from({ length: 6 }, (_, i) => `shell-${i}`)].map(n => `arcade/${n}.wav`),
      'arcade/crab-sfx/goal.wav',
      ...['blocked', 'car-bump', 'car-pass', 'land', 'milestone', 'splash', 'tram-bell', 'tram-bump', 'tram-pass'].map(n => `arcade/crossing-sfx/${n}.wav`),
      'arcade/fruit-bat/clear.wav',
      ...['snap', 'shell', 'power', 'thump'].map(n => `arcade/lagoon-sfx/${n}.wav`),
      ...['bonk', 'boop', 'cheer', 'chick', 'cozy', 'mango', 'rustle'].map(n => `arcade/rail-sfx/${n}.wav`),
      ...['up', 'right', 'down', 'left'].map(n => `arcade/rail-sfx/swoosh-${n}.wav`),
      // Tall Order's own sounds (scripts/art/order-sounds.mjs), registered through src/arcade/gameSounds.ts.
      ...['mango', 'banana', 'papaya', 'starfruit', 'breadfruit', 'lime'].map(n => `arcade/order-sfx/catch-${n}.wav`),
      ...['settle', 'bounce', 'ribbon', 'rio', 'cheer'].map(n => `arcade/order-sfx/${n}.wav`),
      // Fruit Splash's own sounds (scripts/art/splash-sounds.mjs), registered through src/arcade/gameSounds.ts.
      ...['toss', 'slice', 'big', 'puff', 'cheer'].map(n => `arcade/splash-sfx/${n}.wav`),
      // Shell Song 3D's own sounds (scripts/art/song-premium-sounds.mjs), registered through src/arcade/gameSounds.ts.
      ...Array.from({ length: 6 }, (_, i) => `arcade/song-sfx/voice-${i}.wav`),
      ...['hmm', 'wave', 'sweep', 'hum'].map(n => `arcade/song-sfx/${n}.wav`),
      // Reef Builder 3D's own sounds and lagoon wash (scripts/art/reef-premium-sounds.mjs), registered through src/arcade/gameSounds.ts.
      ...['pick', 'place', 'clean', 'tide', 'pip', 'lagoon-wash'].map(n => `arcade/reef-sfx/${n}.wav`),
      ...Array.from({ length: 4 }, (_, i) => `arcade/reef-sfx/chime-${i + 1}.wav`),
      ...Array.from({ length: 6 }, (_, i) => `arcade/reef-sfx/streak-${i + 1}.wav`)]);
    if (receipt.speechReceipt.engine !== 'Kokoro-82M v1.0' || receipt.speechReceipt.modelLicense !== 'Apache-2.0' || speech.size !== receipt.speechReceipt.keysPerVoice * 2)
      throw new Error('Neural speech receipt and source map disagree.');
    // Staged Library recordings have an isolated, complete warm-only receipt.
    // This source snapshot is not shipping approval or a publication operation.
    // Both are read as exported, so held-only speech is checked as absent rather than skipped.
    const libraryClips = existsSync(join(root, LIBRARY_RECEIPT)) ? JSON.parse(publicBytes(LIBRARY_RECEIPT)) : undefined;
    const libraryHashes = {};
    if (libraryClips) {
      const scripts = JSON.parse(publicBytes(LIBRARY_SPEECH));
      if (libraryClips.voice !== 'af_heart' || libraryClips.networkPlayback !== false) throw new Error('Invalid Library generation receipt');
      for (const [key, text] of Object.entries(scripts)) {
        const clip = libraryClips.clips[key], path = `audio/${key}.m4a`;
        if (!clip || clip.path !== `assets/${path}` || clip.transcriptSha256 !== createHash('sha256').update(text).digest('hex')) throw new Error(`Stale Library generation receipt: ${key}`);
        libraryHashes[path] = clip.sha256;
      }
    }
    const audio = new Set(paths.filter(p => /\.(?:m4a|wav|mp3|aac|aiff?|ogg|flac)$/i.test(p)).map(p => p.replace(/^assets\//, '')));
    for (const path of [...speech, ...tones]) if (!audio.has(path)) throw new Error(`Missing audio: ${path}`);
    for (const path of audio) {
      if (!speech.has(path) && !tones.has(path) && !libraryHashes[path]) throw new Error(`Unreferenced or legacy audio: ${path}`);
      const bytes = readFileSync(join(root, 'assets', path));
      if (createHash('sha256').update(bytes).digest('hex') !== (libraryHashes[path] ?? receipt.sha256[path]))
        throw new Error(`Audio does not match verified generation receipt: ${path}`);
    }
    for (const path of paths) {
      if (!lstatSync(join(root, path)).isFile()) throw new Error(`Expected regular file: ${path}`);
      const bytes = publicBytes(path);
      scanFile(path, bytes);
      mkdirSync(dirname(join(staging, path)), { recursive: true });
      writeFileSync(join(staging, path), bytes);
    }
    const [, readme] = publicReadme();
    scanFile('README.md', readme);
    writeFileSync(join(staging, 'README.md'), readme);
    renameSync(staging, destination);
    const libraryIds = new Set(JSON.parse(readFileSync(join(root, 'content/library/items.json'), 'utf8')).map(item => item.id));
    const heldItems = [...heldLibrary().ids].filter(id => libraryIds.has(id)).length;
    const exportedItems = JSON.parse(publicBytes('content/library/items.json')).length;
    console.log(`Exported ${paths.length + 1} files to ${destination}. Privacy, secrets and ${audio.size} audio hashes passed. No Git history included.`);
    console.log(`Library: ${exportedItems} of ${libraryIds.size} items exported; ${heldItems} held back awaiting family re-approval.`);
  } catch (error) {
    rmSync(staging, { recursive: true, force: true });
    throw error;
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { exportPublic(process.argv[2]); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}

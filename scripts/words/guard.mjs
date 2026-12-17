import { readFileSync, readdirSync, lstatSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { Buffer } from 'node:buffer';
import ts from 'typescript';
import { admissionSources, admissionSourceFiles, speechInputs, generatedReceipts, tracedGameRegistries, gameRegistryPaths } from './generated-admission.mjs';
import { admitPuzzlePack } from './puzzle-admission.mjs';
import { exportTextViews, nativeCode } from './text-views.mjs';
import { tmpdir } from 'node:os';
import { privatePath } from './paths.mjs';
import { resolve, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { hermesMagic, hermesStrings, javascriptStrings, jsonStrings, jsonWordMaps, letterGrids, technicalString, htmlViews, svgViews, isSvgDocument, workletStrings, puzzleStrings, jsonUnits, chamoruValues, chamoruGrids, chamoruSource, shortWords, listString, proseTokens, tracedLibraryUnit, chamoruCharacters, requireGridLanguages, untracedLibraryUnit, validLanguage, singleLetterMatrix, teachingJSON, teachingRecordData } from './artifact-views.mjs';
import { normalizedText, densityScanner, densityThreshold, shortDensityWindow, shortDensityThreshold, decodedTextViews, wordTokens } from './density.mjs';
import { scanGrid } from './scan.mjs';
import { requireThat, digest, sha256, foldScan } from './core.mjs';
import { contentPolicy } from './policy.mjs';
import { authoredIdentifiers, dependencyIdentifiers, dependencyJavaScript, ownContentHash } from './identifier-provenance.mjs';

// Failure links find overlapping terms in one byte pass, including nested terms.
// Match both the single-byte and UTF-16LE string tables used by Hermes.
function rawTermMatcher(terms) {
  if(!terms.length)return ()=>new Set();
  const nodes=[{next:new Map(),fail:0,out:[]}];
  for(const [id,term] of terms.entries()) {
    let state=0;
    for(const c of term) {
      if(!nodes[state].next.has(c)) {nodes[state].next.set(c,nodes.length);nodes.push({next:new Map(),fail:0,out:[]});}
      state=nodes[state].next.get(c);
    }
    nodes[state].out.push(id);
  }
  const queue=[...nodes[0].next.values()];
  for(let head=0;head<queue.length;head++) {
    const state=queue[head];
    for(const [c,next] of nodes[state].next) {
      let fallback=nodes[state].fail;
      while(fallback && !nodes[fallback].next.has(c))fallback=nodes[fallback].fail;
      nodes[next].fail=nodes[fallback].next.get(c)??0;
      nodes[next].out.push(...nodes[nodes[next].fail].out);queue.push(next);
    }
  }
  return text=>{
    let state=0,index=0;const distinct=new Set();
    for(const c of text) {
      while(state && !nodes[state].next.has(c))state=nodes[state].fail;
      state=nodes[state].next.get(c)??0;
      index+=c.length;
      for(const id of nodes[state].out) {
        const start=index-terms[id].length;
        if(!/[\p{L}\p{M}]$/u.test(text.slice(Math.max(0,start-2),start)) && !/^[\p{L}\p{M}]/u.test(text.slice(index,index+2))) distinct.add(id);
      }

    }
    return new Set([...distinct].map(id=>terms[id]));
  };
}

function compactBroadShare(unit,broad) {
  const tokens=unit.flatMap(wordTokens);
  return tokens.filter(token=>broad(token).size).length/Math.max(1,tokens.length);
}
function broadPolicyTerms(policy) {
  return policy.scan.filter(w=>w.length>=5 && !(policy.chamoruSensitive??[]).some(s=>foldScan(s)===foldScan(w)));
}
function sensitiveText(value) {
  return normalizedText(value).replace(/['ʼ’]/g,'').replace(/\s+/g,' ').toUpperCase();
}

function byteViews(bytes) {
  const views=[bytes.toString('latin1'),bytes.toString('utf8'),bytes.toString('utf16le'),bytes.subarray(1).toString('utf16le')];
  return {views,uppers:views.map(text=>text.toUpperCase())};
}

// Metro's native asset names can lose extensions. A pack-shaped header must
// still go through the registered source codec, including malformed headers.
export function puzzleCarrier(bytes) {
  let start=bytes.subarray(0,3).equals(Buffer.from([0xef,0xbb,0xbf]))?3:0;
  while(start<bytes.length && [9,10,13,32].includes(bytes[start]))start++;
  if(bytes[start]!==0x7b)return false;
  const newline=bytes.indexOf(10,start),first=bytes.subarray(start,newline<0?bytes.length:newline).toString('utf8');
  try {const header=JSON.parse(first);return header && typeof header==='object' && typeof header.family==='string' && ('format' in header) && ('slot' in header || 'packs' in header);}
  catch {return false;}
}

/** Raw views are reserved for unconditional private-byte detection. */
export function artifactScanner(policy, library=[], teachings=[]) {
  const excluded=[...policy.scan,...policy.core,...policy.exact,...policy.lemmas,...(policy.chamoruSensitive??[])];
  const densityTerms=broadPolicyTerms(policy);
  const broad=rawTermMatcher([...new Set(densityTerms.map(normalizedText))]);
  const density=densityScanner(densityTerms),shortDensity=densityScanner(densityTerms,shortDensityWindow);
  const literal=rawTermMatcher([...new Set([...policy.core,...policy.exact,...policy.lemmas].map(normalizedText))]);
  return (bytes,name='artifact.bin',decodedPack,raw=byteViews(bytes)) => {
    const {uppers}=raw,decodedViews=exportTextViews(bytes),views=[...raw.views];
    if(decodedViews.length)views[1]=decodedViews[0];
    const isHermes=bytes.subarray(0,8).equals(hermesMagic) || /\.hbc$/i.test(name),isJavaScript=/\.(?:[cm]?js|bundle)$/i.test(name);
    let strings=[],keys=[],units=[],grids=[],sensitiveStrings=[],sensitiveGrids=[],wordMaps=[],semantic=true,densitySource;
    if(isHermes) strings=hermesStrings(bytes);
    else if(isJavaScript) ({strings,keys,units,grids,sensitiveStrings,sensitiveGrids,densitySource,wordMaps}=javascriptStrings(views[1],teachings));
    else if(decodedPack) {
      strings=puzzleStrings([decodedPack.payloads,decodedPack.speech]);keys=puzzleStrings(decodedPack.metadata);grids=letterGrids(decodedPack.payloads);
      units=(decodedPack.rows??[]).map(row=>puzzleStrings(row).filter(shortWords));
      for(const row of decodedPack.rows??[])if(row.payload)requireGridLanguages(row.payload,row.language??decodedPack.metadata?.language);sensitiveStrings=chamoruValues(decodedPack.rows??[]);sensitiveGrids=chamoruGrids(decodedPack.rows??[]);
    }
    else if(/\.(?:json|lipuzzle|webmanifest)$/i.test(name)) {
      let value;
      try {value=JSON.parse(views[1]);} catch {requireThat(false,'Cannot parse exported JSON');}
      if(/\.json$/.test(name))wordMaps=jsonWordMaps(value);
      requireGridLanguages(value);strings=jsonStrings(value);units=jsonUnits(value);grids=letterGrids(value);sensitiveStrings=chamoruValues(value,false,teachings);sensitiveGrids=chamoruGrids(value);
    } else if(/\.svg$/i.test(name)) ({strings,keys,units,grids,sensitiveStrings,sensitiveGrids}=svgViews(views[1],teachings));
    else if(/\.html$/i.test(name)) ({strings,keys,units,grids,sensitiveStrings,sensitiveGrids}=htmlViews(views[1],teachings));
    else {
      for(const text of decodedViews) {
        try {const value=JSON.parse(text);requireGridLanguages(value);strings.push(...jsonStrings(value));units.push(...jsonUnits(value));grids.push(...letterGrids(value));sensitiveStrings.push(...chamoruValues(value,false,teachings));} catch(e) {if(e.message.includes('language'))throw e;const lines=text.split(/\r?\n/);strings.push(...(lines.length>1?[text,...lines]:lines));}
      }
    }
    const hardHermesFailure=isHermes && strings.some(text=>literal(normalizedText(text)).size>0);
    strings.push(...decodedTextViews(strings));
    const densityEntries=[...strings];
    if(bytes.subarray(0,8).equals(hermesMagic) || /\.(?:[cm]?js|bundle)$/i.test(name)) {
      const parsed=workletStrings(strings);strings=parsed.strings;keys.push(...parsed.keys);units.push(...parsed.units);grids.push(...parsed.grids);sensitiveStrings.push(...parsed.sensitiveStrings);sensitiveGrids.push(...parsed.sensitiveGrids);
    }
    const textViews=[...decodedViews,...densityEntries,...strings,...keys,...(densitySource?[densitySource]:[]),...(decodedPack?[JSON.stringify(decodedPack)]:[])];
    // Joining decoded strings preserves words split by encoded punctuation without
    // concatenating letter runs from separate string-table entries.
    if(!isHermes && !isJavaScript)textViews.push([...strings,...keys].join(' '));
    textViews.push(...textViews.filter(text=>text.includes('\\')).map(text=>text.replace(/\\[bBdDsSwW]/g,' ')));
    const densityMaximum=textViews.reduce((maximum,text)=>Math.max(maximum,density(text)),0);
    const shortDensityMaximum=textViews.reduce((maximum,text)=>Math.max(maximum,shortDensity(text)),0);
    const originalStrings=[...strings],displayStrings=[];
    const vector=isSvgDocument;
    sensitiveStrings=sensitiveStrings.filter(text=>!vector(text));
    for(const text of strings) {
      if(vector(text)) {const parsed=svgViews(text,teachings);displayStrings.push(...parsed.strings);keys.push(...parsed.keys);units.push(...parsed.units);grids.push(...parsed.grids);sensitiveStrings.push(...parsed.sensitiveStrings,...parsed.strings.filter(chamoruCharacters));sensitiveGrids.push(...parsed.sensitiveGrids);}
      else displayStrings.push(text);
    }
    strings=displayStrings;
    grids=grids.filter(grid=>!tracedLibraryUnit(grid.wordUnit??[],library));
    requireThat(grids.every(grid=>!grid.wordUnit || grid.supplemental || (!grid.languagePresent || validLanguage(grid.language)) && (/^(?:cells|grid|board|rows)$/i.test(grid.container??'') || validLanguage(grid.language) || singleLetterMatrix(grid) && !grid.puzzle && !grid.languagePresent)),'JavaScript grid needs a recognised container or language declaration');
    sensitiveGrids.push(...grids.filter(grid=>!grid.languageDeclared && !grid.supplemental));
    // Binary media retains unconditional blob/hash/canary checks.
    if(!bytes.subarray(0,8).equals(hermesMagic) && !/\.(?:[cm]?js|bundle|json|lipuzzle|webmanifest)$/i.test(name))sensitiveStrings.push(...strings.filter(chamoruCharacters));
    const leakStrings=[...strings,...keys];
    const contentStrings=new Set(strings);
    const stringHits=leakStrings.filter(text=>!technicalString(text) || /^[A-Z0-9]+(?:_[A-Z0-9]+)+$/.test(text)).map(text=>({sha256:sha256(text),advisory:contentStrings.has(text)&&!technicalString(text),listShaped:listString(text,excluded),broad:[...broad(normalizedText(text))],literal:contentStrings.has(text)&&!technicalString(text)?[...literal(normalizedText(text))]:[]}));
    const unitHits=units.map(unit=>{const remaining=untracedLibraryUnit(unit,library);return {sha256:sha256(JSON.stringify(unit)),origin:unit.origin,listShaped:!proseTokens(remaining,excluded) && (!unit.compact || compactBroadShare(remaining,broad)>=(unit.catalog?0.5:0.25)),broad:remaining.filter(text=>!technicalString(text)).flatMap(text=>[...broad(normalizedText(text))]),literal:[]};});
    return {views,uppers:[...uppers,...originalStrings.map(text=>text.toUpperCase()),...strings.map(text=>text.toUpperCase())],strings,grids,sensitiveStrings,sensitiveGrids,semantic,stringHits,unitHits,wordMaps,hardHermesFailure,densityMaximum,shortDensityMaximum,broadHits:new Set(stringHits.flatMap(s=>s.broad)),literalHits:new Set(stringHits.flatMap(s=>s.literal))};
  };
}

/** Reads raw bytes, including Hermes' string table.
 * @param {string} directory
 * @param {any} [policy]
 * @param {any[]} [privateReceipts]
 */
export function guardTree(directory, policy = {scan:[],core:[],exact:[],lemmas:[],chamoruSensitive:[],canaries:[]}, privateReceipts = [], options = {}) {
  const root=resolve(directory);
  const groups=['scan','core','exact','lemmas','chamoruSensitive','canaries'].map(k=>policy[k] ?? []);
  const hashes=new Set([digest([...policy.scan].sort()),digest(policy),digest(contentPolicy(policy)),...groups.filter(a=>a.length).map(a=>digest([...a].sort())),...privateReceipts.flatMap(r=>[r.scanListSha256,r.vocabularySha256,r.policySha256])].filter(Boolean));
  const blobs=groups.filter(a=>a.length).flatMap(a=>[JSON.stringify(a),...(a.length>1?[a.join('\n')]:[])]);
  const bannedNames=/(?:^|\/)(?:private|scan-list|block-list|review-[ab])(?:[/.]|$)|\.private\.|\.queue\.json$|reconcil|\.draft\.|sources\.lock\.json$/i;
  const findings=[],advisories=[];let files=0,termExceptionsUsed=0,densityMaximum=0,shortDensityMaximum=0;
  const basenameMatcher=rawTermMatcher([...policy.core,...policy.exact,...policy.lemmas].map(normalizedText));
  const literalBasename=name=>basenameMatcher(normalizedText(name.split('/').at(-1).replace(/(?:[.-][a-f0-9]{32})?\.[^.]+$/i,'')));
  const policyNames=rawTermMatcher([...policy.scan,...policy.core,...policy.exact,...policy.lemmas].map(normalizedText));
  const policyTokens=entry=>wordTokens(entry).filter(token=>policyNames(token).size);
  const hardTerms=new Set([...policy.core,...policy.exact,...policy.lemmas].map(normalizedText));
  const broadMapTerms=new Set(broadPolicyTerms(policy).map(normalizedText));
  const mapTerms=keys=>[...new Set(keys.flatMap(wordTokens).filter(token=>broadMapTerms.has(token)))];
  function mapListHit(map) {
    const broad=mapTerms(map.keys);
    const listShaped=broad.length>=3;
    return {origin:listShaped?map.origin?.():undefined,listShaped,broad};
  }
  let admission;
  let identifiers=new Map(),dependencies=new Map();
  const tracedIdentifiersUsed=new Set(),dependencyIdentifiersUsed=new Set();
  function traceMapKey(entry,tokens) {
    const source=identifiers.get(entry),dependency=dependencies.get(entry);
    if((source || dependency) && !tokens.some(token=>hardTerms.has(token))) {
      if(source)tracedIdentifiersUsed.add(entry);else dependencyIdentifiersUsed.add(entry);
      admission?.exports.push({identifier:entry,source:source??dependency});
      return true;
    }
    return false;
  }
  function admitted(entry,tokens=policyTokens(entry)) {
    if(!admission){const sources=admissionSources(sourceRoot);admission={sources,receipts:[],exports:[]};}
    // Identifiers never vouch for vocabulary, even when the whole key is known.
    // Only policy-matching tokens need provenance; other id components are free.
    if(!tokens.every(token=>admission.sources.words.has(token)))return false;
    admission.exports.push(...tokens.map(word=>({word,source:admission.sources.words.get(word)})));
    return true;
  }
  function admittedFilename(stem) {
    return admitted(stem);
  }
  const sensitive=rawTermMatcher((policy.chamoruSensitive??[]).map(sensitiveText));
  const sourceRoot=resolve(options.sourceRoot??process.cwd());
  let sourceFiles=0;
  const teachings=[],teachingIds=new Set(),allowances=policy.chamoruTeachingAllowances??[];
  requireThat(Array.isArray(allowances) && allowances.every(rule=>typeof rule.entryId==='string' && Array.isArray(rule.terms) && rule.terms.length>0 && rule.terms.every(term=>typeof term==='string' && term.length>0) && typeof rule.reason==='string' && rule.reason.trim().length>0),'Invalid CHamoru teaching allowance');
  const teachingFold=text=>foldScan(text).replaceAll('ʼ','');
  // Bundles erase the language tag. Pair the artifact with its exact exporting
  // source tree and scan source-backed terms and explicitly tagged records.
  function sourceScan(dir) {
    if(!existsSync(dir))return;
    requireThat(!lstatSync(dir).isSymbolicLink(),'Symlink in CHamoru source tree');
    for(const entry of readdirSync(dir,{withFileTypes:true})) {
      const path=join(dir,entry.name),name=relative(sourceRoot,path).replaceAll('\\','/');
      requireThat(!entry.isSymbolicLink(),'Symlink in CHamoru source tree');
      if(entry.isDirectory())sourceScan(path);
      else if(/\.(?:[cm]?[jt]sx?|json)$/.test(name)) {
        const text=readFileSync(path,'utf8');
        if(!/chamoru[^/]*\.(?:[jt]sx?|json)$/i.test(name) && !/(?:language|lang|locale|ChamoruWord)|\bterm\s*:/.test(text) && !(/src\/learn\//.test(name) && /\bterm\b/.test(text)) && !chamoruCharacters(text))continue;
        sourceFiles++;
        const view=/\.json$/.test(name) ? (/src\/learn\/content\/chamoru[^/]*\.json$/i.test(name) || /src\/learn\//.test(name) && teachingRecordData(JSON.parse(text))?teachingJSON(JSON.parse(text)):{strings:chamoruValues(JSON.parse(text)),grids:chamoruGrids(JSON.parse(text))}) : chamoruSource(text,name);
        for(const entry of view.teachingEntries??[]) {
          requireThat(!teachingIds.has(entry.id),'Duplicate CHamoru teaching id');teachingIds.add(entry.id);
          const allowance=name==='src/learn/content/chamoru.ts' && allowances.find(rule=>rule.entryId===entry.id && rule.terms.includes(entry.term) && Object.values(entry.fields).every(value=>typeof value==='string') && !Object.keys(entry.fields).some(key=>['kind','cells','grid','board','rows','words','spelling'].includes(key)));
          const remaining=(policy.chamoruSensitive??[]).filter(term=>!allowance || teachingFold(entry.term)!==teachingFold(term));
          const check=rawTermMatcher(remaining.map(sensitiveText));
          if(entry.strings.some(text=>check(sensitiveText(text)).size))findings.push(`${name}:blocked-chamoru-source`);
          else if(allowance)teachings.push(entry);
        }
        if(view.strings.some(text=>sensitive(sensitiveText(text)).size) || view.grids.some(grid=>scanGrid(grid,(policy.chamoruSensitive??[]).map(foldScan)).length))findings.push(`${name}:blocked-chamoru-source`);
      }
    }
  }
  // Exceptions identify a reviewed term collision in a narrow artifact path,
  // never an entire file. A changed app bundle still receives every check.
  requireThat(policy.artifactTermExceptions===undefined,'Legacy artifact term exceptions are forbidden');
  const pathMatches=(pattern,name)=>new RegExp('^'+pattern.split('*').map(escape).join('[^/]*')+'$').test(name);
  const escape=w=>w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const stringExceptions=policy.artifactStringExceptions??[];
  requireThat(Array.isArray(stringExceptions),'Invalid artifact string exceptions');
  for(const rule of stringExceptions) {
    requireThat(typeof rule.path==='string' && !rule.path.includes('..') && !rule.path.startsWith('/') && Array.isArray(rule.strings),'Invalid artifact string exception path');
    for(const item of rule.strings) {
      requireThat(/^[a-f0-9]{64}$/.test(item.sha256) && Number.isSafeInteger(item.occurrences) && item.occurrences>0 && Array.isArray(item.terms) && item.terms.length>0,'Invalid artifact string exception');
      for(const e of item.terms) requireThat(e.check==='broad' && ![...policy.core,...policy.exact,...policy.lemmas].some(term=>term.toUpperCase()===e.term?.toUpperCase()) && typeof e.term==='string' && e.term.length>0 && typeof e.reason==='string' && e.reason.trim().length>0 && typeof e.evidence==='string' && e.evidence.trim().length>0,'Unreviewed artifact string exception');
    }
  }
  const sensitiveOnly=new Set((policy.chamoruSensitive??[]).map(foldScan));
  const gridTerms=[...new Set([...policy.scan.filter(w=>!sensitiveOnly.has(foldScan(w))),...policy.core,...policy.exact,...policy.lemmas].map(foldScan).filter(w=>/^[A-Z]{3,40}$/.test(w)))];
  const hardGridTerms=[...new Set([...policy.core,...policy.exact,...policy.lemmas].map(foldScan))];
  const entries=[];
  function collect(dir) {
    for(const entry of readdirSync(dir,{withFileTypes:true})) {
      const path=join(dir,entry.name),name=relative(root,path).replaceAll('\\','/');
      requireThat(!lstatSync(path).isSymbolicLink(),'Symlink in export tree');
      if(entry.isDirectory()) {if(bannedNames.test(name))findings.push(name);collect(path);}
      else entries.push({path,name,bytes:readFileSync(path)});
    }
  }
  requireThat(!lstatSync(root).isSymbolicLink(),'Symlink in export tree');
  collect(root);
  if((policy.chamoruSensitive??[]).length && (allowances.length>0 || entries.some(e=>e.bytes.subarray(0,8).equals(hermesMagic) || /\.(?:[cm]?js|bundle|hbc|html)$/.test(e.name)))) {
    requireThat(existsSync(join(sourceRoot,'src/learn/content/chamoru.ts')),'CHamoru source companion required for bundle scan');
    for(const dir of ['src','content','scripts/learn'])sourceScan(join(sourceRoot,dir));
  }
  let library=[];
  if(entries.some(e=>/\.(?:[cm]?js|bundle|json)$/.test(e.name) && /(?:["']?(?:items|index)["']?)\s*:\s*\[/.test(e.bytes.toString('utf8'))) && existsSync(join(sourceRoot,'src/library/search.ts')) && (existsSync(join(sourceRoot,'content/library/items.json')) || existsSync(join(sourceRoot,'src/library/catalog.generated.json')))) {
    const runner=fileURLToPath(new URL('./library-source.mjs',import.meta.url));
    const result=spawnSync(process.execPath,['--experimental-strip-types',runner],{cwd:sourceRoot,encoding:'utf8',maxBuffer:64*1024*1024,timeout:120000});
    requireThat(result.status===0,'Cannot derive Library token provenance');
    library=JSON.parse(result.stdout);
  }
  const scan=artifactScanner(policy,library,teachings);
  const sourceExceptions=policy.sourceUnitExceptions??[];
  requireThat(Array.isArray(sourceExceptions),'Invalid source unit exceptions');
  const sourceInputs=admissionSourceFiles(sourceRoot),sourceBindings=[];
  const registryBindings=[...tracedGameRegistries(sourceRoot)].map(([path,ids])=>({path,sha256:sha256(JSON.stringify(ids)),signature:javascriptStrings('const ids='+JSON.stringify(ids)+';').units[0].origin.signature}));
  function admitRegistryUnits(hits,name,source=false) {
    // Bind the complete JSON array, including IDs omitted from short-word views
    // (digits and 65-80 character Challenge IDs are valid generator inputs).
    const sourceHash=source && gameRegistryPaths.includes(name)?sha256(JSON.stringify(JSON.parse(sourceInputs.get(name)))):null;
    for(const hit of hits)for(const binding of registryBindings) {
      if(source ? name===binding.path && sourceHash===binding.sha256 : /\.(?:[cm]?js|bundle)$/i.test(name) && passedSources.has(binding.path) && hit.origin?.signature===binding.signature) {
        // Only the complete traced array's broad-list view is admitted. Individual
        // strings, hard terms, private bytes and density checks remain untouched.
        hit.broad=[];
      }
    }
  }
  const registryPath='src/challenge/registry.generated.ts',registryFile=join(sourceRoot,registryPath);
  if(existsSync(registryFile))sourceInputs.set(registryPath,readFileSync(registryFile));
  for(const rule of sourceExceptions) {
    requireThat(typeof rule.path==='string' && /^src\/.+\.[cm]?[jt]sx?$/.test(rule.path) && !rule.path.split('/').some(part=>['','..','.'].includes(part)) && !/[\\*]/.test(rule.path) && Array.isArray(rule.units) && rule.units.length>0,'Invalid source unit exception path');
    const bytes=sourceInputs.get(rule.path);
    const parsed=bytes?javascriptStrings(bytes.toString('utf8'),[],rule.path):null;
    const origins=parsed?[...parsed.units.map(unit=>unit.origin),...parsed.wordMaps.map(map=>map.origin())]:[];
    for(const item of rule.units) {
      requireThat(/^[a-f0-9]{64}$/.test(item.sha256) && Number.isSafeInteger(item.occurrences) && item.occurrences>0 && Array.isArray(item.terms) && item.terms.length>0,'Invalid source unit exception');
      for(const e of item.terms)requireThat(e.check==='broad' && typeof e.term==='string' && policy.scan.some(term=>normalizedText(term)===normalizedText(e.term)) && ![...policy.core,...policy.exact,...policy.lemmas].some(term=>normalizedText(term)===normalizedText(e.term)) && typeof e.reason==='string' && e.reason.trim().length>0 && typeof e.evidence==='string' && e.evidence.trim().length>0,'Unreviewed source unit exception');
      const matches=new Map(origins.filter(origin=>origin.sourceSha256===item.sha256).map(origin=>[origin.offset,origin]));
      requireThat(matches.size===item.occurrences,'Stale source unit exception');
      const terms=new Set(item.terms.map(e=>normalizedText(e.term)));
      for(const origin of matches.values()) {
        const view=scan(Buffer.from('const reviewedUnit='+bytes.toString('utf8').slice(origin.offset,origin.end)+';'), 'source.js');
        const hits=[...view.unitHits,...view.wordMaps.map(mapListHit)];
        requireThat(hits.some(hit=>hit.origin?.signature===origin.signature && hit.listShaped && new Set(hit.broad).size>=3 && terms.size===new Set(hit.broad).size && hit.broad.every(term=>terms.has(term))),'Unused source unit exception terms');
      }
      requireThat(!sourceBindings.some(binding=>binding.path===rule.path && binding.item.sha256===item.sha256),'Duplicate source unit exception');
      sourceBindings.push({path:rule.path,item,terms,signatures:new Set([...matches.values()].map(origin=>origin.signature))});
    }
  }
  let sourceUnitExceptionsUsed=0,exportedSourceUnitExceptionsUsed=0;
  function reviewedSourceUnits(hits,bindings,source=false) {
    const used=new Map();
    for(const hit of hits) {
      if(!hit.listShaped || !hit.origin)continue;
      for(const binding of bindings) {
        if(!binding.signatures.has(hit.origin.signature))continue;
        const origins=used.get(binding)??new Set(),identity=hit.origin;
        if(!origins.has(identity) && origins.size>=binding.item.occurrences)continue;
        if(new Set(hit.broad).size!==binding.terms.size || !hit.broad.every(term=>binding.terms.has(term)))continue;
        if(!origins.has(identity)) {if(source)sourceUnitExceptionsUsed++;else exportedSourceUnitExceptionsUsed++;}
        origins.add(identity);used.set(binding,origins);hit.reviewedSourceUnit=true;break;
      }
    }
  }
  // Check the authored strings where the derived tokens originated. These
  // receive the same literal/list-shaped string checks as exported prose.
  for(const item of library)for(const text of [...item.source,...item.sourceUnits]) {
    const view=scan(Buffer.from(JSON.stringify({language:'en',text})),'source.json');
    if(view.literalHits.size || [...view.stringHits,...view.unitHits].some(hit=>hit.listShaped && new Set(hit.broad).size>=3))findings.push('content/library:blocked-source-text');
  }
  // Admission inputs get the same literal, list and density rules as exports,
  // including unreachable src files. A pasted list fails before generation.
  const passedSources=new Set();
  for(const [name,bytes] of sourceInputs) {
    const before=findings.length;
    const code=/\.[cm]?[jt]sx?$/.test(name);
    const text=name.endsWith('.py')?JSON.stringify(Object.fromEntries(speechInputs(sourceRoot).find(input=>input.path===name).entries)):code?ts.transpileModule(bytes.toString('utf8'),{fileName:name,compilerOptions:{target:ts.ScriptTarget.ESNext,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText:bytes;
    const view=scan(Buffer.from(text),code?'source.js':name.endsWith('.py')?'source.json':name);
    const bindings=sourceBindings.filter(binding=>binding.path===name);
    if(bindings.length)reviewedSourceUnits([...view.unitHits,...view.wordMaps.map(mapListHit)],bindings,true);
    if(gameRegistryPaths.includes(name) && !registryBindings.some(binding=>binding.path===name))findings.push(name+':blocked-source-list');
    admitRegistryUnits(view.unitHits,name,true);
    if(gameRegistryPaths.includes(name) && (view.strings.some(text=>sensitive(sensitiveText(text)).size) || hashes.has(sha256(bytes)) || view.uppers.some(upper=>[...hashes].some(h=>upper.includes(h.toUpperCase())) || blobs.some(b=>upper.includes(b.toUpperCase())))))findings.push(name+':blocked-source-literal');
    if(view.literalHits.size || view.hardHermesFailure)findings.push(name+':blocked-source-literal');
    if([...view.stringHits,...view.unitHits].some(hit=>!hit.reviewedSourceUnit && hit.listShaped && new Set(hit.broad).size>=3))findings.push(name+':blocked-source-list');
    if(view.densityMaximum>densityThreshold || view.shortDensityMaximum>shortDensityThreshold)findings.push(name+':blocked-source-density');
    if(findings.length===before)passedSources.add(name);
  }
  identifiers=authoredIdentifiers(sourceInputs,passedSources);
  dependencies=dependencyIdentifiers(sourceRoot,policy.dependencyIdentifierProvenance??[],(bytes,name)=>{
    const view=scan(Buffer.from(dependencyJavaScript(bytes,name)),'source.js');
    return !view.literalHits.size && !view.hardHermesFailure && ![...view.stringHits,...view.unitHits].some(hit=>hit.listShaped && new Set(hit.broad).size>=3) && view.densityMaximum<=densityThreshold && view.shortDensityMaximum<=shortDensityThreshold;
  });
  // Validate all speech inputs even when an export has only prefixed identifiers.
  if(!findings.length){
    const sources=admissionSources(sourceRoot);admission={sources,receipts:generatedReceipts(sourceRoot,sources),exports:[]};
    for(const receipt of admission.receipts)if(receipt.entries.some(entry=>!admitted(entry.identifier??entry.word)))findings.push('generated-'+receipt.generator+':untraced-word-map');
  }
  const packs=entries.filter(e=>/\.lipuzzle$/i.test(e.name) || puzzleCarrier(e.bytes));
  if(packs.length) {
    const runner=fileURLToPath(new URL('./decode-packs.mjs',import.meta.url));
    const result=spawnSync(process.execPath,['--import',resolve(sourceRoot,'scripts/puzzles/register.mjs'),runner],{input:JSON.stringify(packs.map(e=>e.bytes.toString('utf8'))),encoding:'utf8',maxBuffer:64*1024*1024,timeout:120000,cwd:sourceRoot});
    requireThat(result.status===0,'Cannot decode exported puzzle packs');
    const decoded=JSON.parse(result.stdout);
    packs.forEach((e,i)=>{e.decoded=decoded[i];const pack=e.decoded,receipt=admitPuzzlePack(sourceRoot,pack.metadata?.header?.family??'',pack.metadata?.engine??'',pack.rows??[]);if(receipt)admission?.receipts.push(receipt);});
  }
  for(const {name,bytes,decoded} of entries) {
      files++;
      const fileHash=sha256(bytes),raw=byteViews(bytes);
      if(bannedNames.test(name) || hashes.has(fileHash) || raw.uppers.some(upper=>[...hashes].some(h=>upper.includes(h.toUpperCase())) || blobs.some(b=>upper.includes(b.toUpperCase())))) {findings.push(name);continue;}
      if((policy.canaries??[]).some(word=>raw.uppers.some(upper=>upper.includes(word.toUpperCase())))) {findings.push(`${name}:canary`);continue;}
      // Compiled code belongs only in a packed native app. Its raw bytes were checked above, like any other media.
      if(!options.nativeApp && nativeCode(bytes)) {findings.push(`${name}:unexpected-native-code`);continue;}
      // Bytecode string storage is not guaranteed to begin at an even offset.
      let scanned;try {scanned=scan(bytes,name,decoded,raw);}catch(e){throw new Error(name+': '+e.message);}
      const {uppers,broadHits,literalHits,grids,sensitiveStrings,sensitiveGrids,semantic,stringHits,unitHits,wordMaps}=scanned;
      options.observeDensity?.({fileSha256:fileHash,long:scanned.densityMaximum,short:scanned.shortDensityMaximum});
      densityMaximum=Math.max(densityMaximum,scanned.densityMaximum);
      shortDensityMaximum=Math.max(shortDensityMaximum,scanned.shortDensityMaximum);
      if(scanned.densityMaximum>densityThreshold || scanned.shortDensityMaximum>shortDensityThreshold)findings.push(`${name}:broad-density`);
      if(scanned.hardHermesFailure)findings.push(`${name}:blocked-literal`);
      const opaqueName=ownContentHash(name,bytes);
      if(!opaqueName && literalBasename(name).size)findings.push(`${name}:blocked-literal`);
      const stem=name.split('/').at(-1).replace(/(?:[.-][a-f0-9]{32})?\.[^.]+$/i,'');
      if(!opaqueName && policyTokens(stem).length && !admittedFilename(stem))findings.push('artifact-'+fileHash+':untraced-word-file');
      const mapHits=[];
      for(const map of wordMaps) {
        const identifierKeys=[];
        for(const key of map.keys) {
          const tokens=policyTokens(key);
          if(!tokens.length || admitted(key,tokens))continue;
          if(traceMapKey(key,tokens))identifierKeys.push(key);
          else findings.push('artifact-'+fileHash+':untraced-word-map');
        }
        // Identifier tracing must not substitute for review of a whole list.
        if(mapTerms(identifierKeys).length>=3)mapHits.push(mapListHit(map));
      }
      if(sensitiveStrings.some(text=>sensitive(sensitiveText(text)).size)) findings.push(`${name}:blocked-chamoru`);
      if(grids.some(grid=>scanGrid(grid,grid.supplemental?hardGridTerms:gridTerms).length) || sensitiveGrids.some(grid=>scanGrid(grid,(policy.chamoruSensitive??[]).map(foldScan)).length)) findings.push(`${name}:blocked-grid`);
      if (bannedNames.test(name) || hashes.has(fileHash) || uppers.some(upper=>[...hashes].some(h=>upper.includes(h.toUpperCase())) || blobs.some(b=>upper.includes(b.toUpperCase())))) findings.push(name);
      if(semantic) {
        broadHits.clear();literalHits.clear();
        const seen=new Map(),scoped=new Map();
        for(const rule of stringExceptions) if(pathMatches(rule.path,name)) for(const item of rule.strings) {
          const rows=scoped.get(item.sha256)??[];rows.push(item);scoped.set(item.sha256,rows);
        }
        for(const hit of [...stringHits,...unitHits]) {
          const occurrence=(seen.get(hit.sha256)??0)+1;if(hit.listShaped)seen.set(hit.sha256,occurrence);
          const reviewed={broad:new Set(),literal:new Set()};
          for(const item of scoped.get(hit.sha256)??[]) {
            if(hit.listShaped && occurrence<=item.occurrences) for(const e of item.terms) reviewed[e.check].add(e.term.toUpperCase());
          }
          for(const [check,hits] of [['broad',broadHits],['literal',literalHits]]) for(const term of hit[check]) {
            if(reviewed[check].has(term)) {termExceptionsUsed++;hit[check]=hit[check].filter(t=>t!==term);} else hits.add(term);
          }
        }
      }
      reviewedSourceUnits([...unitHits,...mapHits],sourceBindings);
      admitRegistryUnits(unitHits,name);
      if([...stringHits,...unitHits,...mapHits].some(hit=>!hit.reviewedSourceUnit && hit.listShaped && new Set(hit.broad).size>=3)) findings.push(`${name}:partial-list`);
      for(const hit of stringHits)if(hit.advisory && hit.broad.length && !advisories.some(row=>row.stringSha256===hit.sha256))advisories.push({file:name,stringSha256:hit.sha256,terms:hit.broad});
      if(literalHits.size) findings.push(`${name}:blocked-literal`);
      for(const word of policy.canaries??[]) if(uppers.some(upper=>upper.includes(word.toUpperCase()))) findings.push(`${name}:canary`);

  }
  let advisoryFile;
  if(advisories.length) {
    const directory=privatePath(options.advisoryDirectory??process.env.LITTLE_ISLAND_WORD_ADVISORY_DIR??join(tmpdir(),'little-island-word-review'));
    mkdirSync(directory,{recursive:true,mode:0o700});
    advisoryFile=join(mkdtempSync(join(directory,'scan-')),'advisories.private.json');
    writeFileSync(advisoryFile,JSON.stringify({schemaVersion:1,artifactRoot:root,advisories},null,2)+'\n',{mode:0o600,flag:'wx'});
  }
  let generatedAdmissionFile;
  if(admission) {
    const directory=privatePath(options.advisoryDirectory??process.env.LITTLE_ISLAND_WORD_ADVISORY_DIR??join(tmpdir(),'little-island-word-review'));mkdirSync(directory,{recursive:true,mode:0o700});
    generatedAdmissionFile=join(mkdtempSync(join(directory,'admission-')),'receipt.private.json');
    writeFileSync(generatedAdmissionFile,JSON.stringify({schemaVersion:1,sourceRoot,receipts:admission.receipts,exports:admission.exports})+'\n',{flag:'wx',mode:0o600});
  }
  requireThat(findings.length===0,`Private word data leaked: ${[...new Set(findings)].map(f=>f.startsWith('artifact-')?f:'artifact-'+sha256(f)+(f.includes(':')?':'+f.split(':').at(-1):'')).join(', ')}`);
  return {passed:true,files,generatedAdmissionFile,termExceptionsUsed,sourceUnitExceptionsUsed,exportedSourceUnitExceptionsUsed,tracedIdentifiersUsed:tracedIdentifiersUsed.size,dependencyIdentifiersUsed:dependencyIdentifiersUsed.size,densityMaximum,shortDensityMaximum,privateHashesChecked:hashes.size,policyDataChecked:policy.scan.length>0,sourceFiles,advisoryCount:advisories.length,advisoryFile};
}

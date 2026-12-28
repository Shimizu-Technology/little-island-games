"""Build-time neural speech. Models and Python environment stay outside the app.

Kokoro-82M v1.0 (Apache-2.0), kokoro-onnx (MIT). No child data or network
playback. Complete warm/calm banks must be published before a release.
Usage: <venv>/bin/python scripts/generate-neural-audio.py --model-dir <path>
"""
from pathlib import Path
import argparse, concurrent.futures, hashlib, json, os, re, subprocess, tempfile, time, shutil

ROOT = Path(__file__).resolve().parent.parent
VOICES = {'warm': 'af_heart', 'calm': 'af_bella'}
VOICE_FILE_SHA256 = "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d"
MODEL = None

def initialize(model_dir, data_dir):
    global MODEL
    import onnxruntime as rt
    from kokoro_onnx import Kokoro
    from kokoro_onnx.config import EspeakConfig
    options = rt.SessionOptions()
    options.intra_op_num_threads = 2
    options.inter_op_num_threads = 1
    session = rt.InferenceSession(str(Path(model_dir)/'kokoro-v1.0.onnx'), options, providers=['CPUExecutionProvider'])
    MODEL = Kokoro.from_session(session, str(Path(model_dir)/'voices-v1.0.bin'), espeak_config=EspeakConfig(data_path=data_dir))

def legacy_spoken(text):
    # Only for verifying cache migration from the first build13 generation.
    for old,new in [(' × ', ' times '), (' + ', ' plus '), (' − ', ' minus '), (' = ', ' equals '), ('→', ' right '), ('←', ' left '), ('↓', ' down '), ('↑', ' up '), ('|', ' '), ('CHamoru', 'Chamorro')]:
        text = text.replace(old,new)
    return re.sub(r'(?<=[=+−×\d ])\?(?=[ =+−×\d])', 'blank', text)

def spoken(text):
    # Resolve equation blanks before replacing operators. Sentence question
    # marks stay punctuation; a trailing equation blank must be spoken too.
    text=re.sub(r'\?(?=\s*[=+−×-])|(?<=[=+−×-])\s*\?', ' blank ', text)
    text=re.sub(r'[ \t]+', ' ', text)
    for old,new in [(' × ', ' times '), (' + ', ' plus '), (' − ', ' minus '), (' - ', ' minus '), (' = ', ' equals '), ('→', ' right '), ('←', ' left '), ('↓', ' down '), ('↑', ' up '), ('|', ' '), ('CHamoru', 'Chamorro')]:
        text=text.replace(old,new)
    # Spoken forms for printed words the voice misreads (checked by local
    # transcription): a stretched "Whaaat?" was heard as the name "Wyatt",
    # and isiZulu "uGogo" (grandmother) as "you go-go".
    text=re.sub(r'\bWhaa+t\?', 'What?!', text)
    text=re.sub(r'\buGogo\b', 'oo-Go-go', text)
    # The beach-ball buddy "Bibi" was heard as "Bibai" in both voices; the name is read "BEE-bee".
    text=re.sub(r'\bBibi\b', 'Bee-bee', text)
    # Inquiry units (S1a): "AU" was heard as "1.0", and kg/N/m/s² are letters to a child's ear. Speak the unit words.
    text=re.sub(r'(?<![.\d])\b1 kg\b', '1 kilogram', text)
    text=re.sub(r'(?<=\d) kg(?= (?:crate|mass)\b)', ' kilogram', text)
    text=re.sub(r'(?<=\d) kg\b', ' kilograms', text)
    text=re.sub(r'(?<![.\d])\b1 N\b', '1 newton', text)
    text=re.sub(r'(?<=\d) N\b', ' newtons', text)
    text=re.sub(r'(?<![.\d])\b(1|One|each|per) AU\b', r'\1 astronomical unit', text)
    text=re.sub(r'(?<=\d) AU\b|\bboth AU\b', lambda m: 'both astronomical units' if m.group(0).startswith('both') else ' astronomical units', text)
    text=re.sub(r'(?<![A-Za-z0-9_])m/s²', 'meters per second squared', text)
    # A short label ending in "Faith." was heard as "face"; exclaiming keeps the "th".
    text=re.sub(r'^Our Catholic Faith\.$', 'Our Catholic Faith!', text)
    return text.strip()

def input_digest(text,voice,model_hash,legacy=False):
    parts=[text,VOICES[voice],0.95,model_hash,'loudnorm-20-3-7-v1']
    if not legacy: parts.append(spoken(text))
    return hashlib.sha256(json.dumps(parts,ensure_ascii=False).encode()).hexdigest()

def unknown_clips(items, records, root=ROOT):
    """Clips on disk whose bytes the receipt doesn't know: the receipt is older than the voices that ship."""
    unknown = []
    for voice, key, _text, _digest in items:
        target = root/'assets/audio'/('' if voice == 'warm' else 'calm')/f'{key}.m4a'
        if target.exists() and records.get(voice, {}).get(key, {}).get('sha256') != hashlib.sha256(target.read_bytes()).hexdigest():
            unknown.append(f'{voice}/{key}')
    return unknown

def stop_if_unknown(items, records, receipt, root=ROOT):
    """Stops before anything is written when the receipt would record clips again that already ship."""
    unknown = unknown_clips(items, records, root)
    if not unknown: return
    if not Path(receipt).exists():
        raise SystemExit(f'{receipt} does not exist, so every clip that already ships would be recorded again. '
                         'Give the newest full-bank receipt, or pass --record-again to replace them on purpose.')
    clips = '1 clip that already ships' if len(unknown) == 1 else f'{len(unknown)} clips that already ship'
    raise SystemExit(f'{receipt} is out of date: it does not know {clips}, such as {unknown[0]}, and would record them again. '
                     'Start from the newest full-bank receipt, or pass --record-again to replace them on purpose.')

def _top_level_sections(text):
    """Each top-level (key, key text, value text) of a JSON object, the texts exactly as written."""
    decoder, space = json.JSONDecoder(), re.compile(r'[ \t\n\r]*')
    def close(i):
        if space.match(text, i+1).end() != len(text): raise ValueError('The public audio receipt has text after its closing }')
    i = space.match(text, 0).end()
    if text[i:i+1] != '{': raise ValueError('The public audio receipt must be a JSON object')
    i = space.match(text, i+1).end()
    sections, seen = [], set()
    if text[i:i+1] == '}':
        close(i); return sections
    while True:
        key_start = i
        key, i = decoder.raw_decode(text, i)
        if not isinstance(key, str): raise ValueError('The public audio receipt is not a JSON object')
        if key in seen: raise ValueError(f'The public audio receipt has {key!r} more than once')
        seen.add(key); key_text = text[key_start:i]
        i = space.match(text, i).end()
        if text[i:i+1] != ':': raise ValueError('The public audio receipt is not a JSON object')
        start = space.match(text, i+1).end()
        _, i = decoder.raw_decode(text, start)
        sections.append((key, key_text, text[start:i]))
        i = space.match(text, i).end()
        if text[i:i+1] == '}':
            close(i); return sections
        if text[i:i+1] != ',': raise ValueError('The public audio receipt is not a JSON object')
        i = space.match(text, i+1).end()

def public_receipt_text(previous_text, written):
    """The public receipt with the sections in `written` replaced. Every other top-level
    section (such as `sources`) stays where it was, key and value byte for byte."""
    def fresh(value): return json.dumps(value, indent=2).replace('\n', '\n  ')
    lines, done = [], set()
    for key, key_text, raw in (_top_level_sections(previous_text) if previous_text else []):
        if key in written:
            done.add(key); lines.append(f'  {json.dumps(key)}: {fresh(written[key])}')
        else:
            lines.append(f'  {key_text}: {raw}')
    for key, value in written.items():
        if key not in done: lines.append(f'  {json.dumps(key)}: {fresh(value)}')
    return '{\n' + ',\n'.join(lines) + '\n}\n' if lines else '{}\n'

def generate(item):
    import soundfile as sf
    import numpy as np
    voice,key,text,digest = item
    out = ROOT/'assets/audio'/('' if voice == 'warm' else 'calm')
    out.mkdir(parents=True, exist_ok=True)
    target = out/f'{key}.m4a'
    samples, rate = MODEL.create(spoken(text), voice=VOICES[voice], speed=0.95, lang='en-us')
    if len(samples) < rate * 0.08 or not np.isfinite(samples).all():
        raise RuntimeError(f'Invalid speech {key}')
    with tempfile.TemporaryDirectory(prefix='li-neural-') as temp:
        wav = Path(temp)/'voice.wav'; encoded = Path(temp)/'voice.m4a'
        sf.write(wav, samples, rate)
        # Loudness normalization and a true-peak ceiling avoid loud surprises.
        subprocess.run(['ffmpeg','-nostdin','-v','error','-y','-i',str(wav),'-af','loudnorm=I=-20:TP=-3:LRA=7','-ar','24000','-ac','1','-c:a','aac','-b:a','48k',str(encoded)], check=True,timeout=45)
        encoded.replace(target)
    return voice,key,{'input':digest,'sha256':hashlib.sha256(target.read_bytes()).hexdigest(),'seconds':round(len(samples)/rate,3)}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--model-dir', required=True)
    parser.add_argument('--data-dir', required=True, help='Short physical path to espeak-ng-data (the library has a path-length limit)')
    parser.add_argument('--workers', type=int,default=2)
    parser.add_argument('--limit', type=int)
    parser.add_argument('--slice', choices=['library'], help='Generate an isolated warm-only staged Library bank')
    parser.add_argument('--receipt', help='Isolated resumable generation receipt; required for a slice')
    parser.add_argument('--record-again', action='store_true', help='Record clips again even where the receipt does not know the ones on disk')
    args = parser.parse_args()
    if args.slice:
        if not args.receipt: parser.error('--slice requires an isolated --receipt')
        speech = json.loads((ROOT/'scripts/learn/library.json').read_text())
    else:
        speech = json.loads(subprocess.check_output([os.sys.executable,str(ROOT/'scripts/generate-audio.py'),'--manifest'],text=True,timeout=30))
    subprocess.run(['node', str(ROOT/'scripts/words/generated-admission.mjs'), 'speech'], input=json.dumps(list(speech)), text=True, check=True, cwd=ROOT, stdout=subprocess.DEVNULL)
    voices = {'warm': VOICES['warm']} if args.slice else VOICES
    receipt = Path(args.receipt) if args.receipt else Path(args.model_dir)/'generated.json'
    if args.slice and receipt.resolve() == (Path(args.model_dir)/'generated.json').resolve():
        parser.error('A staged slice must not overwrite the shared full-bank generation receipt')
    records = json.loads(receipt.read_text()) if receipt.exists() else {}
    voice_hash=hashlib.sha256((Path(args.model_dir)/'voices-v1.0.bin').read_bytes()).hexdigest()
    if voice_hash != VOICE_FILE_SHA256: raise RuntimeError('Voice data differs from the pinned v1.0 bank')
    model_hash = hashlib.sha256((Path(args.model_dir)/'kokoro-v1.0.onnx').read_bytes()).hexdigest()
    items=[]
    for voice in voices:
        for key,text in sorted(speech.items()):
            digest=input_digest(text,voice,model_hash)
            target=ROOT/'assets/audio'/('' if voice=='warm' else 'calm')/f'{key}.m4a'
            old=records.get(voice,{}).get(key,{})
            file_matches=target.exists() and old.get('sha256')==hashlib.sha256(target.read_bytes()).hexdigest()
            if file_matches and old.get('input')==input_digest(text,voice,model_hash,legacy=True) and legacy_spoken(text)==spoken(text):
                # Identical inference input: migrate the receipt, never assume
                # changed mathematical speech can reuse an old clip.
                old['input']=digest
            if file_matches and old.get('input')==digest:continue
            items.append((voice,key,text,digest))
    if not (args.slice or args.record_again): stop_if_unknown(items, records, receipt)
    if args.limit: items=items[:args.limit]
    aliases = {}
    if args.slice:
        # Exact text/voice/model/normalization matches reuse verified local bytes.
        # Keep per-key files and receipts; never infer equality from similar words.
        reusable = {}
        reusable_records = {voice: dict(records.get(voice, {})) for voice in voices}
        shared_receipt = Path(args.model_dir)/'generated.json'
        if shared_receipt.exists() and shared_receipt.resolve() != receipt.resolve():
            shared_records = json.loads(shared_receipt.read_text())
            for voice in voices:
                for key, record in shared_records.get(voice, {}).items():
                    reusable_records[voice].setdefault(key, record)
        for voice in voices:
            for key, record in reusable_records[voice].items():
                source = ROOT/'assets/audio'/('' if voice == 'warm' else 'calm')/f'{key}.m4a'
                if source.exists() and hashlib.sha256(source.read_bytes()).hexdigest() == record.get('sha256'):
                    reusable[(voice, record.get('input'))] = (source, record)
        unique, queued = [], {}
        for item in items:
            voice, key, text, digest = item
            target = ROOT/'assets/audio'/('' if voice == 'warm' else 'calm')/f'{key}.m4a'
            known = reusable.get((voice, digest))
            if known:
                shutil.copyfile(known[0], target)
                records.setdefault(voice, {})[key] = dict(known[1])
            elif (voice, digest) in queued:
                aliases.setdefault(queued[(voice, digest)], []).append(key)
            else:
                queued[(voice, digest)] = (voice, key)
                unique.append(item)
        items = unique
    print(f'PID {os.getpid()}: {len(items)} pending unique clips; {len(speech)} keys per voice',flush=True)
    started=time.time()
    pool = concurrent.futures.ProcessPoolExecutor(max_workers=max(1,min(args.workers,3)),initializer=initialize,initargs=(args.model_dir,args.data_dir))
    index=0
    try:
        # Keep the queue bounded and fail rather than hang on native inference.
        pending=[]; iterator=iter(items)
        for item in iterator:
            pending.append(pool.submit(generate,item))
            if len(pending)>=max(1,min(args.workers,3))*2: break
        while pending:
            completed, _ = concurrent.futures.wait(pending, timeout=120, return_when=concurrent.futures.FIRST_COMPLETED)
            if not completed: raise TimeoutError('No local inference worker completed within 120 seconds')
            future = next(iter(completed))
            pending.remove(future)
            voice,key,entry=future.result()
            index+=1
            item=next(iterator,None)
            if item is not None: pending.append(pool.submit(generate,item))
            records.setdefault(voice,{})[key]=entry
            for alias in aliases.get((voice, key), []):
                folder = ROOT/'assets/audio'/('' if voice == 'warm' else 'calm')
                shutil.copyfile(folder/f'{key}.m4a', folder/f'{alias}.m4a')
                records[voice][alias] = dict(entry)
            if index%10==0 or index==len(items):
                tmp=receipt.with_suffix('.tmp');tmp.write_text(json.dumps(records,sort_keys=True));tmp.replace(receipt)
            if index%50==0:print(f'{index}/{len(items)} clips · {round(time.time()-started)} seconds',flush=True)
    except BaseException:
        # Keep the clips already finished, so running the same command again carries on instead of stopping on them.
        if index:
            tmp=receipt.with_suffix('.tmp');tmp.write_text(json.dumps(records,sort_keys=True));tmp.replace(receipt)
        # Python 3.12 has no public terminate_workers; only this executor's
        # children are retained and stopped, never a shared process-name kill.
        owned=list((pool._processes or {}).values())
        pool.shutdown(wait=False,cancel_futures=True)
        for process in owned:
            if process.is_alive(): process.terminate()
        for process in owned:
            process.join(timeout=5)
            if process.is_alive(): process.kill(); process.join(timeout=5)
        raise
    else:
        pool.shutdown(wait=True)
    tmp=receipt.with_suffix('.tmp');tmp.write_text(json.dumps(records,sort_keys=True));tmp.replace(receipt)
    if args.limit: return
    latest=json.loads((ROOT/'scripts/learn/library.json').read_text()) if args.slice else json.loads(subprocess.check_output([os.sys.executable,str(ROOT/'scripts/generate-audio.py'),'--manifest'],text=True,timeout=30))
    subprocess.run(['node', str(ROOT/'scripts/words/generated-admission.mjs'), 'speech'], input=json.dumps(list(speech)), text=True, check=True, cwd=ROOT, stdout=subprocess.DEVNULL)
    if latest != speech: raise RuntimeError('Speech manifest changed during generation; rerun before publication')
    if hashlib.sha256((Path(args.model_dir)/'kokoro-v1.0.onnx').read_bytes()).hexdigest()!=model_hash or hashlib.sha256((Path(args.model_dir)/'voices-v1.0.bin').read_bytes()).hexdigest()!=voice_hash:
        raise RuntimeError('Inference files changed during generation; refusing publication')
    # A map is published only when every expected clip has the matching input hash.
    for voice in voices:
        for key,text in speech.items():
            target=ROOT/'assets/audio'/('' if voice=='warm' else 'calm')/f'{key}.m4a'
            expected=input_digest(text,voice,model_hash)
            record=records.get(voice,{}).get(key,{})
            if record.get('input')!=expected or not target.exists() or record.get('sha256')!=hashlib.sha256(target.read_bytes()).hexdigest():
                raise RuntimeError(f'Incomplete or stale {voice}/{key}')
    if args.slice:
        # Generation proves local bytes/transcript identity, never audible or family approval.
        evidence = {'schemaVersion': 1, 'engine': 'Kokoro-82M v1.0', 'modelLicense': 'Apache-2.0',
                    'runtime': 'kokoro-onnx 0.6.1 / MIT', 'modelSHA256': model_hash,
                    'voiceDataSHA256': voice_hash, 'voice': 'af_heart', 'networkPlayback': False,
                    'normalization': '-20 LUFS, -3 dBTP, LRA7; 24kHz mono AAC48k',
                    'audibleReview': 'pending', 'clips': {}}
        for key, text in sorted(speech.items()):
            record = records['warm'][key]
            evidence['clips'][key] = {**record, 'path': f'assets/audio/{key}.m4a',
                                      'transcriptSha256': hashlib.sha256(text.encode()).hexdigest()}
        (ROOT/'scripts/library/audio-receipt.json').write_text(json.dumps(evidence, indent=2)+'\n')
        print(f'Published {len(speech)} local warm Library clips; approval remains pending', flush=True)
        return
    lines=['// Generated offline Kokoro voice banks; see docs/LEARNING_GROWTH.md.','export const voiceSources: Record<"warm" | "calm", Record<string, number>> = {']
    for voice in voices:
        lines.append(f'  {voice}: {{')
        for key in sorted(speech):
            target=f'../../assets/audio/{"" if voice=="warm" else "calm/"}{key}.m4a'
            lines.append(f'    {json.dumps(key)}: require({json.dumps(target)}),')
        lines.append('  },')
    lines.append('};\n')
    (ROOT/'src/content/neuralAudio.ts').write_text('\n'.join(lines))
    evidence={'engine':'Kokoro-82M v1.0','modelLicense':'Apache-2.0','runtime':'kokoro-onnx 0.6.1 / MIT','modelSHA256':model_hash,'voiceDataSHA256':voice_hash,'scriptManifestSHA256':hashlib.sha256(json.dumps(speech,ensure_ascii=False,sort_keys=True).encode()).hexdigest(),'voices':VOICES,'keysPerVoice':len(speech),'secondsByVoice':{v:round(sum(records[v][k]['seconds'] for k in speech),2) for v in VOICES},'networkPlayback':False,'normalization':'-20 LUFS, -3 dBTP, LRA7; 24kHz mono AAC48k','listeningAcceptance':'Operator assessment on family hardware remains separate.'}
    # The private repo keeps a dated evidence copy; public exports have no docs/ and skip it.
    if (ROOT/'docs').is_dir():
        (ROOT/'docs/evidence').mkdir(exist_ok=True)
        (ROOT/'docs/evidence/neural-audio.json').write_text(json.dumps(evidence,indent=2)+'\n')
    (ROOT/'tests/fixtures').mkdir(parents=True,exist_ok=True)
    # docs/ is not exported publicly, so the test fixture and the public export receipt carry the same facts.
    (ROOT/'tests/fixtures/neural-audio.json').write_text(json.dumps(evidence,indent=2)+'\n')
    public=ROOT/'scripts/public-audio-receipt.json'
    previous_text=public.read_text(encoding='utf-8') if public.exists() else ''
    previous=json.loads(previous_text) if previous_text else {'sha256':{}}
    hashes={k:v for k,v in previous.get('sha256',{}).items() if k.endswith('.wav')}
    for voice in voices:
        for key in speech:
            rel=f'audio/{"" if voice=="warm" else "calm/"}{key}.m4a'
            hashes[rel]=hashlib.sha256((ROOT/'assets'/rel).read_bytes()).hexdigest()
    # Sections this script doesn't write, such as `sources`, come through unchanged.
    public.write_text(public_receipt_text(previous_text, {'provenance':'Kokoro-82M v1.0; neural hashes verified against local generation receipt. WAV files are original synthesized tones/loops.','sha256':dict(sorted(hashes.items())),'speechReceipt':evidence}), encoding='utf-8')
    print('Published both complete offline voice maps',flush=True)
    shared = Path(args.model_dir)/'generated.json'
    if receipt.resolve() != shared.resolve(): print(f'When these clips merge, copy {receipt} over {shared}, so the next run knows them',flush=True)

if __name__=='__main__':main()

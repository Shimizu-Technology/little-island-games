import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { growthTracks } from "../src/learn/growth/content";
import { describe, expect, it } from "vitest";

function speech(lines: string[]) {
  return JSON.parse(execFileSync("python3", ["-c", `
import importlib.util,json,sys
sys.dont_write_bytecode=True
spec=importlib.util.spec_from_file_location('speech','scripts/generate-neural-audio.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
print(json.dumps([m.spoken(x) for x in json.load(sys.stdin)]))
`], { input: JSON.stringify(lines), encoding: "utf8", timeout: 30000 })) as string[];
}

describe("equations spoken without losing their meaning", () => {
  it("keeps every growth prompt and explanation aligned with its playable question", () => {
    const lines = JSON.parse(readFileSync(new URL("../scripts/learn/growth.json", import.meta.url), "utf8")) as Record<string, string>;
    let count = 0;
    for (const [game, stages] of Object.entries(growthTracks)) for (const [stage, track] of Object.entries(stages)) for (const q of track.questions) {
      const key = `growth-${game}-${stage}-${q.id}`;
      expect(lines[`${key}-prompt`], key).toBe([q.context, q.prompt].filter(Boolean).join(" "));
      expect(lines[`${key}-explanation`], key).toBe(q.explanation);
      count++;
    }
    expect(count).toBe(328);
  });
  it("reads every unknown position and both subtraction symbols", () => {
    expect(speech([
      "What number fills the blank? ? + 7 = 23",
      "What number fills the blank? 92 - ? = 68",
      "Both sides must have the same value. 8 + 7 = 10 + ?",
      "Check: 35 − 8 = 27.",
      "3 × 5 = 15.",
    ])).toEqual([
      "What number fills the blank? blank plus 7 equals 23",
      "What number fills the blank? 92 minus blank equals 68",
      "Both sides must have the same value. 8 plus 7 equals 10 plus blank",
      "Check: 35 minus 8 equals 27.",
      "3 times 5 equals 15.",
    ]);
  });
  it("keeps ordinary questions and hyphenated words intact", () => {
    expect(speech(["Will it float or sink?", "Move two ten-shell coins.", "Repeat → ↑ twice."])).toEqual([
      "Will it float or sink?", "Move two ten-shell coins.", "Repeat  right   up  twice.",
    ]);
  });
});

describe("a receipt older than the voices that ship", () => {
  it("names the clips it doesn't know, and leaves new lines and reworded ones to be recorded", () => {
    const root = mkdtempSync(join(tmpdir(), "voice-receipt-"));
    try {
      mkdirSync(join(root, "assets/audio/calm"), { recursive: true });
      for (const [file, bytes] of [["known.m4a", "a"], ["replaced.m4a", "new bytes"], ["calm/unlisted.m4a", "c"]]) writeFileSync(join(root, "assets/audio", file), bytes);
      const sha = (bytes: string) => createHash("sha256").update(bytes).digest("hex");
      // "known" is only reworded: its record still matches the clip on disk. "brand-new" has no clip yet.
      const records = { warm: { known: { input: "old words", sha256: sha("a") }, replaced: { input: "x", sha256: sha("old bytes") } }, calm: {} };
      const items = [["warm", "known"], ["warm", "replaced"], ["warm", "brand-new"], ["calm", "unlisted"]].map(([voice, key]) => [voice, key, "", ""]);
      const out = execFileSync("python3", ["-c", `
import importlib.util,json,pathlib,sys
sys.dont_write_bytecode=True
spec=importlib.util.spec_from_file_location('speech','scripts/generate-neural-audio.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
d=json.load(sys.stdin)
print(json.dumps(m.unknown_clips(d['items'],d['records'],pathlib.Path(d['root']))))
`], { input: JSON.stringify({ items, records, root }), encoding: "utf8", timeout: 30000 });
      expect(JSON.parse(out)).toEqual(["warm/replaced", "calm/unlisted"]);
      // The generator stops on them, naming the receipt; a receipt that doesn't exist is called that.
      const stop = (receipt: string, only: string[]) => {
        try {
          execFileSync("python3", ["-c", `
import importlib.util,json,pathlib,sys
sys.dont_write_bytecode=True
spec=importlib.util.spec_from_file_location('speech','scripts/generate-neural-audio.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
d=json.load(sys.stdin)
m.stop_if_unknown([i for i in d['items'] if i[1] in d['only']],d['records'],d['receipt'],pathlib.Path(d['root']))
`], { input: JSON.stringify({ items, records, root, receipt, only }), encoding: "utf8", timeout: 30000, stdio: "pipe" });
          return "carried on";
        } catch (e) {
          return String((e as { stderr?: string }).stderr).trim();
        }
      };
      writeFileSync(join(root, "receipt.json"), "{}");
      expect(stop(join(root, "receipt.json"), ["known", "brand-new"])).toBe("carried on");
      expect(stop(join(root, "receipt.json"), ["replaced"])).toMatch(/is out of date: it does not know 1 clip that already ships, such as warm\/replaced/);
      expect(stop(join(root, "receipt.json"), ["replaced", "unlisted"])).toMatch(/2 clips that already ship/);
      expect(stop(join(root, "missing.json"), ["unlisted"])).toMatch(/missing\.json does not exist/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("checks before it records or trims the list, and keeps finished clips if it is stopped", () => {
    const main = readFileSync("scripts/generate-neural-audio.py", "utf8").split("def main():")[1];
    const at = (text: string) => { expect(main.indexOf(text), text).toBeGreaterThan(-1); return main.indexOf(text); };
    const guard = at("if not (args.slice or args.record_again): stop_if_unknown(items, records, receipt)");
    expect(guard).toBeLessThan(at("if args.limit: items=items[:args.limit]"));
    expect(guard).toBeLessThan(at("ProcessPoolExecutor("));
    expect(guard).toBeLessThan(at("shutil.copyfile(known[0], target)"));
    const stopped = main.slice(at("except BaseException:"), at("pool.shutdown(wait=False"));
    expect(stopped).toContain("tmp.replace(receipt)");
  });
});

describe("the public audio receipt keeps the sections the voice generator doesn't write", () => {
  const receiptText = (previous: string, written: Record<string, unknown>) => JSON.parse(execFileSync("python3", ["-c", `
import importlib.util,json,sys
sys.dont_write_bytecode=True
spec=importlib.util.spec_from_file_location('speech','scripts/generate-neural-audio.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
d=json.load(sys.stdin)
try: print(json.dumps({'out':m.public_receipt_text(d['previous'],d['written'])}))
except ValueError as e: print(json.dumps({'error':str(e)}))
`], { input: JSON.stringify({ previous, written }), encoding: "utf8", timeout: 30000 })) as { out?: string; error?: string };
  const written = { provenance: "new", sha256: { "arcade/clear.wav": "b".repeat(64) }, speechReceipt: { keysPerVoice: 2 } };
  // The generator's own sections, as it writes them, at the receipt's top level.
  const own = `  "provenance": "new",
  "sha256": {
    "arcade/clear.wav": "${"b".repeat(64)}"
  },
  "speechReceipt": {
    "keysPerVoice": 2
  }`;
  // Written the way Python wouldn't write them (é unescaped, 1e-7, 1.50), so only a byte-for-byte copy passes.
  const notes = `{
    "note": "café tones",
    "tiny": 1e-7
  }`;
  const sources = `{
    "arcade/reef-sfx/chime-1.wav": {
      "generator": "scripts/art/reef-premium-sounds.mjs",
      "parameters": {
        "seconds": 1.50,
        "notes": [
          {
            "hz": 415.3,
            "at": 0
          }
        ]
      }
    }
  }`;
  const receipt = (provenance: string, hash: string, keys: number) => `{
  "provenance": "${provenance}",
  "sha256": {
    "arcade/clear.wav": "${hash}"
  },
  "notes": ${notes},
  "speechReceipt": {
    "keysPerVoice": ${keys}
  },
  "sources": ${sources}
}
`;

  it("replaces only its own sections and copies every other one, in place, byte for byte", () => {
    const { out } = receiptText(receipt("old", "a".repeat(64), 1), written);
    expect(out).toContain(`  "notes": ${notes},\n`);
    expect(out).toContain(`  "sources": ${sources}\n}\n`);
    expect(out).toBe(receipt("new", "b".repeat(64), 2));
    expect(Object.keys(JSON.parse(out!))).toEqual(["provenance", "sha256", "notes", "speechReceipt", "sources"]);
  });

  it("writes its own sections into an empty or missing receipt", () => {
    expect(receiptText("", written).out).toBe(`{\n${own}\n}\n`);
    expect(receiptText("{}", written).out).toBe(`{\n${own}\n}\n`);
    expect(receiptText(" {\n}\n", written).out).toBe(`{\n${own}\n}\n`);
  });

  it("adds its own sections after a receipt that has only sources, with a comma between", () => {
    expect(receiptText(`{\n  "sources": ${sources}\n}\n`, written).out).toBe(`{\n  "sources": ${sources},\n${own}\n}\n`);
  });

  it("isn't fooled by braces, quotes or look-alike keys inside the sections it keeps", () => {
    // Kept first, before its own sections; strings with braces, escaped quotes and a fake section,
    // and nested keys with the generator's own names, which it must leave alone.
    const tricky = `{
    "text": "} { \\"quoted\\" ,\\n  \\"sources\\": {} }",
    "provenance": "nested, not the top-level one",
    "sha256": {
      "speechReceipt": "nested too"
    },
    "sources": {}
  }`;
    const previous = `{\n  "tricky": ${tricky},\n  "provenance": "old",\n  "sources": ${sources}\n}\n`;
    const { out } = receiptText(previous, written);
    expect(out).toBe(`{\n  "tricky": ${tricky},\n  "provenance": "new",\n  "sources": ${sources},\n  "sha256": {\n    "arcade/clear.wav": "${"b".repeat(64)}"\n  },\n  "speechReceipt": {\n    "keysPerVoice": 2\n  }\n}\n`);
    expect(JSON.parse(out!).tricky).toEqual(JSON.parse(tricky));
  });

  it("copies the keys it keeps as written, not re-escaped", () => {
    const previous = `{\n  "café": 1,\n  "a\\/b": 2,\n  "provenance": "old"\n}\n`;
    expect(receiptText(previous, { provenance: "new" }).out).toBe(`{\n  "café": 1,\n  "a\\/b": 2,\n  "provenance": "new"\n}\n`);
  });

  it("refuses a receipt with text after its closing brace", () => {
    expect(receiptText(`{\n  "sources": {}\n}\nleft over`, written).error).toMatch(/text after its closing/);
    expect(receiptText("{}x", written).error).toMatch(/text after its closing/);
    expect(receiptText(`{\n  "sources": {}\n}\n\n  \n`, written).out).toBe(`{\n  "sources": {},\n${own}\n}\n`);
  });

  it("refuses a receipt that has a section more than once", () => {
    expect(receiptText(`{\n  "provenance": "a",\n  "provenance": "b"\n}\n`, written).error).toMatch(/'provenance' more than once/);
    expect(receiptText(`{\n  "sources": {},\n  "sources": {}\n}\n`, written).error).toMatch(/'sources' more than once/);
  });

  it("writes the receipt through that function", () => {
    const main = readFileSync("scripts/generate-neural-audio.py", "utf8").split("def main():")[1];
    expect(main).toContain("public.write_text(public_receipt_text(previous_text, {");
  });
});

/**
 * Number Lagoon's signs, sounds and single rules (PR #203's review): what a child reads on the stones,
 * and one direct check for each rule the review broke without a test noticing.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { Box3, InstancedMesh, Matrix4, Mesh, Vector3 } from "three";
import { defaultLook, hairStyles, hats } from "../src/islander/look";
import { buildIslander } from "../src/arcade/kit3d/islander";
import { createMaterials } from "../src/arcade/kit3d/paint";
import { createCrossing, crossingReduce, crossingView, validCrossing, type CrossingState } from "../src/arcade/games/crab-crossing/crossing/engine";
import { countingLevels, crossingLevel, makeCountingLevel } from "../src/arcade/games/crab-crossing/crossing/levels";
import { HOP_TICKS } from "../src/arcade/games/crab-crossing/crossing/tuning";
import { CrossingRun, type CrossingSound } from "../src/arcade/games/crab-crossing/play/controller";
import { CrossingStage } from "../src/arcade/games/crab-crossing/play/scene";
import { poseCrossingIslander, sampleHop } from "../src/arcade/games/crab-crossing/three/hop";
import { answer, digits, drawn, land, partBox, place, rightStone, signs, stones, tap, ticks, walk, wrongStone } from "./helpers/lagoon";

vi.mock("react-native-svg", () => ({ default: "svg", G: "g", Path: "path", Circle: "circle" }));

const level3 = crossingLevel("learn-3")!;
const stages: CrossingStage[] = [];
afterEach(() => {
  while (stages.length) stages.pop()!.dispose();
});
/** The round as drawn on a phone, settled. `clock` seconds pass first. */
function draw(s: CrossingState, { reduced = false, clock = 1 } = {}) {
  const stage = new CrossingStage(s, "learn", defaultLook, null, "island");
  stages.push(stage);
  stage.update({ state: s, held: false, idle: 0 }, clock, 390, 844, reduced);
  return stage;
}

describe("the signs a child reads", () => {
  it("stands each number of the row to answer on its own stone, and leaves every row ahead blank", () => {
    for (const level of countingLevels)
      for (const done of [0, 1, 4]) {
        const s = answer(createCrossing(level, 7), done),
          row = done * 2 + 1,
          stage = draw(s),
          read = signs(stage);
        expect(read.map((q) => q.reads), level.id).toEqual(stones(s).map((z) => String(z.value)));
        read.forEach((q, i) => {
          // Its foot is inside its own stone, at the back edge.
          expect(Math.abs(q.foot.col - stones(s)[i].col)).toBeLessThan(0.1);
          expect(q.foot.row).toBeGreaterThan(row);
          expect(q.foot.row).toBeLessThan(row + 0.4);
          expect(q.foot.y).toBeLessThan(0.04);
        });
        // The only other digits are the ones on the stone just answered.
        const onSigns = read.reduce((n, q) => n + q.reads.length, 0),
          rest = digits(stage).length - onSigns;
        expect(rest).toBe(done ? String(level.numbers![done - 1]).length : 0);
        expect(drawn(stage, "ahead").every((m) => place(m).row > row + 1)).toBe(true);
        expect(drawn(stage, "active")).toHaveLength(3);
      }
  });

  it("reads three-digit numbers on the signs, and keeps them inside the frame", () => {
    const saved = { ...level3 };
    Object.assign(level3, makeCountingLevel("learn-3", 3, level3.name, [888, 999, 100, 200, 300, 400, 500, 600, 700]));
    try {
      const s = createCrossing(level3, 991),
        stage = draw(s);
      expect(signs(stage).map((q) => q.reads)).toEqual(stones(s).map((z) => String(z.value)));
      const board = partBox(stage, "sign"),
        flat = new Matrix4(),
        box = new Box3();
      for (const q of signs(stage))
        for (const d of digits(stage)) {
          flat.copy(q.at).invert().multiply(d.at);
          box.copy(partBox(stage, `digit-${d.digit}`)).applyMatrix4(flat);
          if (box.min.x > board.max.x || box.max.x < board.min.x) continue;
          expect(box.min.x).toBeGreaterThan(board.min.x + 0.05);
          expect(box.max.x).toBeLessThan(board.max.x - 0.05);
        }
    } finally {
      Object.assign(level3, saved);
    }
  });

  it("is never covered by the Islander, in any hair and hat, from any walkway square", () => {
    const stage = draw(createCrossing(level3, 7, true)),
      camera = stage.world.camera,
      boards = ["sign", "helperSign"].flatMap((name) => {
        const b = partBox(stage, name);
        // The board alone: the post under it is the part a tall hat may touch.
        return drawn(stage, name).map((at) => {
          const a = new Vector3(b.min.x, b.max.y, b.min.z).applyMatrix4(at).project(camera),
            c = new Vector3(b.max.x, b.max.y, -b.min.z).applyMatrix4(at).project(camera);
          return { left: a.x, right: c.x, top: a.y, bottom: c.y };
        });
      }),
      materials = createMaterials({ curved: false }),
      p = new Vector3(),
      column = new Vector3(1, 0, 0).project(camera).sub(new Vector3(0, 0, 0).project(camera)),
      covered = new Set<string>();
    expect(boards).toHaveLength(3);
    for (const hairStyle of hairStyles)
      for (const hat of hats) {
        const rig = buildIslander({ ...defaultLook, hairStyle, hat }, { face: true, materials });
        poseCrossingIslander(rig, { sample: sampleHop({ fromRow: 0, fromCol: 4, toRow: 0, toCol: 4, progress: 0, direction: "forward", crouch: 0 }), progress: 0, crouch: 0 });
        rig.root.updateMatrixWorld(true);
        rig.root.traverse((o) => {
          if (!(o instanceof Mesh)) return;
          const at = o.geometry.getAttribute("position");
          for (let i = 0; i < at.count; i++) {
            p.fromBufferAttribute(at, i).applyMatrix4(o.matrixWorld).project(camera);
            for (let col = -4; col <= 4; col++) {
              const x = p.x + column.x * col,
                y = p.y + column.y * col;
              if (boards.some((b) => x > b.left && x < b.right && y < b.top && y > b.bottom)) covered.add(`${hairStyle} + ${hat} at column ${col + 4}`);
            }
          }
        });
        rig.dispose();
      }
    materials.dispose();
    expect([...covered]).toEqual([]);
  });

  it("marks the sign and the stone of the right answer together for Helper, with an arrow, and no other", () => {
    for (const seed of [1, 2, 3, 4]) {
      const s = createCrossing(level3, seed, true),
        stage = draw(s),
        { col } = rightStone(s);
      for (const part of ["helper", "helperHalo", "beacon"]) {
        expect(drawn(stage, part), part).toHaveLength(1);
        expect(place(drawn(stage, part)[0]).col, part).toBeCloseTo(col, 0);
      }
      const marked = signs(stage).filter((q) => q.name === "helperSign");
      expect(marked.map((q) => q.reads)).toEqual([String(rightStone(s).value)]);
      expect(drawn(stage, "sign")).toHaveLength(2);
      const off = draw(createCrossing(level3, seed));
      for (const part of ["helper", "helperSign", "helperHalo", "beacon"]) expect(drawn(off, part), part).toHaveLength(0);
    }
  });

  it("ticks every answered stone, and the tick never covers a digit", () => {
    const saved = { ...level3 };
    for (const first of [8, 88, 888]) {
      Object.assign(level3, makeCountingLevel("learn-3", 3, level3.name, [first, 2, 3, 4, 5, 6, 7, 8, 9]));
      try {
        const s = answer(createCrossing(level3, 1000 + first), 1),
          stage = draw(s),
          ticked = drawn(stage, "badge");
        expect(ticked).toHaveLength(1);
        const tick = partBox(stage, "badge").clone().applyMatrix4(ticked[0]),
          solved = digits(stage).filter((d) => place(d.at).row < 1.5);
        expect(solved.map((d) => d.digit)).toEqual([...String(first)].map(Number));
        for (const d of solved) {
          const box = partBox(stage, `digit-${d.digit}`).clone().applyMatrix4(d.at);
          expect(box.max.x < tick.min.x || box.min.z > tick.max.z, `${first}`).toBe(true);
        }
      } finally {
        Object.assign(level3, saved);
      }
    }
    expect(drawn(draw(answer(createCrossing(level3, 7), 3)), "badge")).toHaveLength(3);
  });

  it("holds every stone still with Reduce Motion", () => {
    const parts = ["helper", "helperHalo", "beacon", "helperSign"],
      s = createCrossing(level3, 7, true),
      at = (reduced: boolean, clock: number) => parts.map((part) => drawn(draw(s, { reduced, clock }), part)[0].elements);
    expect(at(true, 0.3)).toEqual(at(true, 0.7));
    expect(at(false, 0.3)).not.toEqual(at(false, 0.7));
  });

  it("frees the graphics memory of every stone mesh", () => {
    const stage = draw(createCrossing(level3, 7, true)),
      meshes: InstancedMesh[] = [],
      freed = new Set<InstancedMesh>();
    stage.world.scene.getObjectByName("number-lagoon-stones")!.traverse((o) => {
      if (o instanceof InstancedMesh) meshes.push(o);
    });
    for (const m of meshes) m.addEventListener("dispose", () => freed.add(m));
    stages.pop()!.dispose();
    expect(meshes.length).toBeGreaterThan(20);
    expect(freed.size).toBe(meshes.length);
  });

  it("never drifts the camera while a child thinks", () => {
    const s = createCrossing(level3, 7),
      stage = draw(s),
      from = stage.world.cameraState;
    for (let i = 1; i <= 60; i++) stage.update({ state: s, held: false, idle: i }, 1, 390, 844, false);
    expect(stage.world.cameraState.camRow).toBeCloseTo(from.camRow, 6);
  });
});

describe("a wrong stone", () => {
  const onto = (s: CrossingState) => tap(walk(s, wrongStone(s).col), "up");

  it("answers once however fast a child taps forward", () => {
    for (const gap of [12, 24, 30, 36, 48]) {
      let s = walk(createCrossing(level3, 33), wrongStone(createCrossing(level3, 33)).col);
      // Four taps; the last lands before the bounce has ended.
      for (let t = 0; t < 2 * HOP_TICKS; t++) {
        if (t % gap === 0 && t / gap < 4) s = tap(s, "up");
        s = ticks(s, 1);
      }
      expect(s.hop).toBeNull();
      s = ticks(s, 2 * HOP_TICKS);
      expect(s.wrong, `${gap} ticks apart`).toBe(1);
      expect(s.row).toBe(0);
    }
  });

  it("ignores a forward tap during the bounce and keeps a sideways one", () => {
    const bounce = ticks(onto(createCrossing(level3, 33)), HOP_TICKS + 9);
    expect(bounce.hop?.bounce).toBe(true);
    expect(tap(bounce, "up")).toBe(bounce);
    const side = tap(tap(bounce, "right"), "up");
    expect(side.queue).toEqual(["right"]);
    expect(validCrossing(side)).toBe(true);
    const after = ticks(side, 2 * HOP_TICKS);
    expect([after.row, after.x, after.wrong]).toEqual([0, bounce.x + 1, 1]);
    // No real round holds one, so a saved one is refused.
    expect(validCrossing({ ...bounce, queue: ["up"] })).toBe(false);
  });

  it("drops what was waiting when it lands", () => {
    const s = ticks(tap(onto(createCrossing(level3, 33)), "left"), HOP_TICKS);
    expect(s.cue).toBe("wrong");
    expect(s.queue).toEqual([]);
  });

  it("counts as help, and no saved round can say otherwise", () => {
    const s = land(walk(createCrossing(level3, 33), wrongStone(createCrossing(level3, 33)).col), "up");
    expect([s.wrong, s.helped, s.helper]).toEqual([1, true, false]);
    expect(validCrossing(s)).toBe(true);
    expect(validCrossing({ ...s, helped: false })).toBe(false);
  });

  it("bounces only from the row being answered to the walkway before it", () => {
    const s = ticks(onto(answer(createCrossing(level3, 33), 2)), HOP_TICKS + 9),
      hop = s.hop!;
    expect([hop.fromRow, hop.toRow]).toEqual([5, 4]);
    expect(validCrossing(s)).toBe(true);
    const wrong = stones(s, 3).find((z) => !z.correct)!;
    expect(validCrossing({ ...s, row: 3, x: wrong.col, hop: { ...hop, fromRow: 3, fromX: wrong.col, toRow: 2, toX: wrong.col } })).toBe(false);
  });
});

describe("walkways and stones", () => {
  it("never lets a child hop back onto an answered stone", () => {
    const s = answer(createCrossing(level3, 7), 2),
      back = tap(s, "down");
    expect(stones(s, 3).some((z) => z.col === s.x)).toBe(true);
    expect([back.hop, back.cue]).toEqual([null, "blocked"]);
  });

  it("refuses a saved round whose last walkway isn't the one before the row to answer", () => {
    const s = answer(createCrossing(level3, 7), 2);
    expect(s.lastRest).toBe(4);
    expect(validCrossing({ ...s, lastRest: 2 })).toBe(false);
    expect(validCrossing({ ...s, lastRest: 0 })).toBe(false);
    const stone = land(walk(s, rightStone(s).col), "up");
    expect([stone.row, stone.lastRest]).toEqual([5, 4]);
    expect(validCrossing({ ...stone, lastRest: 2 })).toBe(false);
  });

  it("tells VoiceOver the number ahead of where a sideways hop will land", () => {
    const s = walk(createCrossing(level3, 7), 3),
      ahead = (q: CrossingState) => crossingView(q).lagoon!.ahead;
    expect(ahead(s)).toBeNull();
    const hop = ticks(tap(s, "left"), 5);
    expect(hop.hop).not.toBeNull();
    expect(ahead(hop)).toBe(stones(s)[0].value);
    // A forward hop and a bounce still belong to the walkway they left, even once past half way.
    const forward = ticks(tap(walk(s, wrongStone(s).col), "up"), HOP_TICKS - 4);
    expect(ahead(forward)).toBe(wrongStone(s).value);
    expect(ahead(ticks(forward, 8))).toBe(wrongStone(s).value);
  });
});

describe("the right-answer sound", () => {
  /** Every sound of a whole level, and how many stones it answered. `eager` taps the next hop before this one lands. */
  function playThrough(eager: boolean, dt: number) {
    const sounds: CrossingSound[] = [],
      run = new CrossingRun(level3, 5, false);
    run.configure({ active: true, helper: false, onHud: () => {}, onSound: (q) => sounds.push(q), onEnd: () => {} });
    for (let i = 0; i < 4000 && run.state.phase === "play"; i++) {
      const s = run.state;
      if (!s.hop) {
        const to = s.row % 2 ? s.x : rightStone(s).col;
        run.hop(to > s.x ? "right" : to < s.x ? "left" : "up");
        if (eager && to === s.x && s.row % 2 === 0) run.hop("up");
      }
      run.step(dt);
    }
    expect(run.state.phase).toBe("cleared");
    expect(run.state.wrong).toBe(0);
    return sounds.filter((q) => q.cue === "correct").length;
  }
  it("plays once for each of the nine stones, the last one too", () => {
    for (const dt of [1 / 60, 1 / 120, 0.1]) expect(playThrough(false, dt), `${dt}`).toBe(9);
  });
  it("still plays once when the next hop follows on the tick it lands", () => {
    for (const dt of [1 / 60, 1 / 120, 0.1]) expect(playThrough(true, dt), `${dt}`).toBe(9);
  });
  it("stays silent on a wrong stone and when Helper is switched", () => {
    const sounds: string[] = [],
      run = new CrossingRun(level3, 33, false),
      set = (helper: boolean) => run.configure({ active: true, helper, onHud: () => {}, onSound: (q) => sounds.push(q.cue), onEnd: () => {} });
    set(false);
    run.state = walk(run.state, wrongStone(run.state).col);
    run.hop("up");
    for (let i = 0; i < 40; i++) run.step(1 / 60);
    set(true);
    run.step(1 / 60);
    expect(sounds).toEqual(["hop", "wrong", "land"]);
    expect(crossingReduce(run.state, { type: "finish" })).toBe(run.state);
  });
});

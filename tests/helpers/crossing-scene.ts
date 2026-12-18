/** Views and rows shared by the crossing scene's suites. */
import type { CrossingRowData } from '../../src/arcade/games/crab-crossing/three/CrossingWorld';

/** Every size the scene is budgeted at. */
export const ALL_VIEWPORTS = [
  ['375x667', 375, 667],
  ['390x844', 390, 844],
  ['768x1024', 768, 1024],
  ['1024x768', 1024, 768],
  ['1133x744', 1133, 744],
  ['844x390', 844, 390],
] as const;

export function buildUniformRows(minRow: number, maxRow: number, makeRow: (row: number) => CrossingRowData): CrossingRowData[] {
  const rows: CrossingRowData[] = [];
  for (let row = minRow; row <= maxRow; row++) rows.push(makeRow(row));
  return rows;
}

/**
 * Heaviest legal streams derived from the crossing generator's limits (generator.ts):
 * - at most 6 hazard rows before a rest strip (1–2 rows)
 * - neighbouring hazard bands differ; tram bands are 1 row; roads 1–4; lagoon 1–4
 * - roads: up to 3 vehicles per lane period; lagoon: up to 4 rides; tram: 1 full 3-car tram
 * - rest strips: non-adjacent blockers (<= 4–5); shells <= 2/row on rest and road rows.
 */
export function buildHeaviestLegalStreams(minRow = -16, maxRow = 40): [string, CrossingRowData[]][] {
  const road3Buses = (row: number): CrossingRowData => ({
    row,
    kind: 'road',
    movers: [
      { kind: 'bus', col: 0.5, direction: 1 },
      { kind: 'bus', col: 4.0, direction: 1 },
      { kind: 'bus', col: 7.5, direction: 1 },
    ],
    shells: [
      { col: 2, id: row * 10 + 2 },
      { col: 6, id: row * 10 + 6 },
    ],
  });
  const tramFull = (row: number): CrossingRowData => ({
    row,
    kind: 'tram',
    tramWarning: 'passing',
    movers: [{ kind: 'tram', col: 4.0, direction: 1 }],
  });
  const lagoonDense = (row: number): CrossingRowData => ({
    row,
    kind: 'lagoon',
    movers: [
      { kind: 'canoe', col: -0.5, direction: row % 2 === 0 ? 1 : -1 },
      { kind: 'canoe', col: 3.5, direction: row % 2 === 0 ? 1 : -1 },
      { kind: 'canoe', col: 7.5, direction: row % 2 === 0 ? 1 : -1 },
    ],
  });
  const restDense = (row: number): CrossingRowData => ({
    row,
    kind: row % 2 === 0 ? 'sand' : 'grass',
    obstacles: [
      { col: 0, kind: 'palm' },
      { col: 2, kind: 'palm' },
      { col: 6, kind: 'palm' },
      { col: 8, kind: 'palm' },
    ],
    shells: [
      { col: 4, id: row * 10 + 4 },
      { col: 5, id: row * 10 + 5 },
    ],
  });

  return [
    [
      'legal-road-heavy (4road+tram+road+rest)',
      buildUniformRows(minRow, maxRow, row => {
        const m = ((row % 7) + 7) % 7;
        if (m === 0) return restDense(row);
        if (m === 5) return tramFull(row);
        return road3Buses(row);
      }),
    ],
    [
      'legal-tram-heavy (tram/road x3 + rest)',
      buildUniformRows(minRow, maxRow, row => {
        const m = ((row % 7) + 7) % 7;
        if (m === 0) return restDense(row);
        return m % 2 === 1 ? tramFull(row) : road3Buses(row);
      }),
    ],
    [
      'legal-brief-repeat (rest+3bus-roads+tram)',
      buildUniformRows(minRow, maxRow, row => {
        const m = ((row % 5) + 5) % 5;
        if (m === 0) {
          return {
            row,
            kind: 'sand',
            obstacles: [
              { col: 1, kind: 'palm' },
              { col: 7, kind: 'hibiscus' },
            ],
          };
        }
        if (m === 4) return tramFull(row);
        return road3Buses(row);
      }),
    ],
    [
      'legal-lagoon-heavy (road+tram+4lagoon+rest)',
      buildUniformRows(minRow, maxRow, row => {
        const m = ((row % 7) + 7) % 7;
        if (m === 0) return restDense(row);
        if (m === 1) return road3Buses(row);
        if (m === 2) return tramFull(row);
        return lagoonDense(row);
      }),
    ],
    ['legal-rest-beyond (4 non-adj palms)', buildUniformRows(minRow, maxRow, restDense)],
  ];
}

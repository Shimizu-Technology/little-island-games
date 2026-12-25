// PROBE (do not merge): runs only this folder's test.
import { defineConfig } from "vitest/config";
export default defineConfig({ test: { include: ["src/arcade/games/grove-swing/probe/*.test.ts"], environment: "node", testTimeout: 600000 } });

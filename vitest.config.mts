import { cpus, loadavg } from "node:os";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
// Shared-host queueing can exceed fixture budgets without changing their results.
// Opt in to more waiting time; normal budgets and every assertion stay unchanged.
// An overloaded family Mac (several jobs waiting for each core) gets five times the normal limit without being asked.
// CI never does: a test that hangs there should fail soon.
const overloaded = process.env.GITHUB_ACTIONS !== "true" && loadavg()[0] > cpus().length * 4;
export default defineConfig({
  define: { __DEV__: "false" },
  resolve: {
    alias: {
      "expo-speech": fileURLToPath(new URL("./tests/helpers/expo-speech.ts", import.meta.url)),
      "expo-gl": fileURLToPath(new URL("./tests/helpers/expo-gl.ts", import.meta.url)),
    },
  },
  test: {
    include: ["tests/**/*.test.{ts,tsx}"],
    environment: "node",
    // Illustration requires resolve to their file path (Metro gives an asset id).
    setupFiles: ["tests/helpers/asset-modules.ts"],
    // Private Linux runners may expose only two cores: Vitest's cores-minus-one
    // default then serializes the suite. Keep isolation and use both cores.
    maxWorkers: process.env.GITHUB_ACTIONS === "true" ? 2 : undefined,
    testTimeout: process.env.LITTLE_ISLAND_SLOW_HOST === "1" ? 1800000 : overloaded ? 600000 : 120000,
  },
});

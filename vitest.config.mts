import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const src = fileURLToPath(new URL("./src", import.meta.url));
const serverOnlyStub = fileURLToPath(new URL("./tests/helpers/server-only.ts", import.meta.url));

const alias = {
  "@": src,
  // „server-only“ wirft außerhalb von Next – im Test durch ein leeres Modul ersetzt.
  "server-only": serverOnlyStub,
};

export default defineConfig({
  test: {
    projects: [
      {
        resolve: { alias },
        test: {
          name: "unit",
          environment: "node",
          include: ["tests/unit/**/*.test.ts"],
          setupFiles: ["tests/helpers/setup.ts"],
          testTimeout: 20_000,
          // jede Testdatei bekommt eigene Dateien (Datenbank, Beispieldaten, Postausgang)
          pool: "forks",
        },
      },
      {
        resolve: { alias },
        test: {
          name: "http",
          environment: "node",
          include: ["tests/http/**/*.test.ts"],
          testTimeout: 180_000,
          hookTimeout: 240_000,
          pool: "forks",
          fileParallelism: false,
        },
      },
    ],
  },
});

import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts", "test/**/*.test.ts", "scripts/**/*.test.ts"],
    // Chromium starten und ein Portal durchklicken dauert
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});

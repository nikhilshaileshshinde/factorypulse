import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globalSetup: "src/test/globalSetup.ts",
    // Test files share one database and reset it, so they must not run at the same time.
    fileParallelism: false,
  },
});

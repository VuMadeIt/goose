import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

/** Integration tests need local Supabase (`pnpm db:start`). */
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./", import.meta.url)) } },
  test: { include: ["tests/integration/**/*.test.ts"], environment: "node", passWithNoTests: true },
});

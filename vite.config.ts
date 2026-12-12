import { defineConfig } from "vite";
export default defineConfig({
  base: "./",
  server: { fs: { deny: ["**/*.sqlite*", "**/.env*", "**/.git/**"] } },
});

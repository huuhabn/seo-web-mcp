import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    lib: {
      entry: fileURLToPath(new URL("./main.tsx", import.meta.url)),
      name: "SeoReport",
      formats: ["iife"],
      fileName: () => "report.js",
      cssFileName: "report",
    },
    outDir: "dist/report-ui",
    emptyOutDir: true,
  },
});

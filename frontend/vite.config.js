import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";

const backendPort = process.env.BACKEND_PORT || "5000";
const frontendPort = Number(process.env.FRONTEND_PORT || "5173");

// Emit dist/sw.js from src/sw.js with a build id, so each build replaces the old offline cache.
function serviceWorkerPlugin() {
  return {
    name: "katuwang-sw",
    apply: "build",
    generateBundle() {
      const source = readFileSync("src/sw.js", "utf8").replace("__BUILD__", Date.now().toString(36));
      this.emitFile({ type: "asset", fileName: "sw.js", source });
    },
  };
}

export default defineConfig({
  plugins: [react(), serviceWorkerPlugin()],
  build: {
    // The Philippine address list (psgc, ~570 kB) is data, not code, and loads only when the School page needs it.
    chunkSizeWarningLimit: 650,
    rollupOptions: {
      output: {
        manualChunks: { react: ["react", "react-dom"] },
      },
    },
  },
  server: {
    hmr: {
      clientPort: frontendPort,
    },
    proxy: {
      "/api": `http://127.0.0.1:${backendPort}`,
    },
  },
});

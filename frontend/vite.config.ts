import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return {
    plugins: [react(), tailwindcss()],
    resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
    server: {
      port: 5173,
      // Optional: set DEV_PROXY_TARGET to avoid CORS while developing.
      proxy: env.DEV_PROXY_TARGET
        ? { "/api": { target: env.DEV_PROXY_TARGET, changeOrigin: true } }
        : undefined,
    },
  };
});

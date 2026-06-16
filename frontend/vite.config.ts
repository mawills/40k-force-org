import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Dev server proxies /api and /media to the Axum backend so the browser only
// ever talks to one origin (no CORS). In prod, Axum serves the static build.
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    proxy: {
      "/api": {
        target: process.env.VITE_API_TARGET ?? "http://backend:8080",
        changeOrigin: true,
      },
    },
  },
});

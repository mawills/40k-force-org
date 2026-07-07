import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Dev server proxies /api to the Axum backend so the browser only ever talks to
// one origin (no CORS). The static build (VITE_STATIC=1) is served from the
// GitHub Pages project subpath, so assets must be requested from there.
export default defineConfig({
  base: process.env.VITE_STATIC ? "/space-wolves-force-org/" : "/",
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

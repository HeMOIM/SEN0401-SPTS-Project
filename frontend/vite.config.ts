import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// With VITE_API_URL="" the app calls the API on its own origin; these proxies forward those paths
// to the backend so a single port can be published (dev server and `vite preview` alike).
const backend = process.env.API_PROXY_TARGET || "http://127.0.0.1:8000";
// The demo with fictional apps (pages under /demo) has its own API process: /demo-api/* -> its /api/*.
const demoBackend = process.env.DEMO_API_PROXY_TARGET || "http://127.0.0.1:8001";
const proxy = {
  ...Object.fromEntries(["/api", "/id", "/ontology"].map((path) => [path, { target: backend, changeOrigin: true }])),
  "/demo-api": {
    target: demoBackend,
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/demo-api/, "/api"),
  },
};

export default defineConfig({
  plugins: [react()],
  server: { proxy },
  preview: { proxy },
  // tokens.test.ts and motion.test.ts read the stylesheets as text; Vitest blanks CSS files unless
  // they are included here.
  test: { css: { include: [/styles\/[a-z]+\.css/] } },
});

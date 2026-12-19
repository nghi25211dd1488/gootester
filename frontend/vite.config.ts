import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { seoDataSplitPlugin } from "./seoDataSplitPlugin";

export default defineConfig({
  plugins: [react(), seoDataSplitPlugin(__dirname)],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src")
    }
  },
  build: {
    outDir: path.resolve(__dirname, "../dist"),
    emptyOutDir: true,
    sourcemap: false,
    target: "es2022",
    cssCodeSplit: true,
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, "index.html"),
        console: path.resolve(__dirname, "console.html")
      },
      output: {
        manualChunks(id) {
          if (id.includes("vite/preload-helper") || id.includes("preload-helper")) {
            return "site-shared";
          }
          if (id.includes("node_modules")) {
            if (id.includes("react-dom") || id.includes("react-router") || id.includes("/react/") || id.includes("scheduler")) {
              return "vendor-react";
            }
            if (id.includes("@tanstack/react-query") || id.includes("@tanstack/query-core")) {
              return "vendor-query";
            }
            if (id.includes("/zod/")) {
              return "vendor-zod";
            }
            if (id.includes("node_modules/three")) {
              return "vendor-three";
            }
            if (id.includes("lucide-react")) {
              return "vendor-icons";
            }
          }
          if (id.includes("virtual:blog-catalog-index")) {
            return "chunk-data-blog-index";
          }
          if (id.includes("virtual:blog-cluster/")) {
            const name = id.split("virtual:blog-cluster/")[1] || "c0";
            return `chunk-data-blog-${name}`;
          }
          if (id.includes("virtual:seo-i18n-lang/")) {
            const lang = id.split("virtual:seo-i18n-lang/")[1] || "en";
            return `chunk-data-i18n-${lang}`;
          }
          if (id.includes("virtual:seo-tools-data")) {
            return "chunk-data-tools";
          }
          if (id.includes("virtual:seo-frameworks-data")) {
            return "chunk-data-frameworks";
          }
          if (id.includes("virtual:seo-errors-data")) {
            return "chunk-data-errors";
          }
          if (id.includes("virtual:seo-declarations-data")) {
            return "chunk-data-declarations";
          }
          if (id.includes("virtual:seo-compare-data")) {
            return "chunk-data-compare";
          }
          if (id.includes("virtual:seo-bofu-data")) {
            return "chunk-data-bofu";
          }
          if (id.includes("/routes/admin/") || id.includes("/features/ops/")) {
            return "chunk-admin";
          }
          if (id.includes("/src/components/three/")) {
            return "vendor-three";
          }
          if (
            id.includes("/src/components/") ||
            id.includes("/src/hooks/") ||
            id.includes("/src/api/") ||
            id.includes("/src/design/") ||
            id.includes("/src/lib/seoHead") ||
            id.includes("/src/lib/seo_titles")
          ) {
            // Keep schemas.ts (and therefore vendor-zod) out of site-shared so public SEO pages never download Zod
            if (id.includes("/src/api/schemas")) {
              return "chunk-validation-zod";
            }
            return "site-shared";
          }
          return undefined;
        }
      }
    }
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8787",
        changeOrigin: false
      }
    }
  }
});

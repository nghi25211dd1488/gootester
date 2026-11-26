import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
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
            if (id.includes("lucide-react")) {
              return "vendor-icons";
            }
          }
          if (id.includes("cluster_1_") || id.includes("cluster_2_") || id.includes("cluster_3_")) {
            return "chunk-blog-c1-3";
          }
          if (id.includes("cluster_4_") || id.includes("cluster_5_") || id.includes("cluster_6_")) {
            return "chunk-blog-c4-6";
          }
          if (id.includes("cluster_7_") || id.includes("cluster_8_") || id.includes("cluster_9_")) {
            return "chunk-blog-c7-9";
          }
          if (id.includes("cluster_10_") || id.includes("cluster_11_")) {
            return "chunk-blog-c10-11";
          }
          if (id.includes("cluster_12_") || id.includes("cluster_13_") || id.includes("/blog_articles")) {
            return "chunk-blog-c12-13";
          }
          if (id.includes("/seo_hubs_data")) {
            return "chunk-seo-hubs-data";
          }
          if (id.includes("/seo_wave3_data")) {
            return "chunk-seo-wave3-data";
          }
          if (id.includes("/seo_wave6_hubs")) {
            return "chunk-seo-wave6-hubs";
          }
          if (id.includes("/seo_wave6_i18n")) {
            return "chunk-seo-wave6-i18n";
          }
          if (id.includes("/seo_wave7_hubs")) {
            return "chunk-seo-wave7-hubs";
          }
          if (id.includes("/seo_wave7_i18n")) {
            return "chunk-seo-wave7-i18n";
          }
          if (id.includes("/routes/admin/") || id.includes("/features/ops/")) {
            return "chunk-admin";
          }
          if (
            id.includes("/src/components/") ||
            id.includes("/src/hooks/") ||
            id.includes("/src/api/") ||
            id.includes("/src/design/")
          ) {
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

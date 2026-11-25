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
        main: path.resolve(__dirname, "index.html")
      },
      output: {
        manualChunks(id) {
          if (id.includes("node_modules")) {
            if (id.includes("react-dom") || id.includes("react-router") || id.includes("/react/")) {
              return "vendor-react";
            }
            if (id.includes("@tanstack/react-query") || id.includes("zod")) {
              return "vendor-data";
            }
            if (id.includes("lucide-react")) {
              return "vendor-icons";
            }
          }
          if (id.includes("/blog_articles") || id.includes("/src/lib/blog/")) {
            return "chunk-blog-data";
          }
          if (id.includes("/routes/public/Blog")) {
            return "chunk-blog-ui";
          }
          if (id.includes("/routes/admin/") || id.includes("/features/ops/")) {
            return "chunk-admin";
          }
          if (id.includes("/routes/customer/") || id.includes("/features/customer/")) {
            return "chunk-customer";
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

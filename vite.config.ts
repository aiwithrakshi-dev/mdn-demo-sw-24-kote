/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
import { jsxLocPlugin } from "@builder.io/vite-plugin-jsx-loc";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import { publicPlatformScript } from "./server/_core/publicConfig";
import { APP_NAME, CREDIT } from "./shared/credits";
function publicConfig(): Plugin {
  return {
    name: "manus-public-platform-config",
    configureServer(server) {
      server.middlewares.use("/api/platform/config.js", (_req, res) => {
        res.setHeader("Content-Type", "application/javascript");
        res.setHeader("Cache-Control", "no-store");
        res.end(publicPlatformScript());
      });
    },
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "api/platform/config.js",
        source: publicPlatformScript(),
      });
    },
  };
}
const creditBanner = `/*! ${APP_NAME} · ${CREDIT.line} */`;
function creditBanners(): Plugin {
  return {
    name: "kote-credit-banners",
    enforce: "post",
    generateBundle(_options, bundle) {
      for (const [name, asset] of Object.entries(bundle)) {
        if (!/\.(css|js)$/.test(name)) continue;
        if (asset.type === "asset")
          asset.source = `${creditBanner}\n${String(asset.source)}`;
        else if (!asset.code.startsWith(creditBanner))
          asset.code = `${creditBanner}\n${asset.code}`;
      }
    },
  };
}
export default defineConfig({
  plugins: [
    publicConfig(),
    react(),
    tailwindcss(),
    jsxLocPlugin(),
    creditBanners(),
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "client", "src"),
      "@shared": path.resolve(import.meta.dirname, "shared"),
      "@assets": path.resolve(import.meta.dirname, "attached_assets"),
    },
  },
  envDir: import.meta.dirname,
  root: path.resolve(import.meta.dirname, "client"),
  publicDir: path.resolve(import.meta.dirname, "client", "public"),
  esbuild: { legalComments: "inline" },
  build: {
    rollupOptions: { output: { banner: creditBanner } },
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
  },
  server: {
    host: true,
    allowedHosts: [
      ".manuspre.computer",
      ".manus.computer",
      ".manus-asia.computer",
      ".manuscomputer.ai",
      ".manusvm.computer",
      "localhost",
      "127.0.0.1",
    ],
    fs: {
      strict: true,
      deny: [
        ".env",
        ".env.*",
        "*.{crt,pem}",
        "**/.git/**",
        "**/.*",
        "**/.manus-logs/**",
      ],
    },
  },
});

import { cpSync } from "node:fs";

import { cloudflare } from "@cloudflare/vite-plugin";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// PDF.js requests these decoders by filename relative to wasmUrl.
cpSync("node_modules/pdfjs-dist/wasm", "public/pdfjs/wasm", { recursive: true });

export default defineConfig({
  plugins: [
    react(),
    cloudflare({
      configPath: process.env.FAMILY_FAX_WRANGLER_CONFIG_PATH,
      persistState: process.env.FAMILY_FAX_PERSIST_PATH
        ? { path: process.env.FAMILY_FAX_PERSIST_PATH }
        : true,
    }),
  ],
  build: {
    sourcemap: true,
  },
});

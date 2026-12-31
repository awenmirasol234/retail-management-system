import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const buildId = process.env.VITE_BUILD_ID || Date.now().toString(36);

function versionManifestPlugin() {
  return {
    name: "version-manifest",
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "version.json",
        source: JSON.stringify({ buildId: buildId })
      });
    },
    configureServer(server) {
      server.middlewares.use("/version.json", function handleVersionRequest(req, res) {
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ buildId: buildId }));
      });
    }
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), versionManifestPlugin()],
  define: {
    __APP_BUILD_ID__: JSON.stringify(buildId)
  },
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:3001",
      "/uploads": "http://localhost:3001"
    }
  }
});

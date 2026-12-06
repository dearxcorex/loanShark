import { fileURLToPath } from "node:url";
import { API_BASE_PATH } from "@loanshark/shared";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const apiPort = process.env.PORT ?? "3000";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  server: {
    port: 5173,
    // In dev the API runs separately; in production Elysia serves both from one origin.
    proxy: { [API_BASE_PATH]: `http://localhost:${apiPort}` },
  },
});

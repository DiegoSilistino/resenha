import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Versão do app do Windows deste mesmo commit, num <meta> do index.html: o app velho lê, vê que vem
// versão nova e baixa antes de oferecer "Atualizar" (um clique atualiza o app e o site juntos).
const appVersion = JSON.parse(readFileSync(new URL("../desktop/package.json", import.meta.url), "utf8")).version as string;

const API = process.env.RESENHA_API ?? "http://localhost:3000";

export default defineConfig({
  plugins: [
    react(),
    { name: "resenha-app-version", transformIndexHtml: (html) => html.replace("</head>", `  <meta name="resenha-app" content="${appVersion}" />
  </head>`) },
  ],
  server: {
    port: 5173,
    // Em desenvolvimento o Vite repassa API e WebSocket para o servidor Node.
    proxy: {
      "/api": { target: API },
      "/ws": { target: API.replace(/^http/, "ws"), ws: true },
    },
  },
  build: {
    outDir: "dist",
    sourcemap: true,
    chunkSizeWarningLimit: 900,
  },
});

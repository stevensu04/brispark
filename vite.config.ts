import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { BRAND } from "./src/config/brand.ts";
import { headers } from "./vercel.json";

export default defineConfig({
  // Relative links, so the site works at a domain root and in a sub-folder.
  base: "./",
  plugins: [react(), { name: "brand", transformIndexHtml: (html) => html.replaceAll("%BRAND%", BRAND.name) }],
  // The accessibility checks are slow when every test file runs at once.
  test: { testTimeout: 15_000, pool: "threads" },
  server: { port: 5190, strictPort: true },
  // The built site with the same headers as the live one, so a rule that blocks something shows here first.
  preview: { port: 5191, strictPort: true, headers: Object.fromEntries(headers[0]!.headers.map(({ key, value }) => [key, value])) },
});

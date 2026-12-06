import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
  test: {
    // Fase 3.1: también pruebas de componentes (.tsx), que declaran `@vitest-environment jsdom` por archivo.
    include: ["tests/**/*.test.{ts,tsx}"],
    environment: "node",
  },
});

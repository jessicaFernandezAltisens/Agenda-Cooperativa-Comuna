import type { Config } from "tailwindcss";

/**
 * Identidad visual de Cooperativa Comuna.
 * Paleta cerrada: no agregar colores fuera de esta lista.
 * Los tonos "claro" son tintes de la misma paleta, solo para fondos de etapa.
 */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        oliva: { DEFAULT: "#4B5D2A", claro: "#E3E9D5" }, // color principal
        papel: "#F3EFE6", // fondo
        ladrillo: { DEFAULT: "#B5452B", claro: "#F5E1DA" }, // SOLO «Sin contacto»
        carbon: { DEFAULT: "#22252A", claro: "#E6E5E1" }, // texto
        mostaza: { DEFAULT: "#D8B65A", claro: "#F7EDCB" },
        blanco: "#FFFFFF",
        cielo: { DEFAULT: "#8FA7B3", claro: "#E4ECF0" },
      },
      fontFamily: {
        titulo: ['"Space Grotesk"', "system-ui", "sans-serif"],
        texto: ['"IBM Plex Sans"', "system-ui", "sans-serif"],
      },
      boxShadow: {
        pizarron: "4px 4px 0 0 #22252A",
        "pizarron-sm": "2px 2px 0 0 #22252A",
      },
    },
  },
  plugins: [],
} satisfies Config;

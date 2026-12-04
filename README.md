# Agenda Comuna

CRM tipo agenda para Cooperativa Comuna (Uruguay). **Fase 1: estructura base e identidad visual.**

Stack: Vite + React 18 + TypeScript + Tailwind CSS 3 (compatible con Lovable).
Datos: solo `localStorage`. Sin backend ni servicios externos (las tipografías van empaquetadas con `@fontsource`).

## Ejecutar en local

Requiere Node.js 18 o superior.

```bash
npm install
npm run dev        # http://localhost:8080
npm run build      # compila en /dist
npm run preview    # sirve la versión compilada
```

## Llevarlo a Lovable

1. Subí esta carpeta a un repositorio de GitHub.
2. En Lovable, importá o conectá ese repositorio.
3. Lovable detecta Vite + Tailwind y el alias `@/` → `src/` sin configuración extra.

## Estructura

```
agenda-comuna/
├── docs/modelo-de-datos.md
├── index.html                 # lang="es-UY", título y favicon
├── public/favicon.svg
├── tailwind.config.ts         # paleta, tipografías y sombras del pizarrón
├── vite.config.ts             # alias @ → src, puerto 8080
├── src/
│   ├── main.tsx
│   ├── App.tsx
│   ├── index.css              # fondo papel, foco visible, hoja, chincheta, botones
│   ├── config/etapas.ts       # etapas y sus colores (un solo lugar)
│   ├── lib/storage.ts         # instantánea global en una sola clave de localStorage
│   ├── config/perfiles.ts     # perfiles y actores sintéticos
│   ├── config/areas.ts        # áreas de trabajo (catálogo cerrado)
│   ├── config/app.ts          # zona horaria de referencia (America/Montevideo)
│   ├── lib/perfilActivo.tsx   # perfil de demo elegido (en memoria)
│   ├── types/                 # modelo de datos (ver docs/modelo-de-datos.md)
│   │   ├── comun.ts · organizacion.ts
│   │   ├── propuesta.ts (comercial) · solicitud.ts (corrección)
│   │   ├── registro.ts (comandos y eventos) · persistencia.ts
│   │   └── derivados.ts
│   ├── components/
│   │   ├── layout/Encabezado.tsx
│   │   ├── layout/Pizarron.tsx
│   │   ├── layout/SelectorPerfil.tsx     # «Entrás como» (demo, no es seguridad real)
│   │   ├── layout/ListaSinContacto.tsx   # único uso del rojo ladrillo
│   │   └── ui/EtiquetaEtapa.tsx
│   └── pages/Inicio.tsx
```

## Identidad visual

| Token Tailwind | Color | Uso |
|---|---|---|
| `oliva` | #4B5D2A | Color principal |
| `papel` | #F3EFE6 | Fondo |
| `ladrillo` | #B5452B | **Solo** la lista «Sin contacto» |
| `carbon` | #22252A | Texto y bordes |
| `mostaza` | #D8B65A | Acentos |
| `blanco` | #FFFFFF | Hojas |
| `cielo` | #8FA7B3 | Etapa «Consulta» |

## Etapas oficiales

| Etapa | Días sin contacto antes de la marca |
|---|---|
| Consulta | 30 |
| Propuesta enviada | 15 |
| Trabajo en curso | 21 |
| Finalizado | Sin límite |
| En pausa | Sin límite |

«Sin contacto» no es una etapa: es una marca que se calcula sola al superar el límite (motor de reglas en una fase posterior). Finalizado y En pausa nunca la reciben.

## Tipos de organización

Sindicato · Cooperativa de primer grado · Cooperativa de segundo grado · Organización social · Gremial · Otra institución.

- Títulos: Space Grotesk (`font-titulo`). Textos: IBM Plex Sans (`font-texto`).
- Etapas con fondos claros (`*-claro`), borde y punto de color, siempre con texto.
- Accesibilidad: enlace «Saltar al pizarrón», foco visible, `prefers-reduced-motion`.

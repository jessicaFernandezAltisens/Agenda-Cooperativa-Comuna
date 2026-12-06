# Agenda Comuna

[![CI](https://github.com/jessicaFernandezAltisens/Agenda-comuna/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/jessicaFernandezAltisens/Agenda-comuna/actions/workflows/ci.yml)

CRM tipo agenda para Cooperativa Comuna (Uruguay).

**Estado: Fase 3.1, inicialización y motor conectados con React, pendiente de aprobación.** El pizarrón muestra los datos confirmados (semilla incluida). Todavía no hay botones operativos ni formularios. Ver `docs/modelo-de-datos.md`, sección 13. Están hechas la estructura base, la identidad visual, el modelo de datos (tipos, persistencia y validación de copias) y el motor de reglas completo: organizaciones (crear, editar, archivar), cambio de etapa, registro de contacto, cálculo de «Sin contacto», propuestas comerciales con sus revisiones y decisiones, y solicitudes de corrección, ajuste y cierre, con sus consultas. La semilla sintética (10 organizaciones de ejemplo con sus antecedentes) se genera solo cuando la clave no existe. Todavía no hay migración ni pantallas de gestión.

Stack: Vite + React 18 + TypeScript + Tailwind CSS 3.
Datos: solo `localStorage`, en una única clave (`agenda-comuna:estado`). No hay backend ni servicios externos; las tipografías van empaquetadas con `@fontsource`.

> Los perfiles (Operación, Revisor, Auditor) son de demostración. **No son seguridad real.**

## Ejecutar en local

Requiere Node.js 18 o superior.

```bash
npm install
npm run dev        # http://localhost:8080
npm run build      # comprueba tipos y compila en /dist
npm run preview    # sirve la versión compilada
npm test           # pruebas automatizadas (Vitest)
```

Comprobación completa desde cero: `npm ci && npm run build && npm test`.

GitHub Actions (`.github/workflows/ci.yml`) repite esa misma comprobación en cada push y pull request hacia `main`.

## Estructura

```
├── docs/modelo-de-datos.md        # modelo, reglas, permisos, validación y pendientes
├── tests/                         # pruebas automatizadas y datos ficticios
├── vitest.config.ts
├── index.html                     # lang="es-UY"
├── public/favicon.svg
├── tailwind.config.ts             # paleta, tipografías y sombras del pizarrón
├── vite.config.ts                 # alias @ → src, puerto 8080
└── src/
    ├── main.tsx · App.tsx
    ├── index.css                  # fondo papel, foco visible, hoja, chincheta, botones
    ├── config/
    │   ├── etapas.ts              # 5 etapas, límites de días y colores
    │   ├── areas.ts               # áreas de trabajo (catálogo cerrado)
    │   ├── perfiles.ts            # perfiles y actores sintéticos
    │   ├── permisos.ts            # perfil autorizado por tipo de comando
    │   └── app.ts                 # zona horaria de referencia (America/Montevideo)
    ├── lib/
    │   ├── storage.ts             # lectura clasificada y escritura protegida de la clave única
    │   ├── validacion.ts          # validación de integridad de copias v1/v2
    │   ├── seguimiento.ts         # días sin contacto y marca «Sin contacto» (calculados)
    │   ├── consultas.ts           # consultas derivadas: activas, por etapa, contadores, «Sin contacto», propuestas, solicitudes
    │   └── perfilActivo.tsx       # perfil de demo elegido (en memoria)
    ├── motor/                     # motor de reglas y reglas de negocio implementadas
    │   ├── motor.ts · reglas.ts · tipos.ts
    │   ├── reglasOrganizaciones.ts      # crear, editar y archivar organizaciones
    │   ├── reglasSeguimiento.ts         # cambiar etapa y registrar contacto
    │   ├── reglasPropuestas.ts          # propuestas comerciales, revisiones y decisiones
    │   ├── reglasSolicitudes.ts         # correcciones, ajustes y cierres
    │   └── persistencia.ts · reloj.ts   # adaptador inyectable y reloj inyectable
    ├── estado/                    # agenda (inicialización + motor) y su conexión con React
    │   └── agenda.ts · AgendaProvider.tsx
    ├── semilla/                   # semilla sintética e inicialización de la clave
    │   └── semilla.ts · inicializacion.ts
    ├── types/                     # modelo de datos
    │   ├── comun.ts · organizacion.ts
    │   ├── propuesta.ts           # propuesta comercial y sus revisiones
    │   ├── solicitud.ts           # corrección y paso a Finalizado
    │   ├── registro.ts            # comandos, antecedentes rechazados y eventos
    │   ├── persistencia.ts        # formatos v1/v2 y estados de lectura
    │   └── derivados.ts           # cálculos no persistidos, CSV y conciliación
    ├── components/
    │   ├── layout/Encabezado.tsx · SelectorPerfil.tsx
    │   ├── layout/ListaSinContacto.tsx   # único uso del rojo ladrillo
    │   ├── layout/EstadoArranque.tsx     # carga y estados de error de arranque
    │   ├── layout/Pizarron.tsx
    │   └── ui/EtiquetaEtapa.tsx
    └── pages/Inicio.tsx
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

- Títulos en Space Grotesk (`font-titulo`) y textos en IBM Plex Sans (`font-texto`).
- Etapas con fondo claro, borde y punto de color, siempre con texto.
- Accesibilidad: enlace «Saltar al pizarrón», foco visible y `prefers-reduced-motion`.

## Etapas oficiales

| Etapa | Días sin contacto antes de la marca |
|---|---|
| Consulta | 30 |
| Propuesta enviada | 15 |
| Trabajo en curso | 21 |
| Finalizado | Sin límite |
| En pausa | Sin límite |

«Sin contacto» no es una etapa: es una marca que calcula la app (`lib/seguimiento.ts`; todavía no se muestra en pantalla). Finalizado y En pausa nunca la reciben.

## Tipos de organización

Sindicato · Cooperativa de primer grado · Cooperativa de segundo grado · Organización social · Gremial · Otra institución.

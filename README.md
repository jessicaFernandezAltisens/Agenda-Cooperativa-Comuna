# Agenda Comuna

[![CI](https://github.com/jessicaFernandezAltisens/Agenda-comuna/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/jessicaFernandezAltisens/Agenda-comuna/actions/workflows/ci.yml)

CRM tipo agenda para Cooperativa Comuna (Uruguay).

**Estado: Fase 3.9, auditoría funcional y de accesibilidad, pendiente de aprobación.** La Fase 3.9 no añade módulos: corrige los defectos de accesibilidad encontrados (contraste, jerarquía de títulos, Escape y retorno del foco al cerrar paneles), resuelve en la interfaz R-20 («Contacto registrado hoy») y R-22 (aviso de solicitud pendiente equivalente) y clasifica los 16 criterios oficiales de aceptación (`docs/criterios-de-aceptacion.md`; matriz en `docs/modelo-de-datos.md`, sección 21). Siguen pendientes la Fase 4 (migración, restauración, R-8, R-16 y cero escrituras ante conflictos de versión), la Fase 5 (exportación y conciliación) y la entrega definitiva. La app abre en una pantalla de acceso (clave de demostración y perfil); después muestra el pizarrón con los datos confirmados (semilla incluida). Desde las tarjetas y desde «Sin contacto» se abre la ficha de cada organización; Operación puede crear, editar y archivar organizaciones, cambiar su etapa y registrar un contacto con un clic (también desde «Sin contacto»). Los días sin contacto se actualizan solos al cambiar el día en Montevideo. En cada ficha están sus propuestas comerciales: Operación crea propuestas y nuevas revisiones tras un rechazo; el Revisor registra la decisión; todas las revisiones quedan como antecedentes de solo lectura. Operación pide correcciones, ajustes (en Finalizado) y cierres; el Revisor los revisa desde la ficha o desde «Solicitudes por revisar», y solo su aprobación aplica los cambios o lleva a Finalizado. El panel tiene buscador y filtros por etapa y tipo (combinados), un resumen general con los totales y la vista «Organizaciones archivadas», de solo consulta. El «Historial de movimientos» muestra, de solo lectura, todo lo confirmado (por organización, tipo de registro y período) con el detalle de cada evento. Ver `docs/modelo-de-datos.md`, secciones 13 a 21. Están hechas la estructura base, la identidad visual, el modelo de datos (tipos, persistencia y validación de copias) y el motor de reglas completo: organizaciones (crear, editar, archivar), cambio de etapa, registro de contacto, cálculo de «Sin contacto», propuestas comerciales con sus revisiones y decisiones, y solicitudes de corrección, ajuste y cierre, con sus consultas. La semilla sintética (10 organizaciones de ejemplo con sus antecedentes) se genera solo cuando la clave no existe. Todavía no hay migración, restauración ni exportación.

Stack: Vite + React 18 + TypeScript + Tailwind CSS 3.
Datos: solo `localStorage`, en una única clave (`agenda-comuna:estado`). No hay backend ni servicios externos; las tipografías van empaquetadas con `@fontsource`.

> Los perfiles (Operación, Revisor, Auditor) son de demostración. **No son seguridad real.**

## Acceso de demostración

Al abrir la app se pide una clave y un perfil.

- **Clave de la demo:** `comuna-demo-2026`. Es sintética y pública: está en el código y cualquiera puede leerla en el navegador. **Acceso local de demostración. No verifica tu identidad ni ofrece seguridad real.**
- **Cambiarla:** edita el valor de `CLAVE_DEMO` en `src/config/acceso.ts` (es el único lugar donde se define) y vuelve a compilar. No pongas ahí una contraseña real.
- **Perfil:** se elige al entrar (Operación, Revisor o Auditor). Para cambiarlo, «Cerrar sesión» y volver a entrar.
- La sesión vive solo en memoria: al recargar la página hay que volver a escribir la clave. Cerrar sesión o recargar **no borra** los datos guardados ni vuelve a generar la semilla.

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
├── docs/modelo-de-datos.md        # modelo, reglas, permisos, validación, pendientes y matriz de aceptación (§21)
├── docs/criterios-de-aceptacion.md # los 16 criterios oficiales (texto literal)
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
    │   ├── acceso.ts              # clave de la demo y aviso de acceso local
    │   ├── perfiles.ts            # perfiles y actores sintéticos
    │   ├── permisos.ts            # perfil autorizado por tipo de comando
    │   └── app.ts                 # zona horaria de referencia (America/Montevideo)
    ├── lib/
    │   ├── storage.ts             # lectura clasificada y escritura protegida de la clave única
    │   ├── validacion.ts          # validación de integridad de copias v1/v2
    │   ├── seguimiento.ts         # días sin contacto y marca «Sin contacto» (calculados)
    │   ├── foco.ts                # retorno del foco al cerrar un panel (Fase 3.9)
    │   ├── importes.ts · formato.ts   # $U en centésimos enteros (es-UY), instantes y actores
    │   ├── historial.ts           # consulta central del historial por registro y período (R-15)
    │   ├── consultas.ts           # consultas derivadas: activas, por etapa, contadores, «Sin contacto», propuestas, solicitudes
    │   └── perfilActivo.tsx       # sesión de demo en memoria: ingresar, cerrar sesión, perfil y actor
    ├── motor/                     # motor de reglas y reglas de negocio implementadas
    │   ├── motor.ts · reglas.ts · tipos.ts
    │   ├── reglasOrganizaciones.ts      # crear, editar y archivar organizaciones
    │   ├── reglasSeguimiento.ts         # cambiar etapa y registrar contacto
    │   ├── reglasPropuestas.ts          # propuestas comerciales, revisiones y decisiones
    │   ├── reglasSolicitudes.ts         # correcciones, ajustes y cierres
    │   └── persistencia.ts · reloj.ts   # adaptador inyectable y reloj inyectable
    ├── estado/                    # agenda (inicialización + motor) y su conexión con React
    │   ├── agenda.ts · AgendaProvider.tsx
    │   ├── useOperacion.ts · ids.ts      # una operación = un comando con su id (reintentos sin duplicar)
    │   ├── calendario.tsx                # «hoy» compartido en America/Montevideo (R-17)
    │   ├── formularioOrganizacion.ts     # datos, errores y cambios de los formularios (sin reglas propias)
    │   ├── propuestas.ts                 # acciones visibles y explicación de conflictos de propuestas
    │   ├── solicitudes.ts                # acciones visibles, versión de partida y cambios de las solicitudes
    │   └── historialDetalle.ts           # valores anterior/nuevo, efectos y motivos de cada evento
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
    │   ├── acceso/SelectorPerfil.tsx · AvisoAccesoLocal.tsx
    │   ├── organizaciones/FichaOrganizacion.tsx · FormularioOrganizacion.tsx · Campo.tsx
    │   ├── organizaciones/CambiarEtapa.tsx · RegistrarContacto.tsx · AvisoOperacion.tsx
    │   ├── propuestas/PropuestasOrganizacion.tsx · FormularioImporte.tsx · RegistrarDecision.tsx
    │   ├── propuestas/HistorialRevisiones.tsx · EstadoDecision.tsx
    │   ├── panel/BarraFiltros.tsx · ResumenGeneral.tsx · OrganizacionesArchivadas.tsx
    │   ├── historial/HistorialMovimientos.tsx · TarjetaMovimiento.tsx
    │   ├── solicitudes/SolicitudesOrganizacion.tsx · SolicitudesPorRevisar.tsx · SolicitarCambio.tsx
    │   ├── solicitudes/DecidirSolicitud.tsx · TarjetaSolicitud.tsx · ListaCambios.tsx · EstadoRevision.tsx
    │   ├── layout/Encabezado.tsx       # perfil activo y «Cerrar sesión»
    │   ├── layout/ListaSinContacto.tsx   # único uso del rojo ladrillo
    │   ├── layout/EstadoArranque.tsx     # carga y estados de error de arranque
    │   ├── layout/Pizarron.tsx
    │   └── ui/EtiquetaEtapa.tsx
    └── pages/Acceso.tsx · Inicio.tsx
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
- Accesibilidad: enlace «Saltar al pizarrón», foco visible, errores anunciados (`role="alert"`), etiquetas en todos los campos, uso a 360 px sin desplazamiento horizontal y `prefers-reduced-motion`.

## Etapas oficiales

| Etapa | Días sin contacto antes de la marca |
|---|---|
| Consulta | 30 |
| Propuesta enviada | 15 |
| Trabajo en curso | 21 |
| Finalizado | Sin límite |
| En pausa | Sin límite |

«Sin contacto» no es una etapa: es una marca que calcula la app (`lib/seguimiento.ts`) y se muestra en la lista «Sin contacto». Finalizado y En pausa nunca la reciben.

## Tipos de organización

Sindicato · Cooperativa de primer grado · Cooperativa de segundo grado · Organización social · Gremial · Otra institución.

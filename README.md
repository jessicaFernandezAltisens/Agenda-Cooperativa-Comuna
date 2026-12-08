# Agenda Comuna

[![CI](https://github.com/jessicaFernandezAltisens/Agenda-comuna/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/jessicaFernandezAltisens/Agenda-comuna/actions/workflows/ci.yml)

CRM tipo agenda para Cooperativa Comuna (Uruguay).

**Estado: Fases 4 y 5 integradas en `main` (Fases 4.6 y 5.4).** La demostración local es funcional de punta a punta para los tres perfiles.
- conflictos de versión sin escrituras (4.1);
- idempotencia y recuperación (R-8, R-16-1, R-16-3, R-23; 4.2);
- migración automática de v1 a v2 (4.3);
- copias de seguridad JSON con restauración validada, confirmada y atómica, y confirmación antes de abandonar operaciones cuyo guardado falló (4.4);
- validación integral sin defectos (4.5).

En la Fase 5, la Fase 5.1 añade el motor de conciliación (`src/lib/conciliacion.ts`). Es lógica pura, sin interfaz, que reconstruye los totales desde los registros y su historial y detalla las diferencias con los resúmenes, los filtros y las fichas. La Fase 5.2 añade el panel «Conciliación» (Resumen general → Conciliación). Es de solo consulta y lo pueden usar los tres perfiles. Compara lo recalculado con lo que muestra cada vista, respeta los filtros vigentes y distingue tres resultados: diferencias, cobertura completa y cobertura parcial. La Fase 5.3 añade «Descargar CSV de lo que ves» en el pizarrón y en las archivadas. Cualquier perfil puede descargar exactamente las organizaciones del filtro vigente, con UTF-8, «;», protección contra fórmulas y conciliación fila a fila con los registros. La Fase 5.4 corrigió la estructura del CSV, la neutralización de fórmulas y el color de la advertencia de Copias, y validó CA-14 de forma integral y la entrega definitiva (repositorio compartido y URL de vista previa). Detalle técnico en `docs/modelo-de-datos.md`, secciones 13 a 32; criterios oficiales en `docs/criterios-de-aceptacion.md`.

## Estado de la Fase 3

| Subfase | Contenido |
|---|---|
| 3.1 | Inicialización de la agenda y conexión del motor con React |
| 3.2 | Acceso local con clave de demostración y perfiles Operación, Revisor y Auditor |
| 3.3 | Creación, edición, consulta y archivo de organizaciones |
| 3.4 | Cambio de etapa, registro de contacto con un clic y calendario de Montevideo |
| 3.5 | Propuestas comerciales, decisiones y revisiones vinculadas |
| 3.6 | Correcciones, ajustes, cierres y su aprobación por el Revisor |
| 3.7 | Buscador, filtros combinados, resumen general y organizaciones archivadas |
| 3.8 | Historial de movimientos por registro y período |
| 3.9 | Auditoría funcional y de accesibilidad; «Contacto registrado hoy» y aviso de solicitud equivalente (solo interfaz) |

**Qué se puede hacer.** Entrar con la clave y un perfil; ver el pizarrón por etapas, el resumen general y «Sin contacto»; buscar y filtrar (etapa y tipo, combinados); abrir la ficha de cada organización. Operación crea, edita y archiva organizaciones, cambia etapas, registra contactos, crea propuestas y nuevas revisiones tras un rechazo y pide correcciones, ajustes y cierres. El Revisor registra las decisiones comerciales y aprueba o rechaza las solicitudes (nunca las propias). El Auditor consulta todo sin poder escribir. Todos consultan las archivadas y el historial de movimientos (por organización, tipo de registro y período).

**Pruebas y compilación (Fase 3.10, instalación limpia).** `npm ci`, 557 pruebas superadas (0 fallidas, 0 omitidas, 0 pendientes, 0 marcadas como fallo esperado), `tsc -b` sin errores y `npm run build` correcto.

**Matriz de aceptación (16 criterios oficiales, cierre de la Fase 5).**

| Criterio | Estado |
|---|---|
| CA-01 a CA-09 | Verificados |
| CA-10 | **Parcialmente verificado.** Tras recargar se vuelven a evaluar los conflictos (CV16) y los rechazos que nunca se guardaron (R-16 residual, R-16e). Los comandos posteriores a una copia restaurada no conservan la idempotencia, y no hay protección entre pestañas (R-4) |
| CA-11 | Verificado respecto a los conflictos (sin escrituras). Ante un requisito inválido, el registro técnico del rechazo modifica la copia guardada sin alterar los datos de negocio. **No se presenta como conformidad inequívoca** |
| CA-12 | Verificado |
| CA-13 | Verificado |
| CA-14 | **Verificado** (Fase 5.4): conciliación de registros, historial, fichas y resúmenes; filtros, pantalla y CSV; «Sin datos» (`docs/modelo-de-datos.md` §32) |
| CA-15 | Verificado |
| CA-16 | **Pendiente:** repositorio compartido con Kodarvia y URL de vista previa, que no son parte de esta fase |

**El encargo de Kodarvia no está completado.**

**Riesgos abiertos.** Las escrituras técnicas ante conflictos de revisión están corregidas en la Fase 4.1, y R-8 (reintento de contacto después de medianoche) está resuelto dentro de la sesión en la Fase 4.2; ambas están integradas en `main` desde la Fase 4.6. R-16 (fallo al persistir un rechazo técnico) está **mitigado parcialmente**: los rechazos pendientes se guardan con la siguiente operación que se guarde bien, y hay un aviso al salir de la página. Si se pierde la memoria de la sesión sin ningún guardado correcto, ese rechazo no se puede recuperar (riesgo residual R-16e). Tras recargar, un conflicto no guardado se vuelve a evaluar (limitación documentada de CV16). R-23: si el reloj del dispositivo retrocede por debajo de una fecha ya confirmada, la operación ya no se rechaza. Queda en espera, sin escribir nada, con el aviso «La fecha del dispositivo no coincide con los datos guardados…», y se reintenta cuando se corrige la hora; está resuelto en los escenarios probados. El reintento de un contacto cuyo guardado falló (R-8) también se conserva si el reloj retrocede antes de reintentarlo. Quedan límites al arrancar con el reloj atrasado y con comandos nuevos fechados con el reloj atrasado (`docs/modelo-de-datos.md`, 24.7 y 24.8). R-20 y R-22 están resueltos solo en la interfaz, no en el motor.

**Limitaciones de la demostración local.** Sin autenticación real: la clave es pública y el perfil se elige libremente (R-18). Una sola sesión de edición: varias pestañas pueden sobrescribirse (R-4). La base histórica de la semilla es sintética y los datos iniciales no tienen evento de alta (R-14). El motivo de una decisión comercial es opcional, conforme al modelo (R-21). Los datos viven solo en este navegador.

**Copias de seguridad (Fase 4.4).** «Resumen general» → «Copias de seguridad»:

- **Obtener:** cualquier perfil descarga `agenda-comuna-copia-AAAA-MM-DD-HHMMSS.json` con todos los datos confirmados (también las archivadas, el historial, los comandos aplicados y los rechazos registrados). No incluye claves ni sesión y no escribe nada.
- **Restaurar:** solo Operación, y la agenda lo comprueba también al ejecutar. Se admiten copias v2 y v1 (v1 se migra con la migración existente). Elegir el archivo solo lo valida; nada cambia hasta marcar la confirmación y pulsar «Restaurar esta copia». Hay una sola escritura en `agenda-comuna:estado`, y si falla, lo anterior queda intacto y se puede reintentar.
- **Se rechazan enteras:** las copias truncadas, de versión desconocida, con ids duplicados, con referencias inexistentes o con un historial incoherente.
- **Bloqueos:** la restauración se bloquea mientras haya un rechazo sin registrar o una operación esperando reintento (incluidas las de los formularios cuyo guardado falló).
- **Guardada pero sin abrir:** si la copia restaurada se guardó pero la agenda no pudo abrirse con ella, lo dice así. «Probar de nuevo» solo vuelve a leer: no repite la escritura, no revierte y no carga la semilla.
- **Salir con cambios sin guardar:** si un guardado falló, salir de la pantalla, cancelar el formulario o cerrar sesión pregunta «¿Querés salir sin guardar?» («Seguir editando» / «Salir sin guardar»). Los borradores no se guardan; cerrar o recargar la pestaña los pierde.
- **Copia local dañada:** se puede restaurar desde la pantalla de aviso, sin semilla ni motor sobre la copia dañada.

Son permisos de demostración, no seguridad real. Detalle en `docs/modelo-de-datos.md`, sección 26.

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
    │   ├── copias.ts              # quién obtiene y quién restaura copias JSON (Fase 4.4)
    │   └── app.ts                 # zona horaria de referencia (America/Montevideo)
    ├── lib/
    │   ├── storage.ts             # lectura clasificada y escritura protegida de la clave única
    │   ├── migracion.ts           # transformación v1 → v2 (Fase 4.3)
    │   ├── copias.ts              # generación y validación previa de copias JSON (Fase 4.4)
    │   ├── conciliacion.ts        # motor de conciliación de resúmenes, filtros y fichas (Fase 5.1)
    │   ├── valoresVistas.ts       # valores que muestran las vistas, para conciliarlos (Fase 5.2)
    │   ├── exportacionCsv.ts      # CSV del filtro vigente y su conciliación (Fase 5.3)
    │   ├── descarga.ts            # descargar un texto y leer un archivo elegido (Fase 4.4)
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
    │   ├── copias/CopiasDeSeguridad.tsx   # obtener y restaurar copias JSON (Fase 4.4)
    │   ├── conciliacion/PanelConciliacion.tsx   # panel de conciliación, solo consulta (Fase 5.2)
    │   ├── solicitudes/SolicitudesOrganizacion.tsx · SolicitudesPorRevisar.tsx · SolicitarCambio.tsx
    │   ├── solicitudes/DecidirSolicitud.tsx · TarjetaSolicitud.tsx · ListaCambios.tsx · EstadoRevision.tsx
    │   ├── layout/Encabezado.tsx       # perfil activo y «Cerrar sesión»
    │   ├── layout/ListaSinContacto.tsx   # único uso del rojo ladrillo
    │   ├── layout/EstadoArranque.tsx     # carga y estados de error de arranque
    │   ├── layout/AvisoRechazosPendientes.tsx # aviso de salida con rechazos sin registrar (Fase 4.2)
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

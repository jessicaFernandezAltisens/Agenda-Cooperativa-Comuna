# Agenda Comuna

[![CI](https://github.com/jessicaFernandezAltisens/Agenda-comuna/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/jessicaFernandezAltisens/Agenda-comuna/actions/workflows/ci.yml)

CRM tipo agenda para Cooperativa Comuna (Uruguay).

**Estado.** Las cinco fases oficiales están desarrolladas e integradas en `main`, y GitHub Actions comprueba en cada push la compilación y las **829 pruebas** (todas superadas en el último CI de `main`). **La entrega a Kodarvia no está completada:** falta CA-16 (despliegue con una URL de vista previa que funcione y repositorio compartido con Kodarvia). El detalle técnico está en `docs/modelo-de-datos.md`, secciones 1 a 33, y los criterios oficiales en `docs/criterios-de-aceptacion.md`.

| Fase | Contenido | Estado |
|---|---|---|
| 1 | Modelo de datos, reglas, permisos y validación | Integrada |
| 2 | Motor de reglas, historial, semilla sintética y persistencia | Integrada |
| 3 | Interfaz completa para los tres perfiles | Integrada |
| 4 | Conflictos sin escrituras, idempotencia y recuperación, migración v1 → v2, copias y restauración | Integrada |
| 5 | Conciliación (motor y panel) y exportación CSV | Integrada |

## Funcionalidades

- **Acceso local de demostración:** una clave pública y un perfil a elegir (Operación, Revisor o Auditor). No es autenticación real.
- **Organizaciones:**
  - pizarrón por etapas con búsqueda y filtros combinados por etapa y tipo;
  - resumen general y lista «Sin contacto», según los límites de cada etapa;
  - ficha de cada organización;
  - alta, edición, cambio de etapa, registro de contacto con un clic y archivo, con confirmación.
- **Propuestas comerciales:** creación, decisión del Revisor y nuevas revisiones vinculadas tras un rechazo, conservando las decisiones históricas.
- **Solicitudes:**
  - correcciones de datos;
  - ajustes de organizaciones finalizadas;
  - cierres, que son la única vía hacia Finalizado.

  Las pide Operación y las aprueba o rechaza un Revisor distinto de quien las pidió.
- **Historial de movimientos:** por organización, tipo de registro y período. Toda operación confirmada deja su movimiento.
- **Robustez:**
  - un mismo comando no tiene dos efectos y un conflicto de versión no escribe nada;
  - un guardado fallido conserva el borrador y se puede reintentar con el mismo identificador;
  - pide confirmación antes de abandonar una operación cuyo guardado falló;
  - migra automáticamente los datos del formato anterior (v1).
- **Copias de seguridad y restauración:** descarga de una copia JSON de los datos confirmados (cualquier perfil). Restauración validada, confirmada y con una sola escritura, solo para Operación, también desde una copia local dañada.
- **Conciliación:** panel de solo consulta, para los tres perfiles, que recalcula los totales desde los registros y su historial y los compara con lo que muestran el resumen, el pizarrón, las archivadas y las fichas.
- **Exportación CSV:** descarga de las organizaciones del filtro vigente (activas o archivadas) para los tres perfiles, conciliada fila a fila con los registros.

## Perfiles y permisos (demo local)

Los perfiles son locales y de demostración: se eligen al entrar, sin verificar la identidad, y **no son seguridad real**. No hay comunicación entre usuarios ni servicios externos. Una solicitud que crea Operación queda guardada en este navegador, y la decide quien entra después como Revisor en ese mismo navegador.

| Perfil | Puede |
|---|---|
| Operación | Gestionar organizaciones, contactos, propuestas y nuevas revisiones; pedir correcciones, ajustes y cierres; restaurar copias |
| Revisor | Registrar las decisiones comerciales y aprobar o rechazar solicitudes (nunca las propias) |
| Auditor | Consultar todo, descargar copias y CSV y usar la conciliación, sin modificar datos |

El motor de reglas aplica los permisos según el perfil activo, también si se lo invoca sin pasar por los botones. Kodarvia aclaró que, si Operación intenta pasar una organización a Finalizado o hacer una corrección crítica, la acción debe rechazarse y requerir el perfil Revisor para confirmarla, con su registro en el historial de movimientos. La implementación lo cumple así:

- Operación no puede pasar directamente a Finalizado ni editar una organización finalizada: el motor lo rechaza.
- Para eso, Operación crea una solicitud de cierre o de ajuste, que un Revisor distinto aprueba.
- Al aprobarla, el cambio se aplica con su movimiento en el historial, vinculado a la solicitud y con su motivo.

Lo que esta implementación trata como «corrección crítica» es el ajuste de una organización finalizada; la aclaración no lo define. Detalle en `docs/modelo-de-datos.md` §33.

**Matriz de aceptación (16 criterios oficiales).**

| Criterio | Estado |
|---|---|
| CA-01 a CA-09 | Verificados |
| CA-10 | **Parcialmente verificado.** Tras recargar se vuelven a evaluar los conflictos (CV16) y los rechazos que nunca se guardaron (R-16 residual, R-16e). Los comandos posteriores a una copia restaurada no conservan la idempotencia, y no hay protección entre pestañas (R-4) |
| CA-11 | Verificado respecto a los conflictos (sin escrituras). Ante un requisito inválido, el registro técnico del rechazo modifica la copia guardada sin alterar los datos de negocio. **No se presenta como conformidad inequívoca** |
| CA-12 | Verificado |
| CA-13 | Verificado |
| CA-14 | **Verificado** (Fase 5.4): conciliación de registros, historial, fichas y resúmenes; filtros, pantalla y CSV; «Sin datos» (`docs/modelo-de-datos.md` §32) |
| CA-15 | Verificado |
| CA-16 | **Pendiente:** el README está completo, pero falta desplegar la app con una URL de vista previa que funcione y compartir el repositorio con Kodarvia |

**El encargo de Kodarvia no está completado.**

**Riesgos abiertos.** Los conflictos de revisión no escriben nada (Fase 4.1) y R-8 (reintento de un contacto después de medianoche) está resuelto dentro de la sesión (Fase 4.2). R-16 (fallo al persistir un rechazo técnico) está **mitigado parcialmente**: los rechazos pendientes se guardan con la siguiente operación que se guarde bien, y hay un aviso al salir de la página. Si se pierde la memoria de la sesión sin ningún guardado correcto, ese rechazo no se puede recuperar (riesgo residual R-16e). Tras recargar, un conflicto no guardado se vuelve a evaluar (limitación documentada de CV16). R-23: si el reloj del dispositivo retrocede por debajo de una fecha ya confirmada, la operación ya no se rechaza. Queda en espera, sin escribir nada, con el aviso «La fecha del dispositivo no coincide con los datos guardados…», y se reintenta cuando se corrige la hora; está resuelto en los escenarios probados. El reintento de un contacto cuyo guardado falló (R-8) también se conserva si el reloj retrocede antes de reintentarlo. Quedan límites al arrancar con el reloj atrasado y con comandos nuevos fechados con el reloj atrasado (`docs/modelo-de-datos.md`, 24.7 y 24.8). R-20 y R-22 están resueltos solo en la interfaz, no en el motor.

**Limitaciones de la demostración local.**
- **Acceso:** no hay autenticación real; la clave es pública y el perfil se elige libremente (R-18).
- **Una sola sesión de edición:** dos pestañas abiertas a la vez pueden sobrescribirse. Es una limitación aceptada del alcance de la demo y no hay sincronización entre pestañas (R-4).
- **Historial de la semilla:** es sintético, y los datos iniciales no tienen evento de alta (R-14).
- **Decisiones comerciales:** su motivo es opcional, conforme al modelo (R-21).

**Copias de seguridad y restauración (Fase 4.4).** «Resumen general» → «Copias de seguridad»:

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

## Datos sintéticos, almacenamiento y reinicio de la demo

**Dónde viven los datos.** Solo en el `localStorage` del navegador de cada visitante, en una única clave: `agenda-comuna:estado`. No hay servidor: cada navegador, y cada dispositivo, tiene sus propios datos, que no se comparten. Esto vale también para una futura URL de vista previa.

**Cuándo se generan.** La primera vez que se entra con la clave y no existe todavía esa clave de almacenamiento, la app genera la semilla, la valida y la guarda una sola vez. Antes de entrar no se escribe nada. Si la clave ya existe, se usa tal cual: nunca se vuelve a sembrar sola. Si contiene datos dañados, la app avisa sin borrarlos, y Operación puede restaurar una copia JSON.

**Qué contienen.** Todos los datos son ficticios (los nombres de las organizaciones llevan «(ejemplo)»):
- **10 organizaciones** del catálogo del briefing, con etapas, tipos, localidades y roles de contacto;
- **3 propuestas comerciales**;
- **3 solicitudes**;
- un **historial sintético** de 6 comandos: 5 aplicados, con sus movimientos, y 1 rechazado, registrado como antecedente técnico.

Las fechas se calculan una sola vez, respecto del día en que se generan: por ejemplo, contactos de hace pocos días o de hace varias semanas, para que aparezcan casos «Sin contacto». Una vez guardadas no cambian.

**Dónde se definen.** En `src/semilla/semilla.ts`, que genera los datos y su historial con el motor real, y en `src/semilla/inicializacion.ts`, que decide cuándo se siembra. Cambiar esos datos es cambiar el código; no están en ningún archivo externo.

**Reiniciar la demo voluntariamente.** Antes, descargá una copia JSON (Resumen general → Copias de seguridad → «Descargar copia JSON»), porque el reinicio **borra todos los datos de la agenda en ese navegador**. Después, elimina solo la clave propia desde las herramientas de desarrollo del navegador:
- en **Application/Almacenamiento → Local Storage**, borra la entrada `agenda-comuna:estado`;
- o en la consola: `localStorage.removeItem("agenda-comuna:estado")`.

No uses `localStorage.clear()`, porque borraría también los datos de otros sitios servidos desde el mismo origen. Al recargar y volver a entrar se genera una semilla nueva, con fechas calculadas desde ese día.

## Ejecutar en local

Probado con Node.js 22, la versión que usa GitHub Actions. Vite 5 necesita como mínimo Node 18.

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

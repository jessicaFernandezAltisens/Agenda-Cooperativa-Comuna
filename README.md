# Agenda Comuna

[![CI](https://github.com/jessicaFernandezAltisens/Agenda-Cooperativa-Comuna/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/jessicaFernandezAltisens/Agenda-Cooperativa-Comuna/actions/workflows/ci.yml)

## Descripción y objetivo del producto

Agenda Comuna es un CRM tipo agenda para **Cooperativa Comuna (Uruguay)**. Reúne en un mismo pizarrón a todas las organizaciones clientes y permite seguir cada propuesta: etapa de la relación, último contacto, propuestas comerciales con sus decisiones y correcciones autorizadas, con un historial completo de movimientos.

El objetivo es que el equipo sepa en todo momento con quién está trabajando, en qué punto está cada relación y qué organizaciones necesitan un contacto, sin perder la trazabilidad de las decisiones.

La aplicación es una **demostración local**: funciona íntegramente en el navegador, con datos sintéticos y perfiles de demostración, sin servidor ni servicios externos.

**Previsualización:** <https://claude.ai/artifact/VMHji3i2GRH37sHqcyfWte>\
**Clave de acceso:** `comuna-demo-2026`

La previsualización permanece privada hasta confirmar el despliegue y los permisos de acceso con Kodarvia.

## Funcionalidades principales

- **Pizarrón por etapas:**
  - búsqueda por nombre y filtros combinados por etapa y tipo de organización;
  - resumen general con los totales por etapa;
  - lista **«Sin contacto»** con las organizaciones que superan el límite de días de su etapa.
- **Organizaciones:** ficha completa; alta, edición, cambio de etapa, registro de contacto con un clic y archivo, con confirmación. Las archivadas se consultan aparte y conservan todos sus antecedentes.
- **Propuestas comerciales:** importes en pesos uruguayos, decisión del Revisor (aceptada o rechazada) y nuevas revisiones vinculadas a la anterior tras un rechazo, sin reescribir las decisiones históricas.
- **Solicitudes:**
  - correcciones de datos;
  - ajustes de organizaciones finalizadas;
  - cierres, que son la única vía hacia Finalizado.

  Las pide Operación y las aprueba o rechaza un Revisor distinto de quien las pidió.
- **Historial de movimientos:** cada operación confirmada deja su movimiento, con los valores anteriores y nuevos. Se puede consultar por organización, tipo de registro y período.
- **Copias de seguridad y restauración:** descarga de una copia JSON con todos los datos confirmados. Restauración validada por completo, con confirmación expresa y una sola escritura.
- **Conciliación:** panel de solo consulta que recalcula los totales desde los registros y su historial y los compara con lo que muestran el resumen, el pizarrón, las archivadas y las fichas, detallando cualquier diferencia.
- **Exportación CSV:** descarga de las organizaciones del filtro vigente (activas o archivadas), conciliada fila a fila con los registros.
- **Robustez:**
  - reenviar un mismo comando con los mismos datos no repite su efecto (idempotencia, con las excepciones documentadas en CA-10), y un conflicto de versión no modifica nada;
  - si un guardado falla, se conserva lo escrito y se puede reintentar;
  - antes de abandonar una operación sin guardar, se pide confirmación;
  - los datos del formato anterior se actualizan automáticamente.

### Etapas oficiales

| Etapa | Días sin contacto antes de la marca |
|---|---|
| Consulta | 30 |
| Propuesta enviada | 15 |
| Trabajo en curso | 21 |
| Finalizado | Sin límite |
| En pausa | Sin límite |

«Sin contacto» no es una etapa: es una marca que la aplicación calcula con la fecha de hoy en Montevideo (`src/lib/seguimiento.ts`). Finalizado, En pausa y las organizaciones archivadas nunca la reciben.

### Tipos de organización

Sindicato · Cooperativa de primer grado · Cooperativa de segundo grado · Organización social · Gremial · Otra institución.

## Perfiles y permisos

Al entrar se elige uno de tres perfiles locales de demostración. **No son autenticación real:** el perfil se elige libremente y sirve para mostrar las reglas de permisos.

| Perfil | Puede |
|---|---|
| Operación | Gestionar organizaciones, contactos, propuestas y nuevas revisiones; pedir correcciones, ajustes y cierres; restaurar copias de seguridad |
| Revisor | Registrar las decisiones comerciales y aprobar o rechazar solicitudes, nunca las propias |
| Auditor | Consultar todo, descargar copias JSON y CSV y usar la conciliación, sin modificar datos |

- **Los permisos los aplica el motor de reglas** según el perfil activo, también si se lo invoca sin pasar por los botones de la interfaz.
- **Confirmación por el Revisor.** Si Operación intenta pasar una organización a Finalizado o corregir una organización finalizada, el motor lo rechaza. Para hacerlo, Operación crea una solicitud de cierre o de ajuste y un Revisor distinto la confirma. Al aprobarla, el cambio se aplica con su movimiento en el historial, vinculado a la solicitud y con su motivo.
- **Todo ocurre en el mismo navegador.** No hay comunicación entre usuarios ni servicios externos: quien entra como Revisor ve las solicitudes guardadas en ese navegador.

## Tecnologías utilizadas

- **Vite 5**, **React 18**, **TypeScript** y **Tailwind CSS 3**.
- **Vitest** con jsdom para las pruebas automatizadas, y **GitHub Actions** para la integración continua.
- **Tipografías empaquetadas** con `@fontsource`: Space Grotesk para títulos e IBM Plex Sans para textos.
- **Persistencia** en `localStorage`, en una única clave. No hay backend.

### Identidad visual y accesibilidad

| Color | Valor | Uso |
|---|---|---|
| Oliva | #4B5D2A | Color principal |
| Papel | #F3EFE6 | Fondo |
| Ladrillo | #B5452B | **Solo** la lista «Sin contacto» |
| Carbón | #22252A | Texto y bordes |
| Mostaza | #D8B65A | Acentos y avisos |
| Blanco | #FFFFFF | Hojas |
| Cielo | #8FA7B3 | Etapa «Consulta» |

La interfaz está en español rioplatense y se puede usar entera con teclado:
- enlace «Saltar al pizarrón» y foco visible;
- errores anunciados a los lectores de pantalla y etiquetas en todos los campos;
- uso a 360 px de ancho sin desplazamiento horizontal;
- respeto de `prefers-reduced-motion`.

## Instalación y ejecución

Probado con **Node.js 22**, la versión que usa la integración continua. Vite 5 necesita como mínimo Node 18.

```bash
npm ci             # instala las dependencias exactas del package-lock.json
npm run dev        # servidor de desarrollo en http://localhost:8080
npm run build      # comprueba tipos y compila en /dist
npm run preview    # sirve la versión compilada
npm test           # pruebas automatizadas (Vitest)
```

Comprobación completa desde cero: `npm ci && npm run build && npm test`.

## Acceso a la demostración y cambio de clave

Al abrir la aplicación se piden una clave y un perfil.

- **Clave de la demostración:** `comuna-demo-2026`. Es sintética y pública: está en el código y cualquiera puede leerla en el navegador. **Acceso local de demostración. No verifica tu identidad ni ofrece seguridad real.**
- **Cambiar la clave:** editá el valor de `CLAVE_DEMO` en `src/config/acceso.ts`, que es el único lugar donde se define, y volvé a compilar. No pongas ahí una contraseña real.
- **Cambiar de perfil:** «Cerrar sesión» y volver a entrar.
- **Sesión:** vive solo en memoria. Al recargar hay que volver a escribir la clave, pero los datos guardados se conservan.

## Datos sintéticos

**Qué contienen.** Todos los datos son ficticios; los nombres de las organizaciones llevan «(ejemplo)» y los contactos se identifican por su rol, nunca por el nombre de una persona.
- **10 organizaciones** del catálogo del briefing, con etapas, tipos, localidades, áreas de trabajo y roles de contacto;
- **3 propuestas comerciales**;
- **3 solicitudes**;
- un **historial sintético** de 6 comandos: 5 aplicados, con sus movimientos, y 1 rechazado, registrado como antecedente técnico.

**Cuándo se generan.** La primera vez que se entra con la clave, si todavía no hay datos guardados, la aplicación genera la semilla, la valida y la guarda una sola vez. Antes de entrar no se escribe nada. Si ya hay datos, se usan tal cual y nunca se vuelve a sembrar sola.

**Cómo se preparan.** Las fechas se calculan una sola vez, respecto del día en que se generan: por ejemplo, contactos de hace pocos días o de varias semanas, para que aparezcan casos «Sin contacto». Una vez guardadas no cambian.

**Dónde se definen.** En `src/semilla/semilla.ts`, que genera los datos y su historial con el motor de reglas real, y en `src/semilla/inicializacion.ts`, que decide cuándo se siembra. Para cambiar los datos de ejemplo hay que editar esos archivos.

## Persistencia y copias de seguridad

**Dónde viven los datos.** En el `localStorage` del navegador de cada visitante, en una única clave: `agenda-comuna:estado`. Cada navegador y cada dispositivo tiene sus propios datos, que no se comparten. Esto vale también para una versión publicada en internet. La aplicación no usa otras claves, ni `sessionStorage`, ni cookies.

**Copias de seguridad** (Resumen general → Copias de seguridad):
- **Descargar:** cualquier perfil obtiene `agenda-comuna-copia-AAAA-MM-DD-HHMMSS.json` con todos los datos confirmados. Incluye las archivadas, el historial, los comandos aplicados y los rechazos registrados, pero no la clave ni la sesión, y no escribe nada.
- **Restaurar:** solo Operación. Elegir el archivo solo lo valida; nada cambia hasta confirmar expresamente.
  - Una copia truncada, de versión desconocida, con identificadores duplicados, referencias inexistentes o un historial incoherente se rechaza entera.
  - Si el guardado falla, los datos anteriores quedan intactos y se puede reintentar.
  - La restauración se bloquea mientras haya información pendiente de guardar.
- **Datos dañados:** si los datos guardados están dañados, la aplicación avisa sin borrarlos y permite restaurar una copia.

**Reiniciar la demostración.** Antes, descargá una copia JSON, porque el reinicio **borra todos los datos de la agenda en ese navegador**. Después, eliminá solo la clave propia desde las herramientas de desarrollo:
- en **Application → Local Storage**, borrá la entrada `agenda-comuna:estado`;
- o en la consola: `localStorage.removeItem("agenda-comuna:estado")`.

No uses `localStorage.clear()`, porque borraría también datos de otros sitios del mismo origen. Al recargar y volver a entrar se genera una semilla nueva, con fechas calculadas desde ese día.

## Validación y calidad: 829 pruebas superadas

- **829 pruebas automatizadas** cubren las reglas de negocio, el motor y sus permisos, la persistencia y la recuperación ante fallos, la migración, las copias y la restauración, la conciliación, la exportación CSV y la interfaz para los tres perfiles. Todas se superan, sin pruebas omitidas, pendientes ni marcadas como fallo esperado.
- **GitHub Actions** (`.github/workflows/ci.yml`) ejecuta `npm ci`, `npm run build` y `npm test` en cada push y pull request hacia `main`.
- **Navegador:** la interfaz se validó en Chromium a 1280 y 360 px de ancho, con los tres perfiles: navegación con teclado, sin desplazamiento horizontal ni errores de consola.

### Matriz de aceptación (16 criterios oficiales)

| Criterio | Estado |
|---|---|
| CA-01 a CA-09 | Verificados |
| CA-10 | **Parcialmente verificado.** Un mismo comando no tiene dos efectos, también tras recargar. Excepciones: un conflicto de versión, que no se guarda, y un rechazo cuyo registro nunca llegó a guardarse se vuelven a evaluar tras recargar. Los comandos posteriores a una copia restaurada no conservan la idempotencia, y no hay protección entre pestañas |
| CA-11 | **Verificado respecto a los conflictos**, que no escriben nada. Ante un requisito inválido, los datos de negocio no cambian, pero el registro técnico del rechazo modifica la copia guardada. **No se presenta como conformidad inequívoca** |
| CA-12 | Verificado |
| CA-13 | Verificado |
| CA-14 | Verificado |
| CA-15 | Verificado |
| CA-16 | **Pendiente:** la previsualización está creada y comprobada, pero falta habilitar el acceso externo y completar la entrega a Kodarvia |

La evidencia de cada criterio está en `docs/modelo-de-datos.md`.

## Limitaciones conocidas

- **Acceso de demostración:** la clave es pública y el perfil se elige libremente. No hay autenticación ni seguridad real.
- **Una sola sesión de edición:** dos pestañas abiertas a la vez pueden sobrescribirse, porque no hay sincronización entre pestañas. Es una limitación aceptada del alcance de la demostración.
- **Datos por navegador:** los datos no se comparten entre navegadores ni dispositivos. `localStorage` admite unos 5 MB por sitio.
- **Información nunca guardada:** cerrar o recargar la pestaña pierde los borradores y las operaciones cuyo guardado falló.
- **Restauración:** reemplaza los datos actuales y no se puede deshacer sin otra copia.
- **Idempotencia (CA-10)** y **registro técnico de rechazos (CA-11):** ver la matriz de aceptación.
- **Reloj del dispositivo:** si al abrir la aplicación la fecha del dispositivo es anterior a la de los datos guardados, hay que corregirla y recargar. Si la fecha retrocede con la aplicación abierta, las operaciones quedan en espera, sin guardar nada, hasta que se corrija.
- **Historial de la semilla:** los registros iniciales no tienen movimiento de alta, así que la conciliación los informa como «sin historial» en lugar de darlos por verificados.
- **CSV:** usa «;» como separador. Las celdas que podrían ejecutarse como fórmulas se exportan con un apóstrofo inicial, que queda visible.

## Documentación técnica

- **`docs/modelo-de-datos.md`:** modelo de datos, reglas de negocio, permisos, validación, motor de reglas, persistencia, migración, copias, conciliación y exportación; decisiones, riesgos, historial detallado del desarrollo y evidencia de la matriz de aceptación.
- **`docs/criterios-de-aceptacion.md`:** los 16 criterios oficiales, con su texto literal.

### Estructura del código

```
├── docs/                 # documentación técnica y criterios de aceptación
├── tests/                # pruebas automatizadas y datos ficticios
├── public/favicon.svg
├── index.html            # lang="es-UY"
├── tailwind.config.ts    # paleta, tipografías y sombras del pizarrón
├── vite.config.ts        # alias @ → src, puerto 8080
└── src/
    ├── config/           # etapas, áreas, perfiles, permisos, clave de acceso, zona horaria
    ├── types/            # modelo de datos: organizaciones, propuestas, solicitudes, registros, persistencia
    ├── motor/            # motor de reglas, reglas de negocio, adaptador de persistencia y reloj
    ├── lib/              # almacenamiento, validación, migración, copias, conciliación, CSV y consultas
    ├── estado/           # agenda, operaciones, calendario y protección de salida
    ├── semilla/          # datos sintéticos e inicialización
    ├── components/       # pizarrón, fichas, propuestas, solicitudes, historial, copias y conciliación
    └── pages/            # acceso e inicio
```

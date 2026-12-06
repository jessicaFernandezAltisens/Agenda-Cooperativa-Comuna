# Fase 1 — Diseño técnico del modelo · Agenda Comuna

**Estado:** propuesta pendiente de aprobación. No incluye código funcional, pantallas ni motor de reglas.

**Leyenda**

- **[R]** Requisito obligatorio del encargo.
- **[D]** Decisión técnica propuesta, pendiente de aprobación.
- **A-n** Ambigüedad de negocio sin resolver (sección 10). Donde aparece, el modelo deja el punto abierto y no inventa una regla.

Los perfiles son de demostración: el acceso es local, con una clave escrita en el código y **sin verificación de identidad**. No son autenticación ni seguridad real [R].

---

## 0. Relación con el repositorio actual

`main` contiene un modelo previo («Fase 2.7»). Este diseño parte del encargo actual y reutiliza las decisiones compatibles. Diferencias que hay que resolver:

| Tema | Repositorio actual | Este diseño |
|---|---|---|
| Paso a Finalizado | Solo mediante una solicitud aprobada | Abierto: el encargo dice que «la persona usuaria selecciona la etapa» y también que el Revisor «decide cierres» (**A-1**) |
| Correcciones | Entidad `Solicitud` | `PropuestaCambio`, con la terminología del encargo [D] |
| Revisiones comerciales | Anidadas dentro de la propuesta | Cada revisión es una propuesta propia, vinculada con `revisaA` [D] |
| Comando rechazado de la semilla | `antecedentesRechazados` | `comandosRechazados` [D] |
| Localidad | Opcional | Obligatoria, texto libre (**A-14**) |

Si este diseño se aprueba, la fase de implementación tendrá que adaptar los tipos, la validación y las pruebas existentes (**A-0**).

---

## 1. Entidades, identificadores y relaciones

| Entidad | Identificador [D] | Se persiste | Origen |
|---|---|---|---|
| Organización cliente | `org_<uuid>` | Sí | [R] |
| Propuesta comercial (cada revisión es un registro) | `pco_<uuid>` | Sí | [R] |
| Propuesta de cambio (corrección, ajuste o cierre) | `pca_<uuid>` | Sí | [R] |
| Comando aplicado | `cmd_<uuid>` | Sí | [R] |
| Comando rechazado (solo antecedente de la semilla) | `cmd_<uuid>` | Sí | [R] semilla · [D] colección |
| Evento de dominio | `evt_<uuid>` | Sí | [R] |
| Perfil | `operacion` · `revisor` · `auditor` | No (catálogo en código) | [R] |
| Actor sintético | `act_<alias>` | No (catálogo en código) | [R] |
| Catálogos: etapas, tipos y áreas | Ids fijos en kebab-case | No (código) | [R] |

Los identificadores son UUID v4 generados en el cliente con un prefijo legible. Nunca se reutilizan, ni siquiera tras archivar [D].

```mermaid
erDiagram
    ORGANIZACION ||--o{ PROPUESTA_COMERCIAL : "recibe"
    PROPUESTA_COMERCIAL |o--o| PROPUESTA_COMERCIAL : "revisaA (revisión anterior rechazada)"
    ORGANIZACION ||--o{ PROPUESTA_CAMBIO : "es objeto de"
    COMANDO_APLICADO ||--|{ EVENTO : "produce"
    EVENTO }o--o| ORGANIZACION : "afecta"
    EVENTO }o--o| PROPUESTA_COMERCIAL : "afecta"
    EVENTO }o--o| PROPUESTA_CAMBIO : "afecta"
    PROPUESTA_CAMBIO |o--o| EVENTO : "se aplica en"
    ACTOR }o--|| PERFIL : "pertenece a"
    COMANDO_APLICADO }o--|| ACTOR : "firma"
    COMANDO_RECHAZADO }o--|| ACTOR : "firma"
    PROPUESTA_COMERCIAL }o--|| ACTOR : "creador / decisor"
    PROPUESTA_CAMBIO }o--|| ACTOR : "creador / decisor"
```

- Cada evento afecta exactamente a **un** registro (`entidad`: organización, propuesta comercial o propuesta de cambio) [D].
- Un comando aplicado produce uno o más eventos. Solo `decidir-propuesta-cambio` aprobada produce dos: uno sobre la propuesta de cambio y otro sobre la organización [D].
- El ciclo de formación abierto de la cooperativa **no** es una organización y no existe en el modelo [R].
- No hay reservas, consumos, entregas ni inventario: no corresponden a esta aplicación [R].

---

## 2. Diccionario de datos

Tipos base [D]: `Fecha` = `"AAAA-MM-DD"`; `Instante` = ISO 8601 en UTC; «hoy» se calcula en la zona `America/Montevideo`.

### 2.1 Organización

| Campo | Tipo | Restricciones | Origen |
|---|---|---|---|
| `id` | `org_<uuid>` | Único e inmutable | [R] |
| `nombre` | texto, 1–120 caracteres | Se recortan los espacios. Es único según su forma normalizada (sin distinguir mayúsculas ni tildes y con los espacios internos colapsados). La comparación incluye las organizaciones archivadas (**A-12**) | [R] unicidad · [D] longitud y espacios |
| `tipo` | enum (6) | `sindicato`, `cooperativa-primer-grado`, `cooperativa-segundo-grado`, `organizacion-social`, `gremial`, `otra-institucion` | [R] |
| `localidad` | texto, 1–80 caracteres | Texto libre (**A-14**) | [R] campo · [D] tipo |
| `areaTrabajo` | enum (4) | `investigacion`, `formacion`, `analisis-economico`, `acompanamiento-gestion`. Una sola (**A-13**) | [R] |
| `contactoRol` | texto, 1–80 caracteres | Rol del contacto (p. ej. «Secretaría de formación»). Nunca el nombre de una persona; no se puede verificar automáticamente, así que la interfaz lo indicará. Uno por organización (**A-13**) | [R] |
| `etapa` | enum (5) | Al crear: `consulta` | [R] |
| `fechaUltimoContacto` | `Fecha` | Fecha real de calendario, nunca posterior a «hoy». Al crear se indica, con «hoy» como valor por defecto | [R] no futura · [D] valor por defecto |
| `archivo` | `{ en: Instante, por: ActorId } \| null` | `null` = activa | [R] estado · [D] forma |
| `version` | entero ≥ 1 | 1 al crear; +1 por cada evento de esta organización | [R] trazabilidad · [D] forma |
| `creadaEn` · `creadaPor` | `Instante` · `ActorId` | Inmutables | [D] |

### 2.2 Propuesta comercial

Cada revisión es un registro propio. La nueva revisión apunta a la anterior con `revisaA` [D].

| Campo | Tipo | Restricciones | Origen |
|---|---|---|---|
| `id` | `pco_<uuid>` | Único e inmutable | [R] |
| `organizacionId` | `org_…` | Tiene que existir. Inmutable | [R] |
| `numeroRevision` | entero ≥ 1 | 1 sin `revisaA`; si no, el de la anterior + 1 | [D] |
| `revisaA` | `pco_… \| null` | Misma organización; la anterior tiene que estar `rechazada` (**A-19**); como mucho una revisión por cada anterior | [R] vínculo · [D] reglas |
| `importe` | `{ moneda: "UYU", centesimos: entero ≥ 0 } \| null` | Se congela al confirmar la creación y nunca se modifica (**A-6**, **A-7**) | [R] |
| `estado` | `pendiente \| aceptada \| rechazada` | Transiciones en la sección 3.2 | [R] |
| `decision` | `{ por: ActorId, en: Instante, motivo: texto \| null } \| null` | `null` mientras está pendiente. Una sola vez e inmutable. `por` ≠ `creadaPor`. `motivo` obligatorio si se rechaza | [R] |
| `version` · `creadaEn` · `creadaPor` | | Como en la organización | [R] / [D] |

### 2.3 Propuesta de cambio

| Campo | Tipo | Restricciones | Origen |
|---|---|---|---|
| `id` | `pca_<uuid>` | Único e inmutable | [R] |
| `tipo` | `correccion \| cierre` | Distinta de la propuesta comercial. Falta confirmar si «ajuste» es un tipo propio y qué es un «cierre» (**A-4**) | [R] diferenciación · [D] valores |
| `registro` | `{ tipo: "organizacion", id: org_… }` | Registro afectado. Tiene que existir | [R] |
| `versionPartida` | entero ≥ 1 | Versión del registro que tenía a la vista el creador | [R] |
| `cambios` | `correccion`: `{ campos: Partial<CamposEditables> }` con al menos un campo · `cierre`: `{ etapa: "finalizado" }` | Solo campos autorizados; nunca ids, versiones ni historial | [R] |
| `valoresPartida` | los mismos campos, con su valor en `versionPartida` | Para mostrar las diferencias sin reconstruir el historial | [D] |
| `motivo` | texto, 1–500 caracteres | Obligatorio | [R] |
| `estado` | `pendiente \| aprobada \| rechazada` | Sección 3.3 | [R] |
| `decision` | `{ por, en, motivo: texto \| null } \| null` | `por` ≠ `creadaPor` y con perfil Revisor | [R] |
| `aplicadaEn` | `evt_… \| null` | Evento que aplicó el cambio; solo si está aprobada | [D] |
| `version` · `creadaEn` · `creadaPor` | | | [R] / [D] |

### 2.4 Comando

| Campo | Tipo | Restricciones | Origen |
|---|---|---|---|
| `id` | `cmd_<uuid>` | Clave de idempotencia. Se genera al abrir el formulario y se conserva en los reintentos | [R] |
| `tipo` | enum (sección 7.1) | | [R] |
| `entidad` | `{ tipo, id }` | Registro objetivo. Al crear, el id nuevo | [R] |
| `actor` | `ActorId` | Del catálogo; su perfil es el que se usa para los permisos | [R] |
| `instante` | `Instante` | | [R] |
| `revisionEsperada` | entero ≥ 0 | `version` del registro objetivo que el actor tenía a la vista; 0 al crear | [R] campo · [D] semántica |
| `datos` | objeto según `tipo` | Claves exactas | [R] |

- **`ComandoAplicado`** = `{ comando, huella, revision, eventoIds, resultado }`. `huella` es un resumen canónico de `tipo`, `entidad`, `actor`, `revisionEsperada` y `datos`; el instante no cuenta [D].
- **`ComandoRechazado`** (solo antecedente histórico) = `{ comando, huella, codigo, detalle }`. Sin eventos y sin revisión [D].

### 2.5 Evento

| Campo | Tipo | Restricciones | Origen |
|---|---|---|---|
| `id` | `evt_<uuid>` | Único | [R] |
| `comandoId` | `cmd_…` | Comando aplicado de origen | [R] |
| `fecha` | `Instante` | | [R] |
| `actor` · `perfil` | `ActorId` · `PerfilId` | Copia del perfil en ese momento | [R] |
| `entidad` | `{ tipo, id }` | Registro afectado | [D] |
| `versionAnterior` · `versionNueva` | enteros | `versionNueva` = `versionAnterior` + 1; 0 → 1 al crear | [R] |
| `estadoAnterior` · `estadoNuevo` | instantánea completa del registro \| `null` | `null` solo al crear | [R] |
| `efecto` | lista de `{ campo, antes, despues }` | Cambios en estados, etapas, fechas e importes | [R] |
| `propuestaCambioId` · `motivo` | `pca_… \| null` · texto \| null | Obligatorios cuando el evento aplica una corrección o un cierre | [R] |
| `revisionGlobal` | entero | La revisión que dejó su comando | [D] |

### 2.6 Perfiles y actores [R]

Hay tres perfiles fijos. Se propone un actor sintético por perfil: `act_operacion_demo`, `act_revisor_demo` y `act_auditor_demo` [D]. Ningún actor tiene nombre de persona.

---

## 3. Transiciones válidas

### 3.1 Etapas de la organización

La persona usuaria elige la etapa mediante `cambiar-etapa` [R]. El encargo no restringe otros pasos, así que el modelo no añade ninguno [D].

| Desde ↓ / Hacia → | Consulta | Propuesta enviada | Trabajo en curso | Finalizado | En pausa |
|---|---|---|---|---|---|
| Consulta | — | ✓ | ✓ | **A-1** | ✓ [R] |
| Propuesta enviada | ✓ | — | ✓ | **A-1** | ✓ [R] |
| Trabajo en curso | ✓ | ✓ | — | **A-1** | ✓ [R] |
| Finalizado | **A-2** | **A-2** | **A-2** | — | ✓ [R] |
| En pausa | ✓ | ✓ | ✓ | **A-1** | — |

- No se puede pasar a la misma etapa. Tampoco se puede cambiar la etapa de una organización archivada [D].
- **Registrar contacto no cambia la etapa** [R]. «Sin contacto» no es una etapa: se calcula (sección 5) [R].
- Crear o decidir una propuesta comercial no cambia la etapa automáticamente [R: la etapa la elige la persona usuaria].

| Etapa | Límite sin contacto [R] |
|---|---|
| Consulta | 30 días |
| Propuesta enviada | 15 días |
| Trabajo en curso | 21 días |
| Finalizado · En pausa | Sin límite: nunca aparecen en «Sin contacto» |

### 3.2 Propuesta comercial

| Desde | Hacia | Comando | Condiciones |
|---|---|---|---|
| (nueva) | `pendiente` | `crear-propuesta-comercial` | La organización existe y no está archivada |
| `pendiente` | `aceptada` | `decidir-propuesta-comercial` | Quién decide: **A-3**. El decisor no puede ser el creador [R] |
| `pendiente` | `rechazada` | `decidir-propuesta-comercial` | Motivo obligatorio [R] |
| `rechazada` | — (la propuesta no cambia) | `revisar-propuesta-comercial` | Crea **otra** propuesta `pendiente`, con `revisaA` apuntando a ella [R] |
| `rechazada` | `aceptada` | **Prohibido** | [R] |
| `aceptada` | cualquiera | **Prohibido** (estado final) | [D] |

No existe la edición genérica de propuestas: el estado solo cambia con estos comandos [R].

### 3.3 Propuesta de cambio

| Desde | Hacia | Comando | Condiciones |
|---|---|---|---|
| (nueva) | `pendiente` | `crear-propuesta-cambio` | No modifica la organización [R] |
| `pendiente` | `aprobada` | `decidir-propuesta-cambio` | Revisor distinto del creador [R]. `versionPartida` tiene que coincidir con la versión actual; si no, se rechaza con `conflicto-version` [D]. En la misma operación: evento de aplicación sobre la organización con `propuestaCambioId` y `motivo` [R] |
| `pendiente` | `rechazada` | `decidir-propuesta-cambio` | Revisor distinto del creador; se conserva el motivo [R] |
| `aprobada` · `rechazada` | cualquiera | **Prohibido** (estado final) | [R] decisión histórica |

### 3.4 Archivado

`activa → archivada` con `archivar-organizacion`, que la interfaz confirma antes [R]. La organización sale de las listas y contadores activos y conserva su historial y sus referencias [R]. Si se puede desarchivar: **A-12**.

---

## 4. Matriz de permisos por perfil

El motor de reglas aplica los permisos según el perfil del actor de cada comando. La interfaz solo los refleja: ocultar un botón no es suficiente [R].

| Acción | Operación | Revisor | Auditor | Origen |
|---|---|---|---|---|
| Ver panel, listas, fichas y buscador | ✓ | ✓ | ✓ | [D] |
| Crear y editar organizaciones | ✓ | — | — | [R] flujos originales |
| Cambiar etapa (salvo Finalizado: **A-1**) | ✓ | — | — | [R] |
| Registrar contacto | ✓ | — | — | [R] |
| Archivar, con confirmación | ✓ | — | — | [D] **A-12** |
| Crear propuesta comercial o una revisión | ✓ | — | — | [D] |
| Decidir propuesta comercial | — | ✓ (nunca una propia) | — | [D] **A-3** |
| Crear propuesta de cambio | ✓ | — | — | [R] «propone cambios» |
| Decidir correcciones y cierres (nunca los propios) | — | ✓ | — | [R] |
| Consultar historial | ✓ | ✓ | ✓ | [R] Auditor · [D] resto (**A-18**) |
| Consultar conciliación y diferencias | — | — | ✓ | [R] Auditor · **A-18** |
| Exportar CSV y copia JSON | ✓ | ✓ | ✓ | [D]: no modifica datos |
| Restaurar copia | — | ✓ | — | [D] **A-17** |
| Emitir cualquier comando | — | — | **Nunca** | [R] |

Regla adicional del motor: en toda decisión, `decision.por` ≠ `creadaPor` [R].

---

## 5. Editables, derivados e instantáneas históricas

| Categoría | Contenido | ¿Se guarda? |
|---|---|---|
| **Editable** (solo mediante comandos) | Organización: `nombre`, `tipo`, `localidad`, `areaTrabajo`, `contactoRol`, `fechaUltimoContacto`, `etapa` y `archivo`. Propuestas: solo su decisión, una única vez | Sí |
| **Derivado** (se calcula siempre) | Días sin contacto; marca «Sin contacto» (`días > límite` de su etapa, solo en activas con límite); contadores por etapa y tipo; total de activas; propuesta vigente de cada cadena de revisiones; indicadores («Sin datos» si el denominador es 0); resultado de búsqueda y filtros; contenido del CSV; nombre normalizado; conciliación | **Nunca** [R] |
| **Histórico inmutable** | Eventos con sus estados anterior y nuevo; comandos aplicados y rechazados; importes congelados; decisiones, decisores y motivos; `versionPartida` y `valoresPartida`; perfil en cada evento | Sí. Solo se agrega [R] |

- Días sin contacto = días de calendario entre `fechaUltimoContacto` y «hoy» en `America/Montevideo` [R cálculo · D zona].
- «Supera el límite» se interpreta como `días > límite`: en Consulta, la marca aparece el día 31 [R].

---

## 6. Persistencia versionada

### 6.1 Clave y forma

Una única clave propia: `agenda-comuna:estado` [R una clave · D nombre]. La aplicación no lee ni escribe ninguna otra.

```jsonc
// v2 (formato vigente)
{
  "schemaVersion": 2,
  "revision": 5,                       // +1 por cada comando aplicado
  "entidades": {
    "organizaciones": [ /* Organización */ ],
    "propuestasComerciales": [ /* Propuesta comercial */ ],
    "propuestasCambio": [ /* Propuesta de cambio */ ]
  },
  "eventos": [ /* Evento */ ],
  "comandosAplicados": [ /* ComandoAplicado */ ],
  "comandosRechazados": [ /* solo antecedentes de la semilla */ ]   // [D]
}

// v1 (heredado): solo entidades
{ "schemaVersion": 1, "entidades": { /* las mismas colecciones */ } }
```

### 6.2 Carga

| Situación | Acción |
|---|---|
| La clave **no existe** | Única vía para cargar la semilla [R] |
| v2 válida (incluida una con listas vacías) | Se usa tal cual. Una lista vacía no es una primera visita [R] |
| v1 válida | Migración a v2 en memoria y validación completa como v2. Después, una sola escritura (si es automática o con confirmación: **A-22**) [R] |
| Versión desconocida, JSON truncado, ids duplicados, referencias inexistentes o secuencias rotas | Rechazo **total**: no se escribe, no se recarga la semilla y la copia queda intacta. Se ofrece restaurar desde una copia [R] |

### 6.3 Migración v1 → v2 [R]

- Añade `revision: 1`, `eventos: []`, `comandosAplicados: []` y `comandosRechazados: []` [D: esta última].
- Conserva todos los identificadores, importes y valores.
- No inventa eventos: una copia migrada no tiene movimientos previos.
- La copia v1 se sustituye solo si la v2 resultante es válida.

### 6.4 Escritura

1. Se construye el nuevo estado completo en memoria.
2. Se valida entero.
3. Se escribe **una sola vez** (`setItem`) [R].
4. Solo si la escritura funciona se actualiza el estado de la aplicación y se muestra el mensaje de éxito [R].
5. Si falla, se mantienen el estado anterior, el borrador del formulario y el mismo `id` de comando, para reintentar sin duplicar [R].

### 6.5 Restauración [R]

Se lee el archivo JSON, se clasifica (v1 o v2) y se valida entero. Después se muestra un resumen y se pide confirmación. Se reemplaza la clave propia en una sola escritura. Nunca hay restauraciones parciales.

### 6.6 Varias pestañas o dispositivos

No se garantiza la exclusión entre dispositivos [R]. Entre pestañas se escucha el evento `storage`: se recarga el estado y las operaciones con una versión desactualizada se rechazan por conflicto [D].

### 6.7 Estructura de la semilla [R], que se cargará en una fase posterior

| # | Organización | Etapa | Último contacto | Propuesta comercial | ¿Sin contacto? |
|---|---|---|---|---|---|
| 1 | Sindicato de Trabajadores Gráficos (ejemplo) | Propuesta enviada | hoy − 20 | Pendiente, $U 85.000 | Sí (20 > 15) |
| 2 | Federación de Cooperativas del Litoral (ejemplo) | Propuesta enviada | hoy − 18 | Pendiente, $U 140.000 | Sí (18 > 15) |
| 3 | Cooperativa de Vivienda Barrio Norte (ejemplo) | Trabajo en curso | hoy − 5 | — | No |
| 4 | Red de Ollas Comunitarias del Oeste (ejemplo) | Trabajo en curso | hoy − 12 | — | No |
| 5 | Gremial de Pequeños Comercios (ejemplo) | Consulta | hoy − 35 | — | Sí (35 > 30) |
| 6 | Sindicato de la Salud Privada (ejemplo) | Consulta | hoy − 8 | — | No |
| 7 | Cooperativa Textil Las Piedras (ejemplo) | Finalizado | **A-8** | — | Nunca |
| 8 | Colectivo de Huertas Urbanas (ejemplo) | Finalizado | **A-8** | — | Nunca |
| 9 | Instituto de Estudios Laborales (ejemplo) | En pausa | **A-8** | — | Nunca |
| 10 | Cooperativa de Transporte del Este (ejemplo) | Propuesta enviada | hoy − 3 | Pendiente, $U 60.000 | No |

Las fechas relativas se convierten a fechas absolutas en la primera carga (**A-9**). Tipos, localidades y áreas: los del encargo.

Antecedentes propuestos [D] (dependen de **A-1**, **A-4**, **A-5** y **A-10**):

| Rev. | Comando | Actor | Resultado |
|---|---|---|---|
| 1 | `crear-propuesta-cambio` (cierre de la organización 7) | Operación | Propuesta de cambio pendiente |
| 2 | `decidir-propuesta-cambio` → aprobada | Revisor | Cierre aplicado: la organización 7 queda en Finalizado, que es su valor confirmado |
| 3 | `crear-propuesta-cambio` (corrección de `contactoRol`, organización 3) | Operación | Pendiente |
| 4 | `decidir-propuesta-cambio` → rechazada, con motivo | Revisor | Sin cambios en la organización |
| 5 | `crear-propuesta-cambio` (ajuste de la organización 7, posterior al cierre) | Operación | **Pendiente, sin aplicar** |
| — | `registrar-contacto` emitido por el Auditor | Auditor | `comandosRechazados`, código `sin-permiso`, sin evento |

- Seis ids distintos; revisiones 1–5 consecutivas.
- Dos propuestas de cambio: una pendiente y otra rechazada.
- Creador y revisor distintos; todas las referencias son existentes.
- Los importes y los valores confirmados no cambian.
- Los comandos ya están en `comandosAplicados`, así que la idempotencia impide volver a ejecutarlos al cargar.

---

## 7. Comandos, eventos y propuestas de cambio

### 7.1 Catálogo de comandos

| Comando | Perfil | Objetivo | `datos` | Efecto |
|---|---|---|---|---|
| `crear-organizacion` | Operación | organización (esperada 0) | campos editables sin `etapa` | Crea en `consulta` [R] |
| `editar-organizacion` | Operación | organización | `{ campos }` | Solo esos campos (**A-11**) |
| `cambiar-etapa` | Operación | organización | `{ etapa }` | Solo `etapa` |
| `registrar-contacto` | Operación | organización | `{ fecha }` (= «hoy» al emitirlo) | Solo `fechaUltimoContacto` [R] |
| `archivar-organizacion` | Operación | organización | `{}` | `archivo` |
| `crear-propuesta-comercial` | Operación | propuesta comercial (esperada 0) | `{ organizacionId, importe }` | Crea en `pendiente` |
| `revisar-propuesta-comercial` | Operación | propuesta comercial nueva (esperada 0) | `{ revisaA, importe }` | Crea la revisión vinculada; la anterior no cambia |
| `decidir-propuesta-comercial` | **A-3** | propuesta comercial | `{ estado, motivo }` | Solo `estado` y `decision` |
| `crear-propuesta-cambio` | Operación | propuesta de cambio (esperada 0) | `{ tipo, registro, versionPartida, cambios, motivo }` | Crea en `pendiente`; la organización no cambia [R] |
| `decidir-propuesta-cambio` | Revisor ≠ creador | propuesta de cambio | `{ decision, motivo }` | Decisión. Si se aprueba, también el evento de aplicación |

### 7.2 Orden de validación de un comando

Ningún paso modifica el estado hasta el 9 [R].

1. **Idempotencia.** Si el id ya existe con la misma huella, se devuelve el resultado guardado sin escribir. Si existe con otra huella, se rechaza con `id-reutilizado` [R].
2. **Forma** de los datos según el tipo.
3. **Permiso** del perfil del actor; creador ≠ decisor.
4. **Referencias** existentes y del tipo correcto.
5. **Estado previo y reglas:** transición válida, nombre único, fecha no futura, registro no archivado.
6. **Revisión esperada** = versión actual del registro; si no coincide, `conflicto-version` [R].
7. Se construyen los eventos y el nuevo estado (`revision` + 1 y `version` + 1 en cada registro afectado).
8. Se valida el estado completo.
9. Se persiste una vez y se devuelve el resultado.

Códigos de rechazo [D]: `id-reutilizado`, `datos-invalidos`, `sin-permiso`, `referencia-inexistente`, `regla-incumplida`, `conflicto-version` y `error-almacenamiento`. Los rechazos que se producen durante el uso **no** se persisten [R: rechazar sin modificar el estado].

### 7.3 Historial

Se consulta filtrando los eventos por `entidad.id` y por un rango de `fecha`, más los comandos rechazados de la semilla. Nunca se elimina nada [R].

---

## 8. Reglas de negocio inviolables

Todas son [R], salvo las marcadas con [D].

1. Una organización nueva empieza en Consulta.
2. «Sin contacto» se calcula y no se guarda. Finalizado, En pausa y las organizaciones archivadas nunca aparecen en esa lista.
3. Registrar contacto solo cambia `fechaUltimoContacto` y la fija en «hoy».
4. La fecha de último contacto nunca es futura.
5. Los nombres de organización son únicos sin distinguir mayúsculas ni tildes.
6. No se guarda ningún contador. Todo indicador se deriva de los registros fuente.
7. El archivado excluye la organización de las listas y contadores activos sin borrar su historial ni sus referencias.
8. No se borra físicamente ningún registro confirmado o referenciado.
9. Una propuesta comercial rechazada nunca pasa a aceptada. Para cambiarla se crea una nueva revisión vinculada, y la decisión anterior se conserva.
10. Los importes confirmados no cambian nunca.
11. Una propuesta de cambio pendiente no modifica el estado confirmado.
12. En toda decisión, el decisor es un actor distinto del creador y con el perfil autorizado.
13. El Auditor no modifica datos.
14. Los permisos se aplican en el motor de reglas.
15. Cada operación se valida entera y se persiste una sola vez. El mensaje de éxito solo aparece después de guardar.
16. Mismo id y mismos datos: un único efecto. Mismo id con datos distintos: rechazo sin cambios.
17. Las operaciones con una revisión desactualizada se rechazan.
18. La semilla solo se carga si la clave no existe.
19. Las copias inválidas se rechazan enteras: sin restauración parcial y sin recargar la semilla.
20. La migración conserva los identificadores y los importes.
21. Solo se toca la clave propia de la aplicación.
22. Solo datos sintéticos; el alias es siempre «Cooperativa Comuna».
23. Cada evento cumple `versionNueva = versionAnterior + 1`, y su `estadoAnterior` coincide con el `estadoNuevo` del evento previo del mismo registro [D].

---

## 9. Estructura de archivos propuesta [D]

Stack: Vite, React 18, TypeScript y Tailwind CSS, compatible con Lovable. TypeScript y Vite son decisiones técnicas.

```
src/
├── config/            # catálogos: etapas y límites, tipos, áreas, perfiles, actores, permisos,
│                      # zona horaria, clave de acceso de la demo
├── dominio/
│   ├── tipos/         # organizacion, propuestaComercial, propuestaCambio, comando, evento,
│   │                  # persistencia (v1, v2)
│   ├── reglas/        # (fase posterior) motor: validación de comandos, transiciones, permisos
│   └── derivados/     # (fase posterior) sinContacto, contadores, indicadores, conciliación
├── persistencia/      # (fase posterior) lectura clasificada, escritura única, migración,
│                      # validación de copias, restauración
├── semilla/           # (fase posterior) datos sintéticos y antecedentes
├── pantallas/         # (fase posterior) ver la lista de abajo
└── componentes/       # (fase posterior)
docs/fase-1-modelo.md
tests/
```

Pantallas necesarias para los requisitos explícitos [D]. No se añade ningún otro módulo.

| Pantalla | Cubre |
|---|---|
| Acceso | Clave, selección de perfil y aviso de acceso local sin verificación |
| Panel de seguimiento | Contadores, lista «Sin contacto» e indicadores |
| Organizaciones | Buscador, filtros combinados por etapa y tipo, exportación CSV |
| Ficha de organización | Datos, registrar contacto, cambiar etapa, archivar, propuestas comerciales y de cambio |
| Formulario de organización | Alta y edición |
| Revisiones pendientes | Decisiones sobre propuestas de cambio y, según **A-3**, comerciales |
| Historial | Movimientos por registro y período |
| Conciliación | Contadores frente a registros fuente y detalle de diferencias |
| Copias | Copia JSON, validación y restauración con confirmación |

---

## 10. Ambigüedades y decisiones pendientes de aprobación

### 10.1 Ambigüedades de negocio (no se resuelven inventando requisitos)

| # | Pregunta | Propuesta, si me la pides |
|---|---|---|
| A-0 | ¿Este diseño sustituye al modelo de la «Fase 2.7» que ya está en `main`? | Sí, adaptando y reutilizando la validación y las pruebas existentes |
| A-1 | ¿Operación puede elegir Finalizado directamente, o pasar a Finalizado es un «cierre» que decide el Revisor? | Ninguna: es decisión de negocio |
| A-2 | ¿Se puede salir de Finalizado hacia Consulta, Propuesta enviada o Trabajo en curso? | Ninguna |
| A-3 | ¿Quién registra que el cliente aceptó o rechazó una propuesta comercial? | Revisor (como en el repositorio actual) |
| A-4 | En esta aplicación, ¿qué es un «cierre» y qué diferencia hay entre «corrección» y «ajuste»? | Cierre = paso a Finalizado; ajuste = corrección sobre una organización cerrada |
| A-5 | «Dos propuestas sobre registros existentes», ¿son propuestas de cambio o comerciales? | De cambio |
| A-6 | «Los nuevos cálculos utilizan la configuración vigente»: no hay ninguna configuración económica definida (tarifas ni precios) | No crear configuración; importes manuales |
| A-7 | ¿El importe es obligatorio en toda propuesta comercial? ¿Con centésimos? | Opcional; guardado en centésimos |
| A-8 | Fecha de último contacto de las organizaciones 7, 8 y 9 de la semilla (no indicada) | Necesito el dato o la regla |
| A-9 | ¿Las fechas de la semilla son relativas al día de la primera carga o fijas? | Relativas, convertidas a absolutas al cargar |
| A-10 | Las 10 organizaciones y 3 propuestas comerciales no tienen comando de creación: ¿se aceptan como estado base sin eventos (igual que una copia migrada)? | Sí |
| A-11 | ¿Qué cambios hace Operación directamente y cuáles requieren una propuesta de cambio? | Edición directa en los flujos originales; propuesta de cambio para correcciones de registros cerrados |
| A-12 | Archivado: ¿quién archiva, se puede desarchivar, y una archivada bloquea su nombre? | Operación; sin desarchivar; sí bloquea |
| A-13 | ¿Un único rol de contacto y una única área por organización? | Uno y una |
| A-14 | Localidad: ¿texto libre o lista de departamentos? ¿Obligatoria? | Texto libre y obligatoria |
| A-15 | ¿Qué indicadores debe mostrar el panel? | P. ej. aceptadas / decididas y «Sin contacto» / activas con límite |
| A-16 | Columnas del CSV | Id, nombre, tipo, localidad, área, contacto (rol), etapa, último contacto, días y marca «Sin contacto» |
| A-17 | ¿Quién puede restaurar copias? ¿Se aceptan copias v1? | Revisor; sí, migrándolas |
| A-18 | ¿Operación y Revisor pueden ver el historial y la conciliación? | Historial sí; conciliación solo el Auditor |
| A-19 | ¿Se puede revisar una propuesta comercial pendiente, o solo una rechazada? | Solo una rechazada |
| A-20 | ¿Una clave para todos y después elegir perfil, o una clave por perfil? | Una clave y un selector de perfil |
| A-21 | ¿Hace falta motivo al aceptar? ¿Y al aprobar una propuesta de cambio? | Opcional en ambos casos |
| A-22 | ¿La migración de v1 es automática al cargar o requiere confirmación? | Automática, con aviso |

### 10.2 Decisiones técnicas propuestas, pendientes de aprobación

| # | Decisión |
|---|---|
| D-1 | Clave `agenda-comuna:estado` |
| D-2 | Ids con prefijo + UUID v4 |
| D-3 | `revisionEsperada` = versión del registro objetivo (no la revisión global) |
| D-4 | Importes en centésimos enteros, moneda `UYU` |
| D-5 | Zona horaria `America/Montevideo` para «hoy» y los días sin contacto |
| D-6 | Cada revisión comercial es un registro propio, vinculado con `revisaA` |
| D-7 | Colección `comandosRechazados` para el antecedente de la semilla |
| D-8 | Idempotencia comparando una huella canónica (el instante no cuenta) |
| D-9 | Los rechazos durante el uso no se persisten |
| D-10 | Sincronización entre pestañas con el evento `storage` |
| D-11 | TypeScript y Vite; estructura de archivos de la sección 9 |
| D-12 | Antecedentes de la semilla de la sección 6.7 |

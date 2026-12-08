# Modelo de datos — Agenda Comuna

Estado: **Fase 1.4, modelo consolidado, pendiente de aprobación**. Solo tipos, persistencia y su validación; no hay motor de reglas, semilla ni pantallas nuevas.

- **[B] Briefing**: requisito literal del briefing o del encargo.
- **[I] Interpretación de negocio aprobada** (Fase 1.4) para esta demo, donde el encargo admitía más de una lectura.
- **[T] Decisión técnica**: indicada en las instrucciones de diseño.
- **[TP] Decisión técnica provisional**: revisable cuando se confirme el alcance.

## 0. Decisiones definitivas (Fase 1.4)

| # | Decisión | Origen |
|---|---|---|
| A-1 | La persona usuaria elige la etapa. Las etapas distintas de Finalizado se cambian con `cambiar-etapa`; para elegir Finalizado se crea una solicitud `paso-a-finalizado`, que decide un Revisor distinto del creador | [B] etapa elegida por la persona usuaria y cierres decididos por el Revisor · [I] forma de combinarlos |
| A-2 | Desde Finalizado se puede pasar a cualquier etapa con `cambiar-etapa`, incluida En pausa | [B] En pausa desde cualquier etapa · [I] resto de salidas |
| A-3 | La decisión comercial (respuesta del cliente) la registra el Revisor, nunca el creador de la revisión | [B] creador ≠ decisor · [I] perfil que registra |
| A-4 | **Cierre** = solicitud `paso-a-finalizado` aprobada. **Ajuste** = solicitud `correccion` sobre una organización cerrada. Sin tipos ni módulos nuevos | [I] |
| A-5 | Las dos propuestas sobre registros existentes de la semilla son solicitudes: el ajuste pendiente y una corrección rechazada (sección 7) | [B] recuentos · [I] tipo |
| A-8 | Los registros sintéticos que el catálogo no detalla se completan de forma coherente, sin pedir materiales al cliente (sección 7) | [B] |
| A-10 | El estado base no tiene comandos de creación (versión 1, sin eventos); los comandos históricos solo explican antecedentes y no se vuelven a ejecutar al cargar | [B] antecedentes · [I] estado base |
| A-21 | Hay **tres motivos distintos** (sección 3): el de los cambios solicitados (obligatorio), el de la decisión de la solicitud (opcional) y el del evento de ajuste (obligatorio, el de la corrección). El motivo de rechazo comercial sigue siendo opcional | [B] conservar los motivos · [I] obligatoriedad |

Decisiones técnicas: se mantienen D-1 (clave), D-2 (prefijos actuales), D-3 (revisión esperada = versión del registro; ver sección 6), D-4 (centésimos), D-5 (zona horaria) y D-11 (estructura actual). **D-9 revisada en la Fase 2.7.1 (R-3, opción B autorizada):** los rechazos definitivos de comandos identificables se registran en `antecedentesRechazados` (sección 6.1). Se descartan D-6 (las revisiones siguen dentro de la propuesta), D-7 (se mantiene `antecedentesRechazados`) y D-8 (sin huella persistida; sección 6). Se pospone D-10 (sincronización entre pestañas; no es obligatoria). D-12: semilla de la sección 7. **D-9 acotada en la Fase 4.1:** los conflictos de versión (`conflicto-version`) quedan fuera del registro: no hacen ninguna escritura y se recuerdan solo en la sesión (sección 23).

Los perfiles son de demostración y **no son seguridad real**.

## 1. Entidades

| Entidad | Id | Archivo | Origen |
|---|---|---|---|
| Organización | `org_<uuid>` | `types/organizacion.ts` | [B] |
| Propuesta comercial (contiene sus revisiones `rpc_<uuid>`) | `prp_<uuid>` | `types/propuesta.ts` | [B] |
| Solicitud (corrección o paso a Finalizado) | `sol_<uuid>` | `types/solicitud.ts` | [B] corrección · [TP] paso a Finalizado |
| Comando aplicado | `cmd_<uuid>` | `types/registro.ts` | [B] |
| Antecedente rechazado sintético | `cmd_<uuid>` | `types/registro.ts` | [B] |
| Evento de dominio | `evt_<uuid>` | `types/registro.ts` | [B] |
| Perfil / actor sintético | `operacion`… / `act_operacion`… | `config/perfiles.ts` | [B] |
| Catálogos: 5 etapas, 6 tipos, 4 áreas | fijos | `config/*` | [B] |
| Zona horaria de referencia | `America/Montevideo` | `config/app.ts` | [T] |

## 2. Organización

| Campo | Regla | Origen |
|---|---|---|
| `nombre` | Único sin distinguir mayúsculas ni tildes, incluidas las archivadas; al editar se excluye el propio registro | [T] |
| `tipo`, `areaTrabajo` | Del catálogo; una sola área | [B] / [T] |
| `localidad` | **Opcional** (`null` = sin localidad) | [B] |
| `contactoRol` | Un contacto por rol, sin nombres personales | [B] |
| `etapa` | Manual; al crear, Consulta. **Finalizado solo mediante solicitud autorizada** (A-1); desde Finalizado, cualquier etapa (A-2) | [B] / [I] |
| `fechaUltimoContacto` | Al crear, hoy. Editable, nunca futura | [T] |
| `archivadaEn` | Archiva Operación con confirmación; sin desarchivado ni borrado físico | [T] |

Campos editables, tanto por edición ordinaria como por corrección (`CampoEditableOrganizacion`): nombre, tipo, localidad, contactoRol, areaTrabajo y fechaUltimoContacto. **Nunca** etapa, ids, versiones ni fechas de sistema [T]. Todos los campos son `readonly`: el estado solo cambia mediante eventos y el historial no se sobrescribe [T].

## 3. Propuestas comerciales y solicitudes

| | Propuesta comercial | Solicitud |
|---|---|---|
| Para qué | Oferta a una organización [B] | `correccion` de un antecedente [B] (ajuste si la organización está cerrada [I]) o `paso-a-finalizado` = cierre [I] |
| Crea | Operación [T] | Operación [T] |
| Decide | Revisor registra la decisión comercial [I] | Revisor aprueba o rechaza [B] |
| Decisión | Pendiente → aceptada / rechazada, con **motivo** opcional conservado [B] | Pendiente → aprobada / rechazada, con **motivo de la decisión** opcional conservado (`string \| null`; `null` mientras está pendiente) [B] / [I] |
| Al aprobar | No cambia la etapa [T] | Evento vinculado (`solicitudId` + `motivo`): ajuste o cambio a Finalizado [B] |
| Contenido | Revisiones enlazadas; importe opcional en centésimos de $U [B] | `partida` (organización + `versionPartida`) y `cambios` **explícitos** [B] |

- Las solicitudes solo admiten `{ tipo: "correccion", campos: CambiosOrganizacion }` o `{ tipo: "paso-a-finalizado" }`. No hay cambios genéricos [B].
- Las decisiones, los motivos y los importes históricos son inmutables y no se pueden corregir [B].
- **No confundir los motivos** [B] / [I]:
  - `Solicitud.motivo`: por qué se piden los cambios. Obligatorio y nunca cambia.
  - `Solicitud.decision.motivo`: por qué se decide así (p. ej. el motivo del rechazo). Opcional.
  - `Evento.motivo` del ajuste o cierre aplicado: el motivo de la corrección, es decir, `Solicitud.motivo`. **R-2, resuelto (Fase 1.5):** la validación exige que sea exactamente `Solicitud.motivo`; si es otro texto, incluido el motivo de la decisión, la copia se rechaza entera (C1–C4).
- Solo una revisión rechazada admite una nueva revisión vinculada [T].
- Creador y decisor son siempre actores sintéticos distintos [B].
- No hay retirada de propuestas ni un módulo de cierres [B].

**Nadie puede saltarse la autorización** [B]: `cambiar-etapa` no admite Finalizado, la edición ordinaria y las correcciones no admiten `etapa`, y la única vía es `paso-a-finalizado` decidida por un Revisor.

## 4. Persistencia

Una única clave: `agenda-comuna:estado` [B].

| | v1 [B] | v2 [B] |
|---|---|---|
| `schemaVersion` | 1 | 2 |
| `organizaciones`, `propuestas`, `solicitudes` | ✅ | ✅ |
| `revision` (global) | — | ✅ |
| `eventos`, `comandosAplicados` | — | ✅ |
| `antecedentesRechazados` | — | ✅ [B] colección separada |

### Lectura clasificada (`leerEstado`)

| Estado | Cuándo | ¿Se puede escribir? |
|---|---|---|
| `inexistente` | La clave no existe | Sí |
| `valida` | v2 con estructura, ids, referencias y secuencias correctas | Sí |
| `pendiente-migracion` | v1 bien formada | **No** |
| `formato-desconocido` | `schemaVersion` distinto de 1 o 2 | **No** |
| `invalida` | Ilegible o truncada, incompleta, ids duplicados, referencias inexistentes o secuencia incoherente | **No** |

- Ninguna copia es válida solo por su `schemaVersion` [B]: `lib/validacion.ts` la valida entera (sección 4.1).
- Las copias inválidas no se sustituyen por un estado vacío [B]: la app avisa «No pudimos usar los datos guardados. Quedaron intactos.».
- `guardarEstado` vuelve a leer y valida tanto la copia actual como el estado nuevo antes de escribir [T].

### 4.1 Validación de integridad (`lib/validacion.ts`) [B]

Una sola infracción invalida la copia **entera**: no se escribe nada ni se sustituye por un estado vacío.

| Ámbito | Comprobaciones |
|---|---|
| Forma | Claves exactas en cada objeto (ni ausentes ni desconocidas), tipos de dato correctos y textos obligatorios no vacíos |
| Catálogos | Etapa, tipo, área, actor, estados de decisión, tipo de solicitud, tipo de comando, código de rechazo y moneda `UYU` |
| Fechas | Fechas de calendario reales (sin 30 de febrero), instantes ISO en UTC y último contacto nunca posterior a «hoy» en America/Montevideo |
| Unicidad | Ids únicos en toda la copia; nombres únicos sin distinguir mayúsculas ni tildes, archivadas incluidas |
| Referencias | Existencia **y tipo**: propuesta → organización, partida → organización, comando → registro objetivo, `crear-propuesta` → organización de sus datos, evento → comando aplicado, registro y solicitud |
| Propuestas | Al menos una revisión; números 1…N encadenados; solo la última puede no estar rechazada; decisión completa y coherente con su estado; registra un Revisor distinto del creador; importe en centésimos enteros ≥ 0 |
| Solicitudes | Cambios solo en campos autorizados; versión de partida ≤ versión actual; decide un Revisor distinto del creador; motivo de la decisión `null` si está pendiente, y `null` o texto no vacío si está decidida |
| Comandos aplicados | Comando completo; **perfil autorizado** para su tipo (`config/permisos.ts`); registro objetivo del tipo correcto; **datos admitidos** por su tipo (sección 4.2); al menos un evento; revisiones consecutivas que terminan en la revisión global |
| Antecedentes rechazados | Registro técnico, no estado de negocio. Forma básica del comando, id único, código de catálogo distinto de `id-reutilizado`, detalle y `sintetico` booleano. Con `sintetico: false` (registrado en uso) se exige además `registradoEn`. `conflicto` solo con `conflicto-version`. Sin eventos. **Pueden documentar una operación inválida** sin invalidar la copia |
| Eventos | Campos completos; incluidos en los `eventoIds` de su comando; mismo actor y su perfil; `versionNueva = versionAnterior + 1`; estados anterior y nuevo con su id y versión; misma revisión global que su comando; si tienen solicitud, debe estar aprobada y llevar motivo; versiones encadenadas por registro hasta la versión actual |

| Historial | El último `estadoNuevo` de cada registro es **idéntico** al registro actual (comparación estructural, no solo de versión). `revisionEsperada` del comando = `versionAnterior` del evento sobre su objetivo (0 en las creaciones) |
| Correspondencia | Cada comando aplicado tiene **exactamente un evento sobre su registro objetivo**, y el estado resultante coincide con sus datos. Ningún comando afecta a otros registros, salvo `decidir-solicitud` aprobada: un evento sobre la solicitud y un ajuste (o paso a Finalizado) sobre la organización de partida, vinculado por `solicitudId`, con motivo y partiendo de `versionPartida`. Una solicitud rechazada no genera ajustes |
| Campos autorizados | Entre el estado anterior y el nuevo de cada evento **solo cambian los campos autorizados por su comando y la versión**. Así quedan protegidos ids, referencias, `creadaEn`, `creadaPor`, partida, motivos, importes y decisiones ya confirmadas (tabla 4.2, columna «Cambia») |
| Continuidad | El `estadoAnterior` de cada evento es **idéntico** al `estadoNuevo` del evento previo del mismo registro. El primer evento de un registro (incluidos los migrados) no se compara con nada: no se inventan antecedentes |
| Enteros | Importes, versiones, números de revisión y revisión global son **enteros seguros** (`Number.isSafeInteger`) |

[T] «Hoy» se calcula en la zona horaria de referencia y las pruebas lo fijan explícitamente.

### 4.2 Datos admitidos por tipo de comando aplicado (`DatosPorComando`) [T]

Claves exactas; no se admiten datos nulos ni incompletos cuando el comando requiere información.

| Comando | Perfil | Objetivo | `datos` | Cambia (además de `version`) |
|---|---|---|---|---|
| `crear-organizacion` | Operación | organización (revisión esperada 0) | nombre, tipo, localidad, contactoRol, areaTrabajo y fechaUltimoContacto | Crea; etapa Consulta |
| `editar-organizacion` | Operación | organización | `{ campos }`: al menos un campo editable | Solo los `campos` indicados |
| `cambiar-etapa` | Operación | organización | `{ etapa }`: del catálogo y **nunca** `finalizado` | `etapa` |
| `registrar-contacto` | Operación | organización | `{ fecha }`: real, no futura | `fechaUltimoContacto` |
| `archivar-organizacion` | Operación | organización | `{}`: la confirmación ocurre en la interfaz | `archivadaEn` |
| `crear-propuesta` | Operación | propuesta (revisión esperada 0) | `{ organizacionId, importe }`: organización existente, igual a la de la propuesta creada; `ImporteUYU` o `null` | Crea con la revisión 1 pendiente |
| `crear-revision-propuesta` | Operación | propuesta | `{ importe }` | Añade una revisión; las anteriores quedan intactas |
| `registrar-decision-comercial` | Revisor | propuesta | `{ revisionId, estado: aceptada/rechazada, motivo }` | Solo la `decision` de esa revisión, que estaba pendiente |
| `crear-solicitud` | Operación | solicitud (revisión esperada 0) | `{ partida, cambios, motivo }` | Crea pendiente |
| `decidir-solicitud` | Revisor (≠ creador) | solicitud | `{ decision: aprobada/rechazada, motivo }`: motivo de la decisión, `string` o `null`, igual al registrado | Solicitud: solo `decision`. Si se aprueba, en la organización: solo los campos de la corrección, o `etapa` → Finalizado |

**Reservado para su fase** [B]: la comparación completa entre el estado guardado y el reconstruido a partir de los eventos (conciliación), la migración v1 → v2 (`revision: 1`, `eventos`, `comandosAplicados` y `antecedentesRechazados` vacíos, mismos ids y cantidades, validación completa antes de reemplazar) y restauración.

## 5. Contadores

| Contador | Dónde | Sube cuando |
|---|---|---|
| `schemaVersion` | Copia | Cambia el formato [B] |
| `revision` global | Raíz v2, `ComandoAplicado.revision`, `Evento.revisionGlobal` | +1 por cada comando aplicado, de forma consecutiva [B] |
| `version` del registro | Organización, propuesta, solicitud | +1 por cada evento de ese registro [T] |
| `numero` de revisión comercial | Revisión | 1, 2, 3… [T] |

`Comando.revisionEsperada` es la versión del **registro objetivo**, nunca la revisión global. Vale 0 al crear [B].

## 6. Idempotencia y conflictos [B]

Orden de comprobación: **primero la idempotencia, después la versión**.

| Caso | Resultado | Escritura |
|---|---|---|
| Mismo id y mismos datos | Resultado original (`repetido: true`), aunque la versión del registro haya cambiado después | No |
| Mismo id con datos distintos | Rechazo `id-reutilizado` | No |
| Operación nueva con revisión desactualizada | Rechazo `conflicto-version`, con versión esperada y actual | No |
| Inválida o sin permiso | Rechazo | No; el rechazo no se persiste |
| Válida | Eventos, `revision` + 1, `version` + 1 | Una sola escritura |

[T] «Mismos datos» significa mismo tipo, entidad, actor, revisión esperada y datos; el instante no cuenta. [T] Los ids de `antecedentesRechazados` quedan reservados: si llega el mismo id con los mismos datos, se devuelve el rechazo registrado; si llegan datos distintos, `id-reutilizado`.

**D-8, verificado (Fase 1.4).** Cada `ComandoAplicado` persiste el comando completo (id, tipo, entidad, actor, revisión esperada y datos), sus `eventoIds` y su `revision`, y los eventos también se persisten. Después de recargar, el motor puede comparar un comando repetido campo a campo y reconstruir el resultado original sin guardar ninguna huella. Límite: los rechazos producidos durante el uso no se persisten (D-9), así que tras recargar un reintento se vuelve a evaluar (sección 11, R-3).

### 6.1 R-3: resultado de un comando e idempotencia (aprobada en la Fase 1.6; implementada en el motor, Fase 2.1)

| Caso | ¿Efecto? | ¿Se persiste? | Mismo id + mismos datos | Mismo id + otros datos |
|---|---|---|---|---|
| Aplicado | Sí, una vez | Sí (`comandosAplicados` + eventos) | Resultado original (`repetido: true`), también después de recargar | `id-reutilizado`, sin escritura |
| Rechazado por regla, permiso o datos | No | No (D-9) | Mismo rechazo **en la sesión** (registro en memoria); tras recargar, se vuelve a evaluar | `id-reutilizado` en la sesión |
| Conflicto de revisión | No; el estado confirmado queda intacto | No | Ídem | Ídem |
| Reutilización de id con otros datos | No | No | — | `id-reutilizado`, sin escritura |
| Fallo temporal de persistencia | No: `setItem` es síncrono y falla sin escribir nada | No; **no se registra como resultado** | Se reintenta normalmente: un solo efecto si sale bien | `id-reutilizado` solo si ese id ya tiene un resultado |
| Antecedente rechazado de la semilla | No | Sí (`antecedentesRechazados`) | Rechazo registrado, también después de recargar | `id-reutilizado` |

**Solución mínima propuesta (sin cambiar la persistencia):**
1. Orden del motor: primero la idempotencia (aplicados, antecedentes y registro de la sesión), después las validaciones y la revisión, y al final una única escritura.
2. Los rechazos y conflictos se registran en memoria durante la sesión. Los fallos de persistencia no se registran nunca, para no bloquear los reintentos legítimos.
3. Política de ids en la interfaz: se genera un id al abrir el formulario. Se conserva, junto con el borrador y el estado anterior, **solo** tras un fallo de persistencia. Tras un rechazo o un conflicto, cualquier nuevo intento (borrador corregido o revisión actualizada) usa un id nuevo.

**Límite aceptado:** después de recargar, un rechazo de una sesión anterior se vuelve a evaluar. No puede duplicar efectos (no tuvo ninguno), pero puede dar otro resultado. El borrador y el id conservados tras un fallo viven en memoria y se pierden si se recarga la página. Garantizar el mismo rechazo después de recargar exigiría persistir los rechazos: cambiaría la estructura, añadiría una escritura por rechazo y contradiría D-9. Requiere aprobación y no se recomienda. **R-3 resuelto en la Fase 2.7.1 con la opción B (más abajo).** Lo que sigue es el análisis de la Fase 2.7 que llevó a esa decisión.

**Auditoría de la Fase 2.7 (pruebas I-1 a I-9 en `tests/integracion.test.ts`):** el CA-10 se cumple durante la sesión y para todo lo persistido (aplicados y antecedentes de la semilla). **No se cumple tras recargar** en dos casos, que se demuestran con `it.fails`:
- I-6b: un comando rechazado cuyo requisito se cumple después **se aplica** al reenviarlo con el mismo id y los mismos datos.
- I-7b: un id rechazado reutilizado con otros datos **se aplica**.

Alternativas (pendientes de decisión):

| Opción | Qué hace | CA-10 | Coste y riesgo |
|---|---|---|---|
| A. Mantener la memoria de sesión | Nada | Solo en la sesión. Desviación que habría que aceptar formalmente | Ninguno |
| A+D. A y política de ids de la interfaz | La interfaz nunca conserva un id rechazado tras recargar, así que no puede reenviarlo | Cumplido en la aplicación, **no en el motor** si alguien envía comandos directamente | Ninguno en el modelo |
| **B. Persistir los rechazos (recomendada)** | Registrar cada rechazo definitivo (regla, permiso, datos, conflicto) en `antecedentesRechazados`, ya existente, con `sintetico: false`. **No** se registran `id-reutilizado` ni los fallos de persistencia. No cambian entidades, eventos ni revisión global | **Cumplido** también tras recargar | Cambio de modelo (tipo y validador de `sintetico`) y una escritura por rechazo: revisa D-9. Si esa escritura falla, el rechazo se queda en memoria de sesión, como hoy |
| C. Nueva clave de almacenamiento | Un registro aparte de ids rechazados | Cumplido | Rompe la clave única aprobada: **descartada** |

La tensión con «rechazar sin modificar el estado»: B no modifica el estado confirmado de negocio (entidades, eventos ni revisión), pero sí escribe la instantánea para guardar el antecedente. El CA-10 exige que no haya escrituras cuando cambian los datos de un id ya registrado, y B lo respeta: `id-reutilizado` no escribe.

#### Resolución (Fase 2.7.1): opción B, D-9 revisada

> **Fase 4.2:** los rechazos con registro pendiente se incorporan a la siguiente escritura autorizada (sección 24); N10 se adaptó.
>
> **Fase 4.1:** los conflictos de versión ya no se registran. Cumplen el requisito de cero escrituras y se recuerdan solo en la sesión; tras recargar se reevalúan. Lo que sigue describe la Fase 2.7.1, y la tabla incluye ya la fila del conflicto. Detalle en la sección 23.

**Compatibilidad**, distinguiendo el **estado de negocio confirmado** (organizaciones, propuestas, solicitudes, eventos, comandos aplicados y revisión global) del **registro técnico de resultados** (`antecedentesRechazados`):
- **CA-10, cumplido.** Un mismo id con los mismos datos da un solo efecto y el mismo resultado, también tras recargar. Con otros datos se rechaza sin escritura.
- **CA-11, cumplido.** Un rechazo conserva íntegro el estado de negocio confirmado y devuelve la condición que falló: código, detalle y, en un conflicto, las versiones.

**Cambio de modelo (autorizado y mínimo).** `AntecedenteRechazado.sintetico` pasa a ser booleano: `true` para la semilla, `false` para rechazos registrados en uso, que además exigen `registradoEn`. Se añade `conflicto` opcional, solo con `conflicto-version`, para devolver el mismo resultado. Sin nuevas claves ni colecciones.

| Resultado de `ejecutar` | Escrituras de negocio | Escrituras técnicas | ¿Se recuerda? |
|---|---|---|---|
| `aplicado` (primera vez) | 1 | 0 | Persistido |
| `aplicado` repetido (mismo id y datos) | 0 | 0 | — |
| Rechazo definitivo de un comando identificable (primera vez), **salvo conflicto de versión** | 0 | **1** | Persistido (`sintetico: false`) |
| **Conflicto de versión** (`conflicto-version`, desde la Fase 4.1) | 0 | **0** | **Solo en la sesión**; tras recargar se reevalúa |
| Rechazo repetido (mismo id y datos), en la sesión o tras recargar | 0 | 0 | Mismo resultado, sin reevaluar el negocio |
| `id-reutilizado` (mismo id, otros datos) | 0 | 0 | **No se registra** |
| Rechazo de un comando **no identificable** (forma básica inválida: actor, tipo o id desconocidos…) | 0 | 0 | Solo en la sesión |
| `fallo-persistencia` de una operación | 0 (1 intento fallido) | 0 | No: se reintenta con el mismo id |
| Rechazo cuyo **registro técnico falla** al guardarse | 0 | 0 (1 intento fallido) | En la sesión, con `registroPendiente` |
| Reenvío de ese mismo comando | 0 | 1 si ahora se guarda | Reintenta **solo el registro**, sin reevaluar |
| `no-disponible` (copia no utilizable) | 0 | 0 | — |

- **Fallo al registrar un rechazo:** el resultado de negocio se devuelve igual, con `registroPendiente: { detalle }`. El error no se oculta y el resultado no se presenta como permanente. La interfaz conserva el borrador y el id y lo reenvía. El motor reintenta solo el registro, aunque las condiciones de negocio hayan cambiado. Mientras está pendiente, el mismo id con otros datos da `id-reutilizado`.
- **Límite residual (R-16):** si se recarga **antes** de que el registro pendiente llegue a guardarse, no existe resultado permanente y el comando se vuelve a evaluar (N11). Solo ocurre cuando el almacenamiento falla.
- **Consecuencias de D-9 revisada:** cada rechazo definitivo hace una escritura y la colección de antecedentes crece con el uso. Los rechazos no generan eventos ni cuentan en la revisión global. La semilla conserva su antecedente sintético.

### 6.2 Motor de reglas: infraestructura (Fase 2.1)

`src/motor/`. No depende de la interfaz ni de librerías externas.

| Archivo | Responsabilidad |
|---|---|
| `motor.ts` | `crearMotor({ adaptador, reloj, reglas, generarIdEvento })` → `ejecutar`, `estado`, `lectura`, `suscribir` |
| `reglas.ts` | Registro de reglas por tipo de comando. Un comando sin regla se rechaza con `regla-incumplida` |
| `reglasOrganizaciones.ts` | Reglas de crear, editar y archivar organizaciones (Fase 2.2) |
| `reglasSeguimiento.ts` | Reglas de cambiar etapa y registrar contacto (Fase 2.3) |
| `reglasPropuestas.ts` | Reglas de crear propuesta, crear revisión y registrar decisión comercial (Fase 2.4) |
| `reglasSolicitudes.ts` | Reglas de crear y decidir solicitudes: correcciones, ajustes y cierres (Fase 2.5) |
| `tipos.ts` | Contexto de regla (solo lectura), efectos, resultados de regla y de ejecución |
| `persistencia.ts` | Adaptador `leer` / `guardar`; el real usa `leerEstado` y `guardarEstado` (clave única) |
| `reloj.ts` | Reloj inyectable; «hoy» en America/Montevideo e instantes en UTC |

Secuencia de `ejecutar`:
1. Copia independiente del comando.
2. Idempotencia: aplicados y antecedentes persistidos, y rechazos de la sesión.
3. Estructura (`validarEstructuraComando`, las mismas reglas que la validación de copias).
4. Permisos por perfil del actor.
5. Existencia del registro objetivo.
6. Revisión esperada (`conflicto-version`). Para otros registros afectados, `exigirVersion`.
7. Regla de negocio.
8. Nuevo estado; el confirmado está congelado y no se muta.
9. Eventos: el motor fija versiones, estados, actor, perfil, instante y revisión global.
10. `validarV2` de la instantánea completa.
11. Una escritura.
12. Confirmación: estado, suscriptores y resultado, solo si la escritura fue correcta.

| Resultado de `ejecutar` | ¿Definitivo? | ¿Se recuerda? |
|---|---|---|
| `aplicado` | Sí | Persistido |
| `rechazado` (regla, permiso, datos, conflicto) | Sí | **Persistido** si el comando es identificable (Fase 2.7.1); si no, en la sesión. `id-reutilizado` no se registra ni sustituye un resultado existente |
| `fallo-persistencia` | **No** | No: el estado confirmado no cambia y el mismo id se puede reintentar |
| `no-disponible` | — | La copia guardada no es utilizable: el motor no ejecuta ni escribe |

Sin clave guardada, el motor parte de un estado vacío **en memoria** y no escribe nada hasta el primer comando aplicado. La semilla llegará en su fase. El borrador y la conservación del id tras un fallo corresponden a la interfaz (sección 6.1, punto 3).

### 6.3 Reglas de organizaciones (Fase 2.2)

Solo Operación (`config/permisos.ts`). Revisor y Auditor reciben `sin-permiso` en el motor.

| Comando | Antes de la regla (motor y estructura) | Regla | Resultado |
|---|---|---|---|
| `crear-organizacion` | Id nuevo; claves exactas **sin `etapa`**; nombre y rol no vacíos; tipo y área del catálogo; localidad `null` o texto; fecha real y no futura en America/Montevideo | Nombre libre (sin mayúsculas, tildes ni espacios sobrantes; archivadas incluidas) | Versión 1, **etapa Consulta**, `creadaEn` = instante del reloj, `archivadaEn: null` |
| `editar-organizacion` | Registro existente; revisión esperada; al menos un campo, solo editables (nunca etapa, ids, versión, fechas de sistema ni archivo) y válidos | Nombre libre **excluyendo el propio registro** | Solo cambian los campos indicados; el evento guarda el estado anterior y el nuevo |
| `archivar-organizacion` | Registro existente; revisión esperada; datos `{}` (la confirmación visual llegará con la interfaz) | No estar ya archivada | `archivadaEn` = instante; **sin borrado físico**; etapa, propuestas, solicitudes, referencias e historial intactos |

- Un nombre repetido se rechaza con `regla-incumplida`. Un dato fuera de catálogo, vacío o con fecha futura se rechaza con `datos-invalidos`.
- `organizacionesActivas` (`lib/consultas.ts`) excluye las archivadas de las consultas activas. No hay desarchivado: no está en el modelo.
- La edición no toca propuestas comerciales, decisiones ni correcciones confirmadas: solo la organización, y su historial anterior queda intacto en los eventos.
- **R-13, resuelto (Fase 2.7.1):** `editar-organizacion` se rechaza sobre una organización en **Finalizado** (`regla-incumplida`). Sus campos editables solo se corrigen con una solicitud de ajuste aprobada por un Revisor distinto del creador, y la etapa sigue en Finalizado. No se amplió a otros comandos. Hay dos vías que siguen abiertas por decisiones aprobadas:
  - `registrar-contacto` en Finalizado: solo fija la fecha de hoy.
  - Salir de Finalizado con `cambiar-etapa` (A-2) y editar después: queda trazado y volver a Finalizado exige otro cierre del Revisor.
- **R-5, resuelto (Fase 2.3), decisión técnica** de protección del archivo lógico, no requisito literal del briefing: una organización archivada no admite `editar-organizacion`, `cambiar-etapa` ni `registrar-contacto` (`regla-incumplida`). Su historial y sus referencias se conservan. No hay desarchivado.

### 6.4 Etapas, seguimiento y registro de contacto (Fase 2.3)

| Comando | Regla | Resultado |
|---|---|---|
| `cambiar-etapa` | La estructura ya rechaza Finalizado, que solo se alcanza con un cierre aprobado (A-1; Fase 2.5). Se rechaza la misma etapa actual [T] y una organización archivada (R-5). Cualquier otra transición está permitida: En pausa desde cualquier etapa [B] y salida de Finalizado hacia cualquier etapa (A-2) | Solo cambia `etapa`. La fecha de último contacto, los demás datos y las propuestas con sus decisiones no cambian |
| `registrar-contacto` | `datos.fecha` debe ser exactamente «hoy» del reloj del motor en America/Montevideo [B]. Una fecha anterior se rechaza (`regla-incumplida`) y una futura ya la rechaza la estructura. No se admite en archivadas (R-5) | Solo cambia `fechaUltimoContacto` = hoy; la etapa se mantiene [B]; días sin contacto = 0 |

**Cálculo** (`lib/seguimiento.ts`), funciones puras que nunca se guardan [B]:
- `diasEntre` y `diasSinContacto`: diferencia de **días de calendario** entre `fechaUltimoContacto` y «hoy» (`hoyDe(reloj)`, America/Montevideo), no períodos de 24 horas.
- `estadoContacto` (tipo `EstadoContacto`): `sinContacto` solo si los días **superan** el límite de la etapa (30 · 15 · 21). Nunca en Finalizado, En pausa ni en una archivada.
- Fecha ausente: el modelo exige `fechaUltimoContacto` (real y no futura) en toda organización, así que ese caso no existe y no se representa.

**Consultas** (`lib/consultas.ts`), siempre derivadas de los registros fuente, sin contadores guardados: `organizacionesActivas`, `organizacionesPorEtapa`, `conteoPorEtapa` (`ConteoPorEtapa`), `seguimientoActivas` (días y marca de cada activa), `organizacionesSinContacto` (de más a menos días) y `cantidadSinContacto`. Al consultarse sobre el nuevo estado confirmado, reflejan cada cambio en el acto. La conexión reactiva con las pantallas llegará en la Fase 3.

### 6.5 Propuestas comerciales y revisiones (Fase 2.4)

Se usa el agregado aprobado: la propuesta contiene sus revisiones y tiene una versión. No hay entidades nuevas.

| Comando | Perfil | Regla | Resultado |
|---|---|---|---|
| `crear-propuesta` | Operación | La organización de `datos.organizacionId` existe (`datos-invalidos`) y está activa (`regla-incumplida`, R-5). El importe, `null` o centésimos enteros UYU, ya lo valida la estructura | Propuesta con `creadaPor` y la revisión 1 **pendiente**. La organización (etapa incluida) no cambia [B] |
| `crear-revision-propuesta` | Operación | Organización activa. La revisión vigente debe estar **rechazada** [T, A-19] | Revisión n+1 pendiente, con `revisionAnteriorId` = la vigente. Las anteriores se copian intactas |
| `registrar-decision-comercial` | Revisor (A-3) | La revisión existe en esa propuesta (`datos-invalidos`); está **pendiente** (`regla-incumplida`: una decisión es histórica); el decisor es distinto de su creador (`sin-permiso`); organización activa | Solo cambia la `decision` de esa revisión: estado, `registradaPor`, `registradaEn` y motivo opcional (A-21) |

| Transición de una revisión | Comando | ¿Permitida? |
|---|---|---|
| (nueva) → pendiente | `crear-propuesta` (revisión 1) · `crear-revision-propuesta` (tras una rechazada) | Sí |
| pendiente → aceptada / rechazada | `registrar-decision-comercial` | Sí, por un Revisor distinto del creador |
| rechazada → aceptada | — | **Nunca** [B]: se crea una nueva revisión vinculada |
| aceptada / rechazada → otra decisión | — | **Nunca**: la decisión es histórica |
| aceptada → nueva revisión | — | No: solo una rechazada admite otra revisión |

- Id de la revisión creada [T]: `cmd_<uuid>` → `rpc_<uuid>` (`idRevisionDe`). Es único, tiene el formato del modelo y es determinista en un reintento tras un fallo de persistencia. No hace falta ampliar el motor.
- Una propuesta, pendiente o decidida, no tiene efectos sobre otros registros: la etapa de relación, el estado comercial y las solicitudes siguen separados [B].
- Consultas (`lib/consultas.ts`): `propuestasDeOrganizacion` (también de archivadas, como antecedente), `revisionesDePropuesta`, `estadoPropuesta` (`EstadoPropuesta`: decisión de la revisión vigente), `decisionesHistoricas` (decisión e importe de cada revisión) y `historialDeRegistro` (eventos de un registro).

### 6.6 Solicitudes: correcciones, ajustes y cierres (Fase 2.5)

Se usan la entidad `Solicitud` y sus dos tipos aprobados. No hay entidad de cierre: un cierre es una solicitud `paso-a-finalizado` (A-4).

| Comando | Perfil | Regla | Resultado |
|---|---|---|---|
| `crear-solicitud` | Operación | La organización de partida existe (`datos-invalidos`) y no está archivada (R-5). `versionPartida` = versión vigente (`conflicto-version`). Corrección: solo campos editables y válidos (estructura), nombre libre excluyendo la propia organización y fecha no futura. Cierre: la organización no está ya en Finalizado | Solicitud **pendiente** con partida, cambios, motivo, `creadaPor` y `creadaEn`. **La organización no cambia** |
| `decidir-solicitud` rechazada | Revisor ≠ creador | Solicitud pendiente | Solo cambia la `decision` (con su motivo opcional). Sin efectos sobre la organización |
| `decidir-solicitud` aprobada | Revisor ≠ creador | Solicitud pendiente. Organización activa. **Versión vigente = `versionPartida`** (si cambió: `conflicto-version`, sin aplicar nada). **Se repiten todas las comprobaciones** de los cambios sobre el estado actual | **Una sola operación**: evento sobre la solicitud y evento sobre la organización, con estado anterior y nuevo, `solicitudId` y el **motivo de la solicitud** (R-2). Corrección o ajuste: solo los campos pedidos. Cierre: `etapa` → Finalizado |

| Transición de una solicitud | ¿Permitida? |
|---|---|
| (nueva) → pendiente | Sí, la crea Operación |
| pendiente → aprobada | Sí, la decide un Revisor distinto del creador. Se aplica en la misma operación |
| pendiente → rechazada | Sí, la decide un Revisor distinto del creador. Sin efectos |
| rechazada → aprobada | **Nunca** [B]: se crea una solicitud nueva |
| aprobada / rechazada → otra decisión | **Nunca**: la decisión es histórica |

- **Ajuste** [I, A-4]: una corrección sobre una organización en Finalizado. Pendiente, no la modifica; aprobada, la organización sigue en Finalizado.
- **Archivo lógico** [T, Fase 2.5]: no se crean solicitudes sobre una organización archivada. Si una solicitud estaba pendiente al archivarla, se conserva con su historial y **no puede aprobarse** (la aprobación eludiría el archivo), pero **sí rechazarse**, porque eso no modifica la organización y la deja resuelta.
- Si falla la regla, la validación o el guardado, no queda una aprobación ni una corrección a medias: el motor confirma todo o nada.
- Consultas (`lib/consultas.ts`): `solicitudesDeOrganizacion` (también de archivadas), `solicitudesPorEstado` y sus variantes `solicitudesPendientes`, `solicitudesAprobadas` y `solicitudesRechazadas`, `cierresConfirmados`, `ajustesPendientes` (correcciones pendientes sobre organizaciones en Finalizado) y `antecedentesDeSolicitud` (la solicitud y todos sus eventos, incluido el de aplicación).
- Todos los tipos de comando del modelo tienen ya su regla (prueba SL23).

**D-3, verificado (Fase 1.4).** En la única operación que afecta a dos registros (`decidir-solicitud` aprobada), la validación exige que la `revisionEsperada` coincida con la versión de la solicitud **y** que el evento sobre la organización parta exactamente de `versionPartida` (prueba V1). Un historial con una aprobación sobre una organización que cambió después de la partida se rechaza. El motor, cuando exista, debe comprobar las dos versiones antes de aplicar.

## 7. Semilla (implementada en la Fase 2.6: `src/semilla/`) [B] / [I]

Se genera **una sola vez**: cuando la clave no existe. Se guarda como una instantánea v2 completa y **los comandos históricos no se vuelven a ejecutar al cargar**.

### 7.1 Estado base (anterior a los antecedentes; revisión 0)

No se persiste por separado: es el `estadoAnterior` del primer evento de cada registro, o el propio registro si no tiene eventos.

- **10 organizaciones del catálogo**, versión 1, con tipo, localidad, área y etapa del catálogo. **Excepción:** la organización 7 parte de **Trabajo en curso** (dato sintético completado [I]) y el cierre la deja en Finalizado.
- **3 propuestas comerciales**, versión 1, con la revisión 1 pendiente creada por Operación e importes del catálogo:
  - organización 1: $U 85.000;
  - organización 2: $U 140.000;
  - organización 10: $U 60.000.

### 7.2 Antecedentes

| Rev. | Comando | Actor | Revisión esperada | Eventos (versión) | Resultado |
|---|---|---|---|---|---|
| 1 | `crear-solicitud` S1 `paso-a-finalizado`, organización 7, `versionPartida` 1, con motivo de los cambios | Operación | 0 | S1 0→1 | Solicitud de cierre pendiente |
| 2 | `decidir-solicitud` S1 aprobada, motivo de la decisión `null` | Revisor | 1 | S1 1→2 · organización 7 1→2 (Trabajo en curso → Finalizado), con `solicitudId` S1 y el motivo de S1 | **Cierre** |
| 3 | `crear-solicitud` S2 `correccion` (`contactoRol`), organización 7, `versionPartida` 2, con motivo de los cambios | Operación | 0 | S2 0→1 | **Ajuste pendiente, sin aplicar** |
| 4 | `crear-solicitud` S3 `correccion`, organización 4, `versionPartida` 1, con motivo de los cambios | Operación | 0 | S3 0→1 | Pendiente |
| 5 | `decidir-solicitud` S3 rechazada, con motivo de la decisión | Revisor | 1 | S3 1→2 | **Rechazada**; la organización 4 no cambia |
| — | `cambiar-etapa` de la organización 3 a Finalizado | Operación | 1 | Ninguno | `antecedentesRechazados`, `datos-invalidos` (resultado real del motor: «Finalizado requiere solicitud autorizada») |

### 7.3 Instantánea final que se guarda en `localStorage`

| Elemento | Contenido |
|---|---|
| `revision` | 5 |
| Organizaciones | 10, con la etapa del catálogo. La 7 en Finalizado (versión 2); las demás en versión 1 |
| Propuestas comerciales | 3 pendientes, importes intactos |
| Solicitudes | S1 aprobada · S2 pendiente · S3 rechazada |
| Comandos aplicados · eventos · antecedentes rechazados | 5 · 6 · 1 |
| Coherencia | Seis ids distintos; dos actores (Operación crea y Revisor decide); referencias existentes; ningún importe ni valor confirmado alterado |

### 7.4 Fechas [B] / [I]

- Se calculan **solo al generar la semilla**, respecto a «hoy» en ese momento, y se guardan como fechas absolutas. **Nunca** se recalculan ni se reinician al recargar.
- Último contacto (días antes de la generación): organización 1: 20 · 2: 18 · 3: 5 · 4: 12 · 5: 35 · 6: 8 · 7: 45 · 8: 90 · 9: 60 · 10: 3.
- En la primera carga, «Sin contacto» muestra **las organizaciones 1, 2 y 5**. Después, la marca evoluciona con el calendario real y las fechas guardadas.
- Instantes de los antecedentes (días antes de la generación): 1: 40 · 2: 38 · 3: 30 · 4: 10 · 5: 6 · antecedente rechazado: 4. Todos son posteriores a la creación de su registro y anteriores a la generación.

### 7.5 Implementación (Fase 2.6)

| Archivo | Responsabilidad |
|---|---|
| `semilla/semilla.ts` | `CATALOGO` (briefing + roles de contacto sintéticos) y `generarSemilla(reloj)`: estado base, antecedentes con el motor real y validación completa |
| `semilla/inicializacion.ts` | `inicializarAlmacen(adaptador, reloj)`: semilla solo si la clave no existe |

- **Antecedentes con el motor real** [T]: los cinco comandos se ejecutan con las reglas y la validación del motor, y el sexto se envía al motor para guardar su rechazo exacto (código y detalle) sin eventos. Como el estado base lleva las fechas de contacto **finales** del catálogo (A-10), ejecutar el motor con el reloj 40 días atrás haría que la validación las viera como futuras. Por eso cada comando se ejecuta el día de generación con un instante marcador único, y después cada marcador se sustituye por su instante histórico. La instantánea final se valida entera con `validarV2`; ninguna validación se desactiva.
- **Comando rechazado** [Fase 2.6]: organización 3, como se aprobó en la Fase 1.4. La organización 8 ya está en Finalizado y el intento no sería coherente. Código `datos-invalidos`: es el que devuelve el motor para ese comando (el plan decía `regla-incumplida`). Así, si se vuelve a enviar, la respuesta coincide con lo registrado.
- **Ids de la semilla** [T]: fijos y legibles con el prefijo del modelo (`org_semilla_01`…`10`, `prp_semilla_01/02/10`, `rpc_semilla_NN_1`, `sol_semilla_cierre_07`, `sol_semilla_ajuste_07`, `sol_semilla_correccion_04`, `cmd_semilla_1`…`6`, `evt_semilla_01`…`06`). Cumplen el formato validado; los registros creados durante el uso siguen usando UUID.
- **Datos de ejemplo**: todos los nombres llevan «(ejemplo)». Contactos por rol, sin nombres de personas. No se incluye el ciclo de formación abierto de la cooperativa.
- **Resultado en la generación**: 10 activas (Consulta 2 · Propuesta enviada 3 · Trabajo en curso 2 · Finalizado 2 · En pausa 1). «Sin contacto»: Gremial (35), Gráficos (20) y Federación (18). El escenario narrativo del briefing menciona dos, pero el catálogo y los límites dan tres: se respetan las reglas sin forzar datos.
- **R-14, cronología** (Fase 2.7.1): la semilla **no es una reconstrucción cronológica** desde el primer antecedente. El catálogo inicial es una **base sintética sin fecha de corte histórica única**, y se distinguen cuatro cosas:
  - **Registros iniciales** (revisión 0, sin eventos): 9 organizaciones y 3 propuestas, más la organización 7 antes de su cierre. Sus fechas (contactos y creación de propuestas, hasta 3 días antes de la generación) describen la situación al generar, aunque sean posteriores al primer antecedente.
  - **Antecedentes confirmados**: los 5 comandos aplicados (revisiones 1 a 5), de 40 a 6 días antes, en orden.
  - **Eventos de dominio**: los 6 eventos de esos comandos. Solo cambian la organización 7 y las tres solicitudes.
  - **Antecedentes rechazados**: el comando 6 (`sintetico: true`), sin evento.

  No se inventan eventos para completar fechas. El historial por período (R-15) deberá tratar la revisión 0 como «datos iniciales sin fecha de corte».
- **Inicialización**: sin clave → `sembrado`, con una escritura. Clave válida, incluidas listas vacías → `existente`, sin escribir. Clave inválida, truncada, desconocida o v1 → `no-utilizable`, sin escribir ni regenerar. Fallo del guardado inicial → `fallo-guardado`: no hay estado confirmado, la clave sigue ausente y se puede reintentar. No se usa `localStorage.clear()` ni se tocan otras claves.

## 8. Permisos

| Acción | Operación | Revisor | Auditor |
|---|---|---|---|
| Crear y editar organizaciones, cambiar etapa (salvo a Finalizado), registrar contacto | ✅ [T] | ❌ | ❌ |
| Archivar, con confirmación | ✅ [T] | ❌ | ❌ |
| Crear propuesta comercial y revisiones | ✅ [T] | ❌ | ❌ |
| Registrar la decisión comercial | ❌ | ✅ [T] | ❌ |
| Solicitar una corrección o el paso a Finalizado | ✅ [T] / [TP] | ❌ | ❌ |
| Decidir solicitudes (nunca las propias) | ❌ | ✅ [B] | ❌ |
| Consultar registros, propuestas, solicitudes e historial | ✅ | ✅ | ✅ [B] |
| Consultar conciliación | ❌ | ❌ | ✅ [B] |

[T] Mínimo privilegio. Las escrituras se controlan en el motor (`config/permisos.ts` y la regla creador ≠ decisor). Las consultas son funciones de lectura sin efectos: qué ve cada perfil lo decidirá la interfaz (A-18). Los perfiles son locales de demostración, **no son autenticación ni seguridad real**. Desde la Fase 3.2 el perfil se elige en la pantalla de acceso local (sección 14) y solo cambia cerrando sesión y volviendo a entrar.

## 9. Conciliación y exportación [B]

- **Fuentes que se comparan**: registros fuente, **eventos** (estado reconstruido; implementación completa en su fase), fichas, contadores y exportación (`FuenteConciliacion`). No se guarda ningún contador.
- **Exportación**: un CSV con exactamente las organizaciones del filtro vigente (`ExportacionCsv`).
- **Estado inicial y movimientos** [T]: se derivan sin guardarse.
  - `revisionInicial` = `revision` − número de comandos aplicados.
  - El estado inicial de cada registro es el `estadoAnterior` de su primer evento, o el estado actual si no tiene eventos.
  - Los movimientos son los eventos.
  - Una copia migrada no tiene movimientos y **nunca se inventan eventos** [B].

## 10. Pruebas automatizadas

`tests/storage.test.ts`, con datos ficticios de `tests/fixtures.ts` y un `localStorage` simulado que cuenta las escrituras. Cada copia inválida debe clasificarse como `invalida` con su motivo, no producir ninguna escritura y quedar intacta.

| Grupo | Casos |
|---|---|
| Clasificación y protección | 12 |
| Hallazgos de la auditoría (A1–A11) | 11 |
| Integridad adicional (B1–B15) | 15 |
| Integridad histórica, Fase 2.6 (H1–H6, R1–R2) | 22 |
| Protección de integridad histórica, Fase 2.7 (P0–P4) | 5 |
| Utilidades (nombres, fechas, zona horaria) | 3 |
| **Subtotal original** | **68** |
| Fase 1.4 · Organización en `crear-propuesta` (F1–F6) | 6 |
| Fase 1.4 · Motivo de la decisión de una solicitud (M1–M9) | 9 |
| Fase 1.4 · Verificación D-3 (V1) | 1 |
| Fase 1.5 · R-2: motivo de la corrección en el evento (C1–C4) | 4 |
| **Subtotal `storage.test.ts`** | **88** |
| Fase 2.1 · Motor (`tests/motor.test.ts`): ejecución E1–E5, idempotencia I1–I7, rechazos R1m–R6m, persistencia P1m–P4m, adaptador real L1 | 23 |
| Fase 2.2 · Organizaciones (`tests/organizaciones.test.ts`): O1–O26 | 26 |
| Fase 2.3 · Seguimiento (`tests/seguimiento.test.ts`): S1–S6, D1 (6 casos)–D6, C1–C3, Q1, G1–G5, F1 (caso de aceptación de la Federación) | 27 |
| Fase 2.4 · Propuestas (`tests/propuestas.test.ts`): PC1–PC21 y AC (caso de aceptación) | 22 |
| Fase 2.5 · Solicitudes (`tests/solicitudes.test.ts`): SL1–SL23 y casos de aceptación A–E | 28 |
| Fase 2.6 · Semilla (`tests/semilla.test.ts`): SE1–SE25 y FS (Federación con la semilla real) | 26 |
| Fase 2.7 · Integración (`tests/integracion.test.ts`): auditoría histórica AH1–AH5, idempotencia I-1–I-9 (I-6b e I-7b con `it.fails`: CA-10 no cumplido tras recargar), matriz de permisos PM1–PM3 (10 comandos × 3 perfiles), transiciones TR1–TR2, persistencia y semilla PE1–PE4, casos integrales CI-1–CI-6 | 40 |
| Fase 2.7.1 · Correcciones (`tests/correcciones.test.ts`): R-3 N1–N11 y R-13 N12–N15 | 15 |
| Fase 3.1 · Agenda sin React (`tests/agenda.test.ts`): AG1–AG9 | 9 |
| Fase 3.1 · Pantalla conectada (`tests/agendaReact.test.tsx`, jsdom): RX1–RX8 | 8 |
| **Subtotal hasta la Fase 3.1** | **312** |
| Fase 3.2 · Acceso local y perfiles (`tests/acceso.test.tsx`, jsdom): AC1–AC19 | 19 |
| **Subtotal hasta la Fase 3.2** | **331** |
| Fase 3.3 · Gestión de organizaciones (`tests/organizacionesUi.test.tsx`, jsdom, motor integrado): OU1–OU24 | 24 |
| **Subtotal hasta la Fase 3.3** | **355** |
| Fase 3.4 · Etapas, contacto y calendario (`tests/etapasContacto.test.tsx`, jsdom, motor integrado, `setInterval` simulado): EC1–EC30 | 30 |
| **Subtotal hasta la Fase 3.4** | **385** |
| Fase 3.5 · Propuestas comerciales y revisiones (`tests/propuestasUi.test.tsx`, jsdom, motor integrado): PU1–PU34 | 34 |
| **Subtotal hasta la Fase 3.5** | **419** |
| Fase 3.6 · Correcciones, ajustes y cierres (`tests/solicitudesUi.test.tsx`, jsdom, motor integrado): SO1–SO34 y casos de aceptación SO35A–SO35E | 39 |
| **Subtotal hasta la Fase 3.6** | **458** |
| Fase 3.7 · Buscador, filtros, panel y archivadas (`tests/panelFiltros.test.tsx`, jsdom, motor integrado, `setInterval` simulado): BF1–BF34 | 34 |
| **Subtotal hasta la Fase 3.7** | **492** |
| Fase 3.8 · Historial de movimientos (`tests/historialUi.test.tsx`, jsdom, motor integrado, reloj inyectable): HM1–HM32 y casos HM33A–HM33G | 39 |
| **Subtotal hasta la Fase 3.8** | **531** |
| Fase 3.9 · Auditoría funcional y accesibilidad, R-20 y R-22 (`tests/auditoria.test.tsx`, jsdom, motor integrado, reloj móvil, `setInterval` simulado): AU1–AU25 y AU2b | 26 |
| **Subtotal hasta la Fase 3.10.1** | **557** |
| Fase 4.1 · Conflictos de versión sin escrituras (`tests/conflictos.test.tsx`, jsdom, adaptador real de `localStorage` envuelto en un contador de todas las llamadas a `guardar`, más espías sobre `setItem`, `removeItem` y `clear`): CV1–CV18 | 18 |
| **Subtotal hasta la Fase 4.1** | **575** |
| Fase 4.2 · Idempotencia y recuperación (`tests/recuperacion.test.tsx`, jsdom, adaptador real instrumentado que distingue llamadas a `guardar` de escrituras completadas, reloj móvil): RC1–RC16 (R-8), RP1–RP22 y RP5b (R-16) | 39 |
| **Subtotal hasta la Fase 4.2** | **614** |
| Fase 4.2 · Correcciones de la validación complementaria (`tests/avisoAntecedentes.test.tsx`: región accesible permanente, franja fija, incorporación individual de antecedentes y reproducción de R-23): VC1–VC15 | 15 |
| **Subtotal hasta las correcciones de la validación complementaria** | **629** |
| Fase 4.2 · R-23, retroceso del reloj (`tests/reloj.test.tsx`: detección, resultado no definitivo, recuperación, errores reales, interfaz y arranque): RL1–RL21, más RL2b y RL20b | 23 |
| **Subtotal hasta R-23** | **652** |
| Fase 4.2 · Compatibilidad R-8 + R-23 (`tests/reloj.test.tsx`: reintento de un contacto cuyo guardado falló, con el reloj atrasado): RR1–RR17 | 17 |
| **Subtotal hasta la Fase 4.2** | **669** |
| Fase 4.3 · Migración v1 → v2 (`tests/migracion.test.tsx`: conservación, rechazos, escritura única, fallo y reintento, arranque e interfaz): MG1–MG35 y MG27b | 36 |
| **Subtotal hasta la Fase 4.3** | **705** |
| Fase 4.4 · Copias de seguridad JSON (`tests/restauracion.test.tsx`: generación, validación previa, confirmación, escritura atómica, recuperación, motor, permisos y pendientes): RS1–RS45 | 45 |
| **Subtotal hasta la Fase 4.4 (implementación principal)** | **750** |
| Fase 4.4 · O-2: escritura correcta y activación fallida (`tests/restauracionActivacion.test.tsx`): AR1–AR19 | 19 |
| Fase 4.4 · O-1: operaciones con guardado fallido y confirmación antes de salir (`tests/operacionesSinGuardar.test.tsx`): OS·a, OS·b y OS·c en cinco escenarios, más OS1–OS10 | 25 |
| **Subtotal hasta la Fase 4.4** | **794** |
| Fase 4.5 · Integración de las fases 4.1–4.4 (`tests/integracionFase4.test.ts`): IF1–IF3 | 3 |
| **Subtotal hasta la Fase 4.6** | **797** |
| Fase 5.1 · Motor de conciliación (`tests/conciliacion.test.ts`): CN1–CN12 | 12 |
| **Subtotal hasta la Fase 5.1** | **809** |
| Fase 5.2 · Panel de conciliación (`tests/panelConciliacion.test.tsx`): PC1–PC9 | 9 |
| **Subtotal hasta la Fase 5.2** | **818** |
| Fase 5.3 · Exportación CSV y observación 5.2 (`tests/exportacionCsv.test.tsx`): EX1–EX7 | 7 |
| **Subtotal hasta la Fase 5.3** | **825** |
| Fase 5.4 · Correcciones y CA-14 integral (`tests/cierreFase5.test.tsx`): FZ1–FZ4 | 4 |
| **Total** | **829**, sin fallos esperados, omitidas ni pendientes |

Fase 3.9: se adaptó una comprobación anterior. OU12 buscaba el texto «requiere una revisión» en el aviso de Finalizado; el texto se desambiguó (podía confundirse con una revisión comercial) y ahora dice «requiere una solicitud de ajuste que apruebe un Revisor»; OU12 comprueba lo mismo con el texto nuevo. Pruebas de control: 15 regresiones introducidas a propósito (sin «Contacto registrado hoy», sin el guardián del clic, «ya hoy» que tapa el reintento, sin control de duplicado al continuar o al confirmar, reintentos bloqueados, sin normalizar espacios, partida ignorada, rechazadas contadas como pendientes, comparación que nunca coincide, sin retorno del foco, sin Escape en propuestas, sin foco tras cancelar el alta, jerarquía de títulos del panel del Revisor, texto ambiguo de Finalizado); todas hicieron fallar al menos una prueba. El guardián del clic no se detectaba al principio (el botón desactivado no tiene acción) y se añadió AU2b, que cubre el único caso en que actúa: pasada la medianoche, antes del siguiente aviso del calendario.

Fase 3.8: se adaptó una comprobación anterior. BF19 enumeraba los botones permitidos en la ficha archivada; ahora admite también «Historial de movimientos», que es navegación de solo lectura. Pruebas de control: 16 regresiones introducidas a propósito (día en UTC, límites exclusivos, intervalo sin validar, desempate invertido, organización sin sus propuestas ni solicitudes, rechazados sin filtrar, rechazados contados como movimientos, cierre clasificado como corrección, motivo del evento tomado de la decisión, «sin antecedente» mostrado como 0, efecto sobre cantidades ausente, eventos del mismo comando ocultos, revisión global confundida con la versión, archivadas fuera del selector, acceso contextual sin preselección, vuelta a la ficha rota); todas hicieron fallar al menos una de HM1–HM33G. Una primera versión de una mutación tenía un error de sintaxis y se sustituyó por otra válida.

Fase 3.7: se adaptaron cuatro comprobaciones anteriores al nuevo panel, sin cambiar lo que verifican. AC9 (ningún selector de perfil en el panel), EC10 y EC12 (registrar contacto no abre formularios) excluyen ahora los controles del buscador y los filtros (`[data-filtros]`). SO22 esperaba que «Ver ficha» no existiera para una archivada porque R-19 estaba abierto; con R-19 resuelto, comprueba que existe. Pruebas de control: 15 regresiones introducidas a propósito (búsqueda sin normalizar, solo por prefijo, tipo ignorado, OR en vez de AND, archivadas en el pizarrón, resumen global con los filtrados, «Sin contacto» filtrado, filtros guardados en localStorage, ficha archivada que vuelve al pizarrón, «Limpiar filtros» incompleto, Escape que no borra, columnas que no indican el filtrado, fecha de archivo oculta, sin ficha archivada desde «Solicitudes por revisar», sin aviso de alcance global); todas hicieron fallar al menos una de BF1–BF34. Dos no se detectaban al principio y se reforzaron BF11 y BF15.

Fase 3.6: ninguna prueba anterior se modificó. Pruebas de control: 20 regresiones introducidas a propósito (decidir con cualquier perfil o sobre decisiones definitivas, solicitar con cualquier perfil, cierre ofrecido en Finalizado, ajuste no identificado, aprobar archivadas o tener «Aprobar» habilitado en ellas, sin control de valor igual, sin validaciones del motor, sin motivo obligatorio, partida tomada al enviar, envío sin resumen, motivo de decisión igual al original, reintento con id nuevo, tarjeta sin motivo de decisión, «Solicitar ajuste» sin efecto, «Cambiar etapa» sin enlace al cierre, sin protección ante doble clic, ficha de archivadas abierta desde la lista); todas hicieron fallar al menos una de SO1–SO35E. Dos no se detectaban al principio: se reforzó SO21 (conflicto al crear) y se sustituyó una mutación que jsdom no distinguía (`hidden` no impide `click()`).

Fase 3.5: ninguna prueba anterior se modificó. Pruebas de control: 14 regresiones introducidas a propósito (conversión con decimales flotantes, vacío tratado como cero, negativos sin mensaje, formato de moneda genérico, «Nueva revisión» siempre visible, decisión para cualquier perfil, «Nueva propuesta» en archivadas, decisión sin paso de confirmación, motivo sin normalizar, revisión con la versión más reciente, reintento con id nuevo, sin protección ante doble clic, historial sin motivo, panel que se cierra al cambiar la propuesta); cada una hizo fallar al menos una de PU1–PU34.

Fase 3.4: AC13 excluye además de la comparación los elementos de acción marcados con `data-accion` («Registrar contacto», solo para Operación); sigue comprobando que cambiar de perfil no altera los datos de negocio en pantalla. Pruebas de control: se introdujeron 13 regresiones a propósito (sin temporizador, sin liberarlo, sin oyente de foco, recálculo con la pestaña oculta, «hoy» en UTC, Finalizado ofrecido, envío con la misma etapa, reintentos que recalculan fecha o id, éxito antes de confirmar, sin protección ante doble clic, sin gestión del foco, acciones para todos los perfiles) y cada una hizo fallar al menos una de EC1–EC30.

Fase 3.3: en AC13 se compara el contenido de negocio en pantalla (pizarrón y «Sin contacto») en lugar del panel completo, porque «Nueva organización» solo se muestra a Operación; la comprobación (cambiar de perfil no altera los datos) es la misma.

Fase 3.2: RX1–RX8 solo cambian su **preparación**: `montar` entra con la clave de la demo y el perfil Operación (`tests/apoyoReact.ts`). Sus comprobaciones son las mismas. En RX5, «ningún botón salvo el selector de perfil» pasa a «ningún botón en el contenido principal» (`main button`), porque el encabezado tiene ahora «Cerrar sesión»; sigue comprobando que no hay botón de reintento.

Fase 2.7.1: I-6b e I-7b dejaron de ser `it.fails` porque R-3 está corregido. Los contadores de escrituras de las pruebas (`tests/apoyoMotor.ts` y el `localStorage` simulado de `integracion.test.ts`) cuentan las escrituras de **negocio**; las técnicas se cuentan aparte. «Estado intacto» se comprueba con `esperarNegocioIntacto`, que exige el negocio idéntico y, si no se registró ningún rechazo, el mismo objeto. Los títulos de I7, I-5 y PE1 se actualizaron porque describían el comportamiento anterior a la D-9 revisada.

Fase 2.4: O26 se adaptó de nuevo porque `crear-propuesta` ya tiene regla. Ahora comprueba `decidir-solicitud` y `crear-solicitud`, que siguen pendientes (Fase 2.5).

Fase 2.5: todos los comandos tienen regla. O26 conserva su cobertura («un comando sin regla se rechaza sin escribir») con un registro de reglas de prueba incompleto: las reglas reales sin las de solicitudes.

Fase 2.3: O26 se adaptó porque `cambiar-etapa` y `registrar-contacto` ya tienen regla. Comprueba lo mismo (los comandos fuera de alcance siguen sin regla) con `crear-propuesta` y `crear-solicitud`.

Fase 1.4: los datos de prueba compartidos añaden `motivo: null` a las decisiones de solicitud y a los datos de `decidir-solicitud`. H3f solo añade `motivo: null` a los datos que sustituye; comprueba lo mismo y espera el mismo error.

P1–P4 se escribieron antes de la corrección y fallaban con el validador de la Fase 2.6 (las cuatro copias se aceptaban como válidas).

B9 ahora comprueba un comando **aplicado** del Auditor (`permiso-incoherente`). El caso del antecedente rechazado del Auditor pasa a R1, que debe ser **válido**.

```bash
npm ci && npm run build && npm test
```

### Validación continua

`.github/workflows/ci.yml` se ejecuta en cada push y pull request hacia `main`. Hace `npm ci`, `npm run build` y `npm test` con Node.js 22 LTS y con permiso `contents: read`. No usa secretos ni servicios externos de negocio.

## 11. Pendientes

| # | Pregunta |
|---|---|
| P-6 | **Columnas del CSV**: provisionalmente id, etapa y campos editables [TP]. ¿Hay que añadir la marca «Sin contacto», el tipo legible u otros? |
| P-7 | **Filtros**: el CSV sigue el filtro vigente, pero los filtros todavía no están definidos (llegarán con las pantallas) |

Quedan resueltos: P-1 (colección `antecedentesRechazados`), P-2 (solicitudes de corrección), P-3 (cierre = paso a Finalizado autorizado; A-4, Fase 1.4), P-4 (localidad opcional) y P-5 (exportación en CSV).

### 11.1 Registro de riesgos (actualizado en el cierre de la Fase 2, Fase 2.8)

| Riesgo | Descripción | Impacto | Estado | Decisión técnica | Fase prevista | CA |
|---|---|---|---|---|---|---|
| R-1 | Formato v2: `crear-propuesta` y `decidir-solicitud` exigen claves nuevas y la decisión de solicitud exige `motivo`, sin cambiar `schemaVersion` | Bajo: la app nunca escribió copias antes de la Fase 1.4 | **Cerrado** | Sin migración; las copias manuales antiguas se rechazan enteras, sin rellenar valores | — | — |
| R-2 | Motivo del ajuste distinto del de la solicitud | — | **Resuelto (Fase 1.5)** | El evento conserva exactamente `Solicitud.motivo` | — | — |
| R-3 | Idempotencia de los rechazos tras recargar | — | **Resuelto para comandos registrables con persistencia satisfactoria** (Fase 2.7.1) | Opción B: rechazos definitivos registrados en `antecedentesRechazados`; D-9 revisada (sección 6.1). **Limitaciones documentadas:** los comandos **no registrables** (forma básica inválida: id, tipo, actor o entidad no reconocibles) solo se recuerdan en la sesión y se reevalúan tras recargar; el caso de fallo del registro está en R-16. **Fase 4.1:** los **conflictos de versión** tampoco se registran (cero escrituras): se recuerdan solo en la sesión y tras recargar se reevalúan (sección 23) | — | CA-10, CA-11 (nivel de motor) |
| R-4 | Varias pestañas: el motor trabaja sobre su estado en memoria; si otra pestaña guarda entretanto, la siguiente escritura la sustituye sin detectarlo | Medio en uso con varias pestañas; nulo en una sesión de edición | **Limitación de una sola sesión de edición** | D-10 pospuesta; sin exclusión entre dispositivos [B] | Fuera del alcance actual | — |
| R-5 | Modificaciones ordinarias sobre organizaciones archivadas | — | **Resuelto (Fase 2.3)** | Rechazadas en el motor (sección 6.3) | — | — |
| R-6 | Una edición (o corrección) con los mismos valores genera un evento sin cambios reales | Bajo: ruido en el historial | **Resuelto en la interfaz de edición (Fase 3.3)**; la regla de dominio no cambia (el motor lo sigue admitiendo) | El formulario compara con la versión de partida, tras normalizar, y sin cambios efectivos no envía ningún comando; solo envía los campos que cambian. Las correcciones (solicitudes) llegarán en su fase | Correcciones: fase de solicitudes | Edición |
| R-7 | `localidad: ""` es admitida; que `contactoRol` sea un rol no se puede verificar | Bajo | **Resuelto en la interfaz (Fase 3.3)** respecto a la localidad; el rol sigue sin poder verificarse | Los formularios envían `null` si la localidad queda vacía o con solo espacios, y orientan a escribir un rol («nunca el nombre de una persona»). El motor no cambia | — | Alta y edición |
| R-8 | `registrar-contacto` lleva la fecha y debe ser «hoy»: un reintento tras un fallo de guardado después de medianoche (Montevideo) se rechaza | Bajo | **Resuelto dentro de la sesión (Fase 4.2)** | El motor recuerda en la sesión el comando que falló al guardar y el día de referencia de ese intento; el reintento con el mismo id y los mismos datos se aplica con la fecha original y el instante real de confirmación (sección 24). Tras recargar no hay memoria: el siguiente clic registra el contacto de ese día | — | CA-10 (reintento con el mismo id) |
| R-9 | Una propuesta pendiente de una organización archivada no puede decidirse (las solicitudes sí pueden rechazarse) | Bajo | Aceptado [T] | Protección del archivo lógico | Solo si se pide registrar respuestas tras archivar | — |
| R-10 | Una propuesta aceptada es final: sin nueva revisión ni retirada | Bajo | Aceptado (modelo) | — | Solo si se amplía el modelo | — |
| R-11 | Una solicitud pendiente queda obsoleta si la organización cambia por cualquier motivo, incluido un contacto registrado (aprobarla da `conflicto-version`) | Medio en el flujo de trabajo | Aceptado; **atendido en la interfaz (Fase 3.6)** | El Revisor la rechaza y Operación crea otra; el modelo no prevé retirarla. La interfaz avisa de la partida desactualizada, explica el conflicto al aprobar (sin efectos) y permite rechazar y pedir otra (caso D) | — | Solicitudes |
| R-12 | La interfaz no usaba `inicializarAlmacen` | — | **Resuelto (Fase 3.1)** | La agenda inicializa una sola vez antes de crear el motor; sin motor ni datos provisionales ante `fallo-guardado` o `no-utilizable` (sección 13) | — | Carga inicial |
| R-13 | Edición directa de una organización en Finalizado sin Revisor | — | **Resuelto respecto a la edición genérica directa** (Fase 2.7.1) | `editar-organizacion` rechazado en Finalizado; los datos se corrigen con una solicitud de ajuste. Siguen abiertas, por decisiones aprobadas, `registrar-contacto` (solo fecha de hoy) y la salida de Finalizado (A-2, trazada; volver exige otro cierre del Revisor) | — | Cierres y correcciones |
| R-14 | El estado base de la semilla (revisión 0) contiene fechas posteriores al primer antecedente: propuestas creadas a −20, −18 y −3 días y siete contactos posteriores a −40 | Bajo: los antecedentes son coherentes entre sí; afecta a una reconstrucción «a una fecha» anterior | **Documentado como limitación de la base sintética** (sección 7.5) | Base sintética sin fecha de corte histórica única; sin eventos inventados | Fase 3 (historial por período, R-15) | Historial por período |
| R-15 | **Nuevo (Fase 2.7).** El briefing pide historial por registro **y período**; solo existía `historialDeRegistro` | — | **Resuelto (Fase 3.8)** | Consulta central `consultarHistorial` (organización, tipo de registro y período en días de Montevideo, inclusivos) y vista «Historial de movimientos» de solo lectura; los datos iniciales sin evento (R-14) se muestran como «Sin antecedente disponible» | — | Historial |
| R-16 | Si el registro técnico de un rechazo falla y se recarga antes de reenviarlo, el comando se vuelve a evaluar (no había resultado permanente). Desde la Fase 4.1 no afecta a los conflictos de versión, que no tienen registro técnico | Bajo: solo con un fallo del almacenamiento | **Mitigado parcialmente (Fase 4.2)**, no resuelto | Los rechazos pendientes viajan en la siguiente escritura autorizada, sin llamadas adicionales (R-16-1), y hay un aviso de salida mientras haya pendientes (R-16-3). **Residual:** si se pierde la memoria sin ningún guardado correcto, el rechazo nunca persistido es irrecuperable y el comando se reevalúa; p. ej. R-16e, una fecha futura que deja de serlo al día siguiente (R-16-2 no autorizada). Varias pestañas: R-4 (sección 24) | — | CA-10 (caso límite) |
| R-17 | **Nuevo (Fase 3.1).** «Hoy» se calculaba al renderizar: con la página abierta después de medianoche (Montevideo), los días sin contacto no se actualizaban hasta el siguiente cambio confirmado o recarga | — | **Resuelto (Fase 3.4)** | `CalendarioProvider` (sección 16): un único temporizador por minuto más comprobación al recuperar el foco, al volver a una pestaña oculta y en `pageshow`; usa `agenda.hoy()` (America/Montevideo, reloj inyectable). No escribe ni genera eventos | — | «Sin contacto» |
| R-22 | **Nuevo (Fase 3.6).** Se pueden crear varias solicitudes pendientes iguales sobre la misma organización (por ejemplo, dos cierres) | Bajo: ruido; aprobar la segunda la rechaza el motor por conflicto o porque ya está en Finalizado | **Resuelto en la interfaz (Fase 3.9)**; el motor las sigue admitiendo | Antes de enviar (y otra vez al confirmar) la interfaz busca una pendiente con la misma organización, el mismo tipo, la misma versión de partida y los mismos campos y valores normalizados (el motivo no cuenta): avisa, deja consultar la existente, conserva el borrador y no envía nada. No sustituye la idempotencia del motor por id de comando (sección 21) | — | Solicitudes |
| R-23 | **Nuevo (Fase 4.2).** Si el reloj del sistema retrocede por debajo de una fecha ya confirmada, la copia resultante de cualquier operación deja de ser válida «hoy» (fecha futura) y la operación se rechazaba con `regla-incumplida`, aunque fuera válida; al corregirse el reloj quedaba **rechazada para siempre** | Medio | **Resuelto (opción A) en los escenarios demostrados** (RL1–RL21, VC15) | El motor distingue la incompatibilidad temporal con cuatro condiciones sobre la validación existente y devuelve `reloj-incompatible` (no definitivo, sin escrituras, registros ni notificaciones). Conserva el comando original para el reintento explícito y lo revalida por completo. La interfaz muestra el aviso y conserva el borrador. El reintento de R-8 con el reloj atrasado también queda protegido (24.8). **Residual:** arranque con una copia incompatible (no utilizable hasta corregir el reloj y recargar), comandos **nuevos** con fechas posteriores al reloj atrasado y contactos nuevos fechados con el reloj atrasado (secciones 24.7 y 24.8) | — | CA-10, CA-12 |
| R-21 | **Nuevo (Fase 3.5).** El motivo de la decisión comercial es opcional (A-21), también en los rechazos: puede quedar un rechazo sin motivo | Bajo | Aceptado por el modelo | La interfaz lo pide como «Motivo (opcional)» y lo muestra «Sin motivo» | Solo si se decide hacerlo obligatorio (cambio de modelo) | Decisión comercial |
| R-20 | **Nuevo (Fase 3.4).** «Registrar contacto» sobre una organización ya contactada hoy genera un evento sin cambio de fecha | Bajo: ruido en el historial | **Resuelto en la interfaz (Fase 3.9)**; la regla del motor no cambia | Si el último contacto es hoy (Montevideo) la acción se muestra desactivada como «Contacto registrado hoy», sin comando ni evento; se reactiva al cambiar el día y nunca tapa un reintento pendiente (sección 21) | — | Registrar contacto |
| R-19 | **Nuevo (Fase 3.3).** Las organizaciones archivadas no tenían vía de consulta en la interfaz | — | **Resuelto (Fase 3.7)** | Vista «Organizaciones archivadas» para los tres perfiles, con búsqueda, filtros, fecha de archivo y ficha de solo consulta; también se abre desde «Solicitudes por revisar». Sin cambios en el motor ni en el modelo | — | Archivo |
| R-18 | **Nuevo (Fase 3.2).** La clave de la demo está en el código del cliente (`config/acceso.ts`) y se puede leer en el navegador; el perfil se elige libremente | Aceptado por diseño: es una demostración | Documentado | Aviso visible en la entrada y en el encabezado; los permisos siguen en el motor; sin credenciales ni datos personales reales | Solo si se pide acceso real (fuera del alcance) | Acceso |

## 12. Cierre de la Fase 2 (Fase 2.8, pendiente de aprobación)

**Alcance integrado en `main`:** infraestructura del motor, reglas de organizaciones, etapas y seguimiento, propuestas comerciales y revisiones, correcciones y cierres, permisos, consultas derivadas, generación de la semilla, inicialización, auditoría integral y correcciones R-3 y R-13, con sus pruebas y documentación. Todos los comandos del modelo tienen regla (prueba SL23). Se conservan las transiciones aprobadas, incluida la salida de Finalizado (A-2).

**Verificado a nivel de motor**, con pruebas automatizadas y sin interfaz:
- **CA-10:** un mismo id con los mismos datos da un solo efecto y el mismo resultado, también tras recargar, para comandos registrables con persistencia satisfactoria. Con otros datos, rechazo sin escrituras. Límites: comandos no registrables (R-3) y fallo del registro técnico (R-16).
- **CA-11:** un rechazo conserva íntegro el estado de negocio y devuelve la condición que falló.

**No se declaran cumplidos** los criterios que requieren validación desde la interfaz (Fase 3: pantallas, filtros, CSV, «Sin datos», acceso local con aviso, carga inicial R-12), la recuperación (Fase 4: migración v1 → v2, restauración de copias, R-8, R-16) o la conciliación (contadores frente a registros fuente y detalle de diferencias).

**Riesgos que siguen abiertos (al cierre de la Fase 2):** R-6, R-7, R-12 y R-15 (Fase 3); R-8 y R-16 (Fase 4). Limitación aceptada: R-4 (una sola sesión de edición). Documentado: R-14.

## 13. Conexión con React (Fase 3.1)

| Archivo | Responsabilidad |
|---|---|
| `estado/agenda.ts` | `crearAgenda()` y la instancia única `agendaDeLaAplicacion`. Sin React. Inicializa una vez (`iniciar` idempotente), crea el motor solo con datos utilizables, expone la instantánea y `ejecutar`, y avisa a los suscriptores **solo cuando el motor confirma** |
| `estado/AgendaProvider.tsx` | Contexto y hooks: `AgendaProvider` (publica la agenda; desde la Fase 3.2 la inicia `useIniciarAgenda` en el pizarrón, es decir, tras el acceso; inmune al doble efecto de StrictMode), `useAgenda` y `useFaseAgenda` (`useSyncExternalStore`: se vuelve a renderizar en cada confirmación y se da de baja al desmontar) |
| `components/layout/EstadoArranque.tsx` | Cargando, fallo del guardado inicial (con «Probar de nuevo»), copia dañada, formato desconocido y versión anterior. Sin borrar ni modificar datos |
| `pages/Inicio.tsx`, `Pizarron.tsx`, `ListaSinContacto.tsx` | Muestran el estado confirmado con `organizacionesActivas`, `organizacionesPorEtapa`, `conteoPorEtapa` y `organizacionesSinContacto` (y su cantidad), con «hoy» del reloj de la agenda (America/Montevideo) |

| Fase de la agenda | Motor | Pantalla |
|---|---|---|
| `iniciando` | No | «Cargando la agenda…» |
| `lista` (`sembrado` / `existente`) | Sí, único | Pizarrón con datos confirmados |
| `fallo-guardado` | No | Aviso y «Probar de nuevo» (`reintentar`). La clave sigue sin existir |
| `no-utilizable` (`invalida`, `formato-desconocido`, `pendiente-migracion`) | No | Aviso, sin reintento; los datos no se tocan. La migración llegó en la Fase 4.3 (§25) y la restauración de una copia de seguridad, solo para Operación, en la Fase 4.4 (§26.7) |

- Sin motor, `ejecutar` devuelve `no-disponible` y no escribe nada. Los componentes no mutan entidades: el estado está congelado y no hay reglas de negocio en React.
- Pruebas de componentes: **`jsdom`** (dependencia de desarrollo, la única nueva) para renderizar en Vitest con `react-dom/client` y el `act` de React 18.3. No entra en la compilación de la aplicación.

## 14. Acceso local y perfiles de demostración (Fase 3.2)

**Requisitos obligatorios (briefing de la Fase 3.2):** pantalla de acceso con identidad de Cooperativa Comuna, campo de clave, selector de los tres perfiles, botón «Ingresar», error si la clave no es correcta y el aviso «Acceso local de demostración. No verifica tu identidad ni ofrece seguridad real.»; sin datos de negocio ni acceso por URL antes de entrar; encabezado con nombre, perfil activo y «Cerrar sesión»; cerrar sesión no borra ni regenera datos ni genera eventos; una sola instancia del motor; ninguna clave de almacenamiento adicional.

| Archivo | Responsabilidad |
|---|---|
| `config/acceso.ts` | `CLAVE_DEMO` (clave sintética, **único lugar** donde se define), `AVISO_ACCESO_LOCAL` y `claveDemoCorrecta` (comparación exacta) |
| `lib/perfilActivo.tsx` | `SesionProvider` (sesión en memoria: `ingresar(clave, perfil)`, `cerrarSesion()`), `useSesion`, `usePerfilActivo` (solo con sesión) y `actorDePerfil` (perfil → actor sintético de `ACTORES_DEMO`) |
| `pages/Acceso.tsx` | Formulario de acceso. Enter envía. Error con `role="alert"`, `aria-invalid` y `aria-describedby`; el foco vuelve al campo |
| `components/acceso/SelectorPerfil.tsx` | Grupo de opciones nativo con `fieldset`/`legend` y la descripción de cada perfil asociada |
| `components/acceso/AvisoAccesoLocal.tsx` | Aviso obligatorio, el mismo texto en la entrada y en el encabezado |
| `App.tsx` (`Puerta`) | Sin sesión muestra siempre la entrada; con sesión, el pizarrón. No hay rutas: la URL no abre pantallas de trabajo |
| `components/layout/Encabezado.tsx` | Nombre, «Entraste como …» y «Cerrar sesión». El selector de perfil del encabezado se eliminó: el perfil solo cambia volviendo a entrar |

**Flujo.** La agenda no se inicia al cargar la página, sino al montarse el pizarrón tras un acceso correcto (`useIniciarAgenda`). `iniciar` es idempotente: StrictMode, cerrar sesión y volver a entrar (con el mismo u otro perfil) reutilizan el mismo motor y el mismo estado confirmado, sin volver a sembrar. Los estados de arranque de la Fase 3.1 (`fallo-guardado`, `no-utilizable`) se muestran igual, ya dentro de la sesión.

**Perfiles.** La interfaz solo fija qué actor sintético usa la sesión (`act_operacion`, `act_revisor`, `act_auditor`). Los permisos de dominio siguen en el motor (`config/permisos.ts` y creador ≠ decisor); todavía no hay formularios ni acciones en pantalla.

**Decisiones técnicas [T]** (no son requisitos literales del briefing):
- La sesión y el perfil solo viven en memoria de React: al **recargar** hay que volver a escribir la clave. La clave escrita solo existe en el estado del formulario y se descarta al desmontarlo.
- Valor de la clave: `comuna-demo-2026`. Comparación exacta (mayúsculas y espacios cuentan).
- Perfil preseleccionado en la entrada: Operación (el primero de la lista).
- El error de clave usa fondo dorado claro con borde carbón; el rojo ladrillo sigue reservado a «Sin contacto».
- Las descripciones de los perfiles se ajustaron al texto del briefing (voseo); no cambian permisos.
- Foco visible dorado sobre el oliva del encabezado (`.sobre-oliva`), donde el contorno carbón no contrasta.

Riesgos: R-18 (clave pública por diseño). R-17 sigue abierto para la Fase 3. R-8 y R-16 no se tocan (Fase 4).

## 15. Gestión de organizaciones (Fase 3.3)

**Requisitos obligatorios (briefing de la Fase 3.3):** ficha desde el pizarrón y desde «Sin contacto» con los campos del modelo; alta solo para Operación, siempre en Consulta; edición solo para Operación sobre activas que no estén en Finalizado, con la versión visible al abrir como revisión esperada; archivo con confirmación explícita; acciones ocultas a Revisor y Auditor; éxito solo tras confirmar el motor; reintento con el mismo comando; R-6 y R-7 resueltos en la interfaz. El motor sigue siendo la autoridad: no se modificó ninguna regla.

| Archivo | Responsabilidad |
|---|---|
| `estado/formularioOrganizacion.ts` | Lógica pura de los formularios: valores ↔ datos de comando, normalización (R-7), errores por campo con las comprobaciones del motor, cambios efectivos (R-6), explicación de conflictos y mensajes de rechazo |
| `estado/useOperacion.ts` | Una operación = un comando con su id, conservado mientras el contenido no cambie |
| `estado/ids.ts` | `cmd_<uuid>` y `org_<uuid>`, mismo formato que `evt_<uuid>` del motor |
| `components/organizaciones/FichaOrganizacion.tsx` | Ficha de consulta, acciones según perfil y confirmación de archivo |
| `components/organizaciones/FormularioOrganizacion.tsx` y `Campo.tsx` | Alta y edición; errores asociados a su campo; avisos de fallo, rechazo y conflicto |
| `pages/Inicio.tsx` | Vista del panel en memoria (pizarrón, ficha, edición, alta), sin rutas |
| `components/layout/Pizarron.tsx`, `ListaSinContacto.tsx` | Las tarjetas abren la ficha |

Añadidos sin cambiar reglas: `validarCampoOrganizacion` (exporta, campo a campo, la misma comprobación que el motor aplica a los datos de los comandos de organización), `organizacionPorId` (consulta pura) y `Agenda.instante()` (instante del reloj de la agenda para el campo `instante` de los comandos).

**Por qué la interfaz comprueba antes de enviar [T].** Un comando identificable con datos inválidos es un rechazo definitivo que el motor registra en `antecedentesRechazados`. Para no registrar cada dato mal escrito, el formulario señala el error con las mismas funciones del motor (`validarCampoOrganizacion` y `nombreEnUso`) y no envía nada. El motor vuelve a comprobarlo todo al recibir el comando.

**Operaciones y reintentos.**
- Mismo contenido (tipo, objetivo y revisión esperada, actor, datos) ⇒ mismo comando, mismo id, mismo instante. Un fallo de guardado conserva el formulario y el id; «Probá de nuevo» reenvía exactamente el mismo comando.
- Contenido distinto (por ejemplo, tras un rechazo definitivo o tras revisar un conflicto) ⇒ operación nueva con id nuevo. Nunca se reutiliza un id con datos distintos.
- Doble confirmación: la segunda reenvía el mismo comando y el motor responde `repetido`; no hay efectos duplicados.
- Rechazo con `registroPendiente`: se muestra el aviso y el reintento con los mismos datos reenvía el mismo comando. Las pruebas adversas de R-8 y R-16 quedan para la Fase 4.

**Conflicto de versión.** No se sobrescribe nada; se conserva el borrador y se explica qué cambió (campo, antes y ahora; etapa o archivo). «Revisá los datos» rebasa el borrador sobre la versión actual [T]: los campos que la persona cambió conservan lo escrito y los que no tocó toman el valor actual, para no deshacer un cambio ajeno. Si ahora está archivada o en Finalizado, no se ofrece guardar.

**Decisiones técnicas [T].** Se quitan los espacios de los extremos de los textos (el nombre único ya los ignoraba). El alta y el archivo devuelven a una vista con aviso `role="status"`; la edición vuelve a la ficha. La fecha de último contacto propone «hoy» y limita el selector con `max`. Escape cancela la confirmación de archivo. Una archivada solo se ve en su ficha inmediatamente después de archivarla (R-19).

Riesgos: R-6 y R-7 resueltos en la interfaz; R-19 nuevo; R-17 sigue abierto para la Fase 3; R-8 y R-16, Fase 4; R-4 (una sola sesión de edición) se mantiene: la comprobación previa de nombre usa el estado de esta pestaña y el motor es quien decide.

## 16. Etapas, registro de contacto y calendario de referencia (Fase 3.4)

**Requisitos obligatorios (briefing de la Fase 3.4):** «Cambiar etapa» y «Registrar contacto» solo para Operación y solo en organizaciones activas; nunca Finalizado como destino directo; salidas de Finalizado conservadas (A-2); registrar contacto directo, sin formulario ni fecha, con «hoy» de Montevideo, también en Finalizado y En pausa; «Sin contacto» y contadores recalculados al instante; éxito solo tras confirmar el motor; reintentos con el mismo comando; R-17 resuelto; R-8 y R-16 sin resolver. No se modificó ninguna regla ni el modelo.

| Archivo | Responsabilidad |
|---|---|
| `estado/calendario.tsx` | `CalendarioProvider` y `useHoy`: «hoy» compartido (R-17) |
| `components/organizaciones/CambiarEtapa.tsx` | Panel «Cambiar etapa» en la ficha |
| `components/organizaciones/RegistrarContacto.tsx` | Acción directa, en la ficha y en cada fila de «Sin contacto» |
| `components/organizaciones/AvisoOperacion.tsx` | Avisos comunes de fallo, rechazo y conflicto |
| `estado/useOperacion.ts` | Ahora también `cambiar-etapa` y `registrar-contacto`; nuevos `reintentar()` (reenvía exactamente el comando pendiente) y `descartar()` (abandona la operación tras un conflicto) |
| `components/layout/ListaSinContacto.tsx`, `FichaOrganizacion.tsx`, `pages/Inicio.tsx` | Integración, avisos `role="status"` y foco |

**Cambio de etapa.** Destinos: las etapas oficiales salvo Finalizado (la estructura del comando lo rechaza igualmente). Se explica que finalizar necesita una solicitud de cierre aprobada por un Revisor, que todavía no está disponible. Desde Finalizado no hay preselección y se puede ir a cualquier destino (A-2); se avisa de que volver exige otro cierre. Elegir la etapa actual no envía nada. La revisión esperada es la versión visible al abrir el panel.

**Registrar contacto.** Un clic envía `registrar-contacto` con `agenda.hoy()` (no el «hoy» mostrado, que puede ir hasta un minuto por detrás) y la versión visible. Tras confirmar: «Contacto registrado», 0 días, etapa intacta, la organización sale de «Sin contacto» si corresponde y el contador baja. Si la fila desaparece, el foco pasa a la acción de la fila siguiente o, si la lista queda vacía, a su título.

**Errores.** Fallo de guardado: nada cambia en pantalla, aviso «No pudimos guardar el contacto/la etapa. Probá de nuevo.» y el botón pasa a «Probá de nuevo», que reenvía el MISMO comando (mismo id, instante y fecha), aunque haya cambiado el día: R-8 queda para la Fase 4. Conflicto: no se sobrescribe; se explica qué versión se esperaba y cuál hay; «Revisá el estado actualizado» descarta la operación y la siguiente confirmación es una operación nueva. Registro técnico pendiente: aviso y reintento con el mismo comando.

**Calendario (R-17) [T].** Un único `setInterval` de 60 s comprueba `agenda.hoy()` y solo vuelve a renderizar si cambió el día. También comprueba al recuperar el foco (`focus`), al volver a ser visible (`visibilitychange`, ignorado mientras la pestaña está oculta) y en `pageshow`. Se monta con el panel (tras el acceso) y se libera al cerrar sesión o desmontar; en StrictMode queda un solo temporizador. Retraso máximo: un minuto. No escribe, no envía comandos, no genera eventos y no sincroniza pestañas.

Riesgos: R-17 resuelto. R-8 y R-16 siguen abiertos (Fase 4). R-20 (nuevo): registrar contacto dos veces el mismo día genera un segundo evento sin cambio de fecha, como R-6 para la edición; el motor lo admite y no se ha cambiado la regla.

## 17. Propuestas comerciales y revisiones (Fase 3.5)

**Requisitos obligatorios (briefing de la Fase 3.5):** sección «Propuestas comerciales» en la ficha con id, revisión vigente, importe, estado, creación, creador y, si existe, decisor, fecha y motivo; «Nueva propuesta» (Operación, organización activa), «Registrar decisión» (Revisor, con resumen antes de confirmar) y «Nueva revisión» (Operación, solo tras un rechazo); historial de revisiones de solo lectura; importes en $U, centésimos enteros y formato es-UY, distinguiendo cero de no informado; sin cambio de etapa; caso de aceptación de dos revisiones. Solo los comandos `crear-propuesta`, `crear-revision-propuesta` y `registrar-decision-comercial`; no se modificó el modelo, las reglas ni la semilla. Las propuestas comerciales no son las solicitudes de corrección, ajuste o cierre (Fase 3.6).

| Archivo | Responsabilidad |
|---|---|
| `lib/importes.ts` | `leerImporte` (texto → centésimos enteros, sin decimales flotantes) y `formatoImporte` («$U 120.000», «$U 98.000,50», «$U 0», «Sin importe») |
| `lib/formato.ts` | Instantes en America/Montevideo («04/12/2026 12:00») y alias de actores sintéticos |
| `estado/propuestas.ts` | Qué acciones se muestran según perfil y estado, y explicación de un conflicto. Sin reglas propias |
| `components/propuestas/PropuestasOrganizacion.tsx` | Sección de la ficha: lista, avisos y paneles |
| `components/propuestas/FormularioImporte.tsx` | «Nueva propuesta» y «Nueva revisión» |
| `components/propuestas/RegistrarDecision.tsx` | Decisión en dos pasos: elegir y «Revisá los datos antes de confirmar» |
| `components/propuestas/HistorialRevisiones.tsx`, `EstadoDecision.tsx` | Antecedentes de solo lectura y estado con texto, símbolo y borde (nunca solo color; rechazada sin rojo ladrillo) |

Añadidos sin cambiar reglas: `validarImporteUYU` (exporta la misma comprobación de importe del motor), `nuevoIdPropuesta` (`prp_<uuid>`) y, en `useOperacion`, los tres comandos de propuestas. El id de cada revisión lo sigue derivando el motor del id del comando (`idRevisionDe`).

**Importes [T].** Se escribe en formato es-UY: punto para miles (en grupos de tres) y coma para hasta dos decimales; se acepta el prefijo «$U». La conversión es de texto a entero («0,29» → 29). Vacío = no informado (`null`); «0» = $U 0. Un punto que no separa miles («98.5»), los negativos, las letras y los importes no seguros se rechazan en el campo sin enviar nada. El motor vuelve a comprobarlo.

**Acciones visibles [T].** «Nueva revisión» solo si la revisión vigente está rechazada y la organización activa (nunca sobre aceptadas, R-10, ni pendientes). «Registrar decisión» solo para el Revisor, si la vigente está pendiente, la creó otro actor y la organización está activa (R-9). Las decisiones registradas no tienen ningún control de edición. El motor sigue siendo quien decide.

**Errores y conflictos.** Igual que en las fases 3.3 y 3.4: un fallo de guardado conserva el formulario, los valores y el comando, y «Probá de nuevo» reenvía exactamente el mismo; doble clic sin duplicados; un rechazo definitivo con datos distintos genera otra operación. En un conflicto, el panel sigue abierto aunque la propuesta haya cambiado, se explica qué cambió (revisiones creadas o decididas) y se conserva el borrador; «Revisá el estado actualizado» toma la versión actual y, si la acción ya no corresponde, lo dice y no ofrece confirmar.

Riesgos: sin cambios en R-8, R-16, R-19 ni R-20. R-21 (nuevo): el motivo de una decisión comercial es opcional según el modelo (A-21), también al rechazar; la interfaz no lo exige.

## 18. Correcciones, ajustes y cierres (Fase 3.6)

**Requisitos obligatorios (briefing de la Fase 3.6):** sección de solicitudes en la ficha con id, tipo, organización, versión de partida, cambios, motivo original, creador y fecha, estado y, si existe, decisor, fecha y motivo de la decisión; «Solicitar corrección/ajuste» y «Solicitar cierre» (Operación) con resumen antes de confirmar; «Revisar solicitud» (Revisor, nunca las propias) con resumen; aprobación aplicada por el motor; rechazo sin cambios; motivos separados (R-2); archivadas: rechazar sí, aprobar no; cinco casos de aceptación. Solo los comandos `crear-solicitud` y `decidir-solicitud`; no se modificó el modelo, las reglas, la semilla ni las propuestas comerciales.

| Archivo | Responsabilidad |
|---|---|
| `estado/solicitudes.ts` | Acciones visibles, tipo mostrado (Corrección / Ajuste / Cierre), organización en la versión de partida (reconstruida con los eventos), cambios «antes → propuesto» y explicación de conflictos. Sin reglas propias |
| `components/solicitudes/SolicitarCambio.tsx` | «Solicitar corrección» / «Solicitar ajuste» / «Solicitar cierre», en dos pasos |
| `components/solicitudes/DecidirSolicitud.tsx` | «Revisar solicitud», en dos pasos |
| `components/solicitudes/SolicitudesOrganizacion.tsx` | Sección «Correcciones, ajustes y cierres» de la ficha |
| `components/solicitudes/SolicitudesPorRevisar.tsx` | «Solicitudes por revisar» en el panel (todas las pendientes) |
| `components/solicitudes/TarjetaSolicitud.tsx`, `ListaCambios.tsx`, `EstadoRevision.tsx`, `Dato.tsx` | Antecedentes de solo lectura; estado con texto, símbolo y borde |
| `FichaOrganizacion.tsx`, `CambiarEtapa.tsx` | «Solicitar ajuste» en el aviso de Finalizado y «Solicitar cierre» en el aviso de cierre de «Cambiar etapa» (la finalización pendiente desde la Fase 3.4) |

Añadidos sin cambiar reglas: `nuevoIdSolicitud` (`sol_<uuid>`) y, en `useOperacion`, `crear-solicitud` y `decidir-solicitud`.

**Corrección y ajuste.** Se eligen campos entre los seis editables del modelo (nunca etapa, archivo, decisiones comerciales, importes, ids ni antecedentes), con su nuevo valor y un motivo obligatorio. Se valida con las mismas funciones del motor (obligatorios, catálogos, fechas no futuras, nombre único) y se exige que cada campo marcado cambie. La versión de partida es la visible al abrir. Sobre una organización en Finalizado la misma solicitud se llama «ajuste» (A-4) y es el único camino: no hay edición directa.

**Cierre.** Motivo obligatorio y resumen con organización, etapa actual, motivo y resultado solicitado. Crear la solicitud no cambia la etapa; solo la aprobación de un Revisor lleva a Finalizado (motor). Las salidas de Finalizado (A-2) no cambian.

**Revisión.** Resumen con organización, tipo, versión de partida, valores en la partida y propuestos, motivo original, creador, decisión y motivo de la decisión (opcional). Si la organización cambió desde la partida se avisa antes de decidir. Con la organización archivada, «Aprobar» queda deshabilitado y se explica; rechazar sí se puede. Las pendientes de organizaciones archivadas se revisan desde «Solicitudes por revisar» sin abrir su ficha (R-19 sigue abierto).

**Errores y conflictos.** Como en las fases anteriores: el éxito solo se muestra tras confirmar el motor; un fallo conserva el resumen, los datos y el comando, y «Probá de nuevo» reenvía exactamente el mismo; doble clic sin duplicados; en un conflicto se conserva el borrador, se explica qué cambió y «Revisá el estado actualizado» exige revisar antes de una operación nueva (nunca se sustituye la versión esperada al confirmar). **No se declara cumplida** la exigencia de cero escrituras ante conflictos de versión: hoy un conflicto de un comando identificable deja un antecedente técnico (D-9, opción B); se verificará y corregirá en la Fase 4.

Riesgos: R-11 atendido en la interfaz (aviso de desactualizada, conflicto sin efectos, rechazo y nueva solicitud: caso D). R-22 (nuevo): el motor admite varias solicitudes pendientes iguales sobre la misma organización (por ejemplo, dos cierres); la interfaz no lo impide. Sin cambios en R-8, R-16, R-19 ni R-20.

## 19. Buscador, filtros, panel y archivadas (Fase 3.7)

**Requisitos obligatorios (briefing de la Fase 3.7):** campo «Buscar organización» (parcial, sin mayúsculas, tildes ni espacios repetidos), filtros por etapa y por tipo con los catálogos aprobados, combinación AND, organizaciones archivadas consultables (R-19), estados vacíos con «Limpiar filtros», actualización reactiva, sin escrituras ni claves nuevas.

| Archivo | Responsabilidad |
|---|---|
| `lib/consultas.ts` | **Consulta filtrada central** `filtrarOrganizaciones(estado, filtros, alcance)` (la reutilizará la exportación CSV de la Fase 5), `FILTROS_INICIALES`, `hayFiltros`, `organizacionesArchivadas`, `agruparPorEtapa`. Reutiliza `normalizarNombre`. Nada se guarda |
| `components/panel/BarraFiltros.tsx` | Buscador (con ✕ y Escape para borrar), etapa y tipo; cantidad de resultados anunciada (`aria-live`), filtros activos y «Limpiar filtros» |
| `components/panel/ResumenGeneral.tsx` | Contadores **globales** de activas (total y por etapa) y acceso a «Organizaciones archivadas (N)» |
| `components/panel/OrganizacionesArchivadas.tsx` | Vista de archivadas (búsqueda, filtros, fecha de archivo, ficha) y estado vacío «No encontramos organizaciones con estos filtros» |
| `pages/Inicio.tsx`, `Pizarron.tsx`, `ListaSinContacto.tsx`, `FichaOrganizacion.tsx`, `SolicitudesPorRevisar.tsx` | Integración; columnas que cuentan resultados cuando hay filtros; alcance global de «Sin contacto» indicado; vuelta a archivadas desde su ficha; «Ver ficha» también para archivadas |

**Global y filtrado [T, decisión de interfaz].** «Resumen general» y «Sin contacto» son siempre globales (todas las activas), y lo dicen en pantalla. El pizarrón muestra solo lo que coincide; con filtros, cada columna dice «N coinciden» y lo anuncia como «coinciden con los filtros», y una línea indica «X de Y organizaciones activas coinciden». Sin filtros, el pizarrón se ve como antes. «Solicitudes por revisar» no cambia.

**Archivadas (R-19 resuelto).** Vista diferenciada para los tres perfiles: búsqueda y filtros propios, fecha de archivo, ficha con propuestas, solicitudes y antecedentes. La ficha archivada no ofrece ninguna acción de escritura (el motor también las rechaza), salvo la excepción aprobada: el Revisor puede rechazar, no aprobar, una solicitud pendiente. No hay desarchivado ni borrado. Las archivadas siguen fuera del pizarrón, los contadores activos y «Sin contacto».

**Decisiones técnicas [T].** Los filtros viven en memoria del panel: se conservan al ir y volver de una ficha y se reinician al cerrar sesión o recargar (no se guardan ni van en la URL). La barra de filtros no aparece si no hay nada que filtrar. Buscar con solo espacios equivale a no buscar.

Riesgos: R-19 resuelto. Sin cambios en R-8, R-16, R-20 ni R-22.

## 20. Historial de movimientos (Fase 3.8)

**Requisitos obligatorios (briefing de la Fase 3.8):** «Historial de movimientos» de solo lectura para los tres perfiles (general, por organización activa o archivada, propuestas y solicitudes) con acceso desde la ficha; por movimiento: evento, comando de origen, instante, acción, registro, perfil y actor, motivo, versiones, estados anterior y nuevo y efecto; filtros por organización y período (Montevideo, inclusivos) combinados, «Limpiar filtros» y cantidad; orden determinista; rechazados aparte; sin inventar antecedentes ni almacenar un historial paralelo. R-15 resuelto.

| Archivo | Responsabilidad |
|---|---|
| `lib/historial.ts` | **Consulta central** `consultarHistorial(estado, filtros)` (la reutilizará la conciliación de la Fase 5): `movimientosConfirmados`, `validarPeriodo`, `diaEnMontevideo`, `tieneEventoDeCreacion`. Fuente única: `eventos`, con su comando (`comandosAplicados`) y sus referencias. Nada se guarda |
| `estado/historialDetalle.ts` | Valores anterior/nuevo disponibles en el evento, efecto sobre cantidades, importes o estados, registro afectado y motivos (evento, original y decisión) |
| `components/historial/HistorialMovimientos.tsx` | Vista, filtros, cantidad, error de período, estado vacío, aviso de datos iniciales sin alta y sección aparte de comandos rechazados |
| `components/historial/TarjetaMovimiento.tsx` | Movimiento con «Ver detalle» (ids completos, versiones, revisión global, motivos, eventos del mismo comando) |
| `pages/Inicio.tsx`, `ResumenGeneral.tsx`, `FichaOrganizacion.tsx` | Acceso desde el panel y desde la ficha (preselecciona la organización y vuelve a la ficha) |

**Acción.** Se deriva del tipo REAL del comando de origen (que se muestra tal cual en el detalle): creación de organización, edición de datos, cambio de etapa, registro de contacto, archivo, creación de propuesta comercial, nueva revisión comercial, decisión comercial, creación de solicitud y decisión de solicitud. En una decisión de solicitud aprobada, el evento sobre la organización es la aplicación: de cierre (pasa a Finalizado), de ajuste (ya estaba en Finalizado) o de corrección. Si un evento no tuviera comando registrado, se muestra «Acción sin comando registrado» (no se inventa).

**Datos.** Versión del registro (anterior → nueva) y revisión global del estado, por separado. Estados anterior y nuevo solo con lo que trae el evento; si no hay estado anterior, «No existía (registro nuevo)» en una creación y «Sin antecedente disponible» en otro caso, nunca cero. Motivos separados: el del evento (en la aplicación, el original de la solicitud, R-2), el original de la solicitud y el de la decisión. Las operaciones con varios eventos muestran su comando común y los otros eventos.

**Período [T].** Día calendario de America/Montevideo del instante del evento; «Desde» y «Hasta» incluidos; «Desde» posterior a «Hasta» se rechaza con un aviso y no se muestran resultados. Orden: instante descendente, después revisión global y después posición en el registro de eventos.

**Rechazados.** Sección aparte «Comandos rechazados (registro técnico)», de solo lectura, con los mismos filtros (por la fecha de registro o, en la semilla, la del intento): código, detalle y «Efecto: ninguno». No se cuentan como movimientos ni se les atribuyen versiones o estados. No se cambió la política de persistencia de rechazos (la corrección de escrituras ante conflictos sigue en la Fase 4).

**Semilla y R-14.** Se comprueban los antecedentes: 6 comandos, 5 aplicados con revisiones 1 a 5, 1 rechazado sin evento y 6 eventos con referencias válidas. Los registros iniciales (revisión 0) no tienen evento de creación: el historial lo indica como «Sin antecedente disponible» del alta, sin fechas inventadas. Lo mismo ocurrirá con una futura copia migrada desde v1 (comprobado con una copia v2 sin eventos de creación; la migración no se implementa).

Riesgos: R-15 resuelto. Sin cambios en R-8, R-16, R-20 ni R-22.

## 21. Auditoría funcional y de accesibilidad (Fase 3.9)

**Alcance (briefing de la Fase 3.9):** auditoría de todos los flujos, de permisos, de accesibilidad (WCAG 2.2 AA), visual a 360 px y en escritorio, de textos y de persistencia; R-20 y R-22 resueltas solo en la interfaz; matriz de aceptación de los 16 criterios oficiales (`docs/criterios-de-aceptacion.md`). Sin cambios en el modelo, en las reglas del motor ni en la semilla; sin módulos nuevos, exportaciones, migración, restauración ni conciliación.

### 21.1 R-20 · «Contacto registrado hoy» (prevención de interfaz)

| Archivo | Cambio |
|---|---|
| `components/organizaciones/RegistrarContacto.tsx` | Si la organización no está archivada y `fechaUltimoContacto` es el «hoy» de Montevideo (`useHoy`, R-17), la acción se muestra desactivada como «✓ Contacto registrado hoy» (`disabled` y `aria-disabled`), sin manejador. El clic tiene además un guardián con `agenda.hoy()` por si la pantalla aún no se enteró del cambio de día (AU2b). Un reintento pendiente tiene prioridad: «Probá de nuevo» nunca queda oculto |

No se envía ningún comando ni se crea ningún evento. Al cambiar el día (temporizador, foco o `pageshow`) la acción se reactiva sola. **Es una prevención de la interfaz:** el motor sigue admitiendo el registro con la fecha de hoy si se le invoca directamente (AU2); la regla aprobada no cambia. R-8 (reintento después de medianoche) sigue abierto.

### 21.2 R-22 · Solicitud pendiente equivalente (prevención de interfaz)

| Archivo | Cambio |
|---|---|
| `estado/solicitudes.ts` | `solicitudPendienteEquivalente(estado, organización, versiónPartida, cambios)`: busca una solicitud **pendiente** con la misma organización, el mismo tipo, la misma versión de partida y los mismos campos y valores normalizados (orden de claves, espacios recortados, `localidad: ""` = `null`). El motivo no cuenta |
| `components/solicitudes/SolicitarCambio.tsx` | Se comprueba al pulsar «Continuar» y otra vez al confirmar (otra pestaña pudo crearla entretanto). Si existe: aviso `role="alert"` enfocado («Ya hay una solicitud pendiente con este mismo pedido (id). No enviamos otra; tu borrador sigue acá.»), botón «Ver la solicitud pendiente», borrador intacto, ningún comando y ninguna escritura. El reintento del MISMO comando tras un fallo de guardado no se comprueba: nunca se bloquea |
| `components/solicitudes/SolicitudesOrganizacion.tsx` | «Ver la solicitud pendiente» enfoca la tarjeta de la solicitud existente |

Se permiten: solicitudes con otros campos o valores, una nueva tras un rechazo y la misma sobre otra versión de partida. **No sustituye la idempotencia del motor**, que sigue siendo por identificador de comando (R-3); invocado directamente, el motor admite dos solicitudes equivalentes (AU14).

### 21.3 Resultados de la auditoría

| Auditoría | Método | Resultado | Defectos corregidos |
|---|---|---|---|
| Funcional | Recorridos por la interfaz de los tres perfiles (AU15–AU17, AU25) y las 531 pruebas anteriores | Sin defectos funcionales nuevos | — |
| Permisos | Botones visibles por perfil (AU16, AU17) y matriz del motor (PM1–PM3, CI-6, AC17, BF19) | Revisor y Auditor sin acciones ajenas; el motor las rechaza igual | — |
| Accesibilidad automática | axe-core 4 (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`, `best-practice`) en Chromium real, 15 estados × 2 anchos (acceso, acceso con error, panel, panel sin resultados, alta con errores, ficha, cambiar etapa, nueva propuesta, solicitar corrección, confirmar archivo, historial desde la ficha, historial general con detalle, archivadas vacía, resumen de una decisión comercial y revisar solicitud) | **0 incumplimientos** tras las correcciones | Contraste de «Cooperativa Comuna» en el encabezado (3,71:1 → `mostaza-claro`); orden de títulos en «Solicitudes por revisar» (h4 → h3) |
| Teclado | Recorrido con Tab, flechas, Enter y Escape en Chromium real (desktop y 360 px) | 22 paradas con foco visible, sin trampas; confirmación de archivo, cambiar etapa, «Ver detalle» (`aria-expanded`) y vuelta a la tarjeta correctos | Escape no cerraba «Nueva propuesta» ni «Nueva revisión comercial» |
| Retorno del foco | Cancelar y Escape en cada panel | Siempre vuelve al botón que lo abrió | Antes quedaba en el cuerpo de la página en: cancelar el alta, solicitar corrección, solicitar cierre, revisar solicitud (ficha y panel) y registrar decisión. Nuevo `lib/foco.ts` (`useDevolverFoco` + `data-retorno`) |
| Etiquetas y anuncios | AU20, AU21 | Todos los campos con etiqueta y todos los botones con nombre accesible; errores en `role="alert"`, confirmaciones en `role="status"` | — |
| Visual y 360 px | Capturas en Chromium real a 1280 y 360 px | Sin desplazamiento horizontal en ningún estado; sin rediseño | — |
| Textos | Revisión de los textos visibles | Se distinguen «Propuestas comerciales», «Nueva revisión comercial», «Solicitar corrección», «Ajuste», «Cierre», «Movimientos confirmados» y «Comandos rechazados» | «requiere una revisión» (Finalizado) se confundía con una revisión comercial: ahora «requiere una solicitud de ajuste que apruebe un Revisor» |
| Persistencia | AU23, AU24 y las pruebas de recarga anteriores | Consultar no escribe; todo se conserva al recargar; una sola clave (`agenda-comuna:estado`) | — (R-8 y R-16 siguen abiertos; sin migración ni restauración) |

**WCAG 2.2 AA.** No se declara la conformidad completa: axe-core cubre solo una parte de los criterios y no se ha probado con lectores de pantalla reales (NVDA, VoiceOver, TalkBack) ni con usuarios. Lo comprobado es: cero incumplimientos automáticos, navegación completa con teclado, foco visible, retorno del foco, etiquetas, anuncios y reflujo a 360 px.

### 21.4 Matriz de aceptación (criterios oficiales CA-01…CA-16)

Clasificación: **Verificado**, **Parcialmente verificado**, **Pendiente** o **No conforme**. Las pruebas citadas son evidencias; no sustituyen a los criterios.

| CA | Criterio (resumen; texto literal en `criterios-de-aceptacion.md`) | Estado | Evidencias | Lo que falta |
|---|---|---|---|---|
| CA-01 | Nombre duplicado (mayúsculas y tildes) y fecha futura rechazados | **Verificado** | OU6, OU7 (interfaz, sin comandos); O4–O7, O9 (motor) | — |
| CA-02 | Propuesta enviada > 15 días y Consulta > 30 días en «Sin contacto» | **Verificado** | D1 (límites 15/16 y 30/31), EC5, EC12 (Federación, 18 días), EC26 y BF30 (cambio de día) | — |
| CA-03 | Finalizado y En pausa nunca en «Sin contacto» | **Verificado** | D2, EC17 | — |
| CA-04 | «Registrar contacto» guarda hoy y saca de la lista sin formulario | **Verificado** | EC10, EC11, EC12, C1, C3, CI-1; R-20: AU1–AU4 | — |
| CA-05 | Cambiar la etapa actualiza los contadores sin recargar | **Verificado** | EC3, OU5, BF26–BF29 | — |
| CA-06 | Filtros de etapa y tipo combinados con el buscador, con estado vacío | **Verificado** | BF6–BF11 | — |
| CA-07 | Archivar pide confirmación y la organización desaparece del panel | **Verificado** | OU14, OU15, OU16, BF14 | — |
| CA-08 | Persistencia al recargar y pantallas usables a 360 px | **Verificado** | OU20, EC25, PU32, SO33, AU24; capturas y axe a 360 px en Chromium real, sin desplazamiento horizontal | Comprobado con Chromium a 360 px, no en dispositivos físicos |
| CA-09 | Rechazada no pasa a aceptada por edición genérica; nueva revisión vinculada con la decisión histórica | **Verificado** | PU15, PU16, PU22, PC11, PC14, PC15, CI-2, HM33B | — |
| CA-10 | Mismo id y mismos datos: un efecto y el mismo resultado; otros datos: rechazo sin escrituras | **Parcialmente verificado** | I-1, I-2, I-3, I-7b, N3, CI-5; reintentos de interfaz EC22, PU29, SO31, AU4, AU14 | R-16 (si falla el registro técnico y se recarga, el rechazo se reevalúa) y R-8 (reintento tras medianoche) siguen abiertos: **Fase 4** |
| CA-11 | Revisión desactualizada o requisito inválido: estado confirmado intacto y condición fallida visible | **Parcialmente verificado** | Estado intacto y condición explicada: O16, I-8, N4, N5, SL19, SL21, OU13, EC24, PU31, SO21 | **Incidencia conocida (no conforme):** el briefing exige que una edición con revisión esperada anterior a la vigente produzca un conflicto explícito y **ninguna escritura**; hoy el conflicto de un comando identificable deja un antecedente técnico en `antecedentesRechazados` (D-9, opción B), que es una escritura. Corrección prevista en la **Fase 4** |
| CA-12 | Fallo real del adaptador conserva estado y borrador; migración válida conserva ids; copia inválida no se restaura parcialmente | **Parcialmente verificado** | Fallo del adaptador: OU22, EC21, PU27, PU28, SO29, SO30, O25, I-9, CI-5; copias inválidas rechazadas enteras al cargar (`storage.test.ts`) | Migración y restauración no implementadas: **Fase 4** |
| CA-13 | Registros confirmados conservan su historial; corrección autorizada crea un ajuste vinculado sin reescribir antecedentes | **Verificado** | SO19, SO34, SO35C, N13, PC15, PC16, HM33C, HM33D, AU22 | — |
| CA-14 | Resúmenes y exportaciones concilian con sus fuentes y filtros; sin 0 % ni promedio 0 sin datos | **Pendiente** | Solo hay contadores (BF12, BF13); no hay exportaciones, conciliación, porcentajes ni promedios | Exportación y conciliación: **Fase 5** |
| CA-15 | La propuesta no mueve recursos y su creador no la aprueba; Revisor y Auditor mantienen permisos al invocar el motor | **Verificado** | PC6, PU9 (sin efectos sobre otros registros), PC9, PU13, SL16, SO11 (creador ≠ decisor), PM1–PM3, CI-6, AC17, BF19 | — |
| CA-16 | Repositorio compartido con partners@kodarvia.com, README completo y URL de vista previa | **Pendiente** | README actualizado en cada fase | Compartir el repositorio y publicar la vista previa: **entrega definitiva** |

Resumen: 11 verificados (CA-01 a CA-09, CA-13 y CA-15), 3 parcialmente verificados (CA-10, CA-11 con incumplimiento conocido, CA-12) y 2 pendientes (CA-14 y CA-16). No se declaran cumplidos los requisitos de las Fases 4 y 5 ni de la entrega definitiva.

Riesgos: R-20 y R-22 resueltos en la interfaz (el motor no cambia). Sin cambios en R-8 ni R-16 (Fase 4). La exigencia de cero escrituras ante conflictos de versión sigue sin cumplirse (CA-11, Fase 4).

## 22. Integración y cierre de la Fase 3 (Fase 3.10)

**Alcance:** integración en `main` de las subfases 3.1–3.9 por avance rápido (fast-forward), sin cambios funcionales. Este commit de cierre solo modifica `README.md` y `docs/`. No se han tocado el modelo, las reglas del motor, la semilla ni la política de persistencia de rechazos.

### 22.1 Comprobaciones previas

| Comprobación | Resultado |
|---|---|
| `main` remoto | `a2625d71173a6fed742a586419fc4ea51b33b334`, el esperado |
| Rama aprobada | `fase-3.9-auditoria-funcional-accesibilidad` en `2a50d860061bacdb7976360c60f4fc92ec2c5457`, local y remota |
| Ascendencia | `main` es antecesor de la rama aprobada: integración posible por avance rápido |
| Cadena de commits | Lineal, 9 commits (3.1 `bee5f5b`, 3.2 `360f8ae`, 3.3 `3593752`, 3.4 `3d76cf7`, 3.5 `770e166`, 3.6 `d0dbb92`, 3.7 `6cc6efc`, 3.8 `a09fae5`, 3.9 `2a50d86`) y sin commits de fusión |
| Diff respecto a `main` | 70 archivos. Sin cambios en `src/motor`, `src/semilla`, `src/types` ni `.github`. `validacion.ts` solo exporta dos comprobaciones existentes (Fases 3.3 y 3.5), sin reglas nuevas. `package.json` añade solo `jsdom` (pruebas, Fase 3.1). `vitest.config.ts` incluye `.tsx`. `config/perfiles.ts` solo cambia los textos de interfaz. Ninguna prueba de las Fases 1 y 2 se ha modificado |
| Ramas | Antes del cierre había 20 ramas en el remoto: `main` y 19 ramas de fase anteriores, que se conservan con sus SHA. El cierre añade la rama `fase-3.10-integracion-cierre`, con lo que hay 21 en total |

### 22.2 Validación técnica (clon limpio de `2a50d86`)

`npm ci` correcto. 557 pruebas superadas en 19 archivos: 0 fallidas, 0 omitidas, 0 pendientes (`todo`) y 0 marcadas como fallo esperado. No hay `skip`, `only`, `todo`, `fails` ni equivalentes. `tsc -b` sin errores y `npm run build` correcto.

Adaptaciones de pruebas de la Fase 3 (revisadas, ninguna debilita lo que se valida):

- RX1–RX8: solo cambia la preparación, por el acceso.
- AC9, EC10 y EC12: excluyen únicamente los controles de `[data-filtros]`.
- AC13: compara los datos de negocio y excluye las acciones `data-accion`.
- SO22: «Ver ficha» existe para las archivadas desde que se resolvió R-19.
- BF19: admite el botón de navegación «Historial de movimientos» y sigue exigiendo el rechazo del motor.
- OU12: usa el texto desambiguado.

Todas están documentadas en la sección 10.

### 22.3 Validación funcional final (casos A–L)

Evidencia combinada: pruebas existentes con el motor real y la semilla real en jsdom, más un recorrido de extremo a extremo en Chromium sobre la compilación limpia, a 1280 px y a 360 px, con resultados idénticos en ambos anchos.

| Caso | Recorrido en navegador | Pruebas |
|---|---|---|
| A. Acceso y perfiles | Clave incorrecta anunciada; entrada y salida con los tres perfiles; perfil visible en el encabezado | AC1–AC19 |
| B. Alta, duplicado y fecha futura | «Ya hay una organización llamada…» y «La fecha no puede ser posterior a hoy»; después, alta válida | OU3, OU6, OU7, O4–O9 |
| C. Federación | En «Sin contacto» con 18 días; tras registrar el contacto, 0 días, sigue en Propuesta enviada y sale de la lista | EC12, CI-1 |
| D. Etapa y contadores | Consulta 3 → 2 y Trabajo en curso 2 → 3 al instante | EC3, OU5 |
| E. Rechazo y nueva revisión | — (cubierto por pruebas) | PU22, PU16–PU19, CI-2, HM33B |
| F. Corrección, cierre y ajuste | — (cubierto por pruebas) | SO35A, SO35C, CI-3, HM33C, HM33D |
| G. Archivo | Sale del pizarrón; ficha archivada e historial consultables | OU15–OU17, BF17, BF18, HM4 |
| H. Buscador y filtros | «cooperativa» + Propuesta enviada → 2; + tipo → 1; «Limpiar filtros»; 0 escrituras | BF8–BF11 |
| I. Historial | Federación con período de un día → 1 movimiento; «Desde» posterior a «Hasta» rechazado; 0 escrituras | HM3–HM13 |
| J. Recarga | Copia idéntica, 0 escrituras al recargar y alta conservada | OU20, EC25, PU32, SO33, AU24 |
| K. Prevenciones de interfaz | «Contacto registrado hoy» desactivado; solicitud equivalente avisada con 0 escrituras | AU1–AU14 |
| L. Perfiles | Revisor sin acciones de Operación; Auditor sin ninguna acción de escritura | AC17, PM1–PM3, CI-6, PU25, PU26, SO25–SO28, BF19, AU16, AU17 |

### 22.4 Persistencia y trazabilidad

Tras el recorrido completo:

- `localStorage` contiene una sola clave, `agenda-comuna:estado`. La copia tiene `schemaVersion` 2, `revision` 10 y solo las colecciones del modelo, sin contadores persistidos.
- Hay 11 eventos: los 6 de la semilla y 5 nuevos.
- Sigue habiendo un único antecedente rechazado, el de la semilla: los avisos de interfaz no generan rechazos.

Otras comprobaciones:

- La semilla solo se crea si la clave no existe y no se regenera al volver a entrar (SE18, SE20, SE21, SE23, AC12), y una copia válida vacía se conserva (SE19). No hay contadores guardados (PE3).
- Consultar, buscar y filtrar no escriben (AU23, BF11).
- El éxito se muestra solo tras confirmar el guardado, y ante un fallo se conservan el borrador y el identificador (OU22, EC21, PU27, PU28, SO29, SO30).

No se ha cambiado la política de persistencia de rechazos.

### 22.5 Revisión visual y accesibilidad

Pantallas revisadas en Chromium, sin errores ni avisos de consola y sin desplazamiento horizontal: acceso, panel, ficha, formularios (con errores), cambiar etapa, propuestas comerciales, solicitudes y su formulario, decisión de solicitud, decisión comercial, confirmación de archivo, archivadas, panel con filtros e historial con detalle. Las 14 pantallas se revisaron en los dos anchos (1280 y 360 px). No hay regresiones visuales: se conservan la identidad visual y el voseo rioplatense.

Sigue siendo válida la evidencia de accesibilidad de la Fase 3.9 (axe-core con 0 incumplimientos, teclado y retorno del foco), porque desde entonces no hay cambios en el código. No se declara la conformidad completa con WCAG 2.2 AA.

**Observación O-1 (texto) · Corregida en la Fase 3.10.1.**

- *Descripción, tal como se registró en la Fase 3.10:* en «Cambiar etapa» aparecía «Para finalizar esta organización necesitás una revisión: una solicitud de cierre que aprueba un Revisor» (`CambiarEtapa.tsx`). Era la misma ambigüedad con «revisión comercial» que la Fase 3.9 corrigió en el aviso de Finalizado. No impedía ningún flujo. No se corrigió entonces porque la Fase 3.10 no admitía cambios en la interfaz.
- *Resolución (Fase 3.10.1, autorizada):* el texto pasa a ser «Para finalizar esta organización tenés que solicitar un cierre. Un Revisor deberá aprobarlo.» Se conserva el aviso adicional al salir de Finalizado. No cambian los botones, los permisos ni el comportamiento.
- *Pruebas:* EC7 y SO12, que comprobaban el texto anterior literalmente, ahora comprueban el nuevo y mantienen sus demás verificaciones. Siguen siendo 557 pruebas.

### 22.6 Matriz de aceptación al cierre de la Fase 3

Sin cambios respecto a la Fase 3.9, porque no hay evidencia nueva que justifique reclasificar ningún criterio. El detalle por criterio está en la sección 21.4.

| Estado | Criterios |
|---|---|
| Verificado | CA-01, CA-02, CA-03, CA-04, CA-05, CA-06, CA-07, CA-08, CA-09, CA-13, CA-15 |
| Parcialmente verificado | CA-10 (R-8 y R-16), CA-11 (**incumplimiento conocido**: un conflicto de revisión deja una escritura técnica; el briefing exige conflicto explícito y ninguna escritura; corrección obligatoria en la Fase 4), CA-12 (migración y restauración, Fase 4) |
| Pendiente | CA-14 (exportación y conciliación, Fase 5), CA-16 (repositorio compartido y URL de vista previa, entrega definitiva) |

**El encargo de Kodarvia no está completado.**

> **Actualización de la Fase 4.1:** CA-11 pasa a **Verificado** porque se ha corregido la escritura técnica ante conflictos (sección 23). Las tablas de esta sección y de la 21.4 se conservan como estaban al cerrar la Fase 3.

### 22.7 Riesgos y limitaciones al cierre

| Riesgo | Estado |
|---|---|
| R-8 | Abierto. Un reintento de contacto después de medianoche se rechaza. **Fase 4** |
| R-16 | Abierto. Si falla el registro técnico de un rechazo y se recarga, el rechazo se reevalúa. **Fase 4** |
| Escrituras técnicas ante conflictos de revisión | **Incumplimiento** del briefing (CA-11). Corrección obligatoria en la **Fase 4** |
| R-20, R-22 | Resueltos en la interfaz, no en el motor |
| R-21 | Motivo de la decisión comercial opcional, conforme al modelo aprobado |
| R-14 | Limitación documentada de la base histórica sintética |
| R-4 | Limitación de una sola sesión de edición |
| R-18 | Acceso local de demostración, sin autenticación real |

Los demás riesgos y decisiones se conservan como están en la sección 11.1.

**Alcance pendiente.**

- **Fase 4:** migración v1 → v2, restauración de copias, R-8, R-16 y cero escrituras ante conflictos de versión.
- **Fase 5:** exportación CSV/JSON y conciliación con sus fuentes y filtros (CA-14).
- **Entrega definitiva:** compartir el repositorio con partners@kodarvia.com y publicar la URL de vista previa (CA-16).

## 23. Conflictos de versión sin escrituras (Fase 4.1)

**Requisito del briefing:** una operación con una revisión esperada anterior a la vigente produce un rechazo explícito por conflicto, con las versiones esperada y actual. No puede haber ninguna escritura en el adaptador, tampoco técnica, ni cambios en el estado confirmado, ni eventos, ni incremento de la revisión global.

### 23.1 Diagnóstico

| Ruta que produce `conflicto-version` | Dónde |
|---|---|
| Revisión esperada del registro objetivo (todos los comandos) | `motor.ts`, paso 6 |
| Versión de partida de la organización relacionada al **crear** una solicitud | `reglasSolicitudes.ts`, `ctx.exigirVersion` |
| Revalidación de la partida al **aprobar** una corrección, un ajuste o un cierre | `reglasSolicitudes.ts`, `ctx.exigirVersion` |

No hay más rutas: ninguna regla usa `ctx.rechazar("conflicto-version", …)`. Hasta la Fase 3.10.1, las tres terminaban en `rechazoDefinitivo` → `registrarRechazo`, que hacía **un `adaptador.guardar`** para añadir el antecedente a `antecedentesRechazados` y notificaba a los suscriptores. Era una escritura técnica por conflicto (D-9, opción B), sin cambios de negocio.

### 23.2 Corrección

Es el cambio mínimo, en un solo punto de `motor.ts`: en `rechazoDefinitivo`, un rechazo con código `conflicto-version` se trata como los de comandos no identificables.

- Se devuelve con `conflicto: { versionEsperada, versionActual }`.
- Se recuerda **solo en la memoria de la sesión**.
- No se añade a `antecedentesRechazados`, no se llama a `guardar` y no se notifica a los suscriptores.

Lo que **no** cambia:

- Los tipos de comando, las reglas de negocio, los permisos y la semilla.
- El formato versionado de la copia y la clave única.
- El registro técnico de los demás rechazos (`datos-invalidos`, `sin-permiso`, `regla-incumplida`), con su mecanismo `registroPendiente` (R-16).
- Una copia antigua que ya contenga un conflicto registrado sigue siendo válida y se respeta: devuelve ese resultado completo (N4 y N8).

**Escrituras reales**, contadas sobre todas las llamadas a `guardar`:

| Momento | Escrituras por conflicto |
|---|---|
| Hasta la Fase 3.10.1 | 1 (técnica) |
| Desde la Fase 4.1 | 0 |

Repetir el conflicto da 0 escrituras antes y después del cambio. Con el código anterior restaurado fallan 13 pruebas: CV1, CV2, CV3, CV5, CV8, CV9, CV16, CV17 y CV18, más las adaptadas PE1, I7, N4 y N5. Esa es la prueba de control.

### 23.3 Idempotencia: persistida frente a recordada en la sesión

| Resultado | Garantía | Tras recargar |
|---|---|---|
| Aplicado | **Persistida** (`comandosAplicados` y eventos) | El mismo id y los mismos datos devuelven el mismo resultado (`repetido: true`) sin escrituras; con otros datos, `id-reutilizado` sin escritura (CV13) |
| Rechazo registrable (datos, permiso, regla) | **Persistida** (`antecedentesRechazados`) | Mismo resultado, sin escrituras (CV14). Si el registro falló, se aplica R-16 |
| **Conflicto de versión** | **Solo en memoria** (sesión) | **No hay registro**: el comando se **reevalúa** (CV16) |
| Fallo de persistencia | No es un resultado | Se reintenta con el mismo id (CV15) |

Dentro de la sesión, repetir un conflicto devuelve el mismo resultado sin escribir y **nunca** se convierte en aplicado, aunque la versión llegue después a coincidir (CV11). El mismo id con otros datos, o con otra revisión esperada, da `id-reutilizado` sin escritura (CV12).

**Limitación documentada (tras recargar).** No se garantiza la idempotencia de los conflictos entre recargas, porque no existe un registro persistido y no se ha introducido ninguna escritura encubierta.

- Si la revisión esperada es **anterior** a la vigente, que es el caso del briefing, la reevaluación vuelve a dar conflicto siempre, porque las versiones solo crecen.
- Si es **posterior** a la vigente, un comando que dio conflicto puede aplicarse después de recargar, cuando la versión llegue a coincidir (CV16 b). La interfaz no genera ese caso: siempre envía la versión que tenía visible.

### 23.4 Interfaz

No hay cambios visuales. El aviso de conflicto muestra las versiones y conserva el borrador. Un conflicto no ofrece «Probá de nuevo».

- Confirmar otra vez sin revisar reenvía el **mismo** comando, con el mismo id y la revisión antigua; el motor devuelve el conflicto recordado sin escribir.
- «Revisá los datos» y «Revisá el estado actualizado» descartan el comando. La siguiente confirmación es una operación nueva, con id nuevo y la revisión vigente (CV17, OU13 y SO21).
- La revisión esperada nunca se actualiza en silencio.
- R-8 y R-16 no cambian.

### 23.5 Pruebas

Se conservan las 557 pruebas anteriores y se añaden 18 (CV1–CV18, `tests/conflictos.test.tsx`): **575** en total. Se adaptaron cinco pruebas que fijaban expresamente el registro técnico del conflicto, sin perder cobertura:

- **PE1:** pasa de 2 a 1 escritura técnica, solo la del permiso.
- **I7:** el rechazo que se registra y se respeta tras recargar pasa a ser uno de permiso. Además comprueba que el conflicto no escribe y se reevalúa.
- **N4:** comprueba el conflicto completo sin registro, el mismo objeto en la sesión, la reevaluación tras recargar y una copia heredada con el conflicto registrado, que se respeta.
- **N5:** la lista de registros técnicos ya no incluye el conflicto; el escenario y las comprobaciones de eventos, revisión y entidades no cambian.
- **N8:** valida el registro técnico del conflicto sobre una copia heredada.

En SO21 solo se actualizó un comentario.

### 23.6 Criterios y riesgos

| | Estado tras la Fase 4.1 |
|---|---|
| **CA-11** | **Verificado.** Un conflicto deja intacto el estado confirmado, explica la condición con las versiones y hace cero escrituras: CV1–CV10 y CV17; además O16, I-8, SL19, SL21, OU13, EC24, PU31 y SO21 |
| CA-10 | Sigue **parcialmente verificado**: R-8, R-16 y la reevaluación de los conflictos tras recargar (23.3) |
| CA-12, CA-14, CA-16 | Sin cambios: parcial, pendiente y pendiente |
| R-3 | Sin cambios para los rechazos registrables; los conflictos quedan fuera del registro |
| R-16 | Abierto. Ya no afecta a los conflictos |
| R-8 | Abierto (no se ha resuelto) |

## 24. Idempotencia y recuperación: R-8 y R-16 (Fase 4.2)

**Autorizado:** R-8, opción A; R-16, opciones 1 (incorporación a la siguiente escritura autorizada) y 3 (aviso de salida); CV16 como limitación documentada. **No autorizado:** R-16-2, es decir, una validación temporal basada en el instante del comando; `validarEstructuraComando` no cambia.

No cambian el formato persistido, los tipos de comando, las reglas de negocio, los permisos ni la semilla. Tampoco se añaden claves, `sessionStorage` ni cookies.

### 24.1 R-8: reintento de «Registrar contacto» después de medianoche (resuelto dentro de la sesión)

**Causa.** La regla exige `datos.fecha === ctx.hoy`, y `ctx.hoy` era el día de la ejecución. Un reintento exacto después de medianoche se rechazaba (`regla-incumplida`) y ese rechazo quedaba registrado: el contacto se perdía.

**Implementación** (`motor.ts`):
- Memoria de sesión `reintentosContacto`, que guarda el id, el comando original completo y el día de referencia del intento. Solo se llena cuando un `registrar-contacto` **supera todas las comprobaciones y falla al guardar**, y se conserva aunque haya fallos seguidos.
- Al reintentar con el mismo id y los mismos datos, se ejecuta el comando **original** y se evalúa de nuevo por completo: estado vigente, permisos, referencias y revisión esperada. Nunca se reutiliza un estado candidato anterior.
- Solo la regla de registrar contacto recibe como `ctx.hoy` el día de referencia. El reloj del motor no cambia. La estructura y la validación completa (`validarV2`) usan la fecha real.
- El evento guarda el **instante real de confirmación**, y `fechaUltimoContacto` la **fecha del intento original**. Son dos datos distintos.
- Un comando nuevo no se beneficia de esta memoria: la fecha de ayer se sigue rechazando. El mismo id con otros datos da `id-reutilizado`, sin llamadas a `guardar`.
- Un conflicto durante el reintento se devuelve sin escrituras (Fase 4.1). Una vez confirmado, manda la idempotencia persistida.

**Interfaz.** «Probá de nuevo» reenvía el mismo comando. Si se confirma otro día, la ficha dice «Contacto registrado con la fecha en que lo intentaste: dd/mm/aaaa.» y no «hoy». **Los días sin contacto se calculan respecto a la fecha original:** al día siguiente son **1**, no 0. Los indicadores no se alteran.

**Límite.** Esta memoria solo existe en la sesión. Si se recarga, la interfaz también pierde el borrador, y el siguiente clic registra el contacto con la fecha de ese día.

### 24.2 R-16: incorporación atómica de los rechazos pendientes (mitigado parcialmente)

Un rechazo definitivo cuyo registro técnico no se pudo guardar queda en la memoria de la sesión con `pendiente: true` y el **instante del rechazo**. Desde la Fase 4.2 se incorpora a la **siguiente escritura autorizada**: una operación aplicada o el registro técnico de otro rechazo.

- **Sin llamadas adicionales a `guardar`:** viaja dentro de esa misma copia. Desde las correcciones de 24.6, cada pendiente se prueba **uno a uno** contra la copia completa: solo se incorporan los que la mantienen válida, y los demás siguen en memoria. La copia final se valida entera antes de guardar.
- **Atómico:** los pendientes se retiran de la memoria **solo tras confirmar el guardado**. Si el guardado falla, se conservan todos, igual que el estado confirmado.
- **Sin efectos de negocio:** no cambian entidades, no hay eventos ficticios y la revisión global sube solo por la operación. Se conservan el comando original, su resultado y `registradoEn` igual al instante del rechazo. No hay duplicados.
- **Nunca** en conflictos de versión, repeticiones idempotentes ni `id-reutilizado`, que no escriben.
- Un comando con el rechazo pendiente no se vuelve a evaluar en la sesión, y su resultado no cambia.

**Aviso de salida (R-16-3).** `AvisoRechazosPendientes`, montado en `App`, fuera de la sesión.

- Mientras haya pendientes, muestra un aviso (`role="status"`) y registra `beforeunload` con el mecanismo estándar del navegador.
- Cuando todos se guardan, el aviso desaparece y se retira el oyente.
- No escribe ni bloquea la salida, y advierte de que el navegador no siempre pide confirmación.
- El motor se reutiliza durante toda la página: cerrar sesión o cambiar de perfil **no pierde** los pendientes. La agenda expone `rechazosPendientes()` y `suscribirPendientes()`, que solo leen memoria.

### 24.3 Garantías

| Situación | Dentro de la sesión | Tras recargar |
|---|---|---|
| Comando aplicado | Un efecto, mismo resultado, sin escrituras al repetir | Igual (persistido) |
| `registrar-contacto` que falló al guardar | Reintento con mismo id y fecha original (R-8) | Sin memoria: el borrador se perdió; un clic nuevo registra el contacto de ese día |
| Rechazo registrado | Mismo resultado | Igual (persistido) |
| Rechazo con registro pendiente | Mismo resultado sin reevaluar; se guarda con la siguiente escritura autorizada | Si ya se guardó, igual. **Si no, es irrecuperable:** se reevalúa |
| Conflicto de versión (CV16) | Mismo resultado, cero escrituras | Se reevalúa. Si la revisión era anterior, siempre conflicto; si era posterior, podría aplicarse (limitación documentada) |
| Mismo id con otros datos | `id-reutilizado`, sin escrituras | Igual si hay resultado persistido |

**Imposibilidad reconocida.** Si el almacenamiento falla y se pierde la memoria de la sesión antes de cualquier guardado correcto, un rechazo que nunca llegó a persistirse **no se puede recuperar** (RP22).

**Riesgos residuales:**
- **R-16e:** una fecha futura que deja de serlo al día siguiente se aplica tras recargar (RP16; R-16-2 no autorizada).
- **Varias pestañas (R-4):** otra pestaña puede cambiar condiciones sin que esta sesión llegue a guardar.

**R-16g** (un cambio en otro registro dentro de la sesión) queda **resuelto**: la escritura que cambia la condición incorpora el rechazo (RP15).

### 24.4 Pruebas y controles

Se conservan las 575 pruebas. Dos se adaptaron porque fijaban comportamientos que el encargo cambia expresamente:

- **P4m:** el principio «un fallo de guardado no deja resultado» se comprueba con un comando que no es registrar contacto. Para registrar contacto, el mismo id con otros datos ahora da `id-reutilizado` sin escrituras (condición 3 de R-8).
- **N10:** el antecedente pendiente viaja en la escritura del alta, en lugar de en una escritura técnica aparte. Sigue registrado una sola vez y sin reevaluar el negocio.

Se añaden 39 pruebas: RC1–RC16 y RP1–RP22, más RP5b. **Total: 614.**

**Controles.** Cada mecanismo se eliminó a propósito y hizo fallar al menos una prueba:

| Mecanismo eliminado | Pruebas que fallan |
|---|---|
| Memoria de R-8 | RC3–RC16 y P4m |
| Día de referencia | RC3–RC16 |
| `id-reutilizado` del intento | RC10 y P4m |
| Ejecutar el comando original | RC4 |
| Incorporación en operaciones | RP2, RP5, RP7, RP10, RP13–RP15, RP19, RP20 y N10 |
| Incorporación en registros técnicos | RP5b |
| Retirar los pendientes antes de confirmar | RP12, RP13 y N10 |
| No marcar los incorporados | Varias |
| Instante del rechazo | RP7 |
| `beforeunload` (quitarlo o dejarlo siempre activo) | RP19 |
| Avisos de pendientes en la agenda | RP19 y RP20 |
| Mensaje con la fecha real | RC16 |

Hay dos mutaciones equivalentes, documentadas:
- La deduplicación contra la copia es defensiva: los incorporados solo se marcan tras confirmar, y la validación rechaza ids duplicados.
- Olvidar el intento de R-8 al confirmar no tiene efecto observable, porque la idempotencia persistida va antes.

### 24.5 Criterios

| Criterio | Estado |
|---|---|
| CA-10 | **Parcialmente verificado.** Dentro de la sesión se cumple, con R-8 resuelto. Tras recargar quedan los residuos de 24.3 |
| CA-11 | **Verificado** (Fase 4.1). Los conflictos siguen sin escrituras y sin incorporar pendientes (RP17) |
| CA-12 | **Parcialmente verificado.** El fallo del adaptador conserva el estado, el borrador y el id, también tras medianoche. Falta la migración y la restauración |
| CA-14, CA-16 | Pendientes |

### 24.6 Correcciones de la validación complementaria (Fase 4.2)

**Incidencia 1. El aviso quedaba fuera de la vista en el móvil.**

- `AvisoRechazosPendientes` pasa a ser una franja `sticky top-0` (z-30). Es hijo directo de `#root`, que abarca toda la página y no tiene `overflow` en ningún ancestro, así que el `sticky` funciona sin cambiar la estructura.
- Mientras la franja se ve, `scroll-padding-top` (su altura + 8 px) evita que un control enfocado con el teclado quede debajo.
- No se desplaza la página al inicio ni se mueve el foco. Cuando aparece la franja, el anclaje de desplazamiento de Chromium compensa su altura y el contenido no salta.

**Incidencia 2. Región accesible siempre montada.**

- La región `role="status"`, `aria-live="polite"`, `aria-atomic="true"` existe siempre. Está vacía y sin altura cuando no hay pendientes, sin `display:none` ni `aria-hidden`.
- Su texto cambia solo cuando cambia la cantidad de pendientes, así que no hay anuncios repetidos.
- Se ha comprobado la estructura del DOM, no con lectores de pantalla reales: no se declara la compatibilidad con ellos.

**Incidencia 3. Incorporación individual.**

- `incorporar()` prueba los pendientes **uno a uno**, en orden, contra la copia completa. Solo incorpora los que la mantienen válida; los demás siguen pendientes en memoria, sin modificarse ni descartarse, y el aviso sigue visible.
- `registrarRechazo` valida primero el antecedente propio. Un pendiente inválido ya no impide registrar un rechazo nuevo.
- Se mantienen:
  - una sola llamada a `guardar` por operación autorizada, con la copia final validada entera;
  - retirar de memoria solo los pendientes efectivamente guardados;
  - ningún cambio si el guardado falla;
  - cero escrituras en conflictos, repeticiones e `id-reutilizado`.
- No ha hecho falta cambiar el modelo ni la validación.
- Las pruebas generan antecedentes inválidos con un mecanismo aislado: un reloj inyectado en el año 10000 en el momento del rechazo. No hay funciones de manipulación en producción.

**Adaptación.** El ayudante `estadoMensaje` de `organizacionesUi` tomaba el primer `role="status"` de la página. Ahora excluye la región permanente de pendientes y sigue leyendo el mismo mensaje de la operación.

**Controles.** Cada corrección se eliminó a propósito y hizo fallar al menos una prueba:

| Corrección eliminada | Pruebas que fallan |
|---|---|
| Volver a «todo o nada» | VC2, VC6, VC9, VC11 y VC14 |
| Un pendiente inválido bloquea el registro nuevo | VC6, VC8 y VC9 |
| Retirar pendientes no incorporados | VC2, VC7, VC11 y VC14 |
| Región no permanente | VC1–VC3 |
| Sin `sticky` | VC3 |
| Sin `scroll-padding` | VC3 |
| Sin `aria-atomic` | VC1 |

**R-23 (nuevo): retroceso del reloj del sistema. Diagnóstico y reproducción (VC15).** Se resolvió después con la opción A (sección 24.7); VC15 se adaptó al comportamiento corregido y conserva el escenario original.

- **Qué falla:** `validarV2(copia resultante, hoy)` en el paso 10 de `preparar`. Con el reloj atrasado, una fecha ya confirmada (por ejemplo, `fechaUltimoContacto` del día siguiente) resulta futura: `fecha-invalida`, fecha de último contacto futura. Es ajena a la operación.
- **Quién lo convierte en definitivo:** `preparar` devuelve `rechazo("regla-incumplida", …)` y `rechazoDefinitivo` lo trata como rechazo de negocio.
- **Alcance:** afecta a los comandos que se aplicarían (todos se rechazan) y a los registros técnicos. Estos también validan la copia completa y fallan, así que quedan pendientes sin ninguna llamada a `guardar`.
- **El id original** queda asociado al rechazo en la sesión.
- **Pendientes:** se acumulan en memoria mientras dura el retroceso, y el estado confirmado se conserva.
- **Al volver el reloj a una fecha válida:** la siguiente escritura incorpora esos rechazos. La operación válida queda **rechazada para siempre**, también tras recargar. Una incidencia temporal del reloj puede, por tanto, anular de forma permanente una operación válida.

**Alternativas** (no implementadas; no relajan validaciones ni tocan `validarV2` ni `validarEstructuraComando`):

- **A, recomendada.** En el paso 10, si la copia resultante no es válida, comprobar si la copia **confirmada actual** tampoco lo es con la fecha de hoy.
  - Si tampoco lo es, el fallo no se debe a la operación sino a la fecha del dispositivo. Se devolvería un resultado **no definitivo** (por ejemplo, `no-disponible`, con el motivo «la fecha del dispositivo es anterior a datos ya confirmados»), sin escribir ni recordarlo, como un fallo de persistencia.
  - Se conservan el estado confirmado y el borrador, y el mismo id se reintenta cuando el reloj se corrige.
  - El registro de rechazos durante el retroceso seguiría el mecanismo de pendientes.
- **B.** Además, un aviso de interfaz cuando la fecha del dispositivo sea anterior a la última fecha confirmada, que desaconseje operar hasta corregirla.
- **C, descartada.** Tratar como no definitivo cualquier fallo del paso 10. También ocultaría fallos reales de una regla.

### 24.7 R-23 resuelto: incompatibilidad temporal del reloj (opción A con aviso en la interfaz)

**Detección inequívoca.** `validarV2` es una función pura de la copia y de «hoy», y todas sus comprobaciones que dependen de «hoy» devuelven `fecha-invalida`. El motor recuerda la **fecha de referencia**: la última con la que la copia confirmada se validó bien, en la carga y en cada guardado correcto. Si la copia resultante de una operación no es válida, solo se considera incompatibilidad del reloj si se cumplen las cuatro condiciones:

1. La fecha actual es **anterior** a la de referencia.
2. La copia confirmada deja de ser válida **hoy** por `fecha-invalida`.
3. La copia confirmada **sí** es válida con la fecha de referencia.
4. La copia resultante de la operación **también** es válida con la referencia, es decir, la operación no tiene errores propios.

Cualquier otro fallo sigue siendo un rechazo definitivo: un error real de integridad (RL18) o una regla comercial (RL19) no se ocultan. No se relaja `validarV2` ni `validarEstructuraComando`, y no cambia el modelo persistido.

**Resultado `reloj-incompatible`** (nuevo en `ResultadoEjecucion`; no es del modelo):

- No es definitivo. No escribe, no genera eventos, no sube la revisión, no registra antecedentes y no notifica.
- El comando original queda en la memoria de la sesión. El mismo id con otros datos da `id-reutilizado`, sin escrituras.
- Al reintentarlo se ejecuta el **original**, revalidado por completo y sin reutilizar ninguna copia candidata. Mandan los resultados idempotentes ya confirmados, y un conflicto durante la recuperación no escribe nada (RL17).
- Los antecedentes pendientes se conservan e incorporan como siempre (RL15).

**Interfaz.**

- `useOperacion` tiene el estado `reloj-incompatible`, que permite «Probá de nuevo» con el mismo comando (`hayQueReintentar`).
- El aviso dice: «La fecha del dispositivo no coincide con los datos guardados. Revisá la fecha y la hora y probá de nuevo. No se modificaron los datos.». Aparece en `AvisoOperacion` (todas las operaciones), en el formulario de organización (con «Lo que escribiste sigue acá.») y en el archivo de la ficha.
- No hay reintentos automáticos ni éxito antes de guardar. Convive con la franja de pendientes y no se superpone a 360 px.

**Controles.** Quitar cada pieza hizo fallar al menos una prueba:

| Pieza eliminada | Pruebas que fallan |
|---|---|
| Comportamiento anterior (sin detección) | RL2, RL3, RL6, RL9–RL17, RL20 y VC15 |
| Condición 4 | RL18 |
| Memoria del comando en espera | RL9 y RL10 |
| `id-reutilizado` en espera | RL10 |
| Actualizar la referencia al guardar | RL2b |
| Reintento en la interfaz | RL20b |
| Estado de interfaz | RL20 |

Hay tres mutaciones equivalentes, que se mantienen como defensa explícita:

- **Condición 1:** se deduce de las condiciones 2 y 3.
- **Condición 2:** una operación no puede introducir fechas posteriores a «hoy», porque la estructura lo impide.
- **Condición 3:** es un invariante, porque la copia confirmada se validó con una fecha menor o igual que la de referencia.

**Límites (residuales, documentados):**

- **Arranque con una copia incompatible** (RL21). La copia se lee con la fecha del dispositivo y resulta «no utilizable». No se sobrescribe ni se vuelve a sembrar, y al corregir el reloj y recargar se usa intacta. Pero la pantalla de arranque la describe como «dañada o incompleta», sin mencionar el reloj. No hay recuperación automática del arranque; queda para una fase posterior.
- **Fechas del propio comando.** Un comando **nuevo** con una fecha posterior al reloj atrasado se rechaza como `datos-invalidos` en la estructura, de forma definitiva. La detección de R-23 se limita al estado confirmado. El reintento de R-8 en esta situación se corrigió en la sección 24.8.
- **Contactos fechados con el reloj atrasado** (RL20b). La fecha que envía la interfaz es la del dispositivo. Al corregirse el reloj, el reintento se revalida y la regla de «fecha de hoy» lo rechaza. La persona puede registrar el contacto de nuevo.
- Siguen documentados R-16e, R-4, CV16 y la imposibilidad de recuperar lo que nunca se guardó (24.3).
- CA-10 y CA-12 siguen **parcialmente verificados**.

### 24.8 Compatibilidad R-8 + R-23: reintento de un contacto con el reloj atrasado

**Causa.** Un `registrar-contacto` que superó todas las comprobaciones el día *D* y falló al guardar queda en `reintentosContacto` con *D* como día de referencia (R-8). Si el reloj retrocede por debajo de *D* antes del reintento, el paso 3 (`validarEstructuraComando` con la fecha actual) ve la fecha *D* como futura y devuelve `datos-invalidos`. Esa ruta de rechazo definitivo borraba `reintentosContacto` y `esperaReloj`, así que el contacto se perdía. La detección de R-23 está en el paso 10 y no llegaba a actuar.

**Corrección mínima** (solo en `preparar`, `motor.ts`):

- El día de referencia solo es posterior a «hoy» en el reintento de un contacto identificado en la memoria de R-8, es decir, cuando el reloj ha retrocedido. Solo en ese caso, si la estructura falla con la fecha actual pero **es válida con el día de referencia ya comprobado**, la evaluación continúa. Así se siguen comprobando permisos, referencias, revisión esperada y reglas, con la regla de contacto usando el día de referencia, como en R-8.
- En el paso 10 la copia resultante se valida **siempre con la fecha real**, así que nunca se confirma mientras el reloj esté atrasado. Si la copia confirmada y la resultante son íntegras con el día de referencia, se devuelve `reloj-incompatible`, sin escrituras ni eventos, y **no se borran** las memorias de R-8 ni de R-23. Si no lo son, es un error real y sigue siendo definitivo.
- No cambian `validarV2`, `validarEstructuraComando`, las reglas ni el modelo. Los comandos **nuevos** no se benefician: una fecha futura sigue siendo `datos-invalidos` y una fecha pasada, `regla-incumplida`.

**Comportamiento.**

- Mientras dura el retroceso: resultado recuperable, cero escrituras y ningún rechazo definitivo. El mismo id con otros datos da `id-reutilizado`.
- Un conflicto durante la recuperación no escribe nada.
- Al corregirse el reloj, ya sea el mismo día o uno posterior, el reintento se revalida por completo. Se aplica con la fecha original del contacto y el instante real de confirmación, con un único evento. Después rige la idempotencia persistida, también tras recargar.
- Los pendientes de R-16 se conservan y se incorporan en esa escritura.
- En la interfaz se mantienen el borrador y el aviso del reloj, y se reintenta con el mismo comando.

**Controles.**

| Pieza eliminada | Pruebas que fallan |
|---|---|
| Comportamiento anterior | RR3–RR11 y RR13–RR16 |
| Borrar la memoria de R-8 al detectar el reloj | RR4, RR5, RR7–RR11, RR13, RR15 y RR16 |
| Comprobación de integridad del reintento | RR17 |

La salvaguarda adicional del paso 10 es una mutación equivalente, porque la copia resultante ya es inválida con la fecha real. Se mantiene como defensa explícita.

**Siguen documentados:** el arranque con el reloj atrasado (corregir la fecha y recargar), los contactos nuevos iniciados con una fecha incorrecta (deben volver a registrarse), R-16e, R-4, CV16 y la pérdida de lo que nunca se guardó. CA-10 y CA-12 siguen **parcialmente verificados**.

## 25. Migración de datos v1 → v2 (Fase 4.3)

### 25.1 Diagnóstico previo

- **Ya existía:**
  - el tipo `PersistenciaV1`;
  - `validarV1`, que valida las mismas entidades que v2 con la misma función `validarEntidades`;
  - `leerEstado`, que clasifica una v1 válida como `pendiente-migracion` y una inválida como `invalida`.
- **Comportamiento anterior:** una copia v1 quedaba «no utilizable», con el mensaje «versión anterior» y sin escrituras.
- **Compatibilidad con el v2 vigente:** sin incompatibilidades.
  - Con 0 comandos aplicados se admite cualquier revisión global ≥ 0, así que `revision: 1` es válida. El siguiente comando lleva la revisión 2 y la secuencia queda coherente.
  - El primer evento de un registro migrado parte de su versión actual, porque no se compara con nada anterior.
  - `antecedentesRechazados` es obligatorio en v2 y se inicializa vacío.
- `guardarEstado` (escritura protegida) se niega a sobrescribir una copia v1, así que hacía falta una escritura de migración específica.

### 25.2 Formatos y transformación

- **v1 admitido:** `{ schemaVersion: 1, organizaciones, propuestas, solicitudes }`. Son las mismas entidades que v2, sin eventos ni comandos, y se validan con `validarV1`. Cualquier otra clave, valor o referencia hace la copia `invalida`.
- **Transformación** (`src/lib/migracion.ts`, `migrarV1aV2`):
  - Es pura y determinista.
  - Copia en profundidad las tres colecciones sin cambiar nada: ids, referencias, versiones individuales, importes, fechas, etapas, archivo, revisiones y decisiones de propuestas, y solicitudes.
  - Añade `schemaVersion: 2`, `revision: 1`, `eventos: []`, `comandosAplicados: []` y `antecedentesRechazados: []`.
  - No inventa eventos, comandos ni antecedentes, no recalcula datos y no modifica el objeto original.
- **v2 resultante:** exactamente esas ocho claves (MG17).

### 25.3 Secuencia de validación y persistencia

`inicializarAlmacen` sigue esta secuencia:

1. Leer la clave única.
2. Identificar la versión.
3. Validar v1, ambos pasos dentro de `leerEstado`.
4. Construir la candidata v2.
5. Validarla entera con `validarV2`.
6. Un solo intento de guardado con `adaptador.migrar`, que llama a `guardarMigracion`.
7. Solo si se guarda: `migrado`, y entonces la agenda crea el motor (origen «migrado»).

`guardarMigracion` vuelve a leer la clave y solo escribe si se cumplen las tres condiciones:

- sigue habiendo una v1 **válida**;
- la candidata es **exactamente** su transformación;
- la candidata es una v2 válida.

En cualquier otro caso devuelve `copia-protegida` o `estado-invalido` y no escribe nada. Así, una candidata ajena o una copia ya migrada nunca se sobrescriben.

La migración ocurre al entrar, porque la agenda se inicia después del acceso local, y no hay escrituras antes. Una copia v1 con fechas incompatibles con el reloj del dispositivo ya es `invalida` al leerla: se conserva y se migra cuando se corrige el reloj (MG35).

| Copia guardada | Resultado | Escrituras |
|---|---|---|
| Sin clave | Semilla, como antes | 1 |
| v2 válida (también vacía) | Se carga sin migrar | 0 |
| v1 válida (también vacía) | Se migra a v2 | 1 |
| v1 inválida, truncada, con ids duplicados o referencias inexistentes | «No podemos usar los datos guardados», intacta | 0 |
| Versión desconocida | «No reconocemos los datos guardados», intacta | 0 |
| v1 válida y falla el guardado | `fallo-migracion`: «No pudimos actualizar los datos guardados» con «Probar de nuevo». La v1 queda intacta y no hay motor | 1 intento |

Nunca se usa `clear()`, no se añaden claves y no se vuelve a sembrar la semilla.

### 25.4 Recuperación ante fallos

- «Probar de nuevo» llama a `agenda.reintentar()`, que vuelve a **leer y validar** desde cero. Si la copia cambió y ya no es válida, no se migra (MG28).
- No hay reintentos automáticos y no se ofrece borrar datos.
- Tras recargar, una copia ya migrada se carga como `existente`, sin repetir la migración ni escribir (MG30).

### 25.5 Interfaz

- Una actualización correcta muestra un aviso (`role="status"`) sobre el pizarrón: «Actualizamos los datos guardados al formato nuevo…». El historial de movimientos empieza desde la migración.
- Se distinguen la copia inválida, la versión no compatible y el fallo de guardado, este último con reintento.
- El mensaje «versión anterior» se conserva para un adaptador sin migración.
- Las pruebas RX5, AG4 y SE21, que fijaban el comportamiento anterior, se adaptaron así:
  - mantienen los casos de copia inválida y desconocida;
  - comprueban el caso «pendiente de migración» con un adaptador sin migración;
  - añaden una v1 inválida que sigue intacta.

### 25.6 Pruebas, controles y limitaciones

**Pruebas:** MG1–MG35, más MG27b para la interfaz del fallo y el reintento. Las fixtures son sintéticas y aisladas: la semilla en formato v1 y una v1 rica con una organización archivada, versiones mayores que 1, una propuesta rechazada con revisión aceptada y solicitudes pendiente y rechazada. El catálogo de la semilla no se modifica.

**Controles.** Cada protección se eliminó a propósito y hizo fallar al menos una prueba:

| Protección eliminada | Pruebas que fallan |
|---|---|
| Migración | MG1, MG12–MG17, MG24, MG25, MG27–MG32, MG34 y MG35 |
| Copia profunda | MG18 |
| `revision: 1` | MG13, MG17, MG24 y MG32 |
| Comprobar que la candidata deriva de la copia actual | MG26 |
| No crear el motor tras un fallo | MG27, MG27b y MG28 |
| Aviso de actualización | MG27b y MG34 |
| Reintento en la interfaz | MG27b |
| Confirmar sin guardar | MG27–MG29 |
| Migrar sobre copias que no son v1 | MG26 |

La doble validación de la candidata, en `inicializarAlmacen` y en `guardarMigracion`, es redundante a propósito: una candidata derivada de una v1 válida siempre es v2 válida.

**Limitaciones:**

- El historial de movimientos de los datos migrados empieza vacío. No se reconstruyen eventos anteriores, por diseño.
- La migración es automática al entrar: no hay confirmación previa ni copia de respaldo, porque no se permiten claves adicionales. Si el guardado falla, la v1 se conserva.
- Varias pestañas (R-4): si otra pestaña migra o cambia la copia, `guardarMigracion` no sobrescribe (`copia-protegida`) y esta pestaña muestra el fallo.
- Con el reloj atrasado se aplica la limitación de arranque de R-23: hay que corregir la fecha y recargar.

**Criterios:**

- **CA-12** sigue **parcialmente verificado**. Una migración válida conserva los ids (MG2), y una copia inválida no se restaura parcialmente al arrancar. Falta la restauración de copias (importación) y sus pruebas integrales.
- **CA-10** sigue parcialmente verificado. CA-14 y CA-16 siguen pendientes.

## 26. Copias de seguridad JSON: validación y restauración (Fase 4.4)

### 26.1 Diagnóstico previo

- **Lectura y validación:** `leerEstado` ya clasificaba un texto (JSON, versión, `validarV1`/`validarV2`) pero solo el de la clave propia. Se extrajo esa clasificación a `clasificarTexto` (sin cambiar su comportamiento), que ahora usan la lectura de la clave y la validación de un archivo. No hay una segunda lógica de validación ni de migración.
- **Escrituras:** `guardarEstado` solo escribe sobre una copia inexistente o v2 válida, y `guardarMigracion` solo sobre una v1 válida. Ninguna puede reemplazar una copia dañada o desconocida, así que hacía falta una **ruta de restauración propia**. Las dos anteriores no cambian.
- **Motor:** se crea leyendo el adaptador y guarda en memoria, por sesión, rechazos recordados (incluidos conflictos), rechazos pendientes de registro (R-16-1), reintentos de contacto (R-8), operaciones en espera por el reloj (R-23) y la última fecha compatible. **Ninguna de esas memorias es válida para otra copia**, así que una restauración no reutiliza el motor: crea uno nuevo.
- **Agenda y React:** un solo motor por agenda; la vista se suscribe con `useSyncExternalStore`. El panel guarda en memoria la vista abierta, los filtros (que pueden apuntar a una organización) y el estado de cada operación.
- **Permisos:** `PERFIL_POR_COMANDO` es la matriz de reglas comerciales y no se toca. Restaurar no es un comando de negocio ni genera eventos, así que su permiso vive aparte (`src/config/copias.ts`).
- **Borradores:** viven en los formularios abiertos (alta, edición, solicitudes, propuestas, decisiones). Ninguno está en el pizarrón (allí «Registrar contacto» es un botón sin datos), y las vistas del panel son excluyentes.

No se encontró ninguna incompatibilidad que exigiera ampliar el alcance.

### 26.2 Formatos admitidos y generación

- **Se admite:** v2 (formato vigente) y v1 válida, que se transforma con `migrarV1aV2` y se valida entera con `validarV2`. Cualquier otra versión es `formato-desconocido`.
- **La copia generada** (`generarCopia`, `src/lib/copias.ts`) es el estado **confirmado**, con exactamente las ocho claves del formato v2 y en orden estable: `schemaVersion`, `revision`, `organizaciones` (también las archivadas), `propuestas`, `solicitudes`, `eventos`, `comandosAplicados` y `antecedentesRechazados`. Los ids, versiones, importes y fechas no se transforman.
- **No incluye:** la clave de acceso, el perfil ni la sesión, borradores, memorias del motor ni contadores derivados. Si el objeto de origen tuviera otros campos, se descartan (RS8).
- **Nombre:** `agenda-comuna-copia-AAAA-MM-DD-HHMMSS.json` (fecha de Montevideo, hora UTC del instante de generación).
- **Descarga:** Blob y enlace temporal (`src/lib/descarga.ts`). No escribe en `localStorage` ni cambia el estado (RS3).
- Si hay rechazos sin registrar u operaciones esperando reintento, se avisa de que la copia solo tiene los datos confirmados.

### 26.3 Permisos (locales de demostración)

| Perfil | Obtener copia | Restaurar |
|---|---|---|
| Operación | Sí | Sí, con confirmación explícita |
| Revisor | Sí | No (aprobar solicitudes no da este permiso) |
| Auditor | Sí (solo lectura) | No |

La agenda comprueba el permiso en `prepararRestauracion` y otra vez en `restaurar`, con el actor sintético de la sesión. No basta con ocultar los botones: invocar la ejecución directamente con otro actor devuelve `sin-permiso` sin escrituras (RS38, RS39). Son permisos de demostración, no seguridad real: cualquiera puede elegir cualquier perfil y los datos viven en el navegador.

### 26.4 Validación previa, confirmación y escritura atómica

| Paso | Dónde | Escrituras |
|---|---|---|
| 1. Permiso del perfil | `agenda.prepararRestauracion` | 0 |
| 2. Leer el archivo elegido (máx. 5 MB) | interfaz (`FileReader`) | 0 |
| 3. Validar la copia original | `analizarCopia` → `clasificarTexto` → `validarV1`/`validarV2` | 0 |
| 4. Migrar en memoria si es v1 | `migrarV1aV2` | 0 |
| 5. Validar íntegra la candidata | `validarV2`; la candidata se congela | 0 |
| 6. Resumen | interfaz | 0 |
| 7. Confirmación explícita | casilla obligatoria + botón; `restaurar(…, { confirmada: true })` | 0 |
| 8. Volver a comprobar condiciones | permiso, fase, pendientes | 0 |
| 9. Volver a validar la candidata | `validarV2` con la fecha de **ahora** | 0 |
| 10. Una única escritura | `adaptador.restaurar` → `guardarRestauracion` | 1 |
| 11. Confirmar solo si se guardó | agenda | — |
| 12. Sustituir el motor | motor nuevo leído de la copia guardada | 0 |
| 13. Actualizar las vistas | nueva `generacion`: el panel se vuelve a montar | 0 |

`guardarRestauracion` vuelve a leer la clave y exige que contenga **exactamente** el texto que tenía al revisar la copia (`textoEsperado`; `null` si no existía). Si otra pestaña u otra operación la cambió, no escribe (`datos-cambiaron`, RS26). Después vuelve a validar la candidata y hace un solo `setItem` sobre `agenda-comuna:estado`. Puede reemplazar cualquier copia (válida, dañada, desconocida o v1) porque es la vía de recuperación autorizada. No usa `clear()`, no crea claves de respaldo y no toca otras claves (RS29).

Una copia inválida se rechaza **entera**: no se descartan registros defectuosos ni se restaura parcialmente. El mensaje explica el motivo (JSON truncado, versión desconocida, ids repetidos, referencias inexistentes, fechas, historial o comandos incoherentes, campos obligatorios…) y aclara que no se cambió nada.

### 26.5 Sustitución del motor y del estado

Tras el guardado correcto, **antes de crear nada**, la agenda quita la suscripción al motor anterior y lo **retira** (`motor.retirar()`): deja de notificar y cualquier ejecución posterior devuelve `no-disponible` sin leer ni escribir (RS31, AR6). Lo guardado ya no es su copia, así que no puede volver a sobrescribirla.

Después crea un **motor nuevo** con el mismo adaptador y reloj, dentro de un `try/catch`. Lo acepta **solo** si la lectura es `valida` y su estado coincide íntegramente (`iguales`) con la candidata restaurada. No acepta una lectura inexistente (que daría un estado vacío provisional), inválida, de versión desconocida ni de otra copia (§26.10). El motor nuevo empieza sin memorias de sesión: rechazos y conflictos recordados, R-8, R-23 y fecha compatible (la de hoy). La fase pasa a `lista` con `origen: "restaurado"` y una `generacion` nueva:

- el panel se vuelve a montar (`key`), sin vistas, filtros ni estados de operación que apunten a registros de la copia anterior;
- un aviso (`role="status"`, con el foco) informa del éxito con las cantidades restauradas.

**Idempotencia.** Los comandos **incluidos** en la copia restaurada (`comandosAplicados`) conservan su idempotencia: reenviarlos devuelve `repetido` sin escribir (RS33). Los comandos aplicados **después** de generar esa copia no están en ella y **no** conservan esa garantía: tras restaurar una copia antigua, el motor no los conoce y, si se reenvían con el mismo id, se evalúan y pueden aplicarse otra vez. Un comando recordado como conflicto en la sesión anterior se evalúa de nuevo contra la copia restaurada (RS32).

### 26.6 Información pendiente

- **Bloquea la restauración:**
  - rechazos definitivos cuyo registro técnico sigue pendiente (R-16-1);
  - operaciones guardadas para reintentar en el motor (R-8 tras un fallo de guardado, R-23 en espera por el reloj);
  - desde la corrección de O-1, las **operaciones de la interfaz cuyo guardado falló** y que todavía se pueden reintentar (§26.10).

  `pendientesDeRestauracion()` cuenta cada operación **una sola vez** (unión de `motor.idsEnEspera()` y del registro de la interfaz).
- La interfaz explica qué hay pendiente y no muestra el botón de restaurar. La agenda vuelve a comprobarlo al ejecutar (`bloqueada`, sin escrituras), también si se la invoca directamente. Se resuelve completando la operación (el rechazo se registra con la siguiente escritura correcta; el contacto, la operación en espera o el formulario se reintentan) o **descartándola expresamente**. No hay escrituras automáticas para resolverlo (RS41, RS42, RS44, OS·a, OS8).
- **Borradores:** viven en los formularios abiertos y **no se persisten**. El pizarrón **sí** tiene formularios con datos escritos: el del Revisor muestra «Solicitudes por revisar», con la decisión y su motivo, y el de Operación tiene «Registrar contacto» en «Sin contacto». Desde la corrección de O-1, salir de una pantalla o de un panel con una operación cuyo guardado falló pide confirmación (§26.10). Un borrador que nunca se intentó guardar no se protege: no es una operación pendiente, y salir lo descarta como siempre.
- **Cerrar o recargar la pestaña** puede perder información que nunca se guardó (borradores y operaciones con guardado fallido). Solo los rechazos pendientes de R-16 activan el aviso del navegador (`beforeunload`, Fase 4.2).

### 26.7 Recuperación ante fallos y desde un estado no utilizable

- **Fallo del guardado:** se conservan la copia anterior, el motor anterior (sigue operando, RS23) y la candidata validada (RS24). No se muestra éxito. «Probar de nuevo» vuelve a ejecutar los pasos 8 a 13, incluida la comprobación de la copia guardada y la nueva validación (RS25).
- **Copia local inválida, desconocida o v1 no migrable:** la pantalla de arranque mantiene su aviso. Para Operación ofrece además «Restaurar una copia»; para los demás perfiles indica que hay que entrar como Operación. No se crea motor sobre la copia dañada, no se carga la semilla y la copia dañada solo se reemplaza cuando la válida se guarda bien (RS27, RS28). Antes del acceso local no hay restauración ni escrituras (RS43). No se amplía a la recuperación automática del reloj: una candidata con fechas posteriores a la fecha del dispositivo se rechaza (`fecha-invalida`).

### 26.8 Interfaz

Botón «Copias de seguridad» en «Resumen general» → vista con dos hojas:

- **Obtener una copia:** botón «Descargar copia JSON» y confirmación con el nombre del archivo.
- **Restaurar una copia:** selección de archivo, resultado de la validación, resumen y advertencia de sustitución, casilla de confirmación, «Restaurar esta copia», «Cancelar», fallo con «Probar de nuevo».

El resumen muestra la versión de origen y la que se restaura, las cantidades de organizaciones (y archivadas), propuestas, solicitudes, movimientos del historial, comandos aplicados y rechazos registrados, la revisión global y los datos actuales.

El foco va siempre al resultado de cada paso; al cancelar vuelve a la selección de archivo y si falta la confirmación, a la casilla. Todo se usa con teclado y en 360 px, con el sistema visual existente y en español rioplatense.

### 26.9 Pruebas y controles

**Pruebas:** RS1–RS45 (`tests/restauracion.test.tsx`). Fixtures sintéticas aisladas:

- `copiaRica()`: la semilla más operaciones reales del motor en memoria (edición, cambio de nombre, archivo y un rechazo registrado);
- una v1 con organización archivada y propuesta con decisión;
- la copia vacía.

Un envoltorio transparente de `crearMotor` permite comprobar que el motor anterior queda desconectado. Las 705 pruebas anteriores se conservan sin cambios.

**Controles.** Cada protección se eliminó a propósito y hizo fallar al menos una prueba:

| Protección eliminada | Pruebas que fallan |
|---|---|
| Permiso en la ejecución | RS38, RS39 |
| Permiso en la preparación | RS38, RS39 |
| Bloqueo por pendientes | RS41, RS42, RS44 |
| Nueva validación antes de escribir | RS26 |
| Comprobación del texto guardado (otra pestaña) | RS26 |
| Confirmación obligatoria (agenda) | RS21 |
| Motor nuevo (reutilizar el anterior) | RS31–RS34, RS44 |
| Migración de una v1 | RS10, RS40 |
| Rechazo íntegro de copias inválidas | RS13–RS18, RS45 |
| Exportar solo los campos persistidos | RS8 |
| Volver a montar el panel | RS30 |
| Casilla obligatoria (interfaz) | RS21 |
| Recuperación desde una copia dañada | RS27, RS28 |
| Candidata congelada | RS24 |
| No confirmar si falla el guardado | RS23–RS26 |
| Quitar la suscripción del motor anterior | RS31 |
| Ocultar «Restaurar» con pendientes | RS41 |

La validación de la candidata en la agenda (paso 9) y en `guardarRestauracion` es redundante a propósito: si se quitan las dos a la vez, nada la sustituye; si se quita una, la otra rechaza la escritura.

Las correcciones de O-1 y O-2 tienen sus propios controles en §26.10. RS31 se reforzó: antes solo comprobaba que el motor anterior no cambiara la vista; ahora exige que no ejecute ni escriba. RS41, EC21, HM30 y PU27 confirman «Salir sin guardar» donde navegan tras un guardado fallido.

### 26.10 Correcciones finales O-1 y O-2

**O-2 · Escritura correcta y activación fallida.** Hay que distinguir dos casos:

- **A. Fallo antes de guardar:** no se escribió nada; la copia y el motor anteriores siguen intactos y operativos. El mensaje es el de siempre: «Los datos anteriores siguen como estaban» (RS23, AR19).
- **B. Se guardó, pero no se pudo abrir:** la copia restaurada **ya está persistida**. El motor anterior está retirado y la agenda queda sin motor operativo. `restaurar` devuelve `guardada-sin-activar` y la fase pasa a `restauracion-sin-activar`. Entonces:
  - ningún comando se ejecuta y no se ofrece restaurar otra vez;
  - no se repite la escritura, no se revierte y no se carga la semilla;
  - el mensaje no afirma que los datos anteriores sigan intactos: «Guardamos la copia restaurada, pero no pudimos abrir la agenda con ella. Probá de nuevo o recargá la página. No hace falta volver a restaurar.»;
  - **«Probar de nuevo»** solo **lee**: crea un motor y lo acepta únicamente si la copia es válida y coincide con la candidata restaurada, que se conserva mientras dure la fase. No pasa por la inicialización, que podría sembrar. Si vuelve a fallar, mantiene la fase e informa del intento («No escribimos nada»).
  - **Al recargar**, la copia persistida se abre por el arranque normal.

  No se garantiza que otra pestaña no haya cambiado el almacenamiento después (R-4). En ese caso «Probar de nuevo» no abre esa otra copia, y al recargar se abre lo que haya.

**O-1 · Operaciones con guardado fallido.**

- `useOperacion` anota en la agenda, **solo en memoria**, cada operación cuyo guardado falló (`fallo-persistencia`) o que espera por el reloj (`reloj-incompatible`). Anota su id, su ámbito (la sección de la pantalla) y cómo descartarla en pantalla. El comando, su id y el borrador siguen en el componente.
- **Se libera** al aplicarse, al terminar de forma definitiva (rechazo o conflicto), al sustituirla por otra con datos distintos o con un descarte **confirmado**, que también olvida su R-8/R-23 (`motor.abandonar`).
- **No se libera** al desmontar el componente: la operación queda anotada fuera de pantalla. No hay claves nuevas, borradores persistidos ni eventos por anotar o liberar.
- **Confirmación antes de abandonar** (`ProteccionSalida`). Las acciones que desmontan una operación así preguntan: «Hay cambios que no pudimos guardar. Si salís ahora, vas a perderlos. ¿Querés salir sin guardar?».
  - Qué pregunta:
    - todas las navegaciones del panel: Volver, Volver al pizarrón, abrir una ficha, Editar datos, Nueva organización, Historial (también el de la ficha), Archivadas y Copias de seguridad;
    - «Cerrar sesión», que es también la forma de cambiar de perfil;
    - el «Cancelar» y la tecla Escape de cada formulario;
    - abrir otro panel en la misma sección (propuestas, solicitudes y la revisión del pizarrón).
  - Una sección no pregunta por otra.
  - «Seguir editando» (la opción con el foco por defecto) no cambia nada: borrador, comando, id y reintento intactos, cero escrituras, y el foco vuelve a donde estaba.
  - «Salir sin guardar» descarta solo esas operaciones y continúa, sin escrituras, eventos ni antecedentes.
  - Los rechazos pendientes de R-16 no se descartan nunca por esta vía.
- **Sin bloqueos permanentes.** Si una operación quedó fuera de pantalla (por ejemplo, al archivar la organización con otro panel de la ficha abierto), «Copias de seguridad» ofrece «Descartar lo que ya no está en pantalla», con la misma confirmación (OS9).

**Pruebas:** AR1–AR19 (O-2) y 25 de O-1:

- en cada uno de los cinco escenarios del diagnóstico (alta, edición, cambio de etapa, propuesta y decisión del Revisor):
  - OS·a: fallo, borrador e id conservados, pendiente contado y restauración directa bloqueada;
  - OS·b: confirmación, «Seguir editando» sin pérdida y reintento con un solo efecto;
  - OS·c: descarte sin escrituras y liberación;
- OS1–OS10: cierre de sesión, Copias desde el pizarrón del Revisor, Historial y Archivadas, otras salidas y Escape, secciones independientes, doble contabilización, R-23, R-16, huérfanas y permisos.

**Controles de mutación.** Cada protección se eliminó a propósito y hizo fallar al menos una prueba:

| Protección eliminada | Pruebas que fallan |
|---|---|
| Retirar el motor anterior | AR6, RS31 |
| No aceptar una lectura inexistente | AR4, AR10, AR12 |
| No aceptar una copia distinta | AR5, AR12, AR16 |
| No repetir la escritura al reintentar | AR9, AR10, AR15, AR16 |
| Reintentar sin pasar por la inicialización | AR9–AR11, AR15, AR16, AR18 |
| Informar éxito solo con motor activo | AR1–AR7, AR9, AR10, AR12–AR16, AR18 |
| «Probar de nuevo» en la recuperación | AR13, AR15, AR16 |
| Motor retirado que no ejecuta | AR6, RS31 |
| Bloqueo por pendientes ordinarios | OS·a, OS6, OS8, OS9 |
| Confirmación antes de descartar | OS·b, OS·c, OS1–OS5, OS7–OS9, RS41 |
| Liberar la operación descartada | OS·c, OS1–OS3, OS7–OS9 |
| No tratar el desmontaje como descarte | OS9 |
| Liberar tras aplicarse | OS·b |
| Protección de «Cerrar sesión» | OS1 |
| Protección de la navegación del panel | OS·b, OS·c, OS2–OS4, OS7, OS8, RS41 |
| Protección del «Cancelar» de cada formulario | OS·b, OS·c, OS4 |
| Ámbitos (una sección no pregunta por otra) | OS5 |
| Olvidar R-8/R-23 al descartar | OS3, OS7 |
| Contar una sola vez | OS3, OS6, OS7, RS41 |
| Proteger también la espera por el reloj | OS7 |

**Siguen documentados** R-4 (varias pestañas), R-16e, CV16 y las limitaciones de R-23 (arranque con el reloj atrasado: corregir la fecha y recargar).

### 26.11 Riesgos residuales y limitaciones de localStorage

- **Una sola copia y sin deshacer:** no se permiten claves de respaldo, así que restaurar reemplaza los datos sin posibilidad de volver atrás salvo con otro archivo. La interfaz recomienda descargar una copia antes.
- **Tamaño:** `localStorage` admite unos 5 MB por sitio (según el navegador). Un archivo mayor se rechaza sin leerlo; una copia válida que no quepa da `fallo-guardado` y lo anterior queda intacto.
- **Varias pestañas (R-4):** sin sincronización. La restauración no sobrescribe si la copia cambió desde la revisión, pero otra pestaña abierta sigue con su motor y su estado en memoria hasta recargar. Si guarda después, `guardarEstado` sobrescribe la copia restaurada con su propio estado, que es válido. Se mitiga recargando las demás pestañas; la sincronización entre pestañas está fuera del alcance.
- **Copias v1:** se restauran con el historial vacío, como en la migración.
- **Reloj:** una copia con fechas posteriores a la del dispositivo se rechaza; no hay recuperación automática (R-23).
- **Privacidad:** el archivo descargado contiene todos los datos de la agenda en texto plano; protegerlo es responsabilidad de quien lo guarda.
- **Información nunca guardada:** los borradores no se persisten. Cerrar o recargar la pestaña pierde los borradores y las operaciones con guardado fallido, sin aviso salvo los rechazos de R-16 (O-1).
- **Restauración guardada sin abrir (O-2):** la recuperación no repite la escritura ni revierte. Si otra pestaña cambia la clave mientras tanto (R-4), «Probar de nuevo» no abre esa otra copia, y la recarga abre lo que haya; si la clave desapareció, la recarga parte de cero con la semilla, como cualquier arranque.

### 26.12 Criterios

- **CA-12:** con esta fase queda **cubierto por pruebas**:
  - un fallo real del adaptador conserva el estado (RS23) y la candidata (RS24);
  - la migración válida preserva los ids, al arrancar (MG2) y al restaurar (RS10, RS40);
  - una copia inválida no se restaura parcialmente, ni al arrancar ni desde un archivo (RS11–RS18, RS45);
  - una restauración guardada que no se pudo abrir no se repite, no se revierte ni siembra (AR1–AR19);
  - un guardado fallido conserva el borrador hasta un descarte confirmado (OS·a–OS·c).

  Sigue figurando como **parcialmente verificado** hasta la validación integral de la Fase 4.5.
- **CA-10** sigue parcialmente verificado. **CA-14** y **CA-16** siguen pendientes.

## 27. Validación adversa integral de la Fase 4 (Fase 4.5)

Las fases 4.1–4.4 se validaron juntas. Se reutilizaron las 794 pruebas existentes y solo se añadieron las cadenas entre funcionalidades que ninguna prueba recorría entera (IF1–IF3, `tests/integracionFase4.test.ts`). No se repitieron controles de mutación ni capturas: siguen valiendo los de §23–§26. **No se encontró ningún defecto**; no se modificó la implementación.

### 27.1 Matriz de comprobaciones

| # | Comprobación | Pruebas existentes | Cadena nueva |
|---|---|---|---|
| 1 | Doble envío: mismo resultado, un efecto | Motor (idempotencia, D-8), RS33 | IF1 (también tras migrar y tras restaurar) |
| 2 | Mismo id con otros datos: rechazo sin escrituras | Motor (`id-reutilizado`), R-8 (RR) | IF1 |
| 3 | Revisión desactualizada: conflicto, cero escrituras, borrador conservado | CV1–CV18 (borrador en la interfaz) | IF1 |
| 4 | Fallo real: estado intacto, reintento con el mismo id | RC/RP, OS·a–OS·c, RS23, AR19 | IF1 |
| 5 | Migración v1 → v2: ids, cantidades, referencias | MG1–MG35 | IF1, IF2 |
| 6 | Restauración válida: confirmación, una escritura, motor nuevo | RS9, RS21, RS22, RS31, AR1–AR19 | IF1 |
| 7 | Restauración inválida: rechazo íntegro, sin escrituras ni semilla | RS11–RS19, RS28, RS45 | IF2 (sobre una copia migrada) |
| 8 | R-8, R-16, R-23, migración y restauración juntos | RS44, RL/RR, RP, MG35 | IF1 (cadena completa) |
| 9 | Pendientes y permisos de los tres perfiles | OS1–OS10, RS37–RS42 | IF3 |
| 10 | Recarga, integridad histórica, clave única | RS29, RS35, AR17, MG26, MG33 | IF1 (revisiones ordenadas, ids únicos, `validarV2`) |

**IF1** recorre una cadena completa:
1. Parte de una copia v1, que se migra al entrar con una sola escritura.
2. Prueba el doble envío, el id reutilizado, el conflicto y un requisito inválido.
3. Provoca un fallo real con reintento (R-8), un rechazo cuyo registro falla y viaja en la siguiente escritura (R-16-1) y una operación en espera por el reloj que después se aplica (R-23).
4. Saca una copia, hace una operación posterior y restaura la copia.
5. Reenvía comandos de antes y de después de la copia, y recarga.

**IF2** intenta restaurar cuatro copias inválidas sobre datos migrados y después restaura la propia v1. **IF3** comprueba que una operación R-8 y un formulario con guardado fallido bloquean la restauración y se cuentan por separado, que Revisor y Auditor no tienen permiso y que el bloqueo se levanta con un descarte expreso.

### 27.2 Estado de negocio y registros técnicos

- Un **conflicto de versión** no escribe nada (Fase 4.1).
- Un **rechazo definitivo** (regla, permiso o datos) deja intactos el estado de negocio (organizaciones, propuestas, solicitudes y eventos) y la revisión global. Solo añade su **registro técnico** en `antecedentesRechazados`, con una escritura (D-9, IF1).
- Un **fallo de persistencia** no deja nada: ni efecto ni registro.

### 27.3 Criterios CA-10, CA-11 y CA-12

| Criterio | Estado en la rama | Evidencia | Qué impide o limita la demostración |
|---|---|---|---|
| **CA-10** · Mismo id y datos: un efecto y el mismo resultado; otros datos: rechazo sin escrituras | **Parcialmente verificado** | Comandos aplicados, en sesión y tras recargar, migrar o restaurar la copia que los incluye (D-8, RS33, IF1). Id reutilizado sin escrituras | (1) Un conflicto no se persiste y tras recargar se vuelve a evaluar (CV16). (2) Un rechazo cuyo registro técnico nunca llegó a guardarse se vuelve a evaluar tras recargar (R-16 residual, R-16e; R-16-2 no autorizada). (3) Al restaurar una copia antigua, los comandos posteriores a esa copia no conservan la idempotencia (§26.5, IF1). (4) Varias pestañas (R-4) |
| **CA-11** · Revisión desactualizada o requisito inválido: estado confirmado íntegro y condición visible | **Verificado respecto a los conflictos** (sin escrituras). Ver Fase 4.6, §28 | Conflictos: cero escrituras, estado y borrador intactos, aviso visible (CV1–CV18). Requisitos inválidos: estado de negocio y revisión intactos, condición visible (§27.2, IF1) | El registro técnico del rechazo (D-9) **modifica la copia guardada** sin alterar los datos de negocio. Considerarlo conforme depende de la lectura de «estado confirmado»: no se presenta como conformidad inequívoca |
| **CA-12** · Fallo real conserva estado y borrador; la migración preserva ids; una copia inválida no restaura parcialmente | **Verificado** (integrado en `main` en la Fase 4.6) | Estado: RC, RS23, AR19, IF1. Borrador: OS·a–OS·c (hasta un descarte confirmado). Ids: MG, RS10, IF1, IF2. Sin restauración parcial: MG19–MG24, RS11–RS19, RS45, IF2 | Alcance: el borrador se conserva en la sesión; los borradores no se persisten, así que cerrar o recargar la pestaña los pierde (no es un fallo del adaptador) |

Siguen pendientes CA-14 (resúmenes y exportaciones, Fase 5) y CA-16 (entrega). La Fase 4 aún no está integrada en `main`.

### 27.4 Limitaciones residuales

Siguen vigentes, sin cambios:

- R-4: sin sincronización entre pestañas;
- R-16 residual y R-16e;
- CV16;
- R-23: arrancar con el reloj atrasado exige corregir la fecha y recargar;
- la pérdida de borradores y de operaciones con guardado fallido al cerrar o recargar la pestaña;
- restaurar no se puede deshacer sin otra copia;
- el límite de unos 5 MB de `localStorage`.

## 28. Integración y cierre de la Fase 4 (Fase 4.6)

La cadena 4.1–4.5 (de `6f8eb03` a `f6ff81a`, más este commit documental) se integra en `main` por fast-forward, sin cambios de implementación ni de pruebas (797). Se conservan todas las ramas anteriores.

| Criterio | Estado final de la Fase 4 |
|---|---|
| CA-10 | **Parcialmente verificado.** Limitaciones: CV16, R-16 residual y R-16e, comandos posteriores a una copia restaurada, R-4 (§27.3) |
| CA-11 | **Verificado respecto a los conflictos de versión** (sin escrituras). Ante un requisito inválido, los datos de negocio y la revisión global quedan intactos, pero el registro técnico del rechazo modifica la copia guardada (D-9). Esta interpretación **no** se presenta como conformidad inequívoca |
| CA-12 | **Verificado**, con la integración en `main` y CI correctos: estado y borrador conservados ante un fallo real, ids preservados por la migración y ninguna restauración parcial (§27.3) |
| CA-14, CA-16 | Pendientes (Fase 5 y entrega) |

Las limitaciones residuales son las de §27.4.

## 29. Motor de conciliación (Fase 5.1)

`src/lib/conciliacion.ts` · `conciliar(estado, { hoy, filtros?, filtrosArchivadas?, mostrados? })` es lógica pura, independiente de React. No lee ni escribe almacenamiento, no modifica el estado (CN12) y no persiste contadores: todo se recalcula en cada llamada. **CA-14 sigue pendiente** hasta tener el panel y la exportación CSV (Fase 5.2 y siguientes).

### 29.1 Registros fuente y reconstrucción

**Fuentes:** `organizaciones`, `propuestas`, `solicitudes` y `eventos`. Cada evento guarda la instantánea completa del registro antes y después (`estadoAnterior`/`estadoNuevo`). Los `antecedentesRechazados` no se usan, porque no son estado de negocio (§27.2).

Por cada registro, sus eventos ordenados por versión deben formar una cadena continua: cada `versionAnterior` y cada `estadoAnterior` coinciden con el evento previo. Además, el último `estadoNuevo` debe ser **igual** al registro guardado. Según lo que se pueda comprobar, el registro queda:

| Reconstrucción | Cuándo | Qué se puede afirmar |
|---|---|---|
| `verificada` | El historial empieza en la creación (versión 0) | El registro se reconstruye entero desde su origen (CN2) |
| `parcial` | Hay historial, pero empieza en una versión posterior: base sintética de la semilla editada después | Solo es verificable desde el primer evento |
| `sin-historial` | Ningún evento: registros iniciales de la semilla (revisión 0) o copias migradas desde v1 | Se toma tal cual y se informa como **no reconstruible**; no se inventan eventos (CN1, CN9) |

`verificable` vale `completa` solo si todos los registros quedan `verificada`; si no, vale `parcial` y `noReconstruibles` los enumera. La semilla y las copias migradas son `parcial` por diseño.

### 29.2 Totales reconstruidos y comparación

Los totales se calculan de forma independiente sobre los registros reconstruidos, aplicando las reglas vigentes:

- activas, archivadas (fuera de los contadores activos) y activas por etapa;
- «Sin contacto» con `estadoContacto` (límites por etapa; nunca para archivadas);
- solicitudes por revisar;
- propuestas y solicitudes por ficha;
- activas y archivadas que coinciden con el filtro vigente (texto, etapa y tipo, con la misma normalización), también por etapa.

Después se comparan con las consultas que alimentan las pantallas (`conteoPorEtapa`, `organizacionesArchivadas`, `cantidadSinContacto`, `solicitudesPendientes`, `filtrarOrganizaciones`, `propuestasDeOrganizacion`, `solicitudesDeOrganizacion`) y, si se informan, con los valores realmente mostrados (`mostrados`).

### 29.3 Diferencias detectables

Cada diferencia se detalla con su ámbito, clave, valor esperado, valor obtenido y una explicación:

- **historial:**
  - un registro que no coincide con su último evento, con los campos que difieren (CN3);
  - un historial cortado (CN4);
  - un evento que apunta a un registro inexistente (CN4).
- **resumen / filtro / ficha:** una consulta que da otro valor que la reconstrucción, por ejemplo al cambiar un registro sin su evento (CN3) o al cambiar a qué organización pertenece una propuesta (CN11).
- **mostrado:**
  - un valor distinto;
  - un valor ausente (`null`), que **no** se da por 0;
  - un 0 mostrado donde corresponde «Sin datos»;
  - una ficha de una organización inexistente (CN10).

`concilia` vale `true` solo si no hay ninguna diferencia.

### 29.4 Indicadores sin denominador

No se añaden indicadores comerciales nuevos. El único indicador con denominador derivado de las reglas existentes es «Sin contacto» por etapa dentro del filtro vigente. Su resultado es «Sin datos» (`textoIndicador`), con el motivo, cuando la etapa no tiene límite de días (Finalizado, En pausa) o cuando no hay organizaciones activas de esa etapa con el filtro vigente. Un 0 aplicable sí se muestra como 0 (CN7, CN8).

### 29.5 Limitaciones

- Un registro **sin historial** no se puede contrastar con nada: si alguien lo cambiara fuera del motor, la conciliación no podría detectarlo; solo lo informa como no reconstruible. Lo mismo vale para la parte anterior al primer evento de un registro `parcial`.
- Una copia válida que se haya guardado (`validarV2`) ya impide incoherencias del historial. La conciliación sirve sobre todo para contrastar los resúmenes y lo que se muestra, y para detallar el problema si llegara un estado incoherente.
- La conciliación de la exportación CSV y el panel de conciliación quedan para las fases siguientes.

## 30. Panel de conciliación (Fase 5.2)

«Resumen general» → **«Conciliación»** abre una vista de **solo consulta** para Operación, Revisor y Auditor. Se llega por la navegación protegida del panel: si hay una operación con guardado fallido, primero pide confirmar (PC8). No escribe ni genera eventos (PC1, PC9). **CA-14 sigue pendiente** hasta tener la exportación CSV.

**Dos lados independientes.**
- `conciliar()` reconstruye los totales desde los registros y su historial (§29).
- `valoresDeLasVistas()` (`src/lib/valoresVistas.ts`) obtiene lo que muestra cada vista con **las mismas consultas que usa esa vista**: el resumen general, el pizarrón (resultados filtrados, «Sin contacto» y «Solicitudes por revisar»), las archivadas filtradas y las fichas.

Todos sus campos son obligatorios, y `aMostrados()` los pasa siempre: un valor ausente llega como `null` y la conciliación lo informa como diferencia, nunca lo omite (PC5). El único campo opcional del motor que no se pasa es «Sin contacto» por etapa, porque ninguna vista lo muestra.

**Contenido de la pantalla.**
- La fecha de referencia, la revisión y los filtros vigentes del pizarrón y de archivadas.
- El resultado (ver tabla).
- Una tabla de **totales generales**: activas, activas por etapa, archivadas, Sin contacto y solicitudes por revisar.
- Una tabla **con los filtros vigentes**: activas que coinciden, también por etapa, y archivadas que coinciden.

Las dos tablas tienen columnas «Cálculo» y «Pantalla» y marcan cada fila con ✓ o «✗ Difiere».

- **«Sin contacto» por etapa dentro del filtro:** un número, incluido un 0 válido, o «Sin datos» con su motivo (PC6, PC7).
- **Las diferencias:** ámbito, registro, explicación, valor esperado y valor obtenido.
- **La cobertura histórica por registro:** cuántos tienen historial completo, parcial o ninguno, la lista nominal de los no reconstruibles y un desplegable con todos los registros.

| Resultado | Cuándo | Presentación |
|---|---|---|
| Diferencias detectadas | Hay al menos una diferencia, **aunque la cobertura sea completa** | `role="alert"`; nunca se muestra como satisfactorio (PC4) |
| Sin diferencias · cobertura completa | Sin diferencias y todos los registros reconstruidos desde su creación | `role="status"` (PC3) |
| Sin diferencias · cobertura parcial | Sin diferencias, pero hay registros sin historial o con historial parcial (la semilla y las copias migradas) | `role="status"`, con la cantidad de registros no reconstruibles (PC2) |

**Actualización.** Se recalcula al cambiar los datos confirmados, los filtros o la fecha de referencia, que es el «hoy» compartido de la Fase 3.4 (PC7).

**Interfaz.** Mantiene el sistema visual:
- ladrillo sigue reservado a «Sin contacto», así que las diferencias usan mostaza con borde reforzado y el texto «✗ Difiere»;
- funciona con teclado: el foco va al título al abrir y vuelve al botón al salir;
- a 360 px no hay desplazamiento horizontal.

Validado en Chromium a 1280 y 360 px con los tres perfiles, sin errores de consola ni escrituras.

**Limitaciones.**
- Con datos válidos guardados, la interfaz no puede producir diferencias: la vista de «diferencias detectadas» solo aparece con un estado incoherente, y se prueba renderizando el panel con ese estado (PC4).
- No compara la exportación CSV, que todavía no existe.
- La advertencia de sustitución de «Copias de seguridad» (Fase 4.4) usa el color ladrillo, que está reservado a «Sin contacto». Está identificada y no se ha corregido porque queda fuera del alcance de esta fase.

## 31. Exportación CSV (Fase 5.3)

**«Descargar CSV de lo que ves»** está debajo de los filtros del pizarrón (activas) y de la vista de archivadas. Lo pueden usar los tres perfiles y es de solo lectura. Exporta **exactamente** lo que muestra la vista: `filtrarOrganizaciones` con la búsqueda, la etapa y el tipo vigentes y el alcance, activas o archivadas, en el mismo orden. Descarga un Blob sin escribir en `localStorage` ni generar eventos (EX5, EX6). El nombre es `agenda-comuna-<activas|archivadas>-AAAA-MM-DD-HHMMSS.csv`. **CA-14 sigue pendiente** hasta la validación integral de la Fase 5.4.

### 31.1 Formato

- **Codificación:** UTF-8 con BOM, para que las hojas de cálculo respeten tildes y «ñ». Separador «;», fin de línea CRLF.
- **Comillas (RFC 4180):** van entre comillas las celdas con «;», comillas, saltos de línea o espacios en los extremos, y las comillas internas se duplican (EX3).
- **Columnas:** las del modelo (`ExportacionCsv`), con encabezados en español: Identificador, Nombre, Tipo de organización, Localidad, Rol de contacto, Área de trabajo, Etapa y Último contacto (DD/MM/AAAA). No se agregan indicadores.
- **Valores:** los nombres de los catálogos. Una localidad ausente queda vacía, nunca 0.
- **Protección contra fórmulas:** una celda que empieza con «=», «+», «-», «@», tabulador o retorno se exporta precedida de un apóstrofo, y la hoja de cálculo la trata como texto (EX3).
- **Filtro sin resultados:** el archivo tiene solo los encabezados y la interfaz lo dice expresamente (EX4, EX6).

### 31.2 Conciliación del CSV

`conciliarCsv` vuelve a leer el texto exportado y lo compara **fila a fila, por identificador**, con los registros fuente. Para elegir esos registros usa un criterio independiente: `coincide` de la conciliación, no `filtrarOrganizaciones`. Detecta:

- encabezados distintos;
- diferencias de **cantidad**;
- problemas de **identidad**: filas faltantes, sobrantes (de fuera del filtro) o duplicadas, incluso cuando la cantidad coincide;
- diferencias de **contenido**, celda por celda, con la columna, el valor esperado y el obtenido (EX2).

La interfaz concilia cada descarga y muestra «Las filas y los valores coinciden con los registros» o, si no coinciden, una alerta con cada diferencia. Nunca se da por buena una diferencia.

### 31.3 Observación de la Fase 5.2

`aMostrados()` no pasaba `resultadosActivasPorEtapa`, y el motor tampoco aceptaba ese campo. La fila se marcaba «Difiere» en la tabla, pero esa diferencia o un valor ausente **no** entraba en `concilia` ni en la lista de diferencias. La corrección mínima tiene dos partes:

- `ValoresMostrados.resultadosActivasPorEtapa`: el motor compara cada etapa (`resultados-etapa:<etapa>`);
- `aMostrados` lo traslada siempre: un valor ausente llega como `null` y se informa como diferencia (EX7).

### 31.4 Limitaciones e incidencias para la revisión final

- Se eligió «;» como separador por la configuración regional habitual en español. Una hoja de cálculo configurada con «,» puede necesitar indicar el separador al importar.
- El apóstrofo de protección queda visible en la celda; es el método habitual para que no se ejecute una fórmula.
- La conciliación de la interfaz compara el texto que se acaba de generar. Lo que pase con el archivo después de descargarlo (ediciones, otra codificación) queda fuera del control de la app; `conciliarCsv` se puede aplicar a cualquier texto CSV.
- **Incidencia visual (resuelta en la Fase 5.4):** la advertencia de sustitución de «Copias de seguridad» usaba el color ladrillo; ahora usa mostaza con borde reforzado (§32.1).

## 32. Validación integral, integración y cierre de la Fase 5 (Fase 5.4)

### 32.1 Correcciones

- **Estructura del CSV:** `conciliarCsv` informa como diferencia de `estructura` toda fila con una cantidad de columnas distinta del encabezado, sea de más o de menos, y una comilla sin cerrar (FZ1).
- **Fórmulas:** `protegerFormula` antepone un apóstrofo cuando el texto empieza con un carácter de control (tabulador, salto de línea, retorno u otro) o cuando su primer carácter visible, después de espacios o controles, es «=», «+», «-», «@» o una de sus variantes de ancho completo (FZ2). Un texto con guion intermedio, como «Cooperativa - Norte», no se altera.
- **Color:** la advertencia de sustitución de «Copias de seguridad» usa mostaza con borde reforzado. El ladrillo queda solo en «Sin contacto» (FZ3; comprobado también en Chromium).

### 32.2 CA-14 · Comprobaciones conjuntas

| Comprobación | Pruebas |
|---|---|
| Conciliación de registros, historial, fichas y resúmenes | CN1–CN6, CN11, PC2, PC4 |
| Correspondencia entre filtros, pantalla y CSV | EX1, EX5, FZ4 |
| Diferencias de cantidad, identidad, contenido y estructura | CN3, CN4, CN10, EX2, EX7, FZ1 |
| Cobertura histórica completa y parcial diferenciadas | CN1, CN2, CN9, PC2–PC4 |
| Indicadores sin denominador: «Sin datos», distinto de un 0 válido | CN7, CN8, PC6, PC7, FZ4 |
| Actualización tras operaciones confirmadas | PC7, FZ4 |
| Los tres perfiles | PC1, EX5, Chromium |
| Sin escrituras en consultas y exportaciones | CN12, PC9, EX5, EX6, FZ4 |
| Interfaz a 360 y 1280 px | Chromium (Fases 5.2, 5.3 y 5.4) |

Todas son satisfactorias: **CA-14 queda verificado**. FZ4 recorre la cadena completa en la app: filtro, panel, CSV, una operación confirmada, y de nuevo pantalla, panel y CSV actualizados y conciliados. Durante las consultas no hay ninguna escritura; la única es la de la propia operación.

### 32.3 Matriz final de los 16 criterios

| Criterio | Estado |
|---|---|
| CA-01 a CA-09, CA-13, CA-15 | Verificados (fases 1–3) |
| CA-10 | **Parcialmente verificado** (§27.3: CV16, R-16 residual y R-16e, comandos posteriores a una copia restaurada, R-4) |
| CA-11 | Verificado respecto a los conflictos (sin escrituras). Ante un requisito inválido, el registro técnico del rechazo modifica la copia guardada sin alterar los datos de negocio (D-9): **no se presenta como conformidad inequívoca** |
| CA-12 | Verificado (Fases 4.5 y 4.6) |
| CA-14 | **Verificado** (§32.2) |
| CA-16 | **Pendiente:** el README está completo (Fase 6.1.1); faltan el despliegue con una URL de vista previa que funcione y compartir el repositorio |

### 32.4 Limitaciones residuales

- Las de §27.4: R-4, R-16 residual, R-16e, CV16, el arranque con el reloj atrasado (R-23), la pérdida de borradores al cerrar la pestaña, que una restauración no se puede deshacer y el límite de unos 5 MB.
- La conciliación no puede contrastar registros sin historial ni la parte anterior al primer evento de un registro con historial parcial (§29.5).
- El CSV usa «;» como separador. El apóstrofo que neutraliza fórmulas queda visible, y la app no controla lo que pase con el archivo después de descargarlo (§31.4).

## 33. Aclaración de Kodarvia sobre permisos y validación final (Fase 6.1.1)

**Aclaración recibida, en resumen:** no hace falta un circuito asincrónico de solicitudes entre usuarios, porque la app funciona en local con perfiles de demo. El motor debe validar los permisos según el perfil activo. Si Operación intenta pasar una organización a Finalizado o hacer una corrección crítica, la acción se rechaza y requiere el perfil Revisor para confirmarla, dejando el registro en el historial de movimientos. La aclaración no define «corrección crítica» y no pide eliminar el circuito de solicitudes.

**Conclusión: B.** El circuito actual es compatible con la aclaración. Añade un paso que la aclaración no exige (Operación crea la solicitud antes de que el Revisor la confirme), pero no contradice ningún requisito. Además sostiene requisitos del briefing: CA-13 pide que una corrección autorizada cree un ajuste vinculado, y la separación entre creador y revisor es la de CA-15. No es asincrónico ni depende de otros usuarios ni servicios: la solicitud queda en el mismo navegador y la decide quien entra como Revisor. No requiere cambios.

| Comprobación | Código | Pruebas |
|---|---|---|
| Operación no puede pasar directamente a Finalizado | `validarEstructuraComando` («Finalizado requiere solicitud autorizada», `src/lib/validacion.ts`); `REGLAS_SOLICITUDES`: el cierre es la única vía (`src/motor/reglasSolicitudes.ts`) | S4, EC7 |
| Operación no puede confirmar una corrección crítica (ajuste de una organización finalizada) | `RECHAZO_FINALIZADA` en `editar-organizacion` (`src/motor/reglasOrganizaciones.ts`); `decidir-solicitud` solo para el Revisor (`PERFIL_POR_COMANDO`, `src/config/permisos.ts`) | SL14, SL17, SO17 |
| El Revisor confirma los cierres y ajustes autorizados | `decidirSolicitud`: al aprobar se vuelven a comprobar todas las condiciones y se aplica en una sola operación | SL11, SL14, SO14, SO17, CASO C |
| El Auditor no modifica datos | `PERFIL_POR_COMANDO` excluye al Auditor de todo comando | SL17, G1, R2m, CI-6 |
| Permisos en el motor, sin depender de los botones | `motor.ts`: comprobación del perfil del actor antes de aplicar cualquier regla | SL17, G1, R2m, CI-6, RS38 |
| Historial de toda operación confirmada | `decidirSolicitud`: un evento sobre la solicitud y otro sobre la organización, con `solicitudId` y el motivo de la solicitud (R-2) | SL11, SL14, historial (HM) |
| Separación entre creador y revisor | «Quien creó la solicitud no puede decidirla» (`reglasSolicitudes.ts`) | SL16 |
| Funcionamiento enteramente local | `localStorage` en una única clave; sin red ni servicios externos (§2, §26) | Toda la batería (CI) |

**Interpretación propia, no confirmada por Kodarvia:** se trata como «corrección crítica» el ajuste de una organización finalizada. Las demás correcciones de datos de una organización no finalizada las hace Operación directamente o mediante una solicitud de corrección.

**Decisiones de la Fase 6.1.1:**
- CA-10 mantiene sus limitaciones documentadas.
- CA-11 mantiene la reserva sobre el registro guardado de los rechazos.
- CA-14 sigue verificado.
- CA-16 sigue pendiente hasta desplegar la app, validar la URL y compartir el repositorio.
- R-4 no tendrá protección adicional entre pestañas: la demo admite una sola sesión de edición.
- La plataforma propuesta para el despliegue posterior, todavía no autorizado, es Vercel.


# Modelo de datos — Agenda Comuna

Estado: **Fase 2.7, protección de integridad histórica, pendiente de validación**. Solo tipos, persistencia y su validación; no hay motor de reglas, semilla ni pantallas nuevas.

- **[B] Briefing**: requisito literal del briefing o del encargo.
- **[T] Decisión técnica**: indicada en las instrucciones de diseño.
- **[TP] Decisión técnica provisional**: revisable cuando se confirme el alcance.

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
| `etapa` | Manual; al crear, Consulta. **Finalizado solo mediante solicitud autorizada** | [B] / [TP] |
| `fechaUltimoContacto` | Al crear, hoy. Editable, nunca futura | [T] |
| `archivadaEn` | Archiva Operación con confirmación; sin desarchivado ni borrado físico | [T] |

Campos editables, tanto por edición ordinaria como por corrección (`CampoEditableOrganizacion`): nombre, tipo, localidad, contactoRol, areaTrabajo y fechaUltimoContacto. **Nunca** etapa, ids, versiones ni fechas de sistema [T]. Todos los campos son `readonly`: el estado solo cambia mediante eventos y el historial no se sobrescribe [T].

## 3. Propuestas comerciales y solicitudes

| | Propuesta comercial | Solicitud |
|---|---|---|
| Para qué | Oferta a una organización [B] | `correccion` de un antecedente [B] o `paso-a-finalizado` [TP] |
| Crea | Operación [T] | Operación [T] |
| Decide | Revisor registra la decisión comercial [T] | Revisor aprueba o rechaza [T] |
| Decisión | Pendiente → aceptada / rechazada, con **motivo** opcional conservado [B] | Pendiente → aprobada / rechazada [T] |
| Al aprobar | No cambia la etapa [T] | Evento vinculado (`solicitudId` + `motivo`): ajuste o cambio a Finalizado [B] |
| Contenido | Revisiones enlazadas; importe opcional en centésimos de $U [B] | `partida` (organización + `versionPartida`) y `cambios` **explícitos** [B] |

- Las solicitudes solo admiten `{ tipo: "correccion", campos: CambiosOrganizacion }` o `{ tipo: "paso-a-finalizado" }`. No hay cambios genéricos [B].
- Las decisiones, los motivos y los importes históricos son inmutables y no se pueden corregir [B].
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
| Referencias | Existencia **y tipo**: propuesta → organización, partida → organización, comando → registro objetivo, evento → comando aplicado, registro y solicitud |
| Propuestas | Al menos una revisión; números 1…N encadenados; solo la última puede no estar rechazada; decisión completa y coherente con su estado; registra un Revisor distinto del creador; importe en centésimos enteros ≥ 0 |
| Solicitudes | Cambios solo en campos autorizados; versión de partida ≤ versión actual; decide un Revisor distinto del creador |
| Comandos aplicados | Comando completo; **perfil autorizado** para su tipo (`config/permisos.ts`); registro objetivo del tipo correcto; **datos admitidos** por su tipo (sección 4.2); al menos un evento; revisiones consecutivas que terminan en la revisión global |
| Antecedentes rechazados | Solo forma básica: id único, tipo y actor de catálogo, referencia bien formada, código de rechazo, `sintetico: true` y sin eventos. **Pueden documentar una operación inválida** (perfil no autorizado, datos nulos, registro inexistente) sin invalidar la copia |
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
| `crear-propuesta` | Operación | propuesta (revisión esperada 0) | `{ importe }`: `ImporteUYU` o `null` | Crea con la revisión 1 pendiente |
| `crear-revision-propuesta` | Operación | propuesta | `{ importe }` | Añade una revisión; las anteriores quedan intactas |
| `registrar-decision-comercial` | Revisor | propuesta | `{ revisionId, estado: aceptada/rechazada, motivo }` | Solo la `decision` de esa revisión, que estaba pendiente |
| `crear-solicitud` | Operación | solicitud (revisión esperada 0) | `{ partida, cambios, motivo }` | Crea pendiente |
| `decidir-solicitud` | Revisor (≠ creador) | solicitud | `{ decision: aprobada/rechazada }` | Solicitud: solo `decision`. Si se aprueba, en la organización: solo los campos de la corrección, o `etapa` → Finalizado |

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

## 7. Semilla (estructura prevista, sin generar) [B]

| Requisito | Estructura |
|---|---|
| 6 comandos con ids distintos | 5 en `comandosAplicados` + 1 en `antecedentesRechazados` |
| 5 aplicados con revisiones consecutivas | `revision` 1…5 con sus eventos; explican el estado inicial y la idempotencia impide volver a ejecutarlos |
| 1 rechazado | `antecedentesRechazados`: sin evento de dominio y sin incrementar `revision` |
| 2 solicitudes de corrección, una pendiente y otra rechazada | `Solicitud` con `tipo: "correccion"`, decididas por un actor distinto del creador |
| Prueba comercial aislada | Una propuesta con revisión 1 rechazada (con motivo) y revisión 2 vinculada |
| Cierre + ajuste no aplicado (si los cierres entran en el alcance) | [TP] Solicitud `paso-a-finalizado` autorizada + la corrección pendiente anterior |

## 8. Permisos

| Acción | Operación | Revisor | Auditor |
|---|---|---|---|
| Crear y editar organizaciones, cambiar etapa (salvo a Finalizado), registrar contacto | ✅ [T] | ❌ | ❌ |
| Archivar, con confirmación | ✅ [T] | ❌ | ❌ |
| Crear propuesta comercial y revisiones | ✅ [T] | ❌ | ❌ |
| Registrar la decisión comercial | ❌ | ✅ [T] | ❌ |
| Solicitar una corrección o el paso a Finalizado | ✅ [T] / [TP] | ❌ | ❌ |
| Decidir solicitudes (nunca las propias) | ❌ | ✅ [B] | ❌ |
| Consultar historial y conciliación | ❌ | ❌ | ✅ [B] |

[T] Mínimo privilegio. El selector de perfil está ahora en el encabezado y pasará a la entrada cuando se implemente el acceso.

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
| **Total** | **68** |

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
| P-3 | Confirmar si los **cierres** equivalen al paso a Finalizado autorizado [TP]. De ello depende la entrada «cierre» de la semilla |
| P-6 | **Columnas del CSV**: provisionalmente id, etapa y campos editables [TP]. ¿Hay que añadir la marca «Sin contacto», el tipo legible u otros? |
| P-7 | **Filtros**: el CSV sigue el filtro vigente, pero los filtros todavía no están definidos (llegarán con las pantallas) |

Quedan resueltos con esta revisión: P-1 (colección `antecedentesRechazados`), P-2 (solicitudes de corrección), P-4 (localidad opcional) y P-5 (exportación en CSV). De los 21 puntos, siguen abiertos el 19 (P-3) y parte del 20 (P-6, P-7).

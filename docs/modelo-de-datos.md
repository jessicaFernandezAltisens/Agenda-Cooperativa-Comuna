# Modelo de datos — Agenda Comuna

Estado: **revisión 4, pendiente de aprobación**. Solo tipos y configuración; sin motor de reglas ni pantallas nuevas.

- **[B] Briefing**: requisito literal del briefing o del encargo.
- **[T] Decisión técnica**: indicada en las instrucciones de diseño o tomada para que el modelo funcione. Revisable.

Los perfiles son de demostración y **no son seguridad real**.

## 1. Entidades

| Entidad | Id | Archivo | Origen |
|---|---|---|---|
| Organización | `org_<uuid>` | `types/organizacion.ts` | [B] |
| Propuesta comercial (agregado con sus revisiones `rpc_<uuid>`) | `prp_<uuid>` | `types/propuesta.ts` | [B] · agregado [T] |
| Solicitud de corrección (propuesta de ajuste) | `sol_<uuid>` | `types/solicitud.ts` | [B] |
| Comando aplicado | `cmd_<uuid>` | `types/registro.ts` | [B] |
| Antecedente rechazado (solo semilla) | `cmd_<uuid>` | `types/registro.ts` | [B] |
| Evento de dominio | `evt_<uuid>` | `types/registro.ts` | [B] |
| Perfil / actor sintético | `operacion`… / `act_operacion`… | `config/perfiles.ts` | [B] · uno por perfil [T] |
| Etapas (5), tipos (6), áreas (4) | catálogos fijos | `config/*`, `types/organizacion.ts` | [B] |
| Zona horaria | `America/Montevideo` | `config/app.ts` | [T] |

## 2. Organización

| Campo | Regla | Origen |
|---|---|---|
| `nombre` | Único sin mayúsculas ni tildes, incluidas las archivadas; al editar se excluye el propio registro | [T] |
| `tipo`, `areaTrabajo` | Uno del catálogo; una sola área | [B] / [T] |
| `localidad` | Texto | [B] |
| `contactoRol` | Un contacto por rol, sin nombres personales | [B] |
| `etapa` | Manual; al crear, Consulta; a Finalizado solo la autoriza Revisor | [B] / [T] |
| `fechaUltimoContacto` | Al crear: hoy. Editable, nunca futura | [T] |
| `archivadaEn` | Archiva Operación con confirmación; sin desarchivado ni borrado físico | [T] |

[T] La edición ordinaria genera eventos y nunca sobrescribe el historial.

## 3. Propuestas comerciales y solicitudes de corrección

| | Propuesta comercial | Solicitud de corrección |
|---|---|---|
| Para qué | Oferta a una organización [B] | Corregir un antecedente confirmado [T] |
| Crea | Operación [T] | Operación [T] |
| Decide | Revisor registra la decisión comercial [T] | Revisor aprueba o rechaza [T] |
| Decisión | Pendiente → aceptada / rechazada [B] | Pendiente → aprobada / rechazada [T] |
| Al decidir | No cambia la etapa [T] | Si se aprueba: **evento de ajuste** vinculado (`solicitudId` + `motivo`) [T] |
| Versionado | Revisiones enlazadas; solo una rechazada admite una nueva revisión [T] | Partida: registro + `versionPartida` [B] |

[T] Creador y decisor son siempre actores sintéticos distintos, y ningún creador aprueba lo propio. Las decisiones confirmadas y los importes confirmados son inmutables. No hay retirada de propuestas.

## 4. Persistencia [B]

Una única clave propia: `agenda-comuna:estado`.

| | v1 | v2 |
|---|---|---|
| `schemaVersion` | 1 | 2 |
| Entidades (organizaciones, propuestas, solicitudes) | ✅ | ✅ |
| `revision` (revisión global) | — | ✅ |
| `eventos` | — | ✅ |
| `comandosAplicados` | — | ✅ |

**Migración v1 → v2** [B]: añade `revision: 1`, `eventos: []` y `comandosAplicados: []`, y conserva ids y cantidades. Se valida la copia migrada completa antes de reemplazar la anterior. Se rechaza **íntegramente**, sin escribir nada, una copia que:
- no se pueda leer o esté truncada,
- tenga un esquema desconocido,
- tenga la estructura incompleta,
- tenga ids duplicados,
- o contenga referencias inexistentes (`MotivoRechazoCopia`).

[T] Hasta implementar la migración, `storage.ts` solo lee copias v2 y no sobrescribe ninguna otra.

## 5. Revisiones y versiones

| Contador | Dónde | Sube cuando |
|---|---|---|
| `schemaVersion` | Copia guardada | Cambia el formato [B] |
| `revision` global | Raíz v2, `ComandoAplicado.revision`, `Evento.revisionGlobal` | +1 por comando aplicado, consecutiva [B] |
| `version` del registro | Organización, propuesta, solicitud | +1 por evento de ese registro [T] |
| `numero` de revisión comercial | Revisión dentro de la propuesta | 1, 2, 3… [T] |

`Comando.revisionEsperada` es la **versión del registro objetivo** (`Comando.entidad`), no la revisión global. Vale 0 al crear [T].

## 6. Comandos e idempotencia

| Caso | Resultado | Escritura |
|---|---|---|
| Id nuevo, válido | Aplicado: eventos, `revision` + 1 | Sí, en una sola escritura |
| Mismo id, mismos datos | Resultado original (`repetido: true`), un único efecto [B] | No |
| Mismo id, datos distintos | Rechazo `id-reutilizado` [B] | No |
| `revisionEsperada` ≠ versión actual | Rechazo `conflicto-version`, con versión esperada y actual [B] | No |
| Inválido o sin permiso | Rechazo `datos-invalidos` / `sin-permiso` / `regla-incumplida` | No [B] |

[T] «Mismos datos» significa mismo tipo, entidad, actor, revisión esperada y datos; el instante no cuenta. Los rechazos en uso real no se persisten. Si un rechazado se reenvía, se evalúa de nuevo.

**Evento** [B]: comando de origen, entidad, actor, perfil, instante, versión anterior y nueva, revisión global, estado anterior y nuevo, efecto (resumen breve [T]) y motivo si es un ajuste.

## 7. Semilla (solo estructura, sin generar) [B]

| Requisito | Estructura que lo soporta |
|---|---|
| 6 comandos con ids distintos | 5 `ComandoAplicado` + 1 `AntecedenteRechazado` |
| 5 aplicados con revisiones consecutivas | `ComandoAplicado.revision` 1…5 y eventos que explican el estado inicial; la idempotencia impide reejecutarlos |
| 1 rechazado sin evento de dominio | `AntecedenteRechazado` (`sintetico: true`, sin `eventoIds`) |
| 2 propuestas sobre registros existentes: una pendiente y una rechazada | `SolicitudCorreccion` con `partida` (ver P-2) |
| Dos actores distintos para crear y revisar | `act_operacion` crea, `act_revisor` decide |
| Cierre + propuesta de ajuste no aplicada, si hay cierres confirmados | Ver P-3 |

## 8. Permisos [T]

| Acción | Operación | Revisor | Auditor |
|---|---|---|---|
| Crear y editar organizaciones, cambiar etapa (salvo a Finalizado), registrar contacto | ✅ | ❌ | ❌ |
| Paso a Finalizado | ❌ | ✅ autoriza (P-3) | ❌ |
| Archivar, con confirmación | ✅ | ❌ | ❌ |
| Crear propuesta comercial y revisiones | ✅ | ❌ | ❌ |
| Registrar decisión comercial | ❌ | ✅ | ❌ |
| Solicitar corrección | ✅ | ❌ | ❌ |
| Decidir corrección (nunca la propia) | ❌ | ✅ | ❌ |
| Consultar historial y conciliación | ❌ | ❌ | ✅ |

[T] Mínimo privilegio: lo no atribuido a un perfil no está permitido. El selector «Entrás como» está ahora en el encabezado y pasará a la entrada cuando se implemente el acceso. El perfil activo se guarda solo en memoria.

## 9. Transiciones

- **Etapas** [B]: una organización nueva empieza en Consulta. Desde ahí, selección manual entre todas, incluida la salida de En pausa. A Finalizado solo con autorización del Revisor [T].
- **Decisión comercial**: pendiente → aceptada / rechazada, una sola vez. De rechazada a aceptada ❌: hace falta una nueva revisión vinculada [B].
- **Solicitud**: pendiente → aprobada / rechazada, una sola vez, por un Revisor distinto del creador [T].
- **Organización**: de activa a archivada; nunca al revés [T].

## 10. Conciliación [B]

Compara registros fuente, eventos, fichas, contadores y exportaciones (`FuenteConciliacion`). Ningún contador se guarda.

## 11. Pendientes

| # | Pregunta |
|---|---|
| P-1 | v2 solo tiene `comandosAplicados`. ¿Dónde vive el **antecedente rechazado** de la semilla? (a) Un campo extra en v2, lo que altera el formato; (b) fuera de la copia persistida, como dato de la semilla en el código |
| P-2 | Las **«2 propuestas sobre registros existentes»** de la semilla, ¿son solicitudes de corrección (así lo leo) o propuestas comerciales? |
| P-3 | **Cierres**: ¿equivalen a «autorizar el paso a Finalizado»? ¿El Revisor cambia la etapa directamente, o Operación lo solicita y el Revisor lo autoriza? De ello depende si la semilla incluye un cierre |
| P-4 | **Localidad**: ¿obligatoria? (punto 18) |
| P-5 | **Exportaciones**: formato, para la conciliación (punto 20) |

### Estado de los 21 puntos

Resueltos (18): 1–17 y 21. Por fin quedan resueltos el 6 (fecha inicial hoy), el 8 y el 9 (permisos y decisor comercial), el 10 (solo una rechazada admite nueva revisión), el 12 (ajuste vinculado frente a edición ordinaria) y el 13 (archiva Operación con confirmación).
Pendientes (3): 18 → P-4 · 19 → P-3 · 20 → P-5.

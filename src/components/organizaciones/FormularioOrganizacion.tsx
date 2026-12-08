import { TEXTO_RELOJ_INCOMPATIBLE } from "@/components/organizaciones/AvisoOperacion";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { AREAS_TRABAJO } from "@/config/areas";
import { ETAPAS, ETAPA_INICIAL } from "@/config/etapas";
import { CampoLista, CampoTexto } from "@/components/organizaciones/Campo";
import { EtiquetaEtapa } from "@/components/ui/EtiquetaEtapa";
import {
  cambiosEfectivos,
  camposDistintos,
  CAMPOS_FORMULARIO,
  datosDe,
  erroresDe,
  ETIQUETAS,
  mensajeRechazo,
  rebasarBorrador,
  textoDeValor,
  valoresDe,
  valoresIniciales,
  type ErroresFormulario,
  type ValoresFormulario,
} from "@/estado/formularioOrganizacion";
import { useOperacion } from "@/estado/useOperacion";
import { organizacionPorId } from "@/lib/consultas";
import { usePerfilActivo } from "@/lib/perfilActivo";
import type { PersistenciaV2 } from "@/types/persistencia";
import { TIPOS_ORGANIZACION, type CampoEditableOrganizacion, type Organizacion, type OrganizacionId } from "@/types/organizacion";

const OPCIONES_TIPO = Object.entries(TIPOS_ORGANIZACION).map(([id, nombre]) => ({ id, nombre }));
const etapaInicial = ETAPAS.find((e) => e.id === ETAPA_INICIAL)!;

interface Props {
  estado: Readonly<PersistenciaV2>;
  hoy: string;
  /** Editar: la organización tal como estaba visible al abrir el formulario. Crear: sin base. */
  base?: Organizacion;
  onCancelar: () => void;
  onGuardada: (id: OrganizacionId) => void;
}

/**
 * Formulario de alta y de edición. No decide reglas: arma el comando aprobado, señala los campos con las
 * mismas comprobaciones del motor y muestra lo que el motor responde.
 */
export function FormularioOrganizacion({ estado, hoy, base: baseInicial, onCancelar, onGuardada }: Props) {
  const { actor } = usePerfilActivo();
  const operacion = useOperacion(actor.id);
  const editar = baseInicial !== undefined;
  // Versión de partida: la visible al abrir. Solo cambia si la persona decide revisar tras un conflicto.
  const [base, setBase] = useState<Organizacion | undefined>(baseInicial);
  const [valores, setValores] = useState<ValoresFormulario>(() => (baseInicial ? valoresDe(baseInicial) : valoresIniciales(hoy)));
  const [errores, setErrores] = useState<ErroresFormulario>({});
  const [sinCambios, setSinCambios] = useState(false);
  const titulo = useRef<HTMLHeadingElement>(null);
  const aviso = useRef<HTMLDivElement>(null);
  const formulario = useRef<HTMLFormElement>(null);

  // Foco: al abrir, en el título; tras un error, en el primer campo con error; tras un aviso, en el aviso.
  const [enfocar, setEnfocar] = useState<{ destino: string; n: number }>({ destino: "titulo", n: 0 });
  useEffect(() => {
    const { destino } = enfocar;
    const el = destino === "titulo" ? titulo.current : destino === "aviso" ? aviso.current : document.getElementById(destino);
    el?.focus();
  }, [enfocar]);
  const mover = (destino: string) => setEnfocar((p) => ({ destino, n: p.n + 1 }));

  const prefijo = editar ? "editar" : "nueva";
  const id = (c: CampoEditableOrganizacion) => `${prefijo}-${c}`;
  const cambiar = (c: CampoEditableOrganizacion) => (v: string) => {
    setValores((prev) => ({ ...prev, [c]: v }));
    setSinCambios(false);
    if (errores[c]) setErrores((prev) => ({ ...prev, [c]: undefined }));
  };

  const st = operacion.estado;
  const actual = base ? organizacionPorId(estado, base.id) : undefined;
  const conflicto = st.tipo === "rechazada" && st.rechazo.codigo === "conflicto-version" && base && actual ? actual : null;

  function enviar(e?: FormEvent) {
    e?.preventDefault();
    const datos = datosDe(valores);
    if (base) {
      const cambios = cambiosEfectivos(base, datos);
      const campos = Object.keys(cambios) as CampoEditableOrganizacion[];
      if (campos.length === 0) {
        // R-6: sin cambios efectivos no se envía ningún comando.
        setSinCambios(true);
        operacion.limpiar();
        mover("aviso");
        return;
      }
      const errs = erroresDe(datos, campos, estado, hoy, base.id);
      if (marcarErrores(errs)) return;
      const r = operacion.enviar("editar-organizacion", { entidad: { tipo: "organizacion", id: base.id }, revisionEsperada: base.version }, { campos: cambios });
      if (r?.estado === "aplicado") onGuardada(base.id);
      else enfocarAviso(r?.estado === "rechazado" ? r.codigo : null);
    } else {
      const errs = erroresDe(datos, CAMPOS_FORMULARIO, estado, hoy, null);
      if (marcarErrores(errs)) return;
      const r = operacion.enviar("crear-organizacion", "nuevo", datos);
      if (r?.estado === "aplicado") onGuardada(r.aplicado.comando.entidad.id as OrganizacionId);
      else enfocarAviso(r?.estado === "rechazado" ? r.codigo : null);
    }
  }

  function marcarErrores(errs: ErroresFormulario): boolean {
    setErrores(errs);
    const primero = CAMPOS_FORMULARIO.find((c) => errs[c]);
    if (!primero) return false;
    operacion.limpiar();
    mover(id(primero));
    return true;
  }

  function enfocarAviso(codigo: string | null) {
    if (codigo === "regla-incumplida" && !editar) {
      // Nombre repetido detectado por el motor (p. ej. desde otra pestaña): se señala en el campo.
      const otra = erroresDe(datosDe(valores), ["nombre"], estado, hoy, null);
      if (otra.nombre) setErrores((prev) => ({ ...prev, nombre: otra.nombre }));
    }
    mover("aviso");
  }

  function revisarDatos() {
    if (!base || !actual) return;
    setValores(rebasarBorrador(valores, base, actual));
    setBase(actual);
    setErrores({});
    operacion.limpiar();
    mover("titulo");
  }

  const textoGuardar = editar ? "Guardá los cambios" : "Creá la organización";
  const bloqueada = conflicto && (conflicto.archivadaEn !== null || conflicto.etapa === "finalizado");

  return (
    <section aria-labelledby={`${prefijo}-titulo`} className="hoja mx-auto max-w-2xl px-4 pb-6 pt-7 sm:px-6">
      <span aria-hidden="true" className="chincheta" />
      <h2 id={`${prefijo}-titulo`} ref={titulo} tabIndex={-1} className="text-2xl font-bold">
        {editar ? `Editar «${baseInicial!.nombre}»` : "Nueva organización"}
      </h2>
      <p className="mt-1 text-sm">Todos los campos son obligatorios, salvo la localidad.</p>

      <div ref={aviso} tabIndex={-1} className="mt-4 empty:hidden">
        {sinCambios && (
          <p role="status" className="rounded-md border-2 border-carbon bg-cielo-claro px-3 py-2 font-medium">
            No hay cambios para guardar.
          </p>
        )}
        {st.tipo === "fallo-guardado" && (
          <div role="alert" className="flex flex-col gap-2 rounded-md border-2 border-carbon bg-mostaza-claro px-3 py-2">
            <p className="font-semibold">No pudimos guardar los cambios. Probá de nuevo.</p>
            <p className="text-sm">Lo que escribiste sigue acá.</p>
          </div>
        )}
        {st.tipo === "no-disponible" && (
          <p role="alert" className="rounded-md border-2 border-carbon bg-mostaza-claro px-3 py-2 font-semibold">
            La agenda no está disponible: no se guardó nada.
          </p>
        )}
        {st.tipo === "reloj-incompatible" && (
          <div role="alert" data-reloj-incompatible className="flex flex-col gap-1 rounded-md border-2 border-carbon bg-mostaza-claro px-3 py-2">
            <p className="font-semibold">{TEXTO_RELOJ_INCOMPATIBLE}</p>
            <p className="text-sm">Lo que escribiste sigue acá.</p>
          </div>
        )}
        {st.tipo === "rechazada" && !conflicto && (
          <div role="alert" className="flex flex-col gap-1 rounded-md border-2 border-carbon bg-mostaza-claro px-3 py-2">
            <p className="font-semibold">{mensajeRechazo(st.rechazo, estado, datosDe(valores).nombre, base?.id ?? null)}</p>
            {st.rechazo.registroPendiente && (
              <p className="text-sm">
                Tampoco pudimos registrar este rechazo. Probá de nuevo con los mismos datos para registrarlo.
              </p>
            )}
          </div>
        )}
        {conflicto && base && (
          <div role="alert" className="flex flex-col gap-2 rounded-md border-2 border-carbon bg-cielo-claro px-3 py-3">
            <p className="font-semibold">Mientras editabas, otra persona cambió esta organización. No guardamos tus cambios.</p>
            <ConflictoCambios antes={base} ahora={conflicto} />
            {bloqueada ? (
              <p className="text-sm">
                {conflicto.archivadaEn !== null
                  ? "Ahora está archivada: ya no se puede editar."
                  : "Ahora está en Finalizado: corregir sus datos requiere una solicitud de ajuste que apruebe un Revisor."}
              </p>
            ) : (
              <>
                <p className="text-sm">Tu borrador sigue acá. Revisá los datos antes de guardar de nuevo.</p>
                <button type="button" onClick={revisarDatos} className="boton-secundario self-start">
                  Revisá los datos
                </button>
              </>
            )}
          </div>
        )}
      </div>

      <form ref={formulario} onSubmit={enviar} noValidate className="mt-5 flex flex-col gap-5" aria-label={editar ? "Editar organización" : "Nueva organización"}>
        <CampoTexto id={id("nombre")} etiqueta={ETIQUETAS.nombre} valor={valores.nombre} onCambio={cambiar("nombre")} error={errores.nombre} />
        <CampoLista
          id={id("tipo")}
          etiqueta={ETIQUETAS.tipo}
          valor={valores.tipo}
          onCambio={cambiar("tipo")}
          opciones={OPCIONES_TIPO}
          vacia="Elegí un tipo"
          error={errores.tipo}
        />
        <CampoTexto
          id={id("localidad")}
          etiqueta={`${ETIQUETAS.localidad} (opcional)`}
          valor={valores.localidad}
          onCambio={cambiar("localidad")}
          ayuda="Si la dejás vacía, queda «Sin localidad»."
          error={errores.localidad}
        />
        <CampoLista
          id={id("areaTrabajo")}
          etiqueta={ETIQUETAS.areaTrabajo}
          valor={valores.areaTrabajo}
          onCambio={cambiar("areaTrabajo")}
          opciones={AREAS_TRABAJO}
          vacia="Elegí un área"
          error={errores.areaTrabajo}
        />
        <CampoTexto
          id={id("contactoRol")}
          etiqueta={ETIQUETAS.contactoRol}
          valor={valores.contactoRol}
          onCambio={cambiar("contactoRol")}
          ayuda="Escribí el rol, nunca el nombre de una persona. Por ejemplo: Secretaría, Tesorería."
          error={errores.contactoRol}
        />
        <CampoTexto
          id={id("fechaUltimoContacto")}
          etiqueta={ETIQUETAS.fechaUltimoContacto}
          tipo="date"
          max={hoy}
          valor={valores.fechaUltimoContacto}
          onCambio={cambiar("fechaUltimoContacto")}
          ayuda="No puede ser posterior a hoy."
          error={errores.fechaUltimoContacto}
        />
        {!editar && (
          <div className="flex flex-wrap items-center gap-2 text-sm" data-etapa-inicial>
            <span className="font-titulo font-bold">Etapa inicial:</span>
            <EtiquetaEtapa etapa={etapaInicial} />
            <span>Toda organización nueva empieza en Consulta.</span>
          </div>
        )}
        <div className="flex flex-col gap-3 sm:flex-row-reverse sm:justify-start">
          <button type="submit" className="boton-primario" disabled={!!bloqueada}>
            {st.tipo === "fallo-guardado" || st.tipo === "reloj-incompatible" ? "Probá de nuevo" : textoGuardar}
          </button>
          <button type="button" onClick={onCancelar} className="boton-secundario">
            Cancelar
          </button>
        </div>
      </form>
    </section>
  );
}

function ConflictoCambios({ antes, ahora }: { antes: Organizacion; ahora: Organizacion }) {
  const campos = camposDistintos(antes, ahora);
  const otros: string[] = [];
  if (antes.etapa !== ahora.etapa) otros.push(`La etapa pasó a ${ETAPAS.find((e) => e.id === ahora.etapa)?.nombre}.`);
  if (antes.archivadaEn === null && ahora.archivadaEn !== null) otros.push("Fue archivada.");
  return (
    <ul className="flex list-disc flex-col gap-1 pl-5 text-sm" aria-label="Qué cambió">
      {campos.map((c) => (
        <li key={c}>
          <strong>{ETIQUETAS[c]}:</strong> antes «{textoDeValor(c, antes)}», ahora «{textoDeValor(c, ahora)}».
        </li>
      ))}
      {otros.map((t) => (
        <li key={t}>{t}</li>
      ))}
      {campos.length === 0 && otros.length === 0 && <li>Se guardó una versión nueva sin cambios en estos datos.</li>}
    </ul>
  );
}

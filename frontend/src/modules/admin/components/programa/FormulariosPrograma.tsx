import { useId, useState, type ReactNode, type SubmitEvent } from 'react';
import type { AgregarActividadPayload, FormatoAyudas, ProgramaContenido } from '@volador/shared';
import { Button } from '@core/ui/atoms/Button';
import { ModalAcciones } from '@core/ui/molecules/Modal';
import { fieldControl, fieldLabel } from '@core/ui/tokens';
import type { AdminProgramasTexts } from '@modules/admin/domain/types';
import type { AyudasCambiadas } from '@modules/admin/services/useProgramaEditor';

interface AgregarFormProps {
  readonly datos: ProgramaContenido;
  readonly texts: AdminProgramasTexts['agregarDialog'];
  readonly ocupado: boolean;
  readonly error: ReactNode;
  readonly onCancelar: () => void;
  readonly onAgregar: (payload: AgregarActividadPayload) => void;
}

/** Formatos del catálogo (`f:<origen>`) y requisitos del catálogo fijo (`r:<requisito>`) que se pueden agregar. */
function opcionesAgregar(datos: ProgramaContenido): OpcionAgregar[] {
  return [
    ...datos.formatosDisponibles.map((f) => ({
      valor: `f:${f.origenId}`,
      texto: f.codigo ? `${f.codigo} · ${f.titulo}` : f.titulo,
      grupo: 'f',
    })),
    ...datos.requisitosDisponibles.map((r) => ({ valor: `r:${r.requisito}`, texto: r.titulo, grupo: 'r' })),
  ];
}

/** Agregar al borrador un formato del catálogo de la empresa o un requisito del catálogo fijo. */
export function AgregarForm({ datos, texts: t, ocupado, error, onCancelar, onAgregar }: AgregarFormProps) {
  const id = useId();
  const secciones = datos.borrador?.secciones ?? [];
  const [seccionId, setSeccionId] = useState(secciones[0]?.id ?? '');
  const opciones = opcionesAgregar(datos);
  const [elegida, setElegida] = useState(opciones[0]?.valor ?? '');

  const enviar = (ev: SubmitEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const formato = datos.formatosDisponibles.find((f) => `f:${f.origenId}` === elegida);
    const requisito = datos.requisitosDisponibles.find((r) => `r:${r.requisito}` === elegida);
    if (formato) onAgregar({ tipo: 'formato', seccionId, origenId: formato.origenId });
    else if (requisito) onAgregar({ tipo: 'documento', seccionId, requisito: requisito.requisito });
  };

  if (opciones.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm text-ink-secondary">{t.nada}</p>
        <ModalAcciones>
          <Button variant="outline" onClick={onCancelar}>
            {t.cancelar}
          </Button>
        </ModalAcciones>
      </div>
    );
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-s`} className={fieldLabel}>
          {t.seccion}
        </label>
        <select id={`${id}-s`} value={seccionId} onChange={(x) => setSeccionId(x.target.value)} className={fieldControl}>
          {secciones.map((s) => (
            <option key={s.id} value={s.id}>
              {s.nombre}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-a`} className={fieldLabel}>
          {t.que}
        </label>
        <select id={`${id}-a`} value={elegida} onChange={(x) => setElegida(x.target.value)} className={fieldControl}>
          {datos.formatosDisponibles.length > 0 && <GrupoOpciones label={t.formatos} opciones={opciones.filter((o) => o.grupo === 'f')} />}
          {datos.requisitosDisponibles.length > 0 && (
            <GrupoOpciones label={t.requisitos} opciones={opciones.filter((o) => o.grupo === 'r')} />
          )}
        </select>
      </div>
      {error}
      <ModalAcciones>
        <Button type="button" variant="outline" onClick={onCancelar} disabled={ocupado}>
          {t.cancelar}
        </Button>
        <Button type="submit" icon="plus" cargando={ocupado} disabled={!seccionId || !elegida}>
          {t.agregar}
        </Button>
      </ModalAcciones>
    </form>
  );
}

/** Textos de ayuda de los campos de un formato digital (inmediato, no versionado); sin cambios, solo cierra. */
export function AyudasForm({
  formato,
  texts: t,
  ocupado,
  error,
  onCancelar,
  onGuardar,
}: {
  readonly formato: FormatoAyudas;
  readonly texts: AdminProgramasTexts['ayudasDialog'];
  readonly ocupado: boolean;
  readonly error: ReactNode;
  readonly onCancelar: () => void;
  readonly onGuardar: (ayudas: AyudasCambiadas) => void;
}) {
  const id = useId();
  const [ayudas, setAyudas] = useState<Readonly<Record<string, string>>>(
    Object.fromEntries(formato.campos.map((c) => [c.campoId, c.ayuda ?? ''])),
  );
  const enviar = (ev: SubmitEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const cambiadas = formato.campos
      .filter((c) => (ayudas[c.campoId] ?? '').trim() !== (c.ayuda ?? ''))
      .map((c) => ({ campoId: c.campoId, ayuda: (ayudas[c.campoId] ?? '').trim() }));
    if (cambiadas.length === 0) onCancelar();
    else onGuardar(cambiadas);
  };
  const secciones = [...new Set(formato.campos.map((c) => c.seccion))];
  return (
    <form onSubmit={enviar} className="flex flex-col gap-4">
      {secciones.map((s) => (
        <fieldset key={s} className="flex flex-col gap-3">
          <legend className="mb-1 text-xs font-semibold tracking-wide text-ink-subtle uppercase">{s}</legend>
          {formato.campos
            .filter((c) => c.seccion === s)
            .map((c) => (
              <div key={c.campoId} className="flex flex-col gap-1.5">
                <label htmlFor={`${id}-${c.campoId}`} className={fieldLabel}>
                  {c.etiqueta}
                </label>
                <input
                  id={`${id}-${c.campoId}`}
                  maxLength={500}
                  value={ayudas[c.campoId] ?? ''}
                  onChange={(x) => setAyudas({ ...ayudas, [c.campoId]: x.target.value })}
                  className={fieldControl}
                />
              </div>
            ))}
        </fieldset>
      ))}
      {error}
      <ModalAcciones>
        <Button type="button" variant="outline" onClick={onCancelar} disabled={ocupado}>
          {t.cancelar}
        </Button>
        <Button type="submit" icon="check" cargando={ocupado}>
          {t.guardar}
        </Button>
      </ModalAcciones>
    </form>
  );
}

interface OpcionAgregar {
  readonly valor: string;
  readonly texto: string;
  readonly grupo: string;
}

function GrupoOpciones({ label, opciones }: { readonly label: string; readonly opciones: readonly OpcionAgregar[] }) {
  return (
    <optgroup label={label}>
      {opciones.map((o) => (
        <option key={o.valor} value={o.valor}>
          {o.texto}
        </option>
      ))}
    </optgroup>
  );
}

import { useEffect, useState } from 'react';
import type { InduccionPeligros, InduccionPersona } from '@volador/shared';
import { cn } from '@core/lib/cn';
import { Badge } from '@core/ui/atoms/Badge';
import { Button } from '@core/ui/atoms/Button';
import { conLimiteDeError } from '@core/ui/LimiteDeError';
import { cardSurface } from '@core/ui/tokens';
import { mensajeDeError } from '@core/api/mensajes';
import { obtener } from '@core/api/cliente';
import { adminInduccionContent } from '@modules/admin/data/admin.induccion.data';
import { formatFecha, formatTemplate } from '@modules/admin/lib/admin';
import { PREGUNTAS_PELIGROS_ABIERTAS, formatearDocumento } from '@volador/shared/peligros-abiertos';

const t = adminInduccionContent.ficha;
const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const esPersona = (v: unknown): v is InduccionPersona => esObjeto(v) && typeof v['estado'] === 'string' && Array.isArray(v['pasos']);
const esPeligros = (v: unknown): v is InduccionPeligros => esObjeto(v) && esObjeto(v['respuestas']);

const RUTA = (id: string) => `/api/admin/induccion/personas/${encodeURIComponent(id)}`;

export interface InduccionFichaProps {
  readonly personaId: string;
  /** Solo el rol `sst` abre el texto de las respuestas (el servidor también lo exige). */
  readonly puedeVerRespuestas: boolean;
}

function Respuestas({ datos }: { readonly datos: InduccionPeligros }) {
  const persona = datos.datosPersona;
  return (
    <div className="mt-2 flex flex-col gap-3 rounded-lg border border-line bg-surface-muted p-3 text-sm" data-induccion-respuestas>
      {persona && (
        <p className="text-xs text-ink-secondary">
          {t.datosPersona}: {persona.nombre} · {formatearDocumento(persona.documento)} · {persona.tipoVinculacion}
          {persona.cargo ? ` · ${persona.cargo}` : ''}
          {persona.empresaOrigen ? ` · ${persona.empresaOrigen}` : ''}
        </p>
      )}
      {PREGUNTAS_PELIGROS_ABIERTAS.map((p) => (
        <div key={p.id}>
          <p className="font-medium text-ink">{t.preguntas[p.id]}</p>
          <p className="whitespace-pre-wrap text-ink-secondary">{datos.respuestas[p.id] ?? '—'}</p>
        </div>
      ))}
    </div>
  );
}

function PasosEIntentos({ d }: { readonly d: InduccionPersona }) {
  return (
    <>
      <ol className="flex flex-col gap-1" data-induccion-pasos>
        {d.pasos.map((p) => (
          <li key={p.paso} className="flex items-center justify-between gap-2">
            <span className="text-ink">{t.pasos[p.paso as keyof typeof t.pasos] ?? p.paso}</span>
            <Badge variant={p.estado === 'completada' ? 'success' : 'default'}>
              {t.estadosPaso[p.estado as keyof typeof t.estadosPaso] ?? p.estado}
            </Badge>
          </li>
        ))}
      </ol>
      <div>
        <p className="font-medium text-ink">{t.intentos}</p>
        {d.intentos.length === 0 ? (
          <p className="text-ink-secondary">{t.sinIntentos}</p>
        ) : (
          <ul className="text-ink-secondary">
            {d.intentos.map((i, n) => (
              <li key={`${i.finalizadoAt ?? n}`}>
                {formatTemplate(t.intento, {
                  n: n + 1,
                  puntaje: i.puntaje ?? '—',
                  total: i.total ?? '—',
                  resultado: i.aprobado ? t.aprobado : t.reprobado,
                })}
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

function LineaCertificado({ d }: { readonly d: InduccionPersona }) {
  const c = d.certificado;
  const revocado = c?.revocado ? ` · ${t.certificadoRevocado}` : '';
  const texto = c ? formatTemplate(t.certificado, { codigo: c.codigo, fecha: formatFecha(c.fecha) }) + revocado : t.sinCertificado;
  return (
    <p className="text-ink-secondary" data-induccion-certificado>
      {texto}
    </p>
  );
}

function Contenido({ d, personaId, puedeVerRespuestas }: { readonly d: InduccionPersona } & InduccionFichaProps) {
  const [respuestas, setRespuestas] = useState<InduccionPeligros | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function ver() {
    setCargando(true);
    setError(null);
    const r = await obtener(`${RUTA(personaId)}/peligros`, esPeligros);
    setCargando(false);
    if (r.ok) setRespuestas(r.data);
    else setError(mensajeDeError(r, { respaldo: t.error }));
  }
  if (d.estado === 'sin_asignar') return <p className="mt-1 text-sm text-ink-secondary">{t.sinAsignar}</p>;
  return (
    <div className="mt-3 flex flex-col gap-3 text-sm">
      <PasosEIntentos d={d} />
      <div>
        <p className="font-medium text-ink">{t.peligros}</p>
        <p className="text-ink-secondary">
          {d.peligrosFecha ? formatTemplate(t.peligrosEnviadas, { fecha: formatFecha(d.peligrosFecha) }) : t.peligrosPendientes}
        </p>
        {d.peligrosEnviados && puedeVerRespuestas && !respuestas && (
          <Button variant="outline" size="sm" icon="eye" cargando={cargando} onClick={() => void ver()} className="mt-2">
            {cargando ? t.cargando : t.verRespuestas}
          </Button>
        )}
        {d.peligrosEnviados && !puedeVerRespuestas && <p className="mt-1 text-xs text-ink-subtle">{t.soloSst}</p>}
        {error && (
          <p role="alert" className="mt-1 text-sm text-danger">
            {error}
          </p>
        )}
        {respuestas && <Respuestas datos={respuestas} />}
      </div>
      <LineaCertificado d={d} />
    </div>
  );
}

/** Sección «Inducción de trabajadores y contratistas» de la ficha: aparte del programa de la persona. */
function InduccionFichaIsla(props: InduccionFichaProps) {
  const [d, setD] = useState<InduccionPersona | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    void obtener(RUTA(props.personaId), esPersona).then((r) => {
      if (r.ok) setD(r.data);
      else setError(mensajeDeError(r, { respaldo: t.error }));
    });
  }, [props.personaId]);
  return (
    <section aria-labelledby="induccion-titulo" className={cn(cardSurface, 'p-4 sm:p-5')} data-admin-induccion>
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="induccion-titulo" className="text-sm font-semibold text-ink">
          {t.title}
        </h2>
        {d && <Badge>{t.estados[d.estado]}</Badge>}
      </div>
      {error && (
        <p role="alert" className="mt-1 text-sm text-danger">
          {error}
        </p>
      )}
      {d && <Contenido d={d} {...props} />}
    </section>
  );
}

export const InduccionFicha = conLimiteDeError(InduccionFichaIsla, 'InduccionFicha');

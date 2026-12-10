import { useId, useRef, type ReactNode } from 'react';
import { TIPOS_IMAGEN_EMPRESA, type ImagenEmpresa } from '@volador/shared/empresa-reglas';
import { API_ADMIN } from '@volador/shared/reglas';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { cardSurface, fieldHint } from '@core/ui/tokens';
import type { AdminEmpresaTexts } from '@modules/admin/data/admin.empresa.data';
import type { ControlEmpresa } from '@modules/admin/services/useConfigEmpresa';

interface ImagenTarjetaProps {
  readonly tipo: ImagenEmpresa;
  readonly control: ControlEmpresa;
  readonly texts: AdminEmpresaTexts;
  /** Datos del firmante (solo en las firmas). */
  readonly children?: ReactNode;
}

/** Lo que se ve de una imagen: la elegida sin guardar, la guardada o ninguna. */
function vistaDe(tipo: ImagenEmpresa, { config, borrador }: ControlEmpresa, texts: AdminEmpresaTexts) {
  const { estado, version } = config.imagenes[tipo];
  const nueva = borrador.imagenes[tipo];
  if (nueva === null) return { src: null, etiqueta: texts.porQuitar, pendiente: true };
  if (nueva !== undefined) return { src: nueva, etiqueta: texts.porGuardar, pendiente: true };
  const src = estado === 'cargada' && version ? API_ADMIN.empresaImagen(tipo, version) : null;
  return { src, etiqueta: texts.estados[estado], pendiente: false };
}

/** Logo o firma: imagen actual, cambiarla o quitarla. Nada se guarda hasta "Guardar cambios". */
export function ImagenTarjeta({ tipo, control, texts, children }: ImagenTarjetaProps) {
  const { config, ocupado, elegirArchivo, ponerImagen, deshacerImagen } = control;
  const archivoRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const { titulo, ayuda } = texts.imagenes[tipo];
  const vista = vistaDe(tipo, control, texts);
  const tieneGuardada = config.imagenes[tipo].estado !== 'sin_cargar';

  return (
    <section aria-labelledby={`${id}-titulo`} className={cn(cardSurface, 'flex flex-col gap-4 p-4 sm:p-6')} data-imagen-empresa={tipo}>
      <header>
        <h2 id={`${id}-titulo`} className="text-heading font-semibold text-ink">
          {titulo}
        </h2>
        <p id={`${id}-ayuda`} className={cn(fieldHint, 'mt-1')}>
          {ayuda} {texts.formatos}
        </p>
      </header>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex h-28 w-full items-center justify-center rounded-lg border border-line bg-white p-3 sm:w-72">
          {vista.src ? (
            <img src={vista.src} alt={titulo} className="max-h-full max-w-full object-contain" />
          ) : (
            <span className="text-label text-ink-subtle">{vista.etiqueta}</span>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <p className="text-label font-medium text-ink-secondary">{vista.etiqueta}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              icon="upload"
              disabled={ocupado !== null}
              aria-describedby={`${id}-ayuda`}
              onClick={() => archivoRef.current?.click()}
            >
              {vista.src ? texts.cambiar : texts.elegir}
            </Button>
            {vista.pendiente && (
              <Button variant="ghost" size="sm" icon="undo" disabled={ocupado !== null} onClick={() => deshacerImagen(tipo)}>
                {texts.deshacer}
              </Button>
            )}
            {!vista.pendiente && tieneGuardada && (
              <Button variant="ghost" size="sm" icon="x" disabled={ocupado !== null} onClick={() => ponerImagen(tipo, null)}>
                {texts.quitar}
              </Button>
            )}
          </div>
          <input
            ref={archivoRef}
            type="file"
            accept={TIPOS_IMAGEN_EMPRESA.join(',')}
            aria-label={titulo}
            tabIndex={-1}
            className="sr-only"
            onChange={(e) => {
              const archivo = e.target.files?.[0];
              // Permite volver a elegir el mismo archivo.
              e.target.value = '';
              if (archivo) void elegirArchivo(tipo, archivo);
            }}
          />
        </div>
      </div>
      {children}
    </section>
  );
}

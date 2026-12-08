import { useState } from 'react';
import { API_ADMIN } from '@volador/shared/reglas';
import { Button } from '@core/ui/atoms/Button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@core/ui/primitives/dialog';
import type { AdminContent } from '@modules/admin/domain/types';
import { logoutAdmin } from '@modules/admin/services/adminApi';
import { esTexto, pedir } from '@core/api/cliente';
import { conLimiteDeError } from '@core/ui/LimiteDeError';

export interface AdminActionsProps {
  readonly urlAcceso: string;
  readonly codigoEmpresa: string;
  readonly texts: Pick<AdminContent, 'shell' | 'qr' | 'routes'>;
}

/** PNG del QR (1024 px) dibujando el SVG del backend en un canvas: sin dependencias nuevas. */
async function descargarPng(svgUrl: string, nombre: string): Promise<void> {
  const respuesta = await pedir(svgUrl, { method: 'GET' }, esTexto, { leer: 'texto' });
  if (!respuesta.ok) throw new Error('qr');
  const svg = respuesta.data;
  const blobUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('qr'));
      img.src = blobUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 1024;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = nombre;
    a.click();
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

/** Acciones globales del panel (isla): QR de acceso de los trabajadores y salir. */
function AdminActionsIsla({ urlAcceso, codigoEmpresa, texts }: AdminActionsProps) {
  const [open, setOpen] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const [saliendo, setSaliendo] = useState(false);
  const base = `qr-acceso-${codigoEmpresa.toLowerCase()}`;

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(urlAcceso);
      setCopiado(true);
    } catch {
      setCopiado(false);
    }
  };

  const salir = async () => {
    setSaliendo(true);
    await logoutAdmin();
    window.location.assign(texts.routes.ingresar);
  };

  return (
    <div className="flex items-center gap-2">
      <Button variant="outline" size="sm" icon="qr" onClick={() => setOpen(true)}>
        {texts.shell.qrButton}
      </Button>
      <Button variant="ghost" size="sm" icon="log-out" onClick={() => void salir()} disabled={saliendo}>
        {texts.shell.logout}
      </Button>

      <Dialog
        open={open}
        onOpenChange={(abierto) => {
          setOpen(abierto);
          if (!abierto) setCopiado(false);
        }}
      >
        <DialogContent className="rounded-xl bg-surface sm:max-w-md">
          <DialogHeader className="text-left">
            <DialogTitle className="text-ink">{texts.qr.title}</DialogTitle>
            <DialogDescription className="text-ink-secondary">{texts.qr.intro}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col items-center gap-3">
            <img
              src={API_ADMIN.qrAcceso}
              alt={texts.qr.alt}
              width={240}
              height={240}
              className="size-60 rounded-lg border border-line bg-surface p-2 [image-rendering:pixelated]"
            />
            <p className="w-full rounded-md border border-line bg-surface-subtle px-2 py-1.5 font-mono text-xs break-all text-zinc-700">
              {urlAcceso}
            </p>
            <p role="status" className="min-h-4 text-xs text-success">
              {copiado ? texts.qr.copiado : ''}
            </p>
          </div>
          <DialogFooter className="flex-wrap gap-2 sm:justify-start">
            <Button variant="outline" size="sm" icon="copy" onClick={() => void copiar()}>
              {texts.qr.copiar}
            </Button>
            <Button variant="outline" size="sm" icon="download" href={`${API_ADMIN.qrAcceso}?descargar=1`} download={`${base}.svg`}>
              {texts.qr.descargarSvg}
            </Button>
            <Button variant="outline" size="sm" icon="download" onClick={() => void descargarPng(API_ADMIN.qrAcceso, `${base}.png`)}>
              {texts.qr.descargarPng}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export const AdminActions = conLimiteDeError(AdminActionsIsla, 'AdminActions');

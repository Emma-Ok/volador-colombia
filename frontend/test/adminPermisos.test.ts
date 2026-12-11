import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { CertificadoAdmin } from '@volador/shared';
import { TrabajadorAcciones } from '../src/modules/admin/components/TrabajadorAcciones';
import { adminContent } from '../src/modules/admin/data/admin.data';

const { detalle, form, tipos } = adminContent;
const { acciones } = detalle;
const CERTIFICADO = { codigo: 'VC-2026-ABCDEFGH', revocado: false } as CertificadoAdmin;

const ficha = (soloLectura: boolean) =>
  renderToStaticMarkup(
    createElement(TrabajadorAcciones, {
      trabajador: { id: 'a', cedula: '123', nombre: 'Ana Ruiz', cargo: null, tipo: 'Trabajador', fechaExpedicion: null },
      certificado: CERTIFICADO,
      puedeReiniciar: true,
      soloLectura,
      texts: { detalle, form, tipos },
      networkError: '',
    }),
  );

describe('acciones de la ficha del trabajador', () => {
  it('sst: editar, reiniciar y revocar', () => {
    for (const texto of [acciones.editar, acciones.reiniciar, acciones.revocar]) expect(ficha(false)).toContain(texto);
  });

  it('solo lectura (rol consulta o persona retirada): queda ver y descargar el certificado', () => {
    const html = ficha(true);
    for (const texto of [acciones.editar, acciones.reiniciar, acciones.revocar]) expect(html).not.toContain(texto);
    for (const texto of [acciones.verPdf, acciones.descargarPdf]) expect(html).toContain(texto);
  });
});

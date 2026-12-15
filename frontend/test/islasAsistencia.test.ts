import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PreregistroFicha } from '../src/modules/admin/components/asistencias/PreregistroFicha';
import { EmpresasOrigen } from '../src/modules/admin/components/empresa/EmpresasOrigen';
import { adminAsistenciaContent } from '../src/modules/admin/data/admin.asistencia.data';
import { ReportesRefuerzo } from '../src/modules/sst/components/programa/asistencia/ReportesRefuerzo';

/** Las páginas pintan estas islas en el servidor: un proveedor que falte tumba la página completa (500). */
describe('las islas de asistencia se pintan en el servidor', () => {
  it('empresas de origen, con sus botones de ordenar y renombrar', () => {
    const empresas = ['Volador', 'Kluane'].map((nombre, i) => ({ id: `e${i}`, nombre, orden: i + 1, activo: true }));
    const html = renderToString(createElement(EmpresasOrigen, { empresas, texts: adminAsistenciaContent.empresas }));
    expect(html).toContain('Cambiar el nombre de Kluane');
  });

  it('corrección del pre-registro', () => {
    const html = renderToString(createElement(PreregistroFicha, { personaId: 'p1', texts: adminAsistenciaContent.preregistro }));
    expect(html).toContain(adminAsistenciaContent.preregistro.corregir);
  });

  it('QR y enlace de reportes debajo del formulario', () => {
    const html = renderToString(createElement(ReportesRefuerzo));
    expect(html).toContain('/api/publico/reportes/qr.svg');
    expect(html).toContain('/sst/reportes/nuevo');
  });
});

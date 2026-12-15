import { describe, expect, it } from 'vitest';
import type { ConfiguracionEmpresa } from '@volador/shared';
import { adminEmpresaContent as texts } from '../src/modules/admin/data/admin.empresa.data';
import { avisosDeFaltantes, borradorDe, cambiosDe, medidasImagen } from '../src/modules/admin/lib/empresa';

const config: ConfiguracionEmpresa = {
  nombre: 'Volador',
  nit: null,
  proyectoNombre: 'Cobrasco',
  responsableSst: { nombre: 'Responsable', cargo: 'Coordinadora SG-SST' },
  representanteLegal: { nombre: 'Representante', cargo: null },
  imagenes: {
    logo: { estado: 'cargada', version: 'a' },
    firma_sst: { estado: 'no_disponible', version: 'b' },
    firma_representante: { estado: 'sin_cargar', version: null },
  },
};

describe('logo y firmas: borrador', () => {
  it('solo envía lo que cambió, y la imagen sin el prefijo data:', () => {
    const borrador = borradorDe(config);
    expect(cambiosDe(config, borrador)).toBeNull();
    expect(cambiosDe(config, { ...borrador, cargoResponsableSst: ' Coordinadora SG-SST ' })).toBeNull();
    expect(cambiosDe(config, { ...borrador, imagenes: { logo: 'data:image/png;base64,QUJD', firma_sst: null } })).toEqual({
      imagenes: { logo: 'QUJD', firma_sst: null },
    });
    expect(cambiosDe(config, { ...borrador, cargoResponsableSst: '', cargoRepresentanteLegal: 'Gerente' })).toEqual({
      cargoResponsableSst: '',
      cargoRepresentanteLegal: 'Gerente',
    });
  });

  it('guarda el nombre del proyecto solo si cambió y no quedó vacío', () => {
    const borrador = borradorDe(config);
    expect(cambiosDe(config, { ...borrador, proyectoNombre: ' Cobrasco 2 ' })).toEqual({ proyectoNombre: 'Cobrasco 2' });
    expect(cambiosDe(config, { ...borrador, proyectoNombre: ' Cobrasco ' })).toBeNull();
    expect(cambiosDe(config, { ...borrador, proyectoNombre: '  ' })).toBeNull();
  });

  it('avisa mientras falte alguna imagen', () => {
    expect(avisosDeFaltantes(config, texts.faltan)).toEqual([
      'Falta cargar: firma del representante legal.',
      'No se pudo leer: firma del responsable SST. Vuelve a subir ese archivo.',
    ]);
    const cargada = { estado: 'cargada', version: 'x' } as const;
    const completa = { ...config, imagenes: { logo: cargada, firma_sst: cargada, firma_representante: cargada } };
    expect(avisosDeFaltantes(completa, texts.faltan)).toEqual([]);
  });

  it('reduce al lado máximo sin agrandar', () => {
    expect(medidasImagen(4800, 1200)).toEqual({ ancho: 1200, alto: 300 });
    expect(medidasImagen(300, 80)).toEqual({ ancho: 300, alto: 80 });
  });
});

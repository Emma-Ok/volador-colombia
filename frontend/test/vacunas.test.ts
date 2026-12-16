import type { ConfigVacunas, DosisVacuna } from '@volador/shared';
import { describe, expect, it } from 'vitest';
import { adminContratistasContent } from '../src/modules/admin/data/admin.contratistas.data';
import {
  accionesDosis,
  borradorValido,
  borradorVacunas,
  configVacunasDe,
  esConfigVacunas,
  hayCambiosVacunas,
  textoDosis,
} from '../src/modules/admin/lib/vacunas';
import { contratistasContent } from '../src/modules/sst/data/contratistas.data';
import { botonDosis, mensajeDosis } from '../src/modules/sst/lib/vacunas';

const dosis = (cambio: Partial<DosisVacuna>): DosisVacuna => ({
  dosis: 2,
  archivoId: null,
  fechaAplicacion: null,
  fechaEstimada: '2027-01-02',
  estado: 'programada',
  motivo: null,
  advertencias: [],
  ...cambio,
});
const CARNE = '00000000-0000-4000-8000-000000000001';

describe('revisión por dosis en el panel', () => {
  const texts = adminContratistasContent.detalle;

  it('el chip dice el estado y, sin carné, desde cuándo le toca', () => {
    expect(textoDosis(dosis({}), texts)).toBe('Programada (desde 02/01/2027)');
    expect(textoDosis(dosis({ estado: 'atrasada' }), texts)).toBe('Atrasada (desde 02/01/2027)');
    expect(textoDosis(dosis({ fechaEstimada: null }), texts)).toBe('Programada');
    expect(textoDosis(dosis({ dosis: 1, fechaEstimada: null }), texts)).toBe('Pendiente');
    expect(textoDosis(dosis({ archivoId: CARNE, estado: 'por_revisar' }), texts)).toBe('Por revisar');
  });

  it('por revisar: aprobar y rechazar; revisada: solo corregir; sin carné o sin permiso: nada', () => {
    const con = (estado: DosisVacuna['estado']) => accionesDosis(dosis({ archivoId: CARNE, estado }), true);
    expect(con('por_revisar')).toEqual({ aprobar: true, rechazar: true });
    expect(con('aprobada')).toEqual({ aprobar: false, rechazar: true });
    expect(con('rechazada')).toEqual({ aprobar: true, rechazar: false });
    expect(accionesDosis(dosis({}), true)).toEqual({ aprobar: false, rechazar: false });
    expect(accionesDosis(dosis({ archivoId: CARNE, estado: 'por_revisar' }), false)).toEqual({ aprobar: false, rechazar: false });
  });
});

describe('esquema de vacunas en Plazos', () => {
  const guardado: ConfigVacunas = { esquema: { vacuna_tetano: [null, 28, 180], vacuna_fiebre_amarilla: [null] }, margenDias: 30 };

  it('la primera dosis no se edita; ida y vuelta sin cambios', () => {
    const b = borradorVacunas(guardado);
    expect(b).toEqual({ esquema: { vacuna_tetano: ['28', '180'], vacuna_fiebre_amarilla: [] }, margen: '30' });
    expect(configVacunasDe(b)).toEqual(guardado);
    expect(hayCambiosVacunas(guardado, b)).toBe(false);
    expect(hayCambiosVacunas(guardado, { ...b, margen: '15' })).toBe(true);
    expect(esConfigVacunas(guardado)).toBe(true);
    expect(esConfigVacunas({ margenDias: 30, esquema: {} })).toBe(false);
  });

  it('no se guarda con una dosis sin días ni fuera de rango', () => {
    const b = borradorVacunas(guardado);
    expect(borradorValido(b)).toBe(true);
    expect(borradorValido({ ...b, margen: '366' })).toBe(false);
    for (const dias of ['', '-1', '2,5', '3651']) {
      expect(borradorValido({ ...b, esquema: { ...b.esquema, vacuna_fiebre_amarilla: [dias] } })).toBe(false);
    }
  });
});

describe('dosis en el portal del contratista', () => {
  const texts = contratistasContent.documentos;

  it('dice desde cuándo le toca y deja cargarla', () => {
    expect(mensajeDosis(dosis({}), texts)).toBe('Te toca desde 02/01/2027.');
    expect(mensajeDosis(dosis({ estado: 'atrasada' }), texts)).toBe('Te toca desde 02/01/2027. Carga el carné cuando te la apliquen.');
    expect(mensajeDosis(dosis({ fechaEstimada: null }), texts)).toBe('La fecha se calcula cuando cargues la dosis anterior.');
    expect(mensajeDosis(dosis({ dosis: 1, fechaEstimada: null }), texts)).toBeNull();
    expect(botonDosis(dosis({}), texts)).toBe('Cargar dosis');
  });

  it('rechazada: el motivo y volver a cargar; en revisión se reemplaza; aprobada ya no se toca', () => {
    const rechazada = dosis({ archivoId: CARNE, estado: 'rechazada', motivo: 'Borroso' });
    expect(mensajeDosis(rechazada, texts)).toBe('Motivo del rechazo: Borroso');
    expect(botonDosis(rechazada, texts)).toBe('Volver a cargar');
    expect(botonDosis(dosis({ archivoId: CARNE, estado: 'por_revisar' }), texts)).toBe('Reemplazar');
    expect(botonDosis(dosis({ archivoId: CARNE, estado: 'aprobada' }), texts)).toBeNull();
  });
});

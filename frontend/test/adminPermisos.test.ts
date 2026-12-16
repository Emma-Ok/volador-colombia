import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { CertificadoAdmin, ContratistaDetalle, SituacionPersona } from '@volador/shared';
import { ContratistaRevision } from '../src/modules/admin/components/ContratistaRevision';
import { SituacionCard } from '../src/modules/admin/components/SituacionCard';
import { TrabajadorAcciones, type GrupoAcciones } from '../src/modules/admin/components/TrabajadorAcciones';
import { adminContent } from '../src/modules/admin/data/admin.data';
import { situacionContent } from '../src/modules/admin/data/admin.situacion.data';

const { detalle, form, tipos } = adminContent;
const { acciones } = detalle;
const CERTIFICADO = { codigo: 'VC-2026-ABCDEFGH', revocado: false } as CertificadoAdmin;

const GRUPOS: readonly GrupoAcciones[] = ['editar', 'reiniciar', 'certificado'];

const accionesDe = (grupo: GrupoAcciones, soloLectura: boolean) =>
  renderToStaticMarkup(
    createElement(TrabajadorAcciones, {
      grupo,
      trabajador: { id: 'a', cedula: '123', nombre: 'Ana Ruiz', cargo: null, tipo: 'Trabajador', fechaExpedicion: null },
      certificado: CERTIFICADO,
      puedeReiniciar: true,
      soloLectura,
      texts: { detalle, form, tipos },
      networkError: '',
    }),
  );

/** Las acciones repartidas entre el encabezado y las pestañas, juntas. */
const ficha = (soloLectura: boolean) => GRUPOS.map((g) => accionesDe(g, soloLectura)).join('');

describe('acciones de la ficha del trabajador', () => {
  it('sst: cada acción en su lugar (encabezado, Capacitación y Certificados)', () => {
    expect(accionesDe('editar', false)).toContain(acciones.editar);
    expect(accionesDe('editar', false)).not.toContain(acciones.revocar);
    expect(accionesDe('reiniciar', false)).toContain(acciones.reiniciar);
    expect(accionesDe('certificado', false)).toContain(acciones.revocar);
  });

  it('solo lectura (rol consulta o persona retirada): queda ver y descargar el certificado', () => {
    const html = ficha(true);
    for (const texto of [acciones.editar, acciones.reiniciar, acciones.revocar]) expect(html).not.toContain(texto);
    for (const texto of [acciones.verPdf, acciones.descargarPdf]) expect(html).toContain(texto);
    expect(html).not.toContain('<button');
  });
});

describe('rol consulta: ninguna pestaña dibuja botones de acción', () => {
  const ACTIVA: SituacionPersona = { situacion: 'activo', esPrueba: false, fechaRetiro: null, motivoRetiro: null, retiradoPor: null };
  const contratista = {
    id: 'c',
    nombre: 'Luis Pérez',
    situacion: ACTIVA,
    requisitos: [
      {
        requisito: 'cedula',
        estado: 'enviado',
        archivos: [
          {
            id: 'x',
            tipo: 'application/pdf',
            nombre: 'cedula.pdf',
            bytes: 1000,
            dosis: null,
            fecha: null,
            subidoAt: '2026-12-01T10:00:00Z',
          },
        ],
        fechaVigencia: null,
        noPoseeMotivo: null,
        novedadAceptada: false,
        rechazoMotivo: null,
        estadoVacuna: null,
      },
      {
        requisito: 'vacuna_tetano',
        estado: 'enviado',
        archivos: [],
        fechaVigencia: null,
        noPoseeMotivo: null,
        novedadAceptada: false,
        rechazoMotivo: null,
        vacuna: {
          vacuna: 'vacuna_tetano',
          estado: 'por_revisar',
          dosis: [
            {
              dosis: 1,
              archivoId: 'y',
              fechaAplicacion: null,
              fechaEstimada: null,
              estado: 'por_revisar',
              motivo: null,
              advertencias: [],
            },
          ],
        },
      },
    ],
    documentosPendientes: [],
    certificado: null,
    faltantes: [],
    correoHabilitado: true,
  } as unknown as ContratistaDetalle;
  const requisitos = (rol: 'sst' | 'consulta') =>
    renderToStaticMarkup(createElement(ContratistaRevision, { detalle: contratista, rol, texts: adminContent.contratistas.detalle }));
  const situacion = (rol: 'sst' | 'consulta') =>
    renderToStaticMarkup(createElement(SituacionCard, { persona: { id: 'a', nombre: 'Ana Ruiz' }, situacion: ACTIVA, rol }));

  it('Datos: sin retirar ni marcar como prueba', () => {
    expect(situacion('sst')).toContain(situacionContent.tarjeta.retirar);
    expect(situacion('consulta')).not.toContain('<button');
  });

  it('Requisitos: ve el estado, sin abrir, aprobar, rechazar ni certificar', () => {
    expect(requisitos('sst')).toContain(adminContent.contratistas.detalle.aprobar);
    expect(requisitos('consulta')).toContain(adminContent.contratistas.detalle.nombres.cedula);
    expect(requisitos('consulta')).not.toContain('<button');
  });

  it('Requisitos: cada dosis se aprueba o rechaza aparte; consulta solo ve su estado', () => {
    const { aprobar, rechazar } = adminContent.contratistas.detalle;
    expect(requisitos('sst')).toContain(`aria-label="${aprobar}: Dosis 1"`);
    expect(requisitos('sst')).toContain(`aria-label="${rechazar}: Dosis 1"`);
    expect(requisitos('consulta')).toContain('data-estado-dosis="por_revisar"');
  });

  it.each(['FichaTrabajador', 'FichaContratista'])('%s: las respuestas y ampliar el plazo son solo del rol sst', (nombre) => {
    const fuente = readFileSync(new URL(`../src/modules/admin/components/ficha/${nombre}.astro`, import.meta.url), 'utf8');
    expect(fuente).toMatch(/(?:edita|rol === 'sst') \? \(\s*<RespuestasEvaluacion client:visible/);
    expect(fuente).toMatch(/puedeAmpliar=\{(?:edita|rol === 'sst') && !retirada\}/);
    expect(fuente).toMatch(/\{(?:edita|rol === 'sst') && !retirada && <PreregistroFicha/);
    expect(fuente).toMatch(/\{(?:edita|rol === 'sst') && <AsistenciasPersona/);
  });
});

import type { Actividad, SesionTrabajador } from '@volador/shared';
import { describe, expect, it } from 'vitest';
import { AppError } from '../src/dominio/errores.ts';
import type { AdminSesionActiva } from '../src/puertos/admin.ts';
import { createServices } from '../src/aplicacion/index.ts';
import {
  ADMIN,
  CODIGO,
  CONFIG_PRUEBAS,
  CONTRATISTA,
  CTR,
  CTR_FORMATOS,
  EMPRESA,
  OTRO_TRABAJADOR,
  TRABAJADOR,
  crearRepositoriosEnMemoria,
  relojEn,
  esErr,
  valor,
} from './fakes.ts';

/**
 * Editor de programas (0019): se edita el borrador; publicar crea la versión nueva; quien ya empezó sigue con la
 * suya; los requisitos del contratista toman su vigencia, "No poseo" y dosis de la versión.
 */

const admin = (rol: 'sst' | 'consulta'): AdminSesionActiva => ({
  adminId: ADMIN.id,
  email: ADMIN.email,
  nombre: ADMIN.nombre,
  empresaId: EMPRESA.id,
  empresaNombre: EMPRESA.nombre,
  codigoEmpresa: CODIGO,
  rol,
});
const SST = admin('sst');
const sesion = (t: typeof TRABAJADOR, audiencia: 'trabajador' | 'contratista'): SesionTrabajador => ({
  trabajadorId: t.id,
  empresaId: t.empresaId,
  nombre: t.nombre,
  audiencia,
});
const PDF = new TextEncoder().encode('%PDF-1.4\n%prueba\n');

function montar() {
  const reloj = relojEn('2026-12-05T15:00:00.000Z');
  const memoria = crearRepositoriosEnMemoria(reloj.ahora);
  const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
  return { ...memoria, services, editor: services.contenidoProgramas };
}

async function codigoDeError(promesa: Promise<unknown>): Promise<string> {
  const error = await promesa.then(
    (v) => (esErr(v) ? v.error : null),
    (e: unknown) => e,
  );
  if (!(error instanceof AppError)) throw new Error('se esperaba un AppError');
  return `${error.status} ${error.codigo}`;
}

const actividadesDe = (secciones: readonly { readonly actividades: readonly Actividad[] }[]) => secciones.flatMap((s) => s.actividades);
const cambiosDe = (a: Actividad) => ({ titulo: a.titulo, descripcion: a.descripcion, obligatoria: a.obligatoria });

describe('editor de programas', () => {
  it('lista los programas por audiencia; consulta no crea borradores', async () => {
    const { editor } = montar();
    const lista = await editor.listar(SST);
    expect(lista.programas.map((p) => [p.audiencia, p.publicada?.version, p.borrador])).toEqual([
      ['trabajador', 1, null],
      ['contratista', 1, null],
    ]);
    expect(await codigoDeError(editor.crearBorrador(admin('consulta'), 'trabajador'))).toBe('403 solo_lectura');
    expect(await codigoDeError(editor.moverActividad(SST, 'trabajador', CTR.cedula, 'bajar'))).toBe('409 sin_borrador');
  });

  it('subir/bajar, obligatoria y título en el borrador; publicar: quien ya empezó sigue con su versión', async () => {
    const { editor, services } = montar();
    const enCurso = sesion(TRABAJADOR, 'trabajador');
    const antes = await services.programa.obtener(enCurso); // se inscribe en la versión 1

    const conBorrador = await editor.crearBorrador(SST, 'trabajador');
    const borrador = conBorrador.borrador;
    if (!borrador) throw new Error('sin borrador');
    const [primera, segunda] = borrador.secciones[0]?.actividades ?? [];
    if (!primera || !segunda) throw new Error('sección vacía');
    const movido = await editor.moverActividad(SST, 'trabajador', segunda.id, 'subir');
    expect(movido.borrador?.secciones[0]?.actividades.map((a) => a.id).slice(0, 2)).toEqual([segunda.id, primera.id]);
    // Ya en el extremo: no cambia nada.
    await editor.moverActividad(SST, 'trabajador', segunda.id, 'subir');
    await editor.editarActividad(SST, 'trabajador', primera.id, { ...cambiosDe(primera), titulo: 'Autorización (v2)', obligatoria: false });

    // La publicada no cambió mientras se editaba.
    expect(actividadesDe(conBorrador.publicada?.secciones ?? []).find((a) => a.titulo === 'Autorización (v2)')).toBeUndefined();

    const resumen = await editor.resumen(SST, 'trabajador');
    expect(resumen).toMatchObject({ version: 2, reemplaza: 1, agregadas: [], quitadas: [], errores: [] });
    expect(resumen.modificadas.join(' ')).toContain('ahora opcional');
    expect(resumen.configuracion).toHaveLength(1);

    const publicado = await editor.publicar(SST, 'trabajador');
    expect(publicado.publicada?.version).toBe(2);
    expect(publicado.borrador).toBeNull();

    const titulos = async (s: SesionTrabajador) =>
      actividadesDe((await services.programa.obtener(s)).programa.secciones).map((a) => a.titulo);
    expect(await titulos(enCurso)).toEqual(actividadesDe(antes.programa.secciones).map((a) => a.titulo));
    expect(await titulos(sesion(OTRO_TRABAJADOR, 'trabajador'))).toContain('Autorización (v2)');
  });

  it('requisitos del contratista: agregar, quitar, vigencia en días, sin "No poseo" y dosis de vacunas', async () => {
    const { editor, services } = montar();
    const inicial = await editor.crearBorrador(SST, 'contratista');
    expect(inicial.requisitosDisponibles.map((r) => r.requisito)).toEqual([
      'arl_afiliacion',
      'aptitud_medica',
      'entrega_epp',
      'induccion_empresa',
    ]);
    const docs = actividadesDe(inicial.borrador?.secciones ?? []).filter((a) => a.tipo === 'documento');
    const cedula = docs.find((a) => a.tipo === 'documento' && a.config.requisito === 'cedula');
    const seguridad = docs.find((a) => a.tipo === 'documento' && a.config.requisito === 'seguridad_social');
    const vacunas = docs.find((a) => a.tipo === 'documento' && a.config.requisito === 'vacunas');
    if (!cedula || !seguridad || !vacunas) throw new Error('faltan requisitos');

    await editor.editarActividad(SST, 'contratista', cedula.id, {
      ...cambiosDe(cedula),
      documento: { vigenciaDias: 30, permiteNoPosee: false, dosis: null },
    });
    await editor.editarActividad(SST, 'contratista', vacunas.id, {
      ...cambiosDe(vacunas),
      documento: { vigenciaDias: null, permiteNoPosee: true, dosis: { vacuna_tetano: 2 } },
    });
    expect(
      await codigoDeError(
        editor.editarActividad(SST, 'contratista', cedula.id, {
          ...cambiosDe(cedula),
          documento: { vigenciaDias: null, permiteNoPosee: true, dosis: { vacuna_tetano: 1 } },
        }),
      ),
    ).toBe('400 cambios_no_aplican');
    await editor.quitarActividad(SST, 'contratista', seguridad.id);
    const conEpp = await valor(
      editor.agregarActividad(SST, 'contratista', {
        tipo: 'documento',
        seccionId: cedula.seccionId,
        requisito: 'entrega_epp',
      }),
    );
    expect(conEpp.requisitosDisponibles.map((r) => r.requisito)).toEqual([
      'seguridad_social',
      'arl_afiliacion',
      'aptitud_medica',
      'induccion_empresa',
    ]);
    expect(
      await codigoDeError(
        editor.agregarActividad(SST, 'contratista', { tipo: 'documento', seccionId: cedula.seccionId, requisito: 'entrega_epp' }),
      ),
    ).toBe('409 actividad_duplicada');
    expect(
      await codigoDeError(
        editor.agregarActividad(SST, 'trabajador', { tipo: 'documento', seccionId: cedula.seccionId, requisito: 'cedula' }),
      ),
    ).toBe('409 sin_borrador');

    const resumen = await editor.resumen(SST, 'contratista');
    expect(resumen.agregadas).toEqual(['Entrega de EPP']);
    expect(resumen.quitadas).toEqual(['Seguridad social']);
    await editor.publicar(SST, 'contratista');

    // El contratista (nuevo) recibe las reglas de la versión 2.
    const ctr = sesion(CONTRATISTA, 'contratista');
    const vista = await services.contratistas.documentos(ctr);
    expect(vista.requisitos.map((r) => [r.requisito, r.permiteNoPosee, r.vacuna?.dosis.length ?? null])).toEqual([
      ['cedula', false, null],
      ['vacuna_tetano', true, 2],
      ['entrega_epp', true, null],
    ]);
    expect(await codigoDeError(services.contratistas.noPosee(ctr, 'cedula', undefined))).toBe('409 no_posee_no_permitido');
    const subida = await valor(
      services.contratistas.subir(
        ctr,
        'cedula',
        { contenido: PDF, tipoDeclarado: 'application/pdf', nombre: 'cedula.pdf', clave: null },
        {},
      ),
    );
    expect(subida.requisitos.find((r) => r.requisito === 'cedula')?.fechaVigencia).toBe('2027-01-04');
    expect(
      await codigoDeError(
        services.contratistas.subir(
          ctr,
          'vacuna_tetano',
          { contenido: PDF, tipoDeclarado: 'application/pdf', nombre: 'v.pdf', clave: null },
          { dosis: 3, fecha: '2026-01-01' },
        ),
      ),
    ).toBe('400 datos_documento_invalidos');
  });

  it('no publica un módulo con evaluación sin publicar; quitar algo de lo que otra depende responde 409', async () => {
    const { editor, versiones } = montar();
    const detalle = await editor.crearBorrador(SST, 'contratista');
    const modulo = actividadesDe(detalle.borrador?.secciones ?? []).find((a) => a.tipo === 'modulo');
    if (!modulo || modulo.tipo !== 'modulo') throw new Error('sin módulo');
    // El curso del módulo se queda sin evaluación publicada.
    for (const [i, v] of versiones.entries()) if (v.cursoId === modulo.cursoId) versiones[i] = { ...v, estado: 'archivado' };
    const resumen = await editor.resumen(SST, 'contratista');
    expect(resumen.errores.join(' ')).toContain('no tiene evaluación publicada');
    expect(await codigoDeError(editor.publicar(SST, 'contratista'))).toBe('409 borrador_invalido');
    // Sin evaluación el módulo sí se puede publicar.
    await editor.editarActividad(SST, 'contratista', modulo.id, {
      ...cambiosDe(modulo),
      modulo: { cursoId: modulo.cursoId, evaluacion: false, peligros: false },
    });
    expect((await editor.resumen(SST, 'contratista')).errores).toEqual([]);
  });

  it('textos de ayuda de un formato digital: se guardan en el esquema y se auditan', async () => {
    const { editor, esquemasGuardados, auditoria, formatos } = montar();
    formatos.push({
      id: CTR_FORMATOS[0].formatoId,
      empresaId: EMPRESA.id,
      codigo: CTR_FORMATOS[0].codigo,
      titulo: 'Autorización de datos personales',
      proceso: 'Talento humano',
      version: '1',
      fechaVersion: '2026-01-01',
      esquema: {
        secciones: [
          { id: 'datos', titulo: 'Datos', campos: [{ id: 'nombre', etiqueta: 'Nombre completo', tipo: 'texto', obligatorio: true }] },
        ],
      },
    });
    const detalle = await editor.detalle(SST, 'contratista');
    const formato = detalle.formatos[0];
    const campo = formato?.campos[0];
    if (!formato || !campo) throw new Error('sin formatos digitales');
    const r = await editor.editarAyudas(SST, formato.formatoId, {
      ayudas: [{ campoId: campo.campoId, ayuda: 'Como aparece en tu cédula.' }],
    });
    expect(r.campos[0]?.ayuda).toBe('Como aparece en tu cédula.');
    expect(JSON.stringify(esquemasGuardados.get(`${EMPRESA.id}:${formato.formatoId}`))).toContain('Como aparece en tu cédula.');
    expect(auditoria.at(-1)?.accion).toBe('contenido_formato_ayudas');
    expect(await codigoDeError(editor.editarAyudas(SST, formato.formatoId, { ayudas: [{ campoId: 'no_existe', ayuda: 'x' }] }))).toBe(
      '400 cambios_no_aplican',
    );
    expect(
      await codigoDeError(editor.editarAyudas(admin('consulta'), formato.formatoId, { ayudas: [{ campoId: campo.campoId, ayuda: '' }] })),
    ).toBe('403 solo_lectura');
  });
});

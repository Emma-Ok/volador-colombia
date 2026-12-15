import type { Db } from './cliente.ts';
import type { TablesUpdate } from './database.types.ts';
import { fallo } from './comun.ts';
import { errores } from '../../dominio/errores.ts';
import { describirError, log } from '../../lib/log.ts';
import type { CambiosMarca, MarcaRepository } from '../../puertos/marca.ts';

const BUCKET_MARCA = 'empresa-marca';

function aFila({ imagenes, responsableSstCargo, representanteLegalCargo, proyectoNombre }: CambiosMarca): TablesUpdate<'empresas'> {
  return {
    ...(imagenes.logo !== undefined ? { logo_path: imagenes.logo } : {}),
    ...(imagenes.firma_sst !== undefined ? { firma_sst_path: imagenes.firma_sst } : {}),
    ...(imagenes.firma_representante !== undefined ? { firma_representante_path: imagenes.firma_representante } : {}),
    ...(responsableSstCargo !== undefined ? { responsable_sst_cargo: responsableSstCargo } : {}),
    ...(representanteLegalCargo !== undefined ? { representante_legal_cargo: representanteLegalCargo } : {}),
    ...(proyectoNombre !== undefined ? { proyecto_nombre: proyectoNombre } : {}),
  };
}

export function marcaRepository(db: Db): MarcaRepository {
  return {
    async subirImagen(path, contenido, tipo) {
      const { error } = await db.storage.from(BUCKET_MARCA).upload(path, contenido, { contentType: tipo, upsert: false });
      if (error) {
        log.error('storage_error', { operacion: 'marca.subirImagen', detalle: error.message });
        throw errores.baseDeDatos();
      }
    },
    async descargarImagen(path) {
      try {
        const { data, error } = await db.storage.from(BUCKET_MARCA).download(path);
        if (!error) return new Uint8Array(await data.arrayBuffer());
        log.error('storage_error', { operacion: 'marca.descargarImagen', detalle: error.message });
      } catch (error) {
        log.error('storage_error', { operacion: 'marca.descargarImagen', ...describirError(error) });
      }
      return null;
    },
    async guardar(empresaId, cambios) {
      const { error } = await db.from('empresas').update(aFila(cambios)).eq('id', empresaId);
      if (error) fallo('marca.guardar', error);
    },
  };
}

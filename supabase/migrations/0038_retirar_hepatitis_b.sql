-- 0038 · La hepatitis B deja de pedirse a los contratistas: quedan tétano (3 dosis) y fiebre amarilla (1).
--
-- Solo cambia la configuración (esquema de la empresa y programas). Los carnés, requisitos y revisiones que ya existan de
-- hepatitis B se conservan como histórico, y los certificados emitidos no cambian. Por eso los CHECK la siguen admitiendo.

delete from public.vacunas_esquema where vacuna = 'vacuna_hepatitis_b';

-- Versiones del programa con las dosis fijadas a mano. Si solo pedía hepatitis B, vuelve al esquema de la empresa.
update public.actividades
set config = case
  when (config -> 'dosis') - 'vacuna_hepatitis_b' = '{}'::jsonb then config - 'dosis'
  else config #- '{dosis,vacuna_hepatitis_b}'
end
where tipo = 'documento' and jsonb_typeof(config -> 'dosis') = 'object' and config -> 'dosis' ? 'vacuna_hepatitis_b';

-- Solo el texto original: uno que el responsable SST haya cambiado se respeta.
update public.actividades
set descripcion = 'Carné de cada dosis: tétano (3) y fiebre amarilla (1).'
where tipo = 'documento' and config ->> 'requisito' = 'vacunas'
  and descripcion = 'Carné de cada dosis: tétano (3), hepatitis B (3) y fiebre amarilla (1).';

// Generado desde el proyecto Supabase de dev con `pnpm db:types`. No editar a mano: regenerar tras aplicar cada
// migración en dev (docs/deploy-qa.md).
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: '17.1';
  };
  public: {
    Tables: {
      actividades: {
        Row: {
          clave: string;
          codigo: string | null;
          config: NonNullable<Json>;
          curso_id: string | null;
          depende_de: string | null;
          descripcion: string | null;
          formato_id: string | null;
          formulario_asistencia: Json | null;
          id: string;
          obligatoria: boolean;
          orden: number;
          seccion_id: string;
          tipo: string;
          titulo: string;
        };
        ComputedFields: never;
        Insert: {
          clave?: string;
          codigo?: string | null;
          config?: NonNullable<Json>;
          curso_id?: string | null;
          depende_de?: string | null;
          descripcion?: string | null;
          formato_id?: string | null;
          formulario_asistencia?: Json | null;
          id?: string;
          obligatoria?: boolean;
          orden: number;
          seccion_id: string;
          tipo: string;
          titulo: string;
        };
        Update: {
          clave?: string;
          codigo?: string | null;
          config?: NonNullable<Json>;
          curso_id?: string | null;
          depende_de?: string | null;
          descripcion?: string | null;
          formato_id?: string | null;
          formulario_asistencia?: Json | null;
          id?: string;
          obligatoria?: boolean;
          orden?: number;
          seccion_id?: string;
          tipo?: string;
          titulo?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'actividades_curso_id_fkey';
            columns: ['curso_id'];
            isOneToOne: false;
            referencedRelation: 'cursos';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'actividades_depende_de_fkey';
            columns: ['depende_de'];
            isOneToOne: false;
            referencedRelation: 'actividades';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'actividades_formato_id_fkey';
            columns: ['formato_id'];
            isOneToOne: false;
            referencedRelation: 'formatos';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'actividades_seccion_id_fkey';
            columns: ['seccion_id'];
            isOneToOne: false;
            referencedRelation: 'secciones';
            referencedColumns: ['id'];
          },
        ];
      };
      admin_enlaces: {
        Row: {
          code_verifier: string;
          created_at: string;
          email: string;
          expires_at: string;
          id: string;
        };
        ComputedFields: never;
        Insert: {
          code_verifier: string;
          created_at?: string;
          email: string;
          expires_at: string;
          id?: string;
        };
        Update: {
          code_verifier?: string;
          created_at?: string;
          email?: string;
          expires_at?: string;
          id?: string;
        };
        Relationships: [];
      };
      admin_otp_eventos: {
        Row: {
          created_at: string;
          email: string;
          id: string;
          tipo: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          email: string;
          id?: string;
          tipo: string;
        };
        Update: {
          created_at?: string;
          email?: string;
          id?: string;
          tipo?: string;
        };
        Relationships: [];
      };
      admin_sesiones: {
        Row: {
          admin_id: string;
          created_at: string;
          expires_at: string;
          id: string;
          token_hash: string;
        };
        ComputedFields: never;
        Insert: {
          admin_id: string;
          created_at?: string;
          expires_at: string;
          id?: string;
          token_hash: string;
        };
        Update: {
          admin_id?: string;
          created_at?: string;
          expires_at?: string;
          id?: string;
          token_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'admin_sesiones_admin_id_fkey';
            columns: ['admin_id'];
            isOneToOne: false;
            referencedRelation: 'admins';
            referencedColumns: ['id'];
          },
        ];
      };
      admins: {
        Row: {
          activo: boolean;
          created_at: string;
          email: string;
          empresa_id: string;
          id: string;
          nombre: string | null;
          rol: string;
        };
        ComputedFields: never;
        Insert: {
          activo?: boolean;
          created_at?: string;
          email: string;
          empresa_id: string;
          id?: string;
          nombre?: string | null;
          rol?: string;
        };
        Update: {
          activo?: boolean;
          created_at?: string;
          email?: string;
          empresa_id?: string;
          id?: string;
          nombre?: string | null;
          rol?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'admins_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
        ];
      };
      asistencia_respuestas: {
        Row: {
          actividad_id: string;
          alertas: string[];
          calificacion: Json | null;
          ciclo: number;
          creado_en: string;
          curso_id: string;
          datos_precargados: NonNullable<Json>;
          empresa_id: string;
          id: string;
          intento: number;
          respuestas: NonNullable<Json>;
          trabajador_id: string;
          valida: boolean;
        };
        ComputedFields: never;
        Insert: {
          actividad_id: string;
          alertas?: string[];
          calificacion?: Json | null;
          ciclo?: number;
          creado_en?: string;
          curso_id: string;
          datos_precargados: NonNullable<Json>;
          empresa_id: string;
          id?: string;
          intento?: number;
          respuestas: NonNullable<Json>;
          trabajador_id: string;
          valida: boolean;
        };
        Update: {
          actividad_id?: string;
          alertas?: string[];
          calificacion?: Json | null;
          ciclo?: number;
          creado_en?: string;
          curso_id?: string;
          datos_precargados?: NonNullable<Json>;
          empresa_id?: string;
          id?: string;
          intento?: number;
          respuestas?: NonNullable<Json>;
          trabajador_id?: string;
          valida?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: 'asistencia_respuestas_actividad_id_fkey';
            columns: ['actividad_id'];
            isOneToOne: false;
            referencedRelation: 'actividades';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'asistencia_respuestas_curso_id_fkey';
            columns: ['curso_id'];
            isOneToOne: false;
            referencedRelation: 'cursos';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'asistencia_respuestas_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'asistencia_respuestas_trabajador_id_fkey';
            columns: ['trabajador_id'];
            isOneToOne: false;
            referencedRelation: 'trabajadores';
            referencedColumns: ['id'];
          },
        ];
      };
      audit_log: {
        Row: {
          accion: string;
          admin_id: string | null;
          created_at: string;
          detalle: NonNullable<Json>;
          empresa_id: string;
          entidad: string;
          entidad_id: string | null;
          id: string;
          trabajador_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          accion: string;
          admin_id?: string | null;
          created_at?: string;
          detalle?: NonNullable<Json>;
          empresa_id: string;
          entidad: string;
          entidad_id?: string | null;
          id?: string;
          trabajador_id?: string | null;
        };
        Update: {
          accion?: string;
          admin_id?: string | null;
          created_at?: string;
          detalle?: NonNullable<Json>;
          empresa_id?: string;
          entidad?: string;
          entidad_id?: string | null;
          id?: string;
          trabajador_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'audit_log_admin_id_fkey';
            columns: ['admin_id'];
            isOneToOne: false;
            referencedRelation: 'admins';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'audit_log_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'audit_log_trabajador_id_fkey';
            columns: ['trabajador_id'];
            isOneToOne: false;
            referencedRelation: 'trabajadores';
            referencedColumns: ['id'];
          },
        ];
      };
      avisos_trabajador: {
        Row: {
          clave: string;
          creado_en: string;
          dia: string;
          empresa_id: string;
          enlace: string | null;
          evento: string;
          id: string;
          leido_en: string | null;
          mensaje: string;
          titulo: string;
          trabajador_id: string;
        };
        ComputedFields: never;
        Insert: {
          clave: string;
          creado_en?: string;
          dia: string;
          empresa_id: string;
          enlace?: string | null;
          evento: string;
          id?: string;
          leido_en?: string | null;
          mensaje: string;
          titulo: string;
          trabajador_id: string;
        };
        Update: {
          clave?: string;
          creado_en?: string;
          dia?: string;
          empresa_id?: string;
          enlace?: string | null;
          evento?: string;
          id?: string;
          leido_en?: string | null;
          mensaje?: string;
          titulo?: string;
          trabajador_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'avisos_trabajador_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'avisos_trabajador_trabajador_id_fkey';
            columns: ['trabajador_id'];
            isOneToOne: false;
            referencedRelation: 'trabajadores';
            referencedColumns: ['id'];
          },
        ];
      };
      certificado_consecutivos: {
        Row: {
          prefijo: string;
          ultimo: number;
        };
        ComputedFields: never;
        Insert: {
          prefijo: string;
          ultimo?: number;
        };
        Update: {
          prefijo?: string;
          ultimo?: number;
        };
        Relationships: [];
      };
      certificado_vencimientos: {
        Row: {
          certificado_id: string;
          created_at: string;
          vence_el: string;
        };
        ComputedFields: never;
        Insert: {
          certificado_id: string;
          created_at?: string;
          vence_el: string;
        };
        Update: {
          certificado_id?: string;
          created_at?: string;
          vence_el?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'certificado_vencimientos_certificado_id_fkey';
            columns: ['certificado_id'];
            isOneToOne: true;
            referencedRelation: 'certificados';
            referencedColumns: ['id'];
          },
        ];
      };
      certificados: {
        Row: {
          archivado_at: string | null;
          ciclo: number;
          codigo: string;
          curso_id: string;
          datos: NonNullable<Json>;
          emitido_at: string;
          id: string;
          intento_id: string;
          pdf_path: string | null;
          programa_id: string | null;
          revocado: boolean;
          revocado_at: string | null;
          revocado_motivo: string | null;
          trabajador_id: string;
          vence_el: string | null;
        };
        ComputedFields: never;
        Insert: {
          archivado_at?: string | null;
          ciclo?: number;
          codigo: string;
          curso_id: string;
          datos: NonNullable<Json>;
          emitido_at?: string;
          id?: string;
          intento_id: string;
          pdf_path?: string | null;
          programa_id?: string | null;
          revocado?: boolean;
          revocado_at?: string | null;
          revocado_motivo?: string | null;
          trabajador_id: string;
          vence_el?: string | null;
        };
        Update: {
          archivado_at?: string | null;
          ciclo?: number;
          codigo?: string;
          curso_id?: string;
          datos?: NonNullable<Json>;
          emitido_at?: string;
          id?: string;
          intento_id?: string;
          pdf_path?: string | null;
          programa_id?: string | null;
          revocado?: boolean;
          revocado_at?: string | null;
          revocado_motivo?: string | null;
          trabajador_id?: string;
          vence_el?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'certificados_curso_id_fkey';
            columns: ['curso_id'];
            isOneToOne: false;
            referencedRelation: 'cursos';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'certificados_intento_id_fkey';
            columns: ['intento_id'];
            isOneToOne: false;
            referencedRelation: 'intentos';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'certificados_programa_id_fkey';
            columns: ['programa_id'];
            isOneToOne: false;
            referencedRelation: 'programas';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'certificados_trabajador_id_fkey';
            columns: ['trabajador_id'];
            isOneToOne: false;
            referencedRelation: 'trabajadores';
            referencedColumns: ['id'];
          },
        ];
      };
      contratista_archivos: {
        Row: {
          bytes: number;
          clave_idempotencia: string | null;
          created_at: string;
          dosis: number | null;
          fecha_dosis: string | null;
          id: string;
          metadatos: NonNullable<Json>;
          mime: string;
          nombre_original: string;
          path: string;
          requisito: string;
          sha256: string;
          trabajador_id: string;
        };
        ComputedFields: never;
        Insert: {
          bytes: number;
          clave_idempotencia?: string | null;
          created_at?: string;
          dosis?: number | null;
          fecha_dosis?: string | null;
          id?: string;
          metadatos?: NonNullable<Json>;
          mime: string;
          nombre_original: string;
          path: string;
          requisito: string;
          sha256: string;
          trabajador_id: string;
        };
        Update: {
          bytes?: number;
          clave_idempotencia?: string | null;
          created_at?: string;
          dosis?: number | null;
          fecha_dosis?: string | null;
          id?: string;
          metadatos?: NonNullable<Json>;
          mime?: string;
          nombre_original?: string;
          path?: string;
          requisito?: string;
          sha256?: string;
          trabajador_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'contratista_archivos_trabajador_id_fkey';
            columns: ['trabajador_id'];
            isOneToOne: false;
            referencedRelation: 'trabajadores';
            referencedColumns: ['id'];
          },
        ];
      };
      contratista_dosis_revision: {
        Row: {
          archivo_id: string;
          estado: string;
          id: string;
          motivo: string | null;
          revisado_en: string;
          revisado_por: string | null;
        };
        ComputedFields: never;
        Insert: {
          archivo_id: string;
          estado: string;
          id?: string;
          motivo?: string | null;
          revisado_en?: string;
          revisado_por?: string | null;
        };
        Update: {
          archivo_id?: string;
          estado?: string;
          id?: string;
          motivo?: string | null;
          revisado_en?: string;
          revisado_por?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'contratista_dosis_revision_archivo_id_fkey';
            columns: ['archivo_id'];
            isOneToOne: true;
            referencedRelation: 'contratista_archivos';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'contratista_dosis_revision_revisado_por_fkey';
            columns: ['revisado_por'];
            isOneToOne: false;
            referencedRelation: 'admins';
            referencedColumns: ['id'];
          },
        ];
      };
      contratista_requisitos: {
        Row: {
          created_at: string;
          enviado_at: string | null;
          estado: string;
          fecha_vigencia: string | null;
          id: string;
          no_posee_motivo: string | null;
          novedad_aceptada_at: string | null;
          novedad_aceptada_por: string | null;
          novedad_at: string | null;
          rechazo_motivo: string | null;
          requisito: string;
          revisado_at: string | null;
          revisado_por: string | null;
          sensible: boolean;
          trabajador_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          enviado_at?: string | null;
          estado?: string;
          fecha_vigencia?: string | null;
          id?: string;
          no_posee_motivo?: string | null;
          novedad_aceptada_at?: string | null;
          novedad_aceptada_por?: string | null;
          novedad_at?: string | null;
          rechazo_motivo?: string | null;
          requisito: string;
          revisado_at?: string | null;
          revisado_por?: string | null;
          sensible?: boolean;
          trabajador_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          enviado_at?: string | null;
          estado?: string;
          fecha_vigencia?: string | null;
          id?: string;
          no_posee_motivo?: string | null;
          novedad_aceptada_at?: string | null;
          novedad_aceptada_por?: string | null;
          novedad_at?: string | null;
          rechazo_motivo?: string | null;
          requisito?: string;
          revisado_at?: string | null;
          revisado_por?: string | null;
          sensible?: boolean;
          trabajador_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'contratista_requisitos_novedad_aceptada_por_fkey';
            columns: ['novedad_aceptada_por'];
            isOneToOne: false;
            referencedRelation: 'admins';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'contratista_requisitos_revisado_por_fkey';
            columns: ['revisado_por'];
            isOneToOne: false;
            referencedRelation: 'admins';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'contratista_requisitos_trabajador_id_fkey';
            columns: ['trabajador_id'];
            isOneToOne: false;
            referencedRelation: 'trabajadores';
            referencedColumns: ['id'];
          },
        ];
      };
      cursos: {
        Row: {
          activo: boolean;
          created_at: string;
          duracion_seg: number | null;
          empresa_id: string;
          id: string;
          porcentaje_minimo: number;
          requiere_peligros: boolean;
          subtitulo: string | null;
          titulo: string;
          video_id: string | null;
          video_url: string | null;
        };
        ComputedFields: never;
        Insert: {
          activo?: boolean;
          created_at?: string;
          duracion_seg?: number | null;
          empresa_id: string;
          id?: string;
          porcentaje_minimo?: number;
          requiere_peligros?: boolean;
          subtitulo?: string | null;
          titulo: string;
          video_id?: string | null;
          video_url?: string | null;
        };
        Update: {
          activo?: boolean;
          created_at?: string;
          duracion_seg?: number | null;
          empresa_id?: string;
          id?: string;
          porcentaje_minimo?: number;
          requiere_peligros?: boolean;
          subtitulo?: string | null;
          titulo?: string;
          video_id?: string | null;
          video_url?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'cursos_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'cursos_video_id_fkey';
            columns: ['video_id'];
            isOneToOne: false;
            referencedRelation: 'videos';
            referencedColumns: ['id'];
          },
        ];
      };
      empresa_ajustes: {
        Row: {
          aviso_dias_antes: number;
          aviso_vencimiento_dias: number;
          canal_reporte: string;
          canal_reporte_url: string | null;
          certificado_vigencia_meses: number;
          dias_para_completar: number | null;
          empresa_id: string;
          margen_atraso_vacuna_dias: number;
          recordatorio_cada_dias: number;
          reinduccion_refirma_formatos: boolean;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          aviso_dias_antes?: number;
          aviso_vencimiento_dias?: number;
          canal_reporte?: string;
          canal_reporte_url?: string | null;
          certificado_vigencia_meses?: number;
          dias_para_completar?: number | null;
          empresa_id: string;
          margen_atraso_vacuna_dias?: number;
          recordatorio_cada_dias?: number;
          reinduccion_refirma_formatos?: boolean;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          aviso_dias_antes?: number;
          aviso_vencimiento_dias?: number;
          canal_reporte?: string;
          canal_reporte_url?: string | null;
          certificado_vigencia_meses?: number;
          dias_para_completar?: number | null;
          empresa_id?: string;
          margen_atraso_vacuna_dias?: number;
          recordatorio_cada_dias?: number;
          reinduccion_refirma_formatos?: boolean;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'empresa_ajustes_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: true;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'empresa_ajustes_updated_by_fkey';
            columns: ['updated_by'];
            isOneToOne: false;
            referencedRelation: 'admins';
            referencedColumns: ['id'];
          },
        ];
      };
      empresas: {
        Row: {
          codigo_acceso: string;
          created_at: string;
          firma_representante_path: string | null;
          firma_representante_url: string | null;
          firma_sst_path: string | null;
          firma_sst_url: string | null;
          id: string;
          logo_path: string | null;
          logo_url: string | null;
          nit: string | null;
          nombre: string;
          proyecto_nombre: string;
          representante_legal: string | null;
          representante_legal_cargo: string | null;
          responsable_sst: string | null;
          responsable_sst_cargo: string | null;
        };
        ComputedFields: never;
        Insert: {
          codigo_acceso: string;
          created_at?: string;
          firma_representante_path?: string | null;
          firma_representante_url?: string | null;
          firma_sst_path?: string | null;
          firma_sst_url?: string | null;
          id?: string;
          logo_path?: string | null;
          logo_url?: string | null;
          nit?: string | null;
          nombre: string;
          proyecto_nombre?: string;
          representante_legal?: string | null;
          representante_legal_cargo?: string | null;
          responsable_sst?: string | null;
          responsable_sst_cargo?: string | null;
        };
        Update: {
          codigo_acceso?: string;
          created_at?: string;
          firma_representante_path?: string | null;
          firma_representante_url?: string | null;
          firma_sst_path?: string | null;
          firma_sst_url?: string | null;
          id?: string;
          logo_path?: string | null;
          logo_url?: string | null;
          nit?: string | null;
          nombre?: string;
          proyecto_nombre?: string;
          representante_legal?: string | null;
          representante_legal_cargo?: string | null;
          responsable_sst?: string | null;
          responsable_sst_cargo?: string | null;
        };
        Relationships: [];
      };
      empresas_contratistas: {
        Row: {
          created_at: string;
          empresa_id: string;
          id: string;
          nit: string;
          nombre: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          empresa_id: string;
          id?: string;
          nit: string;
          nombre: string;
        };
        Update: {
          created_at?: string;
          empresa_id?: string;
          id?: string;
          nit?: string;
          nombre?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'empresas_contratistas_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
        ];
      };
      empresas_origen: {
        Row: {
          activo: boolean;
          creado_en: string;
          empresa_id: string;
          id: string;
          nombre: string;
          orden: number;
        };
        ComputedFields: never;
        Insert: {
          activo?: boolean;
          creado_en?: string;
          empresa_id: string;
          id?: string;
          nombre: string;
          orden?: number;
        };
        Update: {
          activo?: boolean;
          creado_en?: string;
          empresa_id?: string;
          id?: string;
          nombre?: string;
          orden?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'empresas_origen_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
        ];
      };
      evaluacion_asignaciones: {
        Row: {
          ciclo: number;
          created_at: string;
          curso_id: string;
          trabajador_id: string;
          version_id: string;
        };
        ComputedFields: never;
        Insert: {
          ciclo?: number;
          created_at?: string;
          curso_id: string;
          trabajador_id: string;
          version_id: string;
        };
        Update: {
          ciclo?: number;
          created_at?: string;
          curso_id?: string;
          trabajador_id?: string;
          version_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'evaluacion_asignaciones_trabajador_id_fkey';
            columns: ['trabajador_id'];
            isOneToOne: false;
            referencedRelation: 'trabajadores';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'evaluacion_asignaciones_version_fk';
            columns: ['version_id', 'curso_id'];
            isOneToOne: false;
            referencedRelation: 'evaluacion_versiones';
            referencedColumns: ['id', 'curso_id'];
          },
        ];
      };
      evaluacion_versiones: {
        Row: {
          archivado_at: string | null;
          basada_en: string | null;
          creado_por: string | null;
          created_at: string;
          curso_id: string;
          estado: string;
          id: string;
          max_intentos: number;
          modo_nota: string;
          nota_minima: number;
          orden_fijo: boolean;
          preguntas_por_intento: number;
          publicado_at: string | null;
          publicado_por: string | null;
          updated_at: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          archivado_at?: string | null;
          basada_en?: string | null;
          creado_por?: string | null;
          created_at?: string;
          curso_id: string;
          estado?: string;
          id?: string;
          max_intentos: number;
          modo_nota?: string;
          nota_minima: number;
          orden_fijo?: boolean;
          preguntas_por_intento: number;
          publicado_at?: string | null;
          publicado_por?: string | null;
          updated_at?: string;
          version: number;
        };
        Update: {
          archivado_at?: string | null;
          basada_en?: string | null;
          creado_por?: string | null;
          created_at?: string;
          curso_id?: string;
          estado?: string;
          id?: string;
          max_intentos?: number;
          modo_nota?: string;
          nota_minima?: number;
          orden_fijo?: boolean;
          preguntas_por_intento?: number;
          publicado_at?: string | null;
          publicado_por?: string | null;
          updated_at?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'evaluacion_versiones_basada_en_fkey';
            columns: ['basada_en'];
            isOneToOne: false;
            referencedRelation: 'evaluacion_versiones';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'evaluacion_versiones_creado_por_fkey';
            columns: ['creado_por'];
            isOneToOne: false;
            referencedRelation: 'admins';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'evaluacion_versiones_curso_id_fkey';
            columns: ['curso_id'];
            isOneToOne: false;
            referencedRelation: 'cursos';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'evaluacion_versiones_publicado_por_fkey';
            columns: ['publicado_por'];
            isOneToOne: false;
            referencedRelation: 'admins';
            referencedColumns: ['id'];
          },
        ];
      };
      formatos: {
        Row: {
          activo: boolean;
          codigo: string;
          created_at: string;
          empresa_id: string;
          esquema: NonNullable<Json>;
          fecha_version: string;
          id: string;
          proceso: string;
          titulo: string;
          version: string;
        };
        ComputedFields: never;
        Insert: {
          activo?: boolean;
          codigo: string;
          created_at?: string;
          empresa_id: string;
          esquema: NonNullable<Json>;
          fecha_version: string;
          id?: string;
          proceso: string;
          titulo: string;
          version: string;
        };
        Update: {
          activo?: boolean;
          codigo?: string;
          created_at?: string;
          empresa_id?: string;
          esquema?: NonNullable<Json>;
          fecha_version?: string;
          id?: string;
          proceso?: string;
          titulo?: string;
          version?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'formatos_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
        ];
      };
      formatos_respuestas: {
        Row: {
          ciclo: number;
          datos: NonNullable<Json>;
          enviado_at: string;
          firma_nombre: string | null;
          firma_path: string | null;
          firma_tipo: string;
          formato_id: string;
          hash_sha256: string;
          id: string;
          ip_hash: string;
          pdf_path: string;
          programa_id: string | null;
          trabajador_id: string;
          user_agent: string | null;
        };
        ComputedFields: never;
        Insert: {
          ciclo?: number;
          datos: NonNullable<Json>;
          enviado_at?: string;
          firma_nombre?: string | null;
          firma_path?: string | null;
          firma_tipo?: string;
          formato_id: string;
          hash_sha256: string;
          id?: string;
          ip_hash: string;
          pdf_path: string;
          programa_id?: string | null;
          trabajador_id: string;
          user_agent?: string | null;
        };
        Update: {
          ciclo?: number;
          datos?: NonNullable<Json>;
          enviado_at?: string;
          firma_nombre?: string | null;
          firma_path?: string | null;
          firma_tipo?: string;
          formato_id?: string;
          hash_sha256?: string;
          id?: string;
          ip_hash?: string;
          pdf_path?: string;
          programa_id?: string | null;
          trabajador_id?: string;
          user_agent?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'formatos_respuestas_formato_id_fkey';
            columns: ['formato_id'];
            isOneToOne: false;
            referencedRelation: 'formatos';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'formatos_respuestas_programa_id_fkey';
            columns: ['programa_id'];
            isOneToOne: false;
            referencedRelation: 'programas';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'formatos_respuestas_trabajador_id_fkey';
            columns: ['trabajador_id'];
            isOneToOne: false;
            referencedRelation: 'trabajadores';
            referencedColumns: ['id'];
          },
        ];
      };
      identificacion_items: {
        Row: {
          control_sugerido: string | null;
          descripcion: string | null;
          id: string;
          identificacion_id: string;
          nivel_percibido: string;
          peligro_id: string;
        };
        ComputedFields: never;
        Insert: {
          control_sugerido?: string | null;
          descripcion?: string | null;
          id?: string;
          identificacion_id: string;
          nivel_percibido: string;
          peligro_id: string;
        };
        Update: {
          control_sugerido?: string | null;
          descripcion?: string | null;
          id?: string;
          identificacion_id?: string;
          nivel_percibido?: string;
          peligro_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'identificacion_items_identificacion_id_fkey';
            columns: ['identificacion_id'];
            isOneToOne: false;
            referencedRelation: 'identificaciones_peligros';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'identificacion_items_peligro_id_fkey';
            columns: ['peligro_id'];
            isOneToOne: false;
            referencedRelation: 'peligros_catalogo';
            referencedColumns: ['id'];
          },
        ];
      };
      identificaciones_peligros: {
        Row: {
          actividad: string;
          area: string;
          ciclo: number;
          created_at: string;
          curso_id: string;
          datos_persona: Json | null;
          id: string;
          observaciones: string | null;
          respuestas: Json | null;
          trabajador_id: string;
        };
        ComputedFields: never;
        Insert: {
          actividad: string;
          area: string;
          ciclo?: number;
          created_at?: string;
          curso_id: string;
          datos_persona?: Json | null;
          id?: string;
          observaciones?: string | null;
          respuestas?: Json | null;
          trabajador_id: string;
        };
        Update: {
          actividad?: string;
          area?: string;
          ciclo?: number;
          created_at?: string;
          curso_id?: string;
          datos_persona?: Json | null;
          id?: string;
          observaciones?: string | null;
          respuestas?: Json | null;
          trabajador_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'identificaciones_peligros_curso_id_fkey';
            columns: ['curso_id'];
            isOneToOne: false;
            referencedRelation: 'cursos';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'identificaciones_peligros_trabajador_id_fkey';
            columns: ['trabajador_id'];
            isOneToOne: false;
            referencedRelation: 'trabajadores';
            referencedColumns: ['id'];
          },
        ];
      };
      intentos: {
        Row: {
          aprobado: boolean | null;
          archivado: boolean;
          ciclo: number;
          curso_id: string;
          finalizado_at: string | null;
          id: string;
          iniciado_at: string;
          preguntas_ids: string[];
          puntaje: number | null;
          total: number | null;
          trabajador_id: string;
          version_id: string;
        };
        ComputedFields: never;
        Insert: {
          aprobado?: boolean | null;
          archivado?: boolean;
          ciclo?: number;
          curso_id: string;
          finalizado_at?: string | null;
          id?: string;
          iniciado_at?: string;
          preguntas_ids: string[];
          puntaje?: number | null;
          total?: number | null;
          trabajador_id: string;
          version_id: string;
        };
        Update: {
          aprobado?: boolean | null;
          archivado?: boolean;
          ciclo?: number;
          curso_id?: string;
          finalizado_at?: string | null;
          id?: string;
          iniciado_at?: string;
          preguntas_ids?: string[];
          puntaje?: number | null;
          total?: number | null;
          trabajador_id?: string;
          version_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'intentos_curso_id_fkey';
            columns: ['curso_id'];
            isOneToOne: false;
            referencedRelation: 'cursos';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'intentos_trabajador_id_fkey';
            columns: ['trabajador_id'];
            isOneToOne: false;
            referencedRelation: 'trabajadores';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'intentos_version_fk';
            columns: ['version_id', 'curso_id'];
            isOneToOne: false;
            referencedRelation: 'evaluacion_versiones';
            referencedColumns: ['id', 'curso_id'];
          },
        ];
      };
      login_eventos: {
        Row: {
          cedula_hash: string | null;
          cedula_mascara: string | null;
          clave_hash: string;
          created_at: string;
          id: string;
          motivo: string | null;
        };
        ComputedFields: never;
        Insert: {
          cedula_hash?: string | null;
          cedula_mascara?: string | null;
          clave_hash: string;
          created_at?: string;
          id?: string;
          motivo?: string | null;
        };
        Update: {
          cedula_hash?: string | null;
          cedula_mascara?: string | null;
          clave_hash?: string;
          created_at?: string;
          id?: string;
          motivo?: string | null;
        };
        Relationships: [];
      };
      notificacion_reglas: {
        Row: {
          activa: boolean;
          admins_destino: string[];
          created_at: string;
          destinatarios: string;
          empresa_id: string;
          evento: string;
          id: string;
          mensaje_plantilla: string;
          parametros: NonNullable<Json>;
          prioridad: string;
          titulo_plantilla: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          activa?: boolean;
          admins_destino?: string[];
          created_at?: string;
          destinatarios?: string;
          empresa_id: string;
          evento: string;
          id?: string;
          mensaje_plantilla: string;
          parametros?: NonNullable<Json>;
          prioridad?: string;
          titulo_plantilla: string;
          updated_at?: string;
        };
        Update: {
          activa?: boolean;
          admins_destino?: string[];
          created_at?: string;
          destinatarios?: string;
          empresa_id?: string;
          evento?: string;
          id?: string;
          mensaje_plantilla?: string;
          parametros?: NonNullable<Json>;
          prioridad?: string;
          titulo_plantilla?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'notificacion_reglas_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
        ];
      };
      notificaciones: {
        Row: {
          admin_id: string;
          clave: string | null;
          creada_en: string;
          empresa_id: string;
          enlace: string | null;
          entidad_id: string | null;
          entidad_tipo: string | null;
          evento: string;
          id: string;
          leida_en: string | null;
          mensaje: string;
          prioridad: string;
          regla_id: string | null;
          titulo: string;
        };
        ComputedFields: never;
        Insert: {
          admin_id: string;
          clave?: string | null;
          creada_en?: string;
          empresa_id: string;
          enlace?: string | null;
          entidad_id?: string | null;
          entidad_tipo?: string | null;
          evento: string;
          id?: string;
          leida_en?: string | null;
          mensaje: string;
          prioridad: string;
          regla_id?: string | null;
          titulo: string;
        };
        Update: {
          admin_id?: string;
          clave?: string | null;
          creada_en?: string;
          empresa_id?: string;
          enlace?: string | null;
          entidad_id?: string | null;
          entidad_tipo?: string | null;
          evento?: string;
          id?: string;
          leida_en?: string | null;
          mensaje?: string;
          prioridad?: string;
          regla_id?: string | null;
          titulo?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'notificaciones_admin_id_fkey';
            columns: ['admin_id'];
            isOneToOne: false;
            referencedRelation: 'admins';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'notificaciones_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'notificaciones_regla_id_fkey';
            columns: ['regla_id'];
            isOneToOne: false;
            referencedRelation: 'notificacion_reglas';
            referencedColumns: ['id'];
          },
        ];
      };
      opciones: {
        Row: {
          es_correcta: boolean;
          fija: boolean;
          grupo: string | null;
          id: string;
          orden: number | null;
          pregunta_id: string;
          texto: string;
        };
        ComputedFields: never;
        Insert: {
          es_correcta?: boolean;
          fija?: boolean;
          grupo?: string | null;
          id?: string;
          orden?: number | null;
          pregunta_id: string;
          texto: string;
        };
        Update: {
          es_correcta?: boolean;
          fija?: boolean;
          grupo?: string | null;
          id?: string;
          orden?: number | null;
          pregunta_id?: string;
          texto?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'opciones_pregunta_id_fkey';
            columns: ['pregunta_id'];
            isOneToOne: false;
            referencedRelation: 'preguntas';
            referencedColumns: ['id'];
          },
        ];
      };
      peligros_catalogo: {
        Row: {
          activo: boolean;
          categoria: string;
          id: string;
          nombre: string;
          orden: number | null;
        };
        ComputedFields: never;
        Insert: {
          activo?: boolean;
          categoria: string;
          id?: string;
          nombre: string;
          orden?: number | null;
        };
        Update: {
          activo?: boolean;
          categoria?: string;
          id?: string;
          nombre?: string;
          orden?: number | null;
        };
        Relationships: [];
      };
      preguntas: {
        Row: {
          activa: boolean;
          ayuda: string | null;
          califica: boolean;
          curso_id: string;
          enunciado: string;
          es_prueba: boolean;
          grupos: Json | null;
          id: string;
          orden: number | null;
          puntos: number;
          seleccionar: number | null;
          tipo: string;
          version_id: string;
        };
        ComputedFields: never;
        Insert: {
          activa?: boolean;
          ayuda?: string | null;
          califica?: boolean;
          curso_id: string;
          enunciado: string;
          es_prueba?: boolean;
          grupos?: Json | null;
          id?: string;
          orden?: number | null;
          puntos?: number;
          seleccionar?: number | null;
          tipo?: string;
          version_id: string;
        };
        Update: {
          activa?: boolean;
          ayuda?: string | null;
          califica?: boolean;
          curso_id?: string;
          enunciado?: string;
          es_prueba?: boolean;
          grupos?: Json | null;
          id?: string;
          orden?: number | null;
          puntos?: number;
          seleccionar?: number | null;
          tipo?: string;
          version_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'preguntas_curso_id_fkey';
            columns: ['curso_id'];
            isOneToOne: false;
            referencedRelation: 'cursos';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'preguntas_version_fk';
            columns: ['version_id', 'curso_id'];
            isOneToOne: false;
            referencedRelation: 'evaluacion_versiones';
            referencedColumns: ['id', 'curso_id'];
          },
        ];
      };
      programa_inscripciones: {
        Row: {
          audiencia: string;
          ciclo: number;
          created_at: string;
          fecha_limite: string | null;
          programa_id: string;
          trabajador_id: string;
        };
        ComputedFields: never;
        Insert: {
          audiencia: string;
          ciclo?: number;
          created_at?: string;
          fecha_limite?: string | null;
          programa_id: string;
          trabajador_id: string;
        };
        Update: {
          audiencia?: string;
          ciclo?: number;
          created_at?: string;
          fecha_limite?: string | null;
          programa_id?: string;
          trabajador_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'programa_inscripciones_programa_fk';
            columns: ['programa_id', 'audiencia'];
            isOneToOne: false;
            referencedRelation: 'programas';
            referencedColumns: ['id', 'audiencia'];
          },
          {
            foreignKeyName: 'programa_inscripciones_trabajador_id_fkey';
            columns: ['trabajador_id'];
            isOneToOne: false;
            referencedRelation: 'trabajadores';
            referencedColumns: ['id'];
          },
        ];
      };
      programas: {
        Row: {
          activo: boolean | null;
          archivado_at: string | null;
          audiencia: string;
          basado_en: string | null;
          creado_por: string | null;
          created_at: string;
          empresa_id: string;
          estado: string;
          id: string;
          intensidad_horas: number | null;
          nombre: string;
          proyecto: string | null;
          publicado_at: string | null;
          publicado_por: string | null;
          updated_at: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          activo?: never;
          archivado_at?: string | null;
          audiencia?: string;
          basado_en?: string | null;
          creado_por?: string | null;
          created_at?: string;
          empresa_id: string;
          estado?: string;
          id?: string;
          intensidad_horas?: number | null;
          nombre: string;
          proyecto?: string | null;
          publicado_at?: string | null;
          publicado_por?: string | null;
          updated_at?: string;
          version: number;
        };
        Update: {
          activo?: never;
          archivado_at?: string | null;
          audiencia?: string;
          basado_en?: string | null;
          creado_por?: string | null;
          created_at?: string;
          empresa_id?: string;
          estado?: string;
          id?: string;
          intensidad_horas?: number | null;
          nombre?: string;
          proyecto?: string | null;
          publicado_at?: string | null;
          publicado_por?: string | null;
          updated_at?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'programas_basado_en_fkey';
            columns: ['basado_en'];
            isOneToOne: false;
            referencedRelation: 'programas';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'programas_creado_por_fkey';
            columns: ['creado_por'];
            isOneToOne: false;
            referencedRelation: 'admins';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'programas_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'programas_publicado_por_fkey';
            columns: ['publicado_por'];
            isOneToOne: false;
            referencedRelation: 'admins';
            referencedColumns: ['id'];
          },
        ];
      };
      progreso_actividad: {
        Row: {
          actividad_id: string;
          ciclo: number;
          completada_at: string | null;
          datos: NonNullable<Json>;
          estado: string;
          id: string;
          trabajador_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          actividad_id: string;
          ciclo?: number;
          completada_at?: string | null;
          datos?: NonNullable<Json>;
          estado?: string;
          id?: string;
          trabajador_id: string;
          updated_at?: string;
        };
        Update: {
          actividad_id?: string;
          ciclo?: number;
          completada_at?: string | null;
          datos?: NonNullable<Json>;
          estado?: string;
          id?: string;
          trabajador_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'progreso_actividad_actividad_id_fkey';
            columns: ['actividad_id'];
            isOneToOne: false;
            referencedRelation: 'actividades';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'progreso_actividad_trabajador_id_fkey';
            columns: ['trabajador_id'];
            isOneToOne: false;
            referencedRelation: 'trabajadores';
            referencedColumns: ['id'];
          },
        ];
      };
      progreso_video: {
        Row: {
          ciclo: number;
          completado_at: string | null;
          curso_id: string;
          id: string;
          max_posicion: number;
          porcentaje: number;
          segundos_vistos: number;
          trabajador_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          ciclo?: number;
          completado_at?: string | null;
          curso_id: string;
          id?: string;
          max_posicion?: number;
          porcentaje?: number;
          segundos_vistos?: number;
          trabajador_id: string;
          updated_at?: string;
        };
        Update: {
          ciclo?: number;
          completado_at?: string | null;
          curso_id?: string;
          id?: string;
          max_posicion?: number;
          porcentaje?: number;
          segundos_vistos?: number;
          trabajador_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'progreso_video_curso_id_fkey';
            columns: ['curso_id'];
            isOneToOne: false;
            referencedRelation: 'cursos';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'progreso_video_trabajador_id_fkey';
            columns: ['trabajador_id'];
            isOneToOne: false;
            referencedRelation: 'trabajadores';
            referencedColumns: ['id'];
          },
        ];
      };
      reporte_categorias: {
        Row: {
          activa: boolean;
          created_at: string;
          descripcion: string | null;
          empresa_id: string;
          id: string;
          nombre: string;
          orden: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          activa?: boolean;
          created_at?: string;
          descripcion?: string | null;
          empresa_id: string;
          id?: string;
          nombre: string;
          orden?: number;
          updated_at?: string;
        };
        Update: {
          activa?: boolean;
          created_at?: string;
          descripcion?: string | null;
          empresa_id?: string;
          id?: string;
          nombre?: string;
          orden?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'reporte_categorias_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
        ];
      };
      reporte_eventos: {
        Row: {
          admin_id: string | null;
          antes: Json | null;
          comentario: string | null;
          created_at: string;
          despues: Json | null;
          empresa_id: string;
          id: string;
          reporte_id: string;
          tipo: string;
        };
        ComputedFields: never;
        Insert: {
          admin_id?: string | null;
          antes?: Json | null;
          comentario?: string | null;
          created_at?: string;
          despues?: Json | null;
          empresa_id: string;
          id?: string;
          reporte_id: string;
          tipo: string;
        };
        Update: {
          admin_id?: string | null;
          antes?: Json | null;
          comentario?: string | null;
          created_at?: string;
          despues?: Json | null;
          empresa_id?: string;
          id?: string;
          reporte_id?: string;
          tipo?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'reporte_eventos_admin_id_fkey';
            columns: ['admin_id'];
            isOneToOne: false;
            referencedRelation: 'admins';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reporte_eventos_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reporte_eventos_reporte_id_fkey';
            columns: ['reporte_id'];
            isOneToOne: false;
            referencedRelation: 'reportes_condicion';
            referencedColumns: ['id'];
          },
        ];
      };
      reportes_condicion: {
        Row: {
          accion_correctiva: string | null;
          categoria_id: string;
          cerrado_en: string | null;
          clave_idempotencia: string | null;
          consecutivo: string;
          created_at: string;
          descripcion: string;
          empresa_id: string;
          estado: string;
          fecha_compromiso: string | null;
          foto_bytes: number | null;
          foto_clave: string | null;
          foto_mime: string | null;
          foto_path: string | null;
          id: string;
          lugar: string;
          responsable_admin_id: string | null;
          sede: string | null;
          tipo: string;
          trabajador_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          accion_correctiva?: string | null;
          categoria_id: string;
          cerrado_en?: string | null;
          clave_idempotencia?: string | null;
          consecutivo?: string;
          created_at?: string;
          descripcion: string;
          empresa_id: string;
          estado?: string;
          fecha_compromiso?: string | null;
          foto_bytes?: number | null;
          foto_clave?: string | null;
          foto_mime?: string | null;
          foto_path?: string | null;
          id?: string;
          lugar: string;
          responsable_admin_id?: string | null;
          sede?: string | null;
          tipo: string;
          trabajador_id: string;
          updated_at?: string;
        };
        Update: {
          accion_correctiva?: string | null;
          categoria_id?: string;
          cerrado_en?: string | null;
          clave_idempotencia?: string | null;
          consecutivo?: string;
          created_at?: string;
          descripcion?: string;
          empresa_id?: string;
          estado?: string;
          fecha_compromiso?: string | null;
          foto_bytes?: number | null;
          foto_clave?: string | null;
          foto_mime?: string | null;
          foto_path?: string | null;
          id?: string;
          lugar?: string;
          responsable_admin_id?: string | null;
          sede?: string | null;
          tipo?: string;
          trabajador_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'reportes_condicion_categoria_id_fkey';
            columns: ['categoria_id'];
            isOneToOne: false;
            referencedRelation: 'reporte_categorias';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reportes_condicion_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reportes_condicion_responsable_admin_id_fkey';
            columns: ['responsable_admin_id'];
            isOneToOne: false;
            referencedRelation: 'admins';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reportes_condicion_trabajador_id_fkey';
            columns: ['trabajador_id'];
            isOneToOne: false;
            referencedRelation: 'trabajadores';
            referencedColumns: ['id'];
          },
        ];
      };
      respuestas: {
        Row: {
          correcta: boolean | null;
          detalle: Json | null;
          id: string;
          intento_id: string;
          opcion_id: string | null;
          pregunta_id: string;
        };
        ComputedFields: never;
        Insert: {
          correcta?: boolean | null;
          detalle?: Json | null;
          id?: string;
          intento_id: string;
          opcion_id?: string | null;
          pregunta_id: string;
        };
        Update: {
          correcta?: boolean | null;
          detalle?: Json | null;
          id?: string;
          intento_id?: string;
          opcion_id?: string | null;
          pregunta_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'respuestas_intento_id_fkey';
            columns: ['intento_id'];
            isOneToOne: false;
            referencedRelation: 'intentos';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'respuestas_opcion_id_fkey';
            columns: ['opcion_id'];
            isOneToOne: false;
            referencedRelation: 'opciones';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'respuestas_pregunta_id_fkey';
            columns: ['pregunta_id'];
            isOneToOne: false;
            referencedRelation: 'preguntas';
            referencedColumns: ['id'];
          },
        ];
      };
      secciones: {
        Row: {
          descripcion: string | null;
          id: string;
          nombre: string;
          orden: number;
          programa_id: string;
        };
        ComputedFields: never;
        Insert: {
          descripcion?: string | null;
          id?: string;
          nombre: string;
          orden: number;
          programa_id: string;
        };
        Update: {
          descripcion?: string | null;
          id?: string;
          nombre?: string;
          orden?: number;
          programa_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'secciones_programa_id_fkey';
            columns: ['programa_id'];
            isOneToOne: false;
            referencedRelation: 'programas';
            referencedColumns: ['id'];
          },
        ];
      };
      sesiones: {
        Row: {
          created_at: string;
          expires_at: string;
          id: string;
          token_hash: string;
          trabajador_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          expires_at: string;
          id?: string;
          token_hash: string;
          trabajador_id: string;
        };
        Update: {
          created_at?: string;
          expires_at?: string;
          id?: string;
          token_hash?: string;
          trabajador_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'sesiones_trabajador_id_fkey';
            columns: ['trabajador_id'];
            isOneToOne: false;
            referencedRelation: 'trabajadores';
            referencedColumns: ['id'];
          },
        ];
      };
      trabajadores: {
        Row: {
          area: string | null;
          cargo: string | null;
          cedula: string;
          ciclo: number;
          ciclo_formatos: number;
          correo: string | null;
          created_at: string;
          empresa_contratista_id: string | null;
          empresa_id: string;
          empresa_origen_id: string | null;
          empresa_origen_otro: string | null;
          es_prueba: boolean;
          estado: string;
          fecha_expedicion: string | null;
          fecha_ingreso: string | null;
          fecha_retiro: string | null;
          forma_vinculacion: string | null;
          id: string;
          modalidad_vinculacion: string | null;
          motivo_retiro: string | null;
          nombre: string;
          relacion_laboral: string | null;
          retirado_por: string | null;
          sede: string | null;
          tipo: string;
          tipo_documento: string | null;
          vigente: boolean | null;
        };
        ComputedFields: never;
        Insert: {
          area?: string | null;
          cargo?: string | null;
          cedula: string;
          ciclo?: number;
          ciclo_formatos?: number;
          correo?: string | null;
          created_at?: string;
          empresa_contratista_id?: string | null;
          empresa_id: string;
          empresa_origen_id?: string | null;
          empresa_origen_otro?: string | null;
          es_prueba?: boolean;
          estado?: string;
          fecha_expedicion?: string | null;
          fecha_ingreso?: string | null;
          fecha_retiro?: string | null;
          forma_vinculacion?: string | null;
          id?: string;
          modalidad_vinculacion?: string | null;
          motivo_retiro?: string | null;
          nombre: string;
          relacion_laboral?: string | null;
          retirado_por?: string | null;
          sede?: string | null;
          tipo?: string;
          tipo_documento?: string | null;
          vigente?: never;
        };
        Update: {
          area?: string | null;
          cargo?: string | null;
          cedula?: string;
          ciclo?: number;
          ciclo_formatos?: number;
          correo?: string | null;
          created_at?: string;
          empresa_contratista_id?: string | null;
          empresa_id?: string;
          empresa_origen_id?: string | null;
          empresa_origen_otro?: string | null;
          es_prueba?: boolean;
          estado?: string;
          fecha_expedicion?: string | null;
          fecha_ingreso?: string | null;
          fecha_retiro?: string | null;
          forma_vinculacion?: string | null;
          id?: string;
          modalidad_vinculacion?: string | null;
          motivo_retiro?: string | null;
          nombre?: string;
          relacion_laboral?: string | null;
          retirado_por?: string | null;
          sede?: string | null;
          tipo?: string;
          tipo_documento?: string | null;
          vigente?: never;
        };
        Relationships: [
          {
            foreignKeyName: 'trabajadores_empresa_contratista_id_fkey';
            columns: ['empresa_contratista_id'];
            isOneToOne: false;
            referencedRelation: 'empresas_contratistas';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'trabajadores_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'trabajadores_empresa_origen_id_fkey';
            columns: ['empresa_origen_id'];
            isOneToOne: false;
            referencedRelation: 'empresas_origen';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'trabajadores_retirado_por_fkey';
            columns: ['retirado_por'];
            isOneToOne: false;
            referencedRelation: 'admins';
            referencedColumns: ['id'];
          },
        ];
      };
      vacunas_esquema: {
        Row: {
          dias_desde_anterior: number | null;
          dosis: number;
          empresa_id: string;
          id: string;
          vacuna: string;
        };
        ComputedFields: never;
        Insert: {
          dias_desde_anterior?: number | null;
          dosis: number;
          empresa_id: string;
          id?: string;
          vacuna: string;
        };
        Update: {
          dias_desde_anterior?: number | null;
          dosis?: number;
          empresa_id?: string;
          id?: string;
          vacuna?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'vacunas_esquema_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
        ];
      };
      videos: {
        Row: {
          creado_por: string | null;
          created_at: string;
          duracion_seg: number | null;
          empresa_id: string;
          estado: string;
          id: string;
          miniatura_url: string | null;
          origen: string;
          porcentaje_minimo: number;
          stream_uid: string;
          titulo: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          creado_por?: string | null;
          created_at?: string;
          duracion_seg?: number | null;
          empresa_id: string;
          estado?: string;
          id?: string;
          miniatura_url?: string | null;
          origen: string;
          porcentaje_minimo?: number;
          stream_uid: string;
          titulo: string;
          updated_at?: string;
        };
        Update: {
          creado_por?: string | null;
          created_at?: string;
          duracion_seg?: number | null;
          empresa_id?: string;
          estado?: string;
          id?: string;
          miniatura_url?: string | null;
          origen?: string;
          porcentaje_minimo?: number;
          stream_uid?: string;
          titulo?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'videos_creado_por_fkey';
            columns: ['creado_por'];
            isOneToOne: false;
            referencedRelation: 'admins';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'videos_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      admin_estado_personas: {
        Args: {
          p_empresa_id: string;
          p_programa_contratistas: string;
          p_programa_trabajadores: string;
        };
        Returns: {
          actividades_completadas: number;
          actividades_total: number;
          cargo: string;
          cedula: string;
          certificado_codigo: string;
          certificado_fecha: string;
          certificado_revocado: boolean;
          empresa_contratista: string;
          estado: string;
          intentos_usados: number;
          mejor_puntaje: number;
          nombre: string;
          peligros: boolean;
          porcentaje_video: number;
          programa_id: string;
          registrado_at: string;
          sin_fecha_expedicion: boolean;
          tipo: string;
          total_preguntas: number;
          trabajador_id: string;
          video_completado: boolean;
        }[];
      };
      admin_estado_trabajadores: {
        Args: { p_empresa_id: string; p_programa_id: string };
        Returns: {
          actividades_completadas: number;
          actividades_total: number;
          cargo: string;
          cedula: string;
          certificado_codigo: string;
          certificado_fecha: string;
          certificado_revocado: boolean;
          estado: string;
          intentos_usados: number;
          mejor_puntaje: number;
          nombre: string;
          peligros: boolean;
          porcentaje_video: number;
          tipo: string;
          total_preguntas: number;
          trabajador_id: string;
          video_completado: boolean;
        }[];
      };
      admin_listar_personas: {
        Args: {
          p_buscar?: string;
          p_empresa_id: string;
          p_estado?: string;
          p_formatos_pendientes?: boolean;
          p_limite?: number;
          p_offset?: number;
          p_programa_contratistas: string;
          p_programa_trabajadores: string;
          p_tipo?: string;
        };
        Returns: {
          actividades_completadas: number;
          actividades_total: number;
          cargo: string;
          cedula: string;
          certificado_codigo: string;
          certificado_fecha: string;
          certificado_revocado: boolean;
          empresa_contratista: string;
          estado: string;
          intentos_usados: number;
          mejor_puntaje: number;
          nombre: string;
          peligros: boolean;
          porcentaje_video: number;
          programa_id: string;
          registrado_at: string;
          sin_fecha_expedicion: boolean;
          tipo: string;
          total: number;
          total_preguntas: number;
          trabajador_id: string;
          video_completado: boolean;
        }[];
      };
      admin_listar_personas_ciclo: {
        Args: {
          p_buscar?: string;
          p_empresa_id: string;
          p_estado?: string;
          p_formatos_pendientes?: boolean;
          p_incluir_prueba?: boolean;
          p_induccion?: string;
          p_limite?: number;
          p_offset?: number;
          p_programa_contratistas: string;
          p_programa_trabajadores: string;
          p_situacion?: string;
          p_tipo?: string;
        };
        Returns: {
          actividades_completadas: number;
          actividades_total: number;
          cargo: string;
          cedula: string;
          certificado_codigo: string;
          certificado_fecha: string;
          certificado_revocado: boolean;
          certificado_vence_el: string;
          ciclo: number;
          empresa_contratista: string;
          es_prueba: boolean;
          estado: string;
          fecha_retiro: string;
          intentos_usados: number;
          mejor_puntaje: number;
          motivo_retiro: string;
          nombre: string;
          peligros: boolean;
          por_vencer: boolean;
          porcentaje_video: number;
          programa_id: string;
          registrado_at: string;
          sin_fecha_expedicion: boolean;
          situacion: string;
          tipo: string;
          total: number;
          total_preguntas: number;
          trabajador_id: string;
          video_completado: boolean;
        }[];
      };
      admin_listar_personas_situacion: {
        Args: {
          p_buscar?: string;
          p_empresa_id: string;
          p_estado?: string;
          p_formatos_pendientes?: boolean;
          p_limite?: number;
          p_offset?: number;
          p_programa_contratistas: string;
          p_programa_trabajadores: string;
          p_situacion?: string;
          p_tipo?: string;
        };
        Returns: {
          actividades_completadas: number;
          actividades_total: number;
          cargo: string;
          cedula: string;
          certificado_codigo: string;
          certificado_fecha: string;
          certificado_revocado: boolean;
          empresa_contratista: string;
          es_prueba: boolean;
          estado: string;
          fecha_retiro: string;
          intentos_usados: number;
          mejor_puntaje: number;
          motivo_retiro: string;
          nombre: string;
          peligros: boolean;
          porcentaje_video: number;
          programa_id: string;
          registrado_at: string;
          sin_fecha_expedicion: boolean;
          situacion: string;
          tipo: string;
          total: number;
          total_preguntas: number;
          trabajador_id: string;
          video_completado: boolean;
        }[];
      };
      admin_listar_trabajadores: {
        Args: {
          p_buscar?: string;
          p_empresa_id: string;
          p_estado?: string;
          p_formatos_pendientes?: boolean;
          p_limite?: number;
          p_offset?: number;
          p_programa_id: string;
          p_tipo?: string;
        };
        Returns: {
          actividades_completadas: number;
          actividades_total: number;
          cargo: string;
          cedula: string;
          certificado_codigo: string;
          certificado_fecha: string;
          certificado_revocado: boolean;
          estado: string;
          intentos_usados: number;
          mejor_puntaje: number;
          nombre: string;
          peligros: boolean;
          porcentaje_video: number;
          tipo: string;
          total: number;
          total_preguntas: number;
          trabajador_id: string;
          video_completado: boolean;
        }[];
      };
      admin_personas_ciclo: {
        Args: {
          p_empresa_id: string;
          p_programa_contratistas: string;
          p_programa_trabajadores: string;
        };
        Returns: {
          actividades_completadas: number;
          actividades_total: number;
          cargo: string;
          cedula: string;
          certificado_codigo: string;
          certificado_fecha: string;
          certificado_revocado: boolean;
          certificado_vence_el: string;
          ciclo: number;
          empresa_contratista: string;
          estado: string;
          intentos_usados: number;
          mejor_puntaje: number;
          nombre: string;
          peligros: boolean;
          por_vencer: boolean;
          porcentaje_video: number;
          programa_id: string;
          registrado_at: string;
          sin_fecha_expedicion: boolean;
          tipo: string;
          total_preguntas: number;
          trabajador_id: string;
          video_completado: boolean;
        }[];
      };
      admin_resumen: {
        Args: { p_empresa_id: string; p_programa_id: string };
        Returns: {
          certificados_emitidos: number;
          certificados_revocados: number;
          completados: number;
          en_progreso: number;
          sin_iniciar: number;
          trabajadores: number;
        }[];
      };
      admin_resumen_induccion: {
        Args: { p_empresa_id: string; p_incluir_prueba?: boolean };
        Returns: {
          asignadas: number;
          completadas: number;
          pendientes: number;
        }[];
      };
      admin_resumen_personas: {
        Args: {
          p_empresa_id: string;
          p_programa_contratistas: string;
          p_programa_trabajadores: string;
        };
        Returns: {
          certificados_emitidos: number;
          certificados_revocados: number;
          completados: number;
          en_progreso: number;
          personas: number;
          sin_fecha_expedicion: number;
          sin_iniciar: number;
          tipo: string;
        }[];
      };
      admin_resumen_personas_ciclo: {
        Args: {
          p_empresa_id: string;
          p_programa_contratistas: string;
          p_programa_trabajadores: string;
        };
        Returns: {
          certificados_emitidos: number;
          certificados_revocados: number;
          completados: number;
          en_progreso: number;
          personas: number;
          por_vencer: number;
          sin_fecha_expedicion: number;
          sin_iniciar: number;
          tipo: string;
          vencidos: number;
        }[];
      };
      admin_resumen_plazos: {
        Args: { p_empresa_id: string };
        Returns: {
          por_vencer: number;
          vencidos: number;
        }[];
      };
      certificado_emitir_consecutivo: {
        Args: {
          p_curso: string;
          p_datos: Json;
          p_emitido_at: string;
          p_intento: string;
          p_prefijo: string;
          p_programa: string;
          p_trabajador: string;
          p_vence_el: string;
        };
        Returns: {
          creado: boolean;
          id: string;
        }[];
      };
      certificados_fijar_vencimiento: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      contenido_agregar_actividad: {
        Args: {
          p_clave?: string;
          p_codigo?: string;
          p_config: Json;
          p_descripcion?: string;
          p_formato_id?: string;
          p_seccion_id: string;
          p_tipo: string;
          p_titulo: string;
        };
        Returns: string;
      };
      contenido_bloquear_borrador: {
        Args: { p_curso_id: string; p_version_id: string };
        Returns: undefined;
      };
      contenido_borrador_evaluacion: {
        Args: { p_admin_id: string; p_curso_id: string };
        Returns: string;
      };
      contenido_borrador_programa: {
        Args: { p_admin_id: string; p_audiencia: string; p_empresa_id: string };
        Returns: string;
      };
      contenido_crear_pregunta: {
        Args: {
          p_curso_id: string;
          p_fila: Json;
          p_opciones: Json;
          p_version_id: string;
        };
        Returns: string;
      };
      contenido_descartar_evaluacion: {
        Args: { p_version_id: string };
        Returns: undefined;
      };
      contenido_descartar_programa: {
        Args: { p_programa_id: string };
        Returns: undefined;
      };
      contenido_editar_actividad: {
        Args: {
          p_actividad_id: string;
          p_config?: Json;
          p_curso_id?: string;
          p_descripcion: string;
          p_obligatoria: boolean;
          p_titulo: string;
        };
        Returns: undefined;
      };
      contenido_formulario_asistencia: {
        Args: { p_actividad_id: string; p_formulario: Json };
        Returns: undefined;
      };
      contenido_guardar_pregunta: {
        Args: {
          p_curso_id: string;
          p_fila: Json;
          p_opciones: Json;
          p_pregunta_id: string;
          p_version_id: string;
        };
        Returns: string;
      };
      contenido_mover_actividad: {
        Args: { p_actividad_id: string; p_direccion: number };
        Returns: boolean;
      };
      contenido_ordenar_preguntas: {
        Args: { p_ids: string[]; p_version_id: string };
        Returns: undefined;
      };
      contenido_programa_borrador_de_seccion: {
        Args: { p_seccion_id: string };
        Returns: string;
      };
      contenido_publicar_evaluacion: {
        Args: { p_admin_id: string; p_version_id: string };
        Returns: undefined;
      };
      contenido_publicar_programa: {
        Args: { p_admin_id: string; p_programa_id: string };
        Returns: undefined;
      };
      contenido_quitar_actividad: {
        Args: { p_actividad_id: string };
        Returns: undefined;
      };
      contenido_quitar_pregunta: {
        Args: { p_pregunta_id: string; p_version_id: string };
        Returns: undefined;
      };
      contratista_revisar_dosis: {
        Args: {
          p_admin_id: string;
          p_antes: string;
          p_archivo_id: string;
          p_detalle: Json;
          p_empresa_id: string;
          p_estado: string;
          p_motivo: string;
        };
        Returns: undefined;
      };
      evaluacion_cerrar_intento: {
        Args: {
          p_aprobado: boolean;
          p_finalizado_at: string;
          p_intento_id: string;
          p_puntaje: number;
          p_respuestas: Json;
          p_total: number;
        };
        Returns: boolean;
      };
      notificacion_reglas_por_defecto: {
        Args: { p_empresa_id: string };
        Returns: undefined;
      };
      plazo_aplicar_pendientes: {
        Args: { p_empresa_id: string; p_fecha: string };
        Returns: number;
      };
      plazo_induccion: {
        Args: { p_empresa_id: string; p_hoy: string };
        Returns: {
          audiencia: string;
          ciclo: number;
          completado: boolean;
          dias_restantes: number;
          estado: string;
          fecha_limite: string;
          trabajador_id: string;
        }[];
      };
      plazo_pendientes_sin_fecha: {
        Args: { p_empresa_id: string };
        Returns: number;
      };
      plazo_personas: {
        Args: { p_empresa_id: string; p_hoy: string; p_trabajador_id?: string };
        Returns: {
          audiencia: string;
          ciclo: number;
          completado: boolean;
          dias_restantes: number;
          estado: string;
          fecha_limite: string;
          trabajador_id: string;
        }[];
      };
      programa_asignar_masivo: {
        Args: { p_empresa_id: string; p_programa_id: string };
        Returns: number;
      };
      reinducciones_abrir: {
        Args: { p_empresa_id: string; p_hoy: string };
        Returns: {
          ciclo: number;
          programa_id: string;
          trabajador_id: string;
        }[];
      };
      reporte_consecutivo: { Args: Record<PropertyKey, never>; Returns: string };
      reporte_contadores: {
        Args: { p_empresa_id: string; p_hoy: string };
        Returns: {
          abiertos: number;
          cerrados: number;
          descartados: number;
          en_gestion: number;
          total: number;
          vencidos: number;
        }[];
      };
      reporte_sedes: {
        Args: { p_empresa_id: string };
        Returns: {
          sede: string;
        }[];
      };
      reportes_por_defecto: {
        Args: { p_empresa_id: string };
        Returns: undefined;
      };
      tareas_plazos: {
        Args: { p_empresa_id: string; p_hoy: string };
        Returns: {
          audiencia: string;
          ciclo: number;
          dias_restantes: number;
          fecha_limite: string;
          nombre: string;
          programa: string;
          sede: string;
          tipo: string;
          trabajador_id: string;
          vencido: boolean;
        }[];
      };
      tareas_recordatorios: {
        Args: {
          p_cada: number;
          p_dias: number;
          p_empresa_id: string;
          p_hoy: string;
        };
        Returns: {
          dias: number;
          nombre: string;
          programa: string;
          sede: string;
          tipo: string;
          trabajador_id: string;
        }[];
      };
      tareas_recordatorios_induccion: {
        Args: {
          p_cada: number;
          p_dias: number;
          p_empresa_id: string;
          p_hoy: string;
        };
        Returns: {
          dias: number;
          nombre: string;
          programa: string;
          sede: string;
          tipo: string;
          trabajador_id: string;
        }[];
      };
      tareas_vencimientos: {
        Args: { p_dias_aviso: number; p_empresa_id: string; p_hoy: string };
        Returns: {
          certificado_id: string;
          nombre: string;
          programa: string;
          sede: string;
          tipo: string;
          trabajador_id: string;
          vence_el: string;
          vencido: boolean;
        }[];
      };
      vacunas_guardar_esquema: {
        Args: {
          p_admin_id: string;
          p_detalle: Json;
          p_empresa_id: string;
          p_esquema: Json;
          p_margen: number;
        };
        Returns: undefined;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    keyof (DefaultSchema['Tables'] & DefaultSchema['Views']) | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;

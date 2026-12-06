// Generado con el MCP de Supabase (`generate_typescript_types`, esquema public). No editar a mano:
// regenerar tras cada migración.
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      certificados: {
        Row: {
          codigo: string
          curso_id: string
          datos: NonNullable<Json>
          emitido_at: string
          id: string
          intento_id: string
          pdf_path: string | null
          revocado: boolean
          trabajador_id: string
        }
        ComputedFields: never
        Insert: {
          codigo: string
          curso_id: string
          datos: NonNullable<Json>
          emitido_at?: string
          id?: string
          intento_id: string
          pdf_path?: string | null
          revocado?: boolean
          trabajador_id: string
        }
        Update: {
          codigo?: string
          curso_id?: string
          datos?: NonNullable<Json>
          emitido_at?: string
          id?: string
          intento_id?: string
          pdf_path?: string | null
          revocado?: boolean
          trabajador_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "certificados_curso_id_fkey"
            columns: ["curso_id"]
            isOneToOne: false
            referencedRelation: "cursos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "certificados_intento_id_fkey"
            columns: ["intento_id"]
            isOneToOne: false
            referencedRelation: "intentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "certificados_trabajador_id_fkey"
            columns: ["trabajador_id"]
            isOneToOne: false
            referencedRelation: "trabajadores"
            referencedColumns: ["id"]
          },
        ]
      }
      cursos: {
        Row: {
          activo: boolean
          created_at: string
          duracion_seg: number
          empresa_id: string
          id: string
          max_intentos: number
          nota_minima: number
          porcentaje_minimo: number
          preguntas_por_intento: number
          requiere_peligros: boolean
          subtitulo: string | null
          titulo: string
          video_url: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          created_at?: string
          duracion_seg: number
          empresa_id: string
          id?: string
          max_intentos?: number
          nota_minima?: number
          porcentaje_minimo?: number
          preguntas_por_intento?: number
          requiere_peligros?: boolean
          subtitulo?: string | null
          titulo: string
          video_url: string
        }
        Update: {
          activo?: boolean
          created_at?: string
          duracion_seg?: number
          empresa_id?: string
          id?: string
          max_intentos?: number
          nota_minima?: number
          porcentaje_minimo?: number
          preguntas_por_intento?: number
          requiere_peligros?: boolean
          subtitulo?: string | null
          titulo?: string
          video_url?: string
        }
        Relationships: [
          {
            foreignKeyName: "cursos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      empresas: {
        Row: {
          codigo_acceso: string
          created_at: string
          firma_representante_url: string | null
          firma_sst_url: string | null
          id: string
          logo_url: string | null
          nit: string | null
          nombre: string
          representante_legal: string | null
          responsable_sst: string | null
        }
        ComputedFields: never
        Insert: {
          codigo_acceso: string
          created_at?: string
          firma_representante_url?: string | null
          firma_sst_url?: string | null
          id?: string
          logo_url?: string | null
          nit?: string | null
          nombre: string
          representante_legal?: string | null
          responsable_sst?: string | null
        }
        Update: {
          codigo_acceso?: string
          created_at?: string
          firma_representante_url?: string | null
          firma_sst_url?: string | null
          id?: string
          logo_url?: string | null
          nit?: string | null
          nombre?: string
          representante_legal?: string | null
          responsable_sst?: string | null
        }
        Relationships: []
      }
      intentos: {
        Row: {
          aprobado: boolean | null
          archivado: boolean
          curso_id: string
          finalizado_at: string | null
          id: string
          iniciado_at: string
          preguntas_ids: string[]
          puntaje: number | null
          total: number | null
          trabajador_id: string
        }
        ComputedFields: never
        Insert: {
          aprobado?: boolean | null
          archivado?: boolean
          curso_id: string
          finalizado_at?: string | null
          id?: string
          iniciado_at?: string
          preguntas_ids: string[]
          puntaje?: number | null
          total?: number | null
          trabajador_id: string
        }
        Update: {
          aprobado?: boolean | null
          archivado?: boolean
          curso_id?: string
          finalizado_at?: string | null
          id?: string
          iniciado_at?: string
          preguntas_ids?: string[]
          puntaje?: number | null
          total?: number | null
          trabajador_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "intentos_curso_id_fkey"
            columns: ["curso_id"]
            isOneToOne: false
            referencedRelation: "cursos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "intentos_trabajador_id_fkey"
            columns: ["trabajador_id"]
            isOneToOne: false
            referencedRelation: "trabajadores"
            referencedColumns: ["id"]
          },
        ]
      }
      opciones: {
        Row: {
          es_correcta: boolean
          id: string
          pregunta_id: string
          texto: string
        }
        ComputedFields: never
        Insert: {
          es_correcta?: boolean
          id?: string
          pregunta_id: string
          texto: string
        }
        Update: {
          es_correcta?: boolean
          id?: string
          pregunta_id?: string
          texto?: string
        }
        Relationships: [
          {
            foreignKeyName: "opciones_pregunta_id_fkey"
            columns: ["pregunta_id"]
            isOneToOne: false
            referencedRelation: "preguntas"
            referencedColumns: ["id"]
          },
        ]
      }
      preguntas: {
        Row: {
          activa: boolean
          curso_id: string
          enunciado: string
          id: string
          orden: number | null
        }
        ComputedFields: never
        Insert: {
          activa?: boolean
          curso_id: string
          enunciado: string
          id?: string
          orden?: number | null
        }
        Update: {
          activa?: boolean
          curso_id?: string
          enunciado?: string
          id?: string
          orden?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "preguntas_curso_id_fkey"
            columns: ["curso_id"]
            isOneToOne: false
            referencedRelation: "cursos"
            referencedColumns: ["id"]
          },
        ]
      }
      progreso_video: {
        Row: {
          completado_at: string | null
          curso_id: string
          id: string
          max_posicion: number
          porcentaje: number
          segundos_vistos: number
          trabajador_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          completado_at?: string | null
          curso_id: string
          id?: string
          max_posicion?: number
          porcentaje?: number
          segundos_vistos?: number
          trabajador_id: string
          updated_at?: string
        }
        Update: {
          completado_at?: string | null
          curso_id?: string
          id?: string
          max_posicion?: number
          porcentaje?: number
          segundos_vistos?: number
          trabajador_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "progreso_video_curso_id_fkey"
            columns: ["curso_id"]
            isOneToOne: false
            referencedRelation: "cursos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "progreso_video_trabajador_id_fkey"
            columns: ["trabajador_id"]
            isOneToOne: false
            referencedRelation: "trabajadores"
            referencedColumns: ["id"]
          },
        ]
      }
      respuestas: {
        Row: {
          id: string
          intento_id: string
          opcion_id: string
          pregunta_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          intento_id: string
          opcion_id: string
          pregunta_id: string
        }
        Update: {
          id?: string
          intento_id?: string
          opcion_id?: string
          pregunta_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "respuestas_intento_id_fkey"
            columns: ["intento_id"]
            isOneToOne: false
            referencedRelation: "intentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "respuestas_opcion_id_fkey"
            columns: ["opcion_id"]
            isOneToOne: false
            referencedRelation: "opciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "respuestas_pregunta_id_fkey"
            columns: ["pregunta_id"]
            isOneToOne: false
            referencedRelation: "preguntas"
            referencedColumns: ["id"]
          },
        ]
      }
      sesiones: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          token_hash: string
          trabajador_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at: string
          id?: string
          token_hash: string
          trabajador_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          token_hash?: string
          trabajador_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sesiones_trabajador_id_fkey"
            columns: ["trabajador_id"]
            isOneToOne: false
            referencedRelation: "trabajadores"
            referencedColumns: ["id"]
          },
        ]
      }
      trabajadores: {
        Row: {
          cargo: string | null
          cedula: string
          created_at: string
          empresa_id: string
          id: string
          nombre: string
          tipo: string | null
        }
        ComputedFields: never
        Insert: {
          cargo?: string | null
          cedula: string
          created_at?: string
          empresa_id: string
          id?: string
          nombre: string
          tipo?: string | null
        }
        Update: {
          cargo?: string | null
          cedula?: string
          created_at?: string
          empresa_id?: string
          id?: string
          nombre?: string
          tipo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "trabajadores_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const

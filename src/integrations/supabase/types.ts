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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      account_backup_restore_requests: {
        Row: {
          payload_digest: string
          request_id: string
          result: NonNullable<Json>
          user_id: string
        }
        ComputedFields: never
        Insert: {
          payload_digest: string
          request_id: string
          result: NonNullable<Json>
          user_id: string
        }
        Update: {
          payload_digest?: string
          request_id?: string
          result?: NonNullable<Json>
          user_id?: string
        }
        Relationships: []
      }
      ai_request_limits: {
        Row: {
          operation: string
          used: number
          user_id: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          operation: string
          used: number
          user_id: string
          window_start: string
        }
        Update: {
          operation?: string
          used?: number
          user_id?: string
          window_start?: string
        }
        Relationships: []
      }
      assistant_regeneration_claims: {
        Row: {
          assistant_message_id: string
          character_id: string
          claim_token: string
          claimed_at: string
          story_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assistant_message_id: string
          character_id: string
          claim_token?: string
          claimed_at?: string
          story_id: string
          user_id: string
        }
        Update: {
          assistant_message_id?: string
          character_id?: string
          claim_token?: string
          claimed_at?: string
          story_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assistant_regeneration_claims_assistant_message_id_fkey"
            columns: ["assistant_message_id"]
            isOneToOne: true
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "regeneration_claims_story_owner_character_fk"
            columns: ["story_id", "user_id", "character_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id", "user_id", "character_id"]
          },
        ]
      }
      assistant_response_versions: {
        Row: {
          assistant_message_id: string
          character_id: string
          content: string
          created_at: string
          id: string
          is_selected: boolean
          story_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assistant_message_id: string
          character_id: string
          content: string
          created_at?: string
          id?: string
          is_selected?: boolean
          story_id: string
          user_id: string
        }
        Update: {
          assistant_message_id?: string
          character_id?: string
          content?: string
          created_at?: string
          id?: string
          is_selected?: boolean
          story_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assistant_response_versions_assistant_message_id_fkey"
            columns: ["assistant_message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "versions_story_owner_character_fk"
            columns: ["story_id", "user_id", "character_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id", "user_id", "character_id"]
          },
        ]
      }
      characters: {
        Row: {
          avatar: string
          background: string
          created_at: string
          description: string
          gender: string
          greeting: string
          hidden_truth: string
          id: string
          image_url: string
          instructions: string
          name: string
          opening_scene: string
          personality: string
          story_rules: string
          tagline: string
          tags: string[]
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          avatar?: string
          background?: string
          created_at?: string
          description?: string
          gender?: string
          greeting?: string
          hidden_truth?: string
          id?: string
          image_url?: string
          instructions?: string
          name: string
          opening_scene?: string
          personality?: string
          story_rules?: string
          tagline?: string
          tags?: string[]
          user_id?: string | null
        }
        Update: {
          avatar?: string
          background?: string
          created_at?: string
          description?: string
          gender?: string
          greeting?: string
          hidden_truth?: string
          id?: string
          image_url?: string
          instructions?: string
          name?: string
          opening_scene?: string
          personality?: string
          story_rules?: string
          tagline?: string
          tags?: string[]
          user_id?: string | null
        }
        Relationships: []
      }
      chat_generation_claims: {
        Row: {
          character_id: string
          claim_token: string
          claimed_at: string
          story_id: string
          user_id: string
          user_message_id: string
        }
        ComputedFields: never
        Insert: {
          character_id: string
          claim_token?: string
          claimed_at?: string
          story_id: string
          user_id: string
          user_message_id: string
        }
        Update: {
          character_id?: string
          claim_token?: string
          claimed_at?: string
          story_id?: string
          user_id?: string
          user_message_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_generation_claims_user_message_id_fkey"
            columns: ["user_message_id"]
            isOneToOne: true
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "generation_claims_story_owner_character_fk"
            columns: ["story_id", "user_id", "character_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id", "user_id", "character_id"]
          },
        ]
      }
      chat_preferences: {
        Row: {
          character_id: string
          conversation_id: string
          preferences: NonNullable<Json>
          story_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          character_id: string
          conversation_id: string
          preferences: NonNullable<Json>
          story_id?: string | null
          user_id: string
        }
        Update: {
          character_id?: string
          conversation_id?: string
          preferences?: NonNullable<Json>
          story_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_preferences_character_id_fkey"
            columns: ["character_id"]
            isOneToOne: false
            referencedRelation: "characters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_preferences_story_fk"
            columns: ["story_id", "user_id", "character_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id", "user_id", "character_id"]
          },
        ]
      }
      messages: {
        Row: {
          character_id: string
          client_message_id: string | null
          content: string
          created_at: string
          id: string
          reply_to_message_id: string | null
          role: string
          story_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          character_id: string
          client_message_id?: string | null
          content: string
          created_at?: string
          id?: string
          reply_to_message_id?: string | null
          role: string
          story_id: string
          user_id?: string
        }
        Update: {
          character_id?: string
          client_message_id?: string | null
          content?: string
          created_at?: string
          id?: string
          reply_to_message_id?: string | null
          role?: string
          story_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_character_id_fkey"
            columns: ["character_id"]
            isOneToOne: false
            referencedRelation: "characters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_reply_to_message_id_fkey"
            columns: ["reply_to_message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_story_owner_character_fk"
            columns: ["story_id", "user_id", "character_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id", "user_id", "character_id"]
          },
        ]
      }
      personas: {
        Row: {
          age: number | null
          boundaries: string
          created_at: string
          description: string
          dislikes: string
          gender: string
          id: string
          is_default: boolean
          likes: string
          name: string
          photo_url: string
          role_description: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          age?: number | null
          boundaries?: string
          created_at?: string
          description?: string
          dislikes?: string
          gender?: string
          id?: string
          is_default?: boolean
          likes?: string
          name: string
          photo_url?: string
          role_description?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          age?: number | null
          boundaries?: string
          created_at?: string
          description?: string
          dislikes?: string
          gender?: string
          id?: string
          is_default?: boolean
          likes?: string
          name?: string
          photo_url?: string
          role_description?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      stories: {
        Row: {
          archived_at: string | null
          character_id: string
          created_at: string
          id: string
          is_legacy: boolean
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          character_id: string
          created_at?: string
          id?: string
          is_legacy?: boolean
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          archived_at?: string | null
          character_id?: string
          created_at?: string
          id?: string
          is_legacy?: boolean
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stories_character_id_fkey"
            columns: ["character_id"]
            isOneToOne: false
            referencedRelation: "characters"
            referencedColumns: ["id"]
          },
        ]
      }
      story_memories: {
        Row: {
          character_id: string
          known_facts: string
          last_processed_message_id: string | null
          revision: number
          scene: string
          source_ids: string[]
          source_version_id: string | null
          story_id: string
          summary: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          character_id: string
          known_facts?: string
          last_processed_message_id?: string | null
          revision?: number
          scene?: string
          source_ids?: string[]
          source_version_id?: string | null
          story_id: string
          summary?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          character_id?: string
          known_facts?: string
          last_processed_message_id?: string | null
          revision?: number
          scene?: string
          source_ids?: string[]
          source_version_id?: string | null
          story_id?: string
          summary?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "legacy_memory_story_owner_character_fk"
            columns: ["story_id", "user_id", "character_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id", "user_id", "character_id"]
          },
          {
            foreignKeyName: "story_memories_character_id_fkey"
            columns: ["character_id"]
            isOneToOne: false
            referencedRelation: "characters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_memories_source_version_id_fkey"
            columns: ["source_version_id"]
            isOneToOne: false
            referencedRelation: "assistant_response_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      story_memory_checkpoints: {
        Row: {
          character_id: string
          known_facts: string
          last_processed_message_id: string | null
          revision: number
          scene: string
          source_version_id: string | null
          story_id: string
          summary: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          character_id: string
          known_facts?: string
          last_processed_message_id?: string | null
          revision?: number
          scene?: string
          source_version_id?: string | null
          story_id: string
          summary?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          character_id?: string
          known_facts?: string
          last_processed_message_id?: string | null
          revision?: number
          scene?: string
          source_version_id?: string | null
          story_id?: string
          summary?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "story_memory_checkpoints_last_processed_message_id_fkey"
            columns: ["last_processed_message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_memory_checkpoints_source_version_id_fkey"
            columns: ["source_version_id"]
            isOneToOne: false
            referencedRelation: "assistant_response_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_memory_checkpoints_story_id_user_id_character_id_fkey"
            columns: ["story_id", "user_id", "character_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id", "user_id", "character_id"]
          },
        ]
      }
      story_memory_notes: {
        Row: {
          anchor_message_id: string
          body: string
          category: string
          character_id: string
          created_at: string
          id: string
          source_message_id: string | null
          story_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          anchor_message_id: string
          body: string
          category: string
          character_id: string
          created_at?: string
          id?: string
          source_message_id?: string | null
          story_id: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          anchor_message_id?: string
          body?: string
          category?: string
          character_id?: string
          created_at?: string
          id?: string
          source_message_id?: string | null
          story_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notes_story_owner_character_fk"
            columns: ["story_id", "user_id", "character_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id", "user_id", "character_id"]
          },
          {
            foreignKeyName: "story_memory_notes_character_id_fkey"
            columns: ["character_id"]
            isOneToOne: false
            referencedRelation: "characters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_memory_notes_source_message_id_fkey"
            columns: ["source_message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
        ]
      }
      story_restore_requests: {
        Row: {
          payload_digest: string
          request_id: string
          story_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          payload_digest: string
          request_id: string
          story_id: string
          user_id: string
        }
        Update: {
          payload_digest?: string
          request_id?: string
          story_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "story_restore_requests_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
        ]
      }
      visual_generation_reservations: {
        Row: {
          created_at: string
          id: string
          user_id: string
          utc_day: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id: string
          user_id: string
          utc_day: string
        }
        Update: {
          created_at?: string
          id?: string
          user_id?: string
          utc_day?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      append_chat_user_message: {
        Args: {
          p_character_id: string
          p_content: string
          p_message_id: string
        }
        Returns: boolean
      }
      append_story_user_message: {
        Args: { p_content: string; p_message_id: string; p_story_id: string }
        Returns: boolean
      }
      chat_version_overview: {
        Args: {
          p_assistant_ids: string[]
          p_latest_id: string
          p_story_id: string
        }
        Returns: {
          assistant_message_id: string
          selected_content: string
          selected_id: string
          version_count: number
          version_ids: string[]
        }[]
      }
      claim_assistant_regeneration: {
        Args: { p_assistant_message_id: string; p_character_id: string }
        Returns: string
      }
      claim_chat_generation: {
        Args: { p_character_id: string; p_user_message_id: string }
        Returns: string
      }
      claim_story_generation: {
        Args: { p_story_id: string; p_user_message_id: string }
        Returns: string
      }
      claim_story_regeneration: {
        Args: { p_assistant_message_id: string; p_story_id: string }
        Returns: string
      }
      clear_story_messages: { Args: { p_story_id: string }; Returns: boolean }
      commit_chat_story_memory: {
        Args: {
          p_assistant_message_id: string
          p_character_id: string
          p_known_facts: string
          p_scene: string
          p_summary: string
        }
        Returns: boolean
      }
      commit_legacy_memory_from_snapshot: {
        Args: {
          p_known_facts: string
          p_message_ids: string[]
          p_scene: string
          p_story_id: string
          p_summary: string
          p_version_ids: string[]
        }
        Returns: boolean
      }
      commit_story_memory_checkpoint: {
        Args: {
          p_assistant_message_id: string
          p_known_facts: string
          p_scene: string
          p_story_id: string
          p_summary: string
        }
        Returns: boolean
      }
      commit_story_memory_from_snapshot: {
        Args: {
          p_known_facts: string
          p_message_ids: string[]
          p_scene: string
          p_story_id: string
          p_summary: string
          p_version_ids: string[]
        }
        Returns: boolean
      }
      delete_story_message: {
        Args: { p_message_id: string; p_story_id: string }
        Returns: boolean
      }
      export_account_text_backup: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      finish_assistant_regeneration: {
        Args: {
          p_assistant_message_id: string
          p_claim_token: string
          p_content: string
        }
        Returns: string
      }
      finish_story_regeneration: {
        Args: {
          p_assistant_message_id: string
          p_claim_token: string
          p_content: string
        }
        Returns: string
      }
      hysto_assistant_insert_allowed: {
        Args: {
          p_character_id: string
          p_reply_to_message_id: string
          p_story_id: string
          p_user_id: string
        }
        Returns: boolean
      }
      recent_character_activity: {
        Args: { p_character_ids: string[] }
        Returns: {
          character_id: string
          updated_at: string
        }[]
      }
      release_assistant_regeneration: {
        Args: { p_assistant_message_id: string; p_claim_token: string }
        Returns: boolean
      }
      release_chat_generation: {
        Args: { p_claim_token: string; p_user_message_id: string }
        Returns: boolean
      }
      reserve_ai_request: { Args: { p_operation: string }; Returns: boolean }
      reserve_visual_generation: {
        Args: { p_request_id: string }
        Returns: boolean
      }
      reserve_visual_generation_for_user: {
        Args: { p_request_id: string; p_user_id: string }
        Returns: boolean
      }
      restore_account_text_backup: {
        Args: { p_backup: Json; p_request_id: string }
        Returns: Json
      }
      restore_story_export: {
        Args: {
          p_character_id: string
          p_request_id: string
          p_snapshot: Json
          p_title: string
        }
        Returns: string
      }
      save_persona_atomic: {
        Args: { p_data: Json; p_id: string }
        Returns: string
      }
      select_assistant_response_version: {
        Args: { p_assistant_message_id: string; p_version_id: string }
        Returns: boolean
      }
      select_story_response_version: {
        Args: {
          p_assistant_message_id: string
          p_story_id: string
          p_version_id: string
        }
        Returns: boolean
      }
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

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          display_name: string;
          birth_date: string;
          gender: string | null;
          interested_in: string | null;
          intention: string | null;
          city_id: string | null;
          bio: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          display_name: string;
          birth_date: string;
          gender?: string | null;
          interested_in?: string | null;
          intention?: string | null;
          city_id?: string | null;
          bio?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          display_name?: string;
          birth_date?: string;
          gender?: string | null;
          interested_in?: string | null;
          intention?: string | null;
          city_id?: string | null;
          bio?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      photos: {
        Row: {
          id: string;
          profile_id: string;
          storage_path: string;
          position: number;
          is_main: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          profile_id: string;
          storage_path: string;
          position?: number;
          is_main?: boolean;
          created_at?: string;
        };
        Update: {
          position?: number;
          is_main?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: 'photos_profile_id_fkey';
            columns: ['profile_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      cities: {
        Row: {
          id: string;
          name: string;
          country_code: string;
          latitude: number;
          longitude: number;
        };
        Insert: {
          id?: string;
          name: string;
          country_code: string;
          latitude: number;
          longitude: number;
        };
        Update: {
          name?: string;
          country_code?: string;
          latitude?: number;
          longitude?: number;
        };
        Relationships: [];
      };
      settings: {
        Row: {
          user_id: string;
          discoverable: boolean;
          min_age: number;
          max_age: number;
          max_distance_km: number | null;
          intention: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          discoverable?: boolean;
          min_age?: number;
          max_age?: number;
          max_distance_km?: number | null;
          intention?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          discoverable?: boolean;
          min_age?: number;
          max_age?: number;
          max_distance_km?: number | null;
          intention?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'settings_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: true;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      likes: {
        Row: {
          liker_id: string;
          target_id: string;
          type: string;
          created_at: string;
        };
        Insert: {
          liker_id: string;
          target_id: string;
          type: string;
          created_at?: string;
        };
        Update: {
          type?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'likes_liker_id_fkey';
            columns: ['liker_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'likes_target_id_fkey';
            columns: ['target_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      matches: {
        Row: {
          id: string;
          user_a: string;
          user_b: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_a: string;
          user_b: string;
          created_at?: string;
        };
        Update: {
          user_a?: string;
          user_b?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'matches_user_a_fkey';
            columns: ['user_a'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'matches_user_b_fkey';
            columns: ['user_b'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      conversations: {
        Row: {
          id: string;
          match_id: string;
          created_at: string;
          last_message_at: string;
        };
        Insert: {
          id?: string;
          match_id: string;
          created_at?: string;
          last_message_at?: string;
        };
        Update: {
          match_id?: string;
          last_message_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'conversations_match_id_fkey';
            columns: ['match_id'];
            isOneToOne: true;
            referencedRelation: 'matches';
            referencedColumns: ['id'];
          },
        ];
      };
      messages: {
        Row: {
          id: string;
          conversation_id: string;
          sender_id: string;
          body: string;
          moderation_state: string;
          created_at: string;
        };
        Insert: {
          id: string;
          conversation_id: string;
          sender_id: string;
          body: string;
          moderation_state?: string;
          created_at?: string;
        };
        Update: {
          moderation_state?: string;
        };
        Relationships: [];
      };
      conversation_reads: {
        Row: {
          conversation_id: string;
          user_id: string;
          last_read_at: string;
        };
        Insert: {
          conversation_id: string;
          user_id: string;
          last_read_at?: string;
        };
        Update: {
          last_read_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      set_main_photo: {
        Args: { p_photo_id: string };
        Returns: undefined;
      };
      delete_photo: {
        Args: { p_photo_id: string };
        Returns: string;
      };
      get_discovery_candidates: {
        Args: { p_limit?: number };
        Returns: {
          profile_id: string;
          display_name: string;
          age: number;
          city_name: string;
          photo_path: string;
          bio: string | null;
          intention: string | null;
          gender: string | null;
        }[];
      };
      get_guest_candidates: {
        Args: { p_limit?: number };
        Returns: {
          first_name: string;
          age: number;
          city_name: string;
        }[];
      };
      record_swipe: {
        Args: { p_target: string; p_type: string };
        Returns: Json;
      };
      get_public_profile: {
        Args: { p_profile_id: string };
        Returns: Json;
      };
      get_my_matches: {
        Args: Record<string, never>;
        Returns: {
          match_id: string;
          conversation_id: string;
          profile_id: string;
          display_name: string;
          photo_path: string | null;
          created_at: string;
          last_message_body: string | null;
          last_message_at: string;
          unread_count: number;
        }[];
      };
      send_message: {
        Args: { p_conversation_id: string; p_body: string; p_id: string };
        Returns: {
          id: string;
          conversation_id: string;
          sender_id: string;
          body: string;
          created_at: string;
        }[];
      };
      mark_conversation_read: {
        Args: { p_conversation_id: string };
        Returns: undefined;
      };
      get_conversation_for_match: {
        Args: { p_match_id: string };
        Returns: {
          conversation_id: string;
          other_profile_id: string;
          display_name: string;
          photo_path: string | null;
        }[];
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

export type ProfileRow = Database['public']['Tables']['profiles']['Row'];
export type PhotoRow = Database['public']['Tables']['photos']['Row'];
export type SettingsRow = Database['public']['Tables']['settings']['Row'];

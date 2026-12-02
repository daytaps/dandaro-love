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
          city: string | null;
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
          city?: string | null;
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
          city?: string | null;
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
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

export type ProfileRow = Database['public']['Tables']['profiles']['Row'];
export type PhotoRow = Database['public']['Tables']['photos']['Row'];

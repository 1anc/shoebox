export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      activity_events: {
        Row: {
          at: string;
          bookmark_id: string;
          client_save_id: string | null;
          created_at: string;
          device: Database["public"]["Enums"]["saved_via"];
          event: Database["public"]["Enums"]["activity_event"];
          id: string;
          owner_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          at?: string;
          bookmark_id: string;
          client_save_id?: string | null;
          created_at?: string;
          device: Database["public"]["Enums"]["saved_via"];
          event: Database["public"]["Enums"]["activity_event"];
          id?: string;
          owner_id?: string;
          updated_at?: string;
        };
        Update: {
          at?: string;
          bookmark_id?: string;
          client_save_id?: string | null;
          created_at?: string;
          device?: Database["public"]["Enums"]["saved_via"];
          event?: Database["public"]["Enums"]["activity_event"];
          id?: string;
          owner_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "activity_events_bookmark_id_fkey";
            columns: ["bookmark_id"];
            isOneToOne: false;
            referencedRelation: "bookmarks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "activity_events_bookmark_id_fkey";
            columns: ["bookmark_id"];
            isOneToOne: false;
            referencedRelation: "inbox_bookmarks";
            referencedColumns: ["id"];
          },
        ];
      };
      ai_suggestions: {
        Row: {
          bookmark_id: string | null;
          category_id: string | null;
          confidence: number;
          created_at: string;
          decided_at: string | null;
          id: string;
          kind: Database["public"]["Enums"]["ai_suggestion_kind"];
          model: string;
          owner_id: string;
          proposed_name: string | null;
          proposed_parent_id: string | null;
          reason: string;
          status: Database["public"]["Enums"]["ai_suggestion_status"];
          target_category_id: string | null;
          updated_at: string;
          value: string | null;
        };
        ComputedFields: never;
        Insert: {
          bookmark_id?: string | null;
          category_id?: string | null;
          confidence: number;
          created_at?: string;
          decided_at?: string | null;
          id?: string;
          kind: Database["public"]["Enums"]["ai_suggestion_kind"];
          model: string;
          owner_id?: string;
          proposed_name?: string | null;
          proposed_parent_id?: string | null;
          reason?: string;
          status?: Database["public"]["Enums"]["ai_suggestion_status"];
          target_category_id?: string | null;
          updated_at?: string;
          value?: string | null;
        };
        Update: {
          bookmark_id?: string | null;
          category_id?: string | null;
          confidence?: number;
          created_at?: string;
          decided_at?: string | null;
          id?: string;
          kind?: Database["public"]["Enums"]["ai_suggestion_kind"];
          model?: string;
          owner_id?: string;
          proposed_name?: string | null;
          proposed_parent_id?: string | null;
          reason?: string;
          status?: Database["public"]["Enums"]["ai_suggestion_status"];
          target_category_id?: string | null;
          updated_at?: string;
          value?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "ai_suggestions_bookmark_id_fkey";
            columns: ["bookmark_id"];
            isOneToOne: false;
            referencedRelation: "bookmarks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ai_suggestions_bookmark_id_fkey";
            columns: ["bookmark_id"];
            isOneToOne: false;
            referencedRelation: "inbox_bookmarks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ai_suggestions_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ai_suggestions_proposed_parent_id_fkey";
            columns: ["proposed_parent_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ai_suggestions_target_category_id_fkey";
            columns: ["target_category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
        ];
      };
      ai_usage: {
        Row: {
          calls: number;
          created_at: string;
          day: string;
          id: string;
          owner_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          calls?: number;
          created_at?: string;
          day: string;
          id?: string;
          owner_id?: string;
          updated_at?: string;
        };
        Update: {
          calls?: number;
          created_at?: string;
          day?: string;
          id?: string;
          owner_id?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      bookmark_categories: {
        Row: {
          added_at: string;
          added_by: Database["public"]["Enums"]["added_by"];
          bookmark_id: string;
          category_id: string;
          created_at: string;
          deleted_at: string | null;
          id: string;
          import_id: string | null;
          owner_id: string;
          position: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          added_at?: string;
          added_by?: Database["public"]["Enums"]["added_by"];
          bookmark_id: string;
          category_id: string;
          created_at?: string;
          deleted_at?: string | null;
          id?: string;
          import_id?: string | null;
          owner_id?: string;
          position?: number;
          updated_at?: string;
        };
        Update: {
          added_at?: string;
          added_by?: Database["public"]["Enums"]["added_by"];
          bookmark_id?: string;
          category_id?: string;
          created_at?: string;
          deleted_at?: string | null;
          id?: string;
          import_id?: string | null;
          owner_id?: string;
          position?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bookmark_categories_bookmark_id_fkey";
            columns: ["bookmark_id"];
            isOneToOne: false;
            referencedRelation: "bookmarks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bookmark_categories_bookmark_id_fkey";
            columns: ["bookmark_id"];
            isOneToOne: false;
            referencedRelation: "inbox_bookmarks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bookmark_categories_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bookmark_categories_import_id_fkey";
            columns: ["import_id"];
            isOneToOne: false;
            referencedRelation: "imports";
            referencedColumns: ["id"];
          },
        ];
      };
      bookmark_tags: {
        Row: {
          added_by: Database["public"]["Enums"]["added_by"];
          bookmark_id: string;
          confidence: number | null;
          created_at: string;
          id: string;
          merged_from: string | null;
          model: string | null;
          owner_id: string;
          removed_at: string | null;
          tag_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          added_by?: Database["public"]["Enums"]["added_by"];
          bookmark_id: string;
          confidence?: number | null;
          created_at?: string;
          id?: string;
          merged_from?: string | null;
          model?: string | null;
          owner_id?: string;
          removed_at?: string | null;
          tag_id: string;
          updated_at?: string;
        };
        Update: {
          added_by?: Database["public"]["Enums"]["added_by"];
          bookmark_id?: string;
          confidence?: number | null;
          created_at?: string;
          id?: string;
          merged_from?: string | null;
          model?: string | null;
          owner_id?: string;
          removed_at?: string | null;
          tag_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bookmark_tags_bookmark_id_fkey";
            columns: ["bookmark_id"];
            isOneToOne: false;
            referencedRelation: "bookmarks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bookmark_tags_bookmark_id_fkey";
            columns: ["bookmark_id"];
            isOneToOne: false;
            referencedRelation: "inbox_bookmarks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bookmark_tags_merged_from_fkey";
            columns: ["merged_from"];
            isOneToOne: false;
            referencedRelation: "tags";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bookmark_tags_tag_id_fkey";
            columns: ["tag_id"];
            isOneToOne: false;
            referencedRelation: "tags";
            referencedColumns: ["id"];
          },
        ];
      };
      bookmarks: {
        Row: {
          client_save_id: string | null;
          created_at: string;
          deleted_at: string | null;
          description: string;
          id: string;
          import_id: string | null;
          is_favorite: boolean;
          last_opened_at: string | null;
          normalized_url: string;
          note: string;
          open_count: number;
          original_url: string;
          owner_id: string;
          processing_state: Database["public"]["Enums"]["processing_state"];
          raindrop_id: string | null;
          saved_at: string;
          saved_via: Database["public"]["Enums"]["saved_via"];
          search: unknown;
          site_name: string;
          status: Database["public"]["Enums"]["bookmark_status"];
          title: string;
          type: Database["public"]["Enums"]["bookmark_type"];
          updated_at: string;
          url: string;
        };
        ComputedFields: never;
        Insert: {
          client_save_id?: string | null;
          created_at?: string;
          deleted_at?: string | null;
          description?: string;
          id?: string;
          import_id?: string | null;
          is_favorite?: boolean;
          last_opened_at?: string | null;
          normalized_url?: string;
          note?: string;
          open_count?: number;
          original_url?: string;
          owner_id?: string;
          processing_state?: Database["public"]["Enums"]["processing_state"];
          raindrop_id?: string | null;
          saved_at?: string;
          saved_via: Database["public"]["Enums"]["saved_via"];
          search?: never;
          site_name?: string;
          status?: Database["public"]["Enums"]["bookmark_status"];
          title?: string;
          type?: Database["public"]["Enums"]["bookmark_type"];
          updated_at?: string;
          url?: string;
        };
        Update: {
          client_save_id?: string | null;
          created_at?: string;
          deleted_at?: string | null;
          description?: string;
          id?: string;
          import_id?: string | null;
          is_favorite?: boolean;
          last_opened_at?: string | null;
          normalized_url?: string;
          note?: string;
          open_count?: number;
          original_url?: string;
          owner_id?: string;
          processing_state?: Database["public"]["Enums"]["processing_state"];
          raindrop_id?: string | null;
          saved_at?: string;
          saved_via?: Database["public"]["Enums"]["saved_via"];
          search?: never;
          site_name?: string;
          status?: Database["public"]["Enums"]["bookmark_status"];
          title?: string;
          type?: Database["public"]["Enums"]["bookmark_type"];
          updated_at?: string;
          url?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bookmarks_import_id_fkey";
            columns: ["import_id"];
            isOneToOne: false;
            referencedRelation: "imports";
            referencedColumns: ["id"];
          },
        ];
      };
      categories: {
        Row: {
          color: string;
          created_at: string;
          deleted_at: string | null;
          icon: string;
          id: string;
          import_id: string | null;
          name: string;
          origin: Database["public"]["Enums"]["category_origin"];
          owner_id: string;
          parent_id: string | null;
          pinned: boolean;
          position: number;
          sort_order: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          color?: string;
          created_at?: string;
          deleted_at?: string | null;
          icon?: string;
          id?: string;
          import_id?: string | null;
          name: string;
          origin?: Database["public"]["Enums"]["category_origin"];
          owner_id?: string;
          parent_id?: string | null;
          pinned?: boolean;
          position?: number;
          sort_order?: string;
          updated_at?: string;
        };
        Update: {
          color?: string;
          created_at?: string;
          deleted_at?: string | null;
          icon?: string;
          id?: string;
          import_id?: string | null;
          name?: string;
          origin?: Database["public"]["Enums"]["category_origin"];
          owner_id?: string;
          parent_id?: string | null;
          pinned?: boolean;
          position?: number;
          sort_order?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "categories_import_id_fkey";
            columns: ["import_id"];
            isOneToOne: false;
            referencedRelation: "imports";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "categories_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
        ];
      };
      import_items: {
        Row: {
          bookmark_id: string | null;
          created_at: string;
          id: string;
          import_id: string;
          merged_before: Json | null;
          outcome: Database["public"]["Enums"]["import_outcome"] | null;
          owner_id: string;
          planned: NonNullable<Json>;
          raw_row: NonNullable<Json>;
          reason: string | null;
          row_number: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          bookmark_id?: string | null;
          created_at?: string;
          id?: string;
          import_id: string;
          merged_before?: Json | null;
          outcome?: Database["public"]["Enums"]["import_outcome"] | null;
          owner_id?: string;
          planned: NonNullable<Json>;
          raw_row: NonNullable<Json>;
          reason?: string | null;
          row_number: number;
          updated_at?: string;
        };
        Update: {
          bookmark_id?: string | null;
          created_at?: string;
          id?: string;
          import_id?: string;
          merged_before?: Json | null;
          outcome?: Database["public"]["Enums"]["import_outcome"] | null;
          owner_id?: string;
          planned?: NonNullable<Json>;
          raw_row?: NonNullable<Json>;
          reason?: string | null;
          row_number?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "import_items_bookmark_id_fkey";
            columns: ["bookmark_id"];
            isOneToOne: false;
            referencedRelation: "bookmarks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "import_items_bookmark_id_fkey";
            columns: ["bookmark_id"];
            isOneToOne: false;
            referencedRelation: "inbox_bookmarks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "import_items_import_id_fkey";
            columns: ["import_id"];
            isOneToOne: false;
            referencedRelation: "imports";
            referencedColumns: ["id"];
          },
        ];
      };
      imports: {
        Row: {
          created_at: string;
          file_name: string;
          finished_at: string | null;
          id: string;
          owner_id: string;
          plan: NonNullable<Json>;
          result: NonNullable<Json>;
          row_count: number;
          source: Database["public"]["Enums"]["import_source"];
          started_at: string | null;
          status: Database["public"]["Enums"]["import_status"];
          undone_at: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          file_name?: string;
          finished_at?: string | null;
          id?: string;
          owner_id?: string;
          plan?: NonNullable<Json>;
          result?: NonNullable<Json>;
          row_count: number;
          source: Database["public"]["Enums"]["import_source"];
          started_at?: string | null;
          status?: Database["public"]["Enums"]["import_status"];
          undone_at?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          file_name?: string;
          finished_at?: string | null;
          id?: string;
          owner_id?: string;
          plan?: NonNullable<Json>;
          result?: NonNullable<Json>;
          row_count?: number;
          source?: Database["public"]["Enums"]["import_source"];
          started_at?: string | null;
          status?: Database["public"]["Enums"]["import_status"];
          undone_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      jobs: {
        Row: {
          attempts: number;
          bookmark_id: string | null;
          created_at: string;
          id: string;
          last_error: string | null;
          owner_id: string;
          payload: NonNullable<Json>;
          run_after: string;
          status: Database["public"]["Enums"]["job_status"];
          type: Database["public"]["Enums"]["job_type"];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          bookmark_id?: string | null;
          created_at?: string;
          id?: string;
          last_error?: string | null;
          owner_id?: string;
          payload?: NonNullable<Json>;
          run_after?: string;
          status?: Database["public"]["Enums"]["job_status"];
          type: Database["public"]["Enums"]["job_type"];
          updated_at?: string;
        };
        Update: {
          attempts?: number;
          bookmark_id?: string | null;
          created_at?: string;
          id?: string;
          last_error?: string | null;
          owner_id?: string;
          payload?: NonNullable<Json>;
          run_after?: string;
          status?: Database["public"]["Enums"]["job_status"];
          type?: Database["public"]["Enums"]["job_type"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "jobs_bookmark_id_fkey";
            columns: ["bookmark_id"];
            isOneToOne: false;
            referencedRelation: "bookmarks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "jobs_bookmark_id_fkey";
            columns: ["bookmark_id"];
            isOneToOne: false;
            referencedRelation: "inbox_bookmarks";
            referencedColumns: ["id"];
          },
        ];
      };
      media_files: {
        Row: {
          bookmark_id: string;
          created_at: string;
          height: number | null;
          id: string;
          kind: string;
          mime_type: string;
          original_url: string;
          owner_id: string;
          position: number;
          size: number;
          storage_key: string;
          width: number | null;
        };
        ComputedFields: never;
        Insert: {
          bookmark_id: string;
          created_at?: string;
          height?: number | null;
          id?: string;
          kind: string;
          mime_type: string;
          original_url: string;
          owner_id?: string;
          position: number;
          size: number;
          storage_key: string;
          width?: number | null;
        };
        Update: {
          bookmark_id?: string;
          created_at?: string;
          height?: number | null;
          id?: string;
          kind?: string;
          mime_type?: string;
          original_url?: string;
          owner_id?: string;
          position?: number;
          size?: number;
          storage_key?: string;
          width?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "media_files_bookmark_id_fkey";
            columns: ["bookmark_id"];
            isOneToOne: false;
            referencedRelation: "bookmarks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "media_files_bookmark_id_fkey";
            columns: ["bookmark_id"];
            isOneToOne: false;
            referencedRelation: "inbox_bookmarks";
            referencedColumns: ["id"];
          },
        ];
      };
      mentioned_links: {
        Row: {
          bookmark_id: string;
          comment_reddit_id: string | null;
          created_at: string;
          id: string;
          link_text: string | null;
          normalized_url: string;
          owner_id: string;
          saved_bookmark_id: string | null;
          url: string;
        };
        ComputedFields: never;
        Insert: {
          bookmark_id: string;
          comment_reddit_id?: string | null;
          created_at?: string;
          id?: string;
          link_text?: string | null;
          normalized_url: string;
          owner_id?: string;
          saved_bookmark_id?: string | null;
          url: string;
        };
        Update: {
          bookmark_id?: string;
          comment_reddit_id?: string | null;
          created_at?: string;
          id?: string;
          link_text?: string | null;
          normalized_url?: string;
          owner_id?: string;
          saved_bookmark_id?: string | null;
          url?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mentioned_links_bookmark_id_fkey";
            columns: ["bookmark_id"];
            isOneToOne: false;
            referencedRelation: "bookmarks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mentioned_links_bookmark_id_fkey";
            columns: ["bookmark_id"];
            isOneToOne: false;
            referencedRelation: "inbox_bookmarks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mentioned_links_saved_bookmark_id_fkey";
            columns: ["saved_bookmark_id"];
            isOneToOne: false;
            referencedRelation: "bookmarks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mentioned_links_saved_bookmark_id_fkey";
            columns: ["saved_bookmark_id"];
            isOneToOne: false;
            referencedRelation: "inbox_bookmarks";
            referencedColumns: ["id"];
          },
        ];
      };
      page_content: {
        Row: {
          bookmark_id: string;
          created_at: string;
          extracted_at: string;
          id: string;
          key_points: Json | null;
          language: string | null;
          owner_id: string;
          reader_key: string | null;
          snippet: string;
          summary: string | null;
          text_key: string | null;
          updated_at: string;
          word_count: number;
        };
        ComputedFields: never;
        Insert: {
          bookmark_id: string;
          created_at?: string;
          extracted_at?: string;
          id?: string;
          key_points?: Json | null;
          language?: string | null;
          owner_id?: string;
          reader_key?: string | null;
          snippet?: string;
          summary?: string | null;
          text_key?: string | null;
          updated_at?: string;
          word_count?: number;
        };
        Update: {
          bookmark_id?: string;
          created_at?: string;
          extracted_at?: string;
          id?: string;
          key_points?: Json | null;
          language?: string | null;
          owner_id?: string;
          reader_key?: string | null;
          snippet?: string;
          summary?: string | null;
          text_key?: string | null;
          updated_at?: string;
          word_count?: number;
        };
        Relationships: [
          {
            foreignKeyName: "page_content_bookmark_id_fkey";
            columns: ["bookmark_id"];
            isOneToOne: false;
            referencedRelation: "bookmarks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "page_content_bookmark_id_fkey";
            columns: ["bookmark_id"];
            isOneToOne: false;
            referencedRelation: "inbox_bookmarks";
            referencedColumns: ["id"];
          },
        ];
      };
      reddit_posts: {
        Row: {
          author: string | null;
          body: string;
          bookmark_id: string;
          captured_at: string;
          captured_by: string;
          comment_count: number | null;
          comments_key: string | null;
          comments_saved: number;
          created_at: string;
          flair: string | null;
          id: string;
          linked_url: string | null;
          next_recapture_at: string | null;
          nsfw: boolean;
          owner_id: string;
          post_type: string;
          posted_at: string | null;
          reddit_id: string;
          score: number | null;
          subreddit: string | null;
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          author?: string | null;
          body?: string;
          bookmark_id: string;
          captured_at?: string;
          captured_by: string;
          comment_count?: number | null;
          comments_key?: string | null;
          comments_saved?: number;
          created_at?: string;
          flair?: string | null;
          id?: string;
          linked_url?: string | null;
          next_recapture_at?: string | null;
          nsfw?: boolean;
          owner_id?: string;
          post_type?: string;
          posted_at?: string | null;
          reddit_id: string;
          score?: number | null;
          subreddit?: string | null;
          title?: string;
          updated_at?: string;
        };
        Update: {
          author?: string | null;
          body?: string;
          bookmark_id?: string;
          captured_at?: string;
          captured_by?: string;
          comment_count?: number | null;
          comments_key?: string | null;
          comments_saved?: number;
          created_at?: string;
          flair?: string | null;
          id?: string;
          linked_url?: string | null;
          next_recapture_at?: string | null;
          nsfw?: boolean;
          owner_id?: string;
          post_type?: string;
          posted_at?: string | null;
          reddit_id?: string;
          score?: number | null;
          subreddit?: string | null;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reddit_posts_bookmark_id_fkey";
            columns: ["bookmark_id"];
            isOneToOne: false;
            referencedRelation: "bookmarks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reddit_posts_bookmark_id_fkey";
            columns: ["bookmark_id"];
            isOneToOne: false;
            referencedRelation: "inbox_bookmarks";
            referencedColumns: ["id"];
          },
        ];
      };
      sent_changes: {
        Row: {
          created_at: string;
          field: string;
          id: string;
          made_at: string;
          owner_id: string;
          result: Json | null;
          source: string;
          source_at: number;
          status: string;
          subjects: string[];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          field?: string;
          id: string;
          made_at?: string;
          owner_id?: string;
          result?: Json | null;
          source?: string;
          source_at?: number;
          status?: string;
          subjects?: string[];
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          field?: string;
          id?: string;
          made_at?: string;
          owner_id?: string;
          result?: Json | null;
          source?: string;
          source_at?: number;
          status?: string;
          subjects?: string[];
          updated_at?: string;
        };
        Relationships: [];
      };
      snapshots: {
        Row: {
          attempts: number;
          bookmark_id: string;
          captured_at: string | null;
          checksum: string | null;
          created_at: string;
          error: string | null;
          id: string;
          kind: Database["public"]["Enums"]["snapshot_kind"];
          owner_id: string;
          run_after: string;
          size: number | null;
          status: Database["public"]["Enums"]["snapshot_status"];
          storage_key: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          bookmark_id: string;
          captured_at?: string | null;
          checksum?: string | null;
          created_at?: string;
          error?: string | null;
          id?: string;
          kind?: Database["public"]["Enums"]["snapshot_kind"];
          owner_id?: string;
          run_after?: string;
          size?: number | null;
          status?: Database["public"]["Enums"]["snapshot_status"];
          storage_key?: string | null;
          updated_at?: string;
        };
        Update: {
          attempts?: number;
          bookmark_id?: string;
          captured_at?: string | null;
          checksum?: string | null;
          created_at?: string;
          error?: string | null;
          id?: string;
          kind?: Database["public"]["Enums"]["snapshot_kind"];
          owner_id?: string;
          run_after?: string;
          size?: number | null;
          status?: Database["public"]["Enums"]["snapshot_status"];
          storage_key?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "snapshots_bookmark_id_fkey";
            columns: ["bookmark_id"];
            isOneToOne: false;
            referencedRelation: "bookmarks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "snapshots_bookmark_id_fkey";
            columns: ["bookmark_id"];
            isOneToOne: false;
            referencedRelation: "inbox_bookmarks";
            referencedColumns: ["id"];
          },
        ];
      };
      tags: {
        Row: {
          aliases: string[];
          created_at: string;
          deleted_at: string | null;
          id: string;
          merged_into: string | null;
          name: string;
          owner_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          aliases?: string[];
          created_at?: string;
          deleted_at?: string | null;
          id?: string;
          merged_into?: string | null;
          name: string;
          owner_id?: string;
          updated_at?: string;
        };
        Update: {
          aliases?: string[];
          created_at?: string;
          deleted_at?: string | null;
          id?: string;
          merged_into?: string | null;
          name?: string;
          owner_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tags_merged_into_fkey";
            columns: ["merged_into"];
            isOneToOne: false;
            referencedRelation: "tags";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      inbox_bookmarks: {
        Row: {
          client_save_id: string | null;
          created_at: string;
          deleted_at: string | null;
          description: string;
          id: string;
          is_favorite: boolean;
          last_opened_at: string | null;
          normalized_url: string;
          note: string;
          open_count: number;
          original_url: string;
          owner_id: string;
          processing_state: Database["public"]["Enums"]["processing_state"];
          saved_at: string;
          saved_via: Database["public"]["Enums"]["saved_via"];
          search: unknown;
          site_name: string;
          status: Database["public"]["Enums"]["bookmark_status"];
          title: string;
          type: Database["public"]["Enums"]["bookmark_type"];
          updated_at: string;
          url: string;
        };
        ComputedFields: never;
        Insert: {
          client_save_id?: string | null;
          created_at?: string | null;
          deleted_at?: string | null;
          description?: string | null;
          id?: string | null;
          is_favorite?: boolean | null;
          last_opened_at?: string | null;
          normalized_url?: string | null;
          note?: string | null;
          open_count?: number | null;
          original_url?: string | null;
          owner_id?: string | null;
          processing_state?: Database["public"]["Enums"]["processing_state"] | null;
          saved_at?: string | null;
          saved_via?: Database["public"]["Enums"]["saved_via"] | null;
          search?: unknown;
          site_name?: string | null;
          status?: Database["public"]["Enums"]["bookmark_status"] | null;
          title?: string | null;
          type?: Database["public"]["Enums"]["bookmark_type"] | null;
          updated_at?: string | null;
          url?: string | null;
        };
        Update: {
          client_save_id?: string | null;
          created_at?: string | null;
          deleted_at?: string | null;
          description?: string | null;
          id?: string | null;
          is_favorite?: boolean | null;
          last_opened_at?: string | null;
          normalized_url?: string | null;
          note?: string | null;
          open_count?: number | null;
          original_url?: string | null;
          owner_id?: string | null;
          processing_state?: Database["public"]["Enums"]["processing_state"] | null;
          saved_at?: string | null;
          saved_via?: Database["public"]["Enums"]["saved_via"] | null;
          search?: unknown;
          site_name?: string | null;
          status?: Database["public"]["Enums"]["bookmark_status"] | null;
          title?: string | null;
          type?: Database["public"]["Enums"]["bookmark_type"] | null;
          updated_at?: string | null;
          url?: string | null;
        };
        Relationships: [];
      };
    };
    Functions: {
      approve_category_suggestion: { Args: { suggestion: string }; Returns: string };
      begin_change: {
        Args: {
          age_ms: number;
          change: string;
          change_field: string;
          change_subjects: string[];
          from_source: string;
          from_source_at: number;
          made_by?: string;
        };
        Returns: {
          result: Json;
          skip: string[];
          state: string;
        }[];
      };
      bookmark_site: { Args: { site_name: string; url: string }; Returns: string };
      bookmarks_in_category: {
        Args: { category: string; max_results?: number };
        Returns: {
          client_save_id: string | null;
          created_at: string;
          deleted_at: string | null;
          description: string;
          id: string;
          import_id: string | null;
          is_favorite: boolean;
          last_opened_at: string | null;
          normalized_url: string;
          note: string;
          open_count: number;
          original_url: string;
          owner_id: string;
          processing_state: Database["public"]["Enums"]["processing_state"];
          raindrop_id: string | null;
          saved_at: string;
          saved_via: Database["public"]["Enums"]["saved_via"];
          search: unknown;
          site_name: string;
          status: Database["public"]["Enums"]["bookmark_status"];
          title: string;
          type: Database["public"]["Enums"]["bookmark_type"];
          updated_at: string;
          url: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "bookmarks";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      category_counts: {
        Args: Record<PropertyKey, never>;
        Returns: {
          bookmarks: number;
          category_id: string;
        }[];
      };
      category_guesses: { Args: { bookmark: string }; Returns: string[] };
      category_habits: { Args: Record<PropertyKey, never>; Returns: Json };
      category_last_used: {
        Args: Record<PropertyKey, never>;
        Returns: {
          category_id: string;
          last_used: string;
        }[];
      };
      category_subtree: { Args: { roots: string[] }; Returns: string[] };
      claim_bookmark_jobs: {
        Args: { max_jobs: number; p_bookmark_id: string };
        Returns: {
          attempts: number;
          bookmark_id: string | null;
          created_at: string;
          id: string;
          last_error: string | null;
          owner_id: string;
          payload: NonNullable<Json>;
          run_after: string;
          status: Database["public"]["Enums"]["job_status"];
          type: Database["public"]["Enums"]["job_type"];
          updated_at: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "jobs";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      claim_jobs: {
        Args: { max_jobs: number };
        Returns: {
          attempts: number;
          bookmark_id: string | null;
          created_at: string;
          id: string;
          last_error: string | null;
          owner_id: string;
          payload: NonNullable<Json>;
          run_after: string;
          status: Database["public"]["Enums"]["job_status"];
          type: Database["public"]["Enums"]["job_type"];
          updated_at: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "jobs";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      claim_snapshots: {
        Args: { max_pages: number };
        Returns: {
          attempts: number;
          bookmark_id: string;
          captured_at: string | null;
          checksum: string | null;
          created_at: string;
          error: string | null;
          id: string;
          kind: Database["public"]["Enums"]["snapshot_kind"];
          owner_id: string;
          run_after: string;
          size: number | null;
          status: Database["public"]["Enums"]["snapshot_status"];
          storage_key: string | null;
          updated_at: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "snapshots";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      date_span: { Args: { date_filter: string; tz: string }; Returns: Record<string, unknown> };
      delete_category_forever: { Args: { category: string }; Returns: number };
      empty_trash: {
        Args: Record<PropertyKey, never>;
        Returns: {
          bookmarks: number;
          categories: number;
        }[];
      };
      filter_bookmarks: {
        Args: { filters: Json; max_results?: number; query?: string; seed?: string; sort?: string };
        Returns: {
          client_save_id: string | null;
          created_at: string;
          deleted_at: string | null;
          description: string;
          id: string;
          import_id: string | null;
          is_favorite: boolean;
          last_opened_at: string | null;
          normalized_url: string;
          note: string;
          open_count: number;
          original_url: string;
          owner_id: string;
          processing_state: Database["public"]["Enums"]["processing_state"];
          raindrop_id: string | null;
          saved_at: string;
          saved_via: Database["public"]["Enums"]["saved_via"];
          search: unknown;
          site_name: string;
          status: Database["public"]["Enums"]["bookmark_status"];
          title: string;
          type: Database["public"]["Enums"]["bookmark_type"];
          updated_at: string;
          url: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "bookmarks";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      filter_counts: {
        Args: { filters: Json; query?: string };
        Returns: {
          bookmarks: number;
          facet: string;
          value: string;
        }[];
      };
      filter_rows: {
        Args: { filters: Json; query: string };
        Returns: {
          archived: boolean;
          cats: string[];
          favorite: boolean;
          has_note: boolean;
          id: string;
          needs: boolean;
          ok_archived: boolean;
          ok_categories: boolean;
          ok_date: boolean;
          ok_favorite: boolean;
          ok_needs: boolean;
          ok_notes: boolean;
          ok_sites: boolean;
          ok_tags: boolean;
          ok_types: boolean;
          rank: number;
          saved_at: string;
          site: string;
          tags: string[];
          type: Database["public"]["Enums"]["bookmark_type"];
        }[];
      };
      finish_change: { Args: { change: string; outcome: Json }; Returns: undefined };
      import_already_saved: {
        Args: { links: string[]; raindrop_ids: string[] };
        Returns: {
          normalized_url: string;
          raindrop_id: string;
        }[];
      };
      import_category_counts: {
        Args: { target_import: string };
        Returns: {
          bookmarks: number;
          path: string;
        }[];
      };
      import_category_path: {
        Args: { owner: string; path: string[]; target_import: string };
        Returns: string;
      };
      import_raindrop_batch: {
        Args: { max_rows: number; owner: string; target_import: string };
        Returns: number;
      };
      job_clock_tick: { Args: Record<PropertyKey, never>; Returns: boolean };
      job_worker_secret_matches: { Args: { token: string }; Returns: boolean };
      link_place: { Args: { link: string }; Returns: string };
      merge_tags: { Args: { source: string; target: string }; Returns: number };
      record_open: {
        Args: { bookmark: string; via: Database["public"]["Enums"]["saved_via"] };
        Returns: number;
      };
      reddit_post_key: { Args: { normalized: string }; Returns: string };
      restore_category: { Args: { category: string }; Returns: number };
      search_bookmarks: {
        Args: { max_results?: number; query: string };
        Returns: {
          client_save_id: string | null;
          created_at: string;
          deleted_at: string | null;
          description: string;
          id: string;
          import_id: string | null;
          is_favorite: boolean;
          last_opened_at: string | null;
          normalized_url: string;
          note: string;
          open_count: number;
          original_url: string;
          owner_id: string;
          processing_state: Database["public"]["Enums"]["processing_state"];
          raindrop_id: string | null;
          saved_at: string;
          saved_via: Database["public"]["Enums"]["saved_via"];
          search: unknown;
          site_name: string;
          status: Database["public"]["Enums"]["bookmark_status"];
          title: string;
          type: Database["public"]["Enums"]["bookmark_type"];
          updated_at: string;
          url: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "bookmarks";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      search_snippets: {
        Args: { ids: string[]; query: string };
        Returns: {
          field: string;
          id: string;
          snippet: string;
        }[];
      };
      set_job_worker: { Args: { bypass?: string; url: string }; Returns: undefined };
      settle_change: {
        Args: { change: string; made_by?: string };
        Returns: {
          result: Json;
          state: string;
        }[];
      };
      snapshot_candidates: {
        Args: Record<PropertyKey, never>;
        Returns: {
          bookmark_id: string;
          owner_id: string;
        }[];
      };
      snapshots_due: { Args: Record<PropertyKey, never>; Returns: number };
      tag_counts: {
        Args: Record<PropertyKey, never>;
        Returns: {
          bookmarks: number;
          tag_id: string;
        }[];
      };
      telling_words: { Args: { words: string[] }; Returns: string[] };
      trash_category: { Args: { category: string }; Returns: number };
      undo_category_suggestion: { Args: { suggestion: string }; Returns: undefined };
      undo_import: { Args: { target_import: string }; Returns: undefined };
      unmerge_tags: { Args: { source: string; target: string }; Returns: number };
      word_key: { Args: { word: string }; Returns: string };
    };
    Enums: {
      activity_event: "saved" | "opened" | "opened_copy" | "shared";
      added_by: "user" | "import" | "ai";
      ai_suggestion_kind: "category" | "tag" | "icon";
      ai_suggestion_status: "pending" | "approved" | "rejected";
      bookmark_status: "active" | "archived";
      bookmark_type: "article" | "video" | "image" | "pdf" | "reddit" | "note" | "other";
      category_origin: "user" | "import" | "ai";
      import_outcome: "imported" | "merged" | "skipped";
      import_source: "raindrop_csv" | "raindrop_html";
      import_status: "uploading" | "queued" | "running" | "done" | "undone";
      job_status: "queued" | "running" | "done" | "failed";
      job_type:
        | "fetch_details"
        | "import_batch"
        | "read_page"
        | "suggest_categories"
        | "suggest_icon"
        | "suggest_tags";
      processing_state: "pending" | "done" | "needs_details";
      saved_via: "android" | "extension" | "web" | "import";
      snapshot_kind: "page" | "raindrop" | "wayback" | "extension";
      snapshot_status: "waiting" | "running" | "done" | "failed";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      activity_event: ["saved", "opened", "opened_copy", "shared"],
      added_by: ["user", "import", "ai"],
      ai_suggestion_kind: ["category", "tag", "icon"],
      ai_suggestion_status: ["pending", "approved", "rejected"],
      bookmark_status: ["active", "archived"],
      bookmark_type: ["article", "video", "image", "pdf", "reddit", "note", "other"],
      category_origin: ["user", "import", "ai"],
      import_outcome: ["imported", "merged", "skipped"],
      import_source: ["raindrop_csv", "raindrop_html"],
      import_status: ["uploading", "queued", "running", "done", "undone"],
      job_status: ["queued", "running", "done", "failed"],
      job_type: [
        "fetch_details",
        "import_batch",
        "read_page",
        "suggest_categories",
        "suggest_icon",
        "suggest_tags",
      ],
      processing_state: ["pending", "done", "needs_details"],
      saved_via: ["android", "extension", "web", "import"],
      snapshot_kind: ["page", "raindrop", "wayback", "extension"],
      snapshot_status: ["waiting", "running", "done", "failed"],
    },
  },
} as const;

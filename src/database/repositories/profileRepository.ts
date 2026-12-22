import type { Database } from '@/database/types';
import {
  EMPTY_PREFERENCES,
  normalizeDisplayName,
  normalizePreferences,
  type UserPreferences,
} from '@/features/profile/preferences';

export type UserRecord = {
  id: string;
  email: string | null;
  displayName: string | null;
  isGuest: boolean;
  createdAt: string;
  updatedAt: string;
};

export type Profile = { user: UserRecord; preferences: UserPreferences };

type UserRow = {
  id: string;
  email: string | null;
  display_name: string | null;
  is_guest: number;
  created_at: string;
  updated_at: string;
};

type PreferencesRow = {
  preferred_styles: string;
  preferred_colors: string;
  disliked_styles: string;
  preferred_occasions: string;
  preferred_seasons: string;
  preferred_fit: string | null;
  clothing_preferences: string;
  favorite_outfit_types: string;
  sizes: string;
};

function parseJson(text: string | null | undefined, fallback: unknown): unknown {
  if (!text) return fallback;
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

function toUser(row: UserRow): UserRecord {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    isGuest: row.is_guest === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toPreferences(row: PreferencesRow | null): UserPreferences {
  if (!row) return EMPTY_PREFERENCES;
  return normalizePreferences({
    preferredStyles: parseJson(row.preferred_styles, []),
    preferredColors: parseJson(row.preferred_colors, []),
    dislikedStyles: parseJson(row.disliked_styles, []),
    preferredOccasions: parseJson(row.preferred_occasions, []),
    preferredSeasons: parseJson(row.preferred_seasons, []),
    preferredFit: row.preferred_fit,
    clothingPreferences: parseJson(row.clothing_preferences, []),
    favoriteOutfitTypes: parseJson(row.favorite_outfit_types, []),
    sizes: parseJson(row.sizes, {}),
  });
}

export type EnsureUserInput = { id: string; email: string | null; isGuest: boolean };

export function createProfileRepository(db: Database) {
  return {
    /** Creates the local user row if missing and keeps the email in sync for account users. */
    async ensureUser({ id, email, isGuest }: EnsureUserInput): Promise<void> {
      await db.runAsync(
        `INSERT INTO users (id, email, is_guest) VALUES (?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           email = excluded.email,
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE users.email IS NOT excluded.email`,
        id,
        email,
        isGuest ? 1 : 0,
      );
    },

    async getProfile(userId: string): Promise<Profile | null> {
      const user = await db.getFirstAsync<UserRow>('SELECT * FROM users WHERE id = ?', userId);
      if (!user) return null;
      const prefs = await db.getFirstAsync<PreferencesRow>('SELECT * FROM user_preferences WHERE user_id = ?', userId);
      return { user: toUser(user), preferences: toPreferences(prefs) };
    },

    /** Saves the display name and preferences atomically. Values are normalised before they are stored. */
    async saveProfile(
      userId: string,
      input: { displayName: string; preferences: Partial<UserPreferences> },
      newId: () => string,
    ): Promise<Profile> {
      const prefs = normalizePreferences(input.preferences);
      const displayName = normalizeDisplayName(input.displayName);
      await db.withTransactionAsync(async () => {
        const updated = await db.runAsync(
          `UPDATE users SET display_name = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`,
          displayName,
          userId,
        );
        if (updated.changes === 0) throw new Error(`User ${userId} does not exist`);
        await db.runAsync(
          `INSERT INTO user_preferences (
             id, user_id, preferred_styles, preferred_colors, disliked_styles, preferred_occasions,
             preferred_seasons, preferred_fit, clothing_preferences, favorite_outfit_types, sizes
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (user_id) DO UPDATE SET
             preferred_styles = excluded.preferred_styles,
             preferred_colors = excluded.preferred_colors,
             disliked_styles = excluded.disliked_styles,
             preferred_occasions = excluded.preferred_occasions,
             preferred_seasons = excluded.preferred_seasons,
             preferred_fit = excluded.preferred_fit,
             clothing_preferences = excluded.clothing_preferences,
             favorite_outfit_types = excluded.favorite_outfit_types,
             sizes = excluded.sizes,
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
          newId(),
          userId,
          JSON.stringify(prefs.preferredStyles),
          JSON.stringify(prefs.preferredColors),
          JSON.stringify(prefs.dislikedStyles),
          JSON.stringify(prefs.preferredOccasions),
          JSON.stringify(prefs.preferredSeasons),
          prefs.preferredFit,
          JSON.stringify(prefs.clothingPreferences),
          JSON.stringify(prefs.favoriteOutfitTypes),
          JSON.stringify(prefs.sizes),
        );
      });
      const saved = await this.getProfile(userId);
      if (!saved) throw new Error(`User ${userId} disappeared while saving`);
      return saved;
    },

    /** Deletes a user and (via ON DELETE CASCADE) everything that belongs to them. */
    async deleteUser(userId: string): Promise<void> {
      await db.runAsync('DELETE FROM users WHERE id = ?', userId);
    },
  };
}

export type ProfileRepository = ReturnType<typeof createProfileRepository>;

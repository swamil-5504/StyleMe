# Database

Local-first: SQLite (`expo-sqlite`, file `styleme.db`) is the source of truth on the device.

## Connection and migrations

- `src/database/database.ts`: `getDatabase()` opens the database once and runs pending migrations.
- `src/database/migrations.ts`: ordered, append-only migrations. All pending migrations and the
  `PRAGMA user_version` bump run in one transaction, so a failed upgrade leaves the previous schema intact.
  A database newer than the app is refused instead of being modified.
- `PRAGMA foreign_keys = ON` and WAL mode are set on every connection.

## Schema (v1)

| Table | Columns | Notes |
|---|---|---|
| `users` | id, email, display_name, is_guest, created_at, updated_at | Guests: `guest-<uuid>`; accounts: Supabase user id. Unique email (partial index). |
| `user_preferences` | id, user_id (unique, FK → users ON DELETE CASCADE), preferred_styles, preferred_colors, disliked_styles, preferred_occasions, preferred_seasons, preferred_fit, clothing_preferences, favorite_outfit_types, sizes, updated_at | List fields are JSON arrays of catalogue ids; `sizes` is a JSON object. Values are validated by `normalizePreferences` before writing. |

Planned: `clothing_items`, `processing_jobs` (v0.3/0.4), `outfits`, `outfit_items`, `outfit_feedback` (v0.6).

## Repositories

`createProfileRepository(db)`: `ensureUser`, `getProfile`, `saveProfile` (transactional), `deleteUser`
(cascades). Screens access data through TanStack Query hooks in `src/features/profile/useProfile.ts`.

## Tests

`tests/database.test.ts` runs the real migration SQL and repository queries against an in-memory SQLite database
(Node's built-in `node:sqlite`) through `tests/helpers/nodeSqlite.ts`.

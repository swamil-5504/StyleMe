# Database

Local-first: SQLite (`expo-sqlite`, file `styleme.db`) is the source of truth on the device.

## Connection and migrations

- `src/database/database.ts`: `getDatabase()` opens the database once and runs pending migrations.
- `src/database/migrations.ts`: ordered, append-only migrations. All pending migrations and the
  `PRAGMA user_version` bump run in one transaction, so a failed upgrade leaves the previous schema intact.
  A database newer than the app is refused instead of being modified.
- `PRAGMA foreign_keys = ON` and WAL mode are set on every connection.

## Schema (v2)

| Table | Columns | Notes |
|---|---|---|
| `users` | id, email, display_name, is_guest, created_at, updated_at | Guests: `guest-<uuid>`; accounts: Supabase user id. Unique email (partial index). |
| `user_preferences` | id, user_id (unique, FK → users ON DELETE CASCADE), preferred_styles, preferred_colors, disliked_styles, preferred_occasions, preferred_seasons, preferred_fit, clothing_preferences, favorite_outfit_types, sizes, updated_at | List fields are JSON arrays of catalogue ids; `sizes` is a JSON object. Values are validated by `normalizePreferences` before writing. |

| `clothing_items` | id, user_id (FK → users CASCADE), name (1–60 chars), category, subcategory, primary_color, secondary_colors, pattern, material, fit, sleeve_length, season, style_tags, tags, formality_score (1–5), classification_confidence (0–1), original/transparent/preview/thumbnail image paths, image_width, image_height, is_favorite, created_at, updated_at | Added in migration 2. List fields are JSON arrays. Image paths are relative to the app's documents folder, so they survive app updates. Indexes on (user_id, created_at) and (user_id, category). |
| `processing_jobs` | id, clothing_item_id (FK → clothing_items CASCADE), status (pending/running/completed/failed), processing_stage, error_message, created_at, updated_at | v0.3 records a completed `ingest` job per upload; v0.4 adds background-removal stages. |

Planned: `outfits`, `outfit_items`, `outfit_feedback` (v0.6). Outfit items will reference `clothing_items` with
`ON DELETE CASCADE` so deleting a garment cannot leave a broken outfit.

## Repositories

`createProfileRepository(db)`: `ensureUser`, `getProfile`, `saveProfile` (transactional), `deleteUser`
(cascades).

`createWardrobeRepository(db)`: `listItems`, `getItem`, `createItem` (item + ingest job in one transaction),
`updateItem`, `replaceImages`, `setFavorite`, `deleteItems` and `allImagePaths`. Every query filters by `user_id`;
deletes return the image paths so the caller removes the files after the rows. Screens access data through TanStack Query hooks in `src/features/profile/useProfile.ts`.

## Tests

`tests/database.test.ts` runs the real migration SQL and repository queries against an in-memory SQLite database
(Node's built-in `node:sqlite`) through `tests/helpers/nodeSqlite.ts`.

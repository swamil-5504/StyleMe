import { useCallback, useState } from 'react';

import { EMPTY_PREFERENCES } from '@/features/profile/preferences';
import { useProfile, type ProfileDraft } from '@/features/profile/useProfile';

/**
 * Editable copy of the stored profile. Until the user edits something, the draft is derived from the
 * profile loaded from SQLite; the first edit snapshots it into local state.
 */
export function useProfileDraft() {
  const profile = useProfile();
  const [edited, setEdited] = useState<ProfileDraft | null>(null);

  const stored: ProfileDraft = profile.data
    ? { displayName: profile.data.user.displayName ?? '', preferences: profile.data.preferences }
    : { displayName: '', preferences: EMPTY_PREFERENCES };
  const draft = edited ?? stored;

  const setDraft = useCallback(
    (fn: (d: ProfileDraft) => ProfileDraft) => setEdited((prev) => fn(prev ?? stored)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `stored` only matters before the first edit
    [profile.data],
  );

  return { draft, setDraft, ready: profile.isSuccess, error: profile.error };
}

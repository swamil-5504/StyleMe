import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';

import { getDatabase } from '@/database/database';
import { createProfileRepository, type Profile } from '@/database/repositories/profileRepository';
import type { UserPreferences } from '@/features/profile/preferences';
import { useSessionStore } from '@/store/sessionStore';

const profileKey = (userId: string | null) => ['profile', userId] as const;

async function repository() {
  return createProfileRepository(await getDatabase());
}

/** The signed-in user's local profile (display name + style preferences) from SQLite. */
export function useProfile() {
  const userId = useSessionStore((s) => s.userId);
  return useQuery({
    queryKey: profileKey(userId),
    enabled: !!userId,
    queryFn: async (): Promise<Profile | null> => (userId ? (await repository()).getProfile(userId) : null),
  });
}

export type ProfileDraft = { displayName: string; preferences: UserPreferences };

export function useSaveProfile() {
  const userId = useSessionStore((s) => s.userId);
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (draft: ProfileDraft) => {
      if (!userId) throw new Error('No active session');
      return (await repository()).saveProfile(userId, draft, () => Crypto.randomUUID());
    },
    onSuccess: (profile) => client.setQueryData(profileKey(profile.user.id), profile),
  });
}

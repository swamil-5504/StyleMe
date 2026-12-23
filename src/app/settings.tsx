import { useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { useState } from 'react';
import { router } from 'expo-router';
import { ScrollView, StyleSheet } from 'react-native';

import { FormMessage } from '@/components/FormMessage';
import { ListRow, ListSection } from '@/components/ListRow';
import { useProcessingSettings } from '@/services/processing/settingsStore';
import { isSupabaseConfigured } from '@/features/auth/config';
import { deleteLocalDataAndSignOut, signOut } from '@/features/auth/session';
import { useSessionStore } from '@/store/sessionStore';
import { colors, spacing } from '@/theme/tokens';
import { confirmDestructive as confirm } from '@/utils/dialogs';

export default function Settings() {
  const processingUrl = useProcessingSettings((st) => st.url);
  const { mode, email } = useSessionStore();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const isGuest = mode === 'guest';

  async function deleteData() {
    try {
      await deleteLocalDataAndSignOut();
      queryClient.clear();
    } catch (e) {
      console.warn('[settings] delete failed', e);
      setError('Could not delete data. Please try again.');
    }
  }

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content} contentInsetAdjustmentBehavior="automatic">
      <FormMessage tone="error" message={error} />
      <ListSection title="Account">
        <ListRow label="Signed in as" value={isGuest ? 'Guest' : (email ?? 'Account')} />
        <ListRow label="Cloud accounts" value={isSupabaseConfigured ? 'Available' : 'Not configured'} last />
      </ListSection>

      <ListSection title="Photo processing">
        <ListRow
          label="Processing server"
          value={processingUrl ? 'Paired' : 'Not set up'}
          onPress={() => router.push('/processing')}
          last
        />
      </ListSection>

      <ListSection title="Data">
        <ListRow label="Storage" value="SQLite on this device" />
        <ListRow
          label={isGuest ? 'Delete guest data' : 'Remove data from this device'}
          destructive
          last
          onPress={() =>
            confirm(
              isGuest ? 'Delete guest data?' : 'Remove data from this device?',
              isGuest
                ? 'Your profile and preferences on this device will be permanently deleted.'
                : 'Your profile and preferences are removed from this device and you are signed out. Your cloud account is not deleted.',
              'Delete',
              () => void deleteData(),
            )
          }
        />
      </ListSection>

      <ListSection title="About">
        <ListRow label="Version" value={Constants.expoConfig?.version ?? 'unknown'} last />
      </ListSection>

      <ListSection>
        <ListRow
          label={isGuest ? 'Leave guest mode' : 'Sign out'}
          destructive
          last
          onPress={() =>
            confirm(
              isGuest ? 'Leave guest mode?' : 'Sign out?',
              isGuest
                ? 'Your guest profile stays on this device and comes back when you continue as a guest again.'
                : 'Your data stays on this device for when you sign in again.',
              isGuest ? 'Leave' : 'Sign out',
              () => void signOut(),
            )
          }
        />
      </ListSection>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.xl, gap: spacing.xl },
});

import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { FormMessage } from '@/components/FormMessage';
import { FormScreen } from '@/components/FormScreen';
import { ClothingForm } from '@/features/wardrobe/components/ClothingForm';
import { draftFromItem, validateDraft, type ClothingDraft, type DraftErrors } from '@/features/wardrobe/model';
import { useClothingItem, useUpdateClothing } from '@/features/wardrobe/useWardrobe';

export default function EditClothing() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: item } = useClothingItem(id);
  const update = useUpdateClothing();
  const [draft, setDraft] = useState<ClothingDraft | null>(null);
  const [errors, setErrors] = useState<DraftErrors>({});

  if (!item) {
    return (
      <FormScreen footer={<Button label="Close" onPress={() => router.back()} />}>
        <EmptyState title="Item not found" description="It may have been deleted." />
      </FormScreen>
    );
  }

  const current = draft ?? draftFromItem(item);

  function save() {
    const result = validateDraft(current);
    if (!result.ok) return setErrors(result.errors);
    setErrors({});
    update.mutate({ id: item!.id, draft: result.value }, { onSuccess: () => router.back() });
  }

  return (
    <FormScreen footer={<Button label="Save changes" loading={update.isPending} onPress={save} />}>
      <FormMessage tone="error" message={update.isError ? 'Could not save your changes. Try again.' : null} />
      <ClothingForm draft={current} onChange={setDraft} errors={errors} />
    </FormScreen>
  );
}

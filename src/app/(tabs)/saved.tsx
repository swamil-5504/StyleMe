import { EmptyState } from '@/components/EmptyState';
import { GarmentGlyph } from '@/components/illustrations/GarmentGlyph';
import { Screen } from '@/components/Screen';
import { ScreenHeader } from '@/components/ScreenHeader';

export default function Saved() {
  return (
    <Screen>
      <ScreenHeader overline="Collection" title="Saved outfits" />
      <EmptyState
        illustration={<GarmentGlyph kind="shoe" size={104} />}
        title="Nothing saved"
        description="Outfits you save from the AI Stylist will be kept here."
        availability="Saving arrives in v0.6"
      />
    </Screen>
  );
}

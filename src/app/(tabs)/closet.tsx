import { EmptyState } from '@/components/EmptyState';
import { GarmentGlyph } from '@/components/illustrations/GarmentGlyph';
import { Screen } from '@/components/Screen';
import { ScreenHeader } from '@/components/ScreenHeader';

export default function Closet() {
  return (
    <Screen>
      <ScreenHeader overline="Wardrobe" title="My Closet" />
      <EmptyState
        illustration={<GarmentGlyph kind="jacket" size={104} />}
        title="Your closet is empty"
        description="Photograph a garment on any background. StyleMe will cut it out, straighten it and place it on a clean grey backdrop."
        availability="Photo upload arrives in v0.3"
      />
    </Screen>
  );
}

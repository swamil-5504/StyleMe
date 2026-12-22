import { EmptyState } from '@/components/EmptyState';
import { GarmentGlyph } from '@/components/illustrations/GarmentGlyph';
import { Screen } from '@/components/Screen';
import { ScreenHeader } from '@/components/ScreenHeader';

export default function Stylist() {
  return (
    <Screen>
      <ScreenHeader overline="AI Stylist" title="Outfits from your closet" />
      <EmptyState
        illustration={<GarmentGlyph kind="trousers" size={104} />}
        title="No outfits yet"
        description="The stylist only combines clothes you own, and scores each outfit on colour harmony, compatibility, style, formality and season."
        availability="Outfit suggestions arrive in v0.6"
      />
    </Screen>
  );
}

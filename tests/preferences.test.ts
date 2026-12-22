import { normalizeDisplayName, normalizePreferences } from '@/features/profile/preferences';

describe('normalizePreferences', () => {
  it('keeps only known, unique values and resolves like/dislike conflicts', () => {
    const p = normalizePreferences({
      preferredStyles: ['minimalist', 'minimalist', 'bogus', 3],
      dislikedStyles: ['minimalist', 'vintage'],
      preferredColors: 'navy',
      preferredFit: 'baggy',
      preferredSeasons: ['winter'],
      sizes: { top: '  L ', shoe: 42, extra: 'x' },
    });
    expect(p.preferredStyles).toEqual(['minimalist']);
    expect(p.dislikedStyles).toEqual(['vintage']);
    expect(p.preferredColors).toEqual([]);
    expect(p.preferredFit).toBeNull();
    expect(p.preferredSeasons).toEqual(['winter']);
    expect(p.sizes).toEqual({ top: 'L' });
  });

  it('normalises display names', () => {
    expect(normalizeDisplayName('   ')).toBeNull();
    expect(normalizeDisplayName('  Ada   Lovelace ')).toBe('Ada Lovelace');
    expect(normalizeDisplayName('x'.repeat(60))?.length).toBe(40);
  });
});

import { EMPTY_DRAFT, parseTags, suggestedName, validateDraft } from '@/features/wardrobe/model';

describe('clothing draft validation', () => {
  it('requires a known category', () => {
    expect(validateDraft({ ...EMPTY_DRAFT })).toEqual({ ok: false, errors: { category: 'Choose a category.' } });
    expect(validateDraft({ ...EMPTY_DRAFT, category: 'cape' }).ok).toBe(false);
  });

  it('suggests a name from colour and category when blank', () => {
    const r = validateDraft({ ...EMPTY_DRAFT, category: 'tshirt', primaryColor: 'navy', name: '   ' });
    expect(r.ok && r.value.name).toBe('Navy t-shirt');
    expect(suggestedName('jeans', null)).toBe('Jeans');
    expect(suggestedName('jeans', 'multicolour')).toBe('Jeans');
  });

  it('drops unknown ids, duplicate colours and inapplicable sleeve length', () => {
    const r = validateDraft({
      ...EMPTY_DRAFT,
      category: 'jeans',
      name: 'My  jeans',
      primaryColor: 'blue',
      secondaryColors: ['blue', 'white', 'neon'],
      pattern: 'zigzag',
      sleeveLength: 'long',
      seasons: ['winter', 'winter', 'monsoon'],
      formality: 7,
      tags: ['Weekend', 'weekend ', ''],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toMatchObject({
      name: 'My jeans',
      secondaryColors: ['white'],
      pattern: null,
      sleeveLength: null,
      seasons: ['winter'],
      formality: null,
      tags: ['weekend'],
    });
  });

  it('keeps sleeve length for tops', () => {
    const r = validateDraft({ ...EMPTY_DRAFT, category: 'shirt', sleeveLength: 'long', formality: 4 });
    expect(r.ok && r.value.sleeveLength).toBe('long');
    expect(r.ok && r.value.formality).toBe(4);
  });

  it('parses comma-separated tags', () => {
    expect(parseTags(' Gift, linen ,, LINEN, a  b ')).toEqual(['gift', 'linen', 'a b']);
  });
});

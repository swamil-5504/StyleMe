import { colorPair } from '@/ml/recommendations/color';
import { DeterministicEngine } from '@/ml/recommendations/engine';
import { DEFAULT_WEIGHTS, ruleScore } from '@/ml/recommendations/score';
import type { FeedbackEvent, StylistItem } from '@/ml/recommendations/types';

function item(
  id: string,
  category: string,
  primaryColor: string | null,
  extra: Partial<StylistItem> = {},
): StylistItem {
  return {
    id,
    name: `${primaryColor ?? ''} ${category}`.trim(),
    category,
    primaryColor,
    secondaryColors: [],
    pattern: 'solid',
    material: null,
    fit: null,
    sleeveLength: null,
    seasons: [],
    styleTags: [],
    formality: null,
    isFavorite: false,
    ...extra,
  };
}

/** The example closet from the product spec. */
const SPEC_CLOSET: StylistItem[] = [
  item('tee', 'tshirt', 'black', { fit: 'oversized', styleTags: ['streetwear', 'casual'] }),
  item('jeans', 'jeans', 'blue', { fit: 'regular', material: 'denim', styleTags: ['casual'] }),
  item('sneakers', 'sneakers', 'white', { styleTags: ['casual', 'minimalist'] }),
  item('jacket', 'jacket', 'black', { material: 'denim', styleTags: ['streetwear'] }),
  item('chinos', 'trousers', 'beige', { fit: 'slim', styleTags: ['smart-casual', 'minimalist'] }),
];
const ids = new Set(SPEC_CLOSET.map((i) => i.id));

describe('outfit recommendations', () => {
  const engine = new DeterministicEngine();
  const ctx = { occasion: 'casual', season: 'spring' };

  it('uses only items from the closet, each at most once', () => {
    const recs = engine.recommend(SPEC_CLOSET, ctx);
    expect(recs.length).toBeGreaterThan(0);
    for (const r of recs) {
      const outfitIds = r.pieces.map((p) => p.item.id);
      outfitIds.forEach((id) => expect(ids.has(id)).toBe(true));
      expect(new Set(outfitIds).size).toBe(outfitIds.length);
      expect(r.pieces.some((p) => p.role === 'top')).toBe(true);
      expect(r.pieces.some((p) => p.role === 'bottom')).toBe(true);
    }
  });

  it('never invents an item and returns nothing for an incomplete closet', () => {
    expect(engine.recommend([SPEC_CLOSET[0], SPEC_CLOSET[2]], ctx)).toEqual([]); // no bottoms, no dress
    expect(engine.recommend([], ctx)).toEqual([]);
  });

  it('is deterministic for the same inputs', () => {
    const a = new DeterministicEngine().recommend(SPEC_CLOSET, ctx);
    const b = new DeterministicEngine().recommend([...SPEC_CLOSET].reverse(), ctx);
    expect(b.map((r) => [r.signature, r.scores.overall])).toEqual(a.map((r) => [r.signature, r.scores.overall]));
  });

  it('never repeats a combination', () => {
    const recs = engine.recommend(SPEC_CLOSET, ctx, { limit: 20 });
    expect(new Set(recs.map((r) => r.signature)).size).toBe(recs.length);
  });

  it('computes the overall score with the documented weighted formula', () => {
    const [r] = engine.recommend(SPEC_CLOSET, ctx);
    const f = r.scores.factors;
    const expected =
      (0.3 * f.color.score +
        0.25 * f.compatibility.score +
        0.2 * f.style.score +
        0.15 * f.formality.score +
        0.1 * f.season.score) /
      1;
    expect(r.scores.rule).toBeCloseTo(expected, 0);
    expect(ruleScore(f, DEFAULT_WEIGHTS)).toBe(r.scores.rule);
    expect(r.scores.overall).toBeGreaterThanOrEqual(0);
    expect(r.scores.overall).toBeLessThanOrEqual(100);
    expect(r.explanation.length).toBeGreaterThan(10);
  });

  it('respects must-include and exclude filters', () => {
    const withChinos = engine.recommend(SPEC_CLOSET, { ...ctx, mustInclude: ['chinos'] });
    expect(withChinos.length).toBeGreaterThan(0);
    withChinos.forEach((r) => expect(r.pieces.some((p) => p.item.id === 'chinos')).toBe(true));
    const noJacket = engine.recommend(SPEC_CLOSET, { ...ctx, exclude: ['jacket'] });
    noJacket.forEach((r) => expect(r.pieces.some((p) => p.item.id === 'jacket')).toBe(false));
  });

  it('adds outerwear when it is cold and avoids it when it is hot', () => {
    engine
      .recommend(SPEC_CLOSET, { occasion: 'casual', season: 'winter', temperatureC: 2 })
      .forEach((r) => expect(r.pieces.some((p) => p.role === 'outerwear')).toBe(true));
    const hot = new DeterministicEngine().recommend(SPEC_CLOSET, {
      occasion: 'casual',
      season: 'summer',
      temperatureC: 30,
    });
    expect(hot[0].pieces.some((p) => p.role === 'outerwear')).toBe(false);
  });

  it('offers only owned items of the same role as alternatives', () => {
    const [r] = engine.recommend(SPEC_CLOSET, ctx);
    const current = r.pieces.find((p) => p.role === 'bottom')!.item.id;
    const alts = engine.alternatives(r, 'bottom', SPEC_CLOSET, ctx);
    expect(alts.length).toBe(1); // jeans <-> chinos
    alts.forEach((a) => {
      const bottom = a.pieces.find((p) => p.role === 'bottom')!.item;
      expect(ids.has(bottom.id)).toBe(true);
      expect(bottom.id).not.toBe(current);
    });
  });

  it('builds dress outfits', () => {
    const closet = [item('dress', 'dress', 'navy'), item('heels', 'formal-shoes', 'beige')];
    const [r] = engine.recommend(closet, { occasion: 'date', season: null });
    expect(r.pieces.map((p) => p.role).sort()).toEqual(['dress', 'shoes']);
  });
});

describe('colour theory', () => {
  it('ranks classic pairs above clashing ones', () => {
    expect(colorPair('navy', 'beige').score).toBeGreaterThan(colorPair('red', 'green').score);
    expect(colorPair('black', 'white').score).toBeGreaterThan(colorPair('orange', 'purple').score);
  });

  it('treats neutrals as easy to pair and denim blue as a neutral', () => {
    expect(colorPair('grey', 'red').score).toBeGreaterThanOrEqual(85);
    expect(colorPair('blue', 'orange', 'jeans', 'tshirt').score).toBeGreaterThan(
      colorPair('blue', 'orange', 'shirt', 'tshirt').score,
    );
  });

  it('scores a navy + beige outfit above a red + green one', () => {
    const engine = new DeterministicEngine();
    const shoes = item('s', 'sneakers', 'white');
    const good = engine.score(
      [
        { role: 'top', item: item('a', 'shirt', 'navy') },
        { role: 'bottom', item: item('b', 'trousers', 'beige') },
        { role: 'shoes', item: shoes },
      ],
      { occasion: null, season: null },
    );
    const bad = engine.score(
      [
        { role: 'top', item: item('c', 'shirt', 'red') },
        { role: 'bottom', item: item('d', 'trousers', 'green') },
        { role: 'shoes', item: shoes },
      ],
      { occasion: null, season: null },
    );
    expect(good.factors.color.score).toBeGreaterThan(bad.factors.color.score);
    expect(good.overall).toBeGreaterThan(bad.overall);
  });
});

describe('personalisation', () => {
  // Two equally good palettes: navy-led and olive-led.
  const closet: StylistItem[] = [
    item('navy-top', 'shirt', 'navy'),
    item('olive-top', 'shirt', 'olive'),
    item('beige-chino', 'trousers', 'beige'),
    item('white-chino', 'trousers', 'white'),
    item('shoes', 'sneakers', 'white'),
  ];
  const ctx = { occasion: null, season: null };
  const rank = (engine: DeterministicEngine, top: string) =>
    engine.recommend(closet, ctx, { limit: 10 }).findIndex((r) => r.pieces[0].item.id === top);

  it('learns from likes: liked colours move up', () => {
    const base = new DeterministicEngine();
    const before = base.recommend(closet, ctx, { limit: 10 });
    const oliveOutfits = before.filter((r) => r.pieces.some((p) => p.item.id === 'olive-top'));
    const feedback: FeedbackEvent[] = [];
    for (let k = 0; k < 10; k++) {
      for (const r of oliveOutfits) {
        feedback.push({ signature: r.signature, itemIds: r.pieces.map((p) => p.item.id), type: 'like' });
      }
      for (const r of before.filter((x) => x.pieces.some((p) => p.item.id === 'navy-top'))) {
        feedback.push({ signature: r.signature, itemIds: r.pieces.map((p) => p.item.id), type: 'skip' });
      }
    }
    const personal = new DeterministicEngine({ feedback });
    const after = personal.recommend(closet, ctx, { limit: 10 });
    expect(after[0].pieces.some((p) => p.item.id === 'olive-top')).toBe(true);
    expect(after[0].scores.personal).not.toBeNull();
    expect(rank(personal, 'olive-top')).toBeLessThanOrEqual(rank(base, 'olive-top'));
  });

  it('never recommends an outfit the user disliked', () => {
    const base = new DeterministicEngine();
    const [top] = base.recommend(closet, ctx);
    const engine = new DeterministicEngine({
      feedback: [{ signature: top.signature, itemIds: top.pieces.map((p) => p.item.id), type: 'dislike' }],
    });
    expect(engine.recommend(closet, ctx, { limit: 20 }).map((r) => r.signature)).not.toContain(top.signature);
  });

  it('ignores feedback on outfits whose items were deleted', () => {
    const engine = new DeterministicEngine({
      feedback: [1, 2, 3, 4].map((n) => ({
        signature: `gone${n}`,
        itemIds: [`gone${n}`, 'shoes'],
        type: 'like' as const,
      })),
    });
    const recs = engine.recommend(closet, ctx);
    recs.forEach((r) => expect(r.scores.personal).toBeNull());
  });
});

import { SEASONS } from '@/features/profile/preferences';

import type { FactorResult, OutfitPiece, RecommendationContext, StylistItem } from './types';
import { clamp, mean } from './util';

const SEASON_LABEL: Record<string, string> = Object.fromEntries(SEASONS.map((s) => [s.id, s.label.toLowerCase()]));

const HEAVY = (i: StylistItem) =>
  i.category === 'coat' || i.category === 'boots' || i.category === 'sweater' || i.material === 'wool';
const LIGHT = (i: StylistItem) =>
  i.category === 'shorts' || i.category === 'sandals' || i.sleeveLength === 'sleeveless' || i.material === 'linen';

/** Temperature bands in °C. */
export const HOT = 24;
export const COLD = 8;

/** Season (and, when known, weather) suitability, 0–100. Items without seasons count as all-season. */
export function seasonFit(pieces: readonly OutfitPiece[], ctx: RecommendationContext): FactorResult {
  const reasons: string[] = [];
  const caveats: string[] = [];
  const t = ctx.temperatureC;
  if (!ctx.season && (t === null || t === undefined)) return { score: 80, reasons, caveats };

  let score = 80;
  if (ctx.season) {
    const fits = pieces.map((p) =>
      p.item.seasons.length === 0 ? 0.85 : p.item.seasons.includes(ctx.season!) ? 1 : 0.35,
    );
    score = 100 * mean(fits);
    const name = SEASON_LABEL[ctx.season] ?? ctx.season;
    const off = pieces.filter((p) => p.item.seasons.length > 0 && !p.item.seasons.includes(ctx.season!));
    if (off.length === 0) reasons.push(`Every piece suits ${name}`);
    else caveats.push(`The ${off[0].item.name.toLowerCase()} is not really a ${name} piece`);
  }

  if (typeof t === 'number') {
    const items = pieces.map((p) => p.item);
    const hasOuter = pieces.some((p) => p.role === 'outerwear');
    if (t >= HOT) {
      const heavy = items.filter(HEAVY).length;
      score -= 15 * heavy + (hasOuter ? 10 : 0);
      if (heavy || hasOuter) caveats.push(`Warm layers at ${Math.round(t)}°C`);
      else reasons.push(`Light enough for ${Math.round(t)}°C`);
    } else if (t <= COLD) {
      const light = items.filter(LIGHT).length;
      score -= 15 * light + (hasOuter ? 0 : 25);
      if (!hasOuter) caveats.push(`You will want a jacket or coat at ${Math.round(t)}°C`);
      else if (!light) reasons.push(`Warm enough for ${Math.round(t)}°C`);
    }
  }
  return { score: clamp(score), reasons, caveats };
}

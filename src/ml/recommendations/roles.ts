import { groupOf } from '@/features/wardrobe/catalog';

import type { OutfitPiece, OutfitRole, StylistItem } from './types';

const ROLE_BY_GROUP = {
  tops: 'top',
  bottoms: 'bottom',
  dresses: 'dress',
  outerwear: 'outerwear',
  shoes: 'shoes',
  accessories: 'accessory',
} as const satisfies Record<string, OutfitRole>;

export function roleOf(category: string): OutfitRole | null {
  const group = groupOf(category);
  return group ? ROLE_BY_GROUP[group] : null;
}

/** Display order of pieces in an outfit (outer layer first, like a flat lay read top to bottom). */
export const ROLE_ORDER: readonly OutfitRole[] = ['outerwear', 'top', 'dress', 'bottom', 'shoes', 'accessory'];

export function sortPieces(pieces: readonly OutfitPiece[]): OutfitPiece[] {
  return [...pieces].sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role));
}

export function signatureOf(pieces: readonly { item: Pick<StylistItem, 'id'> }[]): string {
  return pieces
    .map((p) => p.item.id)
    .sort()
    .join('+');
}

/** Pieces that carry the look (accessories are scored lightly). */
export const MAIN_ROLES: ReadonlySet<OutfitRole> = new Set(['top', 'bottom', 'dress', 'outerwear', 'shoes']);

export const BEVERAGE_KINDS = ['BEER', 'DRINK', 'WINE', 'CHAMPAGNE'] as const;

export type BeverageKind = (typeof BEVERAGE_KINDS)[number];

export const BEVERAGE_KIND_LABELS: Record<BeverageKind, string> = {
  BEER: 'Bière',
  DRINK: 'Boisson',
  WINE: 'Vin',
  CHAMPAGNE: 'Champagne',
};

export const BEVERAGE_SALE_UNITS = ['BOTTLE', 'CRATE', 'PACK', 'OTHER'] as const;

export type BeverageSaleUnit = (typeof BEVERAGE_SALE_UNITS)[number];

export type DrinkOrderLine = {
  brandId: string;
  unitKind: BeverageSaleUnit;
  packs: number;
};

export function parseDrinkOrderLines(value: unknown): DrinkOrderLine[] {
  if (!Array.isArray(value)) return [];
  const lines: DrinkOrderLine[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const brandId = typeof row.brandId === 'string' ? row.brandId.trim() : '';
    const unitKind = BEVERAGE_SALE_UNITS.find((unit) => unit === row.unitKind);
    const packs = Math.round(Number(row.packs));
    if (!brandId || !unitKind || !Number.isFinite(packs) || packs < 1) continue;
    lines.push({ brandId, unitKind, packs: Math.min(500, packs) });
    if (lines.length >= 20) break;
  }
  return lines;
}

export const BEVERAGE_SALE_UNIT_LABELS: Record<BeverageSaleUnit, string> = {
  BOTTLE: 'Bouteille',
  CRATE: 'Casier',
  PACK: 'Pack',
  OTHER: 'Autre',
};

export const DEFAULT_SALE_QUANTITY: Record<BeverageSaleUnit, number> = {
  BOTTLE: 1,
  CRATE: 12,
  PACK: 6,
  OTHER: 1,
};

export function formatBeverageSale(offer: {
  unitKind: BeverageSaleUnit;
  quantity: number;
  unitLabel?: string | null;
}): string {
  const quantity = Math.max(1, Math.round(offer.quantity) || 1);
  if (offer.unitKind === 'BOTTLE') return quantity <= 1 ? '1 bouteille' : `${quantity} bouteilles`;
  if (offer.unitKind === 'CRATE') return `Casier de ${quantity}`;
  if (offer.unitKind === 'PACK') return `Pack de ${quantity}`;
  const label = (offer.unitLabel || 'Autre').trim();
  return quantity <= 1 ? label : `${label} · ${quantity}`;
}

export type BeverageBrandRow = {
  id: string;
  name: string;
  kind: BeverageKind;
  kindLabel: string;
  producer: string | null;
  country: string | null;
  volumeLabel: string | null;
  description: string | null;
  imageUrl?: string | null;
  isActive: boolean;
  invitationOption: string;
  vendorCount?: number;
  priceFromFc?: number | null;
};

export type PublicBeverageOffer = {
  id: string;
  brandId: string;
  brandName: string;
  kind: BeverageKind;
  kindLabel: string;
  imageUrl: string | null;
  producer: string | null;
  country: string | null;
  volumeLabel: string | null;
  description: string | null;
  vendorName: string;
  vendorSlug: string | null;
  unitKind: BeverageSaleUnit;
  quantity: number;
  unitLabel: string;
  priceFc: number;
  payableFc: number;
  promoPriceFc: number | null;
  notes: string | null;
};

export type VendorBeveragePriceRow = {
  id: string;
  priceFc: number;
  promoPriceFc?: number | null;
  promoLabel?: string | null;
  promoEndsAt?: string | null;
  unitKind: BeverageSaleUnit;
  quantity: number;
  unitLabel: string;
  isAvailable: boolean;
  notes: string | null;
};

export type VendorBeverageBrandRow = BeverageBrandRow & {
  myPrices: VendorBeveragePriceRow[];
};

export function beverageInvitationOption(brand: { name: string; kind: BeverageKind }): string {
  const name = brand.name.trim().replace(/\s+/g, ' ').replace(/,/g, ' ');
  return `${name} (${BEVERAGE_KIND_LABELS[brand.kind]})`;
}

const BRAND_OPTION_MARK = /\((Bière|Boisson|Vin|Champagne)\)/;

export function looksLikeBeverageBrandOptions(options?: string): boolean {
  if (!options) return false;
  return options.split(',').some((part) => BRAND_OPTION_MARK.test(part));
}

/**
 * Vignettes livrées avec l'application pour les marques du catalogue (photos libres de
 * Wikimedia Commons, voir public/images/boissons/SOURCES.md). Rattachées par le nom de la marque.
 */
const BUNDLED_BEVERAGE_IMAGES = [
  'primus',
  'skol',
  'tembo',
  'castel',
  'heineken',
  'coca-cola',
  'fanta',
  'sprite',
  'eau-minerale',
  'vin-blanc',
  'vin-rose',
  'vin-rouge',
  'moet-chandon',
  'veuve-clicquot',
] as const;

function brandSlug(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Image d'une marque : celle envoyée par l'administration, sinon la vignette livrée pour cette marque. */
export function beverageBrandImage(name: string | null | undefined, imageUrl?: string | null): string | null {
  if (imageUrl) return imageUrl;
  if (!name) return null;
  const slug = brandSlug(name);
  const match = BUNDLED_BEVERAGE_IMAGES.find((key) => slug === key || slug.startsWith(`${key}-`));
  return match ? `/images/boissons/${match}.jpg` : null;
}

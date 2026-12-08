export const SHOP_NAME = process.env.NEXT_PUBLIC_SHOP_NAME || "Yadea Inventory";
export const TIME_ZONE = "Asia/Colombo";
/** Fallback only: the real default supplier discount lives in Settings. */
export const DEFAULT_DISCOUNT_PCT = 20;

/** Private Supabase Storage bucket for product photos (see migration 20261201000000). */
export const PRODUCT_IMAGE_BUCKET = "product-images";
/** Storage keys look like "<product uuid>/<uuid>.jpg". Anything else is rejected. */
export const PRODUCT_IMAGE_KEY_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:jpg|png|webp)$/;

/** Photos are streamed through the app's own signed-in route, never a public Storage URL. */
export function productImageUrl(path: string | null | undefined) {
  return path ? `/product-image/${path}` : null;
}

export const CATEGORIES = [
  { value: "spare_part", label: "Spare part" },
  { value: "accessory", label: "Accessory" },
] as const;
export type Category = (typeof CATEGORIES)[number]["value"];

export const PAYMENT_METHODS = [
  { value: "cash", label: "Cash" },
  { value: "card", label: "Card" },
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "cheque", label: "Cheque" },
  { value: "other", label: "Other" },
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]["value"];

/** Services and repairs are recorded as jobs; these are for anything else. */
export const INCOME_CATEGORIES = [
  "Registration fees",
  "Commission",
  "Other income",
];

export const EXPENSE_CATEGORIES = [
  "Rent",
  "Electricity",
  "Water",
  "Salaries",
  "Transport",
  "Telephone / internet",
  "Repairs & maintenance",
  "Marketing",
  "Bank charges",
  "Taxes",
  "Other expense",
];

export const SERVICE_CODES = ["free", "body", "full"] as const;
export type ServiceCode = (typeof SERVICE_CODES)[number];

export function categoryLabel(value: string) {
  return CATEGORIES.find((c) => c.value === value)?.label ?? value;
}

export function paymentLabel(value: string) {
  return PAYMENT_METHODS.find((p) => p.value === value)?.label ?? value;
}

/** One part of a payment made with more than one method. */
export type PaymentPart = { method: PaymentMethod; amount: number };

/**
 * The parts of a payment: the split when there is one, otherwise the whole
 * amount on the single method.
 */
export function paymentParts(method: string | null, split: PaymentPart[] | null | undefined, amount: number) {
  if (split && split.length > 0) return split.map((p) => ({ method: p.method, amount: Number(p.amount) }));
  return [{ method: (method ?? "cash") as PaymentMethod, amount }];
}

/** How much of a payment was cash (all of it, part of a split, or none). */
export function cashAmount(method: string | null, split: PaymentPart[] | null | undefined, amount: number) {
  return paymentParts(method, split, amount)
    .filter((p) => p.method === "cash")
    .reduce((n, p) => n + p.amount, 0);
}

/** "Cash" or, for a split,"Cash 3,000.00 + Card 2,000.00". */
export function paymentText(method: string | null, split: PaymentPart[] | null | undefined) {
  if (!split || split.length < 2) return paymentLabel(method ?? "cash");
  return split
    .map((p) => `${paymentLabel(p.method)} ${Number(p.amount).toLocaleString("en-LK", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`)
    .join(" + ");
}

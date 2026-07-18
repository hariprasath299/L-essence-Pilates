// One-off Stripe price ids (casual, packs, intro), created by
// `pnpm stripe:setup` — run it and paste the printed block here. Recurring
// membership prices live on Plan.stripePriceId in the database instead.
// These are TEST-mode ids; re-run the script against live keys before launch.
export const ONE_OFF_PRICE_IDS = {
  casual: 'price_1Tubxh0QcgvRvmIzmIP0j7HN',
  pack_5: 'price_1Tubxi0QcgvRvmIzOVYwSB95',
  pack_10: 'price_1Tubxj0QcgvRvmIzt3ssqklz',
  intro: 'price_1Tubxk0QcgvRvmIzlLijZjrb',
} as const;

export type OneOffPriceKey = keyof typeof ONE_OFF_PRICE_IDS;

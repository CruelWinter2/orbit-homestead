// Real-money purchases. The stores' own billing (Google Play Billing, Apple's StoreKit) is not
// connected yet: until it is, LIVE is false, every purchase completes at once without a
// charge, and the shop says so. Connecting billing means filling in buy() for the store and
// setting LIVE; the shop and what each product grants stay the same.
// Each storage package also needs a store product for every smaller package it can follow, at
// the reduced price (see storageOffer in balance.ts): storage_3d_from_1d, storage_7d_from_1d and
// storage_7d_from_3d.
export const LIVE = false;

// Asks the store which one-time products this player already owns (after a reinstall or on a
// new phone). Until billing is connected it hands back what this device's save already has.
export async function restore(owned: string[]): Promise<string[] | null> {
  if (!LIVE) return owned;
  return null;
}

// Asks the store to buy a product; resolves true once it is paid for.
export async function buy(_productId: string): Promise<boolean> {
  if (!LIVE) return true;
  return false;
}

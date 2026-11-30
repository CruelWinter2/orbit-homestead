// Real-money purchases. The stores' own billing (Google Play Billing, Apple's StoreKit) is not
// connected yet: until it is, LIVE is false, every purchase completes at once without a
// charge, and the shop says so. Connecting billing means filling in buy() for the store and
// setting LIVE; the shop and what each product grants stay the same.
export const LIVE = false;

// Asks the store to buy a product; resolves true once it is paid for.
export async function buy(_productId: string): Promise<boolean> {
  if (!LIVE) return true;
  return false;
}

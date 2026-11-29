/**
 * SpendTrace Razorpay Checkout Configuration
 *
 * Set NEXT_PUBLIC_RAZORPAY_KEY_ID in .env.local (recommended) OR replace the fallback below
 * with your Razorpay Test Key ID ("rzp_test_...") for testing, and later your Live Key ID ("rzp_live_...")
 * for production.
 *
 * SECURITY: ONLY the public Key ID belongs here — NEVER put your Razorpay Key Secret in client code.
 */
export const RAZORPAY_KEY_ID: string =
  process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID?.trim() || "";

export const RAZORPAY_IS_TEST_MODE: boolean =
  RAZORPAY_KEY_ID.startsWith("rzp_test_") || !RAZORPAY_KEY_ID;

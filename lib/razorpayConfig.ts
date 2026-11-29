/**
 * SpendTrace Cloudflare Pages + Razorpay Checkout Configuration
 *
 * Public Test Key ID (publishable client key — safe in client apps).
 * Secret key (RAZORPAY_KEY_SECRET) stays strictly inside Cloudflare Pages Environment Secrets.
 */
export const SPENDTRACE_API_BASE: string =
  process.env.NEXT_PUBLIC_SPENDTRACE_API_BASE?.trim() ||
  "https://spendtrace.pages.dev";

export const RAZORPAY_KEY_ID: string =
  process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID?.trim() ||
  "rzp_test_TzXvVUr1oeHz60";

export const RAZORPAY_IS_TEST_MODE: boolean =
  RAZORPAY_KEY_ID.startsWith("rzp_test_");

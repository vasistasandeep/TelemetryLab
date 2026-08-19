import Stripe from "stripe";

// Stripe is optional — the app runs without it (payments disabled)
export const stripe = process.env.STRIPE_SECRET_KEY
  ? new Stripe(process.env.STRIPE_SECRET_KEY, { typescript: true })
  : null;

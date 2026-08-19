import { NextResponse } from "next/server";
import Stripe from "stripe";
import { createClient } from "@/lib/supabase/server";
import { unauthenticated, internalError } from "@/lib/api-errors";

const stripe = process.env.STRIPE_SECRET_KEY && process.env.STRIPE_SECRET_KEY !== "your_stripe_secret_key_here"
  ? new Stripe(process.env.STRIPE_SECRET_KEY)
  : null;

export async function POST(request: Request) {
  // If Stripe is not configured, return a helpful message
  if (!stripe) {
    return NextResponse.json(
      { error: "stripe_not_configured", message: "Stripe is not configured. Add STRIPE_SECRET_KEY to .env.local to enable payments." },
      { status: 503 }
    );
  }
  // 1. Validate the user is authenticated
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return unauthenticated();
  }

  // 2. Determine URLs for success/cancel redirects
  const origin =
    request.headers.get("origin") ?? process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

  // 3. Create a Stripe Checkout Session in subscription mode
  try {
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      payment_method_types: ["card"],
      line_items: [
        {
          price: process.env.STRIPE_PRICE_ID!,
          quantity: 1,
        },
      ],
      metadata: {
        userId: user.id,
      },
      success_url: `${origin}/diagnose?upgraded=true`,
      cancel_url: `${origin}/pricing`,
    });

    return NextResponse.json({ url: session.url });
  } catch (error: unknown) {
    const errorMessage =
      error instanceof Error ? error.message : "Unknown Stripe error";
    console.error("[stripe/checkout] Failed to create checkout session", {
      userId: user.id,
      errorMessage,
    });
    return internalError("Failed to create checkout session", {
      userId: user.id,
    });
  }
}

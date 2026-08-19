import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { stripe } from "@/lib/stripe";

export async function POST() {
  if (!stripe) {
    return NextResponse.json(
      { error: "stripe_not_configured", message: "Stripe is not configured." },
      { status: 503 }
    );
  }

  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { error: "unauthenticated", message: "You must be signed in." },
      { status: 401 }
    );
  }

  // Fetch the user's profile to get their stripe_customer_id
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("stripe_customer_id")
    .eq("id", user.id)
    .single();

  if (profileError || !profile) {
    return NextResponse.json(
      { error: "internal_error", message: "Failed to load user profile." },
      { status: 500 }
    );
  }

  if (!profile.stripe_customer_id) {
    return NextResponse.json(
      {
        error: "no_subscription",
        message:
          "No billing account found. Subscribe to a plan first to manage billing.",
      },
      { status: 400 }
    );
  }

  // Derive the app origin from the incoming request headers
  const headersList = await headers();
  const host = headersList.get("host") ?? "localhost:3000";
  const protocol = headersList.get("x-forwarded-proto") ?? "http";
  const origin = `${protocol}://${host}`;

  // Create a Stripe Billing Portal session
  const portalSession = await stripe.billingPortal.sessions.create({
    customer: profile.stripe_customer_id,
    return_url: `${origin}/diagnose`,
  });

  return NextResponse.json({ url: portalSession.url });
}

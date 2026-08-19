import { NextResponse } from "next/server";
import { stripe } from "@/lib/stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { invalidWebhookSignature, internalError } from "@/lib/api-errors";

/**
 * Stripe webhook handler.
 *
 * Processes subscription lifecycle events to keep the profiles table in sync
 * with Stripe billing state. Uses the service-role Supabase client to bypass
 * RLS since webhooks are system-initiated (no user session).
 *
 * The handler is idempotent — replaying the same event produces the same
 * database state.
 */
export async function POST(request: Request): Promise<NextResponse> {
  if (!stripe) {
    return NextResponse.json({ error: "stripe_not_configured" }, { status: 503 });
  }

  const body = await request.text();
  const signature = request.headers.get("stripe-signature");

  if (!signature) {
    return invalidWebhookSignature({ reason: "missing stripe-signature header" });
  }

  let event;
  try {
    event = stripe!.webhooks.constructEvent(
      body,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET!
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return invalidWebhookSignature({ reason: message });
  }

  const supabase = createAdminClient();

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object;
        const userId = session.metadata?.userId;

        if (!userId) {
          console.error("[stripe-webhook] checkout.session.completed missing userId metadata", {
            sessionId: session.id,
          });
          return NextResponse.json(
            { error: "missing_metadata", message: "userId not found in session metadata" },
            { status: 400 }
          );
        }

        const { error: updateError } = await supabase
          .from("profiles")
          .update({
            is_pro: true,
            stripe_customer_id: session.customer as string,
            stripe_subscription_id: session.subscription as string,
          })
          .eq("id", userId);

        if (updateError) {
          console.error("[stripe-webhook] database update failed for checkout.session.completed", {
            userId,
            error: updateError.message,
          });
          return internalError("Webhook processing failed", { eventType: event.type });
        }

        console.info("[stripe-webhook] checkout.session.completed processed", {
          userId,
          customerId: session.customer,
          subscriptionId: session.subscription,
        });
        break;
      }

      case "customer.subscription.deleted": {
        const subscription = event.data.object;

        const { error: updateError } = await supabase
          .from("profiles")
          .update({ is_pro: false })
          .eq("stripe_subscription_id", subscription.id);

        if (updateError) {
          console.error("[stripe-webhook] database update failed for customer.subscription.deleted", {
            subscriptionId: subscription.id,
            error: updateError.message,
          });
          return internalError("Webhook processing failed", { eventType: event.type });
        }

        console.info("[stripe-webhook] customer.subscription.deleted processed", {
          subscriptionId: subscription.id,
        });
        break;
      }

      case "customer.subscription.updated": {
        const subscription = event.data.object;

        if (subscription.status === "past_due" || subscription.status === "unpaid") {
          const { error: updateError } = await supabase
            .from("profiles")
            .update({ is_pro: false })
            .eq("stripe_subscription_id", subscription.id);

          if (updateError) {
            console.error("[stripe-webhook] database update failed for customer.subscription.updated", {
              subscriptionId: subscription.id,
              status: subscription.status,
              error: updateError.message,
            });
            return internalError("Webhook processing failed", { eventType: event.type });
          }

          console.info("[stripe-webhook] subscription downgraded due to payment failure", {
            subscriptionId: subscription.id,
            status: subscription.status,
          });
        }
        break;
      }

      default:
        console.info("[stripe-webhook] unhandled event type, acknowledging", {
          type: event.type,
        });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("[stripe-webhook] handler error", { type: event.type, error: message });
    return internalError("Webhook processing failed", { eventType: event.type });
  }

  return NextResponse.json({ received: true }, { status: 200 });
}

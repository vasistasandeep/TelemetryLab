import { NextResponse } from "next/server";

/**
 * Standardized API error response shape for TelemetryLab.
 * Used across all API route handlers to ensure consistent error formatting.
 */
export interface APIError {
  /** Machine-readable error code */
  error: string;
  /** Human-readable description */
  message: string;
  /** HTTP status code */
  status: number;
}

/**
 * Generates a unique correlation ID for server-side error tracking.
 * Correlation IDs are included in 500-level responses so users can
 * reference them in support requests.
 */
export function generateCorrelationId(): string {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 10);
  return `err_${timestamp}_${random}`;
}

/**
 * Creates a structured error response with the standard APIError body shape.
 */
function createErrorResponse(
  error: string,
  message: string,
  status: number,
  correlationId?: string
): NextResponse {
  const body: Record<string, string> = { error, message };
  if (correlationId) {
    body.correlationId = correlationId;
  }
  return NextResponse.json(body, { status });
}

// ---------------------------------------------------------------------------
// 400 - Bad Request
// ---------------------------------------------------------------------------

/**
 * Returns a 400 response for invalid input (missing category, empty payload,
 * or payload exceeding the 10,000-character limit).
 */
export function invalidInput(message: string): NextResponse {
  return createErrorResponse("invalid_input", message, 400);
}

/**
 * Returns a 400 response when Stripe webhook signature verification fails.
 * Logs the failure with structured context.
 */
export function invalidWebhookSignature(context?: Record<string, unknown>): NextResponse {
  console.error("[api-error] invalid_webhook_signature", {
    error: "invalid_webhook_signature",
    ...context,
  });
  return createErrorResponse(
    "invalid_webhook_signature",
    "Webhook signature verification failed",
    400
  );
}

// ---------------------------------------------------------------------------
// 401 - Unauthorized
// ---------------------------------------------------------------------------

/**
 * Returns a 401 response when no valid session token is present
 * on a protected route.
 */
export function unauthenticated(message = "Authentication required"): NextResponse {
  return createErrorResponse("unauthenticated", message, 401);
}

// ---------------------------------------------------------------------------
// 403 - Forbidden
// ---------------------------------------------------------------------------

/**
 * Returns a 403 response when a non-Pro user with zero credits remaining
 * attempts to run a diagnosis.
 */
export function creditsExhausted(): NextResponse {
  return createErrorResponse(
    "credits_exhausted",
    "No credits remaining. Upgrade to Pro for unlimited diagnoses.",
    403
  );
}

// ---------------------------------------------------------------------------
// 500 - Internal Server Error
// ---------------------------------------------------------------------------

/**
 * Returns a 500 response when the LLM call times out, fails schema
 * validation, or encounters a provider error.
 * Generates a correlation ID and logs structured error context.
 */
export function diagnosisFailed(
  message: string,
  context?: Record<string, unknown>
): NextResponse {
  const correlationId = generateCorrelationId();
  console.error("[api-error] diagnosis_failed", {
    correlationId,
    error: "diagnosis_failed",
    message,
    ...context,
  });
  return createErrorResponse("diagnosis_failed", message, 500, correlationId);
}

/**
 * Returns a 500 response for unhandled database errors or unexpected
 * exceptions. Generates a correlation ID and logs structured error context.
 */
export function internalError(
  message = "An unexpected error occurred",
  context?: Record<string, unknown>
): NextResponse {
  const correlationId = generateCorrelationId();
  console.error("[api-error] internal_error", {
    correlationId,
    error: "internal_error",
    message,
    ...context,
  });
  return createErrorResponse("internal_error", message, 500, correlationId);
}

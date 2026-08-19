import { NextResponse } from "next/server";
import { generateObject, APICallError, TypeValidationError } from "ai";
import { createOpenAI } from "@ai-sdk/openai";
import { createClient } from "@/lib/supabase/server";

// Use Ollama (local, free) if OPENAI_API_KEY is not set; otherwise use OpenAI
const isUsingOpenAI = process.env.OPENAI_API_KEY && process.env.OPENAI_API_KEY !== "your_openai_api_key_here";
const llm = isUsingOpenAI
  ? createOpenAI({ apiKey: process.env.OPENAI_API_KEY })
  : createOpenAI({
      baseURL: "http://localhost:11434/v1",
      apiKey: "ollama", // Ollama doesn't need a real key
    });
const MODEL_NAME = isUsingOpenAI ? "gpt-4o" : "llama3.1";
import { DiagnosisSchema } from "@/lib/llm-schema";
import { buildPrompt } from "@/lib/prompts";
import {
  unauthenticated,
  invalidInput,
  creditsExhausted,
  diagnosisFailed,
  internalError,
} from "@/lib/api-errors";
import type { DiagnosisCategory } from "@/lib/supabase/types";

const VALID_CATEGORIES: DiagnosisCategory[] = [
  "otel_pipeline",
  "cost_cardinality",
  "latency_trace",
  "slo_burn",
];

const MAX_PAYLOAD_LENGTH = 10_000;

export async function POST(request: Request) {
  // 1. Validate session
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return unauthenticated();
  }

  // 2. Parse and validate request body
  let body: { category?: string; payload?: string };
  try {
    body = await request.json();
  } catch {
    return invalidInput("Invalid JSON body");
  }

  const { category, payload } = body;

  if (!category || !VALID_CATEGORIES.includes(category as DiagnosisCategory)) {
    return invalidInput("Invalid or missing category");
  }

  if (!payload || payload.trim().length === 0) {
    return invalidInput("Payload cannot be empty");
  }

  if (payload.length > MAX_PAYLOAD_LENGTH) {
    return invalidInput(
      `Payload exceeds maximum length (${MAX_PAYLOAD_LENGTH} characters)`
    );
  }

  // 3. Fetch user profile and check credits/Pro status
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, is_pro, credits_remaining")
    .eq("id", user.id)
    .single();

  if (profileError || !profile) {
    return unauthenticated("Profile not found");
  }

  if (!profile.is_pro && profile.credits_remaining <= 0) {
    return creditsExhausted();
  }

  // 4. Build prompt and call LLM with fault-tolerant error handling
  const prompt = buildPrompt(category, payload);

  let diagnosisResult;
  try {
    const result = await generateObject({
      model: llm(MODEL_NAME),
      schema: DiagnosisSchema,
      system: prompt.system,
      prompt: prompt.user,
    });
    diagnosisResult = result.object;
  } catch (error: unknown) {
    // Handle timeout errors (AbortError from fetch timeout or provider timeout)
    if (
      error instanceof Error &&
      (error.name === "AbortError" || error.name === "TimeoutError")
    ) {
      console.error("[diagnosis] LLM timeout", {
        userId: user.id,
        category,
        errorType: "TimeoutError",
        errorMessage: error.message,
      });
      return diagnosisFailed("AI service timed out", {
        userId: user.id,
        category,
        errorType: "TimeoutError",
      });
    }

    // Handle Zod schema validation failures (LLM output didn't match schema)
    if (error instanceof TypeValidationError) {
      console.error("[diagnosis] LLM output failed schema validation", {
        userId: user.id,
        category,
        errorType: "ZodValidationError",
        errorMessage: error.message,
      });
      return diagnosisFailed("AI produced invalid output", {
        userId: user.id,
        category,
        errorType: "ZodValidationError",
      });
    }

    // Handle provider errors (network failures, auth issues, rate limits)
    if (error instanceof APICallError) {
      console.error("[diagnosis] LLM provider error", {
        userId: user.id,
        category,
        errorType: "ProviderError",
        errorMessage: error.message,
      });
      return diagnosisFailed("AI service unavailable", {
        userId: user.id,
        category,
        errorType: "ProviderError",
      });
    }

    // Fallback for any other unexpected errors
    const errorMessage =
      error instanceof Error ? error.message : "Unknown error";
    console.error("[diagnosis] Unexpected LLM error", {
      userId: user.id,
      category,
      errorType: "UnexpectedError",
      errorMessage,
    });
    return diagnosisFailed("AI service encountered an error", {
      userId: user.id,
      category,
      errorType: "UnexpectedError",
    });
  }

  // 5. Insert diagnosis row — credit decrement only occurs AFTER successful insert
  const { data: insertedRow, error: insertError } = await supabase
    .from("diagnoses")
    .insert({
      user_id: user.id,
      category: category as DiagnosisCategory,
      input_payload: payload,
      public_preview: diagnosisResult.public_preview,
      pro_solution: diagnosisResult.pro_solution,
    })
    .select("id")
    .single();

  if (insertError || !insertedRow) {
    console.error("[diagnosis] Database insert failed", {
      userId: user.id,
      category,
      errorType: "DatabaseError",
      errorMessage: insertError?.message ?? "Insert returned no row",
    });
    return internalError("Failed to save diagnosis", {
      userId: user.id,
      category,
    });
  }

  // 6. Decrement credits ONLY after successful LLM call AND successful DB insert
  //    Uses conditional update to prevent negative credits (race-safe):
  //    UPDATE profiles SET credits_remaining = credits_remaining - 1
  //    WHERE credits_remaining > 0 AND id = $userId
  if (!profile.is_pro) {
    await supabase.rpc("decrement_credit", { p_user_id: user.id });
  }

  // 7. Return response (pro_solution is null for non-Pro users)
  return NextResponse.json({
    id: insertedRow.id,
    public_preview: diagnosisResult.public_preview,
    pro_solution: profile.is_pro ? diagnosisResult.pro_solution : null,
  });
}

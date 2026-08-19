# Design Document: TelemetryLab

## Overview

TelemetryLab is a full-stack Next.js application combining interactive observability learning playgrounds with an AI-powered triage engine. The system follows a freemium architecture: visual playgrounds are free for all users, while the AI diagnostic engine provides a gated "Pro Solution" behind a Stripe subscription paywall.

The application targets SREs, DevOps engineers, and platform teams. It is built with Next.js 14/15 App Router, TypeScript (strict mode), Supabase (PostgreSQL + Auth + RLS), Vercel AI SDK, and Stripe for payments.

### Key Design Decisions

1. **Server-side paywall enforcement**: Pro content is never sent to the client for non-Pro users. RLS policies and API-level guards ensure no client-side workaround can bypass gating.
2. **Structured AI output via Zod schemas**: The `generateObject` approach guarantees type-safe, validated AI responses — eliminating unstructured text parsing.
3. **Credit-safe fault tolerance**: AI failures never decrement credits — the decrement occurs only after successful schema validation and persistence.
4. **Dark-mode-first theming**: Consistent with developer tooling aesthetics and the observability domain.
5. **Client-side interactivity for playgrounds**: Playgrounds run entirely client-side with no backend calls, enabling instant feedback and zero API cost.

## Architecture

### High-Level System Diagram

```mermaid
graph TB
    subgraph Client ["Browser (Next.js App Router)"]
        LP[Landing Page]
        PG[Playground Modules]
        DF[Diagnose Flow]
        PP[Pricing Page]
    end

    subgraph NextServer ["Next.js Server (Vercel Edge/Node)"]
        API_DIAG["/api/diagnose route"]
        API_STRIPE["/api/webhooks/stripe route"]
        MW[Middleware - Auth Guard]
        RSC[React Server Components]
    end

    subgraph External ["External Services"]
        SUPA_AUTH[Supabase Auth]
        SUPA_DB[Supabase PostgreSQL + RLS]
        LLM[LLM Provider - OpenAI/Anthropic]
        STRIPE[Stripe API]
    end

    Client -->|Auth flows| SUPA_AUTH
    Client -->|Protected routes| MW
    MW -->|Validate session| SUPA_AUTH
    DF -->|POST /api/diagnose| API_DIAG
    API_DIAG -->|generateObject| LLM
    API_DIAG -->|Read/Write| SUPA_DB
    STRIPE -->|Webhook events| API_STRIPE
    API_STRIPE -->|Update profile| SUPA_DB
    RSC -->|Query data| SUPA_DB
    PP -->|Checkout redirect| STRIPE
```

### Request Flow: AI Diagnosis

```mermaid
sequenceDiagram
    participant U as User (Browser)
    participant MW as Middleware
    participant API as /api/diagnose
    participant DB as Supabase DB
    participant LLM as LLM Provider

    U->>MW: POST /api/diagnose {category, payload}
    MW->>MW: Validate session token
    MW->>API: Forward authenticated request
    API->>DB: Fetch user profile (is_pro, credits_remaining)
    alt No credits & not Pro
        API->>U: 403 {error: "credits_exhausted"}
    end
    API->>API: Validate payload length ≤ 10,000 chars
    API->>LLM: generateObject(DiagnosisSchema, prompt)
    alt LLM failure or timeout
        API->>U: 500 {error: "diagnosis_failed"} — no credit deducted
    end
    API->>DB: INSERT diagnosis row
    API->>DB: Decrement credits_remaining (if not Pro)
    API->>U: 200 {diagnosis} — pro_solution null if not Pro
```

### Deployment Architecture

- **Hosting**: Vercel (Next.js native deployment)
- **Database**: Supabase managed PostgreSQL with connection pooling via Supavisor
- **Edge Functions**: Supabase Auth helpers for server-side session validation
- **CDN**: Vercel Edge Network for static assets and ISR pages

## Components and Interfaces

### Component Hierarchy

```mermaid
graph TD
    RootLayout["RootLayout (app/layout.tsx)"]
    RootLayout --> Navbar["Navbar + AuthButton"]
    RootLayout --> ToastProvider["Sonner ToastProvider"]

    subgraph Pages
        Landing["/ Landing"]
        Pricing["/pricing"]
        PlaygroundLayout["/playground/layout.tsx"]
        DiagnoseList["/diagnose"]
        DiagnoseDetail["/diagnose/[id]"]
    end

    PlaygroundLayout --> OTelBuilder["/playground/otel-builder"]
    PlaygroundLayout --> CardSim["/playground/cardinality-simulator"]
    PlaygroundLayout --> TraceWF["/playground/trace-waterfall"]
    PlaygroundLayout --> SLOCalc["/playground/slo-calculator"]

    OTelBuilder --> ReactFlowCanvas
    OTelBuilder --> YAMLPreview
    CardSim --> Sliders
    CardSim --> RechartsCharts
    TraceWF --> WaterfallGantt
    TraceWF --> SpanDetailPanel
    SLOCalc --> SLOSliders
    SLOCalc --> BurnRateChart

    DiagnoseList --> IntakeForm
    DiagnoseList --> HistorySidebar
    DiagnoseDetail --> TopologyGraph
    DiagnoseDetail --> RemediationPanel
```

### Core Interfaces and Function Signatures

#### 1. LLM Schema Definition (`src/lib/llm-schema.ts`)

```typescript
import { z } from "zod";

export const TopologyNodeSchema = z.object({
  id: z.string(),
  label: z.string(),
  status: z.enum(["healthy", "warning", "critical"]),
});

export const PublicPreviewSchema = z.object({
  root_cause_summary: z.string().min(10),
  impact_level: z.enum(["low", "medium", "high", "critical"]),
  estimated_waste_or_latency_impact: z.string(),
  primary_fault_component: z.string(),
  step_one_immediate_fix: z.object({
    title: z.string(),
    description: z.string(),
    code_snippet: z.string().optional(),
    language: z.string().optional(),
  }),
  topology_nodes: z.array(TopologyNodeSchema).min(2),
});

export const ProSolutionSchema = z.object({
  full_remediation_steps: z.array(z.string()).min(2),
  production_ready_config: z.string(),
  config_language: z.enum(["yaml", "promql", "json", "toml", "hcl"]),
  prevention_rule: z.string(),
  rollback_safeguard: z.string(),
});

export const DiagnosisSchema = z.object({
  public_preview: PublicPreviewSchema,
  pro_solution: ProSolutionSchema,
});

export type Diagnosis = z.infer<typeof DiagnosisSchema>;
export type PublicPreview = z.infer<typeof PublicPreviewSchema>;
export type ProSolution = z.infer<typeof ProSolutionSchema>;
export type TopologyNode = z.infer<typeof TopologyNodeSchema>;
```

#### 2. Diagnosis API Route (`src/app/api/diagnose/route.ts`)

```typescript
// POST /api/diagnose
interface DiagnoseRequestBody {
  category: "otel_pipeline" | "cost_cardinality" | "latency_trace" | "slo_burn";
  payload: string; // max 10,000 chars
}

interface DiagnoseResponse {
  id: string;
  public_preview: PublicPreview;
  pro_solution: ProSolution | null; // null for non-Pro users
}

export async function POST(request: Request): Promise<Response>;
```

**Algorithm (pseudocode):**
```
function handleDiagnosePost(request):
  session = await getServerSession(request)
  if !session: return 401

  body = await parseBody(request)
  if !isValidCategory(body.category): return 400
  if body.payload.length === 0 || body.payload.length > 10000: return 400

  profile = await supabase.from("profiles").select("*").eq("id", session.user.id).single()
  if !profile.is_pro && profile.credits_remaining <= 0: return 403 { error: "credits_exhausted" }

  try:
    diagnosis = await generateObject({
      model: openai("gpt-4o"),
      schema: DiagnosisSchema,
      prompt: buildPrompt(body.category, body.payload)
    })
  catch:
    return 500 { error: "diagnosis_failed" } // NO credit deducted

  row = await supabase.from("diagnoses").insert({
    user_id: session.user.id,
    category: body.category,
    input_payload: body.payload,
    public_preview: diagnosis.public_preview,
    pro_solution: diagnosis.pro_solution
  })

  if !profile.is_pro:
    await supabase.from("profiles")
      .update({ credits_remaining: profile.credits_remaining - 1 })
      .eq("id", session.user.id)

  return 200 {
    id: row.id,
    public_preview: diagnosis.public_preview,
    pro_solution: profile.is_pro ? diagnosis.pro_solution : null
  }
```

#### 3. Stripe Webhook Handler (`src/app/api/webhooks/stripe/route.ts`)

```typescript
export async function POST(request: Request): Promise<Response>;
```

**Algorithm (pseudocode):**
```
function handleStripeWebhook(request):
  body = await request.text()
  signature = request.headers.get("stripe-signature")
  
  try:
    event = stripe.webhooks.constructEvent(body, signature, WEBHOOK_SECRET)
  catch:
    log("Webhook signature verification failed")
    return 400

  switch event.type:
    case "checkout.session.completed":
      session = event.data.object
      userId = session.metadata.userId
      await supabase.from("profiles").update({
        is_pro: true,
        stripe_customer_id: session.customer,
        stripe_subscription_id: session.subscription
      }).eq("id", userId)
    
    case "customer.subscription.deleted":
      subscriptionId = event.data.object.id
      await supabase.from("profiles").update({
        is_pro: false
      }).eq("stripe_subscription_id", subscriptionId)
    
    case "customer.subscription.updated":
      sub = event.data.object
      if sub.status in ["past_due", "unpaid"]:
        await supabase.from("profiles").update({
          is_pro: false
        }).eq("stripe_subscription_id", sub.id)

  return 200
```

#### 4. Cardinality Calculator (`src/lib/cardinality.ts`)

```typescript
export interface CardinalityInputs {
  microservices: number;       // 1-100
  baseRPS: number;             // 10-100,000
  labels: {
    user_id: boolean;          // cardinality: ~100,000
    order_id: boolean;         // cardinality: ~1,000,000
    region: boolean;           // cardinality: ~20
    status_code: boolean;      // cardinality: ~5
  };
}

export interface CardinalityResult {
  totalActiveSeries: number;
  ramUsageMB: number;
  estimatedMonthlyCostUSD: number;
  chartData: Array<{ series: number; ram: number; cost: number }>;
}

export function calculateCardinality(inputs: CardinalityInputs): CardinalityResult;
```

**Algorithm:**
```
function calculateCardinality(inputs):
  labelCardinalities = {
    user_id: 100_000,
    order_id: 1_000_000,
    region: 20,
    status_code: 5,
  }
  
  activeLabels = Object.entries(inputs.labels)
    .filter(([_, active]) => active)
    .map(([key, _]) => labelCardinalities[key])
  
  if activeLabels.length === 0:
    totalActiveSeries = inputs.microservices  // 1 series per service baseline
  else:
    totalActiveSeries = inputs.microservices * product(activeLabels)
  
  // Prometheus: ~2KB per active series in memory
  ramUsageMB = totalActiveSeries * 2 / 1024

  // Exponential cost model (approximation of cloud vendor pricing)
  estimatedMonthlyCostUSD = baseRate * (totalActiveSeries / 1000) ^ 1.2

  // Generate chart data points for visualization
  chartData = generateDataPointsFromRange(inputs, totalActiveSeries)

  return { totalActiveSeries, ramUsageMB, estimatedMonthlyCostUSD, chartData }
```

#### 5. SLO Calculator (`src/lib/slo.ts`)

```typescript
export interface SLOInputs {
  sloTarget: number;           // 99.0 to 99.99 (percentage)
  rollingWindowDays: 7 | 30 | 90;
}

export interface SLOResult {
  errorBudgetPercent: number;
  allowableDowntimeMinutes: number;
  burnRateThresholds: {
    shortWindow: { hours: 1; burnRate: number };   // 14.4x
    longWindow: { hours: 6; burnRate: number };    // 2x
  };
  chartData: Array<{ hour: number; budgetRemaining: number; threshold: number }>;
}

export function calculateSLO(inputs: SLOInputs): SLOResult;
```

**Algorithm:**
```
function calculateSLO(inputs):
  errorBudgetPercent = 100 - inputs.sloTarget  // e.g., 0.01% for 99.99%
  totalMinutes = inputs.rollingWindowDays * 24 * 60
  allowableDowntimeMinutes = totalMinutes * (errorBudgetPercent / 100)

  // Standard multi-window burn rates
  burnRateThresholds = {
    shortWindow: { hours: 1, burnRate: 14.4 },
    longWindow: { hours: 6, burnRate: 2.0 },
  }

  // Generate chart: budget depletion over time at various burn rates
  chartData = generateBurnRateChart(allowableDowntimeMinutes, inputs.rollingWindowDays)

  return { errorBudgetPercent, allowableDowntimeMinutes, burnRateThresholds, chartData }
```

#### 6. OTel Config Generator (`src/lib/otel-config.ts`)

```typescript
import { Node, Edge } from "@xyflow/react";

export interface PipelineNode {
  id: string;
  type: "receiver" | "processor" | "exporter";
  name: string;   // e.g., "otlp", "batch", "datadog"
}

export interface PipelineValidation {
  isValid: boolean;
  warnings: Array<{ message: string; nodeIds: string[] }>;
}

export function generateOtelYaml(nodes: PipelineNode[], edges: Edge[]): string;
export function validatePipeline(nodes: PipelineNode[], edges: Edge[]): PipelineValidation;
```

**Algorithm for YAML generation:**
```
function generateOtelYaml(nodes, edges):
  receivers = nodes.filter(n => n.type === "receiver")
  processors = nodes.filter(n => n.type === "processor")
  exporters = nodes.filter(n => n.type === "exporter")

  // Build adjacency from edges
  pipelines = derivePipelines(receivers, processors, exporters, edges)

  yaml = {
    receivers: buildReceiverConfig(receivers),
    processors: buildProcessorConfig(processors),
    exporters: buildExporterConfig(exporters),
    service: { pipelines: buildServicePipelines(pipelines) }
  }

  return serializeToYaml(yaml)
```

**Algorithm for validation:**
```
function validatePipeline(nodes, edges):
  warnings = []
  receivers = nodes.filter(n => n.type === "receiver")
  exporters = nodes.filter(n => n.type === "exporter")

  for each receiver in receivers:
    connectedExporters = getDirectlyConnectedExporters(receiver, edges)
    for each exporter in connectedExporters:
      if !hasIntermediateProcessor(receiver, exporter, edges, ["batch", "memory_limiter"]):
        warnings.push({
          message: "Receiver connected directly to Exporter without Batch/Memory Limiter processor. This may drop spans during traffic spikes.",
          nodeIds: [receiver.id, exporter.id]
        })

  return { isValid: warnings.length === 0, warnings }
```

#### 7. Middleware Auth Guard (`src/middleware.ts`)

```typescript
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export function middleware(request: NextRequest): NextResponse;
export const config = {
  matcher: ["/diagnose/:path*", "/api/diagnose"],
};
```

#### 8. Topology Graph Component

```typescript
// src/components/triage/TopologyGraph.tsx
interface TopologyGraphProps {
  nodes: TopologyNode[];
}

export function TopologyGraph({ nodes }: TopologyGraphProps): JSX.Element;
```

#### 9. Diagnosis Results Page Component

```typescript
// src/app/diagnose/[id]/page.tsx (Server Component)
interface DiagnosisPageProps {
  params: { id: string };
}

export default async function DiagnosisPage({ params }: DiagnosisPageProps): Promise<JSX.Element>;
```

### Component Communication

| Source Component | Target Component | Communication Method |
|---|---|---|
| IntakeForm | /api/diagnose | HTTP POST (fetch) |
| Stripe | /api/webhooks/stripe | HTTP POST (webhook) |
| DiagnosisPage (RSC) | Supabase | Server-side query |
| Playground modules | — (client-only) | Internal state (React useState/useReducer) |
| Navbar AuthButton | Supabase Auth | supabase.auth.signInWithOAuth() |
| PaywallCTA | Stripe Checkout | Redirect to checkout URL |

## Data Models

### Database Schema (Supabase PostgreSQL)

```sql
-- Profiles table
CREATE TABLE profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  is_pro BOOLEAN NOT NULL DEFAULT FALSE,
  stripe_customer_id TEXT,
  stripe_subscription_id TEXT,
  credits_remaining INTEGER NOT NULL DEFAULT 3,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Diagnosis category enum
CREATE TYPE diagnosis_category AS ENUM (
  'otel_pipeline',
  'cost_cardinality',
  'latency_trace',
  'slo_burn'
);

-- Diagnoses table
CREATE TABLE diagnoses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  category diagnosis_category NOT NULL,
  input_payload TEXT NOT NULL,
  public_preview JSONB NOT NULL,
  pro_solution JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX idx_diagnoses_user_id ON diagnoses(user_id);
CREATE INDEX idx_diagnoses_created_at ON diagnoses(created_at DESC);
CREATE INDEX idx_profiles_stripe_sub ON profiles(stripe_subscription_id);
```

### Row Level Security Policies

```sql
-- Profiles: users can only read/update their own profile
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read own profile"
  ON profiles FOR SELECT
  USING (auth.uid() = id);

CREATE POLICY "Users can update own profile"
  ON profiles FOR UPDATE
  USING (auth.uid() = id);

-- Diagnoses: users can read own diagnoses
ALTER TABLE diagnoses ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read own diagnoses"
  ON diagnoses FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own diagnoses"
  ON diagnoses FOR INSERT
  WITH CHECK (auth.uid() = user_id);
```

### Auto-Profile Creation Trigger

```sql
-- Automatically create profile on user sign-up
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, email, is_pro, credits_remaining)
  VALUES (NEW.id, NEW.email, FALSE, 3);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
```

### TypeScript Data Types

```typescript
// src/lib/supabase/types.ts
export type DiagnosisCategory = 
  | "otel_pipeline" 
  | "cost_cardinality" 
  | "latency_trace" 
  | "slo_burn";

export interface Profile {
  id: string;
  email: string;
  is_pro: boolean;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  credits_remaining: number;
  created_at: string;
}

export interface DiagnosisRow {
  id: string;
  user_id: string;
  category: DiagnosisCategory;
  input_payload: string;
  public_preview: PublicPreview;
  pro_solution: ProSolution;
  created_at: string;
}
```

### Entity Relationship Diagram

```mermaid
erDiagram
    AUTH_USERS ||--|| PROFILES : "1:1 via trigger"
    PROFILES ||--o{ DIAGNOSES : "has many"
    PROFILES {
        uuid id PK
        text email
        boolean is_pro
        text stripe_customer_id
        text stripe_subscription_id
        int credits_remaining
        timestamptz created_at
    }
    DIAGNOSES {
        uuid id PK
        uuid user_id FK
        enum category
        text input_payload
        jsonb public_preview
        jsonb pro_solution
        timestamptz created_at
    }
```



## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Pipeline Validation Detects Missing Processors

*For any* set of pipeline nodes and edges where a Receiver is directly connected to an Exporter without an intermediate Batch or Memory_Limiter Processor, `validatePipeline` SHALL return a warning identifying those nodes.

**Validates: Requirements 2.3**

### Property 2: OTel YAML Generation Produces Valid Configuration

*For any* valid set of pipeline nodes (receivers, processors, exporters) and edges connecting them, `generateOtelYaml` SHALL produce output that parses as valid YAML and contains all referenced node names in their correct top-level sections (receivers, processors, exporters, service.pipelines).

**Validates: Requirements 2.4**

### Property 3: Cardinality Formula Correctness

*For any* `CardinalityInputs` with at least one active label, `calculateCardinality` SHALL return a `totalActiveSeries` equal to the number of microservices multiplied by the product of the cardinalities of all active labels.

**Validates: Requirements 3.2**

### Property 4: Cardinality Derived Metrics Are Monotonically Increasing

*For any* two `CardinalityInputs` where one produces a higher `totalActiveSeries` than the other, the higher series count SHALL also produce higher `ramUsageMB` and higher `estimatedMonthlyCostUSD`.

**Validates: Requirements 3.3, 3.4**

### Property 5: SLO Allowable Downtime Calculation

*For any* valid `SLOInputs` (sloTarget between 99.0 and 99.99, rollingWindowDays in {7, 30, 90}), `calculateSLO` SHALL return `allowableDowntimeMinutes` equal to `(rollingWindowDays * 24 * 60) * ((100 - sloTarget) / 100)`.

**Validates: Requirements 5.2**

### Property 6: Intake Form Input Validation

*For any* form submission where the category is not one of the four valid values OR the payload is empty/whitespace-only, the validation layer SHALL reject the submission without invoking the LLM.

**Validates: Requirements 6.4**

### Property 7: Payload Length Enforcement

*For any* input payload string longer than 10,000 characters, the API route SHALL reject the request with a 400 status, and for any string of 10,000 characters or fewer (non-empty), the length check SHALL pass.

**Validates: Requirements 14.1**

### Property 8: Credit Gating Blocks Exhausted Users

*For any* user profile where `credits_remaining` equals 0 AND `is_pro` is false, the diagnosis API SHALL reject the request with a 403 status and "credits_exhausted" error.

**Validates: Requirements 6.5**

### Property 9: DiagnosisSchema Validation

*For any* object conforming to the DiagnosisSchema structure (valid public_preview with all required fields and valid pro_solution with all required fields), Zod validation SHALL pass. For any object missing required fields or containing invalid enum values, validation SHALL fail.

**Validates: Requirements 7.2, 7.3**

### Property 10: Credit Decrement Invariant

*For any* non-Pro user with `credits_remaining > 0` who completes a successful diagnosis, their `credits_remaining` SHALL decrease by exactly 1.

**Validates: Requirements 7.5**

### Property 11: Credit Safety on LLM Failure

*For any* LLM call that results in a timeout, schema validation failure, or network error, the user's `credits_remaining` SHALL remain unchanged from its value before the request.

**Validates: Requirements 14.2**

### Property 12: Paywall Enforcement Based on Pro Status

*For any* diagnosis result and any authenticated user, the API response SHALL include `pro_solution` as non-null if and only if the user's profile has `is_pro` set to true. If `is_pro` is false, `pro_solution` SHALL always be null.

**Validates: Requirements 8.1, 8.2**

### Property 13: Webhook Signature Verification

*For any* incoming webhook request with an invalid or missing Stripe signature, the webhook handler SHALL reject the request with HTTP 400 status without processing the event body.

**Validates: Requirements 10.4, 10.5**

### Property 14: Subscription Lifecycle Downgrade

*For any* `customer.subscription.updated` webhook event where the subscription status is `past_due` or `unpaid`, the associated user's profile SHALL have `is_pro` set to false.

**Validates: Requirements 15.1**

### Property 15: Diagnosis Data Isolation

*For any* authenticated user querying diagnosis history, the result set SHALL contain only diagnoses where `user_id` matches the authenticated user's ID — no diagnoses belonging to other users SHALL be returned.

**Validates: Requirements 13.2**

### Property 16: Category Enum Validation

*For any* string value submitted as a diagnosis category, the system SHALL accept it only if it is one of: `otel_pipeline`, `cost_cardinality`, `latency_trace`, `slo_burn`. All other values SHALL be rejected.

**Validates: Requirements 13.3**

### Property 17: History Ordering and Pagination

*For any* user with diagnoses, the history endpoint SHALL return at most 20 results sorted by `created_at` in descending order (most recent first).

**Validates: Requirements 16.1**

## Error Handling

### Error Handling Strategy

The application implements error handling at four distinct boundaries: client-side validation, API route handlers, external service integration, and database operations.

### Client-Side Errors

| Error Scenario | Handling Strategy | User Feedback |
|---|---|---|
| Empty payload submission | Prevent form submission, highlight editor border red | Inline validation message below editor |
| Payload exceeds 10,000 chars | Disable submit button, show character count in red | Toast: "Payload exceeds maximum length (10,000 characters)" |
| No category selected | Prevent form submission | Inline validation message on category selector |
| Network request failure | Catch fetch error, display retry option | Toast: "Network error — please try again" |
| Monaco editor load failure | Fallback to plain `<textarea>` | Warning banner above editor |

### API Route Error Responses

```typescript
// Standardized error response shape
interface APIError {
  error: string;          // Machine-readable error code
  message: string;        // Human-readable description
  status: number;         // HTTP status code
}
```

| HTTP Status | Error Code | Trigger Condition |
|---|---|---|
| 400 | `invalid_input` | Missing category, empty payload, or payload > 10,000 chars |
| 400 | `invalid_webhook_signature` | Stripe webhook signature verification failure |
| 401 | `unauthenticated` | No valid session token on protected route |
| 403 | `credits_exhausted` | Non-Pro user with 0 credits remaining |
| 500 | `diagnosis_failed` | LLM timeout, schema validation failure, or provider error |
| 500 | `internal_error` | Unhandled database error or unexpected exception |

### LLM Failure Handling

```
function handleLLMCall(profile, category, payload):
  try:
    diagnosis = await generateObject({ schema: DiagnosisSchema, ... })
  catch TimeoutError:
    log.error("LLM timeout", { userId: profile.id, category })
    return { status: 500, error: "diagnosis_failed", message: "AI service timed out" }
  catch ZodValidationError:
    log.error("LLM output failed schema validation", { userId: profile.id, category })
    return { status: 500, error: "diagnosis_failed", message: "AI produced invalid output" }
  catch ProviderError:
    log.error("LLM provider error", { userId: profile.id, category, error })
    return { status: 500, error: "diagnosis_failed", message: "AI service unavailable" }

  // Credit is ONLY decremented AFTER this point (successful path)
```

**Key invariant**: The credit decrement operation is placed after both the LLM call AND the database insert succeed. If either fails, credits remain unchanged.

### Stripe Webhook Error Handling

| Failure Scenario | Response | Side Effect |
|---|---|---|
| Invalid/missing signature | HTTP 400, log warning | No database changes |
| Unknown event type | HTTP 200 (acknowledge) | No database changes, log info |
| Missing metadata (userId) | HTTP 400, log error | No database changes |
| Database update failure | HTTP 500, log error | Stripe will retry (up to 3 times) |

Stripe's retry mechanism provides eventual consistency: if a webhook handler fails due to a transient database error, Stripe will retry the event delivery. The handler is designed to be idempotent — processing the same event multiple times produces the same result.

### Supabase/Database Error Handling

| Failure Scenario | Handling Strategy |
|---|---|
| Profile not found after auth | Return 401 (session exists but profile missing — indicates data inconsistency) |
| Diagnosis insert failure | Return 500 without credit deduction, log error with correlation ID |
| Credit update race condition | Use conditional update: `UPDATE profiles SET credits_remaining = credits_remaining - 1 WHERE credits_remaining > 0 AND id = $userId` |
| RLS policy violation | Supabase returns empty result set — client receives empty array for unauthorized queries |

### Auth Failure Handling

| Failure Scenario | Handling Strategy |
|---|---|
| Expired session token | Middleware redirects to `/auth` with `?redirect=` param preserving intended destination |
| Supabase Auth service unavailable | Display error page with retry option; protected routes remain inaccessible |
| OAuth callback failure | Redirect to `/auth?error=oauth_failed` with user-friendly message |

### Global Error Boundary

The application uses Next.js `error.tsx` boundaries at the route group level:
- `/app/error.tsx` — catches unhandled errors globally
- `/app/playground/error.tsx` — playground-specific recovery (reset state)
- `/app/diagnose/error.tsx` — diagnosis flow recovery (offer retry or return to intake)

Each error boundary logs the error with context (route, user ID if available, timestamp) and presents a recovery action to the user.

## Testing Strategy

### Overview

The testing approach combines unit tests for pure library functions, property-based tests for core business logic invariants, integration tests for API routes and database interactions, and component tests for critical UI flows.

### Test Stack

| Layer | Tool | Purpose |
|---|---|---|
| Unit Tests | Vitest | Pure functions (calculators, validators, config generators) |
| Property Tests | fast-check + Vitest | Universal properties across generated inputs |
| Integration Tests | Vitest + Supabase test helpers | API routes, webhook handlers, database operations |
| Component Tests | Vitest + React Testing Library | Critical UI interactions (intake form, results page) |
| E2E Tests | Playwright | Full user flows (sign up → diagnose → paywall → upgrade) |

### Property-Based Testing Configuration

Property-based tests use [fast-check](https://github.com/dubzzz/fast-check) with Vitest. Each property test runs a minimum of 100 iterations with randomized inputs.

**Tagging convention**: Each property test file includes a comment referencing the design property:
```typescript
// Feature: telemetry-lab, Property 3: Cardinality Formula Correctness
```

**Property test file structure**:
```
src/
  lib/
    __tests__/
      cardinality.property.test.ts    // Properties 3, 4
      slo.property.test.ts            // Property 5
      otel-config.property.test.ts    // Properties 1, 2
      llm-schema.property.test.ts     // Property 9
  app/
    api/
      diagnose/
        __tests__/
          diagnose.property.test.ts   // Properties 6, 7, 8, 10, 11, 12
      webhooks/
        stripe/
          __tests__/
            stripe.property.test.ts   // Properties 13, 14
```

### Unit Tests (Example-Based)

Target coverage for library functions at > 90% branch coverage:

| Module | Key Test Cases |
|---|---|
| `src/lib/cardinality.ts` | Zero active labels returns baseline; single label calculation; all labels active |
| `src/lib/slo.ts` | Edge values (99.0%, 99.99%); each rolling window option; burn rate thresholds |
| `src/lib/otel-config.ts` | Empty pipeline; single receiver→processor→exporter chain; multiple pipelines |
| `src/lib/llm-schema.ts` | Valid diagnosis object; missing required fields; invalid enum values |

### Integration Tests

| Test Suite | Scope | Dependencies |
|---|---|---|
| Diagnosis API Route | Full request lifecycle with mocked LLM | Supabase (test project), mocked AI SDK |
| Stripe Webhook Route | Event processing and profile updates | Supabase (test project), Stripe test fixtures |
| Auth Middleware | Protected route redirection | Supabase Auth (test project) |
| RLS Policies | Data isolation verification | Supabase (test project, two test users) |

**LLM mocking strategy**: Integration tests mock `generateObject` to return deterministic schema-valid responses, isolating the AI provider from route logic testing.

### Component Tests

| Component | Key Assertions |
|---|---|
| IntakeForm | Category selection, payload validation, credit exhaustion display, submit flow |
| TopologyGraph | Node coloring by status, correct node count rendering |
| DiagnosisPage (Pro) | Full remediation steps visible, copy button functional |
| DiagnosisPage (Free) | Steps 2-5 blurred, paywall CTA visible, step 1 readable |
| OTelBuilder | Node drag creates element, edge connection triggers YAML update |
| CardinalitySimulator | Slider interaction triggers recalculation, chart updates |

### E2E Tests (Playwright)

Critical user flows tested end-to-end against a staging environment:

1. **Free user diagnosis flow**: Sign up → submit diagnosis → see public preview → see paywall on pro content
2. **Pro upgrade flow**: Click upgrade CTA → complete Stripe checkout (test mode) → verify pro content unlocks
3. **Playground interaction**: Visit OTel builder → drag nodes → connect edges → verify YAML output → copy to clipboard
4. **Credit exhaustion flow**: Use all 3 credits → verify blocked on 4th attempt → see upgrade prompt
5. **Subscription cancellation**: Cancel via Stripe portal → verify pro content re-gates

### Test Environment Configuration

```typescript
// vitest.config.ts
export default defineConfig({
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    include: [
      "src/**/*.test.ts",
      "src/**/*.property.test.ts",
    ],
    coverage: {
      provider: "v8",
      include: ["src/lib/**", "src/app/api/**"],
      exclude: ["src/**/*.d.ts", "src/test/**"],
      thresholds: { branches: 80, functions: 85, lines: 85 },
    },
  },
});
```

### CI Pipeline Integration

- **Pre-commit**: Lint + type-check (`eslint . && tsc --noEmit`)
- **PR checks**: Unit tests + property tests + component tests (`vitest --run`)
- **Merge to main**: Full suite including integration tests with Supabase test project
- **Nightly**: E2E tests against staging with Playwright

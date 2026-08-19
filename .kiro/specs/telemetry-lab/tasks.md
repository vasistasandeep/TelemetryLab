# Implementation Plan: TelemetryLab

## Overview

This plan implements TelemetryLab as a full-stack Next.js 14/15 (App Router) application with TypeScript (strict mode), Supabase (PostgreSQL + Auth + RLS), Stripe, and Vercel AI SDK. Implementation proceeds incrementally: project scaffolding → database/auth → core library logic → playground UIs → AI triage engine → payments → final wiring. Testing infrastructure (Vitest + fast-check) is set up early to enable property-based testing alongside implementation.

## Tasks

- [x] 1. Project scaffolding and core configuration
  - [x] 1.1 Initialize Next.js project with TypeScript and install dependencies
    - Create Next.js 14/15 App Router project with TypeScript strict mode
    - Install dependencies: `@supabase/supabase-js`, `@supabase/ssr`, `zod`, `stripe`, `ai` (Vercel AI SDK), `@xyflow/react`, `recharts`, `@monaco-editor/react`, `sonner`, `tailwindcss`, `js-yaml`
    - Configure `tsconfig.json` with strict mode and path aliases (`@/`)
    - Configure Tailwind CSS with dark-mode-first theme (neutral-900/950 backgrounds, border color #27272a, high-contrast status colors)
    - Create `.env.local.example` with required env vars: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `OPENAI_API_KEY`
    - _Requirements: 12.2_

  - [x] 1.2 Set up Supabase client utilities and TypeScript types
    - Create `src/lib/supabase/client.ts` for browser-side Supabase client
    - Create `src/lib/supabase/server.ts` for server-side Supabase client (using `@supabase/ssr`)
    - Create `src/lib/supabase/types.ts` with `Profile`, `DiagnosisRow`, and `DiagnosisCategory` types as defined in the design
    - _Requirements: 1.1, 1.2_

  - [x] 1.3 Create Supabase database schema and RLS policies
    - Write SQL migration file with `profiles` table, `diagnosis_category` enum, and `diagnoses` table as specified in the design
    - Add indexes: `idx_diagnoses_user_id`, `idx_diagnoses_created_at`, `idx_profiles_stripe_sub`
    - Add RLS policies for profiles (read/update own) and diagnoses (read/insert own)
    - Add `handle_new_user()` trigger function that creates a profile row with `is_pro = false` and `credits_remaining = 3` on user signup
    - _Requirements: 1.1, 1.2, 8.4, 13.1, 13.3_

- [x] 2. Test infrastructure setup
  - [x] 2.1 Configure Vitest with fast-check for property-based testing
    - Install dev dependencies: `vitest`, `fast-check`, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom`
    - Create `vitest.config.ts` with jsdom environment, setup files, and coverage thresholds (branches: 80%, functions: 85%, lines: 85%)
    - Configure test file patterns: `src/**/*.test.ts`, `src/**/*.property.test.ts`
    - Set coverage provider to v8 with includes for `src/lib/**` and `src/app/api/**`
    - Create `src/test/setup.ts` with test environment initialization
    - _Requirements: 7.2, 7.3, 14.2_

  - [x] 2.2 Set up CI pipeline test scripts in package.json
    - Add script `test`: `vitest --run` for single-pass test execution
    - Add script `test:watch`: `vitest` for local development watch mode
    - Add script `test:coverage`: `vitest --run --coverage` for coverage reporting
    - Add script `test:property`: `vitest --run --testPathPattern=property` for running only property tests
    - Add script `lint:ci`: `eslint . && tsc --noEmit` for pre-commit checks
    - _Requirements: 7.2, 14.2_

- [x] 3. Authentication and middleware
  - [x] 3.1 Implement authentication flow with Supabase Auth
    - Create `src/app/auth/page.tsx` with sign-in/sign-up UI using Supabase Auth (OAuth + email)
    - Create `src/app/auth/callback/route.ts` for OAuth callback handling
    - Create `src/app/auth/error/page.tsx` for OAuth error display
    - Implement sign-out functionality
    - _Requirements: 1.1, 1.3_

  - [x] 3.2 Implement Next.js middleware for route protection
    - Create `src/middleware.ts` that validates session tokens via Supabase Auth
    - Configure matcher for protected routes: `/diagnose/:path*`, `/api/diagnose`
    - Redirect unauthenticated users to `/auth` page with `?redirect=` param preserving intended destination
    - _Requirements: 1.3, 14.3_

  - [x] 3.3 Write unit tests for middleware auth guard
    - Test redirect behavior for unauthenticated access to protected routes
    - Test pass-through for authenticated users
    - Test redirect URL preservation
    - _Requirements: 1.3_

- [x] 4. Core library modules
  - [x] 4.1 Implement LLM schema definitions with Zod
    - Create `src/lib/llm-schema.ts` with `TopologyNodeSchema`, `PublicPreviewSchema`, `ProSolutionSchema`, and `DiagnosisSchema`
    - Export inferred types: `Diagnosis`, `PublicPreview`, `ProSolution`, `TopologyNode`
    - _Requirements: 7.2, 7.3_

  - [x] 4.2 Implement cardinality calculator logic
    - Create `src/lib/cardinality.ts` with `CardinalityInputs` and `CardinalityResult` interfaces
    - Implement `calculateCardinality()` function: compute total active series as product of active label cardinalities × microservices
    - Implement RAM estimation (~2KB per series) and exponential cost model
    - Generate chart data points for Recharts visualization
    - _Requirements: 3.1, 3.2, 3.3, 3.4_

  - [x] 4.3 Implement SLO calculator logic
    - Create `src/lib/slo.ts` with `SLOInputs` and `SLOResult` interfaces
    - Implement `calculateSLO()` function: compute error budget, allowable downtime in minutes, and burn rate thresholds (14.4x for 1-hour, 2x for 6-hour)
    - Generate burn rate chart data showing budget depletion over time
    - _Requirements: 5.1, 5.2, 5.3_

  - [x] 4.4 Implement OTel config generator and validator
    - Create `src/lib/otel-config.ts` with `PipelineNode` and `PipelineValidation` interfaces
    - Implement `generateOtelYaml()` function that converts nodes and edges into valid `otel-collector-config.yaml` structure
    - Implement `validatePipeline()` function that detects receivers directly connected to exporters without batch/memory_limiter processors
    - _Requirements: 2.3, 2.4_

  - [x] 4.5 Write unit tests for core library modules
    - Test `calculateCardinality()` with various label combinations and edge cases (zero labels, single label, all labels)
    - Test `calculateSLO()` for boundary values (99.0%, 99.99%) and all rolling windows (7, 30, 90)
    - Test `generateOtelYaml()` produces valid YAML output
    - Test `validatePipeline()` correctly identifies missing processor warnings
    - _Requirements: 3.2, 5.2, 2.3, 2.4_

- [x] 5. Property tests for core library modules
  - [x] 5.1 Write property test for OTel pipeline validation (Property 1)
    - **Property 1: Pipeline Validation Detects Missing Processors**
    - Generate arbitrary pipeline node/edge configurations where a Receiver connects directly to an Exporter without Batch/Memory_Limiter
    - Assert `validatePipeline` always returns a warning identifying those nodes
    - Create `src/lib/__tests__/otel-config.property.test.ts`
    - **Validates: Requirements 2.3**

  - [x] 5.2 Write property test for OTel YAML generation (Property 2)
    - **Property 2: OTel YAML Generation Produces Valid Configuration**
    - Generate arbitrary valid sets of pipeline nodes and edges
    - Assert `generateOtelYaml` produces parseable YAML with all node names in correct sections
    - **Validates: Requirements 2.4**

  - [x] 5.3 Write property test for cardinality formula (Property 3)
    - **Property 3: Cardinality Formula Correctness**
    - Generate arbitrary `CardinalityInputs` with at least one active label
    - Assert `totalActiveSeries` equals microservices × product of active label cardinalities
    - Create `src/lib/__tests__/cardinality.property.test.ts`
    - **Validates: Requirements 3.2**

  - [x] 5.4 Write property test for cardinality monotonicity (Property 4)
    - **Property 4: Cardinality Derived Metrics Are Monotonically Increasing**
    - Generate two `CardinalityInputs` where one produces higher `totalActiveSeries`
    - Assert higher series count always produces higher `ramUsageMB` and `estimatedMonthlyCostUSD`
    - **Validates: Requirements 3.3, 3.4**

  - [x] 5.5 Write property test for SLO downtime calculation (Property 5)
    - **Property 5: SLO Allowable Downtime Calculation**
    - Generate arbitrary valid `SLOInputs` (sloTarget 99.0–99.99, rollingWindowDays in {7, 30, 90})
    - Assert `allowableDowntimeMinutes` equals `(rollingWindowDays * 24 * 60) * ((100 - sloTarget) / 100)`
    - Create `src/lib/__tests__/slo.property.test.ts`
    - **Validates: Requirements 5.2**

  - [x] 5.6 Write property test for DiagnosisSchema validation (Property 9)
    - **Property 9: DiagnosisSchema Validation**
    - Generate arbitrary objects conforming to DiagnosisSchema structure — assert Zod validation passes
    - Generate arbitrary objects with missing/invalid fields — assert Zod validation fails
    - Create `src/lib/__tests__/llm-schema.property.test.ts`
    - **Validates: Requirements 7.2, 7.3**

- [x] 6. Checkpoint - Core modules complete
  - Ensure all tests pass, ask the user if questions arise.

- [x] 7. Layout, navigation, and shared UI
  - [x] 7.1 Create root layout with dark theme and toast provider
    - Create `src/app/layout.tsx` with dark theme globals, Sonner ToastProvider, and metadata
    - Set up CSS variables for neutral-900/950 backgrounds, border colors, monospace font accents
    - _Requirements: 12.2, 12.3_

  - [x] 7.2 Implement top navigation bar
    - Create `src/components/layout/Navbar.tsx` with logo (glowing telemetry icon), navigation links
    - Add dropdown for `/playground` listing all four tools
    - Add links for `/diagnose`, `/pricing`
    - Add AuthButton component showing sign-in or user menu with "Manage Billing" link
    - _Requirements: 12.1, 15.2_

  - [x] 7.3 Create shared UI components
    - Create reusable skeleton loader component for diagnosis loading state
    - Create animated telemetry scanning indicator
    - Create toast notification utility wrapper (for code copy, sample load, diagnosis complete actions)
    - _Requirements: 12.3, 12.4_

- [x] 8. Playground: OTel Pipeline Visualizer
  - [x] 8.1 Implement OTel Pipeline Visualizer canvas
    - Create `src/app/playground/otel-builder/page.tsx` with React Flow canvas
    - Implement three node columns: Receivers (OTLP, Prometheus, Jaeger), Processors (Batch, Memory Limiter, Attributes/PII Redactor), Exporters (Datadog, Prometheus, ClickHouse, CloudWatch)
    - Implement drag-and-drop node placement and edge drawing between nodes
    - _Requirements: 2.1, 2.2_

  - [x] 8.2 Add pipeline validation and YAML generation UI
    - Display glowing yellow warning badge when receiver connects directly to exporter without batch/memory_limiter
    - Auto-generate and display YAML preview in real-time as node graph changes
    - Add "Copy to Clipboard" button for exporting generated YAML with toast feedback
    - _Requirements: 2.3, 2.4, 2.5, 12.3_

- [x] 9. Playground: Cardinality Simulator
  - [x] 9.1 Implement Cardinality Simulator page
    - Create `src/app/playground/cardinality-simulator/page.tsx`
    - Add interactive sliders: Number of Microservices (1-100), Base RPS (10-100,000)
    - Add toggle switches for dynamic labels: user_id, order_id, region, status_code
    - Display Total Active Series count prominently
    - _Requirements: 3.1, 3.2_

  - [x] 9.2 Implement Recharts visualizations for cardinality
    - Render line chart showing RAM usage (MB/GB) scaling with active series
    - Render line chart showing estimated monthly cloud cost ($/month) with exponential growth
    - Update charts in real-time as sliders/toggles change
    - _Requirements: 3.3, 3.4_

- [x] 10. Playground: Trace Waterfall Explorer
  - [x] 10.1 Implement Trace Waterfall Explorer page
    - Create `src/app/playground/trace-waterfall/page.tsx`
    - Render multi-service Gantt chart waterfall across four services: API Gateway, Auth Service, Payment Service, Postgres DB
    - Display timing markers along horizontal axis in milliseconds
    - Use hardcoded sample trace data for the visualization
    - _Requirements: 4.1, 4.4_

  - [x] 10.2 Implement span interaction and timeout simulation
    - Show metadata panel on span click: HTTP headers, span attributes, status codes, error events
    - Implement "Simulate 504 Timeout" toggle that highlights critical path and marks culprit span in red with flashing indicator
    - _Requirements: 4.2, 4.3_

- [x] 11. Playground: SLO Calculator
  - [x] 11.1 Implement SLO Calculator page
    - Create `src/app/playground/slo-calculator/page.tsx`
    - Add SLO target slider (99.0% to 99.99%) and Rolling Window selector (7, 30, 90 days)
    - Display calculated allowable downtime in minutes
    - Render multi-window burn rate chart with Recharts showing 14.4x (1-hour) and 2x (6-hour) alerting thresholds
    - _Requirements: 5.1, 5.2, 5.3_

- [x] 12. Playground layout wrapper
  - [x] 12.1 Create playground layout with sub-navigation
    - Create `src/app/playground/layout.tsx` with sidebar or tab navigation between all four playground tools
    - Ensure playground pages are fully client-side with no backend dependencies
    - _Requirements: 12.1_

- [x] 13. Checkpoint - Playgrounds complete
  - Ensure all tests pass, ask the user if questions arise.

- [x] 14. AI Triage Engine: Intake Form
  - [x] 14.1 Implement Intake Form UI
    - Create `src/app/diagnose/page.tsx` with layout for intake form and history sidebar
    - Implement category selector dropdown with four options: "OTel Pipeline Crash / Dropped Spans", "Cloud Telemetry Bill Spike", "High p99 Latency / Bottleneck", "SLO Alert Noise"
    - Add four "Quick Load Sample" buttons that populate Monaco Editor with representative payloads
    - _Requirements: 6.1, 6.2_

  - [x] 14.2 Integrate Monaco Editor with input validation
    - Embed Monaco Editor with syntax highlighting for YAML, PromQL, and plain text log formats
    - Enforce 10,000 character maximum client-side with visual indicator (character count in red when exceeded)
    - Disable submit button when payload exceeds limit
    - Validate that both category and non-empty payload are provided before submission
    - Implement fallback to plain `<textarea>` if Monaco fails to load
    - Display toast on sample load
    - _Requirements: 6.3, 6.4, 14.1, 12.3_

  - [x] 14.3 Implement credits-exhausted and auth-required guards
    - Show credits exhausted message with upgrade prompt when user has 0 credits and is not Pro
    - Show authentication modal when unauthenticated user attempts diagnosis submission
    - _Requirements: 6.5, 14.3_

- [x] 15. AI Triage Engine: Diagnosis API
  - [x] 15.1 Implement POST /api/diagnose route
    - Create `src/app/api/diagnose/route.ts`
    - Validate session, category (must be one of four valid values), and payload length (≤10,000 chars, non-empty) server-side
    - Check credits/Pro status; return 403 with "credits_exhausted" error if exhausted
    - Call `generateObject` with Vercel AI SDK using `DiagnosisSchema`
    - On success: insert diagnosis row, decrement credits (if not Pro), return response with `pro_solution: null` for non-Pro users
    - On LLM failure: return 500 error without decrementing credits
    - _Requirements: 7.1, 7.4, 7.5, 8.1, 8.2, 8.3, 14.1, 14.2_

  - [x] 15.2 Implement LLM prompt builder
    - Create `src/lib/prompts.ts` with category-specific prompt templates
    - Build structured prompts that guide the LLM to produce output matching DiagnosisSchema
    - Include context about expected output format for each diagnosis category
    - _Requirements: 7.1_

  - [x] 15.3 Implement standardized API error responses
    - Create `src/lib/api-errors.ts` with `APIError` interface (`error`, `message`, `status` fields)
    - Implement error factory functions for each error code: `invalid_input` (400), `invalid_webhook_signature` (400), `unauthenticated` (401), `credits_exhausted` (403), `diagnosis_failed` (500), `internal_error` (500)
    - Add structured error logging with correlation IDs for server-side errors
    - _Requirements: 14.1, 14.2, 6.5_

  - [x] 15.4 Implement LLM fault tolerance with credit safety
    - Wrap `generateObject` call in try/catch handling TimeoutError, ZodValidationError, and ProviderError separately
    - Log error context (userId, category, error type) for each failure case
    - Ensure credit decrement only occurs AFTER successful LLM call AND successful database insert
    - Use conditional update for credit decrement: `UPDATE profiles SET credits_remaining = credits_remaining - 1 WHERE credits_remaining > 0 AND id = $userId`
    - _Requirements: 14.2, 7.5_

  - [x] 15.5 Write unit tests for diagnosis API
    - Test validation rejection for missing category, empty payload, and oversized payload
    - Test credit check and 403 response for exhausted credits
    - Test pro_solution null filtering for non-Pro users
    - Test credits not decremented on LLM failure
    - _Requirements: 7.5, 8.1, 14.1, 14.2_

- [x] 16. Property tests for diagnosis API
  - [x] 16.1 Write property test for intake form validation (Property 6)
    - **Property 6: Intake Form Input Validation**
    - Generate arbitrary invalid categories and empty/whitespace payloads
    - Assert validation layer rejects without invoking LLM
    - Create `src/app/api/diagnose/__tests__/diagnose.property.test.ts`
    - **Validates: Requirements 6.4**

  - [x] 16.2 Write property test for payload length enforcement (Property 7)
    - **Property 7: Payload Length Enforcement**
    - Generate arbitrary strings of varying lengths
    - Assert strings > 10,000 chars are rejected with 400; strings ≤ 10,000 (non-empty) pass length check
    - **Validates: Requirements 14.1**

  - [x] 16.3 Write property test for credit gating (Property 8)
    - **Property 8: Credit Gating Blocks Exhausted Users**
    - Generate profiles with `credits_remaining = 0` and `is_pro = false`
    - Assert API rejects with 403 and "credits_exhausted" error
    - **Validates: Requirements 6.5**

  - [x] 16.4 Write property test for credit decrement invariant (Property 10)
    - **Property 10: Credit Decrement Invariant**
    - Generate non-Pro users with `credits_remaining > 0` completing successful diagnosis
    - Assert `credits_remaining` decreases by exactly 1
    - **Validates: Requirements 7.5**

  - [x] 16.5 Write property test for credit safety on LLM failure (Property 11)
    - **Property 11: Credit Safety on LLM Failure**
    - Simulate LLM timeout, schema validation failure, and network error
    - Assert `credits_remaining` remains unchanged from pre-request value
    - **Validates: Requirements 14.2**

  - [x] 16.6 Write property test for paywall enforcement (Property 12)
    - **Property 12: Paywall Enforcement Based on Pro Status**
    - Generate arbitrary diagnosis results with users of varying `is_pro` status
    - Assert `pro_solution` is non-null iff `is_pro` is true; null when `is_pro` is false
    - **Validates: Requirements 8.1, 8.2**

  - [x] 16.7 Write property test for category enum validation (Property 16)
    - **Property 16: Category Enum Validation**
    - Generate arbitrary strings as category values
    - Assert only `otel_pipeline`, `cost_cardinality`, `latency_trace`, `slo_burn` are accepted; all others rejected
    - **Validates: Requirements 13.3**

  - [x] 16.8 Write property test for history ordering (Property 17)
    - **Property 17: History Ordering and Pagination**
    - Generate users with arbitrary numbers of diagnoses
    - Assert history returns at most 20 results sorted by `created_at` descending
    - **Validates: Requirements 16.1**

- [x] 17. Diagnosis Results Page
  - [x] 17.1 Implement split-view diagnosis results page
    - Create `src/app/diagnose/[id]/page.tsx` as a Server Component
    - Fetch diagnosis from Supabase with RLS-enforced access
    - Render left panel with Topology Graph and right panel with remediation content
    - Make panels stack vertically below tablet breakpoint for mobile responsiveness
    - _Requirements: 9.1, 9.7_

  - [x] 17.2 Implement Topology Graph component
    - Create `src/components/triage/TopologyGraph.tsx` using React Flow
    - Color nodes: emerald for "healthy", amber for "warning", flashing red for "critical"
    - _Requirements: 9.2_

  - [x] 17.3 Implement remediation panel with paywall UI
    - Display summary banner with impact_level badge and estimated_waste_or_latency_impact text
    - Render Step 1 (step_one_immediate_fix) as readable card with code snippet formatting for all users
    - For non-Pro users: render Steps 2-5 as blurred preview cards with locked badge icons and paywall CTA card
    - For Pro users: render all steps clearly with `production_ready_config` in syntax-highlighted code block with one-click copy button
    - _Requirements: 9.3, 9.4, 9.5, 9.6_

- [x] 18. Diagnosis History
  - [x] 18.1 Implement diagnosis history sidebar
    - Create `src/components/triage/HistorySidebar.tsx`
    - Fetch and display user's past 20 diagnoses sorted by creation date descending
    - Show category, timestamp, impact level badge, and link to `/diagnose/[id]`
    - _Requirements: 16.1, 16.2_

  - [x] 18.2 Wire history into diagnose page layout
    - Integrate HistorySidebar into `/diagnose` page layout
    - Ensure only authenticated user's own diagnoses are returned (RLS enforced)
    - _Requirements: 13.2, 16.1_

- [x] 19. Property tests for data isolation
  - [x] 19.1 Write property test for diagnosis data isolation (Property 15)
    - **Property 15: Diagnosis Data Isolation**
    - Generate scenarios with multiple users querying diagnosis history
    - Assert result set only contains diagnoses where `user_id` matches authenticated user
    - Create `src/app/api/diagnose/__tests__/isolation.property.test.ts`
    - **Validates: Requirements 13.2**

- [x] 20. Checkpoint - AI Triage Engine complete
  - Ensure all tests pass, ask the user if questions arise.

- [x] 21. Stripe integration and subscription
  - [x] 21.1 Implement Stripe Checkout session creation
    - Create `src/app/api/stripe/checkout/route.ts` that initiates a Stripe Checkout session
    - Include user ID in session metadata for webhook processing
    - Redirect user to Stripe Checkout on upgrade CTA click
    - _Requirements: 10.1, 11.3_

  - [x] 21.2 Implement Stripe webhook handler
    - Create `src/app/api/webhooks/stripe/route.ts`
    - Verify webhook signature; return 400 and log failure on invalid signature
    - Handle `checkout.session.completed`: set `is_pro = true`, store `stripe_customer_id` and `stripe_subscription_id`
    - Handle `customer.subscription.deleted`: set `is_pro = false`
    - Handle `customer.subscription.updated` with status `past_due`/`unpaid`: set `is_pro = false`
    - Ensure handler idempotency: processing same event multiple times produces same result
    - _Requirements: 10.2, 10.3, 10.4, 10.5, 15.1, 1.4_

  - [x] 21.3 Implement Stripe Billing Portal link
    - Create `src/app/api/stripe/portal/route.ts` that creates a Stripe Billing Portal session
    - Add "Manage Billing" action in user dropdown that redirects to Stripe's hosted portal
    - _Requirements: 15.2_

  - [x] 21.4 Write unit tests for Stripe webhook handler
    - Test signature verification failure returns 400
    - Test each webhook event type updates profile correctly
    - Test unknown event types return 200 without DB changes
    - Test missing metadata returns 400
    - _Requirements: 10.4, 10.5_

- [x] 22. Property tests for Stripe webhooks
  - [x] 22.1 Write property test for webhook signature verification (Property 13)
    - **Property 13: Webhook Signature Verification**
    - Generate arbitrary requests with invalid/missing Stripe signatures
    - Assert handler rejects with HTTP 400 without processing event body
    - Create `src/app/api/webhooks/stripe/__tests__/stripe.property.test.ts`
    - **Validates: Requirements 10.4, 10.5**

  - [x] 22.2 Write property test for subscription lifecycle downgrade (Property 14)
    - **Property 14: Subscription Lifecycle Downgrade**
    - Generate `customer.subscription.updated` events with status `past_due` or `unpaid`
    - Assert associated user's profile has `is_pro` set to false
    - **Validates: Requirements 15.1**

- [x] 23. Error handling implementation
  - [x] 23.1 Implement global error boundaries
    - Create `src/app/error.tsx` for global unhandled error recovery with retry action
    - Create `src/app/playground/error.tsx` for playground-specific recovery (reset state)
    - Create `src/app/diagnose/error.tsx` for diagnosis flow recovery (offer retry or return to intake)
    - Each error boundary logs error context (route, user ID, timestamp) and presents recovery action
    - _Requirements: 14.2, 12.3_

  - [x] 23.2 Implement client-side error handling for intake form
    - Handle empty payload: prevent submission, highlight editor border red, show inline validation message
    - Handle payload > 10,000 chars: disable submit, show character count in red, toast message
    - Handle no category selected: prevent submission, show inline validation
    - Handle network request failure: catch fetch error, display retry option, toast message
    - Handle Monaco editor load failure: fallback to plain `<textarea>` with warning banner
    - _Requirements: 6.4, 14.1, 14.2_

  - [x] 23.3 Implement Stripe webhook error handling
    - Handle unknown event types: return HTTP 200 (acknowledge), log info, no DB changes
    - Handle missing metadata (userId): return HTTP 400, log error, no DB changes
    - Handle database update failure: return HTTP 500, log error — Stripe will retry (up to 3 times)
    - _Requirements: 10.4, 10.5, 15.1_

  - [x] 23.4 Implement Supabase/database error handling
    - Handle profile not found after auth: return 401 (data inconsistency indication)
    - Handle diagnosis insert failure: return 500 without credit deduction, log with correlation ID
    - Handle credit update race condition: conditional update `WHERE credits_remaining > 0`
    - Handle RLS policy violation: return empty result set for unauthorized queries
    - _Requirements: 7.5, 13.2, 14.2_

  - [x] 23.5 Implement auth failure handling
    - Handle expired session: middleware redirects to `/auth` with `?redirect=` preserving intended destination
    - Handle Supabase Auth service unavailable: display error page with retry option
    - Handle OAuth callback failure: redirect to `/auth?error=oauth_failed` with user-friendly message
    - _Requirements: 1.3, 14.3_

- [x] 24. Pricing page
  - [x] 24.1 Implement pricing page
    - Create `src/app/pricing/page.tsx` showing Free/Community tier and Pro tier
    - List features with visual differentiation (checkmarks/crosses) between tiers
    - Wire Pro tier subscribe button to Stripe Checkout flow
    - _Requirements: 11.1, 11.2, 11.3_

- [x] 25. Final integration and wiring
  - [x] 25.1 Wire all navigation and loading states
    - Connect all navigation links and dropdowns in Navbar
    - Add skeleton loaders and telemetry scanning indicator during diagnosis processing
    - Ensure toast notifications fire on code copy, sample load, and diagnosis completion
    - _Requirements: 12.1, 12.3, 12.4_

  - [x] 25.2 End-to-end route verification
    - Verify all protected routes redirect unauthenticated users
    - Verify RLS policies enforce data isolation across users
    - Verify paywall correctly gates pro_solution content server-side
    - _Requirements: 1.3, 8.1, 8.2, 8.3, 8.4_

  - [x] 25.3 Write integration tests for critical flows
    - Test full diagnosis flow: submit → process → persist → retrieve
    - Test paywall enforcement: non-Pro user receives null pro_solution
    - Test credit decrement behavior across multiple diagnoses
    - _Requirements: 7.4, 7.5, 8.1, 8.2_

- [x] 26. Final checkpoint - All features complete
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Playgrounds are fully client-side with no backend API calls required
- The AI diagnosis API implements credit-safe fault tolerance: credits only decrement after successful LLM response and DB persistence
- All Pro content gating is enforced server-side via RLS policies and API response filtering
- Property tests use fast-check with Vitest — each property runs a minimum of 100 iterations with randomized inputs
- Property test files follow the naming convention `*.property.test.ts` for selective CI execution
- Error boundaries are layered: global → route group → component-level, each with specific recovery actions

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3", "2.1"] },
    { "id": 2, "tasks": ["2.2", "3.1", "3.2", "4.1", "4.2", "4.3", "4.4"] },
    { "id": 3, "tasks": ["3.3", "4.5", "5.1", "5.2", "5.3", "5.4", "5.5", "5.6", "7.1"] },
    { "id": 4, "tasks": ["7.2", "7.3", "12.1"] },
    { "id": 5, "tasks": ["8.1", "9.1", "10.1", "11.1"] },
    { "id": 6, "tasks": ["8.2", "9.2", "10.2", "14.1"] },
    { "id": 7, "tasks": ["14.2", "14.3", "15.2", "18.1"] },
    { "id": 8, "tasks": ["15.1", "15.3", "15.4"] },
    { "id": 9, "tasks": ["15.5", "16.1", "16.2", "16.3", "16.4", "16.5", "16.6", "16.7", "16.8", "17.1", "18.2"] },
    { "id": 10, "tasks": ["17.2", "17.3", "19.1"] },
    { "id": 11, "tasks": ["21.1", "21.2", "21.3", "23.1", "23.2"] },
    { "id": 12, "tasks": ["21.4", "22.1", "22.2", "23.3", "23.4", "23.5", "24.1"] },
    { "id": 13, "tasks": ["25.1", "25.2"] },
    { "id": 14, "tasks": ["25.3"] }
  ]
}
```

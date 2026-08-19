# Requirements Document

## Introduction

TelemetryLab is a modern, developer-centric, full-stack web application that combines an interactive visual learning playground for distributed observability concepts with an AI-powered observability issue triage engine. The application follows a freemium model where visual playgrounds are free and the AI triage engine provides a gated pro solution behind a subscription paywall. Built with Next.js 14/15 (App Router), TypeScript, Supabase, and Vercel AI SDK, it targets SREs, DevOps engineers, and platform teams who need to understand and troubleshoot observability pipelines.

## Glossary

- **Application**: The TelemetryLab Next.js web application
- **Playground**: An interactive visual simulation environment for exploring observability concepts without requiring real infrastructure
- **OTel_Pipeline_Visualizer**: The drag-and-drop canvas for building OpenTelemetry Collector pipeline configurations using React Flow
- **Cardinality_Simulator**: The interactive tool that calculates and visualizes metric cardinality explosion and associated cost impact
- **Trace_Waterfall_Explorer**: The Gantt-chart-style visualization of distributed trace spans across multiple services
- **SLO_Calculator**: The tool for computing error budgets, allowable downtime, and multi-window burn rate alerting thresholds
- **Triage_Engine**: The AI-powered diagnostic system that analyzes observability configurations, logs, and queries to produce structured remediation plans
- **Intake_Form**: The input interface where users select a diagnosis category and provide configuration payloads via a code editor
- **Diagnosis**: A structured AI-generated analysis containing a public preview and a gated pro solution
- **Public_Preview**: The free portion of a diagnosis containing root cause summary, impact level, topology nodes, and one immediate fix step
- **Pro_Solution**: The gated portion of a diagnosis containing full remediation steps, production-ready configuration, prevention rules, and rollback safeguards
- **Paywall**: The server-side enforcement mechanism that prevents non-subscribed users from accessing Pro_Solution content
- **Profile**: A user record in the profiles table containing subscription status, Stripe identifiers, and remaining free credits
- **Topology_Graph**: A React Flow visualization of system components with health status indicators derived from diagnosis topology nodes
- **Monaco_Editor**: The embedded code editor component supporting YAML, PromQL, and log syntax highlighting
- **Pipeline_Node**: A visual element in the OTel_Pipeline_Visualizer representing a Receiver, Processor, or Exporter component
- **Burn_Rate**: The rate at which an error budget is being consumed relative to its total allocation over a time window
- **Credits_Remaining**: The number of free AI diagnoses available to a non-subscribed user (default: 3)
- **Stripe_Webhook**: A server-side endpoint that receives subscription lifecycle events from Stripe to synchronize user payment status

## Requirements

### Requirement 1: User Authentication and Profile Management

**User Story:** As a developer, I want to sign in and maintain a profile, so that my diagnoses are saved and my subscription status is tracked.

#### Acceptance Criteria

1. WHEN a user signs up via Supabase Auth, THE Application SHALL create a corresponding row in the profiles table with `is_pro` set to false and `credits_remaining` set to 3.
2. WHEN an authenticated user accesses the Application, THE Application SHALL enforce Row Level Security so that each user can only read their own profile record.
3. WHEN an unauthenticated user accesses a protected route, THE Application SHALL redirect the user to the authentication page.
4. THE Application SHALL store `stripe_customer_id` and `stripe_subscription_id` on the Profile after successful Stripe subscription creation.

### Requirement 2: OpenTelemetry Pipeline Visualizer

**User Story:** As an SRE, I want to visually build OpenTelemetry Collector pipeline configurations with drag-and-drop, so that I can understand how receivers, processors, and exporters connect and identify misconfigurations.

#### Acceptance Criteria

1. THE OTel_Pipeline_Visualizer SHALL render three distinct node columns: Receivers (OTLP, Prometheus, Jaeger), Processors (Batch, Memory Limiter, Attributes/PII Redactor), and Exporters (Datadog, Prometheus, ClickHouse, CloudWatch).
2. WHEN a user drags a Pipeline_Node onto the canvas, THE OTel_Pipeline_Visualizer SHALL allow the user to connect nodes by drawing edges between them using React Flow interactions.
3. WHEN a user connects a Receiver node directly to an Exporter node without a Batch or Memory_Limiter Processor in between, THE OTel_Pipeline_Visualizer SHALL display a glowing yellow warning badge with an explanation that this configuration may drop spans during traffic spikes.
4. WHEN the node graph changes, THE OTel_Pipeline_Visualizer SHALL auto-generate a valid `otel-collector-config.yaml` reflecting the current visual node connections in real-time.
5. THE OTel_Pipeline_Visualizer SHALL allow the user to export the generated YAML configuration to clipboard.

### Requirement 3: Cardinality and Cost Explosion Simulator

**User Story:** As a platform engineer, I want to simulate metric cardinality explosion scenarios, so that I can understand how high-cardinality labels impact RAM usage and cloud billing.

#### Acceptance Criteria

1. THE Cardinality_Simulator SHALL provide interactive sliders for: Number of Microservices, Base Requests Per Second, and Dynamic Labels (user_id, order_id, region, status_code).
2. WHEN the user adjusts any slider or toggles a dynamic label, THE Cardinality_Simulator SHALL recalculate Total Active Series as the product of the cardinality of each active label multiplied by the number of microservices.
3. WHEN the Total Active Series value changes, THE Cardinality_Simulator SHALL render a Recharts line chart showing RAM usage (in MB/GB) scaling with active series count.
4. WHEN the Total Active Series value changes, THE Cardinality_Simulator SHALL render a Recharts line chart showing estimated cloud vendor bill ($/month) scaling exponentially as high-cardinality tags are toggled on.

### Requirement 4: Trace Waterfall Explorer

**User Story:** As a developer, I want to explore distributed traces visually as a waterfall timeline, so that I can understand service dependencies and identify latency bottlenecks.

#### Acceptance Criteria

1. THE Trace_Waterfall_Explorer SHALL render a multi-service distributed trace waterfall (Gantt chart) across four services: API Gateway, Auth Service, Payment Service, and Postgres DB.
2. WHEN the user clicks a span in the waterfall, THE Trace_Waterfall_Explorer SHALL display a metadata panel showing HTTP headers, span attributes, status codes, and error events for that span.
3. WHEN the user activates the "Simulate 504 Timeout" toggle, THE Trace_Waterfall_Explorer SHALL visually highlight the critical path and mark the downstream culprit span in red with a flashing indicator.
4. THE Trace_Waterfall_Explorer SHALL display timing markers along the horizontal axis representing elapsed time in milliseconds.

### Requirement 5: SLI/SLO and Error Budget Burn Rate Calculator

**User Story:** As an SRE, I want to calculate error budgets and visualize burn rate alerting thresholds, so that I can configure multi-window alerts that fire before SLO breaches.

#### Acceptance Criteria

1. THE SLO_Calculator SHALL provide sliders for SLO target (ranging from 99.0% to 99.99%) and Rolling Window (7 days, 30 days, 90 days).
2. WHEN the user adjusts the SLO target or Rolling Window, THE SLO_Calculator SHALL calculate and display the exact allowable downtime in minutes for the selected parameters.
3. WHEN the user adjusts the SLO target or Rolling Window, THE SLO_Calculator SHALL render a multi-window burn rate chart showing alerting thresholds (14.4x burn rate for 1-hour window and 2x burn rate for 6-hour window) using Recharts.

### Requirement 6: AI Triage Engine Intake Form

**User Story:** As a developer, I want to submit observability issues through a structured intake form, so that the AI engine can analyze my configuration and provide targeted diagnostics.

#### Acceptance Criteria

1. THE Intake_Form SHALL provide a category selector with four options: "OTel Pipeline Crash / Dropped Spans", "Cloud Telemetry Bill Spike", "High p99 Latency / Bottleneck", and "SLO Alert Noise".
2. THE Intake_Form SHALL provide four "Quick Load Sample" buttons that populate the Monaco_Editor with representative example payloads for each diagnostic category.
3. THE Intake_Form SHALL embed a Monaco_Editor with syntax highlighting supporting YAML, PromQL, and plain text log formats.
4. WHEN the user submits the Intake_Form, THE Triage_Engine SHALL validate that both a category is selected and a non-empty payload is provided in the editor.
5. IF the user has zero Credits_Remaining and is not a Pro subscriber, THEN THE Intake_Form SHALL display a message indicating credits are exhausted and present an upgrade prompt.

### Requirement 7: AI Diagnostic Processing and Schema Validation

**User Story:** As a developer, I want the AI engine to produce structured, validated diagnostic output, so that the results are consistent and actionable.

#### Acceptance Criteria

1. WHEN the Intake_Form is submitted with valid input, THE Triage_Engine SHALL call the LLM using the Vercel AI SDK `generateObject` function with the DiagnosisSchema Zod schema to produce a structured Diagnosis.
2. THE Triage_Engine SHALL validate all AI-generated output against the DiagnosisSchema, ensuring `public_preview` contains root_cause_summary, impact_level, estimated_waste_or_latency_impact, primary_fault_component, step_one_immediate_fix, and topology_nodes.
3. THE Triage_Engine SHALL validate that `pro_solution` contains full_remediation_steps (array of strings), production_ready_config, config_language, prevention_rule, and rollback_safeguard.
4. WHEN the Triage_Engine produces a valid Diagnosis, THE Application SHALL save the complete Diagnosis (both public_preview and pro_solution) to the diagnoses table in Supabase.
5. WHEN a non-Pro user triggers a diagnosis, THE Triage_Engine SHALL decrement the user's Credits_Remaining by 1.

### Requirement 8: Server-Side Paywall Enforcement

**User Story:** As a product owner, I want Pro solutions to be strictly gated on the server side, so that non-paying users cannot access premium remediation content through any client-side workaround.

#### Acceptance Criteria

1. WHEN a non-Pro user requests a Diagnosis result, THE Application SHALL return `pro_solution` as null in the API response payload.
2. WHEN a Pro user requests a Diagnosis result, THE Application SHALL return the complete Diagnosis including both `public_preview` and `pro_solution` in the API response payload.
3. THE Application SHALL determine Pro status by querying the `is_pro` field from the authenticated user's Profile record on the server side for every diagnosis response.
4. THE Application SHALL enforce diagnosis read access via Row Level Security so that any user can read the `public_preview` of any diagnosis, but only the owning user with Pro status can access the `pro_solution` content.

### Requirement 9: Split-View Diagnosis Results Page

**User Story:** As a developer, I want to view my diagnosis results in a clear split-view layout, so that I can see both the system topology and the remediation steps together.

#### Acceptance Criteria

1. THE Application SHALL render the diagnosis results page (`/diagnose/[id]`) with a left panel containing the Topology_Graph and a right panel containing remediation content.
2. WHEN rendering the Topology_Graph, THE Application SHALL display each topology node colored emerald for "healthy" status, amber for "warning" status, and flashing red for "critical" status.
3. THE Application SHALL display a summary banner on the right panel showing the `impact_level` badge and `estimated_waste_or_latency_impact` text.
4. THE Application SHALL render Step 1 (step_one_immediate_fix) as a fully readable card with code snippet formatting for all users.
5. WHILE a non-Pro user views the diagnosis, THE Application SHALL render Steps 2 through 5 as blurred preview cards with locked badge icons and a paywall CTA card offering upgrade to unlock the full remediation runbook.
6. WHILE a Pro user views the diagnosis, THE Application SHALL render all remediation steps clearly and display the `production_ready_config` in a syntax-highlighted code block with a one-click copy button.
7. WHEN the screen width is below the tablet breakpoint, THE Application SHALL stack the left and right panels vertically for mobile responsiveness.

### Requirement 10: Stripe Subscription and Webhook Integration

**User Story:** As a developer, I want to upgrade to a Pro subscription through Stripe, so that I can access full remediation content and unlimited diagnoses.

#### Acceptance Criteria

1. WHEN a user clicks an upgrade CTA, THE Application SHALL initiate a Stripe Checkout session for the Pro subscription plan.
2. WHEN Stripe sends a `checkout.session.completed` webhook event, THE Application SHALL update the user's Profile to set `is_pro` to true and store the `stripe_customer_id` and `stripe_subscription_id`.
3. WHEN Stripe sends a `customer.subscription.deleted` webhook event, THE Application SHALL update the user's Profile to set `is_pro` to false.
4. THE Application SHALL verify the Stripe webhook signature on every incoming webhook request to prevent spoofed events.
5. IF the webhook signature verification fails, THEN THE Application SHALL reject the request with HTTP 400 status and log the verification failure.

### Requirement 11: Pricing Page

**User Story:** As a visitor, I want to view a clear comparison of free and pro tiers, so that I can understand what I gain by subscribing.

#### Acceptance Criteria

1. THE Application SHALL display a pricing page at `/pricing` showing at minimum two tiers: a Free/Community tier and a Pro tier.
2. THE Application SHALL list the features included in each tier, with visual differentiation between included and excluded features.
3. WHEN a user clicks the Pro tier subscribe button, THE Application SHALL redirect the user to Stripe Checkout or display a checkout modal.

### Requirement 12: Navigation and Layout

**User Story:** As a user, I want consistent navigation and visual theming across the application, so that the experience feels cohesive and professional.

#### Acceptance Criteria

1. THE Application SHALL render a top navigation bar containing: a logo with a glowing telemetry icon, links to `/playground` (with dropdown listing all four playground tools), `/diagnose`, `/pricing`, and an authentication/GitHub button.
2. THE Application SHALL apply a dark-mode-first design theme using neutral-900/950 backgrounds, subtle borders (#27272a), monospace font accents, and high-contrast status colors (emerald, amber, rose).
3. WHEN a user copies code, loads a sample, or completes a diagnosis, THE Application SHALL display a toast notification using the sonner library providing clear feedback on the completed action.
4. WHILE the Triage_Engine is processing a diagnosis, THE Application SHALL display skeleton loaders and an animated telemetry scanning indicator to communicate loading state.

### Requirement 13: Diagnosis Data Persistence and Access

**User Story:** As a developer, I want my past diagnoses to be saved and accessible, so that I can reference previous troubleshooting sessions.

#### Acceptance Criteria

1. WHEN a Diagnosis is created, THE Application SHALL persist it in the diagnoses table with the authenticated user's ID, the selected category, the raw input payload, and the full generated output.
2. WHEN an authenticated user accesses their diagnosis history, THE Application SHALL return only diagnoses belonging to that user.
3. THE Application SHALL store the `category` field validated against the allowed values: 'otel_pipeline', 'cost_cardinality', 'latency_trace', 'slo_burn'.

### Requirement 14: Input Guardrails and LLM Fault Tolerance

**User Story:** As a platform owner, I want input payloads bounded and failed AI requests handled gracefully, so that API costs are controlled and users do not lose credits on failures.

#### Acceptance Criteria

1. THE Intake_Form SHALL enforce a client-side and server-side maximum character limit of 10,000 characters on the Monaco_Editor input.
2. IF the LLM call times out, fails schema validation, or returns an error, THEN THE Application SHALL display an error toast notification and SHALL NOT decrement the user's Credits_Remaining.
3. IF an unauthenticated user submits a diagnosis, THE Application SHALL require authentication via a modal before executing the AI diagnostic pipeline.

### Requirement 15: Subscription Lifecycle & Billing Management

**User Story:** As a subscriber, I want to manage my billing details and retain access through standard payment grace periods.

#### Acceptance Criteria

1. WHEN Stripe sends a `customer.subscription.updated` webhook event with status `past_due` or `unpaid`, THE Application SHALL update the Profile to set `is_pro` to false.
2. THE Application SHALL provide a "Manage Billing" link in the user settings / navigation dropdown that initiates a Stripe Billing Portal session for the customer.

### Requirement 16: Diagnosis History Dashboard

**User Story:** As an authenticated developer, I want a dedicated history view, so that I can review and reload past troubleshooting sessions.

#### Acceptance Criteria

1. THE Application SHALL render a history sidebar or list view at `/diagnose` showing the user's past 20 diagnoses sorted by creation date descending.
2. Each history item SHALL display the category, timestamp, impact level badge, and a direct link to `/diagnose/[id]`.

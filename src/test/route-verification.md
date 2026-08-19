# Route & Security Verification Summary

**Date:** Verified during task 25.2 execution  
**Requirements:** 1.3, 8.1, 8.2, 8.3, 8.4

---

## 1. Protected Route Middleware (Requirement 1.3)

**Status:** ✅ PASS (gap fixed)

**File:** `src/middleware.ts` → delegates to `src/proxy.ts`

**Verification:**

- `src/proxy.ts` contains the auth guard logic using `@supabase/ssr` `createServerClient`.
- **Route matcher** covers `/diagnose/:path*` and `/api/diagnose` via exported `config.matcher`.
- **Unauthenticated page requests** are redirected to `/auth` with a `?redirect=` query param preserving the intended destination.
- **Unauthenticated API requests** (`/api/*`) receive a `401 JSON` response (`{ error: "unauthenticated" }`).
- **Auth service unavailable** returns `503` for API routes or redirects to `/auth/error` for page routes.

**Gap fixed:** `proxy.ts` was not wired as Next.js middleware. Created `src/middleware.ts` that imports and re-exports the `proxy` function and `config` matcher so Next.js registers it as active middleware.

---

## 2. API Route Auth + Profile + Pro Check (Requirements 8.1, 8.2, 8.3)

**Status:** ✅ PASS

**File:** `src/app/api/diagnose/route.ts`

**Verification:**

- **Step 1 (Auth):** Calls `supabase.auth.getUser()` and returns `unauthenticated()` if no user.
- **Step 3 (Profile):** Fetches `profiles` row by `user.id`, checks `is_pro` and `credits_remaining`.
- **Step 3 (Credits):** Returns `creditsExhausted()` (403) if non-Pro user has 0 credits.
- **Step 7 (Paywall):** Response explicitly returns:
  ```typescript
  pro_solution: profile.is_pro ? diagnosisResult.pro_solution : null
  ```
  Non-Pro users never receive `pro_solution` content in the response payload.

---

## 3. Server-Side Paywall Enforcement (Requirements 8.1, 8.2, 8.3)

**Status:** ✅ PASS

**File:** `src/app/api/diagnose/route.ts` (line ~148)

**Verification:**

- Pro status is determined by querying the `is_pro` field from the authenticated user's profile on the server side (not from client headers or tokens).
- The `pro_solution` field is conditionally included based on `profile.is_pro`:
  - `is_pro === true` → full `pro_solution` returned
  - `is_pro === false` → `pro_solution: null` returned
- The full diagnosis (including `pro_solution`) is always stored in the database, but the API response filters it server-side.

---

## 4. RLS Policies Enforce Data Isolation (Requirement 8.4, 1.2)

**Status:** ✅ PASS

**File:** `supabase/migrations/001_initial_schema.sql`

**Verification:**

### Profiles Table
- `ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;`
- `"Users can read own profile"` → `USING (auth.uid() = id)` (SELECT)
- `"Users can update own profile"` → `USING (auth.uid() = id)` (UPDATE)
- No INSERT policy for profiles (handled by `SECURITY DEFINER` trigger on auth.users).

### Diagnoses Table
- `ALTER TABLE diagnoses ENABLE ROW LEVEL SECURITY;`
- `"Users can read own diagnoses"` → `USING (auth.uid() = user_id)` (SELECT)
- `"Users can insert own diagnoses"` → `WITH CHECK (auth.uid() = user_id)` (INSERT)
- No user can read or modify another user's diagnoses at the database level.

### Credit Decrement Safety
- `supabase/migrations/002_decrement_credit_rpc.sql` uses `SECURITY DEFINER` with a conditional `WHERE credits_remaining > 0` to prevent race conditions and negative balances.

---

## Summary

| Check | Status | Notes |
|-------|--------|-------|
| Middleware protects `/diagnose/:path*` | ✅ Fixed | Created `src/middleware.ts` wiring `proxy.ts` |
| Middleware protects `/api/diagnose` | ✅ Fixed | Same middleware matcher |
| Unauthenticated → redirect to `/auth` | ✅ | With `?redirect=` param |
| API returns 401 for unauthenticated | ✅ | JSON error response |
| API checks profile server-side | ✅ | Queries `profiles` table |
| API checks Pro status server-side | ✅ | `is_pro` field queried per request |
| `pro_solution: null` for non-Pro | ✅ | Conditional in response |
| RLS on profiles (own-row only) | ✅ | SELECT + UPDATE policies |
| RLS on diagnoses (own-row only) | ✅ | SELECT + INSERT policies |
| Credit decrement race-safe | ✅ | Conditional UPDATE in RPC |

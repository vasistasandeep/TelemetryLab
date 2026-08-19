import { describe, it, expect, vi } from "vitest";
import {
  generateCorrelationId,
  invalidInput,
  invalidWebhookSignature,
  unauthenticated,
  creditsExhausted,
  diagnosisFailed,
  internalError,
} from "./api-errors";

describe("api-errors", () => {
  describe("generateCorrelationId", () => {
    it("returns a string prefixed with err_", () => {
      const id = generateCorrelationId();
      expect(id).toMatch(/^err_/);
    });

    it("generates unique IDs on successive calls", () => {
      const id1 = generateCorrelationId();
      const id2 = generateCorrelationId();
      expect(id1).not.toBe(id2);
    });
  });

  describe("invalidInput (400)", () => {
    it("returns 400 status with invalid_input error code", async () => {
      const response = invalidInput("Category is required");
      const body = await response.json();

      expect(response.status).toBe(400);
      expect(body.error).toBe("invalid_input");
      expect(body.message).toBe("Category is required");
    });

    it("does not include a correlation ID", async () => {
      const response = invalidInput("Payload too long");
      const body = await response.json();

      expect(body.correlationId).toBeUndefined();
    });
  });

  describe("invalidWebhookSignature (400)", () => {
    it("returns 400 status with invalid_webhook_signature error code", async () => {
      const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const response = invalidWebhookSignature();
      const body = await response.json();

      expect(response.status).toBe(400);
      expect(body.error).toBe("invalid_webhook_signature");
      expect(body.message).toBe("Webhook signature verification failed");
      consoleSpy.mockRestore();
    });

    it("logs the error with context", () => {
      const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      invalidWebhookSignature({ ip: "1.2.3.4" });

      expect(consoleSpy).toHaveBeenCalledWith(
        "[api-error] invalid_webhook_signature",
        expect.objectContaining({
          error: "invalid_webhook_signature",
          ip: "1.2.3.4",
        })
      );
      consoleSpy.mockRestore();
    });
  });

  describe("unauthenticated (401)", () => {
    it("returns 401 status with unauthenticated error code", async () => {
      const response = unauthenticated();
      const body = await response.json();

      expect(response.status).toBe(401);
      expect(body.error).toBe("unauthenticated");
      expect(body.message).toBe("Authentication required");
    });

    it("allows a custom message", async () => {
      const response = unauthenticated("Session expired");
      const body = await response.json();

      expect(body.message).toBe("Session expired");
    });
  });

  describe("creditsExhausted (403)", () => {
    it("returns 403 status with credits_exhausted error code", async () => {
      const response = creditsExhausted();
      const body = await response.json();

      expect(response.status).toBe(403);
      expect(body.error).toBe("credits_exhausted");
      expect(body.message).toContain("No credits remaining");
    });
  });

  describe("diagnosisFailed (500)", () => {
    it("returns 500 status with diagnosis_failed error code and correlation ID", async () => {
      const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const response = diagnosisFailed("AI service timed out");
      const body = await response.json();

      expect(response.status).toBe(500);
      expect(body.error).toBe("diagnosis_failed");
      expect(body.message).toBe("AI service timed out");
      expect(body.correlationId).toMatch(/^err_/);
      consoleSpy.mockRestore();
    });

    it("logs structured error context", () => {
      const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      diagnosisFailed("Schema validation failed", { userId: "u123", category: "otel_pipeline" });

      expect(consoleSpy).toHaveBeenCalledWith(
        "[api-error] diagnosis_failed",
        expect.objectContaining({
          error: "diagnosis_failed",
          message: "Schema validation failed",
          userId: "u123",
          category: "otel_pipeline",
          correlationId: expect.stringMatching(/^err_/),
        })
      );
      consoleSpy.mockRestore();
    });
  });

  describe("internalError (500)", () => {
    it("returns 500 status with internal_error error code and correlation ID", async () => {
      const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const response = internalError();
      const body = await response.json();

      expect(response.status).toBe(500);
      expect(body.error).toBe("internal_error");
      expect(body.message).toBe("An unexpected error occurred");
      expect(body.correlationId).toMatch(/^err_/);
      consoleSpy.mockRestore();
    });

    it("accepts a custom message and context", async () => {
      const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const response = internalError("Database write failed", { table: "diagnoses" });
      const body = await response.json();

      expect(body.message).toBe("Database write failed");
      expect(body.correlationId).toMatch(/^err_/);

      expect(consoleSpy).toHaveBeenCalledWith(
        "[api-error] internal_error",
        expect.objectContaining({
          error: "internal_error",
          message: "Database write failed",
          table: "diagnoses",
          correlationId: expect.stringMatching(/^err_/),
        })
      );
      consoleSpy.mockRestore();
    });
  });
});

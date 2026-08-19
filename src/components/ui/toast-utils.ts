import { toast } from "sonner";

/**
 * Utility wrapper functions around sonner's toast for consistent
 * notification styling across TelemetryLab.
 *
 * These utilities ensure all toast messages have a uniform appearance
 * and predictable behavior aligned with the dark theme.
 */

/** Display a success toast when code is copied to clipboard. */
export function toastCodeCopied() {
  toast.success("Copied to clipboard", {
    description: "Code snippet ready to paste.",
    duration: 2000,
  });
}

/** Display a success toast when a sample payload is loaded into the editor. */
export function toastSampleLoaded(category?: string) {
  toast.success("Sample loaded", {
    description: category
      ? `Loaded "${category}" sample into the editor.`
      : "Sample payload loaded into the editor.",
    duration: 2500,
  });
}

/** Display a success toast when AI diagnosis completes successfully. */
export function toastDiagnosisComplete() {
  toast.success("Diagnosis complete", {
    description: "Your telemetry analysis is ready to view.",
    duration: 3000,
  });
}

/** Display an error toast when a diagnosis request fails. */
export function toastDiagnosisFailed(message?: string) {
  toast.error("Diagnosis failed", {
    description: message ?? "AI service encountered an error. No credits were deducted.",
    duration: 4000,
  });
}

/** Display an error toast for network failures. */
export function toastNetworkError() {
  toast.error("Network error", {
    description: "Please check your connection and try again.",
    duration: 4000,
  });
}

/** Display an info toast when credits are exhausted. */
export function toastCreditsExhausted() {
  toast.info("Credits exhausted", {
    description: "Upgrade to Pro for unlimited diagnoses.",
    duration: 4000,
  });
}

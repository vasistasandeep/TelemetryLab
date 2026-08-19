import { toast } from "sonner";

/**
 * Toast utility wrappers for common TelemetryLab actions.
 * Uses sonner's toast() with preset messages and consistent styling.
 */

/** Display toast when code is copied to clipboard */
export function toastCodeCopied() {
  toast.success("Code copied to clipboard");
}

/** Display toast when a sample payload is loaded into the editor */
export function toastSampleLoaded(name: string) {
  toast.success(`Sample '${name}' loaded`);
}

/** Display toast when AI diagnosis processing completes */
export function toastDiagnosisComplete() {
  toast.success("Diagnosis complete");
}

/** Display error toast with a custom message */
export function toastError(message: string) {
  toast.error(message);
}

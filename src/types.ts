// Public types for the SnapMatte SDK.

/**
 * Quality model for a cutout. Everyday models cost 1 credit; the high-detail
 * models (`premium`, `high-res`) cost 2. Omit to use the account default
 * (`standard`).
 *
 * - `fast`     quickest, good for bulk and previews (1 credit)
 * - `standard` the default all-rounder (1 credit)
 * - `portrait` tuned for people (1 credit)
 * - `product`  crisp edges on solid objects (1 credit)
 * - `premium`  best on hair, fur and soft edges (2 credits)
 * - `high-res` extra detail on large images (2 credits)
 */
export type Model =
  | "fast"
  | "standard"
  | "portrait"
  | "product"
  | "premium"
  | "high-res";

/** An image you can pass to removeBackground. */
export type ImageSource =
  | Uint8Array
  | ArrayBuffer
  | Blob
  | { url: string }
  | { base64: string };

export interface SnapMatteOptions {
  /** Your API key, e.g. `sm_live_...`. Falls back to `SNAPMATTE_API_KEY`. */
  apiKey?: string;
  /** Base URL of the API. Defaults to `https://api.snapmatte.com`. */
  baseUrl?: string;
  /** Per-request timeout in milliseconds. Defaults to 60000. */
  timeout?: number;
  /** Max automatic retries on transient failures. Defaults to 2. */
  maxRetries?: number;
  /** Supply a custom fetch (for testing or non-standard runtimes). */
  fetch?: typeof fetch;
}

export interface RemoveBackgroundParams {
  /** The image: bytes, a Blob, `{ url }`, or `{ base64 }`. */
  image: ImageSource;
  /** Quality model. Omit for the account default. */
  model?: Model;
  /** Override the per-request timeout in milliseconds. */
  timeout?: number;
  /** Override the max retries for this call. */
  maxRetries?: number;
  /** An AbortSignal to cancel the request. */
  signal?: AbortSignal;
}

export interface RemoveBackgroundResult {
  /** The transparent PNG bytes. */
  image: Uint8Array;
  /** The content type of the result, always `image/png`. */
  contentType: string;
  /** The model that ran, as reported by the API. */
  model: string | null;
  /** Credits charged for this call. */
  creditsCharged: number | null;
}

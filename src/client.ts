import {
  ConnectionError,
  errorForStatus,
  SnapMatteError,
} from "./errors.js";
import { backoffDelay, sleep } from "./retry.js";
import type {
  ImageSource,
  Model,
  RemoveBackgroundParams,
  RemoveBackgroundResult,
  SnapMatteOptions,
} from "./types.js";

const DEFAULT_BASE_URL = "https://api.snapmatte.com";
const DEFAULT_TIMEOUT = 60_000;
const DEFAULT_MAX_RETRIES = 2;

// SDK model name -> value the API accepts on the `model` param.
const MODEL_PARAM: Record<Model, string> = {
  fast: "fast",
  standard: "standard",
  portrait: "portrait",
  product: "product",
  premium: "premium",
  "high-res": "hires",
};

export class SnapMatte {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly timeout: number;
  private readonly maxRetries: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: SnapMatteOptions | string = {}) {
    const opts = typeof options === "string" ? { apiKey: options } : options;
    const apiKey =
      opts.apiKey ??
      (typeof process !== "undefined" ? process.env?.SNAPMATTE_API_KEY : undefined);
    if (!apiKey) {
      throw new SnapMatteError(
        "No API key. Pass { apiKey } or set SNAPMATTE_API_KEY.",
        0,
        false,
      );
    }
    this.apiKey = apiKey;
    this.baseUrl = (opts.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
    this.timeout = opts.timeout ?? DEFAULT_TIMEOUT;
    this.maxRetries = opts.maxRetries ?? DEFAULT_MAX_RETRIES;
    const f = opts.fetch ?? globalThis.fetch;
    if (!f) {
      throw new SnapMatteError(
        "No fetch available. Use Node 18+ or pass a custom fetch.",
        0,
        false,
      );
    }
    this.fetchImpl = f;
  }

  /**
   * Remove the background from an image and return a transparent PNG.
   * Retries transient failures automatically with exponential backoff.
   */
  async removeBackground(
    params: RemoveBackgroundParams,
  ): Promise<RemoveBackgroundResult> {
    const maxRetries = params.maxRetries ?? this.maxRetries;
    let lastError: SnapMatteError | undefined;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await this.request(params);
      } catch (err) {
        const e =
          err instanceof SnapMatteError
            ? err
            : new ConnectionError((err as Error)?.message ?? "Request failed");
        lastError = e;
        if (!e.retryable || attempt === maxRetries) throw e;
        await sleep(backoffDelay(attempt), params.signal);
      }
    }
    // Unreachable, but keeps the type checker happy.
    throw lastError ?? new ConnectionError("Request failed");
  }

  private async request(
    params: RemoveBackgroundParams,
  ): Promise<RemoveBackgroundResult> {
    const { body, contentType } = await buildBody(params.image);
    const query = params.model ? `?model=${MODEL_PARAM[params.model]}` : "";
    const url = `${this.baseUrl}/v1/removebg${query}`;

    const headers: Record<string, string> = { "X-Api-Key": this.apiKey };
    if (contentType) headers["Content-Type"] = contentType;

    const controller = new AbortController();
    const timeout = params.timeout ?? this.timeout;
    const timer = setTimeout(() => controller.abort(new ConnectionError("Request timed out")), timeout);
    const onAbort = () => controller.abort(params.signal?.reason);
    params.signal?.addEventListener("abort", onAbort, { once: true });

    let res: Response;
    try {
      res = await this.fetchImpl(url, {
        method: "POST",
        headers,
        body,
        signal: controller.signal,
      });
    } catch (err) {
      if (params.signal?.aborted) throw params.signal.reason;
      const reason = (controller.signal.reason as Error) ?? err;
      if (reason instanceof SnapMatteError) throw reason;
      throw new ConnectionError((reason as Error)?.message ?? "Network error");
    } finally {
      clearTimeout(timer);
      params.signal?.removeEventListener("abort", onAbort);
    }

    if (!res.ok) {
      throw errorForStatus(res.status, await readErrorMessage(res));
    }

    const buf = new Uint8Array(await res.arrayBuffer());
    const charged = res.headers.get("X-Credits-Charged");
    return {
      image: buf,
      contentType: res.headers.get("Content-Type") ?? "image/png",
      model: res.headers.get("X-Model-Tier"),
      creditsCharged: charged != null ? Number(charged) : null,
    };
  }
}

async function readErrorMessage(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { errors?: { title?: string }[] };
    const title = data.errors?.[0]?.title;
    if (title) return title;
  } catch {
    // fall through to a generic message
  }
  return `Request failed with status ${res.status}`;
}

async function buildBody(
  image: ImageSource,
): Promise<{ body: BodyInit; contentType?: string }> {
  // { base64 } goes as JSON; everything else as multipart form data.
  if (isPlainObject(image) && "base64" in image) {
    return {
      body: JSON.stringify({ image_file_b64: image.base64 }),
      contentType: "application/json",
    };
  }

  const form = new FormData();
  if (isPlainObject(image) && "url" in image) {
    form.append("image_url", image.url);
  } else {
    form.append("image_file", toBlob(image));
  }
  // Let fetch set the multipart boundary; do not set Content-Type here.
  return { body: form };
}

function toBlob(image: Uint8Array | ArrayBuffer | Blob): Blob {
  if (image instanceof Blob) return image;
  const view = image instanceof Uint8Array ? image : new Uint8Array(image);
  return new Blob([view as BlobPart]);
}

function isPlainObject(
  v: ImageSource,
): v is { url: string } | { base64: string } {
  return (
    typeof v === "object" &&
    v !== null &&
    !(v instanceof Uint8Array) &&
    !(v instanceof ArrayBuffer) &&
    !(v instanceof Blob)
  );
}

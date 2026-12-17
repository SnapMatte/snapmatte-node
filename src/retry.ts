// Exponential backoff with full jitter for transient failures.

export function backoffDelay(attempt: number): number {
  // attempt is 0-based: 0.5s, 1s, 2s ... capped at 8s, with jitter.
  const base = Math.min(8000, 500 * 2 ** attempt);
  return Math.round(base / 2 + Math.random() * (base / 2));
}

export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

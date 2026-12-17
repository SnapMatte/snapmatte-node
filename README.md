# @snapmatte/sdk

Official Node client for the [SnapMatte](https://snapmatte.com) background-removal API. A drop-in replacement for remove.bg: same request shape, so your existing code works after you change the host and the key.

- Remove backgrounds in one call, get a transparent PNG back
- Built-in retries with backoff on transient failures
- Typed errors (out of credits, bad key, rate limited)
- Works in Node 18+ and modern runtimes
- Ships a `snapmatte` CLI with a one-shot `removebg` and a `migrate` command

## Install

```bash
npm install @snapmatte/sdk
```

## Quickstart

```ts
import { readFile, writeFile } from "node:fs/promises";
import { SnapMatte } from "@snapmatte/sdk";

const client = new SnapMatte({ apiKey: process.env.SNAPMATTE_API_KEY });

const result = await client.removeBackground({
  image: await readFile("photo.jpg"),
});

await writeFile("photo-nobg.png", result.image);
```

`image` accepts raw bytes (`Uint8Array` or `ArrayBuffer`), a `Blob`, a hosted image as `{ url }`, or a base64 string as `{ base64 }`.

## Choosing a model

Omit `model` for the default (`standard`). Everyday models cost 1 credit; the high-detail ones cost 2.

| Model | Best for | Credits |
| --- | --- | --- |
| `fast` | bulk jobs and previews | 1 |
| `standard` | the all-rounder (default) | 1 |
| `portrait` | people | 1 |
| `product` | solid objects with crisp edges | 1 |
| `premium` | hair, fur and soft edges | 2 |
| `high-res` | extra detail on large images | 2 |

```ts
await client.removeBackground({ image, model: "premium" });
```

## Handling errors

Every failure throws a subclass of `SnapMatteError`, so you can branch on the type.

```ts
import {
  SnapMatte,
  InsufficientCreditsError,
  RateLimitError,
} from "@snapmatte/sdk";

try {
  const { image } = await client.removeBackground({ image: bytes });
} catch (err) {
  if (err instanceof InsufficientCreditsError) {
    // top up at https://snapmatte.com/dashboard/billing
  } else if (err instanceof RateLimitError) {
    // already retried; back off further on your side
  } else {
    throw err;
  }
}
```

Error types: `AuthenticationError` (401/403), `InsufficientCreditsError` (402), `BadRequestError` (400), `RateLimitError` (429), `ServerError` (5xx), `ConnectionError` (network or timeout). Each carries `status` and `retryable`.

## Configuration

```ts
new SnapMatte({
  apiKey: "sm_live_...",              // or set SNAPMATTE_API_KEY
  baseUrl: "https://api.snapmatte.com", // default
  timeout: 60000,                      // ms, per request
  maxRetries: 2,                       // transient failures only
});
```

## CLI

The package installs a `snapmatte` command.

```bash
# Remove the background from one image
npx snapmatte removebg photo.jpg -o out.png -m premium

# Move an existing remove.bg codebase over (dry run, then apply)
npx snapmatte migrate ./src
npx snapmatte migrate ./src --write
```

`migrate` finds `api.remove.bg` in your code and rewrites the host to `api.snapmatte.com`. The rest of the URL is unchanged: SnapMatte serves both `/v1.0/removebg` (remove.bg's path) and the shorter `/v1/removebg`. After rewriting, swap your remove.bg key for a SnapMatte key.

Set the key once:

```bash
export SNAPMATTE_API_KEY=sm_live_...
```

## Migrating from remove.bg

1. Get a key in the [dashboard](https://snapmatte.com/dashboard).
2. Change the host from `api.remove.bg` to `api.snapmatte.com`. Keep the rest of the URL.
3. Use your SnapMatte key with the same `X-Api-Key` header.

That is the whole change. The request and response shapes match.

## License

MIT

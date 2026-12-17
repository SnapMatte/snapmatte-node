import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SnapMatte,
  InsufficientCreditsError,
  AuthenticationError,
} from "../dist/index.js";

function stubFetch(handler) {
  return async (url, init) => handler(url, init);
}

test("sends key + model and returns the PNG bytes", async () => {
  let seenUrl, seenKey;
  const png = new Uint8Array([137, 80, 78, 71]);
  const client = new SnapMatte({
    apiKey: "sm_test_abc",
    fetch: stubFetch((url, init) => {
      seenUrl = url;
      seenKey = init.headers["X-Api-Key"];
      return new Response(png, {
        status: 200,
        headers: {
          "Content-Type": "image/png",
          "X-Model-Tier": "premium",
          "X-Credits-Charged": "2",
        },
      });
    }),
  });

  const result = await client.removeBackground({
    image: new Uint8Array([1, 2, 3]),
    model: "premium",
  });

  assert.equal(seenKey, "sm_test_abc");
  assert.match(seenUrl, /\/v1\/removebg\?model=premium$/);
  assert.deepEqual(result.image, png);
  assert.equal(result.creditsCharged, 2);
  assert.equal(result.model, "premium");
});

test("maps 402 to InsufficientCreditsError", async () => {
  const client = new SnapMatte({
    apiKey: "sm_test_abc",
    maxRetries: 0,
    fetch: stubFetch(
      () =>
        new Response(JSON.stringify({ errors: [{ title: "Out of credits." }] }), {
          status: 402,
        }),
    ),
  });
  await assert.rejects(
    () => client.removeBackground({ image: new Uint8Array([1]) }),
    (err) => err instanceof InsufficientCreditsError && err.status === 402,
  );
});

test("maps 403 to AuthenticationError and does not retry", async () => {
  let calls = 0;
  const client = new SnapMatte({
    apiKey: "bad",
    fetch: stubFetch(() => {
      calls++;
      return new Response(JSON.stringify({ errors: [{ title: "Invalid API key." }] }), {
        status: 403,
      });
    }),
  });
  await assert.rejects(
    () => client.removeBackground({ image: new Uint8Array([1]) }),
    (err) => err instanceof AuthenticationError,
  );
  assert.equal(calls, 1);
});

test("retries a 500 then succeeds", async () => {
  let calls = 0;
  const png = new Uint8Array([137]);
  const client = new SnapMatte({
    apiKey: "sm_test_abc",
    fetch: stubFetch(() => {
      calls++;
      if (calls === 1) return new Response("boom", { status: 500 });
      return new Response(png, { status: 200, headers: { "Content-Type": "image/png" } });
    }),
  });
  const result = await client.removeBackground({ image: new Uint8Array([1]) });
  assert.equal(calls, 2);
  assert.deepEqual(result.image, png);
});

test("throws without an API key", () => {
  assert.throws(() => new SnapMatte({ fetch: stubFetch(() => new Response()) }));
});

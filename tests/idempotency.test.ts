import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  hashToolArgs,
  resetIdempotencyStoreForTests,
  runWithIdempotency,
} from "../src/idempotency";

beforeEach(() => {
  resetIdempotencyStoreForTests();
});

afterEach(() => {
  resetIdempotencyStoreForTests();
});

describe("hashToolArgs", () => {
  test("ignores idempotencyKey and key order", () => {
    const left = hashToolArgs({
      b: 2,
      a: 1,
      idempotencyKey: "one",
    });
    const right = hashToolArgs({
      a: 1,
      b: 2,
      idempotencyKey: "two",
    });
    expect(left).toBe(right);
  });
});

describe("runWithIdempotency", () => {
  test("replays the first successful result for the same key and args", async () => {
    let calls = 0;
    const run = async () => {
      calls += 1;
      return {
        content: [{ type: "text", text: `sent-${calls}` }],
      };
    };

    const first = await runWithIdempotency(
      "sendgrid_send_email_advanced",
      { request: { subject: "Hi" }, idempotencyKey: "k1" },
      run,
    );
    const second = await runWithIdempotency(
      "sendgrid_send_email_advanced",
      { request: { subject: "Hi" }, idempotencyKey: "k1" },
      run,
    );

    expect(calls).toBe(1);
    expect(second).toEqual(first);
  });

  test("does not collapse keyless duplicate calls", async () => {
    let calls = 0;
    const run = async () => {
      calls += 1;
      return { content: [{ type: "text", text: `sent-${calls}` }] };
    };

    await runWithIdempotency(
      "sendgrid_send_email_advanced",
      { request: { subject: "Hi" } },
      run,
    );
    await runWithIdempotency(
      "sendgrid_send_email_advanced",
      { request: { subject: "Hi" } },
      run,
    );
    expect(calls).toBe(2);
  });

  test("rejects the same key with different arguments", async () => {
    await runWithIdempotency(
      "sendgrid_create_alert",
      { type: "usage_limit", idempotencyKey: "alert-1" },
      async () => ({ content: [{ type: "text", text: "created" }] }),
    );

    const conflict = (await runWithIdempotency(
      "sendgrid_create_alert",
      { type: "stats_notification", idempotencyKey: "alert-1" },
      async () => ({ content: [{ type: "text", text: "should-not-run" }] }),
    )) as { isError?: boolean; content: Array<{ text: string }> };

    expect(conflict.isError).toBe(true);
    expect(conflict.content[0]?.text).toContain("idempotency_key_conflict");
  });

  test("does not cache error results", async () => {
    let calls = 0;
    const run = async () => {
      calls += 1;
      return {
        isError: true,
        content: [{ type: "text", text: `fail-${calls}` }],
      };
    };

    await runWithIdempotency(
      "sendgrid_send_with_preflight",
      { idempotencyKey: "retry-error" },
      run,
    );
    const second = (await runWithIdempotency(
      "sendgrid_send_with_preflight",
      { idempotencyKey: "retry-error" },
      run,
    )) as { content: Array<{ text: string }> };

    expect(calls).toBe(2);
    expect(second.content[0]?.text).toBe("fail-2");
  });

  test("coalesces concurrent calls with the same key", async () => {
    let calls = 0;
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    const run = async () => {
      calls += 1;
      await gate;
      return { content: [{ type: "text", text: "once" }] };
    };

    const first = runWithIdempotency(
      "sendgrid_send_email_advanced",
      { idempotencyKey: "concurrent" },
      run,
    );
    const second = runWithIdempotency(
      "sendgrid_send_email_advanced",
      { idempotencyKey: "concurrent" },
      run,
    );
    release?.();
    const [left, right] = await Promise.all([first, second]);
    expect(calls).toBe(1);
    expect(left).toEqual(right);
  });
});

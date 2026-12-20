import { mkdir, rename } from "node:fs/promises";
import { join } from "node:path";
import { logWarn } from "./logger";
import { onBehalfOfFromArgs, resolveOnBehalfOfHeader } from "./tool_signal";

const KEY_TTL_MS = 72 * 60 * 60 * 1000;
const STORE_FILE = "idempotency.json";

export const IdempotencyKeySchemaDescribe =
  "Optional retry key for this mutating call. Reuse the same key and the same arguments to get the first result without repeating the SendGrid action. A different payload with the same key is rejected.";

type StoredResult = {
  content?: unknown;
  structuredContent?: unknown;
  isError?: boolean;
};

type StoreRecord = {
  argsHash: string;
  status: "in_progress" | "done" | "uncertain";
  result?: StoredResult;
  updatedAt: number;
};

type StoreFile = {
  records: Record<string, StoreRecord>;
};

const memory = new Map<string, StoreRecord>();
const inflight = new Map<string, Promise<unknown>>();
let loadPromise: Promise<void> | undefined;
let persistEnabled = true;
let persistChain = Promise.resolve();

function sha256Hex(value: string): string {
  return new Bun.CryptoHasher("sha256").update(value).digest("hex");
}

function homeDir(): string | undefined {
  return Bun.env["HOME"]?.trim() || Bun.env["USERPROFILE"]?.trim() || undefined;
}

function stateDir(): string | undefined {
  const override = Bun.env["SENDGRID_MCP_STATE_DIR"]?.trim();
  if (override) return override;
  const xdg = Bun.env["XDG_STATE_HOME"]?.trim();
  if (xdg) return join(xdg, "sendgrid-mcp");
  const home = homeDir();
  if (!home) return undefined;
  return join(home, ".local", "state", "sendgrid-mcp");
}

function storePath(): string | undefined {
  const dir = stateDir();
  return dir ? join(dir, STORE_FILE) : undefined;
}

function accountFingerprint(): string {
  const apiKey = Bun.env["SENDGRID_API_KEY"]?.trim() ?? "";
  return sha256Hex(apiKey);
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (!value || typeof value !== "object") return value;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, entry]) => entry !== undefined)
    .sort(([left], [right]) => left.localeCompare(right));
  const out: Record<string, unknown> = {};
  for (const [key, entry] of entries) out[key] = canonicalize(entry);
  return out;
}

export function hashToolArgs(args: unknown): string {
  const record: Record<string, unknown> =
    args && typeof args === "object" && !Array.isArray(args)
      ? { ...(args as Record<string, unknown>) }
      : { value: args };
  delete record["idempotencyKey"];
  return sha256Hex(JSON.stringify(canonicalize(record)));
}

export function idempotencyKeyFromArgs(args: unknown): string | undefined {
  if (!args || typeof args !== "object") return undefined;
  const value = (args as { idempotencyKey?: unknown }).idempotencyKey;
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function scopeKey(
  toolName: string,
  idempotencyKey: string,
  args: unknown,
): string {
  const onBehalfOf =
    resolveOnBehalfOfHeader(
      onBehalfOfFromArgs(args),
      Bun.env["SENDGRID_ON_BEHALF_OF"]?.trim() || undefined,
    ) ?? "";
  return sha256Hex(
    [accountFingerprint(), onBehalfOf, toolName, idempotencyKey].join("\0"),
  );
}

function prune(records: Record<string, StoreRecord>, now: number): void {
  for (const [key, record] of Object.entries(records)) {
    if (now - record.updatedAt > KEY_TTL_MS) delete records[key];
  }
}

async function loadStore(): Promise<void> {
  if (!persistEnabled) return;
  const path = storePath();
  if (!path) {
    persistEnabled = false;
    logWarn("Idempotency store has no home directory, using memory only.");
    return;
  }
  const file = Bun.file(path);
  if (!(await file.exists())) return;
  try {
    const parsed = (await file.json()) as StoreFile;
    const now = Date.now();
    for (const [key, record] of Object.entries(parsed.records ?? {})) {
      if (now - record.updatedAt > KEY_TTL_MS) continue;
      if (record.status === "in_progress") {
        memory.set(key, { ...record, status: "uncertain" });
      } else {
        memory.set(key, record);
      }
    }
  } catch (error) {
    persistEnabled = false;
    logWarn(
      `Idempotency store unreadable, using memory only: ${String(error)}`,
    );
  }
}

function ensureLoaded(): Promise<void> {
  loadPromise ??= loadStore();
  return loadPromise;
}

async function writeStore(): Promise<void> {
  if (!persistEnabled) return;
  const dir = stateDir();
  const path = storePath();
  if (!dir || !path) {
    persistEnabled = false;
    return;
  }
  try {
    await mkdir(dir, { recursive: true });
    const records: Record<string, StoreRecord> = {};
    const now = Date.now();
    for (const [key, record] of memory) {
      if (now - record.updatedAt <= KEY_TTL_MS) records[key] = record;
    }
    prune(records, now);
    const tmp = `${path}.${process.pid}.tmp`;
    await Bun.write(tmp, JSON.stringify({ records }, null, 2));
    await rename(tmp, path);
  } catch (error) {
    persistEnabled = false;
    logWarn(
      `Idempotency store write failed, using memory only: ${String(error)}`,
    );
  }
}

function persistStore(): Promise<void> {
  persistChain = persistChain.then(writeStore, writeStore);
  return persistChain;
}

function toolError(text: string): StoredResult {
  return {
    isError: true,
    content: [{ type: "text", text }],
  };
}

function asStoredResult(result: unknown): StoredResult | undefined {
  if (!result || typeof result !== "object") return undefined;
  return result as StoredResult;
}

export async function runWithIdempotency(
  toolName: string,
  args: unknown,
  run: () => Promise<unknown>,
): Promise<unknown> {
  const idempotencyKey = idempotencyKeyFromArgs(args);
  if (!idempotencyKey) return run();

  await ensureLoaded();
  const key = scopeKey(toolName, idempotencyKey, args);
  const argsHash = hashToolArgs(args);

  const pending = inflight.get(key);
  if (pending) {
    const first = await pending;
    const record = memory.get(key);
    if (record && record.argsHash !== argsHash) {
      return toolError(
        `idempotency_key_conflict: ${toolName} already used idempotencyKey with different arguments.`,
      );
    }
    return first;
  }

  const existing = memory.get(key);
  if (existing) {
    if (existing.argsHash !== argsHash) {
      return toolError(
        `idempotency_key_conflict: ${toolName} already used idempotencyKey with different arguments.`,
      );
    }
    if (existing.status === "done" && existing.result) {
      return existing.result;
    }
    if (existing.status === "in_progress") {
      return toolError(
        `idempotency_key_in_progress: ${toolName} is already running for this idempotencyKey.`,
      );
    }
    if (existing.status === "uncertain") {
      return toolError(
        `idempotency_key_uncertain: a previous ${toolName} call with this idempotencyKey did not finish cleanly. Check SendGrid (Email Logs / x-message-id) before retrying with a new key.`,
      );
    }
  }

  const pendingWork = Promise.withResolvers<unknown>();
  inflight.set(key, pendingWork.promise);
  memory.set(key, {
    argsHash,
    status: "in_progress",
    updatedAt: Date.now(),
  });

  void (async () => {
    try {
      await persistStore();
      const result = await run();
      const stored = asStoredResult(result);
      if (stored?.isError) {
        memory.delete(key);
        await persistStore();
        pendingWork.resolve(result);
        return;
      }
      memory.set(key, {
        argsHash,
        status: "done",
        result: stored ?? { content: result },
        updatedAt: Date.now(),
      });
      await persistStore();
      pendingWork.resolve(result);
    } catch (error) {
      memory.delete(key);
      await persistStore();
      pendingWork.reject(error);
    } finally {
      inflight.delete(key);
    }
  })();

  return pendingWork.promise;
}

export function resetIdempotencyStoreForTests(): void {
  memory.clear();
  inflight.clear();
  loadPromise = undefined;
  persistEnabled = false;
  persistChain = Promise.resolve();
}

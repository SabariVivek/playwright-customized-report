/**
 * Records every API call a test makes (`request.*` and `page.request.*`) as a test attachment, with
 * request and response headers and bodies already masked, for the automation dashboard to read.
 *
 * Imported once from playwright.config.ts, which Playwright also loads inside every worker. It wraps
 * `fetch` on the APIRequestContext prototype — `get`, `post`, `put`, ... all funnel through it.
 * No context is created here: a throwaway context made at import time races with the runner's own
 * tracing and breaks every test, so the prototype is patched when the first real context appears.
 */
import * as pw from "@playwright/test";
import { maskSecrets, maskUrl } from "./maskSecrets";

/** Content type the dashboard generator filters attachments on. */
export const API_CALL_CONTENT_TYPE = "application/x-api-call";

const PATCHED = "__apiCallCapture";
const MAX_BODY = 200 * 1024;
const TEXT_TYPES = /json|text|xml|html|javascript|x-www-form-urlencoded|graphql/i;

function currentTest(): pw.TestInfo | undefined {
  try {
    return pw.test.info();
  } catch {
    return undefined;
  }
}

function describeBody(value: unknown): unknown {
  if (value === null || value === undefined) return undefined;
  if (Buffer.isBuffer(value)) return `<binary ${value.length} bytes>`;
  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }
  return value;
}

function requestFrom(urlOrRequest: any, options: any) {
  const req =
    urlOrRequest && typeof urlOrRequest === "object" && typeof urlOrRequest.url === "function"
      ? urlOrRequest
      : undefined;
  const method = String(options.method ?? (req ? req.method() : "GET")).toUpperCase();
  let url: string = req ? req.url() : String(urlOrRequest);

  const params = options.params;
  if (params) {
    const query =
      params instanceof URLSearchParams
        ? params.toString()
        : Object.entries(params)
            .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
            .join("&");
    if (query) url += (url.includes("?") ? "&" : "?") + query;
  }

  const headers: Record<string, string> = { ...(req ? req.headers() : {}), ...(options.headers ?? {}) };
  const hasType = Object.keys(headers).some((h) => h.toLowerCase() === "content-type");
  let body: unknown;
  if (options.data !== undefined) {
    body = describeBody(options.data);
    if (!hasType && typeof options.data === "object" && !Buffer.isBuffer(options.data))
      headers["content-type"] = "application/json";
  } else if (options.form !== undefined) {
    body = options.form instanceof URLSearchParams ? Object.fromEntries(options.form) : options.form;
  } else if (options.multipart !== undefined) {
    body = "<multipart form data>";
  } else if (req) {
    body = describeBody(req.postData());
  }
  return { method, url, headers, body };
}

async function responseBody(res: any): Promise<unknown> {
  const type: string = res.headers()["content-type"] ?? "";
  if (type && !TEXT_TYPES.test(type)) return `<${type.split(";")[0]}>`;
  try {
    const buf: Buffer = await res.body();
    const text = buf.toString("utf8");
    if (!text) return undefined;
    if (buf.length > MAX_BODY) return `${text.slice(0, MAX_BODY)}\n… truncated (${buf.length} bytes)`;
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  } catch {
    return undefined;
  }
}

async function record(call: Record<string, unknown>): Promise<void> {
  const info = currentTest();
  if (!info) return;
  try {
    const url = maskUrl(String(call.url));
    await info.attach(`${call.method} ${url}`, {
      body: JSON.stringify(maskSecrets({ ...call, url })),
      contentType: API_CALL_CONTENT_TYPE,
    });
  } catch {
    // the test already finished — nothing to attach to
  }
}

function patchContext(ctx: any): void {
  let proto = Object.getPrototypeOf(ctx);
  while (proto && !Object.prototype.hasOwnProperty.call(proto, "fetch")) proto = Object.getPrototypeOf(proto);
  if (!proto || proto[PATCHED]) return;

  const original = proto.fetch;
  proto.fetch = async function patchedFetch(this: any, urlOrRequest: any, options: any = {}) {
    if (!currentTest()) return original.call(this, urlOrRequest, options);

    const started = Date.now();
    let req: ReturnType<typeof requestFrom> | undefined;
    try {
      req = requestFrom(urlOrRequest, options);
    } catch {
      // describing the request failed: still send it, just don't record it
    }

    let res: any;
    let failure: unknown;
    try {
      res = await original.call(this, urlOrRequest, options);
    } catch (err) {
      failure = err;
    }

    if (req) {
      const call: Record<string, unknown> = {
        method: req.method,
        url: res ? res.url() : req.url,
        duration: Date.now() - started,
        requestHeaders: req.headers,
        requestBody: req.body,
      };
      if (res) {
        call.status = res.status();
        call.responseHeaders = res.headers();
        call.responseBody = await responseBody(res);
      } else {
        call.responseBody = `Request failed: ${(failure instanceof Error ? failure.message : String(failure)).replace(/\u001b\[[0-9;]*m/g, "")}`;
      }
      await record(call);
    }

    if (failure) throw failure;
    return res;
  };
  proto[PATCHED] = true;
}

/** Wraps `obj[name]` (found on its prototype chain) so `after` sees each resolved return value. */
function wrapAsync(obj: any, name: string, after: (result: any) => void): void {
  let proto = obj;
  while (proto && !Object.prototype.hasOwnProperty.call(proto, name)) proto = Object.getPrototypeOf(proto);
  if (!proto || typeof proto[name] !== "function" || proto[name][PATCHED]) return;

  const original = proto[name];
  const wrapped = async function (this: any, ...args: any[]) {
    const result = await original.apply(this, args);
    try {
      after(result);
    } catch {
      // never break the caller
    }
    return result;
  };
  (wrapped as any)[PATCHED] = true;
  proto[name] = wrapped;
}

function install(): void {
  const { request, chromium, firefox, webkit } = pw as any;
  // the `request` fixture and manual contexts
  if (request && typeof request.newContext === "function") wrapAsync(request, "newContext", (ctx) => patchContext(ctx));

  // page.request / context.request
  const onBrowser = (browser: any) => {
    if (!browser || typeof browser.newContext !== "function") return;
    wrapAsync(browser, "newContext", (ctx) => ctx?.request && patchContext(ctx.request));
    for (const ctx of browser.contexts?.() ?? []) if (ctx?.request) patchContext(ctx.request);
  };
  for (const type of [chromium, firefox, webkit]) {
    if (!type) continue;
    wrapAsync(type, "launch", onBrowser);
    wrapAsync(type, "connect", onBrowser);
    wrapAsync(type, "connectOverCDP", onBrowser);
    wrapAsync(type, "launchPersistentContext", (ctx) => ctx?.request && patchContext(ctx.request));
  }
}

install();

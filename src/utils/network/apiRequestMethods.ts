import type { APIRequestContext, APIResponse } from "@playwright/test";
import { config } from "../../config/envConfig";

type Headers = Record<string, string>;

interface CallOptions {
  /** Headers for this call only; the scenario's bearer token already rides on the `request` context. */
  headers?: Headers;
  /** Query string parameters. */
  params?: Record<string, string | number | boolean>;
  /** Base URL override, for a second service. Defaults to config.apiBaseUrl. */
  baseUrl?: string;
  timeout?: number;
}

const url = (resourcePath: string, baseUrl = config.apiBaseUrl): string =>
  /^https?:\/\//.test(resourcePath) ? resourcePath : `${baseUrl.replace(/\/+$/, "")}${resourcePath}`;

/** Thin verbs over APIRequestContext. Every call is captured for the report by src/utils/reporting/apiCapture.ts. */
export class APIRequestMethods {
  get(request: APIRequestContext, resourcePath: string, options: CallOptions = {}): Promise<APIResponse> {
    const { baseUrl, ...rest } = options;
    return request.get(url(resourcePath, baseUrl), rest);
  }

  post(
    request: APIRequestContext,
    resourcePath: string,
    data: unknown,
    options: CallOptions = {},
  ): Promise<APIResponse> {
    const { baseUrl, ...rest } = options;
    return request.post(url(resourcePath, baseUrl), { ...rest, data });
  }

  put(
    request: APIRequestContext,
    resourcePath: string,
    data: unknown,
    options: CallOptions = {},
  ): Promise<APIResponse> {
    const { baseUrl, ...rest } = options;
    return request.put(url(resourcePath, baseUrl), { ...rest, data });
  }

  patch(
    request: APIRequestContext,
    resourcePath: string,
    data: unknown,
    options: CallOptions = {},
  ): Promise<APIResponse> {
    const { baseUrl, ...rest } = options;
    return request.patch(url(resourcePath, baseUrl), { ...rest, data });
  }

  delete(request: APIRequestContext, resourcePath: string, options: CallOptions = {}): Promise<APIResponse> {
    const { baseUrl, ...rest } = options;
    return request.delete(url(resourcePath, baseUrl), rest);
  }

  /** Multipart upload, e.g. a file field plus form fields. */
  postMultipart(
    request: APIRequestContext,
    resourcePath: string,
    multipart: Record<string, string | { name: string; mimeType: string; buffer: Buffer }>,
    options: CallOptions = {},
  ): Promise<APIResponse> {
    const { baseUrl, ...rest } = options;
    return request.post(url(resourcePath, baseUrl), { ...rest, multipart });
  }
}

export const apiRequestMethods = new APIRequestMethods();

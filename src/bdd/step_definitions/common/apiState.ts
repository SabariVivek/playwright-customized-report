import type { APIResponse } from "@playwright/test";

/** The scenario's last API exchange, shared by the API steps. Reset before every scenario. */
export const apiState = {
  response: null as APIResponse | null,
  responseBody: undefined as any,
  requestBody: undefined as unknown,
  requestBodyKey: null as string | null,
  durationMs: 0,
  calls: 0,

  reset(): void {
    this.response = null;
    this.responseBody = undefined;
    this.requestBody = undefined;
    this.requestBodyKey = null;
    this.durationMs = 0;
    this.calls = 0;
  },

  /** The last response, or a clear error when no step has sent a request yet. */
  last(): APIResponse {
    if (!this.response) throw new Error("No API request was sent yet — add a When step that sends one first.");
    return this.response;
  },
};

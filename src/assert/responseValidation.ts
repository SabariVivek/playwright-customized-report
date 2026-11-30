import { expect, type APIResponse } from "@playwright/test";

/** Names the call and its answer, so a failure reads "/posts answered 400 Bad Request". */
function answered(response: APIResponse): string {
  return `${new URL(response.url()).pathname} answered ${response.status()} ${response.statusText()}`.trim();
}

export function validateStatusCode(response: APIResponse, expectedStatusCode: number | string | number[]): void {
  if (Array.isArray(expectedStatusCode)) {
    expect(expectedStatusCode, answered(response)).toContain(response.status());
    return;
  }
  expect(response.status(), answered(response)).toBe(Number(expectedStatusCode));
}

export function validateStatusText(response: APIResponse, expectedStatusText: string): void {
  expect(response.statusText()).toBe(expectedStatusText);
}

export function validateHeader(response: APIResponse, headerName: string, expectedValue: string): void {
  expect(response.headers()[headerName.toLowerCase()]).toBe(expectedValue);
}

export function validateHeaderExists(response: APIResponse, headerName: string): void {
  expect(response.headers()[headerName.toLowerCase()]).toBeDefined();
}

function getCookie(response: APIResponse, cookieName: string): string | undefined {
  const setCookieHeaders = response.headersArray().filter((h) => h.name.toLowerCase() === "set-cookie");
  for (const { value } of setCookieHeaders) {
    const [name, cookieValue] = value.split(";")[0].split("=");
    if (name === cookieName) {
      return cookieValue;
    }
  }
  return undefined;
}

export function validateCookie(response: APIResponse, cookieName: string, expectedValue?: string): void {
  const cookieValue = getCookie(response, cookieName);
  if (expectedValue === undefined) {
    expect(cookieValue).toBeDefined();
    return;
  }
  expect(cookieValue).toBe(expectedValue);
}

export function validateResponseTime(durationMs: number, maxDurationMs: number): void {
  expect(durationMs).toBeLessThanOrEqual(maxDurationMs);
}

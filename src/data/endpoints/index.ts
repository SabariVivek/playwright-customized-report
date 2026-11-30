/** Endpoint keys the feature files name, mapped to paths under config.apiBaseUrl. */
export const POST_ENDPOINTS = {
  POSTS: "/posts",
  POST_BY_ID: "/posts/1",
  POST_NOT_FOUND: "/posts/99999",
  POST_COMMENTS: "/posts/1/comments",
} as const;

export const USER_ENDPOINTS = {
  USERS: "/users",
} as const;

/** Every endpoint key, flattened into one lookup for the shared API steps. */
export const API_ENDPOINTS: Record<string, string> = {
  ...POST_ENDPOINTS,
  ...USER_ENDPOINTS,
};

/** Resolves a feature file's endpoint key, or a literal path starting with "/". */
export function endpointFor(keyOrPath: string): string {
  if (keyOrPath.startsWith("/")) return keyOrPath;
  const path = API_ENDPOINTS[keyOrPath];
  if (!path) {
    throw new Error(`Unknown endpoint key "${keyOrPath}". Add it to src/data/endpoints/index.ts.`);
  }
  return path;
}

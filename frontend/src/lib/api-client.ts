import { env } from "./env";

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

type RequestOptions = Omit<RequestInit, "body"> & { body?: unknown };

const NO_REFRESH_PATHS = new Set(["/auth/login", "/auth/register", "/auth/refresh", "/auth/logout"]);

let refreshPromise: Promise<boolean> | null = null;
let hasSession = false;
let sessionExpiredNotified = false;

export const SESSION_EXPIRED_EVENT = "auth:session-expired";

export function markSessionActive() {
  hasSession = true;
  sessionExpiredNotified = false;
}

export function markSessionEnded() {
  hasSession = false;
  sessionExpiredNotified = false;
}

export function wasSessionExpired() {
  return sessionExpiredNotified;
}

function notifySessionExpired() {
  hasSession = false;
  if (sessionExpiredNotified || typeof window === "undefined") return;
  sessionExpiredNotified = true;
  window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
}

/** Only one refresh runs at a time. Parallel 401s share the same request. */
function refreshSession(): Promise<boolean> {
  refreshPromise ??= fetch(`${env.apiUrl}/auth/refresh`, { method: "POST", credentials: "include" })
    .then((response) => response.ok)
    .catch(() => false)
    .finally(() => {
      refreshPromise = null;
    });
  return refreshPromise;
}

async function send(path: string, options: RequestOptions): Promise<Response> {
  const { body, headers, ...rest } = options;
  const isForm = typeof FormData !== "undefined" && body instanceof FormData;

  try {
    return await fetch(`${env.apiUrl}${path}`, {
      ...rest,
      credentials: "include",
      headers: {
        // For FormData the browser sets the multipart Content-Type (with its boundary) itself.
        ...(body !== undefined && !isForm ? { "Content-Type": "application/json" } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR", "Unable to reach the server. Check your connection.");
  }
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  let response = await send(path, options);

  // Access token expired: refresh once, then retry the original request.
  if (response.status === 401 && !NO_REFRESH_PATHS.has(path)) {
    const refreshed = await refreshSession();
    if (refreshed) {
      response = await send(path, options);
    } else if (hasSession || path !== "/auth/me") {
      notifySessionExpired();
    }
  }

  let json: unknown = null;
  try {
    json = await response.json();
  } catch {
    // non-JSON response
  }

  const payload = json as
    | { success: true; data: T }
    | { success: false; error: { code: string; message: string; details?: unknown } }
    | null;

  if (!response.ok || !payload || payload.success === false) {
    const error = payload && payload.success === false ? payload.error : null;
    throw new ApiError(
      response.status,
      error?.code ?? "UNKNOWN_ERROR",
      error?.message ?? "Something went wrong",
      error?.details,
    );
  }

  if (path === "/auth/me" || path === "/auth/login" || path === "/auth/register") {
    markSessionActive();
  } else if (path === "/auth/logout") {
    markSessionEnded();
  }

  return payload.data;
}

export const api = {
  get: <T>(path: string, options?: RequestOptions) => request<T>(path, { ...options, method: "GET" }),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, { ...options, method: "POST", body }),
  put: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, { ...options, method: "PUT", body }),
  patch: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, { ...options, method: "PATCH", body }),
  delete: <T>(path: string, options?: RequestOptions) =>
    request<T>(path, { ...options, method: "DELETE" }),
};

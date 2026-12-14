// Authentication tokens are stored strictly in JS memory (never localStorage/sessionStorage)
// alongside HttpOnly cookies managed by the server.
let memoryToken = '';
let memoryCsrfToken = '';

export function setAuthMemory(token: string, csrfToken: string): void {
  if (token) memoryToken = token;
  memoryCsrfToken = csrfToken;
}

export function clearAuthMemory(): void {
  memoryToken = '';
  memoryCsrfToken = '';
}

export function getAuthHeaders(isFormData = false): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'SomaLinkSPA',
  };
  if (!isFormData) {
    headers['Content-Type'] = 'application/json';
  }
  if (memoryToken) {
    headers['Authorization'] = `Bearer ${memoryToken}`;
  }
  if (memoryCsrfToken) {
    headers['X-CSRF-Token'] = memoryCsrfToken;
  }
  return headers;
}

export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit & { isFormData?: boolean } = {}
): Promise<T> {
  const { isFormData = false, headers: customHeaders, ...rest } = options;
  const response = await fetch(path, {
    credentials: 'include',
    ...rest,
    headers: {
      ...getAuthHeaders(isFormData),
      ...(customHeaders as Record<string, string> | undefined),
    },
  });

  const text = await response.text();
  let data: unknown = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text };
  }

  if (!response.ok) {
    const errObj = data as { error?: string; offlineAvailable?: boolean };
    const err = new Error(errObj.error || `Request failed (${response.status})`) as Error & {
      status?: number;
      offlineAvailable?: boolean;
    };
    err.status = response.status;
    err.offlineAvailable = errObj.offlineAvailable;
    throw err;
  }

  return data as T;
}

export interface ApiErrorEnvelope {
  code: string;
  message: string;
  details?: unknown;
  request_id?: string;
}

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers ?? {});
  if (!headers.has("Content-Type") && !(init?.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`/api/v1${path}`, {
    ...init,
    headers,
    credentials: "include",
  });

  if (!res.ok) {
    let errBody: ApiErrorEnvelope | null = null;
    try {
      errBody = (await res.json()) as ApiErrorEnvelope;
    } catch {
      errBody = null;
    }
    throw new ApiError(
      res.status,
      errBody?.code ?? `HTTP_${res.status}`,
      errBody?.message ?? "Đã xảy ra lỗi khi kết nối máy chủ.",
      errBody?.details
    );
  }

  return (await res.json()) as T;
}

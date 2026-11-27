export type LocalizedApiMessageResolver =
  | string
  | ((params: Record<string, unknown>) => string);

type ApiErrorDetails = {
  code: string | null;
  params: Record<string, unknown>;
};

const asRecord = (value: unknown): Record<string, unknown> => {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
};

const asCode = (value: unknown): string | null => {
  return typeof value === "string" && value.trim() ? value.trim() : null;
};

export function getApiErrorDetails(payload: unknown): ApiErrorDetails {
  const response = asRecord(payload);
  const error = asRecord(response.error);
  const data = asRecord(response.data);
  const code =
    asCode(error.code) ??
    asCode(response.code) ??
    asCode(data.code) ??
    asCode(response.errorCode);
  const params = {
    ...asRecord(data.params),
    ...asRecord(response.params),
    ...asRecord(error.params),
  };

  return { code, params };
}

export function resolveLocalizedApiError(
  payload: unknown,
  fallback: string,
  messagesByCode: Readonly<Record<string, LocalizedApiMessageResolver>> = {},
): string {
  const { code, params } = getApiErrorDetails(payload);
  const resolver = code ? messagesByCode[code] : undefined;

  if (typeof resolver === "function") return resolver(params);
  if (typeof resolver === "string" && resolver.trim()) return resolver;

  // Raw server messages are intentionally not returned: the API may respond in
  // another language. Unknown codes always use the caller's localized fallback.
  return fallback;
}

export function withLocaleHeaders(
  locale: string,
  headers?: HeadersInit,
): Headers {
  const localizedHeaders = new Headers(headers);
  localizedHeaders.set("Accept-Language", locale);
  return localizedHeaders;
}

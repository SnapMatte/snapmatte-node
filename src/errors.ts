// Typed errors. The API returns a remove.bg-compatible body: { errors: [{ title }] }.

/** Base class for every error the SDK throws for a failed request. */
export class SnapMatteError extends Error {
  /** HTTP status code, or 0 for network/timeout errors. */
  readonly status: number;
  /** Whether retrying the same request might succeed. */
  readonly retryable: boolean;

  constructor(message: string, status: number, retryable: boolean) {
    super(message);
    this.name = "SnapMatteError";
    this.status = status;
    this.retryable = retryable;
  }
}

/** 401/403: the API key is missing or not valid. */
export class AuthenticationError extends SnapMatteError {
  constructor(message: string, status: number) {
    super(message, status, false);
    this.name = "AuthenticationError";
  }
}

/** 402: the account is out of credits. Top up to continue. */
export class InsufficientCreditsError extends SnapMatteError {
  constructor(message: string) {
    super(message, 402, false);
    this.name = "InsufficientCreditsError";
  }
}

/** 400: the request or image was rejected. */
export class BadRequestError extends SnapMatteError {
  constructor(message: string) {
    super(message, 400, false);
    this.name = "BadRequestError";
  }
}

/** 429: too many requests. Back off and retry. */
export class RateLimitError extends SnapMatteError {
  constructor(message: string) {
    super(message, 429, true);
    this.name = "RateLimitError";
  }
}

/** 5xx: the service failed to process the request. */
export class ServerError extends SnapMatteError {
  constructor(message: string, status: number) {
    super(message, status, true);
    this.name = "ServerError";
  }
}

/** A network failure or a timeout before any response arrived. */
export class ConnectionError extends SnapMatteError {
  constructor(message: string) {
    super(message, 0, true);
    this.name = "ConnectionError";
  }
}

/** Map an HTTP status + message to the right error type. */
export function errorForStatus(status: number, message: string): SnapMatteError {
  if (status === 401 || status === 403) return new AuthenticationError(message, status);
  if (status === 402) return new InsufficientCreditsError(message);
  if (status === 400) return new BadRequestError(message);
  if (status === 429) return new RateLimitError(message);
  if (status >= 500) return new ServerError(message, status);
  return new SnapMatteError(message, status, false);
}

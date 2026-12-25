export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.name = "AppError";
  }
}

export const Errors = {
  badRequest: (message: string, details?: unknown) => new AppError(400, "BAD_REQUEST", message, details),
  unauthorized: (message = "Authentication required") => new AppError(401, "UNAUTHORIZED", message),
  forbidden: (message = "You do not have permission to perform this action") =>
    new AppError(403, "FORBIDDEN", message),
  notFound: (message = "Resource not found") => new AppError(404, "NOT_FOUND", message),
  conflict: (message: string, details?: unknown) => new AppError(409, "CONFLICT", message, details),
  unprocessable: (message: string, code = "UNPROCESSABLE_ENTITY", details?: unknown) =>
    new AppError(422, code, message, details),
  tooManyRequests: (message = "Too many requests. Please slow down.") =>
    new AppError(429, "RATE_LIMITED", message),
  serviceUnavailable: (message: string, code = "SERVICE_UNAVAILABLE") =>
    new AppError(503, code, message),
};

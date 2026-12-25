import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { AppError } from "../utils/errors.js";
import { logger } from "../utils/logger.js";

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {}),
      },
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid request payload",
        details: err.flatten(),
      },
    });
    return;
  }

  const prismaErr = err as { code?: string };
  if (prismaErr?.code === "P2002") {
    res.status(409).json({
      error: {
        code: "CONFLICT",
        message: "A record with this unique identifier already exists",
      },
    });
    return;
  }
  if (prismaErr?.code === "P2025") {
    res.status(404).json({
      error: {
        code: "NOT_FOUND",
        message: "Requested record was not found",
      },
    });
    return;
  }

  logger.error({ err, path: req.path, method: req.method }, "Unhandled server error");
  res.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: "An unexpected internal error occurred",
    },
  });
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

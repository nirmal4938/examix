import type { ErrorRequestHandler } from "express";

export const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
  if (response.headersSent) {
    response.end();
    return;
  }
  const status =
    typeof (error as { status?: unknown }).status === "number"
      ? (error as { status: number }).status
      : 500;
  const isProduction = process.env.NODE_ENV === "production";
  response.status(status).json({
    error: {
      message: status >= 500 && isProduction ? "Internal server error" : error.message,
      ...(isProduction ? {} : { stack: error.stack })
    }
  });
};

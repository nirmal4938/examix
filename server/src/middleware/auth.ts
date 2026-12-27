import type { NextFunction, Request, Response } from "express";
import { verifyAccessToken } from "../utils/tokens";

export interface AuthRequest extends Request {
  auth?: { userId: string; email: string };
}

export function requireAuth(request: AuthRequest, response: Response, next: NextFunction): void {
  const authorization = request.headers.authorization;
  if (!authorization?.startsWith("Bearer ")) {
    response.status(401).json({ error: { message: "Authentication required" } });
    return;
  }
  try {
    const payload = verifyAccessToken(authorization.slice(7));
    request.auth = { userId: payload.sub, email: payload.email };
    next();
  } catch {
    response.status(401).json({ error: { message: "Invalid or expired access token" } });
  }
}

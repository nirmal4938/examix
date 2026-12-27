import { Router } from "express";
import type { Response } from "express";
import bcrypt from "bcryptjs";
import cookieParser from "cookie-parser";
import { z } from "zod";
import { User } from "../models";
import { createRefreshToken, hashToken, signAccessToken } from "../utils/tokens";

const credentialsSchema = z.object({
  email: z.email(),
  password: z.string().min(8).max(72)
});

const router = Router();
router.use(cookieParser());

function setRefreshCookie(response: Response, token: string) {
  response.cookie("examix_refresh", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/auth",
    maxAge: 30 * 24 * 60 * 60 * 1000
  });
}

router.post("/signup", async (request, response, next) => {
  try {
    const credentials = credentialsSchema.parse(request.body);
    if (await User.exists({ email: credentials.email.toLowerCase() })) {
      response.status(409).json({ error: { message: "Email already registered" } });
      return;
    }
    const passwordHash = await bcrypt.hash(credentials.password, 12);
    const refreshToken = createRefreshToken();
    const user = await User.create({
      email: credentials.email.toLowerCase(),
      passwordHash,
      refreshTokenHash: hashToken(refreshToken)
    });
    setRefreshCookie(response, refreshToken);
    response.status(201).json({
      accessToken: signAccessToken({ sub: String(user._id), email: user.email }),
      user: { id: String(user._id), email: user.email }
    });
  } catch (error) {
    next(error);
  }
});

router.post("/login", async (request, response, next) => {
  try {
    const credentials = credentialsSchema.parse(request.body);
    const user = await User.findOne({ email: credentials.email.toLowerCase() }).select("+passwordHash +refreshTokenHash");
    if (!user || !(await bcrypt.compare(credentials.password, user.passwordHash))) {
      response.status(401).json({ error: { message: "Invalid email or password" } });
      return;
    }
    const refreshToken = createRefreshToken();
    user.refreshTokenHash = hashToken(refreshToken);
    await user.save();
    setRefreshCookie(response, refreshToken);
    response.json({
      accessToken: signAccessToken({ sub: String(user._id), email: user.email }),
      user: { id: String(user._id), email: user.email }
    });
  } catch (error) {
    next(error);
  }
});

router.post("/refresh", async (request, response, next) => {
  try {
    const presented = (request as any).cookies?.examix_refresh as string | undefined;
    if (!presented) {
      response.status(401).json({ error: { message: "Refresh session missing" } });
      return;
    }
    const presentedHash = hashToken(presented);
    const user = await User.findOne({ refreshTokenHash: presentedHash }).select("+refreshTokenHash");
    if (!user) {
      response.status(401).json({ error: { message: "Refresh session invalid" } });
      return;
    }
    const replacement = createRefreshToken();
    user.refreshTokenHash = hashToken(replacement);
    await user.save();
    setRefreshCookie(response, replacement);
    response.json({
      accessToken: signAccessToken({ sub: String(user._id), email: user.email }),
      user: { id: String(user._id), email: user.email }
    });
  } catch (error) {
    next(error);
  }
});

router.post("/logout", async (request, response) => {
  const presented = (request as any).cookies?.examix_refresh as string | undefined;
  if (presented) {
    await User.updateOne({ refreshTokenHash: hashToken(presented) }, { $unset: { refreshTokenHash: 1 } });
  }
  response.clearCookie("examix_refresh", { path: "/api/auth" });
  response.status(204).send();
});

export default router;

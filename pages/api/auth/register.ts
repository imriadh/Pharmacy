import type { NextApiRequest, NextApiResponse } from "next";
import { createUser, generateAccessToken, generateRefreshToken, authResponse } from "../../../lib/auth";

export default async function registerHandler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.setHeader("Allow", ["POST"]).status(405).json({ error: "Method Not Allowed" });
  }

  try {
    const { email, password, role, name } = req.body;

    if (!email || !password) {
      return authResponse(res, 400, "Email and password are required");
    }

    const user = await createUser({ email, password, role, name });

    const accessToken = generateAccessToken(user);
    const refreshToken = generateRefreshToken(user);

    // Secure cookie for refresh token - HTTP only, secure in production
    res.setHeader("Set-Cookie", `refreshToken=${refreshToken}; HttpOnly; Path=/; Max-Age=604800; SameSite=Strict${process.env.NODE_ENV === "production" ? "; Secure" : ""}`);

    return res.status(201).json({
      id: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
      accessToken,
      expiresIn: 15 * 60,
    });
  } catch (error: any) {
    if (error.message === "EMAIL_ALREADY_EXISTS") {
      return authResponse(res, 409, "Email already registered");
    }
    if (error.message === "INVALID_EMAIL") {
      return authResponse(res, 400, "Invalid email format");
    }
    if (error.message === "PASSWORD_TOO_SHORT") {
      return authResponse(res, 400, "Password must be at least 8 characters");
    }
    return authResponse(res, 500, "Registration failed");
  }
}

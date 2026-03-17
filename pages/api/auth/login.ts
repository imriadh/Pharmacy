import type { NextApiRequest, NextApiResponse } from "next";
import { getUserByEmail, comparePassword, generateAccessToken, generateRefreshToken, authResponse } from "../../../lib/auth";

export default async function loginHandler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.setHeader("Allow", ["POST"]).status(405).json({ error: "Method Not Allowed" });
  }

  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return authResponse(res, 400, "Email and password are required");
    }

    const user = getUserByEmail(email);
    if (!user) {
      return authResponse(res, 401, "Invalid email or password");
    }

    const passwordMatches = await comparePassword(password, user.passwordHash);
    if (!passwordMatches) {
      return authResponse(res, 401, "Invalid email or password");
    }

    const accessToken = generateAccessToken(user);
    const refreshToken = generateRefreshToken(user);

    res.setHeader("Set-Cookie", `refreshToken=${refreshToken}; HttpOnly; Path=/; Max-Age=604800; SameSite=Strict${process.env.NODE_ENV === "production" ? "; Secure" : ""}`);

    return res.status(200).json({
      id: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
      accessToken,
      expiresIn: 15 * 60,
    });
  } catch (error) {
    return authResponse(res, 500, "Login failed");
  }
}

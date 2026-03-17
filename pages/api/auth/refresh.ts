import type { NextApiRequest, NextApiResponse } from "next";
import { verifyRefreshToken, getUserById, generateAccessToken, authResponse } from "../../../lib/auth";

export default async function refreshHandler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.setHeader("Allow", ["POST"]).status(405).json({ error: "Method Not Allowed" });
  }

  try {
    const refreshToken = req.cookies?.refreshToken || req.body?.refreshToken;
    if (!refreshToken) {
      return authResponse(res, 401, "Refresh token required");
    }

    const payload = verifyRefreshToken(refreshToken);
    if (!payload?.sub) {
      return authResponse(res, 401, "Invalid refresh token");
    }

    const user = getUserById(payload.sub);
    if (!user) {
      return authResponse(res, 401, "User not found for refresh token");
    }

    const newAccessToken = generateAccessToken(user);
    return res.status(200).json({ accessToken: newAccessToken, expiresIn: 15 * 60 });
  } catch (error) {
    return authResponse(res, 401, "Invalid or expired refresh token");
  }
}

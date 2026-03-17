import type { NextApiRequest, NextApiResponse } from "next";
import { withAuth } from "../../../lib/auth";

const profileHandler = withAuth(async (req: NextApiRequest, res: NextApiResponse, context) => {
  if (req.method !== "GET") {
    return res.setHeader("Allow", ["GET"]).status(405).json({ error: "Method Not Allowed" });
  }

  res.status(200).json({
    user: {
      id: context.user.id,
      email: context.user.email,
      role: context.user.role,
    },
  });
});

export default profileHandler;

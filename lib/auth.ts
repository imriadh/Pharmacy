import { NextApiRequest, NextApiResponse } from "next";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";

export type UserRole = "admin" | "cashier" | "owner";

export interface UserRecord {
  id: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  name?: string;
  createdAt: string;
}

// In production, replace this with a proper database
const userStore = new Map<string, UserRecord>();

const ACCESS_TOKEN_SECRET = process.env.JWT_ACCESS_SECRET || "access-secret-example";
const REFRESH_TOKEN_SECRET = process.env.JWT_REFRESH_SECRET || "refresh-secret-example";
const ACCESS_TOKEN_EXPIRES_IN = "15m";
const REFRESH_TOKEN_EXPIRES_IN = "7d";

export const validateEmail = (email: string): boolean => {
  return /^\S+@\S+\.\S+$/.test(email);
};

export const hashPassword = async (password: string): Promise<string> => {
  const saltRounds = 12;
  return bcrypt.hash(password, saltRounds);
};

export const comparePassword = async (password: string, hash: string): Promise<boolean> => {
  return bcrypt.compare(password, hash);
};

export const generateAccessToken = (user: UserRecord): string => {
  return jwt.sign({ sub: user.id, role: user.role, email: user.email }, ACCESS_TOKEN_SECRET, {
    expiresIn: ACCESS_TOKEN_EXPIRES_IN,
  });
};

export const generateRefreshToken = (user: UserRecord): string => {
  return jwt.sign({ sub: user.id }, REFRESH_TOKEN_SECRET, {
    expiresIn: REFRESH_TOKEN_EXPIRES_IN,
  });
};

export const verifyAccessToken = (token: string) => {
  return jwt.verify(token, ACCESS_TOKEN_SECRET) as { sub: string; role: UserRole; email: string };
};

export const verifyRefreshToken = (token: string) => {
  return jwt.verify(token, REFRESH_TOKEN_SECRET) as { sub: string };
};

export const getUserByEmail = (email: string): UserRecord | undefined => {
  return Array.from(userStore.values()).find((user) => user.email === email.toLowerCase());
};

export const getUserById = (id: string): UserRecord | undefined => {
  return userStore.get(id);
};

export const createUser = async ({
  email,
  password,
  role,
  name,
}: {
  email: string;
  password: string;
  role?: UserRole;
  name?: string;
}): Promise<UserRecord> => {
  const normalizedEmail = email.toLowerCase();

  if (!validateEmail(normalizedEmail)) {
    throw new Error("INVALID_EMAIL");
  }

  if (password.length < 8) {
    throw new Error("PASSWORD_TOO_SHORT");
  }

  if (getUserByEmail(normalizedEmail)) {
    throw new Error("EMAIL_ALREADY_EXISTS");
  }

  const passwordHash = await hashPassword(password);
  const id = `user_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const newUser: UserRecord = {
    id,
    email: normalizedEmail,
    passwordHash,
    role: role || "cashier",
    name,
    createdAt: new Date().toISOString(),
  };

  userStore.set(id, newUser);
  return newUser;
};

export const authResponse = (res: NextApiResponse, status: number, message: string) => {
  return res.status(status).json({ error: message });
};

export interface AuthContext {
  user: {
    id: string;
    email: string;
    role: UserRole;
  };
  token: string;
}

export const withAuth = (handler: (req: NextApiRequest, res: NextApiResponse, context: AuthContext) => Promise<void> | void) => {
  return async (req: NextApiRequest, res: NextApiResponse) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return authResponse(res, 401, "Missing or invalid authorization header");
    }

    const token = authHeader.replace("Bearer ", "");

    try {
      const payload = verifyAccessToken(token);
      const user = getUserById(payload.sub);
      if (!user) {
        return authResponse(res, 401, "User not found");
      }

      await handler(req, res, { user: { id: user.id, email: user.email, role: user.role }, token });
    } catch (error) {
      return authResponse(res, 401, "Invalid or expired token");
    }
  };
};

export const withRole = (allowedRoles: UserRole[]) => {
  return (handler: (req: NextApiRequest, res: NextApiResponse, context: AuthContext) => Promise<void> | void) => {
    return withAuth(async (req, res, context) => {
      if (!allowedRoles.includes(context.user.role)) {
        return authResponse(res, 403, "Forbidden: insufficient role privileges");
      }
      return handler(req, res, context);
    });
  };
};

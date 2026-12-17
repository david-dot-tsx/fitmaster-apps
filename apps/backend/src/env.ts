import "dotenv/config";

import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

export const env = createEnv({
  server: {
    // Database
    DATABASE_URL: z.string().url(),

    // Server configuration
    PORT: z.coerce.number(),
    HOST: z.string(),
    // Reverse proxy trust, see src/lib/trust-proxy.ts
    TRUST_PROXY: z.string().optional(),

    // Environment
    NODE_ENV: z.enum(["local", "development", "production", "test"]),

    // CORS
    CORS_ORIGIN: z.string(),

    // JWT
    JWT_SECRET: z.string(),
    JWT_TOKEN_EXPIRES_IN_SECONDS: z.coerce.number(),
    JWT_REFRESH_TOKEN_EXPIRES_IN_SECONDS: z.coerce.number(),

    // Cookie
    COOKIE_SECRET: z.string(),
    COOKIE_REFRESH_TOKEN_MAX_AGE_IN_SECONDS: z.coerce.number(),
    COOKIE_TOKEN_MAX_AGE_IN_SECONDS: z.coerce.number(),

    // TRPC
    TRPC_PATH: z.string(),

    // SWAGGER
    SWAGGER_PATH: z.string(),
  },
  runtimeEnv: process.env,
  emptyStringAsUndefined: true,
});

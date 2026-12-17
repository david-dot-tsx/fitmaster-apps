import "server-only"; // <-- ensure this file cannot be imported from the client
import { createTRPCClient, createTRPCProxyClient, httpLink } from "@trpc/client";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import superjson from "superjson";
import { cookies } from "next/headers";
import { cache } from "react";

import { type AppRouter } from "@repo/api/client";

import { makeQueryClient } from "@/lib/trpc/query-client";
import { env } from "@/env";

// IMPORTANT: Create a stable getter for the query client that
//            will return the same client during the same request.
export const getQueryClient = cache(makeQueryClient);

/**
 * The server clients below are module-level singletons shared by every incoming request.
 * They MUST NOT use `httpBatchLink`: calls made by different users in the same tick would be
 * merged into one HTTP request carrying only one user's cookies, so `user.me` could return
 * someone else's session. With `httpLink` every call is its own request and `headers()` runs
 * in the async context of the request that made the call.
 */
const createServerLink = () =>
  httpLink<AppRouter>({
    url: env.NEXT_PUBLIC_API_URL + env.NEXT_PUBLIC_API_TRPC_PATH,
    transformer: superjson,
    fetch: (url, options) => {
      return fetch(url, {
        ...options,
        credentials: "include",
      });
    },
    async headers() {
      const cookieStore = await cookies();

      return {
        cookie: cookieStore.toString(),
      };
    },
  });

export const trpcServerOptionsProxy = createTRPCOptionsProxy<AppRouter>({
  client: createTRPCClient<AppRouter>({
    links: [createServerLink()],
  }),
  queryClient: getQueryClient,
});

export const trpcServerClient = createTRPCProxyClient<AppRouter>({
  links: [createServerLink()],
});

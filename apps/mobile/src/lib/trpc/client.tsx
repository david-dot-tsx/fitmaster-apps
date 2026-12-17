import superjson from "superjson";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { createTRPCClient, httpBatchLink } from "@trpc/client";
import { useMemo } from "react";
import { type CreateTRPCReact, createTRPCReact } from "@trpc/react-query";
import { DevToolsBubble } from "react-native-react-query-devtools";
import * as Device from "expo-device";

import { type AppRouter } from "@repo/api/client";
import { API_HEADERS_KEYS, API_HEADER_X_CLIENT_TYPES_VALUES } from "@repo/api/headers";

import { env } from "@/env";
import { makeQueryClient } from "@/lib/trpc/query-client";
import { createAuthRefreshFetch } from "@/lib/trpc/auth-refresh-fetch";
import { useAuthStoreActions, useAuthStoreState } from "@/providers/auth/auth.store";

export const trpc: CreateTRPCReact<AppRouter, unknown> = createTRPCReact<AppRouter>();

let browserQueryClient: QueryClient;

function getQueryClient() {
  if (typeof window === "undefined") {
    return makeQueryClient();
  }

  if (!browserQueryClient) browserQueryClient = makeQueryClient();

  return browserQueryClient;
}
export function TRPCReactProvider(
  props: Readonly<{
    children: React.ReactNode;
  }>,
) {
  const queryClient = getQueryClient();
  const { token, refreshToken } = useAuthStoreState();
  const { setAuthenticated, setUnauthenticated } = useAuthStoreActions();

  const trpcClient = useMemo(
    () =>
      createTRPCClient<AppRouter>({
        links: [
          httpBatchLink({
            transformer: superjson,
            url: env.EXPO_PUBLIC_API_URL + env.EXPO_PUBLIC_API_TRPC_PATH,
            fetch: createAuthRefreshFetch({
              refreshUrl: `${env.EXPO_PUBLIC_API_URL}${env.EXPO_PUBLIC_API_TRPC_PATH}/auth.refreshToken`,
              getRefreshToken: () => refreshToken,
              onRefreshed: ({ token, refreshToken }) => setAuthenticated(token, refreshToken),
              onRefreshFailed: setUnauthenticated,
            }),
            headers() {
              return {
                Authorization: token ? `Bearer ${token}` : undefined,
                [API_HEADERS_KEYS.X_CLIENT_TYPE]:
                  API_HEADER_X_CLIENT_TYPES_VALUES.MOBILE || undefined,
                [API_HEADERS_KEYS.X_DEVICE_NAME]: `${Device.modelName} ${Device.modelId}`,
                [API_HEADERS_KEYS.X_DEVICE_OS]: Device.osName || undefined,
              };
            },
          }),
        ],
      }),
    [refreshToken, setAuthenticated, setUnauthenticated, token],
  );

  return (
    <QueryClientProvider client={queryClient}>
      <trpc.Provider client={trpcClient} queryClient={queryClient}>
        {props.children}
        {__DEV__ && <DevToolsBubble queryClient={queryClient} />}
      </trpc.Provider>
    </QueryClientProvider>
  );
}

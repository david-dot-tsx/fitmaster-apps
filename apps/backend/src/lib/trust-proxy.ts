/**
 * Parses TRUST_PROXY into Fastify's `trustProxy` option.
 *
 * Behind a reverse proxy / load balancer `request.ip` is the proxy's address unless the proxy is
 * trusted, and then every client would share one rate limit bucket. Set it to the number of
 * proxy hops (usually `1`) or to the proxy addresses. Never `true` when the server is reachable
 * directly: clients could then pick their own IP through `X-Forwarded-For`.
 *
 * - unset / "false" → false
 * - "true"          → true (trust every hop)
 * - "1", "2", …     → number of trusted hops
 * - anything else   → comma separated IPs / CIDRs
 */
export const parseTrustProxy = (value: string | undefined): boolean | number | string => {
  const trimmed = value?.trim();

  if (!trimmed || trimmed === "false") return false;
  if (trimmed === "true") return true;
  if (/^\d+$/.test(trimmed)) return Number(trimmed);

  return trimmed;
};

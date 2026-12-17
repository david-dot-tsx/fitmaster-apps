import Fastify from "fastify";
import { describe, expect, it } from "vitest";

import { parseTrustProxy } from "@/lib/trust-proxy";

describe("parseTrustProxy", () => {
  it.each<[string | undefined, boolean | number | string]>([
    [undefined, false],
    ["", false],
    ["false", false],
    ["true", true],
    ["1", 1],
    [" 2 ", 2],
    ["10.0.0.0/8,127.0.0.1", "10.0.0.0/8,127.0.0.1"],
  ])("maps %j to %j", (value, expected) => {
    expect(parseTrustProxy(value)).toBe(expected);
  });
});

const clientIp = async (trustProxy: boolean | number | string) => {
  const server = Fastify({ trustProxy });
  server.get("/ip", (req) => ({ ip: req.ip }));

  const res = await server.inject({
    method: "GET",
    url: "/ip",
    remoteAddress: "10.0.0.2",
    headers: { "x-forwarded-for": "6.6.6.6, 203.0.113.9" },
  });
  await server.close();

  return res.json().ip;
};

describe("request.ip with trustProxy", () => {
  it("ignores X-Forwarded-For by default", async () => {
    await expect(clientIp(parseTrustProxy(undefined))).resolves.toBe("10.0.0.2");
  });

  it("takes the address added by the single trusted proxy, not a spoofed one", async () => {
    await expect(clientIp(parseTrustProxy("1"))).resolves.toBe("203.0.113.9");
  });
});

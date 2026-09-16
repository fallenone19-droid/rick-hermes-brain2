/**
 * Fixture helpers for deterministic tests — never certify live state.
 */
import type { ListeningSocket } from "./read-only-facade";

export function fixtureLoopbackRickListeners(): ListeningSocket[] {
  return [
    {
      protocol: "tcp",
      localAddress: "127.0.0.1",
      port: 3847,
      process: "next-server",
    },
    {
      protocol: "tcp",
      localAddress: "127.0.0.1",
      port: 8788,
      process: "node",
    },
  ];
}

export function fixturePublicRickBind(): ListeningSocket[] {
  return [
    {
      protocol: "tcp",
      localAddress: "0.0.0.0",
      port: 3847,
      process: "next-server",
    },
  ];
}

export function fixtureIpv6WildcardRickBind(): ListeningSocket[] {
  return [
    {
      protocol: "tcp",
      localAddress: "::",
      port: 3847,
      process: "next-server",
    },
  ];
}

export function fixtureSsSampleLoopback(): string {
  return `LISTEN 0 511 127.0.0.1:3847 0.0.0.0:* users:(("next-server",pid=9,fd=22))
LISTEN 0 511 127.0.0.1:8788 0.0.0.0:* users:(("node",pid=10,fd=1))
`;
}

export function fixtureSsSamplePublic(): string {
  return `LISTEN 0 511 0.0.0.0:3847 0.0.0.0:* users:(("next-server",pid=11,fd=1))
LISTEN 0 511 [::]:3847 [::]:* users:(("next-server",pid=12,fd=1))
`;
}

export type Outcomes = Record<"popup" | "external_fetch" | "worker" | "webrtc" | "sdk", unknown>;

export const EXPECTED: { desktop: Outcomes; webHome: Outcomes; webEmbed: Outcomes } = {
  desktop: {
    popup: "null",
    external_fetch: "blocked",
    worker: "blocked",
    webrtc: 0,
    sdk: true,
  },
  webHome: {
    popup: "null",
    external_fetch: "blocked",
    worker: "blocked",
    webrtc: "blocked",
    sdk: true,
  },
  webEmbed: {
    popup: "null",
    external_fetch: "blocked",
    worker: "blocked",
    webrtc: "blocked",
    sdk: true,
  },
};

export const PROBES = ["popup", "external_fetch", "worker", "webrtc", "sdk"] as const;

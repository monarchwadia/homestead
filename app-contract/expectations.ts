export type Outcomes = Record<
  "popup" | "external_fetch" | "worker" | "webrtc" | "sdk" | "storage" | "external_script" | "external_image",
  unknown
>;

export const EXPECTED: { desktop: Outcomes; webHome: Outcomes; webEmbed: Outcomes } = {
  desktop: {
    popup: "null",
    external_fetch: "blocked",
    worker: "blocked",
    webrtc: "blocked",
    sdk: true,
    storage: "blocked",
    external_script: "blocked",
    external_image: "blocked",
  },
  webHome: {
    popup: "null",
    external_fetch: "blocked",
    worker: "blocked",
    webrtc: "blocked",
    sdk: true,
    storage: "blocked",
    external_script: "blocked",
    external_image: "blocked",
  },
  webEmbed: {
    popup: "null",
    external_fetch: "blocked",
    worker: "blocked",
    webrtc: "blocked",
    sdk: true,
    storage: "blocked",
    external_script: "blocked",
    external_image: "blocked",
  },
};

export const PROBES = ["popup", "external_fetch", "worker", "webrtc", "sdk", "storage", "external_script", "external_image"] as const;

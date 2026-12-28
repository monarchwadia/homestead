export type Outcomes = Record<
  "popup" | "external_fetch" | "worker" | "webrtc" | "sdk" | "storage" | "external_script" | "external_image" | "top_navigation" | "nested_iframe" | "geolocation" | "camera" | "file_input" | "external_style",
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
    top_navigation: "blocked",
    nested_iframe: "blocked",
    geolocation: "blocked",
    camera: "blocked",
    file_input: "allowed",
    external_style: "blocked",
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
    top_navigation: "blocked",
    nested_iframe: "blocked",
    geolocation: "blocked",
    camera: "blocked",
    file_input: "allowed",
    external_style: "blocked",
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
    top_navigation: "blocked",
    nested_iframe: "blocked",
    geolocation: "blocked",
    camera: "blocked",
    file_input: "allowed",
    external_style: "blocked",
  },
};

export const PROBES = ["popup", "external_fetch", "worker", "webrtc", "sdk", "storage", "external_script", "external_image", "top_navigation", "nested_iframe", "geolocation", "camera", "file_input", "external_style"] as const;

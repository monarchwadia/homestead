// d~start(+capability_registry, :sandbox.capability_registry)
export const CAPABILITIES = ["capture.screen", "capture.mic", "capture.audio.system", "storage.persist", "connect"] as const;
export type Capability = (typeof CAPABILITIES)[number];
export type CapabilityState = "waiting" | "approved" | "denied" | "permanently-denied";

const CAPABILITY_NAMES = new Set<string>(CAPABILITIES);
const APP_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

export function isCapability(value: unknown): value is Capability {
  return typeof value === "string" && CAPABILITY_NAMES.has(value);
}

function isAppId(value: unknown): value is string {
  return typeof value === "string" && APP_ID.test(value);
}

export type CapabilitySnapshot = {
  granted: Record<string, Capability[]>;
  denied: Record<string, Capability[]>;
};

export class CapabilityRegistry {
  private readonly grants = new Map<string, Set<Capability>>();
  private readonly denials = new Map<string, Set<Capability>>();
  private readonly once = new Map<string, Set<Capability>>();

  isGranted(app: unknown, capability: unknown): boolean {
    if (!isAppId(app) || !isCapability(capability)) return false;
    return (this.grants.get(app)?.has(capability) ?? false) || (this.once.get(app)?.has(capability) ?? false);
  }

  isGrantedOnce(app: unknown, capability: unknown): boolean {
    if (!isAppId(app) || !isCapability(capability)) return false;
    return this.once.get(app)?.has(capability) ?? false;
  }

  grantOnce(app: unknown, capability: unknown): void {
    this.assertApp(app);
    this.assertCapability(capability);
    const denied = this.denials.get(app);
    if (denied) {
      denied.delete(capability);
      if (denied.size === 0) this.denials.delete(app);
    }
    let once = this.once.get(app);
    if (!once) {
      once = new Set();
      this.once.set(app, once);
    }
    once.add(capability);
  }

  clearOnce(app: unknown): void {
    if (!isAppId(app)) return;
    this.once.delete(app);
  }

  onceFor(app: unknown): Capability[] {
    if (!isAppId(app)) return [];
    return [...(this.once.get(app) ?? [])];
  }

  isDenied(app: unknown, capability: unknown): boolean {
    if (!isAppId(app) || !isCapability(capability)) return false;
    return this.denials.get(app)?.has(capability) ?? false;
  }

  grant(app: unknown, capability: unknown): void {
    this.assertApp(app);
    this.assertCapability(capability);
    const denied = this.denials.get(app);
    if (denied) {
      denied.delete(capability);
      if (denied.size === 0) this.denials.delete(app);
    }
    const once = this.once.get(app);
    if (once) {
      once.delete(capability);
      if (once.size === 0) this.once.delete(app);
    }
    let granted = this.grants.get(app);
    if (!granted) {
      granted = new Set();
      this.grants.set(app, granted);
    }
    granted.add(capability);
  }

  deny(app: unknown, capability: unknown): void {
    this.assertApp(app);
    this.assertCapability(capability);
    const granted = this.grants.get(app);
    if (granted) {
      granted.delete(capability);
      if (granted.size === 0) this.grants.delete(app);
    }
    const once = this.once.get(app);
    if (once) {
      once.delete(capability);
      if (once.size === 0) this.once.delete(app);
    }
    let denied = this.denials.get(app);
    if (!denied) {
      denied = new Set();
      this.denials.set(app, denied);
    }
    denied.add(capability);
  }

  // Disabling a capability is a permanent denial until the human grants it again.
  revoke(app: unknown, capability: unknown): void {
    this.deny(app, capability);
  }

  clearOne(app: unknown, capability: unknown): void {
    if (!isAppId(app) || !isCapability(capability)) return;
    const once = this.once.get(app);
    if (once) {
      once.delete(capability);
      if (once.size === 0) this.once.delete(app);
    }
    const granted = this.grants.get(app);
    if (granted) {
      granted.delete(capability);
      if (granted.size === 0) this.grants.delete(app);
    }
    const denied = this.denials.get(app);
    if (denied) {
      denied.delete(capability);
      if (denied.size === 0) this.denials.delete(app);
    }
  }

  grantedFor(app: unknown): Capability[] {
    if (!isAppId(app)) return [];
    return [...(this.grants.get(app) ?? [])];
  }

  deniedFor(app: unknown): Capability[] {
    if (!isAppId(app)) return [];
    return [...(this.denials.get(app) ?? [])];
  }

  revokeAll(app: unknown): void {
    if (!isAppId(app)) return;
    this.grants.delete(app);
    this.denials.delete(app);
    this.once.delete(app);
  }

  clear(): void {
    this.grants.clear();
    this.denials.clear();
    this.once.clear();
  }

  snapshot(): CapabilitySnapshot {
    return { granted: this.toRecord(this.grants), denied: this.toRecord(this.denials) };
  }

  restore(data: CapabilitySnapshot): void {
    this.clear();
    for (const [app, capabilities] of Object.entries(data.granted ?? {})) {
      for (const capability of capabilities) this.grant(app, capability);
    }
    for (const [app, capabilities] of Object.entries(data.denied ?? {})) {
      for (const capability of capabilities) this.deny(app, capability);
    }
  }

  private toRecord(map: Map<string, Set<Capability>>): Record<string, Capability[]> {
    const record: Record<string, Capability[]> = {};
    for (const [app, capabilities] of map) record[app] = [...capabilities];
    return record;
  }

  private assertApp(app: unknown): asserts app is string {
    if (!isAppId(app)) throw new Error("Unknown application.");
  }

  private assertCapability(capability: unknown): asserts capability is Capability {
    if (!isCapability(capability)) throw new Error("Unknown capability.");
  }
}

export function capabilityStates(
  registry: CapabilityRegistry,
  app: string,
): Record<Capability, CapabilityState> {
  const states = {} as Record<Capability, CapabilityState>;
  for (const name of CAPABILITIES) {
    states[name] = registry.isGranted(app, name)
      ? "approved"
      : registry.isDenied(app, name)
        ? "permanently-denied"
        : "denied";
  }
  return states;
}
// d~end(+capability_registry)

// d~start(+permission_categories, :sandbox.permission_categories)
export type PermissionCategory = "see_hear" | "keep" | "connect" | "run";

export const PERMISSION_CATEGORIES: Record<PermissionCategory, string> = {
  see_hear: "See & hear",
  keep: "Keep data",
  connect: "Connect",
  run: "Run on your computer",
};
// d~end(+permission_categories)

// d~start(+capability_catalog, :sandbox.capability_catalog)
export type CapabilityInfo = { label: string; description: string; icon: string };
export type PermissionRow = {
  name: Capability;
  label: string;
  description: string;
  icon: string;
  declared: boolean;
  granted: boolean;
  denied: boolean;
  once: boolean;
};

export const CAPABILITY_INFO: Record<Capability, CapabilityInfo> = {
  "capture.screen": {
    label: "Screen recording",
    description: "See everything on your screen while it records, including other apps and passwords.",
    icon: "🖥",
  },
  "capture.mic": {
    label: "Microphone",
    description: "Hear everything the microphone picks up while it records, including nearby conversations.",
    icon: "🎙",
  },
  "capture.audio.system": {
    label: "System audio",
    description: "Hear everything the machine plays, including calls, videos, and music.",
    icon: "🔊",
  },
  "storage.persist": {
    label: "Keep saved files",
    description: "Store recordings on this machine without them being deleted to free up space.",
    icon: "💾",
  },
  connect: {
    label: "Use other websites",
    description: "Load fonts, styles, or code from the websites named below. They can see this app was opened.",
    icon: "🌐",
  },
};

export function permissionRows(
  declared: Capability[],
  granted: Capability[],
  denied: Capability[] = [],
  once: Capability[] = [],
): PermissionRow[] {
  const seen = new Set<Capability>();
  const rows: PermissionRow[] = [];
  for (const name of [...declared, ...granted, ...denied, ...once]) {
    if (seen.has(name)) continue;
    seen.add(name);
    const info = CAPABILITY_INFO[name];
    rows.push({
      name,
      label: info.label,
      description: info.description,
      icon: info.icon,
      declared: declared.includes(name),
      granted: granted.includes(name) || once.includes(name),
      denied: denied.includes(name),
      once: once.includes(name),
    });
  }
  return rows;
}
// d~end(+capability_catalog)

// d~start(+capability_declaration, :sandbox.capability_declaration)
export function declaredCapabilities(contract: unknown): Capability[] {
  if (!contract || typeof contract !== "object") return [];
  const declared = (contract as { capabilities?: unknown }).capabilities;
  const capabilities = Array.isArray(declared) ? declared.filter(isCapability) : [];
  if (connectOrigins(contract).length > 0) capabilities.push("connect");
  return [...new Set(capabilities)];
}
// d~end(+capability_declaration)

// d~start(+connect_declaration, :sandbox.connect_declaration)
const CONNECT_ORIGIN = /^https:\/\/[^/*?#@\s]+$/i;

export function connectOrigins(contract: unknown): string[] {
  if (!contract || typeof contract !== "object") return [];
  const declared = (contract as { connect?: unknown }).connect;
  if (!Array.isArray(declared)) return [];
  const origins = new Set<string>();
  for (const value of declared) {
    if (typeof value !== "string" || !CONNECT_ORIGIN.test(value)) continue;
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      continue;
    }
    if (url.protocol !== "https:" || url.origin !== value || url.hostname.includes("*")) continue;
    origins.add(value);
  }
  return [...origins];
}
// d~end(+connect_declaration)

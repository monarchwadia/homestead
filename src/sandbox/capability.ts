// d~start(+capability_registry, :sandbox.capability_registry)
export const CAPABILITIES = ["capture.screen"] as const;
export type Capability = (typeof CAPABILITIES)[number];

const CAPABILITY_NAMES = new Set<string>(CAPABILITIES);
const APP_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

export function isCapability(value: unknown): value is Capability {
  return typeof value === "string" && CAPABILITY_NAMES.has(value);
}

function isAppId(value: unknown): value is string {
  return typeof value === "string" && APP_ID.test(value);
}

export class CapabilityRegistry {
  private readonly grants = new Map<string, Set<Capability>>();

  isGranted(app: unknown, capability: unknown): boolean {
    if (!isAppId(app) || !isCapability(capability)) return false;
    return this.grants.get(app)?.has(capability) ?? false;
  }

  grant(app: unknown, capability: unknown): void {
    if (!isAppId(app)) throw new Error("Unknown application.");
    if (!isCapability(capability)) throw new Error("Unknown capability.");
    let granted = this.grants.get(app);
    if (!granted) {
      granted = new Set();
      this.grants.set(app, granted);
    }
    granted.add(capability);
  }

  revoke(app: unknown, capability: unknown): void {
    if (!isAppId(app)) throw new Error("Unknown application.");
    if (!isCapability(capability)) throw new Error("Unknown capability.");
    const granted = this.grants.get(app);
    if (!granted) return;
    granted.delete(capability);
    if (granted.size === 0) this.grants.delete(app);
  }

  grantedFor(app: unknown): Capability[] {
    if (!isAppId(app)) return [];
    return [...(this.grants.get(app) ?? [])];
  }

  revokeAll(app: unknown): void {
    if (!isAppId(app)) return;
    this.grants.delete(app);
  }

  clear(): void {
    this.grants.clear();
  }

  snapshot(): Record<string, Capability[]> {
    const grants: Record<string, Capability[]> = {};
    for (const [app, granted] of this.grants) grants[app] = [...granted];
    return grants;
  }

  restore(data: Record<string, Capability[]>): void {
    this.grants.clear();
    for (const [app, capabilities] of Object.entries(data)) {
      for (const capability of capabilities) {
        this.grant(app, capability);
      }
    }
  }
}
// d~end(+capability_registry)

// d~start(+capability_catalog, :sandbox.capability_catalog)
export type CapabilityInfo = { label: string; description: string; icon: string };
export type PermissionRow = {
  name: Capability;
  label: string;
  description: string;
  icon: string;
  declared: boolean;
  granted: boolean;
};

export const CAPABILITY_INFO: Record<Capability, CapabilityInfo> = {
  "capture.screen": {
    label: "Screen recording",
    description: "See everything on your screen while it records, including other apps and passwords.",
    icon: "🖥",
  },
};

export function permissionRows(declared: Capability[], granted: Capability[]): PermissionRow[] {
  const seen = new Set<Capability>();
  const rows: PermissionRow[] = [];
  for (const name of [...declared, ...granted]) {
    if (seen.has(name)) continue;
    seen.add(name);
    const info = CAPABILITY_INFO[name];
    rows.push({
      name,
      label: info.label,
      description: info.description,
      icon: info.icon,
      declared: declared.includes(name),
      granted: granted.includes(name),
    });
  }
  return rows;
}
// d~end(+capability_catalog)

// d~start(+capability_declaration, :sandbox.capability_declaration)
export function declaredCapabilities(contract: unknown): Capability[] {
  if (!contract || typeof contract !== "object") return [];
  const declared = (contract as { capabilities?: unknown }).capabilities;
  if (!Array.isArray(declared)) return [];
  return [...new Set(declared.filter(isCapability))];
}
// d~end(+capability_declaration)

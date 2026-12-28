export type PermissionRequest = {
  id: string;
  appId: string;
  appName: string;
  capability: string;
  origins?: string[];
};

export type PermissionDecision = "allow" | "allow-once" | "deny" | "deny-forever" | "dismiss";

type Pending = { resolve: (decision: PermissionDecision) => void };

type ConsentOptions = {
  isTrusted: (sender: unknown) => boolean;
  ask: (request: PermissionRequest) => void;
  makeId?: () => string;
};

// d~start(+capability_consent, :sandbox.capability_consent)
export class ConsentBroker {
  private readonly pending = new Map<string, Pending>();
  private readonly isTrusted: (sender: unknown) => boolean;
  private readonly ask: (request: PermissionRequest) => void;
  private readonly makeId: () => string;

  constructor(options: ConsentOptions) {
    this.isTrusted = options.isTrusted;
    this.ask = options.ask;
    this.makeId = options.makeId ?? (() => `${Date.now()}-${Math.random().toString(16).slice(2)}`);
  }

  request(appId: string, appName: string, capability: string, origins?: string[]): Promise<PermissionDecision> {
    const id = this.makeId();
    return new Promise((resolve) => {
      this.pending.set(id, { resolve });
      const request: PermissionRequest = { id, appId, appName, capability };
      if (origins) request.origins = origins;
      this.ask(request);
    });
  }

  resolve(sender: unknown, message: { id: string; decision?: unknown }): boolean {
    if (!this.isTrusted(sender)) return false;
    if (
      message.decision !== "allow" &&
      message.decision !== "allow-once" &&
      message.decision !== "deny" &&
      message.decision !== "deny-forever"
    ) return false;
    const pending = this.pending.get(message.id);
    if (!pending) return false;
    this.pending.delete(message.id);
    pending.resolve(message.decision);
    return true;
  }

  // Dismissing the prompt is not a permanent denial; the app may ask again.
  denyAll(): void {
    for (const pending of this.pending.values()) pending.resolve("dismiss");
    this.pending.clear();
  }
}
// d~end(+capability_consent)

export type PermissionRequest = {
  id: string;
  appId: string;
  appName: string;
  capability: string;
};

type Pending = { resolve: (ok: boolean) => void };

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

  request(appId: string, appName: string, capability: string): Promise<boolean> {
    const id = this.makeId();
    return new Promise((resolve) => {
      this.pending.set(id, { resolve });
      this.ask({ id, appId, appName, capability });
    });
  }

  resolve(sender: unknown, message: { id: string; ok: boolean }): boolean {
    if (!this.isTrusted(sender)) return false;
    const pending = this.pending.get(message.id);
    if (!pending) return false;
    this.pending.delete(message.id);
    pending.resolve(message.ok === true);
    return true;
  }

  denyAll(): void {
    for (const pending of this.pending.values()) pending.resolve(false);
    this.pending.clear();
  }
}
// d~end(+capability_consent)

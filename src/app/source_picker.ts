export type ScreenSource = {
  id: string;
  name: string;
  kind: "screen" | "window";
  thumbnail: string;
};

export type SourcePickRequest = { id: string; sources: ScreenSource[] };

type Pending = { resolve: (sourceId: string | null) => void };

type SourcePickerOptions = {
  isTrusted: (sender: unknown) => boolean;
  ask: (request: SourcePickRequest) => void;
  makeId?: () => string;
};

// d~start(+capture_source, :sandbox.capture_source)
export class SourcePicker {
  private readonly pending = new Map<string, Pending>();
  private readonly isTrusted: (sender: unknown) => boolean;
  private readonly ask: (request: SourcePickRequest) => void;
  private readonly makeId: () => string;

  constructor(options: SourcePickerOptions) {
    this.isTrusted = options.isTrusted;
    this.ask = options.ask;
    this.makeId = options.makeId ?? (() => `${Date.now()}-${Math.random().toString(16).slice(2)}`);
  }

  pick(sources: ScreenSource[]): Promise<string | null> {
    const id = this.makeId();
    return new Promise((resolve) => {
      this.pending.set(id, { resolve });
      this.ask({ id, sources });
    });
  }

  resolve(sender: unknown, message: { id: string; sourceId?: string | null }): boolean {
    if (!this.isTrusted(sender)) return false;
    const pending = this.pending.get(message.id);
    if (!pending) return false;
    this.pending.delete(message.id);
    pending.resolve(typeof message.sourceId === "string" && message.sourceId ? message.sourceId : null);
    return true;
  }

  cancelAll(): void {
    for (const pending of this.pending.values()) pending.resolve(null);
    this.pending.clear();
  }
}
// d~end(+capture_source)

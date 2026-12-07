export type DebugEntry = {
  at: number;
  kind: "console" | "error" | "log" | "network";
  level?: string;
  text: string;
  url?: string;
  status?: number;
};

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function argText(arg: unknown): string {
  const a = record(arg);
  if (a.value !== undefined) return typeof a.value === "string" ? a.value : JSON.stringify(a.value);
  if (typeof a.description === "string") return a.description;
  if (typeof a.type === "string") return a.type;
  return "";
}

// d~start(+debug_capture, :sandbox.debug_capture)
export class DebugLog {
  private entries: DebugEntry[] = [];
  private readonly bound: number;

  constructor(bound = 200) {
    this.bound = bound;
  }

  push(entry: DebugEntry): void {
    this.entries.push(entry);
    if (this.entries.length > this.bound) this.entries.splice(0, this.entries.length - this.bound);
  }

  list(limit?: number): DebugEntry[] {
    if (limit === undefined || limit < 0) return [...this.entries];
    if (limit === 0) return [];
    return this.entries.slice(-limit);
  }
}

export function normalizeDebugEvent(method: string, params: unknown): DebugEntry | null {
  const p = record(params);
  switch (method) {
    case "Runtime.consoleAPICalled": {
      const args = Array.isArray(p.args) ? p.args : [];
      const text = args.map(argText).filter(Boolean).join(" ");
      return { at: Date.now(), kind: "console", level: typeof p.type === "string" ? p.type : "log", text };
    }
    case "Runtime.exceptionThrown": {
      const details = record(p.exceptionDetails);
      const exception = record(details.exception);
      const text =
        typeof exception.description === "string"
          ? exception.description
          : typeof details.text === "string"
            ? details.text
            : "Uncaught error";
      return { at: Date.now(), kind: "error", text };
    }
    case "Log.entryAdded": {
      const entry = record(p.entry);
      return {
        at: Date.now(),
        kind: "log",
        level: typeof entry.level === "string" ? entry.level : undefined,
        text: typeof entry.text === "string" ? entry.text : "",
        url: typeof entry.url === "string" ? entry.url : undefined,
      };
    }
    case "Network.responseReceived": {
      const response = record(p.response);
      const status = typeof response.status === "number" ? response.status : 0;
      if (status < 400) return null;
      const statusText = typeof response.statusText === "string" ? response.statusText : "";
      return {
        at: Date.now(),
        kind: "network",
        status,
        text: `${status} ${statusText}`.trim(),
        url: typeof response.url === "string" ? response.url : undefined,
      };
    }
    case "Network.loadingFailed": {
      return { at: Date.now(), kind: "network", text: typeof p.errorText === "string" ? p.errorText : "Request failed" };
    }
    default:
      return null;
  }
}
// d~end(+debug_capture)

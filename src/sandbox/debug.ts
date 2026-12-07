export type DebugEntry = {
  at: number;
  kind: "console" | "error" | "network";
  level?: string;
  text: string;
  url?: string;
  status?: number;
};

const LEVELS: Record<string, string> = { "0": "verbose", "1": "info", "2": "warning", "3": "error" };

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

export function consoleEntry(level: unknown, message: unknown): DebugEntry {
  const key = String(level);
  return { at: Date.now(), kind: "console", level: LEVELS[key] ?? key, text: String(message ?? "") };
}

export function errorEntry(text: unknown): DebugEntry {
  return { at: Date.now(), kind: "error", text: String(text || "Error") };
}

export function networkEntry(details: {
  url?: unknown;
  method?: unknown;
  statusCode?: unknown;
  error?: unknown;
}): DebugEntry | null {
  const url = typeof details.url === "string" ? details.url : undefined;
  if (typeof details.error === "string" && details.error && details.error !== "net::OK") {
    return { at: Date.now(), kind: "network", text: details.error, url };
  }
  const status = typeof details.statusCode === "number" ? details.statusCode : 0;
  if (status < 400) return null;
  const method = typeof details.method === "string" ? details.method : "";
  return { at: Date.now(), kind: "network", status, text: `${status} ${method}`.trim(), url };
}
// d~end(+debug_capture)

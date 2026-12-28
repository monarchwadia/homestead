import fs from "node:fs";
import path from "node:path";
import { actionRequiresConfirmation } from "../sandbox/confirmation.ts";
import { validateActionInput } from "../sandbox/input.ts";
import { DebugLog, consoleEntry, errorEntry, networkEntry } from "../sandbox/debug.ts";
import { writeState } from "../store/state.ts";
import type { BrowserWindow, Session } from "electron";
import type { Capability, CapabilityRegistry } from "../sandbox/capability.ts";
import type { AppRecord } from "../store/index.ts";

type PendingResult = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};

type AppOptions = {
  record: AppRecord;
  session: Session;
  dataDir: string;
  codeDir: string;
  state: Record<string, unknown>;
  registry: CapabilityRegistry;
  createWindow: (app: App) => BrowserWindow;
  invokeTimeoutMs?: number;
};

// An action can render frames or read a clip, so the wait is generous.
export const INVOKE_TIMEOUT_MS = 30_000;

export class App {
  readonly record: AppRecord;
  readonly session: Session;

  private readonly dataDir: string;
  private readonly codeDir: string;
  private readonly registry: CapabilityRegistry;
  private readonly createWindow: (app: App) => BrowserWindow;
  private readonly invokeTimeoutMs: number;
  private readonly state: Record<string, unknown>;
  private readonly pendingResults = new Map<string, PendingResult>();
  private readonly pendingConfirms = new Map<string, (ok: boolean) => void>();

  private win: BrowserWindow | null = null;
  private errorText: string | undefined;
  private log = new DebugLog();

  constructor(options: AppOptions) {
    this.record = options.record;
    this.session = options.session;
    this.dataDir = options.dataDir;
    this.codeDir = options.codeDir;
    this.registry = options.registry;
    this.createWindow = options.createWindow;
    this.invokeTimeoutMs = options.invokeTimeoutMs ?? INVOKE_TIMEOUT_MS;
    this.state = options.state;
  }

  get id(): string {
    return this.record.id;
  }

  get name(): string {
    return this.record.name;
  }

  get window(): BrowserWindow | null {
    return this.win;
  }

  get debugLog(): DebugLog {
    return this.log;
  }

  isOpen(): boolean {
    return this.win !== null && !this.win.isDestroyed();
  }

  open(): BrowserWindow {
    if (this.win && !this.win.isDestroyed()) {
      this.win.focus();
      return this.win;
    }

    const win = this.createWindow(this);
    win.webContents.setWebRTCIPHandlingPolicy("disable_non_proxied_udp");
    this.win = win;
    this.log = new DebugLog();
    this.captureDebug(win);
    win.once("closed", () => {
      if (this.win === win) {
        this.win = null;
        this.log = new DebugLog();
        this.registry.clearOnce(this.id);
      }
    });
    return win;
  }

  close(): void {
    this.win?.close();
  }

  // d~start(+reload_app_host, :mcp.reload_app)
  reload(): void {
    if (!this.win) throw new Error(`Application "${this.id}" is not open.`);
    this.win.webContents.reload();
  }
  // d~end(+reload_app_host)

  getState(): Record<string, unknown> {
    return this.state;
  }

  setState(key: string, value: unknown): true {
    this.state[key] = value;
    writeState(this.dataDir, this.state);
    return true;
  }

  reportError(message: unknown): void {
    this.errorText = String(message);
    console.error(`[app ${this.id}] ${this.errorText}`);
  }

  lastError(): string | undefined {
    return this.errorText;
  }

  isGranted(capability: unknown): boolean {
    return this.registry.isGranted(this.id, capability);
  }

  isDenied(capability: unknown): boolean {
    return this.registry.isDenied(this.id, capability);
  }

  grant(capability: unknown): void {
    this.registry.grant(this.id, capability);
  }

  deny(capability: unknown): void {
    this.registry.deny(this.id, capability);
  }

  revoke(capability: unknown): void {
    this.registry.revoke(this.id, capability);
  }

  granted(): Capability[] {
    return this.registry.grantedFor(this.id);
  }

  denied(): Capability[] {
    return this.registry.deniedFor(this.id);
  }

  contract(): unknown {
    try {
      return JSON.parse(fs.readFileSync(path.join(this.codeDir, "homestead.json"), "utf-8"));
    } catch {
      return null;
    }
  }

  // d~start(+invoke_app_host, :mcp.app_invoke)
  async invoke(action: string, input: unknown): Promise<unknown> {
    const win = this.win;
    if (!win) throw new Error(`Application "${this.id}" is not open.`);

    const contract = this.contract();
    const inputError = validateActionInput(contract, action, input);
    if (inputError) throw new Error(inputError);

    if (actionRequiresConfirmation(contract, action)) {
      const ok = await this.confirm("Confirm action", `The agent asks to run "${action}".`);
      if (!ok) throw new Error("The user canceled the action.");
    }

    const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingResults.delete(id);
        reject(new Error("The application did not answer in time."));
      }, this.invokeTimeoutMs);
      this.pendingResults.set(id, { resolve, reject, timer });
      win.webContents.send("homestead:invoke", { id, action, input });
    });
  }
  // d~end(+invoke_app_host)

  resolveInvoke(message: { id: string; ok: boolean; value?: unknown; error?: string }): boolean {
    const pending = this.pendingResults.get(message.id);
    if (!pending) return false;
    clearTimeout(pending.timer);
    this.pendingResults.delete(message.id);
    if (message.ok) pending.resolve(message.value);
    else pending.reject(new Error(message.error || "The action failed."));
    return true;
  }

  // d~start(+confirm_host, :sandbox.confirmation)
  confirm(title: string, content: string): Promise<boolean> {
    const win = this.win;
    if (!win) return Promise.reject(new Error("Homestead is not connected."));

    const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    return new Promise((resolve) => {
      this.pendingConfirms.set(id, resolve);
      win.webContents.send("homestead:confirm", { id, title, content });
    });
  }
  // d~end(+confirm_host)

  resolveConfirm(message: { id: string; ok: boolean }): boolean {
    const resolve = this.pendingConfirms.get(message.id);
    if (!resolve) return false;
    this.pendingConfirms.delete(message.id);
    resolve(message.ok);
    return true;
  }

  // d~start(+screenshot_app_host, :mcp.screenshot_app)
  async screenshot(): Promise<{ mimeType: string; data: string }> {
    const win = this.win;
    if (!win) throw new Error(`Application "${this.id}" is not open.`);

    // capturePage can fail on the first attempt while the window's visuals are
    // still warming up, so retry a few times before giving up.
    let lastError;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const image = await win.webContents.capturePage();
        return { mimeType: "image/png", data: image.toPNG().toString("base64") };
      } catch (error) {
        lastError = error;
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
    }
    throw lastError;
  }
  // d~end(+screenshot_app_host)

  // d~start(+eval_app_host, :mcp.app_eval)
  async eval(code: string): Promise<unknown> {
    const win = this.win;
    if (!win) throw new Error(`Application "${this.id}" is not open.`);
    const prefix = `app://${this.id}/`;
    const frame = win.webContents.mainFrame.frames.find((candidate) => candidate.url.startsWith(prefix));
    if (!frame) throw new Error(`Application "${this.id}" is not ready.`);

    const value = await frame.executeJavaScript(code, true);
    try {
      JSON.stringify(value);
      return value;
    } catch {
      return String(value);
    }
  }
  // d~end(+eval_app_host)

  // d~start(+debug_capture_host, :sandbox.debug_capture)
  private captureDebug(win: BrowserWindow): void {
    const log = this.log;
    const appSession = win.webContents.session;
    const urls = { urls: ["http://*/*", "https://*/*"] };

    // console-message sees the app's frame too, unlike a debugger attached to
    // the shell, because the app runs in a cross-origin iframe.
    const onConsole = (_event: unknown, level: unknown, message: unknown) => log.push(consoleEntry(level, message));
    const onFail = (_event: unknown, code: unknown, description: unknown) =>
      log.push(errorEntry(`Failed to load: ${String(description || code)}`));
    const onGone = (_event: unknown, details: { reason?: string }) =>
      log.push(errorEntry(`Renderer gone: ${details?.reason || "unknown"}`));
    const onCompleted = (details: Parameters<typeof networkEntry>[0]) => {
      const entry = networkEntry(details);
      if (entry) log.push(entry);
    };
    const onError = (details: Parameters<typeof networkEntry>[0]) => {
      const entry = networkEntry(details);
      if (entry) log.push(entry);
    };

    win.webContents.on("console-message", onConsole);
    win.webContents.on("did-fail-load", onFail);
    win.webContents.on("render-process-gone", onGone);
    appSession.webRequest.onCompleted(urls, onCompleted);
    appSession.webRequest.onErrorOccurred(urls, onError);

    win.webContents.once("destroyed", () => {
      win.webContents.removeListener("console-message", onConsole);
      win.webContents.removeListener("did-fail-load", onFail);
      win.webContents.removeListener("render-process-gone", onGone);
      appSession.webRequest.onCompleted(urls, null);
      appSession.webRequest.onErrorOccurred(urls, null);
    });
  }
  // d~end(+debug_capture_host)
}

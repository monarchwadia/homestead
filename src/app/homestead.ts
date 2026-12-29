import {
  app as electronApp,
  BrowserWindow,
  clipboard,
  desktopCapturer,
  dialog,
  ipcMain,
  session as electronSession,
  shell,
} from "electron";
import type { OpenDialogOptions, Session, WebContents } from "electron";
import fs from "node:fs";
import path from "node:path";
import { App } from "./app.ts";
import {
  CapabilityRegistry,
  capabilityStates,
  declaredCapabilities,
  isCapability,
  permissionRows,
  type Capability,
  type CapabilityState,
  type PermissionRow,
} from "../sandbox/capability.ts";
import { readCapabilities, writeCapabilities } from "../sandbox/capability_store.ts";
import { sanitizeFileName, toBytes } from "../sandbox/save.ts";
import { ConsentBroker } from "./consent.ts";
import type { PermissionRequest } from "./consent.ts";
import { SourcePicker } from "./source_picker.ts";
import type { ScreenSource, SourcePickRequest } from "./source_picker.ts";
import { createAppWindow } from "../sandbox/app_window.ts";
import { hardenSession, allowPermission } from "../sandbox/security.ts";
import { captureStreams } from "./capture_streams.ts";
import { registerContentProtocols } from "../sandbox/protocol.ts";
import { connectOrigins } from "../sandbox/capability.ts";
import {
  listApps as storeListApps,
  createApp as storeCreateApp,
  getApp as storeGetApp,
  setAppCard as storeSetAppCard,
  archiveApp as storeArchiveApp,
  rootDir,
  dataDir,
  codeDir,
} from "../store/index.ts";
import { readState } from "../store/state.ts";
import { readAccount, saveAccount, clearAccount, signInToSite, createAccountOnSite, siteBaseUrl } from "./account.ts";
import { importUrlFromLink } from "./deep_link.ts";
import type { Account } from "./account.ts";
import { exportApp as storeExportApp, importApp as storeImportApp } from "../store/archive.ts";
import { createSplashWindow } from "../splash/window.ts";
import { printLaunchBanner } from "../dev/index.ts";
import { createTools } from "../mcp/tools.ts";
import { startMcpHost } from "../mcp/host.ts";
import { loadPort, savePort } from "../mcp/port.ts";
import { deriveAgentState } from "../mcp/status.ts";
import type { AgentState } from "../mcp/status.ts";
import { normalizeCardPatch, resolveCard } from "../store/card.ts";
import type { AppCard } from "../store/card.ts";
import type { AppRecord } from "../store/index.ts";

type AgentStatus = {
  state: AgentState;
  url: string | null;
  port: number;
  error: { message: string } | null;
};

type AgentHost = Awaited<ReturnType<typeof startMcpHost>>;
type InvokeResult = { id: string; ok: boolean; value?: unknown; error?: string };

type SaveDialogOptions = {
  title: string;
  defaultPath: string;
  filters: Array<{ name: string; extensions: string[] }>;
};
type SaveDialogResult = { canceled: boolean; filePath?: string };
type SaveDialog = (win: BrowserWindow | null, options: SaveDialogOptions) => Promise<SaveDialogResult>;
type HomesteadOptions = { saveDialog?: SaveDialog };
type PublishedApp = {
  id: string;
  name: string;
  url: string;
  card: AppCard;
  description: string;
  visibility: "public" | "link" | "private";
  claps: number;
  hidden: boolean;
};
type PublishedPermissionRow = {
  name: Capability;
  label: string;
  description: string;
  icon: string;
  declared: boolean;
  granted: boolean;
  denied: boolean;
  once: boolean;
};
type PublishedPermissions = {
  description: string;
  rows: PublishedPermissionRow[];
  origins: string[];
};

export class Homestead {
  private readonly registry = new CapabilityRegistry();
  private readonly apps = new Map<string, App>();
  private readonly recording = new Set<string>();
  private account: Account | null = null;

  private agentHost: AgentHost | null = null;
  private agentError: { message: string } | null = null;
  private agentAttaching = false;
  private agentTargetPort: number | null = null;
  private splash: BrowserWindow | null = null;
  private readonly consent = new ConsentBroker({
    isTrusted: (sender) => this.splash !== null && sender === this.splash.webContents,
    ask: (request) => this.showPermissionPrompt(request),
  });
  private readonly picker = new SourcePicker({
    isTrusted: (sender) => this.splash !== null && sender === this.splash.webContents,
    ask: (request) => this.showSourcePicker(request),
  });
  private readonly saveDialog: SaveDialog;

  constructor(options: HomesteadOptions = {}) {
    this.saveDialog =
      options.saveDialog ??
      ((win, dialogOptions) =>
        win ? dialog.showSaveDialog(win, dialogOptions) : dialog.showSaveDialog(dialogOptions));
  }

  start(): void {
    this.registry.restore(readCapabilities(this.capabilityFile()));
    this.account = readAccount(this.accountFile());
  }

  private capabilityFile(): string {
    return path.join(electronApp.getPath("userData"), "capabilities.json");
  }

  private accountFile(): string {
    return path.join(electronApp.getPath("userData"), "account.json");
  }

  private saveGrants(): void {
    writeCapabilities(this.capabilityFile(), this.registry.snapshot());
  }

  private isLauncher(sender: WebContents): boolean {
    return this.splash !== null && sender === this.splash.webContents;
  }

  registerIpc(): void {
    ipcMain.handle("homestead:version", () => electronApp.getVersion());
    ipcMain.handle("homestead:list-apps", () => this.listApps());
    ipcMain.handle("homestead:create-app", (_event, name: string) => this.createApp(name));
    ipcMain.handle("homestead:set-app-card", (_event, id: string, patch: Partial<AppCard>) =>
      this.setAppCard(id, patch),
    );
    ipcMain.handle("homestead:export-app", (event, id: string) =>
      this.exportApp(BrowserWindow.fromWebContents(event.sender), id),
    );
    // d~start(+publish_ipc, :main.account_session)
    ipcMain.handle("homestead:publish-status", (event, id: unknown) => this.publishStatus(event.sender, id));
    ipcMain.handle("homestead:publish-app", (event, id: unknown, visibility: unknown) =>
      this.publishApp(event.sender, id, visibility),
    );
    // d~end(+publish_ipc)
    // d~start(+published_ipc, :manage-apps.own_published_apps, :splash.published_apps)
    ipcMain.handle("homestead:published-apps", (event) => this.publishedApps(event.sender));
    ipcMain.handle("homestead:delete-published", (event, id: unknown) =>
      this.deletePublished(event.sender, id),
    );
    ipcMain.handle("homestead:open-published", (event, url: unknown) => this.openPublished(event.sender, url));
    // d~end(+published_ipc)
    // d~start(+published_permissions_ipc, :manage-apps.published_permissions, :splash.published_permissions)
    ipcMain.handle("homestead:published-permissions", (event, id: unknown) =>
      this.publishedPermissions(event.sender, id),
    );
    ipcMain.handle(
      "homestead:set-published-permission",
      (event, id: unknown, capability: unknown, action: unknown) =>
        this.setPublishedPermission(event.sender, id, capability, action),
    );
    // d~end(+published_permissions_ipc)
    ipcMain.handle("homestead:import-app", (event) => this.importApp(BrowserWindow.fromWebContents(event.sender)));
    // d~start(+app_import_url_ipc, :manage-apps.edit_app, :main.app_links, :splash.launch_menu)
    ipcMain.handle("homestead:import-app-url", (event, rawUrl: unknown) => {
      if (!this.isLauncher(event.sender)) throw new Error("Only Homestead can import an app link.");
      return this.importAppFromUrl(rawUrl);
    });
    // d~end(+app_import_url_ipc)
    ipcMain.handle("homestead:archive-app", (_event, id: string, archived: boolean) => this.archiveApp(id, archived));
    ipcMain.handle("homestead:sign-in", (event, username: unknown, password: unknown) =>
      this.signIn(event.sender, username, password),
    );
    ipcMain.handle("homestead:sign-out", (event) => this.signOut(event.sender));
    // d~start(+account_signup_ipc, :main.account_session, :manage-account.account_access, :splash.account_control)
    ipcMain.handle("homestead:sign-up", (event, username: unknown, password: unknown) =>
      this.signUp(event.sender, username, password),
    );
    // d~end(+account_signup_ipc)
    ipcMain.handle("homestead:account", () => this.accountInfo());
    ipcMain.handle("homestead:open-app", (_event, id: string) => this.openApp(id));
    ipcMain.handle("homestead:request-capability", (event, name: unknown) =>
      this.requestCapability(event.sender, name),
    );
    ipcMain.handle("homestead:app-capabilities", (event) => this.appCapabilityStates(event.sender));
    ipcMain.handle("homestead:app-permission-rows", (event) => this.appPermissionRows(event.sender));
    ipcMain.handle("homestead:app-permissions", (event, appId: unknown) =>
      this.appPermissions(event.sender, appId),
    );
    ipcMain.handle("homestead:permissions-overview", (event) => this.permissionsOverview(event.sender));
    ipcMain.handle("homestead:stop-recording", (event, appId: unknown) => this.stopRecording(event.sender, appId));
    ipcMain.handle("homestead:grant-capability", (event, appId: unknown, capability: unknown) =>
      this.grantCapability(event.sender, appId, capability),
    );
    ipcMain.handle("homestead:reset-capability", (event, appId: unknown, capability: unknown) =>
      this.resetCapability(event.sender, appId, capability),
    );
    ipcMain.handle("homestead:revoke-capability", (event, appId: unknown, capability: unknown) =>
      this.revokeCapability(event.sender, appId, capability),
    );
    ipcMain.handle("homestead:open-permissions", (event) => this.openPermissions(event.sender));
    ipcMain.handle("homestead:save-file", (event, name: unknown, mimeType: unknown, data: unknown) =>
      this.saveFile(event.sender, name, mimeType, data),
    );
    ipcMain.on("homestead:permission-result", (event, message: { id: string; decision?: unknown }) =>
      this.resolvePermission(event.sender, message),
    );
    ipcMain.on("homestead:source-pick-result", (event, message: { id: string; sourceId?: string | null }) =>
      this.resolveSourcePick(event.sender, message),
    );

    // d~start(+app_devtools, :sandbox.devtools)
    ipcMain.on("homestead:toggle-devtools", (event) => this.toggleDevtools(event.sender));
    // d~end(+app_devtools)

    ipcMain.on("homestead:go-home", (event) => this.goHome(event.sender));
    ipcMain.handle("homestead:agent-info", () => this.agentStatus());
    ipcMain.handle("homestead:set-agent-port", (_event, port: unknown) => this.setAgentPort(port));
    ipcMain.handle("homestead:copy", (_event, text: unknown) => {
      clipboard.writeText(String(text ?? ""));
      return true;
    });
    ipcMain.on("homestead:invoke-result", (event, message: InvokeResult) => this.resolveInvoke(event.sender, message));
    ipcMain.on("homestead:confirm-result", (event, message: { id: string; ok: boolean }) =>
      this.resolveConfirm(event.sender, message),
    );
    ipcMain.on("homestead:app-error", (event, _app: string, message: string) =>
      this.reportAppError(event.sender, message),
    );
    ipcMain.handle("homestead:get-state", (_event, id: string) => this.getAppState(id));
    ipcMain.handle("homestead:set-state", (_event, id: string, key: string, value: unknown) =>
      this.setAppState(id, key, value),
    );
  }

  // d~start(+composition_root, :main.composition_root)
  private appFor(record: AppRecord): App {
    const existing = this.apps.get(record.id);
    if (existing) return existing;

    const data = dataDir(record.id);
    const app = new App({
      record,
      session: this.sessionFor(record.id),
      dataDir: data,
      codeDir: codeDir(record.id),
      state: readState(data),
      registry: this.registry,
      createWindow: (instance) => {
        const win = createAppWindow(instance.record, instance.session);
        win.once("closed", () => this.recording.delete(instance.id));
        return win;
      },
    });
    this.apps.set(record.id, app);
    return app;
  }
  // d~end(+composition_root)

  private sessionFor(id: string): Session {
    const appSession = electronSession.fromPartition(`persist:homestead-app-${id}`);
    const isGranted = (capability: string) => this.apps.get(id)?.isGranted(capability) === true;
    const allowed = (permission: string, mediaTypes: string[] = []) =>
      allowPermission(isGranted, permission, mediaTypes);

    hardenSession(appSession, allowed);
    registerContentProtocols(appSession, { isGrantedFor: (_appId, capability) => isGranted(capability) });
    appSession.setDisplayMediaRequestHandler(async (request, callback) => {
      if (!allowed("display-capture")) {
        callback(null);
        return;
      }

      const sources = await desktopCapturer.getSources({
        types: ["screen", "window"],
        thumbnailSize: { width: 160, height: 90 },
      });
      const list: ScreenSource[] = sources.map((source) => ({
        id: source.id,
        name: source.name,
        kind: source.id.startsWith("screen:") ? "screen" : "window",
        thumbnail: source.thumbnail.toDataURL(),
      }));
      if (list.length === 0) {
        callback(null);
        return;
      }

      const chosen = await this.picker.pick(list);
      const source = sources.find((candidate) => candidate.id === chosen);
      if (source) {
        this.recording.add(id);
        this.apps.get(id)?.window?.webContents.send("homestead:recording", { active: true });
        this.broadcastAppsChanged();
      }
      callback(captureStreams(source, request.audioRequested, isGranted("capture.audio.system")));
    });
    return appSession;
  }

  private appForId(id: string): App {
    const record = storeGetApp(id);
    if (!record) throw new Error("Unknown application.");
    return this.appFor(record);
  }

  private appForSender(sender: WebContents): App | null {
    for (const app of this.apps.values()) {
      if (app.window?.webContents === sender) return app;
    }
    return null;
  }

  listApps() {
    return storeListApps();
  }

  createApp(name: string): AppRecord {
    const record = storeCreateApp(name);
    this.appFor(record).open();
    this.broadcastAppsChanged();
    return record;
  }

  openApp(id: string): AppRecord | null {
    const record = storeGetApp(id);
    if (!record) return null;
    this.appFor(record).open();
    return record;
  }

  async requestCapability(sender: WebContents, name: unknown): Promise<CapabilityState> {
    const app = this.appForSender(sender);
    if (!app) throw new Error("Unknown application.");
    if (!isCapability(name)) throw new Error("Unknown capability.");
    if (app.isGranted(name)) return "approved";
    if (app.isDenied(name)) return "permanently-denied";

    const origins = name === "connect" ? this.connectOriginsFor(app.id) : undefined;
    const decision = await this.consent.request(app.id, app.name, name, origins);
    if (decision === "allow") {
      app.grant(name);
      this.saveGrants();
      this.broadcastAppsChanged();
      this.broadcastCapability(app.id, name, "approved");
      if (name === "connect" && app.isOpen()) app.reload();
      return "approved";
    }
    if (decision === "allow-once") {
      this.registry.grantOnce(app.id, name);
      this.broadcastAppsChanged();
      this.broadcastCapability(app.id, name, "approved");
      if (name === "connect" && app.isOpen()) app.reload();
      return "approved";
    }
    if (decision === "deny-forever") {
      app.deny(name);
      this.saveGrants();
      this.broadcastAppsChanged();
      this.broadcastCapability(app.id, name, "permanently-denied");
      return "permanently-denied";
    }
    return "denied";
  }

  revokeCapability(sender: WebContents, appId: unknown, capability: unknown): true {
    if (!this.isLauncher(sender)) throw new Error("Only Homestead can change permissions.");
    if (typeof appId !== "string" || !storeGetApp(appId)) throw new Error("Unknown application.");
    if (!isCapability(capability)) throw new Error("Unknown capability.");

    const wasRecording = this.recording.has(appId);
    this.registry.revoke(appId, capability);
    this.saveGrants();
    this.recording.delete(appId);
    this.broadcastAppsChanged();
    this.broadcastCapability(appId, capability, "permanently-denied");

    const app = this.apps.get(appId);
    if ((wasRecording || capability === "connect") && app?.isOpen()) app.reload();
    return true;
  }

  // d~start(+write_file_host, :sandbox.write_file)
  async saveFile(
    sender: WebContents,
    name: unknown,
    mimeType: unknown,
    data: unknown,
  ): Promise<{ canceled: boolean; filePath?: string }> {
    const app = this.appForSender(sender);
    if (!app) throw new Error("Unknown application.");

    const fileName = sanitizeFileName(name);
    const bytes = toBytes(data);
    const extension = path.extname(fileName).slice(1) || "bin";
    const label = mimeType === "video/mp4" ? "MP4 video" : "File";
    const result = await this.saveDialog(app.window, {
      title: "Save file",
      defaultPath: fileName,
      filters: [{ name: label, extensions: [extension] }],
    });
    if (result.canceled || !result.filePath) return { canceled: true };
    fs.writeFileSync(result.filePath, bytes);
    return { canceled: false, filePath: result.filePath };
  }
  // d~end(+write_file_host)

  private connectOriginsFor(id: string): string[] {
    const record = storeGetApp(id);
    if (!record) return [];
    try {
      const contract = JSON.parse(fs.readFileSync(path.join(codeDir(id), "homestead.json"), "utf-8"));
      return connectOrigins(contract);
    } catch {
      return [];
    }
  }

  declaredCapabilities(id: string): Capability[] {
    const record = storeGetApp(id);
    if (!record) throw new Error("Unknown application.");
    try {
      const contract = JSON.parse(fs.readFileSync(path.join(codeDir(id), "homestead.json"), "utf-8"));
      return declaredCapabilities(contract);
    } catch {
      return [];
    }
  }

  appPermissions(sender: WebContents, appId: unknown): PermissionRow[] {
    if (!this.isLauncher(sender)) throw new Error("Only Homestead can read permissions.");
    if (typeof appId !== "string" || !storeGetApp(appId)) throw new Error("Unknown application.");
    return permissionRows(
      this.declaredCapabilities(appId),
      this.registry.grantedFor(appId),
      this.registry.deniedFor(appId),
      this.registry.onceFor(appId),
    );
  }

  appPermissionRows(sender: WebContents): PermissionRow[] {
    const app = this.appForSender(sender);
    if (!app) throw new Error("Unknown application.");
    return permissionRows(
      this.declaredCapabilities(app.id),
      this.registry.grantedFor(app.id),
      this.registry.deniedFor(app.id),
      this.registry.onceFor(app.id),
    );
  }

  appCapabilityStates(sender: WebContents): Record<Capability, CapabilityState> {
    const app = this.appForSender(sender);
    if (!app) throw new Error("Unknown application.");
    return capabilityStates(this.registry, app.id);
  }

  private broadcastCapability(appId: string, capability: Capability, state: CapabilityState): void {
    this.apps.get(appId)?.window?.webContents.send("homestead:capability-changed", {
      name: capability,
      state,
    });
  }

  permissionsOverview(
    sender: WebContents,
  ): Array<{ id: string; name: string; rows: PermissionRow[]; recording: boolean }> {
    if (!this.isLauncher(sender)) throw new Error("Only Homestead can read permissions.");
    return storeListApps()
      .filter((record) => record.archived !== true)
      .map((record) => ({
        id: record.id,
        name: record.name,
        rows: permissionRows(
          this.declaredCapabilities(record.id),
          this.registry.grantedFor(record.id),
          this.registry.deniedFor(record.id),
          this.registry.onceFor(record.id),
        ),
        recording: this.recording.has(record.id) && this.isOpen(record.id),
      }));
  }

  stopRecording(sender: WebContents, appId: unknown): true {
    if (!this.isLauncher(sender)) throw new Error("Only Homestead can stop a capture.");
    if (typeof appId !== "string" || !storeGetApp(appId)) throw new Error("Unknown application.");
    this.recording.delete(appId);
    if (this.isOpen(appId)) this.reloadApp(appId);
    this.broadcastAppsChanged();
    return true;
  }

  grantCapability(sender: WebContents, appId: unknown, capability: unknown): true {
    if (!this.isLauncher(sender)) throw new Error("Only Homestead can change permissions.");
    if (typeof appId !== "string" || !storeGetApp(appId)) throw new Error("Unknown application.");
    if (!isCapability(capability)) throw new Error("Unknown capability.");
    this.registry.grant(appId, capability);
    this.saveGrants();
    this.broadcastAppsChanged();
    this.broadcastCapability(appId, capability, "approved");
    if (capability === "connect" && this.isOpen(appId)) this.reloadApp(appId);
    return true;
  }

  resetCapability(sender: WebContents, appId: unknown, capability: unknown): true {
    if (!this.isLauncher(sender)) throw new Error("Only Homestead can change permissions.");
    if (typeof appId !== "string" || !storeGetApp(appId)) throw new Error("Unknown application.");
    if (!isCapability(capability)) throw new Error("Unknown capability.");
    const wasRecording = this.recording.has(appId);
    this.registry.clearOne(appId, capability);
    this.saveGrants();
    this.recording.delete(appId);
    this.broadcastAppsChanged();
    this.broadcastCapability(appId, capability, "denied");
    const app = this.apps.get(appId);
    if ((wasRecording || capability === "connect") && app?.isOpen()) app.reload();
    return true;
  }

  openPermissions(sender: WebContents): boolean {
    const app = this.appForSender(sender);
    if (!app) return false;
    void this.ensureLauncher()
      .then((win) => {
        win.webContents.send("homestead:open-permissions", { appId: app.id });
      })
      .catch(() => {});
    return true;
  }

  resolvePermission(sender: WebContents, message: { id: string; decision?: unknown }): void {
    this.consent.resolve(sender, message);
  }

  resolveSourcePick(sender: WebContents, message: { id: string; sourceId?: string | null }): void {
    this.picker.resolve(sender, message);
  }

  private async ensureLauncher(): Promise<BrowserWindow> {
    const win = this.splash;
    if (win && !win.isDestroyed()) {
      if (win.webContents.isLoading()) {
        await new Promise<void>((resolve) => {
          win.webContents.once("did-finish-load", () => resolve());
        });
      }
      win.focus();
      return win;
    }

    const opened = this.launch();
    if (opened.webContents.isLoading()) {
      await new Promise<void>((resolve) => {
        opened.webContents.once("did-finish-load", () => resolve());
      });
    }
    opened.focus();
    return opened;
  }

  private showPermissionPrompt(request: PermissionRequest): void {
    void this.ensureLauncher()
      .then((win) => {
        win.webContents.send("homestead:permission-request", request);
      })
      .catch(() => {
        this.consent.denyAll();
      });
  }

  private showSourcePicker(request: SourcePickRequest): void {
    void this.ensureLauncher()
      .then((win) => {
        win.webContents.send("homestead:source-pick-request", request);
      })
      .catch(() => {
        this.picker.cancelAll();
      });
  }

  setAppCard(id: string, patch: Partial<AppCard>): AppCard {
    const card = storeSetAppCard(id, patch);
    this.broadcastAppsChanged();
    return card;
  }

  archiveApp(id: string, archived: boolean): AppRecord {
    const record = storeArchiveApp(id, archived);
    this.broadcastAppsChanged();
    return record;
  }

  // d~start(+account_session_host, :main.account_session)
  async signIn(sender: WebContents, username: unknown, password: unknown): Promise<{ username: string }> {
    if (!this.isLauncher(sender)) throw new Error("Only Homestead can sign in.");
    const account = await signInToSite(siteBaseUrl(), username, password);
    this.account = account;
    saveAccount(this.accountFile(), account);
    return { username: account.username };
  }

  accountInfo(): { username: string } | null {
    return this.account ? { username: this.account.username } : null;
  }

  signOut(sender: WebContents): { username: null } {
    if (!this.isLauncher(sender)) throw new Error("Only Homestead can sign out.");
    this.forgetAccount();
    return { username: null };
  }

  private forgetAccount(): void {
    this.account = null;
    clearAccount(this.accountFile());
  }
  // d~end(+account_session_host)

  // d~start(+account_signup_host, :main.account_session, :manage-account.account_access, :splash.account_control)
  async signUp(sender: WebContents, username: unknown, password: unknown): Promise<{ username: string }> {
    if (!this.isLauncher(sender)) throw new Error("Only Homestead can create an account.");
    const account = await createAccountOnSite(siteBaseUrl(), username, password);
    this.account = account;
    saveAccount(this.accountFile(), account);
    return { username: account.username };
  }
  // d~end(+account_signup_host)

  // d~start(+publish_app_host, :server.publish, :main.account_session)
  async publishStatus(sender: WebContents, id: unknown): Promise<"public" | "link" | "private" | null> {
    if (!this.isLauncher(sender)) throw new Error("Only Homestead can check publish status.");
    const record = typeof id === "string" ? storeGetApp(id) : null;
    if (!record) throw new Error("Unknown application.");
    const account = this.account;
    if (!account) throw new Error("Sign in to publish.");
    const response = await this.requestForPublish(account, "/api/apps");
    if (!response.ok) throw new Error(`Could not check publish status (${response.status}). Close this sheet and try again.`);
    const manifestId =
      typeof record.publishedId === "string" && /^[a-z0-9][a-z0-9-]{0,47}$/.test(record.publishedId)
        ? record.publishedId
        : record.id;
    const address = `/${account.username}/${manifestId}`;
    const apps = (await response.json()) as Array<{ url: string; visibility: unknown }>;
    const entry = apps.find((app) => new URL(app.url).pathname === address);
    if (!entry) return null;
    const { visibility } = entry;
    if (visibility !== "public" && visibility !== "link" && visibility !== "private") {
      throw new Error("Could not read the app's visibility. Close this sheet and try again.");
    }
    return visibility;
  }

  async publishApp(sender: WebContents, id: unknown, visibility: unknown): Promise<{ url: string }> {
    if (!this.isLauncher(sender)) throw new Error("Only Homestead can publish an application.");
    if (typeof id !== "string" || !storeGetApp(id)) throw new Error("Unknown application.");
    if (visibility !== "public" && visibility !== "link" && visibility !== "private") {
      throw new Error("Visibility must be public, link, or private.");
    }
    const account = this.account;
    if (!account) throw new Error("Sign in to publish.");
    const egg = storeExportApp(rootDir(), id);
    const post = await this.requestForPublish(account, `/api/apps?visibility=${visibility}`, {
      method: "POST",
      body: egg,
      headers: { "content-type": "application/octet-stream" },
    });
    if (!post.ok) {
      const data = (await post.json().catch(() => ({}))) as { error?: string };
      throw new Error(data.error || `The site rejected the upload (${post.status}).`);
    }
    const result = (await post.json()) as { url: string };
    return { url: result.url };
  }

  private async requestForPublish(account: Account, path: string, init?: RequestInit): Promise<Response> {
    const headers = new Headers(init?.headers);
    headers.set("Authorization", `Bearer ${account.token}`);
    let response: Response;
    try {
      response = await fetch(`${siteBaseUrl()}${path}`, { ...init, headers });
    } catch {
      throw new Error("Could not reach the site. Check your connection and try again.");
    }
    if (response.status === 401) {
      if (this.account === account) {
        this.forgetAccount();
        throw new Error("Your sign-in expired. Sign in again to continue.");
      }
      throw new Error("Another account signed in while this request ran. Try again.");
    }
    return response;
  }
  // d~end(+publish_app_host)

  // d~start(+published_apps_host, :manage-apps.own_published_apps, :main.account_session, :server.delete)
  async publishedApps(sender: WebContents): Promise<PublishedApp[]> {
    if (!this.isLauncher(sender)) throw new Error("Only Homestead can list published apps.");
    const account = this.account;
    if (!account) throw new Error("Sign in to see your published apps.");
    const response = await this.requestForPublish(account, "/api/apps");
    if (!response.ok) throw new Error(`Could not load published apps (${response.status}). Try again.`);
    const list: unknown = await response.json();
    if (!Array.isArray(list)) throw new Error("The site sent an invalid app list. Try again.");
    const siteOrigin = new URL(siteBaseUrl()).origin;
    return list.map((raw): PublishedApp => {
      const invalid = () => new Error("The site sent an invalid app entry. Try again.");
      if (!raw || typeof raw !== "object") throw invalid();
      const entry = raw as Record<string, unknown>;
      if (typeof entry.id !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(entry.id)) throw invalid();
      if (typeof entry.name !== "string" || !entry.name.trim()) throw invalid();
      if (typeof entry.url !== "string") throw invalid();
      let url: URL;
      try {
        url = new URL(entry.url);
      } catch {
        throw invalid();
      }
      if (url.origin !== siteOrigin) throw invalid();
      if (entry.visibility !== "public" && entry.visibility !== "link" && entry.visibility !== "private") throw invalid();
      if (typeof entry.claps !== "number" || !Number.isInteger(entry.claps) || entry.claps < 0) throw invalid();
      if (entry.description !== undefined && typeof entry.description !== "string") throw invalid();
      if (entry.hidden !== undefined && typeof entry.hidden !== "boolean") throw invalid();
      if (entry.card !== undefined && (typeof entry.card !== "object" || entry.card === null || Array.isArray(entry.card))) throw invalid();
      const parsedCard = normalizeCardPatch((entry.card as Partial<AppCard> | undefined) ?? {});
      if (parsedCard.error) throw invalid();
      return {
        id: entry.id,
        name: entry.name,
        url: url.href,
        card: resolveCard({ name: entry.name, card: parsedCard.card }),
        description: (entry.description as string | undefined) ?? "",
        visibility: entry.visibility,
        claps: entry.claps,
        hidden: entry.hidden === true,
      };
    });
  }

  async deletePublished(sender: WebContents, id: unknown): Promise<{ ok: true }> {
    if (!this.isLauncher(sender)) throw new Error("Only Homestead can delete a published app.");
    if (typeof id !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(id)) throw new Error("Unknown application.");
    const account = this.account;
    if (!account) throw new Error("Sign in to delete a published app.");
    const response = await this.requestForPublish(account, `/api/apps/${id}`, { method: "DELETE" });
    if (!response.ok) {
      const data = (await response.json().catch(() => ({}))) as { error?: unknown };
      const reason = typeof data.error === "string" && data.error ? data.error : `The site rejected the delete (${response.status}).`;
      throw new Error(reason);
    }
    return { ok: true };
  }

  async openPublished(sender: WebContents, rawUrl: unknown): Promise<{ url: string }> {
    if (!this.isLauncher(sender)) throw new Error("Only Homestead can open a published app.");
    if (typeof rawUrl !== "string") throw new Error("The app's address is invalid.");
    let url: URL;
    try {
      url = new URL(rawUrl);
    } catch {
      throw new Error("The app's address is invalid.");
    }
    if (url.origin !== new URL(siteBaseUrl()).origin) throw new Error("The app's address is invalid.");
    await shell.openExternal(url.href);
    return { url: url.href };
  }
  // d~end(+published_apps_host)

  // d~start(+published_permissions_host, :manage-apps.published_permissions, :main.account_session)
  async publishedPermissions(sender: WebContents, id: unknown): Promise<PublishedPermissions> {
    if (!this.isLauncher(sender)) throw new Error("Only Homestead can read published app permissions.");
    if (typeof id !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(id)) throw new Error("Unknown application.");
    const account = this.account;
    if (!account) throw new Error("Sign in to manage published app permissions.");
    return this.fetchPublishedPermissions(account, id);
  }

  async setPublishedPermission(
    sender: WebContents,
    id: unknown,
    capability: unknown,
    action: unknown,
  ): Promise<{ ok: true }> {
    if (!this.isLauncher(sender)) throw new Error("Only Homestead can change published app permissions.");
    if (typeof id !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(id)) throw new Error("Unknown application.");
    if (!isCapability(capability)) throw new Error("Unknown capability.");
    if (action !== "grant" && action !== "revoke" && action !== "reset") throw new Error("Unknown permission action.");
    const account = this.account;
    if (!account) throw new Error("Sign in to manage published app permissions.");
    const response = await this.requestForPublish(account, `/api/apps/${id}/capabilities`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ capability, action }),
    });
    if (!response.ok) {
      const data = (await response.json().catch(() => ({}))) as { error?: unknown };
      const reason = typeof data.error === "string" && data.error ? data.error : `The site rejected the permission change (${response.status}).`;
      throw new Error(reason);
    }
    return { ok: true };
  }

  private async fetchPublishedPermissions(account: Account, id: string): Promise<PublishedPermissions> {
    const response = await this.requestForPublish(account, `/api/apps/${id}/capabilities`);
    if (!response.ok) {
      const data = (await response.json().catch(() => ({}))) as { error?: unknown };
      const reason = typeof data.error === "string" && data.error ? data.error : `Could not load permissions (${response.status}). Try again.`;
      throw new Error(reason);
    }
    const raw: unknown = await response.json();
    const invalid = () => new Error("The site sent invalid app permissions. Try again.");
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw invalid();
    const entry = raw as Record<string, unknown>;
    if (!Array.isArray(entry.rows)) throw invalid();
    if (entry.description !== undefined && typeof entry.description !== "string") throw invalid();
    if (entry.origins !== undefined && (!Array.isArray(entry.origins) || entry.origins.some((origin) => typeof origin !== "string"))) throw invalid();
    const rows = entry.rows.map((rawRow): PublishedPermissionRow => {
      if (!rawRow || typeof rawRow !== "object" || Array.isArray(rawRow)) throw invalid();
      const row = rawRow as Record<string, unknown>;
      if (!isCapability(row.name)) throw invalid();
      if (typeof row.label !== "string" || typeof row.description !== "string" || typeof row.icon !== "string") throw invalid();
      if (
        typeof row.declared !== "boolean" ||
        typeof row.granted !== "boolean" ||
        typeof row.denied !== "boolean" ||
        typeof row.once !== "boolean"
      ) {
        throw invalid();
      }
      return {
        name: row.name,
        label: row.label,
        description: row.description,
        icon: row.icon,
        declared: row.declared,
        granted: row.granted,
        denied: row.denied,
        once: row.once,
      };
    });
    return {
      description: (entry.description as string | undefined) ?? "",
      rows,
      origins: (entry.origins as string[] | undefined) ?? [],
    };
  }
  // d~end(+published_permissions_host)

  async exportApp(win: BrowserWindow | null, id: string): Promise<{ canceled: boolean; filePath?: string }> {
    const record = storeGetApp(id);
    if (!record) throw new Error("Unknown application.");
    const safeName = record.name.replace(/[\\/:*?"<>|]/g, "").trim() || "application";
    const options = {
      title: "Export application",
      defaultPath: `${safeName}.egg`,
      filters: [{ name: "Homestead app", extensions: ["egg"] }],
    };
    const result = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options);
    if (result.canceled || !result.filePath) return { canceled: true };
    fs.writeFileSync(result.filePath, storeExportApp(rootDir(), id));
    return { canceled: false, filePath: result.filePath };
  }

  private importAppBuffer(buffer: Buffer) {
    const record = storeImportApp(rootDir(), buffer);
    // A shared app never inherits a grant: start it with none, even if its id
    // happens to match an earlier install.
    this.registry.revokeAll(record.id);
    this.saveGrants();
    this.broadcastAppsChanged();
    return record;
  }

  importAppFile(filePath: string) {
    return this.importAppBuffer(fs.readFileSync(filePath));
  }

  // d~start(+app_import_url_host, :manage-apps.edit_app, :main.app_links, :splash.launch_menu)
  async importAppFromUrl(rawUrl: unknown) {
    if (typeof rawUrl !== "string" || !rawUrl.trim()) throw new Error("Paste a valid app link.");
    let url: URL;
    try {
      url = new URL(rawUrl.trim());
    } catch {
      throw new Error("Paste a valid app link.");
    }
    if (url.protocol !== "https:" && !(url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1"))) {
      throw new Error("The app link must use HTTPS.");
    }
    if (url.origin !== new URL(siteBaseUrl()).origin) throw new Error("That app link is not from the Homestead site.");
    if (!/^\/[a-zA-Z0-9_-]{3,32}\/[a-z0-9][a-z0-9-]{0,47}\/egg$/.test(url.pathname)) {
      throw new Error("That is not a Homestead app link.");
    }
    const headers = new Headers();
    if (this.account) headers.set("Authorization", `Bearer ${this.account.token}`);
    let response: Response;
    try {
      response = await fetch(url.href, { headers });
    } catch {
      throw new Error("Could not download the app. Check your connection and try again.");
    }
    if (!response.ok) {
      throw new Error(
        response.status === 404
          ? "Could not download the app. Check the link, or sign in if the app is private."
          : `Could not download the app (${response.status}).`,
      );
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > 300 * 1024 * 1024) throw new Error("That app file is too large to import.");
    return this.importAppBuffer(bytes);
  }

  async importAppLink(rawLink: unknown) {
    const url = importUrlFromLink(rawLink);
    if (!url) throw new Error("That is not a Homestead import link.");
    return this.importAppFromUrl(url);
  }
  // d~end(+app_import_url_host)

  async importApp(win: BrowserWindow | null) {
    const options: OpenDialogOptions = {
      title: "Import application",
      properties: ["openFile"],
      filters: [{ name: "Homestead app", extensions: ["egg"] }],
    };
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return { canceled: true };
    const record = this.importAppFile(result.filePaths[0]);
    return { canceled: false, app: record };
  }

  // d~start(+read_app_state_host, :mcp.app_read_state)
  readAppState(id: string, key: string): Promise<unknown> {
    return this.appForId(id).invoke("__state_get", { key });
  }
  // d~end(+read_app_state_host)

  reloadApp(id: string): void {
    this.recording.delete(id);
    this.appForId(id).reload();
    this.broadcastAppsChanged();
  }

  evalApp(id: string, code: string): Promise<unknown> {
    return this.appForId(id).eval(code);
  }

  screenshotApp(id: string): Promise<{ mimeType: string; data: string }> {
    return this.appForId(id).screenshot();
  }

  debugLog(id: string, limit?: number) {
    const app = this.apps.get(id);
    if (!app || !app.isOpen()) throw new Error(`Application "${id}" is not open.`);
    return app.debugLog.list(limit);
  }

  lastError(id: string): string | undefined {
    return this.apps.get(id)?.lastError();
  }

  isOpen(id: string): boolean {
    return this.apps.get(id)?.isOpen() ?? false;
  }

  isGranted(id: string, capability: unknown): boolean {
    return this.apps.get(id)?.isGranted(capability) ?? false;
  }

  getAppState(id: string): Record<string, unknown> {
    const record = storeGetApp(id);
    if (!record) throw new Error("Unknown application.");
    return this.appFor(record).getState();
  }

  setAppState(id: string, key: string, value: unknown): true {
    const record = storeGetApp(id);
    if (!record) throw new Error("Unknown application.");
    return this.appFor(record).setState(key, value);
  }

  resolveInvoke(sender: WebContents, message: InvokeResult): void {
    this.appForSender(sender)?.resolveInvoke(message);
  }

  resolveConfirm(sender: WebContents, message: { id: string; ok: boolean }): void {
    this.appForSender(sender)?.resolveConfirm(message);
  }

  reportAppError(sender: WebContents, message: unknown): void {
    this.appForSender(sender)?.reportError(message);
  }

  toggleDevtools(sender: WebContents): void {
    BrowserWindow.fromWebContents(sender)?.webContents.toggleDevTools();
  }

  goHome(sender: WebContents): void {
    const win = BrowserWindow.fromWebContents(sender);
    if (win) win.close();
    if (this.splash && !this.splash.isDestroyed()) this.splash.focus();
  }

  broadcastAppsChanged(): void {
    this.broadcast("homestead:apps-changed");
  }

  private broadcastAgentChanged(): void {
    this.broadcast("homestead:agent-changed");
  }

  private broadcast(channel: string): void {
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send(channel);
    }
  }

  agentStatus(): AgentStatus {
    return {
      state: deriveAgentState({
        attaching: this.agentAttaching,
        attached: this.agentHost !== null,
        errored: this.agentError !== null,
      }),
      url: this.agentHost ? this.agentHost.url : null,
      port: this.agentHost ? this.agentHost.port : (this.agentTargetPort ?? loadPort(electronApp.getPath("userData"))),
      error: this.agentError,
    };
  }

  async setAgentPort(port: unknown): Promise<AgentStatus> {
    const value = Number(port);
    if (!Number.isInteger(value) || value < 0 || value > 65535) {
      this.agentError = { message: "Port must be a whole number from 0 to 65535." };
      this.broadcastAgentChanged();
      return this.agentStatus();
    }
    const status = await this.startAgentServerOn(value);
    if (!status.error) savePort(electronApp.getPath("userData"), value);
    return status;
  }

  async startAgentServerOn(port: number): Promise<AgentStatus> {
    this.agentAttaching = true;
    this.agentTargetPort = port;
    this.broadcastAgentChanged();
    if (this.agentHost) {
      await this.agentHost.close();
      this.agentHost = null;
    }

    const tools = createTools({
      root: rootDir(),
      reloadApp: (id) => this.reloadApp(id),
      screenshotApp: (id) => this.screenshotApp(id),
      invokeApp: (id, action, input) => this.appForId(id).invoke(action, input),
      readState: (id, key) => this.readAppState(id, key),
      evalApp: (id, code) => this.evalApp(id, code),
      debugLog: (id, limit) => this.debugLog(id, limit),
      lastError: (id) => this.lastError(id),
      isOpen: (id) => this.isOpen(id),
      appsChanged: () => this.broadcastAppsChanged(),
    });

    try {
      this.agentHost = await startMcpHost({ tools, port });
      this.agentError = null;
    } catch (error) {
      this.agentHost = null;
      const err = error as { code?: string; message?: string };
      this.agentError = {
        message: err.code === "EADDRINUSE" ? `Port ${port} is already in use.` : (err.message ?? String(error)),
      };
    }

    this.agentAttaching = false;
    this.broadcastAgentChanged();
    if (!electronApp.isPackaged && this.agentHost) {
      console.log(`Homestead MCP server: ${this.agentHost.url}`);
    }
    return this.agentStatus();
  }

  async startAgentServer(): Promise<AgentStatus> {
    return this.startAgentServerOn(loadPort(electronApp.getPath("userData")));
  }

  // d~start(+window, :main.main_window)
  launch(): BrowserWindow {
    const splash = createSplashWindow();
    this.splash = splash;
    splash.webContents.once("did-finish-load", () => {
      if (!electronApp.isPackaged) printLaunchBanner();
    });
    splash.once("closed", () => {
      if (this.splash === splash) {
        this.splash = null;
        this.consent.denyAll();
        this.picker.cancelAll();
      }
    });
    return splash;
  }
  // d~end(+window)
}

export function createHomestead(options: HomesteadOptions = {}): Homestead {
  return new Homestead(options);
}

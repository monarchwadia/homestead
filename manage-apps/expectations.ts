export const OWN_APP_ACTIONS = ["Open", "Copy link", "Permissions", "Delete"] as const;

export const VISIBILITY_LABELS = {
  public: "Public",
  link: "Private link",
  private: "Private only",
  hidden: "Hidden from the arcade",
} as const;

export const COPY_LINK_SUCCESS = "Link copied.";
export const EDIT_APP_ACTION = "Edit this app";
export const EDIT_APP_TITLE = "Edit this app";
export const OPEN_IN_HOMESTEAD_ACTION = "Open in Homestead";
export const DOWNLOAD_EGG_ACTION = "Download .egg";
export const DOWNLOAD_HOMESTEAD_ACTIONS = {
  windows: "Download for Windows",
  mac: "Download for macOS",
  linux: "Download for Linux",
} as const;
export const EDIT_APP_STEPS = ["Get Homestead", "Open this app in Homestead", "Edit it with your AI", "Publish it"];
export const PUBLISH_UPDATES_APP = "This updates the live app at the same address.";
export const PUBLISH_MAKES_COPY = "This publishes your own copy under your name. The app on this page does not change.";
export const COPY_APP_LINK_ACTION = "Copy link";
export const PERMISSION_RESET = "Reset";
export const PERMISSION_ON = "Allowed";
export const PERMISSION_OFF = "Off";
export const PERMISSION_EMPTY = "This app has not asked for any permissions.";

export function permissionsTitle(name: string): string {
  return `Permissions — ${name}`;
}

export function visibilityLabel(app: { hidden?: boolean; visibility?: string }): string {
  if (app.hidden) return VISIBILITY_LABELS.hidden;
  return VISIBILITY_LABELS[app.visibility as "public" | "link" | "private"] ?? VISIBILITY_LABELS.public;
}

export function clapLabel(count: number): string {
  return count > 0 ? `👏 ${count}` : "";
}

export function deletePrompt(title: string): string {
  return `Delete "${title}" for everyone? This removes its saved data and permissions and cannot be undone.`;
}

export function deleteSuccess(title: string): string {
  return `Deleted ${title}.`;
}

export function deleteFailure(title: string, reason: string): string {
  return `Could not delete ${title}: ${reason}`;
}

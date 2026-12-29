export const OWN_APP_ACTIONS = ["Open", "Copy link", "Delete"] as const;

export const VISIBILITY_LABELS = {
  public: "Public",
  link: "Private link",
  private: "Private only",
  hidden: "Hidden from the arcade",
} as const;

export const COPY_LINK_SUCCESS = "Link copied.";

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

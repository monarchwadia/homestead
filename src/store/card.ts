export type AppCard = {
  title: string;
  emoji: string;
  textColor: string;
  bgColor: string;
  borderColor: string;
};

const segmenter = new Intl.Segmenter();

// d~start(+app_card, :store.app_card)
export function defaultCard(name: string): AppCard {
  return {
    title: String(name).trim().slice(0, 40) || "Application",
    emoji: "🏡",
    textColor: "#e6edf3",
    bgColor: "#161b22",
    borderColor: "#30363d",
  };
}

export function isEmoji(value: unknown): boolean {
  if (typeof value !== "string" || value.length === 0) return false;
  const graphemes = Array.from(segmenter.segment(value), (part) => part.segment);
  if (graphemes.length !== 1) return false;
  return /\p{Extended_Pictographic}/u.test(graphemes[0]);
}

export function resolveCard(record: { name: string; card?: Partial<AppCard> }): AppCard {
  return { ...defaultCard(record.name), ...(record.card ?? {}) };
}

export function isHexColor(value: unknown): boolean {
  return typeof value === "string" && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value);
}

export function normalizeCardPatch(patch: Partial<AppCard>): { card?: Partial<AppCard>; error?: string } {
  const card: Partial<AppCard> = {};

  if (patch.title !== undefined) {
    if (typeof patch.title !== "string") return { error: "Title must be text." };
    const title = patch.title.trim();
    if (title.length === 0) return { error: "Title cannot be empty." };
    if (title.length > 40) return { error: "Title must be 40 characters or fewer." };
    if (/\p{Cc}/u.test(title)) return { error: "Title cannot contain control characters." };
    card.title = title;
  }

  if (patch.emoji !== undefined) {
    if (!isEmoji(patch.emoji)) return { error: "Emoji must be a single emoji." };
    card.emoji = patch.emoji;
  }

  for (const key of ["textColor", "bgColor", "borderColor"] as const) {
    const value = patch[key];
    if (value !== undefined) {
      if (!isHexColor(value)) return { error: `${key} must be a hex color such as #161b22.` };
      card[key] = value;
    }
  }

  return { card };
}
// d~end(+app_card)

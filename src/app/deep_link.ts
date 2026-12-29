// d~start(+app_import_link_parser, :main.app_links, :manage-apps.edit_app)
export function importUrlFromLink(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  let link: URL;
  try {
    link = new URL(raw);
  } catch {
    return undefined;
  }
  if (link.protocol !== "homestead:" || link.hostname !== "import") return undefined;
  const rawUrl = link.searchParams.get("url");
  if (!rawUrl) return undefined;
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return undefined;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
  return url.href;
}
// d~end(+app_import_link_parser)

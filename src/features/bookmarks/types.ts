export type Bookmark = { id: string; url: string; title: string; tags: string[]; read_at: string | null };

export const siteName = (url: string) => new URL(url).hostname.replace(/^www\./, "");

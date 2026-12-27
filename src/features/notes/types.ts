export type Note = {
  id: string;
  title: string;
  body: string;
  tags: string[];
  pinned_at: string | null;
  version: number;
  updated_at: string;
};

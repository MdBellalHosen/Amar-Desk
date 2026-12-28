export type Project = {
  id: string;
  name: string;
  note: string | null;
  repo_url: string | null;
  live_url: string | null;
  archived_at: string | null;
};
export type ProjectCounts = { todo: number; doing: number; done: number };

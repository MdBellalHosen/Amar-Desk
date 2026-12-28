import { ChevronRight, SquareKanban } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageTitle } from "@/components/page-title";
import { ProjectButton } from "@/features/projects/project-form";
import { getProjectCounts, getProjects } from "@/features/projects/queries";
import type { Project, ProjectCounts } from "@/features/projects/types";
import { requireAdmin } from "@/lib/auth/session";
import { toBanglaDigits } from "@/lib/digits";

export const metadata: Metadata = { title: "Projects" };

export default async function ProjectsPage() {
  await requireAdmin();
  const [projects, counts] = await Promise.all([getProjects(), getProjectCounts()]);
  const active = projects.filter((project) => !project.archived_at);
  const archived = projects.filter((project) => project.archived_at);
  return (
    <>
      <PageTitle title="Projects" back="/more">
        {projects.length === 0 && "একটা project-এর সব কাজ এক board-এ: কী বাকি, কী চলছে, কী শেষ। GitHub আর live link-ও এখানে থাকবে।"}
      </PageTitle>
      <div className="mb-5 px-4 md:px-0">
        <ProjectButton />
      </div>
      {active.length > 0 && <ProjectList projects={active} counts={counts} />}
      {archived.length > 0 && (
        <section aria-labelledby="archived" className="mt-9">
          <h2 id="archived" className="mb-2 px-4 text-xl font-semibold md:px-0">
            তুলে রাখা
          </h2>
          <ProjectList projects={archived} counts={counts} />
        </section>
      )}
    </>
  );
}

function ProjectList({ projects, counts }: { projects: Project[]; counts: Map<string, ProjectCounts> }) {
  return (
    <ul className="khata">
      {projects.map((project) => (
        <li key={project.id}>
          <SquareKanban aria-hidden className="size-5 text-primary" />
          <Link href={`/projects/${project.id}`} className="flex items-center justify-between gap-3">
            <span className="min-w-0">
              <span className="block truncate">{project.name}</span>
              <span className="block text-sm text-muted-foreground">{describe(counts.get(project.id))}</span>
            </span>
            <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function describe(counts?: ProjectCounts): string {
  if (!counts) return "এখনো কোনো কাজ নেই";
  return [
    [counts.doing, "টা চলছে"],
    [counts.todo, "টা বাকি"],
    [counts.done, "টা শেষ"],
  ]
    .filter(([count]) => Number(count) > 0)
    .map(([count, text]) => toBanglaDigits(count) + text)
    .join(", ");
}

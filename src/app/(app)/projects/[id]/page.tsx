import { CodeXml, Globe } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PageTitle } from "@/components/page-title";
import { Button } from "@/components/ui/button";
import { Board } from "@/features/projects/board";
import { ProjectButton } from "@/features/projects/project-form";
import { getProjectCounts, getProjects } from "@/features/projects/queries";
import { getProjectTasks } from "@/features/tasks/queries";
import { requireAdmin } from "@/lib/auth/session";
import { todayInDhaka } from "@/lib/dates";

export const metadata: Metadata = { title: "Project" };

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [projects, tasks, counts] = await Promise.all([getProjects(), getProjectTasks(id), getProjectCounts()]);
  const project = projects.find((item) => item.id === id);
  if (!project) notFound();

  const links = [
    { href: project.repo_url, label: "GitHub", icon: CodeXml },
    { href: project.live_url, label: "Live", icon: Globe },
  ].filter((link) => link.href !== null);

  return (
    <>
      <PageTitle title={project.name} back="/projects" />
      <div className="-mt-3 mb-7 px-4 md:px-0">
        {project.note && <p className="mb-3 whitespace-pre-line text-muted-foreground">{project.note}</p>}
        {links.length > 0 && (
          <div className="mb-1 flex flex-wrap gap-2">
            {links.map(({ href, label, icon: Icon }) => (
              <Button key={label} asChild variant="outline" size="sm">
                <a href={href!} target="_blank" rel="noreferrer">
                  <Icon aria-hidden /> {label}
                </a>
              </Button>
            ))}
          </div>
        )}
        <ProjectButton project={project} />
      </div>
      <Board
        project={project}
        projects={projects}
        tasks={tasks}
        counts={counts.get(id) ?? { todo: 0, doing: 0, done: 0 }}
        today={todayInDhaka()}
      />
    </>
  );
}

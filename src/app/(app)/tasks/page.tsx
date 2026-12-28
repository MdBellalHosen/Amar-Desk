import type { Metadata } from "next";
import { PageTitle } from "@/components/page-title";
import { ViewTabs } from "@/components/view-tabs";
import { getProjects } from "@/features/projects/queries";
import { getDoneTasks, getOpenTasks } from "@/features/tasks/queries";
import { TaskList } from "@/features/tasks/task-list";
import { requireAdmin } from "@/lib/auth/session";
import { todayInDhaka } from "@/lib/dates";

export const metadata: Metadata = { title: "Tasks" };

const EMPTY = {
  today: "আজকের কোনো কাজ বাকি নেই। + button চেপে নতুন কাজ যোগ করুন।",
  upcoming: "সামনে কোনো কাজ নেই। + button চেপে যোগ করুন।",
  done: "শেষ করা কাজ এখানে জমা হবে।",
};

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  await requireAdmin();
  const asked = (await searchParams).view;
  const view = asked === "upcoming" || asked === "done" ? asked : "today";
  const today = todayInDhaka();

  const [open, projects, done] = await Promise.all([getOpenTasks(), getProjects(), view === "done" ? getDoneTasks() : []]);
  // Late tasks belong to today. Tasks without a date wait at the end of Upcoming.
  const dueNow = open.filter((task) => task.due_on !== null && task.due_on <= today);
  const later = open.filter((task) => task.due_on === null || task.due_on > today);
  const tasks = { today: dueNow, upcoming: later, done }[view];

  return (
    <>
      <PageTitle title="Tasks" back="/more" />
      <ViewTabs
        label="Task-এর তালিকা"
        current={view === "today" ? "/tasks" : `/tasks?view=${view}`}
        views={[
          { href: "/tasks", label: "Today", count: dueNow.length },
          { href: "/tasks?view=upcoming", label: "Upcoming", count: later.length },
          { href: "/tasks?view=done", label: "Done" },
        ]}
      />
      {tasks.length > 0 ? (
        <TaskList tasks={tasks} projects={projects} today={today} />
      ) : (
        <p className="px-4 text-muted-foreground md:px-0">{EMPTY[view]}</p>
      )}
    </>
  );
}

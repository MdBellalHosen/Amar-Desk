import { ChevronRight, CircleAlert, Search } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { MarkSlot } from "@/features/attendance/mark-slot";
import { getPlaces, getTodaySlots } from "@/features/attendance/queries";
import { BillList } from "@/features/bills/bill-list";
import { getBills } from "@/features/bills/queries";
import { backupIsDue } from "@/features/backup/queries";
import { getBudgets } from "@/features/budget/queries";
import { budgetText, budgetTone } from "@/features/budget/types";
import { ContactList } from "@/features/contacts/contact-list";
import { getContacts } from "@/features/contacts/queries";
import { nextBirthday } from "@/features/contacts/types";
import { DashboardCards } from "@/features/dashboard/cards";
import { cardOrder } from "@/features/dashboard/order";
import { getExpiringDocuments } from "@/features/documents/queries";
import { ExpiryList } from "@/features/expiry/expiry-list";
import { getExpiries } from "@/features/expiry/queries";
import { TodayHabits } from "@/features/habits/habit-list";
import { getHabitDays, getHabits } from "@/features/habits/queries";
import { LoanList } from "@/features/loans/loan-list";
import { getLoans } from "@/features/loans/queries";
import { Amount } from "@/features/money/amount";
import { getAccounts, getMoneyChoices, getMonthTotals } from "@/features/money/queries";
import { TotalBalance } from "@/features/money/total-balance";
import { getProjects } from "@/features/projects/queries";
import { getSettings } from "@/features/settings/queries";
import { getOpenTasks } from "@/features/tasks/queries";
import { TaskList } from "@/features/tasks/task-list";
import { Button } from "@/components/ui/button";
import { listAuthenticators, requireAdmin } from "@/lib/auth/session";
import { addDays, longDate, monthOf, todayInDhaka, weekdayName } from "@/lib/dates";
import { toBanglaDigits } from "@/lib/digits";

const TASKS_SHOWN = 6;

export default async function HomePage() {
  await requireAdmin();
  const today = todayInDhaka();
  const weekEnd = addDays(today, 7);
  const [
    settings,
    accounts,
    totals,
    slots,
    places,
    tasks,
    projects,
    authenticators,
    backupDue,
    bills,
    choices,
    loans,
    budgets,
    expiries,
    documents,
    allHabits,
    habitDays,
    contacts,
  ] = await Promise.all([
    getSettings(),
    getAccounts(),
    getMonthTotals(monthOf(today)),
    getTodaySlots(),
    getPlaces(),
    getOpenTasks(),
    getProjects(),
    listAuthenticators(),
    backupIsDue(),
    getBills(),
    getMoneyChoices(),
    getLoans(),
    getBudgets(monthOf(today)),
    getExpiries(today, weekEnd),
    getExpiringDocuments(today, weekEnd),
    getHabits(),
    getHabitDays(addDays(today, -6), today),
    getContacts(),
  ]);

  const total = accounts.reduce((sum, account) => sum + account.balance_minor, 0);
  const dueNow = tasks.filter((task) => task.due_on !== null && task.due_on <= today);
  const upcoming = tasks.filter((task) => task.due_on !== null && task.due_on > today && task.due_on <= weekEnd);
  // Late bills and loans stay here until they are paid.
  const billsDue = bills.filter((bill) => bill.next_due_on <= weekEnd);
  const loansDue = loans.filter((loan) => loan.left_minor > 0 && loan.due_on !== null && loan.due_on <= weekEnd);
  const expiring = expiries.length + documents.length > 0;
  const birthdays = contacts
    .filter((contact) => (nextBirthday(contact, today) ?? "9999") <= weekEnd)
    .sort((a, b) => nextBirthday(a, today)!.localeCompare(nextBirthday(b, today)!));
  const quiet = upcoming.length + billsDue.length + loansDue.length + birthdays.length === 0 && !expiring;
  const habits = allHabits.filter((habit) => !habit.archived_at);
  const budgetsNearEnd = budgets.filter((budget) => budgetTone(budget) !== "ok");

  const cards = {
    money: (
      <section aria-labelledby="money" className="px-4 md:px-0">
        <h2 id="money" className="text-lg text-muted-foreground">
          মোট balance
        </h2>
        {accounts.length > 0 ? (
          <>
            <TotalBalance minor={total} hidden={settings.hide_balance} />
            <Link href="/money" className="mt-1 flex min-h-11 items-center gap-6">
              <span>
                <span className="text-sm text-muted-foreground">এই মাসে আয় </span>
                <Amount minor={totals.income_minor} hidden={settings.hide_balance} className="font-medium" />
              </span>
              <span>
                <span className="text-sm text-muted-foreground">ব্যয় </span>
                <Amount minor={totals.expense_minor} hidden={settings.hide_balance} className="font-medium" />
              </span>
              <ChevronRight aria-hidden className="ml-auto size-5 text-muted-foreground" />
            </Link>
            {budgetsNearEnd.map((budget) => (
              <Link key={budget.category_id} href="/budget" className="mt-1 flex min-h-11 items-center gap-2">
                <CircleAlert
                  aria-hidden
                  className={`size-5 shrink-0 ${budgetTone(budget) === "over" ? "text-destructive" : "text-(--chart-expense)"}`}
                />
                <span>
                  {budget.name}-এর budget: {budgetText(budget)}
                </span>
              </Link>
            ))}
          </>
        ) : (
          <Start href="/money" label="প্রথম account যোগ করুন">
            Cash, bKash বা bank যোগ করলে এখানে মোট টাকা দেখাবে।
          </Start>
        )}
      </section>
    ),
    attendance: (
      <section aria-labelledby="attendance" className="px-4 md:px-0">
        <CardHeading id="attendance" title="আজকের attendance" href="/attendance" />
        {slots.length > 0 ? (
          <div className="space-y-5">
            {slots.map((slot) => (
              <MarkSlot key={`${slot.place_id}-${slot.session_no}`} slot={slot} />
            ))}
          </div>
        ) : places.some((place) => !place.archived_at) ? (
          <p className="text-muted-foreground">Routine-এ আজ কোনো class নেই।</p>
        ) : (
          <Start href="/attendance" label="Class যোগ করুন">
            Class বা office-এর routine দিলে এখানে এক tap-এ হাজিরা দেওয়া যাবে।
          </Start>
        )}
      </section>
    ),
    tasks: (
      <section aria-labelledby="tasks">
        <CardHeading id="tasks" title="আজকের কাজ" href="/tasks" className="px-4 md:px-0" />
        {dueNow.length > 0 ? (
          <TaskList tasks={dueNow.slice(0, TASKS_SHOWN)} projects={projects} today={today} />
        ) : (
          <p className="px-4 text-muted-foreground md:px-0">
            {tasks.length > 0 ? "আজকের সব কাজ শেষ।" : "আজ কোনো কাজ নেই। + button চেপে যোগ করুন।"}
          </p>
        )}
        {dueNow.length > TASKS_SHOWN && (
          <Link href="/tasks" className="flex min-h-11 items-center px-4 font-medium text-primary md:px-0">
            আরও {toBanglaDigits(dueNow.length - TASKS_SHOWN)}টা আছে
          </Link>
        )}
      </section>
    ),
    habits: habits.length > 0 && (
      <section aria-labelledby="habits">
        <CardHeading id="habits" title="আজকের habit" href="/habits" className="px-4 md:px-0" />
        <TodayHabits habits={habits} days={habitDays} today={today} />
      </section>
    ),
    upcoming: (
      <section aria-labelledby="upcoming">
        <CardHeading id="upcoming" title="আগামী ৭ দিন" href="/calendar" className="px-4 md:px-0" />
        <div className="[&>.khata+.khata]:border-t-0">
          {billsDue.length > 0 && <BillList bills={billsDue} choices={choices} today={today} />}
          {loansDue.length > 0 && <LoanList loans={loansDue} choices={choices} today={today} />}
          {birthdays.length > 0 && <ContactList contacts={birthdays} today={today} />}
          {expiring && <ExpiryList expiries={expiries} documents={documents} today={today} />}
          {upcoming.length > 0 && <TaskList tasks={upcoming.slice(0, TASKS_SHOWN)} projects={projects} today={today} />}
        </div>
        {quiet && <p className="px-4 text-muted-foreground md:px-0">সামনের ৭ দিনে কিছু নেই।</p>}
      </section>
    ),
  };

  return (
    <>
      <header className="mb-7 flex items-start justify-between px-4 md:px-0">
        <div>
          <p className="text-lg text-muted-foreground">{weekdayName(today)}</p>
          <h1 className="text-3xl font-semibold">{longDate(today)}</h1>
        </div>
        <Button asChild variant="ghost" size="icon" className="-mr-2">
          <Link href="/search" aria-label="সব জায়গায় খুঁজুন">
            <Search aria-hidden />
          </Link>
        </Button>
      </header>

      {authenticators.length < 2 && (
        <Notice href="/setup/backup" action="এখন যোগ করুন">
          Backup authenticator নেই। ফোন হারালে login আটকে যাবে।
        </Notice>
      )}
      {backupDue && (
        <Notice href="/backup" action="এখন backup নিন">
          এক সপ্তাহের মধ্যে কোনো backup নেওয়া হয়নি।
        </Notice>
      )}

      <DashboardCards order={cardOrder(settings.dashboard_order)} cards={cards} />
    </>
  );
}

function CardHeading({ id, title, href, className = "" }: { id: string; title: string; href: string; className?: string }) {
  return (
    <div className={`mb-1.5 flex items-center justify-between ${className}`}>
      <h2 id={id} className="text-xl font-semibold">
        {title}
      </h2>
      <Link href={href} aria-label={`${title}: সব দেখুন`} className="-mr-2 inline-flex min-h-11 items-center px-2 font-medium text-primary">
        সব দেখুন
      </Link>
    </div>
  );
}

function Start({ href, label, children }: { href: string; label: string; children: ReactNode }) {
  return (
    <div className="mt-1 space-y-3">
      <p className="text-muted-foreground">{children}</p>
      <Button asChild size="sm">
        <Link href={href}>{label}</Link>
      </Button>
    </div>
  );
}

/** Something the Admin has to do, not only read. */
function Notice({ href, action, children }: { href: string; action: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="mb-6 flex items-center gap-3 border-y border-destructive/50 bg-card px-4 py-3 md:rounded-md md:border-x"
    >
      <CircleAlert aria-hidden className="size-5.5 shrink-0 text-destructive" />
      <span className="flex-1">
        {children}
        <span className="block font-medium text-primary">{action}</span>
      </span>
      <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
    </Link>
  );
}

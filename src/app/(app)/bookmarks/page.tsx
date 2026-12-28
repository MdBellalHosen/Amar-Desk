import type { Metadata } from "next";
import { PageTitle } from "@/components/page-title";
import { ViewTabs } from "@/components/view-tabs";
import { AddBookmark, BookmarkList } from "@/features/bookmarks/bookmark-list";
import { getBookmarks } from "@/features/bookmarks/queries";
import { requireAdmin } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Bookmarks" };

export default async function BookmarksPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  await requireAdmin();
  const view = (await searchParams).view === "read" ? "read" : "unread";
  const all = await getBookmarks();
  const unread = all.filter((bookmark) => !bookmark.read_at);
  const bookmarks = view === "read" ? all.filter((bookmark) => bookmark.read_at) : unread;
  return (
    <>
      <PageTitle title="Bookmarks" back="/more">
        {all.length === 0 && "পরে পড়ার মতো link এখানে রাখুন। শিরোনাম নিজে থেকে আসবে।"}
      </PageTitle>
      <div className="mb-4 px-4 md:px-0">
        <AddBookmark />
      </div>
      {all.length > 0 && (
        <>
          <ViewTabs
            label="Bookmark-এর তালিকা"
            current={view === "read" ? "/bookmarks?view=read" : "/bookmarks"}
            views={[
              { href: "/bookmarks", label: "পড়ব", count: unread.length },
              { href: "/bookmarks?view=read", label: "পড়া শেষ" },
            ]}
          />
          {bookmarks.length > 0 ? (
            <BookmarkList key={view} bookmarks={bookmarks} />
          ) : (
            <p className="px-4 text-muted-foreground md:px-0">
              {view === "read" ? "পড়া শেষ হলে গোল চিহ্নে চাপুন, এখানে জমবে।" : "পড়ার মতো কিছু বাকি নেই।"}
            </p>
          )}
        </>
      )}
    </>
  );
}

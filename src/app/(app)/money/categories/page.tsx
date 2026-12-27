import type { Metadata } from "next";
import { PageTitle } from "@/components/page-title";
import { CategoryList } from "@/features/money/category-list";
import { getCategories } from "@/features/money/queries";
import { requireAdmin } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Category" };

export default async function CategoriesPage() {
  await requireAdmin();
  const categories = await getCategories();
  return (
    <>
      <PageTitle title="Category" back="/money" />
      {(["expense", "income"] as const).map((kind) => (
        <section key={kind} aria-labelledby={kind} className="mb-9">
          <h2 id={kind} className="mb-2 px-4 text-xl font-semibold md:px-0">
            {kind === "expense" ? "ব্যয়" : "আয়"}
          </h2>
          <CategoryList kind={kind} categories={categories.filter((category) => category.kind === kind)} />
        </section>
      ))}
    </>
  );
}

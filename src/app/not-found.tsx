import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-start justify-center gap-4 px-6">
      <h1 className="text-2xl font-semibold">এই ঠিকানায় কিছু নেই</h1>
      <Button asChild>
        <Link href="/">Home-এ যান</Link>
      </Button>
    </main>
  );
}

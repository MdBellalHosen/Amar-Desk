"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-start justify-center gap-4 px-6">
      <h1 className="text-2xl font-semibold">এই page খোলা গেল না</h1>
      <p className="text-muted-foreground">
        Internet দেখে আবার চেষ্টা করুন। বারবার হলে Supabase dashboard-এ project paused কি না দেখুন।
      </p>
      <Button onClick={retry}>আবার চেষ্টা করুন</Button>
    </main>
  );
}

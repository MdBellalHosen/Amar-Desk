export default function Loading() {
  return (
    <div role="status" className="px-4 md:px-0">
      <span className="sr-only">Load হচ্ছে…</span>
      <div aria-hidden className="motion-safe:animate-pulse">
        <div className="h-9 w-40 rounded-md bg-muted" />
        <div className="mt-6 h-56 rounded-md bg-muted" />
      </div>
    </div>
  );
}

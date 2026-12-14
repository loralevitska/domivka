export default function Loading() {
  return (
    <div role="status" aria-live="polite" className="space-y-4">
      <span className="sr-only">Завантаження…</span>

      <div className="h-8 w-52 animate-pulse rounded-xl bg-forest-800/70" />
      <div className="h-4 w-72 animate-pulse rounded-lg bg-forest-800/50" />

      <div className="grid gap-3 pt-2 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2, 3, 4, 5].map((index) => (
          // Index keys are fine: the skeleton list is static and stateless.
          <div key={index} className="h-24 animate-pulse rounded-2xl bg-forest-800/60" />
        ))}
      </div>
    </div>
  );
}

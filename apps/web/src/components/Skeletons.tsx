"use client";

export function MatchCardSkeleton() {
  return (
    <div className="h-[178px] rounded-lg border border-line bg-white p-3.5 shadow-card animate-pulse flex flex-col justify-between">
      <div className="flex items-center justify-between gap-2">
        <div className="h-3 w-36 rounded bg-surface-hover" />
        <div className="h-4 w-12 rounded-full bg-surface-hover" />
      </div>
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="h-5 w-5 rounded-full bg-surface-hover" />
            <div className="h-3.5 w-24 rounded bg-surface-hover" />
          </div>
          <div className="h-3.5 w-16 rounded bg-surface-hover" />
        </div>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="h-5 w-5 rounded-full bg-surface-hover" />
            <div className="h-3.5 w-24 rounded bg-surface-hover" />
          </div>
          <div className="h-3.5 w-16 rounded bg-surface-hover" />
        </div>
      </div>
      <div className="space-y-2">
        <div className="h-3 w-40 rounded bg-surface-hover" />
        <div className="flex justify-end gap-3 pt-2 border-t border-line">
          <div className="h-3 w-16 rounded bg-surface-hover" />
          <div className="h-3 w-14 rounded bg-surface-hover" />
        </div>
      </div>
    </div>
  );
}

export function NewsCardSkeleton({ featured = false }: { featured?: boolean }) {
  if (featured) {
    return (
      <div className="rounded-lg border border-line bg-white overflow-hidden shadow-card animate-pulse">
        <div className="h-56 sm:h-64 w-full bg-surface-hover" />
        <div className="p-4 space-y-2.5">
          <div className="h-3 w-24 rounded bg-surface-hover" />
          <div className="h-5 w-5/6 rounded bg-surface-hover" />
          <div className="h-3.5 w-full rounded bg-surface-hover" />
          <div className="h-3.5 w-2/3 rounded bg-surface-hover" />
          <div className="pt-2 flex items-center justify-between">
            <div className="h-3 w-32 rounded bg-surface-hover" />
            <div className="h-3 w-24 rounded bg-surface-hover" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-line bg-white overflow-hidden shadow-card animate-pulse flex flex-col">
      <div className="h-36 w-full bg-surface-hover" />
      <div className="p-3.5 space-y-2">
        <div className="h-3 w-20 rounded bg-surface-hover" />
        <div className="h-4 w-full rounded bg-surface-hover" />
        <div className="h-4 w-3/4 rounded bg-surface-hover" />
        <div className="h-3 w-full rounded bg-surface-hover" />
        <div className="pt-2 flex justify-between">
          <div className="h-3 w-20 rounded bg-surface-hover" />
          <div className="h-3 w-16 rounded bg-surface-hover" />
        </div>
      </div>
    </div>
  );
}

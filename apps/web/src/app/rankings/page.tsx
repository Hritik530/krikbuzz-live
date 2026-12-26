import Link from "next/link";
import { Award, ShieldCheck } from "lucide-react";

export default function RankingsPage() {
  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-line bg-white p-4 sm:p-5 shadow-card">
        <h1 className="text-xl font-bold text-ink-primary flex items-center gap-2">
          <Award className="h-5 w-5 text-brand" />
          Cricket Rankings
        </h1>
        <p className="mt-1 text-xs text-ink-secondary">
          Official ICC team and player rankings require a rankings-enabled cricket data provider endpoint.
        </p>
      </div>

      <div className="rounded-lg border border-dashed border-line-strong bg-white p-10 text-center shadow-card">
        <ShieldCheck className="h-9 w-9 mx-auto text-brand mb-2.5" />
        <h2 className="text-base font-bold text-ink-primary">
          Official rankings data is currently unavailable
        </h2>
        <p className="mt-1.5 text-xs text-ink-secondary max-w-lg mx-auto leading-relaxed">
          Krikbuzz Live never publishes fabricated or outdated rankings. Connect a cricket provider plan with rankings API access to populate Test, ODI, and T20I tables automatically.
        </p>
        <div className="mt-4 flex justify-center gap-3">
          <Link
            href="/"
            className="rounded-md bg-brand px-4 py-2 text-xs font-bold text-white hover:bg-brand-dark transition"
          >
            Back to Live Scores
          </Link>
          <Link
            href="/news"
            className="rounded-md border border-line bg-surface-subtle px-4 py-2 text-xs font-bold text-ink-primary hover:border-brand-border hover:text-brand-dark transition"
          >
            Latest Cricket News
          </Link>
        </div>
      </div>
    </div>
  );
}

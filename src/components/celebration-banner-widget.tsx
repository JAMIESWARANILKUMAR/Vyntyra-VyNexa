import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getActiveCelebrationBannerFn } from "@/lib/celebrations.functions";
import { PartyPopper, ExternalLink, X } from "lucide-react";

export function CelebrationBannerWidget() {
  const fetchBanner = useServerFn(getActiveCelebrationBannerFn);
  const [dismissedId, setDismissedId] = useState<string | null>(null);

  const { data: banner } = useQuery({
    queryKey: ["active-celebration-banner"],
    queryFn: () => fetchBanner(),
    staleTime: 60000,
  });

  if (!banner || dismissedId === banner.id) return null;

  return (
    <div className="mb-5 rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 via-white to-orange-50 p-4 sm:p-5 shadow-sm">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="h-10 w-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-xs">
            <PartyPopper className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-600 text-white">
                {banner.event_type} • Vyntyra
              </span>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                {banner.greeting_headline}
              </h3>
            </div>
            <p className="text-xs text-slate-700 mt-1 line-clamp-2">{banner.message_body}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <a
            href={`/celebration/${banner.id}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-black text-white text-xs font-bold transition-colors"
          >
            <ExternalLink className="h-3.5 w-3.5" /> View Animated Greeting
          </a>
          <button
            type="button"
            onClick={() => setDismissedId(banner.id)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            title="Dismiss"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

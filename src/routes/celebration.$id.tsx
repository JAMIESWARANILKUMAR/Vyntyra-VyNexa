import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getPublicCelebrationByIdFn } from "@/lib/celebrations.functions";
import { applyDynamicYear, extractYouTubeId } from "@/lib/indian-festivals";
import { Loader2, PartyPopper } from "lucide-react";

export const Route = createFileRoute("/celebration/$id")({
  head: () => ({ meta: [{ title: "Celebration & Wishes — Vyntyra Consultancy Services" }] }),
  component: PublicCelebrationPage,
});

function PublicCelebrationPage() {
  const { id } = Route.useParams();
  const fetchCelebration = useServerFn(getPublicCelebrationByIdFn);

  const { data: item, isLoading } = useQuery({
    queryKey: ["public-celebration", id],
    queryFn: () => fetchCelebration({ data: { id } }),
  });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-slate-700" />
      </div>
    );
  }

  if (!item) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-center">
        <PartyPopper className="h-10 w-10 text-slate-400 mb-3" />
        <h1 className="text-xl font-bold text-slate-900">Celebration Greeting Not Found</h1>
        <p className="text-sm text-slate-500 mt-1">This greeting link may have been removed or expired.</p>
      </div>
    );
  }

  const yr = new Date().getFullYear();
  const headline = applyDynamicYear(item.greeting_headline, yr);
  const body = applyDynamicYear(item.message_body, yr);
  const animHtml = applyDynamicYear(item.custom_animation_html || "", yr);
  const ytId = extractYouTubeId(item.youtube_url);
  const heroGradient = item.theme_gradient || "linear-gradient(135deg, #0f172a 0%, #312e81 55%, #b45309 100%)";

  return (
    <div className="min-h-screen bg-slate-100 py-8 px-4 flex flex-col items-center">
      <div className="max-w-3xl w-full bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xl">
        {/* Vyntyra Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-white">
          <div className="flex items-center gap-3">
            <img src="/icon-512.png" alt="Vyntyra Logo" className="h-8 w-8 rounded-lg" />
            <div>
              <div className="font-bold text-slate-900 text-sm">Vyntyra Consultancy Services</div>
              <div className="text-[11px] text-slate-500">Project VyNexa • Official Celebrations &amp; Wishes ({yr})</div>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold uppercase">
            {item.event_type}
          </span>
        </div>

        {/* Luxury Gradient Hero + Content */}
        <div className="p-6 space-y-5">
          <div
            className="rounded-2xl p-6 text-center text-white shadow-md"
            style={{ background: heroGradient }}
          >
            <div className="inline-block px-3 py-1 rounded-full bg-white/20 border border-white/30 text-[10px] font-extrabold uppercase tracking-widest mb-2">
              Vyntyra Celebrations • {yr}
            </div>
            <h1 className="text-2xl sm:text-3xl font-black leading-tight">{headline}</h1>
          </div>

          <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed bg-slate-50 border border-slate-200 rounded-xl p-4">
            {body}
          </p>

          {/* Auto-Playing YouTube Video */}
          {ytId && (
            <div className="rounded-2xl overflow-hidden border border-slate-200 bg-black shadow-md aspect-video">
              <iframe
                title={`${item.title} Video`}
                src={`https://www.youtube.com/embed/${ytId}?autoplay=1&mute=1&loop=1&playlist=${ytId}&rel=0`}
                allow="autoplay; encrypted-media; picture-in-picture"
                allowFullScreen
                className="w-full h-full"
              />
            </div>
          )}

          {/* Animated HTML / CSS / JS Card */}
          {animHtml && (
            <iframe
              title={item.title}
              srcDoc={animHtml}
              sandbox="allow-scripts"
              className="w-full h-[430px] rounded-2xl border border-slate-200 bg-white shadow-sm"
            />
          )}

          {/* Founder Signature */}
          <div className="pt-4 border-t border-slate-200">
            <div className="text-xs text-slate-600">Warm Wishes,</div>
            <img src="/signature.png" alt="Founder Signature" className="h-10 my-1.5" />
            <div className="text-sm font-bold text-slate-900">Jami Eswar Anil Kumar</div>
            <div className="text-xs font-semibold text-sky-600">
              Founder &amp; Managing Director • Vyntyra Consultancy Services Pvt. Ltd.
            </div>
          </div>
        </div>

        {/* Vyntyra Footer */}
        <div className="bg-slate-50 px-6 py-4 border-t border-slate-200 text-center text-xs text-slate-500">
          Vyntyra Consultancy Services Pvt. Ltd. &middot; Project VyNexa &middot; portal.vyntyraconsultancyservices.in
        </div>
      </div>
    </div>
  );
}

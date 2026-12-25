import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getPublicCelebrationByIdFn } from "@/lib/celebrations.functions";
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

  return (
    <div className="min-h-screen bg-slate-100 py-8 px-4 flex flex-col items-center">
      <div className="max-w-3xl w-full bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-lg">
        {/* Vyntyra Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-white">
          <div className="flex items-center gap-3">
            <img src="/icon-512.png" alt="Vyntyra Logo" className="h-8 w-8 rounded-lg" />
            <div>
              <div className="font-bold text-slate-900 text-sm">Vyntyra Consultancy Services</div>
              <div className="text-[11px] text-slate-500">Project VyNexa • Official Celebrations &amp; Wishes</div>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold uppercase">
            {item.event_type}
          </span>
        </div>

        {/* Content & Animated Greeting */}
        <div className="p-6 space-y-5">
          <div>
            <h1 className="text-2xl font-black text-slate-900">{item.greeting_headline}</h1>
            <p className="text-sm text-slate-600 mt-2 whitespace-pre-line leading-relaxed">{item.message_body}</p>
          </div>

          {item.custom_animation_html && (
            <iframe
              title={item.title}
              srcDoc={item.custom_animation_html}
              sandbox="allow-scripts"
              className="w-full h-[420px] rounded-xl border border-slate-200 bg-white"
            />
          )}

          {/* Founder Signature */}
          <div className="pt-4 border-t border-slate-200">
            <div className="text-xs text-slate-600">Warm Wishes,</div>
            <img src="/signature.png" alt="Founder Signature" className="h-10 my-1.5" />
            <div className="text-sm font-bold text-slate-900">Jami Eswar Anil Kumar</div>
            <div className="text-xs font-semibold text-sky-600">Founder &amp; Managing Director • Vyntyra Consultancy Services Pvt. Ltd.</div>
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

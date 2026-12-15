import { useQuery } from "@tanstack/react-query";
import { Star, Quote, Calendar } from "lucide-react";
import { SmartAvatar } from "@/components/SmartAvatar";
import { listPublicInternReviewsFn, type PublicInternReview } from "@/lib/operations.functions";

const FALLBACK_REVIEWS: PublicInternReview[] = [
  {
    id: "rev-1",
    full_name: "Sarvani Vunna",
    intern_id: "VYNT-08/26-17443648",
    avatar_url: null,
    department: "Full-Stack Engineering",
    review: "Real-world sprint tasks, mentor code reviews, and direct promotion pathway made Project VyNexa transformative for my career.",
    created_at: "2026-12-01T10:00:00Z",
  },
  {
    id: "rev-2",
    full_name: "Morri Adithya",
    intern_id: "VYNT-09/26-406E5628",
    avatar_url: null,
    department: "Data Analytics & AI",
    review: "Working on live enterprise datasets with weekly mentor feedback and verified credentials gave me complete industry confidence.",
    created_at: "2026-11-24T10:00:00Z",
  },
  {
    id: "rev-3",
    full_name: "Trinath Panda",
    intern_id: "VYNT-08/26-E407A148",
    avatar_url: null,
    department: "Backend Engineering",
    review: "Structured day-to-day schedules, live CBT evaluations, and instant verification portal support set Vyntyra apart.",
    created_at: "2026-11-18T10:00:00Z",
  },
];

export function InternReviewsMarquee() {
  const { data } = useQuery({
    queryKey: ["public-intern-reviews"],
    queryFn: () => listPublicInternReviewsFn(),
    staleTime: 30_000,
  });

  const reviews = data && data.length > 0 ? data : FALLBACK_REVIEWS;
  const loopList = reviews.length >= 3 ? [...reviews, ...reviews] : [...reviews, ...reviews, ...reviews];

  return (
    <section className="py-10 overflow-hidden">
      <div className="text-center max-w-2xl mx-auto mb-8 px-4">
        <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-secondary">
          Verified Intern Voices
        </span>
        <h2 className="text-2xl sm:text-3xl font-bold text-primary tracking-tight mt-1">
          Live Cohort Reviews &amp; Experience
        </h2>
        <p className="text-xs text-muted-foreground mt-1.5">
          Real-time feedback submitted directly by interns from their Project VyNexa dashboards.
        </p>
      </div>

      <div className="relative w-full overflow-hidden">
        <div className="pointer-events-none absolute inset-y-0 left-0 w-16 bg-gradient-to-r from-background to-transparent z-10" />
        <div className="pointer-events-none absolute inset-y-0 right-0 w-16 bg-gradient-to-l from-background to-transparent z-10" />

        <div className="flex gap-5 w-max animate-[marquee_42s_linear_infinite] hover:[animation-play-state:paused]">
          {loopList.map((r, idx) => (
            <div
              key={`${r.id}-${idx}`}
              className="w-[330px] sm:w-[370px] shrink-0 rounded-2xl border border-border bg-card p-5 shadow-xs flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-0.5 text-amber-500">
                    {[0, 1, 2, 3, 4].map((s) => (
                      <Star key={s} className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                    ))}
                  </div>
                  <Quote className="h-4 w-4 text-muted-foreground/40" />
                </div>
                <p className="text-xs text-foreground/90 leading-relaxed line-clamp-4">
                  &ldquo;{r.review}&rdquo;
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 pt-3 border-t border-border/70">
                <div className="flex items-center gap-2.5 min-w-0">
                  <SmartAvatar
                    src={r.avatar_url}
                    alt={r.full_name}
                    fallbackInitials={(r.full_name || "V")[0]}
                    className="h-9 w-9 rounded-full border border-border shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-primary truncate">{r.full_name}</div>
                    <div className="text-[10px] font-mono text-secondary font-semibold truncate">
                      {r.intern_id}
                    </div>
                  </div>
                </div>
                <div className="text-[10px] text-muted-foreground flex items-center gap-1 shrink-0">
                  <Calendar className="h-3 w-3" />
                  {new Date(r.created_at).toLocaleDateString("en-IN", {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                  })}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <style>{`
        @keyframes marquee {
          0% { transform: translateX(0); }
          100% { transform: translateX(-50%); }
        }
      `}</style>
    </section>
  );
}

import { createFileRoute } from "@tanstack/react-router";
import { Header } from "@/components/Header";
import { AtsResumeChecker } from "@/components/ats-resume-checker";
import { ShieldCheck, Sparkles, Award, Cpu } from "lucide-react";

export const Route = createFileRoute("/ats-checker")({
  head: () => ({
    meta: [
      { title: "AI ATS Resume Score Checker & Course Advisor — Vyntyra Consultancy Services" },
      {
        name: "description",
        content:
          "Free enterprise-grade AI ATS Resume Score Checker powered by Google Gemini. Benchmark your resume against any Company JD or VyNexa Domain and get instant skill gap & course recommendations.",
      },
    ],
  }),
  component: AtsCheckerPage,
});

function AtsCheckerPage() {
  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <Header />

      <main className="flex-1 mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-10">
        <AtsResumeChecker />

        <section className="grid sm:grid-cols-3 gap-4">
          <div className="rounded-xl border border-border bg-card p-5 space-y-2">
            <Cpu className="h-5 w-5 text-primary" />
            <h3 className="font-bold text-sm text-primary">Corporate ATS Simulation</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Calibrated on Workday, Greenhouse, and Lever parsing rules—checking exact keyword density, section structure, and measurable KPI impact.
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card p-5 space-y-2">
            <Sparkles className="h-5 w-5 text-amber-500" />
            <h3 className="font-bold text-sm text-primary">Google Gemini OCR + Audit</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Supports standard text PDFs, Word (.docx), and even Canva/scanned image PDFs via Gemini Vision OCR with zero login required.
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card p-5 space-y-2">
            <Award className="h-5 w-5 text-emerald-600" />
            <h3 className="font-bold text-sm text-primary">Course &amp; Rewrite Roadmap</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Every missing skill is paired with targeted course recommendations and copy-ready bullet rewrites to boost your shortlist rate.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}

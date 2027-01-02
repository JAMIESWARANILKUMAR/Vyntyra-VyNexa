import { createFileRoute } from "@tanstack/react-router";
import { Header } from "@/components/Header";
import { AtsResumeChecker } from "@/components/ats-resume-checker";
import { Sparkles, Award, Cpu, ShieldCheck } from "lucide-react";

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

      {/* Signature Corporate Navy/Gold Hero Banner matching Home, About & Careers */}
      <section className="relative overflow-hidden bg-gradient-hero text-primary-foreground py-12 sm:py-16">
        <div className="absolute inset-0 corporate-grid opacity-70 pointer-events-none" />
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="space-y-3 max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-sm border border-gold/40 bg-gold/10 px-3 py-1 text-[11px] font-semibold text-gold uppercase tracking-[0.18em]">
              <Sparkles className="h-3 w-3 text-gold" />
              Vyntyra Career Intelligence Suite
            </div>
            <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-white leading-tight">
              Corporate AI ATS{" "}
              <span className="text-gold">Resume Score Checker</span>
            </h1>
            <p className="text-xs sm:text-sm text-primary-foreground/80 leading-relaxed">
              Calibrated against enterprise Applicant Tracking Systems (Workday, Greenhouse, Lever). Upload your resume to evaluate keyword alignment, formatting parseability, quantified impact, and receive tailored course recommendations.
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5 shrink-0">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" /> Free &amp; Instant
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white">
              <Cpu className="h-3.5 w-3.5 text-gold" /> Gemini AI + OCR
            </span>
          </div>
        </div>
      </section>

      <main className="flex-1 mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 py-10 sm:py-12 space-y-10">
        <AtsResumeChecker />

        <section className="grid sm:grid-cols-3 gap-4">
          <div className="rounded-xl border border-border bg-card p-5 space-y-2 shadow-2xs">
            <Cpu className="h-5 w-5 text-primary" />
            <h3 className="font-bold text-sm text-primary">Corporate ATS Simulation</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Calibrated on Workday, Greenhouse, and Lever parsing rules—checking exact keyword density, section structure, and measurable KPI impact.
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card p-5 space-y-2 shadow-2xs">
            <Sparkles className="h-5 w-5 text-amber-500" />
            <h3 className="font-bold text-sm text-primary">Google Gemini OCR + Audit</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Supports standard text PDFs, Word (.docx), and even Canva/scanned image PDFs via Gemini Vision OCR with zero login required.
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card p-5 space-y-2 shadow-2xs">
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

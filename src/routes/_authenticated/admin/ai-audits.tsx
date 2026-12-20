import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, BookOpen, CalendarClock, FileCheck2, Sparkles, ShieldCheck } from "lucide-react";
import { EmployeeTaskReview } from "@/components/employee-task-review";
import { EmployeeResumeScreener } from "@/components/employee-resume-screener";
import { AdminTaskSlotGenerator } from "@/components/admin-task-slot-generator";

export const Route = createFileRoute("/_authenticated/admin/ai-audits")({
  head: () => ({ meta: [{ title: "AI Audits, Handbooks & Resume Hub — Vyntyra Super Admin" }] }),
  component: SuperAdminAiAuditsHub,
});

function SuperAdminAiAuditsHub() {
  const [tab, setTab] = useState<"task_reviews" | "slot_allocator" | "resume_screener">("task_reviews");

  return (
    <div className="min-h-screen bg-[#050505] text-white">
      <div className="max-w-[1600px] mx-auto px-4 sm:px-8 py-6 space-y-6">
        {/* Header */}
        <div className="rounded-2xl border border-zinc-800 bg-[#0f0f12] p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Link
                to="/admin"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-300 hover:text-white bg-zinc-900 border border-zinc-700 px-2.5 py-1 rounded-lg"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back to Super Admin
              </Link>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white text-black text-[10px] font-black uppercase tracking-wider">
                <ShieldCheck className="h-3 w-3 text-black" /> Super Admin Control
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-white pt-1">
              AI Handbooks, Task Reviews &amp; Resume Analysis Hub
            </h1>
            <p className="text-xs text-zinc-400">
              Central Super Admin console to view, audit, approve/reject, export, email, and delete all uploaded Handbooks, Task Reports, Manual Reviews, CSV Batch Audits, and Day-Wise Resume Screenings.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setTab("task_reviews")}
              className={`h-10 px-4 rounded-xl text-xs font-black flex items-center gap-2 cursor-pointer transition-all ${
                tab === "task_reviews"
                  ? "bg-white text-black shadow-md"
                  : "bg-zinc-900 text-zinc-200 border border-zinc-700 hover:bg-zinc-800"
              }`}
            >
              <BookOpen className="h-4 w-4" />
              Handbooks &amp; Task Reviews
            </button>
            <button
              type="button"
              onClick={() => setTab("slot_allocator")}
              className={`h-10 px-4 rounded-xl text-xs font-black flex items-center gap-2 cursor-pointer transition-all ${
                tab === "slot_allocator"
                  ? "bg-white text-black shadow-md"
                  : "bg-zinc-900 text-zinc-200 border border-zinc-700 hover:bg-zinc-800"
              }`}
            >
              <CalendarClock className="h-4 w-4" />
              Day-Wise Slot Allocator
            </button>
            <button
              type="button"
              onClick={() => setTab("resume_screener")}
              className={`h-10 px-4 rounded-xl text-xs font-black flex items-center gap-2 cursor-pointer transition-all ${
                tab === "resume_screener"
                  ? "bg-white text-black shadow-md"
                  : "bg-zinc-900 text-zinc-200 border border-zinc-700 hover:bg-zinc-800"
              }`}
            >
              <Sparkles className="h-4 w-4" />
              AI Resume Analysis &amp; HR Logs
            </button>
          </div>
        </div>

        {/* Content */}
        {tab === "task_reviews" ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-xs text-zinc-400">
              <FileCheck2 className="h-4 w-4 text-white" />
              Showing all Handbooks, AI vs. Manual Reviews, Handbook Score Drafts, and CSV Batch Audits across all employees.
            </div>
            <EmployeeTaskReview employeeName="Super Admin" interns={[]} />
          </div>
        ) : tab === "slot_allocator" ? (
          <AdminTaskSlotGenerator />
        ) : (
          <EmployeeResumeScreener employeeName="Super Admin" />
        )}
      </div>
    </div>
  );
}

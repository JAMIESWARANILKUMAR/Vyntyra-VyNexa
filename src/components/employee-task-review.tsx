import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  FileCheck2,
  Upload,
  Sparkles,
  CheckCircle2,
  XCircle,
  FileSpreadsheet,
  Clock,
  Mail,
  Trash2,
  Loader2,
  ShieldCheck,
  AlertTriangle,
  FileText,
  Scale,
  Download,
  Search,
  BarChart3,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
} from "recharts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmployeeHandbookAudit } from "@/components/employee-handbook-audit";
import {
  analyzeAndReviewTaskFn,
  processTaskReviewCsvFn,
  listTaskReviewsFn,
  deleteTaskReviewFn,
} from "@/lib/task-review.functions";

interface QuickInternOption {
  id?: string;
  intern_id?: string | null;
  full_name?: string | null;
  email?: string | null;
}

export function EmployeeTaskReview({
  employeeName,
  interns = [],
}: {
  employeeName: string;
  interns?: QuickInternOption[];
}) {
  const qc = useQueryClient();

  // Single Task Audit Form
  const [internId, setInternId] = useState("");
  const [internName, setInternName] = useState("");
  const [internEmail, setInternEmail] = useState("");
  const [taskTitle, setTaskTitle] = useState("");

  const [taskDocName, setTaskDocName] = useState("");
  const [taskDocBase64, setTaskDocBase64] = useState("");
  const [taskDocText, setTaskDocText] = useState("");

  const [manualReviewName, setManualReviewName] = useState("");
  const [manualReviewBase64, setManualReviewBase64] = useState("");
  const [manualReviewText, setManualReviewText] = useState("");

  const [auditing, setAuditing] = useState(false);

  // CSV Batch Upload
  const [csvText, setCsvText] = useState("");
  const [csvFileName, setCsvFileName] = useState("");
  const [processingCsv, setProcessingCsv] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [decisionFilter, setDecisionFilter] = useState<"ALL" | "APPROVED" | "REJECTED" | "CSV_BATCH">("ALL");
  const [studioTab, setStudioTab] = useState<"handbook" | "manual" | "csv" | "history">("handbook");

  const reviewsQ = useQuery({
    queryKey: ["task-review-audits"],
    queryFn: () => listTaskReviewsFn(),
  });

  const records = reviewsQ.data?.records || [];
  const filteredRecords = records.filter((r) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      r.internName.toLowerCase().includes(q) ||
      r.internEmail.toLowerCase().includes(q) ||
      r.internId.toLowerCase().includes(q) ||
      r.taskTitle.toLowerCase().includes(q);
    const matchesFilter =
      decisionFilter === "ALL" ||
      (decisionFilter === "APPROVED" && r.finalDecision === "APPROVED") ||
      (decisionFilter === "REJECTED" && r.finalDecision === "REJECTED") ||
      (decisionFilter === "CSV_BATCH" && r.source === "CSV_BATCH");
    return matchesSearch && matchesFilter;
  });

  const handleExportTaskCsv = () => {
    if (filteredRecords.length === 0) return;
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [
      ["Intern ID", "Intern Name", "Intern Email", "Task Title", "Human %", "AI %", "Final Decision", "Resubmit Due", "Summary"].map(esc).join(","),
      ...filteredRecords.map((r) =>
        [
          r.internId,
          r.internName,
          r.internEmail,
          r.taskTitle,
          r.humanPercent,
          r.aiPercent,
          r.finalDecision,
          r.resubmitDueAt || "",
          r.aiAnalyticsSummary,
        ]
          .map(esc)
          .join(",")
      ),
    ];
    const blob = new Blob([rows.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Vyntyra_Task_Reviews_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${filteredRecords.length} task audits.`);
  };
  const approvedCount = records.filter((r) => r.finalDecision === "APPROVED").length;
  const rejectedCount = records.filter((r) => r.finalDecision === "REJECTED").length;
  const avgHuman =
    records.length > 0
      ? Math.round(records.reduce((s, r) => s + Number(r.humanPercent || 0), 0) / records.length)
      : 0;

  const readUploadFile = async (
    file: File,
    setName: (v: string) => void,
    setB64: (v: string) => void,
    setTxt: (v: string) => void
  ) => {
    setName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || "");
      setB64(res.includes(",") ? res.split(",")[1] : res);
    };
    reader.readAsDataURL(file);

    if (file.type.startsWith("text/") || /\.(txt|md|csv|json|log)$/i.test(file.name)) {
      const txt = await file.text();
      setTxt(txt.slice(0, 14000));
    }
  };

  const handleQuickInternSelect = (selectedEmail: string) => {
    const match = interns.find((i) => i.email === selectedEmail);
    if (!match) return;
    setInternId(match.intern_id || "");
    setInternName(match.full_name || "");
    setInternEmail(match.email || "");
  };

  const handleRunAudit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!internName.trim() || !internEmail.trim() || !taskTitle.trim()) {
      toast.error("Please enter Intern Name, Intern Email, and Task Title.");
      return;
    }
    if (!taskDocBase64 && !taskDocText.trim()) {
      toast.error("Please upload or paste the Intern's Task Report.");
      return;
    }
    if (!manualReviewBase64 && !manualReviewText.trim()) {
      toast.error("Please upload or write your Manual Review Document.");
      return;
    }

    setAuditing(true);
    try {
      const res = await analyzeAndReviewTaskFn({
        data: {
          internId: internId.trim() || "INTERN",
          internName: internName.trim(),
          internEmail: internEmail.trim(),
          taskTitle: taskTitle.trim(),
          taskDocName: taskDocName || `${taskTitle.trim()}.txt`,
          taskDocBase64: taskDocBase64 || undefined,
          taskDocText: taskDocText.trim() || undefined,
          manualReviewName: manualReviewName || "Manual_Employee_Review.txt",
          manualReviewBase64: manualReviewBase64 || undefined,
          manualReviewText: manualReviewText.trim() || undefined,
          reviewedByName: employeeName,
        },
      });

      const rec = res.record;
      if (rec.finalDecision === "APPROVED") {
        toast.success(
          `Task APPROVED (${rec.humanPercent}% Human / ${rec.aiPercent}% AI) — AI & Manual reviews match!`
        );
      } else {
        toast.error(
          `Task REJECTED (${rec.humanPercent}% Human / ${rec.aiPercent}% AI). ${
            rec.rejectionEmailSent
              ? "2-day resubmission notice emailed to intern!"
              : "Marked for 2-day resubmission."
          }`
        );
      }

      setTaskTitle("");
      setTaskDocName("");
      setTaskDocBase64("");
      setTaskDocText("");
      setManualReviewName("");
      setManualReviewBase64("");
      setManualReviewText("");
      await qc.invalidateQueries({ queryKey: ["task-review-audits"] });
    } catch (err: any) {
      toast.error(err?.message || "Failed to analyze task.");
    } finally {
      setAuditing(false);
    }
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvFileName(file.name);
    const text = await file.text();
    setCsvText(text);
  };

  const handleProcessCsv = async () => {
    if (!csvText.trim()) {
      toast.error("Please upload or paste a CSV file first.");
      return;
    }
    setProcessingCsv(true);
    try {
      const res = await processTaskReviewCsvFn({
        data: { csvText, reviewedByName: employeeName },
      });
      toast.success(
        `Processed ${res.totalRows} CSV rows: ${res.flaggedCount} flagged for 2-day resubmission (${res.emailedCount} rejection emails sent).`
      );
      setCsvText("");
      setCsvFileName("");
      await qc.invalidateQueries({ queryKey: ["task-review-audits"] });
    } catch (err: any) {
      toast.error(err?.message || "Failed to process CSV.");
    } finally {
      setProcessingCsv(false);
    }
  };

  const handleDelete = async (reviewId: string) => {
    try {
      await deleteTaskReviewFn({ data: { reviewId } });
      toast.success("Review record deleted.");
      await qc.invalidateQueries({ queryKey: ["task-review-audits"] });
    } catch (err: any) {
      toast.error(err?.message || "Failed to delete record.");
    }
  };

  return (
    <div className="space-y-6 text-white">
      {/* Minimalist Executive Header & Studio Tabs */}
      <div className="rounded-2xl border border-zinc-800 bg-[#0e0e12] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-zinc-900 border border-zinc-700 text-zinc-200 text-[10px] font-bold uppercase tracking-wider mb-2">
              <Scale className="h-3 w-3 text-emerald-400" /> 80% Human / 20% AI Quality Gate
            </div>
            <h2 className="text-xl font-black tracking-tight text-white">
              Task Review Studio
            </h2>
            <p className="text-xs text-zinc-400 mt-1 max-w-2xl">
              Audit submissions against official handbooks, cross-check manual reviews, scan CSV batches, and dispatch branded corporate emails with attachments.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2.5 shrink-0">
            <div className="rounded-xl bg-black border border-zinc-800 px-3.5 py-2.5 text-center">
              <div className="text-lg font-black text-emerald-400">{approvedCount}</div>
              <div className="text-[10px] text-zinc-400 uppercase font-bold">Approved</div>
            </div>
            <div className="rounded-xl bg-black border border-zinc-800 px-3.5 py-2.5 text-center">
              <div className="text-lg font-black text-rose-400">{rejectedCount}</div>
              <div className="text-[10px] text-zinc-400 uppercase font-bold">Rejected</div>
            </div>
            <div className="rounded-xl bg-black border border-zinc-800 px-3.5 py-2.5 text-center">
              <div className="text-lg font-black text-white">{avgHuman}%</div>
              <div className="text-[10px] text-zinc-400 uppercase font-bold">Avg Human</div>
            </div>
          </div>
        </div>

        {/* Clean 4-Tab Bar */}
        <div className="flex flex-wrap items-center gap-1.5 pt-3 border-t border-zinc-800/80">
          {[
            { id: "handbook", label: "1. Handbook Audit & Email Drafts" },
            { id: "manual", label: "2. AI vs. Manual Cross-Check" },
            { id: "csv", label: "3. CSV Batch Scanner" },
            { id: "history", label: `4. History & Analytics (${records.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setStudioTab(t.id as any)}
              className={`h-9 px-3.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                studioTab === t.id
                  ? "bg-white text-black shadow-md"
                  : "bg-zinc-900/80 text-zinc-300 border border-zinc-800 hover:bg-zinc-800 hover:text-white"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: Handbook Library, Compliance Audit & Branded Email Draft Automation */}
      {studioTab === "handbook" && (
        <EmployeeHandbookAudit employeeName={employeeName} />
      )}

      {/* TAB 2: Single Task AI vs Manual Audit Form */}
      {studioTab === "manual" && (
      <form
        onSubmit={handleRunAudit}
        className="rounded-2xl border border-white/15 bg-white/[0.05] backdrop-blur-2xl p-6 shadow-[0_8px_32px_rgba(0,0,0,0.6)] space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
            <FileCheck2 className="h-4 w-4 text-indigo-400" />
            Upload Task Report &amp; Manual Employee Review
          </h3>
          {interns.length > 0 && (
            <select
              onChange={(e) => handleQuickInternSelect(e.target.value)}
              defaultValue=""
              className="h-8 rounded-lg bg-black/60 border border-white/20 px-3 text-xs text-white outline-none"
            >
              <option value="" disabled>
                Quick-fill from Assigned Interns...
              </option>
              {interns.map((i, idx) => (
                <option key={i.id || idx} value={i.email || ""}>
                  {i.full_name} ({i.intern_id || i.email})
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-300 mb-1">Intern ID</label>
            <Input
              value={internId}
              onChange={(e) => setInternId(e.target.value)}
              placeholder="e.g. VYNT-12/26-..."
              className="bg-black/50 text-white placeholder:text-slate-500 border-white/15"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-300 mb-1">Intern Name *</label>
            <Input
              value={internName}
              onChange={(e) => setInternName(e.target.value)}
              placeholder="Intern Full Name"
              className="bg-black/50 text-white placeholder:text-slate-500 border-white/15"
              required
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-300 mb-1">Intern Email *</label>
            <Input
              type="email"
              value={internEmail}
              onChange={(e) => setInternEmail(e.target.value)}
              placeholder="intern@gmail.com"
              className="bg-black/50 text-white placeholder:text-slate-500 border-white/15"
              required
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-300 mb-1">Task Title *</label>
            <Input
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="e.g. Week 3 API Module"
              className="bg-black/50 text-white placeholder:text-slate-500 border-white/15"
              required
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Intern Task Document */}
          <div className="rounded-xl border border-white/15 bg-black/40 p-4 space-y-2.5">
            <label className="text-xs font-bold text-indigo-200 flex items-center gap-2">
              <Upload className="h-4 w-4" />
              1. Intern's Submitted Task Report (for 80% Human / 20% AI Scan)
            </label>
            <input
              type="file"
              accept=".pdf,.doc,.docx,.txt,.md"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) readUploadFile(f, setTaskDocName, setTaskDocBase64, setTaskDocText);
              }}
              className="text-xs text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-indigo-600 file:text-white hover:file:bg-indigo-500 cursor-pointer"
            />
            {taskDocName && (
              <p className="text-[11px] text-emerald-300 flex items-center gap-1">
                <FileText className="h-3.5 w-3.5" /> {taskDocName}
              </p>
            )}
            <textarea
              value={taskDocText}
              onChange={(e) => setTaskDocText(e.target.value)}
              rows={4}
              placeholder="Or paste the intern's task report content here..."
              className="w-full rounded-xl border border-white/15 bg-black/60 text-white placeholder:text-slate-500 p-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {/* Manual Employee Review Document */}
          <div className="rounded-xl border border-white/15 bg-black/40 p-4 space-y-2.5">
            <label className="text-xs font-bold text-emerald-200 flex items-center gap-2">
              <ShieldCheck className="h-4 w-4" />
              2. Your Manual Review Document (Written in Your Own Words)
            </label>
            <input
              type="file"
              accept=".pdf,.doc,.docx,.txt,.md"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) readUploadFile(f, setManualReviewName, setManualReviewBase64, setManualReviewText);
              }}
              className="text-xs text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-emerald-600 file:text-white hover:file:bg-emerald-500 cursor-pointer"
            />
            {manualReviewName && (
              <p className="text-[11px] text-emerald-300 flex items-center gap-1">
                <FileText className="h-3.5 w-3.5" /> {manualReviewName}
              </p>
            )}
            <textarea
              value={manualReviewText}
              onChange={(e) => setManualReviewText(e.target.value)}
              rows={4}
              placeholder="Write or paste your manual review findings (e.g., 'Original human work, clean code' or 'Appears AI-generated / ChatGPT used, reject')..."
              className="w-full rounded-xl border border-white/15 bg-black/60 text-white placeholder:text-slate-500 p-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <Button
            type="submit"
            disabled={auditing}
            className="bg-white hover:bg-neutral-200 text-black font-black gap-2 shadow-lg"
          >
            {auditing ? <Loader2 className="h-4 w-4 animate-spin text-black" /> : <Sparkles className="h-4 w-4 text-black" />}
            {auditing ? "Analyzing & Cross-Checking..." : "Analyze Task & Compare with Manual Review"}
          </Button>
        </div>
      </form>
      )}

      {/* TAB 3: CSV Batch Rejection & AI Detection Scanner */}
      {studioTab === "csv" && (
      <div className="rounded-2xl border border-zinc-800 bg-[#0e0e12] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-amber-200 flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4" />
              CSV Batch Scanner — Auto-Detect "Rejection" / "AI Used" &amp; Trigger 2-Day Resubmit
            </h3>
            <p className="text-[11px] text-amber-100/80 mt-0.5">
              Upload a CSV (`intern_id, intern_name, intern_email, task_title, summary`). Any row mentioning rejection or AI usage automatically flags the intern to resubmit within 2 days and emails them.
            </p>
          </div>
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={handleCsvUpload}
            className="text-xs text-slate-200 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-amber-600 file:text-white hover:file:bg-amber-500 cursor-pointer"
          />
        </div>

        {csvFileName && (
          <p className="text-[11px] text-amber-200 font-semibold">Loaded CSV: {csvFileName}</p>
        )}

        <textarea
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          rows={3}
          placeholder={`intern_id,intern_name,intern_email,task_title,summary\nVYNT-01,Aarav Sharma,aarav@example.com,Backend API Task,Rejected - AI used in report`}
          className="w-full rounded-xl border border-white/15 bg-black/60 text-white placeholder:text-slate-500 p-2.5 text-xs font-mono focus:outline-none"
        />

        <div className="flex justify-end">
          <Button
            type="button"
            disabled={processingCsv || !csvText.trim()}
            onClick={handleProcessCsv}
            className="bg-white hover:bg-zinc-200 text-black font-black gap-2"
          >
            {processingCsv ? <Loader2 className="h-4 w-4 animate-spin text-black" /> : <AlertTriangle className="h-4 w-4 text-black" />}
            {processingCsv ? "Scanning CSV & Sending Notices..." : "Scan CSV & Auto-Trigger Resubmissions"}
          </Button>
        </div>
      </div>
      )}

      {/* TAB 4: Authenticity Chart & History */}
      {studioTab === "history" && (
      <div className="space-y-4">
      {records.length > 0 && (
        <div className="rounded-2xl border border-white/15 bg-white/[0.04] backdrop-blur-2xl p-5">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-white flex items-center gap-2 mb-3">
            <BarChart3 className="h-4 w-4 text-white" />
            Human vs. AI Authorship Analytics (80% Threshold)
          </h3>
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={records.slice(0, 10).map((r) => ({
                  name: r.internName.split(" ")[0] || "Intern",
                  Human: r.humanPercent,
                  AI: r.aiPercent,
                }))}
              >
                <XAxis dataKey="name" stroke="#a3a3a3" fontSize={11} />
                <YAxis domain={[0, 100]} stroke="#a3a3a3" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#000000",
                    borderColor: "rgba(255,255,255,0.25)",
                    borderRadius: "10px",
                    color: "#ffffff",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="Human" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="AI" fill="#f43f5e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Audited Tasks History */}
      <div className="space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <h3 className="text-sm font-extrabold text-white">
            Task Review &amp; Analytics History ({filteredRecords.length} of {records.length})
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-white/60 absolute left-2.5 top-2.5" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search intern, ID, task..."
                className="h-8 pl-8 w-52 text-xs bg-black/70 text-white border-white/20"
              />
            </div>
            {(["ALL", "APPROVED", "REJECTED", "CSV_BATCH"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setDecisionFilter(f)}
                className={`h-8 px-2.5 rounded-lg text-[11px] font-bold cursor-pointer transition-all ${
                  decisionFilter === f
                    ? "bg-white text-black"
                    : "bg-white/10 text-white hover:bg-white/20 border border-white/15"
                }`}
              >
                {f}
              </button>
            ))}
            <Button
              type="button"
              size="sm"
              disabled={filteredRecords.length === 0}
              onClick={handleExportTaskCsv}
              className="h-8 bg-white hover:bg-neutral-200 text-black font-black text-[11px] gap-1"
            >
              <Download className="h-3 w-3 text-black" /> Export CSV
            </Button>
          </div>
        </div>

        {reviewsQ.isLoading ? (
          <div className="p-8 text-center text-xs text-slate-400">Loading task reviews...</div>
        ) : filteredRecords.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/20 bg-white/[0.03] p-8 text-center text-xs text-slate-400">
            No matching task reviews found.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {filteredRecords.map((rec) => (
              <div
                key={rec.id}
                className="rounded-2xl border border-white/15 bg-white/[0.05] backdrop-blur-2xl p-5 shadow-lg space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-extrabold text-white text-sm">{rec.taskTitle}</h4>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                          rec.finalDecision === "APPROVED"
                            ? "bg-emerald-500/20 border border-emerald-400/40 text-emerald-200"
                            : "bg-rose-500/20 border border-rose-400/40 text-rose-200"
                        }`}
                      >
                        {rec.finalDecision === "APPROVED" ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : (
                          <XCircle className="h-3 w-3" />
                        )}
                        {rec.finalDecision}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-white/10 border border-white/15 text-slate-200 text-[10px] font-bold">
                        {rec.humanPercent}% Human / {rec.aiPercent}% AI
                      </span>
                      {rec.rejectionEmailSent && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-500/20 border border-sky-400/30 text-sky-200 text-[10px] font-bold">
                          <Mail className="h-3 w-3" /> Rejection Emailed
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-300 mt-0.5">
                      {rec.internName} ({rec.internId}) · {rec.internEmail} · Source: {rec.source}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {rec.resubmitDueAt && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/20 border border-rose-400/30 text-rose-200 text-[11px] font-bold">
                        <Clock className="h-3 w-3" />
                        Resubmit Due: {new Date(rec.resubmitDueAt).toLocaleDateString("en-IN")}
                      </span>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDelete(rec.id)}
                      className="text-rose-400 hover:text-rose-300 hover:bg-rose-500/20 h-7 px-2"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                {/* Human vs AI Bar */}
                <div className="w-full h-2 rounded-full bg-rose-500/40 overflow-hidden">
                  <div
                    className="h-full bg-emerald-400 transition-all"
                    style={{ width: `${rec.humanPercent}%` }}
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-xl bg-black/40 border border-white/10 p-3">
                    <div className="text-[11px] font-bold text-indigo-300 mb-1">
                      AI Document Analytics (Structure {rec.structureScore}% · Quality {rec.qualityScore}%)
                    </div>
                    <p className="text-slate-200">{rec.aiAnalyticsSummary}</p>
                  </div>
                  <div className="rounded-xl bg-black/40 border border-white/10 p-3">
                    <div className="text-[11px] font-bold text-emerald-300 mb-1">
                      AI vs. Manual Review Cross-Check ({rec.alignmentWithAi ? "Aligned" : "Mismatch"})
                    </div>
                    <p className="text-slate-200">{rec.alignmentNotes}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      </div>
      )}
    </div>
  );
}

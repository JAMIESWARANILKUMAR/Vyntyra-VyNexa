import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Sparkles,
  Upload,
  FileText,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Phone,
  MessageCircle,
  Download,
  Mail,
  Trash2,
  Loader2,
  Calendar,
  Archive,
  UserCheck,
  TrendingUp,
  ShieldAlert,
  Lock,
  ThumbsUp,
  ThumbsDown,
  BarChart3,
  Search,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  screenAndSaveResumeFn,
  listDailyResumeAuditsFn,
  deleteResumeAuditFn,
  buildDailyResumeZipFn,
  sendDailyResumeZipToAdminFn,
  updateResumeAuditDecisionFn,
} from "@/lib/resume-screener.functions";

function getTodayIstDate(): string {
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

function formatWhatsAppUrl(phone: string, fullName: string, appliedRole: string): string {
  let digits = (phone || "").replace(/\D/g, "");
  if (digits.length === 10) digits = `91${digits}`;
  const text = encodeURIComponent(
    `Hello ${fullName},\n\nCongratulations! Your profile & resume for the "${appliedRole}" position at Vyntyra Consultancy Services has been shortlisted.\n\nWe would like to confirm your interview schedule. Please reply with your preferred time slot today or tomorrow.\n\nBest regards,\nVyntyra HR & Recruitment Team`
  );
  return `https://wa.me/${digits}?text=${text}`;
}

export function EmployeeResumeScreener({ employeeName }: { employeeName: string }) {
  const queryClient = useQueryClient();
  const [selectedDate, setSelectedDate] = useState<string>(getTodayIstDate);

  // Form state
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [appliedRole, setAppliedRole] = useState("");
  const [domain, setDomain] = useState("");
  const [resumeFileName, setResumeFileName] = useState("");
  const [resumeMimeType, setResumeMimeType] = useState("");
  const [resumeBase64, setResumeBase64] = useState("");
  const [resumeText, setResumeText] = useState("");
  const [autoEmailOnShortlist, setAutoEmailOnShortlist] = useState(false);
  const [screening, setScreening] = useState(false);

  // Admin ZIP digest state
  const [adminEmailOverride, setAdminEmailOverride] = useState("");
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [emailingAdmin, setEmailingAdmin] = useState(false);
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "APPROVED" | "REJECTED" | "SHORTLISTED">("ALL");

  const auditsQ = useQuery({
    queryKey: ["daily-resume-audits", selectedDate],
    queryFn: () => listDailyResumeAuditsFn({ data: { date: selectedDate } }),
  });

  const records = auditsQ.data?.records || [];
  const filteredRecords = records.filter((r) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      r.fullName.toLowerCase().includes(q) ||
      r.email.toLowerCase().includes(q) ||
      r.appliedRole.toLowerCase().includes(q) ||
      r.domain.toLowerCase().includes(q);
    const matchesStatus =
      statusFilter === "ALL" ||
      (statusFilter === "APPROVED" && r.hrDecision === "APPROVED") ||
      (statusFilter === "REJECTED" && (r.hrDecision === "REJECTED" || r.verdict === "NOT_SUITABLE")) ||
      (statusFilter === "SHORTLISTED" && r.isShortlisted);
    return matchesSearch && matchesStatus;
  });

  const handleExportCsv = () => {
    if (records.length === 0) return;
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [
      ["Name", "Email", "Phone", "Role", "Domain", "Match %", "HR Decision", "Verdict", "Missing Skills", "Summary"].map(esc).join(","),
      ...filteredRecords.map((r) =>
        [
          r.fullName,
          r.email,
          r.phone,
          r.appliedRole,
          r.domain,
          r.matchScore,
          r.hrDecision || "PENDING",
          r.verdict,
          (r.missingSkills || []).join(" | "),
          r.summary,
        ]
          .map(esc)
          .join(",")
      ),
    ];
    const blob = new Blob([rows.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Vyntyra_Resume_Audit_${selectedDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${filteredRecords.length} resume audits to CSV.`);
  };
  const shortlistedCount = records.filter((r) => r.isShortlisted).length;
  const approvedCount = records.filter((r) => r.hrDecision === "APPROVED" || (r.isShortlisted && r.hrDecision !== "REJECTED")).length;
  const rejectedCount = records.filter((r) => r.hrDecision === "REJECTED" || (!r.isShortlisted && r.verdict === "NOT_SUITABLE")).length;
  const pendingCount = Math.max(0, records.length - approvedCount - rejectedCount);
  const avgMatchScore =
    records.length > 0
      ? Math.round(records.reduce((sum, r) => sum + Number(r.matchScore || 0), 0) / records.length)
      : 0;

  const pieData = [
    { name: "Approved", value: approvedCount, color: "#10b981" },
    { name: "Rejected", value: rejectedCount, color: "#f43f5e" },
    { name: "Pending Review", value: pendingCount, color: "#f59e0b" },
  ].filter((d) => d.value > 0);

  const scoreChartData = records.slice(0, 10).map((r) => ({
    name: r.fullName.split(" ")[0] || "Candidate",
    score: Number(r.matchScore || 0),
  }));

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setResumeFileName(file.name);
    setResumeMimeType(file.type || "application/octet-stream");

    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const base64 = result.includes(",") ? result.split(",")[1] : result;
      setResumeBase64(base64);
    };
    reader.readAsDataURL(file);

    if (
      file.type.startsWith("text/") ||
      /\.(txt|md|csv|json)$/i.test(file.name)
    ) {
      const txt = await file.text();
      setResumeText(txt.slice(0, 12000));
    }
  };

  const handleScreenSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !email.trim() || !appliedRole.trim()) {
      toast.error("Please enter Candidate Name, Email, and Applied Role.");
      return;
    }
    if (!resumeBase64 && !resumeText.trim()) {
      toast.error("Please upload a resume file or paste resume text.");
      return;
    }

    setScreening(true);
    try {
      const res = await screenAndSaveResumeFn({
        data: {
          fullName: fullName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          appliedRole: appliedRole.trim(),
          domain: domain.trim() || appliedRole.trim(),
          resumeFileName: resumeFileName || `${fullName.trim()}_Resume.txt`,
          resumeMimeType: resumeMimeType || "text/plain",
          resumeBase64: resumeBase64 || undefined,
          resumeText: resumeText.trim() || undefined,
          screenedByName: employeeName,
          autoEmailOnShortlist,
          date: selectedDate,
        },
      });

      const rec = res.record;
      if (rec.isShortlisted) {
        toast.success(
          `${rec.fullName} SHORTLISTED (${rec.matchScore}%)! Added to HR & Admin Applicants.`
        );
      } else {
        toast.info(`${rec.fullName} audited (${rec.matchScore}% — ${rec.verdict}) and saved to HR log (${selectedDate}).`);
      }

      setFullName("");
      setEmail("");
      setPhone("");
      setAppliedRole("");
      setDomain("");
      setResumeFileName("");
      setResumeMimeType("");
      setResumeBase64("");
      setResumeText("");
      await queryClient.invalidateQueries({ queryKey: ["daily-resume-audits", selectedDate] });
      await queryClient.invalidateQueries({ queryKey: ["applications"] });
    } catch (err: any) {
      toast.error(err?.message || "Failed to screen resume.");
    } finally {
      setScreening(false);
    }
  };

  const handleDownloadZip = async () => {
    setDownloadingZip(true);
    try {
      const res = await buildDailyResumeZipFn({ data: { date: selectedDate } });
      const byteChars = atob(res.zipBase64);
      const byteNumbers = new Array(byteChars.length);
      for (let i = 0; i < byteChars.length; i++) {
        byteNumbers[i] = byteChars.charCodeAt(i);
      }
      const blob = new Blob([new Uint8Array(byteNumbers)], { type: "application/zip" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = res.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(`Downloaded HR-only ZIP: ${res.fileName} (${res.totalCount} resumes)`);
    } catch (err: any) {
      toast.error(err?.message || "Failed to build ZIP archive.");
    } finally {
      setDownloadingZip(false);
    }
  };

  const handleEmailZipToAdmin = async () => {
    setEmailingAdmin(true);
    try {
      const res = await sendDailyResumeZipToAdminFn({
        data: {
          date: selectedDate,
          recipientEmail: adminEmailOverride.trim() || undefined,
        },
      });
      toast.success(
        `HR-only Daily ZIP (${res.totalCount} resumes) emailed to ${res.recipients.join(", ")}`
      );
    } catch (err: any) {
      toast.error(err?.message || "Failed to email ZIP report to HR / Super Admin.");
    } finally {
      setEmailingAdmin(false);
    }
  };

  const handleDeleteAudit = async (auditId: string) => {
    try {
      await deleteResumeAuditFn({ data: { date: selectedDate, auditId } });
      toast.success("Audit entry removed.");
      await queryClient.invalidateQueries({ queryKey: ["daily-resume-audits", selectedDate] });
    } catch (err: any) {
      toast.error(err?.message || "Failed to delete audit.");
    }
  };

  const handleDecision = async (auditId: string, decision: "APPROVED" | "REJECTED") => {
    setDecidingId(auditId);
    try {
      await updateResumeAuditDecisionFn({
        data: {
          date: selectedDate,
          auditId,
          decision,
          reviewedByName: employeeName,
        },
      });
      toast.success(
        decision === "APPROVED"
          ? "Applicant APPROVED and stored in database!"
          : "Applicant REJECTED and updated in database."
      );
      await queryClient.invalidateQueries({ queryKey: ["daily-resume-audits", selectedDate] });
      await queryClient.invalidateQueries({ queryKey: ["applications"] });
    } catch (err: any) {
      toast.error(err?.message || "Failed to save decision.");
    } finally {
      setDecidingId(null);
    }
  };

  return (
    <div className="space-y-6 text-white">
      {/* Header Banner */}
      <div className="rounded-2xl border border-white/15 bg-white/[0.05] backdrop-blur-2xl p-5 sm:p-6 shadow-[0_8px_32px_rgba(0,0,0,0.6)]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-200 text-[11px] font-bold uppercase tracking-wider mb-2">
              <Sparkles className="h-3.5 w-3.5" /> Global IT Market AI Resume Screener (HR Only)
            </div>
            <h2 className="text-xl font-extrabold text-white">
              Candidate Resume Auditor &amp; IT Market Benchmark
            </h2>
            <p className="text-xs text-slate-300 mt-1 max-w-2xl">
              Benchmarks candidate resumes and projects against global IT/software industry hiring trends, highlights missing skills, and syncs shortlisted candidates directly to HR &amp; Super Admin. AI reports &amp; day-wise ZIPs remain strictly internal to HR.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 bg-black/50 border border-white/15 rounded-xl px-3 py-1.5">
              <Calendar className="h-4 w-4 text-indigo-300" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="text-xs font-bold text-white bg-transparent outline-none [color-scheme:dark]"
              />
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={downloadingZip || records.length === 0}
              onClick={handleDownloadZip}
              className="gap-1.5 bg-white/10 hover:bg-white/20 text-white border-white/20"
            >
              {downloadingZip ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Archive className="h-3.5 w-3.5" />}
              HR Day ZIP ({records.length})
            </Button>
          </div>
        </div>
      </div>

      {/* KPI Summary & Graphical Analytics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-white/15 bg-white/[0.05] backdrop-blur-2xl p-4">
          <div className="text-[11px] font-bold uppercase text-slate-300">Total Resumes Scanned</div>
          <div className="text-2xl font-black text-white mt-1">{records.length}</div>
          <div className="text-[10px] text-indigo-300 mt-0.5">Date: {selectedDate}</div>
        </div>
        <div className="rounded-2xl border border-emerald-400/25 bg-emerald-500/10 backdrop-blur-2xl p-4">
          <div className="text-[11px] font-bold uppercase text-emerald-200">Approved (Saved to DB)</div>
          <div className="text-2xl font-black text-emerald-300 mt-1">{approvedCount}</div>
          <div className="text-[10px] text-emerald-200/80 mt-0.5">Synced to Applicants</div>
        </div>
        <div className="rounded-2xl border border-rose-400/25 bg-rose-500/10 backdrop-blur-2xl p-4">
          <div className="text-[11px] font-bold uppercase text-rose-200">Rejected</div>
          <div className="text-2xl font-black text-rose-300 mt-1">{rejectedCount}</div>
          <div className="text-[10px] text-rose-200/80 mt-0.5">Archived in HR Audit</div>
        </div>
        <div className="rounded-2xl border border-indigo-400/25 bg-indigo-500/10 backdrop-blur-2xl p-4">
          <div className="text-[11px] font-bold uppercase text-indigo-200">Avg AI Match Score</div>
          <div className="text-2xl font-black text-white mt-1">{avgMatchScore}%</div>
          <div className="text-[10px] text-indigo-200/80 mt-0.5">Pending Review: {pendingCount}</div>
        </div>
      </div>

      {records.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 rounded-2xl border border-white/15 bg-white/[0.05] backdrop-blur-2xl p-4">
            <h3 className="text-xs font-extrabold text-white flex items-center gap-2 mb-3">
              <BarChart3 className="h-4 w-4 text-indigo-400" />
              AI Match Score by Candidate (%)
            </h3>
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={scoreChartData}>
                  <XAxis dataKey="name" stroke="#cbd5e1" fontSize={11} />
                  <YAxis domain={[0, 100]} stroke="#cbd5e1" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "rgba(0,0,0,0.9)",
                      borderColor: "rgba(255,255,255,0.2)",
                      borderRadius: "10px",
                      color: "#fff",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="score" fill="#6366f1" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-2xl border border-white/15 bg-white/[0.05] backdrop-blur-2xl p-4">
            <h3 className="text-xs font-extrabold text-white mb-3">
              Screening Decision Breakdown
            </h3>
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={42}
                    outerRadius={72}
                    paddingAngle={4}
                  >
                    {pieData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "rgba(0,0,0,0.9)",
                      borderColor: "rgba(255,255,255,0.2)",
                      borderRadius: "10px",
                      color: "#fff",
                      fontSize: "12px",
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Screen New Candidate Form */}
      <form
        onSubmit={handleScreenSubmit}
        className="rounded-2xl border border-white/15 bg-white/[0.05] backdrop-blur-2xl p-5 sm:p-6 shadow-[0_8px_32px_rgba(0,0,0,0.6)] space-y-4"
      >
        <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
          <UserCheck className="h-4 w-4 text-indigo-400" />
          Screen New Applicant Resume
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-300 mb-1">Full Name *</label>
            <Input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Aarav Sharma"
              className="bg-black/50 text-white placeholder:text-slate-500 border-white/15"
              required
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-300 mb-1">Email Address *</label>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="candidate@example.com"
              className="bg-black/50 text-white placeholder:text-slate-500 border-white/15"
              required
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-300 mb-1">Phone / WhatsApp *</label>
            <Input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 9876543210"
              className="bg-black/50 text-white placeholder:text-slate-500 border-white/15"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-300 mb-1">Applied Role *</label>
            <Input
              value={appliedRole}
              onChange={(e) => setAppliedRole(e.target.value)}
              placeholder="e.g. AI Engineer, Full-Stack Developer"
              className="bg-black/50 text-white placeholder:text-slate-500 border-white/15"
              required
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-300 mb-1">Domain / Track</label>
            <Input
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              placeholder="e.g. Artificial Intelligence & Machine Learning"
              className="bg-black/50 text-white placeholder:text-slate-500 border-white/15"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="border-2 border-dashed border-white/20 rounded-xl p-4 bg-black/40 flex flex-col justify-center">
            <label className="text-xs font-bold text-white mb-2 flex items-center gap-2">
              <Upload className="h-4 w-4 text-indigo-400" />
              Upload Resume File (PDF / DOCX / TXT)
            </label>
            <input
              type="file"
              accept=".pdf,.doc,.docx,.txt,.md"
              onChange={handleFileChange}
              className="text-xs text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-indigo-600 file:text-white hover:file:bg-indigo-500 cursor-pointer"
            />
            {resumeFileName && (
              <p className="text-[11px] font-semibold text-emerald-300 mt-2 flex items-center gap-1">
                <FileText className="h-3.5 w-3.5" /> Attached: {resumeFileName}
              </p>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-300 mb-1">
              Resume Text / Skills Summary (Optional if file uploaded; improves AI accuracy for scanned PDFs)
            </label>
            <textarea
              value={resumeText}
              onChange={(e) => setResumeText(e.target.value)}
              rows={4}
              placeholder="Paste key skills, experience, projects, or full resume text here..."
              className="w-full rounded-xl border border-white/15 bg-black/50 text-white placeholder:text-slate-500 p-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <div className="space-y-1">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={autoEmailOnShortlist}
                onChange={(e) => setAutoEmailOnShortlist(e.target.checked)}
                className="rounded border-white/30 bg-black/50"
              />
              Send standard application acknowledgement to shortlisted candidate
            </label>
            <p className="text-[10px] text-emerald-300 flex items-center gap-1">
              <Lock className="h-3 w-3" /> Privacy: AI Market Report, Missing Skills &amp; Day-Wise ZIPs are strictly HR-only (never sent to candidate personal email).
            </p>
          </div>

          <Button
            type="submit"
            disabled={screening}
            className="bg-white hover:bg-neutral-200 text-black font-black gap-2 shadow-lg"
          >
            {screening ? <Loader2 className="h-4 w-4 animate-spin text-black" /> : <Sparkles className="h-4 w-4 text-black" />}
            {screening ? "Benchmarking with AI..." : "Screen with AI & Save"}
          </Button>
        </div>
      </form>

      {/* HR-Only Daily Digest Email Bar */}
      <div className="rounded-2xl border border-emerald-400/25 bg-emerald-500/10 backdrop-blur-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <p className="text-xs font-extrabold text-emerald-200 flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5" />
            HR-Only Daily Super Admin ZIP Report ({selectedDate}) — {records.length} Screened · {shortlistedCount} Shortlisted
          </p>
          <p className="text-[11px] text-emerald-300/80">
            Bundles all {records.length} resumes + CSV market &amp; skill-gap audit log into a `.zip` sent exclusively to HR / Super Admin.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={adminEmailOverride}
            onChange={(e) => setAdminEmailOverride(e.target.value)}
            placeholder="HR / Super Admin email (default: HR & Admin)"
            className="w-64 h-9 text-xs bg-black/50 text-white placeholder:text-slate-400 border-emerald-400/30"
          />
          <Button
            type="button"
            size="sm"
            disabled={emailingAdmin || records.length === 0}
            onClick={handleEmailZipToAdmin}
            className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold gap-1.5"
          >
            {emailingAdmin ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Mail className="h-3.5 w-3.5" />}
            Email Daily ZIP to HR
          </Button>
        </div>
      </div>

      {/* Audited Resumes List for Selected Day */}
      <div className="space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <h3 className="text-sm font-extrabold text-white">
            HR Resume Audit Log for {selectedDate} ({filteredRecords.length} of {records.length})
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-white/60 absolute left-2.5 top-2.5" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name, role, email..."
                className="h-8 pl-8 w-52 text-xs bg-black/70 text-white border-white/20"
              />
            </div>
            {(["ALL", "APPROVED", "REJECTED", "SHORTLISTED"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setStatusFilter(f)}
                className={`h-8 px-2.5 rounded-lg text-[11px] font-bold cursor-pointer transition-all ${
                  statusFilter === f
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
              onClick={handleExportCsv}
              className="h-8 bg-white hover:bg-neutral-200 text-black font-black text-[11px] gap-1"
            >
              <Download className="h-3 w-3 text-black" /> Export CSV
            </Button>
          </div>
        </div>

        {auditsQ.isLoading ? (
          <div className="p-8 text-center text-xs text-slate-400">Loading day-wise resume audits...</div>
        ) : filteredRecords.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/20 bg-white/[0.03] backdrop-blur-xl p-8 text-center text-xs text-slate-400">
            No matching resumes found for {selectedDate}.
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
                      <h4 className="font-extrabold text-white text-sm">{rec.fullName}</h4>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                          rec.isShortlisted
                            ? "bg-emerald-500/20 border border-emerald-400/40 text-emerald-200"
                            : rec.verdict === "NEEDS_REVIEW"
                            ? "bg-amber-500/20 border border-amber-400/40 text-amber-200"
                            : "bg-rose-500/20 border border-rose-400/40 text-rose-200"
                        }`}
                      >
                        {rec.isShortlisted ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : rec.verdict === "NEEDS_REVIEW" ? (
                          <AlertCircle className="h-3 w-3" />
                        ) : (
                          <XCircle className="h-3 w-3" />
                        )}
                        {rec.verdict} · {rec.matchScore}% Match
                      </span>
                      {rec.applicationId && (
                        <span className="px-2 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-200 text-[10px] font-bold">
                          Synced to DB Applicants
                        </span>
                      )}
                      {rec.hrDecision && rec.hrDecision !== "PENDING" && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                            rec.hrDecision === "APPROVED"
                              ? "bg-emerald-600/30 border border-emerald-400/40 text-emerald-200"
                              : "bg-rose-600/30 border border-rose-400/40 text-rose-200"
                          }`}
                        >
                          HR {rec.hrDecision}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-300 mt-0.5">
                      {rec.appliedRole} ({rec.domain}) · {rec.email} {rec.phone ? `· ${rec.phone}` : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      disabled={decidingId === rec.id}
                      onClick={() => handleDecision(rec.id, "APPROVED")}
                      className="h-7 px-2.5 text-[11px] font-bold bg-emerald-600 hover:bg-emerald-500 text-white gap-1"
                    >
                      {decidingId === rec.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <ThumbsUp className="h-3 w-3" />}
                      Approve &amp; Add
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={decidingId === rec.id}
                      onClick={() => handleDecision(rec.id, "REJECTED")}
                      className="h-7 px-2.5 text-[11px] font-bold bg-rose-600 hover:bg-rose-500 text-white gap-1"
                    >
                      <ThumbsDown className="h-3 w-3" />
                      Reject
                    </Button>
                    {rec.phone && (
                      <>
                        <a
                          href={`tel:${rec.phone.replace(/\s+/g, "")}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold border border-white/15"
                        >
                          <Phone className="h-3 w-3" /> Call
                        </a>
                        <a
                          href={formatWhatsAppUrl(rec.phone, rec.fullName, rec.appliedRole)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold"
                        >
                          <MessageCircle className="h-3 w-3" /> WhatsApp Interview
                        </a>
                      </>
                    )}
                    {rec.resumeUrl && (
                      <a
                        href={rec.resumeUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/20 text-white text-[11px] font-bold hover:bg-white/10"
                      >
                        <Download className="h-3 w-3" /> Resume
                      </a>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDeleteAudit(rec.id)}
                      className="text-rose-400 hover:text-rose-300 hover:bg-rose-500/20 h-7 px-2"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                <p className="text-xs text-slate-200 bg-black/40 rounded-xl p-3 border border-white/10">
                  {rec.summary}
                </p>

                {rec.marketTrends && (
                  <div className="rounded-xl bg-indigo-500/10 border border-indigo-400/25 p-3 text-xs space-y-1">
                    <div className="font-bold text-indigo-200 flex items-center gap-1.5">
                      <TrendingUp className="h-3.5 w-3.5" /> Global IT Market Benchmark ({rec.appliedRole})
                    </div>
                    <p className="text-slate-200">{rec.marketTrends}</p>
                    {rec.projectAlignmentNotes && (
                      <p className="text-indigo-200/90 text-[11px] pt-1">
                        <strong>Project Audit:</strong> {rec.projectAlignmentNotes}
                      </p>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-[11px]">
                  {rec.strengths?.length > 0 && (
                    <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/25 p-2.5">
                      <span className="font-bold text-emerald-200 block mb-1">Matched Strengths</span>
                      <span className="text-slate-200">{rec.strengths.join(" · ")}</span>
                    </div>
                  )}
                  {rec.requiredIndustrySkills && rec.requiredIndustrySkills.length > 0 && (
                    <div className="rounded-xl bg-sky-500/10 border border-sky-400/25 p-2.5">
                      <span className="font-bold text-sky-200 block mb-1">Industry Required Skills</span>
                      <span className="text-slate-200">{rec.requiredIndustrySkills.join(" · ")}</span>
                    </div>
                  )}
                  {(rec.missingSkills?.length || rec.gaps?.length) ? (
                    <div className="rounded-xl bg-amber-500/10 border border-amber-400/25 p-2.5">
                      <span className="font-bold text-amber-200 flex items-center gap-1 mb-1">
                        <ShieldAlert className="h-3 w-3" /> Missing Skills &amp; Gaps
                      </span>
                      <span className="text-slate-200">
                        {[...(rec.missingSkills || []), ...(rec.gaps || [])].join(" · ")}
                      </span>
                    </div>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

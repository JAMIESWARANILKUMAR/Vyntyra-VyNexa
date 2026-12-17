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
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  screenAndSaveResumeFn,
  listDailyResumeAuditsFn,
  deleteResumeAuditFn,
  buildDailyResumeZipFn,
  sendDailyResumeZipToAdminFn,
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
  const [autoEmailOnShortlist, setAutoEmailOnShortlist] = useState(true);
  const [screening, setScreening] = useState(false);

  // Admin ZIP digest state
  const [adminEmailOverride, setAdminEmailOverride] = useState("");
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [emailingAdmin, setEmailingAdmin] = useState(false);

  const auditsQ = useQuery({
    queryKey: ["daily-resume-audits", selectedDate],
    queryFn: () => listDailyResumeAuditsFn({ data: { date: selectedDate } }),
  });

  const records = auditsQ.data?.records || [];
  const shortlistedCount = records.filter((r) => r.isShortlisted).length;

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
          `${rec.fullName} SHORTLISTED (${rec.matchScore}%)! Added to Applicants${rec.emailSent ? " & confirmation email sent" : ""}.`
        );
      } else {
        toast.info(`${rec.fullName} audited (${rec.matchScore}% — ${rec.verdict}) and saved to ${selectedDate} log.`);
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
      toast.success(`Downloaded ${res.fileName} (${res.totalCount} resumes)`);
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
        `Daily ZIP report (${res.totalCount} resumes) emailed to ${res.recipients.join(", ")}`
      );
    } catch (err: any) {
      toast.error(err?.message || "Failed to email ZIP report to Super Admin.");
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

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 text-[11px] font-bold uppercase tracking-wider mb-2">
              <Sparkles className="h-3.5 w-3.5" /> AI Resume Screening &amp; Day-Wise Archive
            </div>
            <h2 className="text-xl font-extrabold text-slate-900">
              Candidate Resume Auditor &amp; Auto-Shortlister
            </h2>
            <p className="text-xs text-slate-600 mt-1 max-w-2xl">
              Enter applicant details, upload their resume, and let AI evaluate role/domain fit. Shortlisted candidates are automatically added to Super Admin &amp; Employee Applicants, emailed with the Vyntyra confirmation template, and archived day-wise for ZIP export.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
              <Calendar className="h-4 w-4 text-slate-500" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="text-xs font-bold text-slate-900 bg-transparent outline-none"
              />
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={downloadingZip || records.length === 0}
              onClick={handleDownloadZip}
              className="gap-1.5 text-slate-900 border-slate-300"
            >
              {downloadingZip ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Archive className="h-3.5 w-3.5" />}
              Download Day ZIP ({records.length})
            </Button>
          </div>
        </div>
      </div>

      {/* Screen New Candidate Form */}
      <form
        onSubmit={handleScreenSubmit}
        className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-4"
      >
        <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
          <UserCheck className="h-4 w-4 text-indigo-600" />
          Screen New Applicant Resume
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">Full Name *</label>
            <Input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Aarav Sharma"
              className="bg-white text-slate-900 border-slate-300"
              required
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">Email Address *</label>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="candidate@example.com"
              className="bg-white text-slate-900 border-slate-300"
              required
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">Phone / WhatsApp *</label>
            <Input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 9876543210"
              className="bg-white text-slate-900 border-slate-300"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">Applied Role *</label>
            <Input
              value={appliedRole}
              onChange={(e) => setAppliedRole(e.target.value)}
              placeholder="e.g. AI Engineer, Full-Stack Developer"
              className="bg-white text-slate-900 border-slate-300"
              required
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">Domain / Track</label>
            <Input
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              placeholder="e.g. Artificial Intelligence & Machine Learning"
              className="bg-white text-slate-900 border-slate-300"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="border-2 border-dashed border-slate-300 rounded-xl p-4 bg-slate-50 flex flex-col justify-center">
            <label className="text-xs font-bold text-slate-800 mb-2 flex items-center gap-2">
              <Upload className="h-4 w-4 text-indigo-600" />
              Upload Resume File (PDF / DOCX / TXT)
            </label>
            <input
              type="file"
              accept=".pdf,.doc,.docx,.txt,.md"
              onChange={handleFileChange}
              className="text-xs text-slate-700 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-indigo-600 file:text-white hover:file:bg-indigo-700 cursor-pointer"
            />
            {resumeFileName && (
              <p className="text-[11px] font-semibold text-emerald-700 mt-2 flex items-center gap-1">
                <FileText className="h-3.5 w-3.5" /> Attached: {resumeFileName}
              </p>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Resume Text / Skills Summary (Optional if file uploaded; improves AI accuracy for scanned PDFs)
            </label>
            <textarea
              value={resumeText}
              onChange={(e) => setResumeText(e.target.value)}
              rows={4}
              placeholder="Paste key skills, experience, projects, or full resume text here..."
              className="w-full rounded-xl border border-slate-300 bg-white text-slate-900 p-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={autoEmailOnShortlist}
              onChange={(e) => setAutoEmailOnShortlist(e.target.checked)}
              className="rounded border-slate-300"
            />
            Automatically email candidate &amp; add to Applicants if AI shortlists
          </label>

          <Button
            type="submit"
            disabled={screening}
            className="bg-slate-900 hover:bg-slate-800 text-white font-bold gap-2"
          >
            {screening ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {screening ? "Screening with AI..." : "Screen with AI & Save"}
          </Button>
        </div>
      </form>

      {/* Daily Digest Email Bar */}
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <p className="text-xs font-extrabold text-emerald-950">
            Daily Super Admin ZIP Report ({selectedDate}) — {records.length} Screened · {shortlistedCount} Shortlisted
          </p>
          <p className="text-[11px] text-emerald-800">
            Bundles all {records.length} resumes + CSV audit log into a `.zip` and emails it directly to the Super Admin.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={adminEmailOverride}
            onChange={(e) => setAdminEmailOverride(e.target.value)}
            placeholder="Super Admin email (default: HR & Admin)"
            className="w-60 h-9 text-xs bg-white text-slate-900 border-emerald-300"
          />
          <Button
            type="button"
            size="sm"
            disabled={emailingAdmin || records.length === 0}
            onClick={handleEmailZipToAdmin}
            className="bg-emerald-700 hover:bg-emerald-800 text-white font-bold gap-1.5"
          >
            {emailingAdmin ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Mail className="h-3.5 w-3.5" />}
            Email Daily ZIP to Super Admin
          </Button>
        </div>
      </div>

      {/* Audited Resumes List for Selected Day */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-slate-900">
            Audited Resumes for {selectedDate} ({records.length})
          </h3>
        </div>

        {auditsQ.isLoading ? (
          <div className="p-8 text-center text-xs text-slate-500">Loading day-wise resume audits...</div>
        ) : records.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500">
            No resumes screened on {selectedDate} yet. Upload a candidate resume above to start.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {records.map((rec) => (
              <div
                key={rec.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-extrabold text-slate-900 text-sm">{rec.fullName}</h4>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                          rec.isShortlisted
                            ? "bg-emerald-100 text-emerald-800"
                            : rec.verdict === "NEEDS_REVIEW"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-rose-100 text-rose-800"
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
                        <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-[10px] font-bold">
                          Synced to Applicants
                        </span>
                      )}
                      {rec.emailSent && (
                        <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 text-[10px] font-bold">
                          Confirmation Emailed
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {rec.appliedRole} ({rec.domain}) · {rec.email} {rec.phone ? `· ${rec.phone}` : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {rec.phone && (
                      <>
                        <a
                          href={`tel:${rec.phone.replace(/\s+/g, "")}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] font-bold hover:bg-slate-800"
                        >
                          <Phone className="h-3 w-3" /> Call
                        </a>
                        <a
                          href={formatWhatsAppUrl(rec.phone, rec.fullName, rec.appliedRole)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold hover:bg-emerald-700"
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
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-700 text-[11px] font-bold hover:bg-slate-50"
                      >
                        <Download className="h-3 w-3" /> Resume
                      </a>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDeleteAudit(rec.id)}
                      className="text-rose-600 hover:text-rose-700 hover:bg-rose-50 h-7 px-2"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                <p className="text-xs text-slate-700 bg-slate-50 rounded-xl p-3 border border-slate-100">
                  {rec.summary}
                </p>

                {(rec.strengths?.length > 0 || rec.gaps?.length > 0) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px]">
                    {rec.strengths?.length > 0 && (
                      <div className="rounded-lg bg-emerald-50/60 border border-emerald-100 p-2.5">
                        <span className="font-bold text-emerald-900">Key Strengths:</span>{" "}
                        <span className="text-emerald-800">{rec.strengths.join(" · ")}</span>
                      </div>
                    )}
                    {rec.gaps?.length > 0 && (
                      <div className="rounded-lg bg-amber-50/60 border border-amber-100 p-2.5">
                        <span className="font-bold text-amber-900">Gaps / Notes:</span>{" "}
                        <span className="text-amber-800">{rec.gaps.join(" · ")}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  BookOpen,
  Upload,
  Sparkles,
  CheckCircle2,
  XCircle,
  Mail,
  Trash2,
  Loader2,
  Clock,
  FileText,
  UserCheck,
  Send,
  Paperclip,
  Eye,
  X,
  Users,
  FlaskConical,
  ExternalLink,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { extractReadableTextFromFile } from "@/lib/doc-text-extractor";
import {
  saveTaskHandbookFn,
  listTaskHandbooksFn,
  deleteTaskHandbookFn,
  analyzeTaskWithHandbookFn,
  listHandbookAuditsFn,
  sendHandbookReviewEmailsFn,
  sendTestHandbookEmailFn,
  listActiveInternsForReviewFn,
  listAllInternTaskSchedulesFn,
} from "@/lib/task-handbook.functions";

export function EmployeeHandbookAudit({ employeeName }: { employeeName: string }) {
  const qc = useQueryClient();

  // Handbook upload state
  const [hbTitle, setHbTitle] = useState("");
  const [hbDesc, setHbDesc] = useState("");
  const [hbFileName, setHbFileName] = useState("");
  const [hbFileBase64, setHbFileBase64] = useState("");
  const [hbText, setHbText] = useState("");
  const [savingHb, setSavingHb] = useState(false);

  // Task vs Handbook audit state
  const [selectedHandbookId, setSelectedHandbookId] = useState("");
  const [filterHandbookId, setFilterHandbookId] = useState("ALL");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDocName, setTaskDocName] = useState("");
  const [taskDocBase64, setTaskDocBase64] = useState("");
  const [taskDocText, setTaskDocText] = useState("");
  const [manualInternName, setManualInternName] = useState("");
  const [manualInternId, setManualInternId] = useState("");
  const [manualInternEmail, setManualInternEmail] = useState("");
  const [autoSendEmail, setAutoSendEmail] = useState(true);
  const [auditing, setAuditing] = useState(false);

  // Email draft selection & sending
  const [selectedDraftIds, setSelectedDraftIds] = useState<string[]>([]);
  const [customNotes, setCustomNotes] = useState("");
  const [sendingEmails, setSendingEmails] = useState(false);
  const [previewRec, setPreviewRec] = useState<any | null>(null);
  const [testEmailInput, setTestEmailInput] = useState("");
  const [sendingTestEmail, setSendingTestEmail] = useState(false);

  // Active Intern & Submitted Day-Wise Documents Browser
  const [selectedInternUserId, setSelectedInternUserId] = useState("");
  const [auditingSlotId, setAuditingSlotId] = useState<string | null>(null);

  const handbooksQ = useQuery({
    queryKey: ["task-review-handbooks"],
    queryFn: () => listTaskHandbooksFn(),
  });

  const auditsQ = useQuery({
    queryKey: ["handbook-task-drafts", filterHandbookId],
    queryFn: () => listHandbookAuditsFn({ data: { handbookId: filterHandbookId } }),
  });

  const internsReviewQ = useQuery({
    queryKey: ["active-interns-for-review"],
    queryFn: () => listActiveInternsForReviewFn(),
  });

  const schedulesQ = useQuery({
    queryKey: ["all-intern-task-schedules"],
    queryFn: () => listAllInternTaskSchedulesFn(),
  });

  const handbooks = handbooksQ.data?.handbooks || [];
  const audits = auditsQ.data?.records || [];
  const activeInterns = internsReviewQ.data?.interns || [];
  const activeTasks = internsReviewQ.data?.tasks || [];
  const allSchedules = schedulesQ.data?.schedules || [];
  const selectedIntern = activeInterns.find((i) => i.id === selectedInternUserId) || null;
  const selectedInternTasks = selectedIntern
    ? activeTasks.filter((t) => t.assigned_to === selectedIntern.id)
    : [];
  const selectedInternSchedule = selectedIntern
    ? allSchedules.find((s) => s.userId === selectedIntern.id) || null
    : null;

  const readFile = async (
    file: File,
    setName: (v: string) => void,
    setB64: (v: string) => void,
    setTxt: (v: string) => void
  ) => {
    setName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const s = String(reader.result || "");
      setB64(s.includes(",") ? s.split(",")[1] : s);
    };
    reader.readAsDataURL(file);
    const extracted = await extractReadableTextFromFile(file, 15000);
    if (extracted) {
      setTxt(extracted);
      toast.success(`Extracted ${extracted.length.toLocaleString()} characters from ${file.name}`);
    } else {
      toast.info(`Loaded ${file.name} — paste text if it is a scanned image PDF.`);
    }
  };

  const handleSaveHandbook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hbTitle.trim()) {
      toast.error("Please enter a Handbook Title.");
      return;
    }
    if (!hbFileBase64 && !hbText.trim()) {
      toast.error("Please upload a handbook file or paste requirements.");
      return;
    }
    setSavingHb(true);
    try {
      const res = await saveTaskHandbookFn({
        data: {
          title: hbTitle.trim(),
          description: hbDesc.trim(),
          fileName: hbFileName || `${hbTitle.trim()}.txt`,
          fileBase64: hbFileBase64 || undefined,
          contentText: hbText.trim() || undefined,
          uploadedByName: employeeName,
        },
      });
      toast.success(`Handbook "${res.handbook.title}" saved!`);
      setSelectedHandbookId(res.handbook.id);
      setHbTitle("");
      setHbDesc("");
      setHbFileName("");
      setHbFileBase64("");
      setHbText("");
      await qc.invalidateQueries({ queryKey: ["task-review-handbooks"] });
    } catch (err: any) {
      toast.error(err?.message || "Failed to save handbook.");
    } finally {
      setSavingHb(false);
    }
  };

  const handleDeleteHandbook = async (id: string) => {
    try {
      await deleteTaskHandbookFn({ data: { handbookId: id } });
      if (selectedHandbookId === id) setSelectedHandbookId("");
      toast.success("Handbook removed.");
      await qc.invalidateQueries({ queryKey: ["task-review-handbooks"] });
    } catch (err: any) {
      toast.error(err?.message || "Failed to delete handbook.");
    }
  };

  const handleAnalyzeWithHandbook = async (e: React.FormEvent) => {
    e.preventDefault();
    const activeId = selectedHandbookId || handbooks[0]?.id;
    if (!activeId) {
      toast.error("Please upload and select a Handbook first.");
      return;
    }
    if (!taskDocBase64 && !taskDocText.trim()) {
      toast.error("Please upload or paste the Intern's Task Document.");
      return;
    }
    setAuditing(true);
    try {
      const res = await analyzeTaskWithHandbookFn({
        data: {
          handbookId: activeId,
          taskTitle: taskTitle.trim() || undefined,
          taskDocName: taskDocName || undefined,
          taskDocBase64: taskDocBase64 || undefined,
          taskDocText: taskDocText.trim() || undefined,
          internId: manualInternId.trim() || undefined,
          internName: manualInternName.trim() || undefined,
          internEmail: manualInternEmail.trim() || undefined,
          autoSendEmail,
          reviewedByName: employeeName,
        },
      });
      const rec = res.record;
      toast.success(
        `${rec.internName} (${rec.overallScore}/100 · ${rec.finalDecision}) — ${rec.emailStatusMessage || (rec.emailSent ? "Emailed Intern + HR!" : "Saved as draft.")}`
      );
      setTaskTitle("");
      setTaskDocName("");
      setTaskDocBase64("");
      setTaskDocText("");
      await qc.invalidateQueries({ queryKey: ["handbook-task-drafts"] });
    } catch (err: any) {
      toast.error(err?.message || "Failed to audit task against handbook.");
    } finally {
      setAuditing(false);
    }
  };

  const toggleDraft = (id: string) => {
    setSelectedDraftIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSendDrafts = async (ids: string[]) => {
    if (ids.length === 0) {
      toast.error("Select at least one review draft to email.");
      return;
    }
    setSendingEmails(true);
    try {
      const res = await sendHandbookReviewEmailsFn({
        data: {
          reviewIds: ids,
          customNotes: customNotes.trim() || undefined,
        },
      });
      toast.success(
        `Dispatched ${res.sentCount}/${res.totalRequested} branded evaluation email(s) to Intern + HR!`
      );
      setSelectedDraftIds([]);
      setCustomNotes("");
      await qc.invalidateQueries({ queryKey: ["handbook-task-drafts"] });
    } catch (err: any) {
      toast.error(err?.message || "Failed to send evaluation emails.");
    } finally {
      setSendingEmails(false);
    }
  };

  const handleSendTestEmail = async (reviewId: string) => {
    const email = testEmailInput.trim();
    if (!email || !email.includes("@")) {
      toast.error("Enter a valid test email address.");
      return;
    }
    setSendingTestEmail(true);
    try {
      await sendTestHandbookEmailFn({
        data: {
          reviewId,
          testEmail: email,
          customNotes: customNotes.trim() || undefined,
        },
      });
      toast.success(`[TEST] Branded report email sent to ${email}`);
    } catch (err: any) {
      toast.error(err?.message || "Failed to send test email.");
    } finally {
      setSendingTestEmail(false);
    }
  };

  const handleAuditInternSlot = async (
    intern: (typeof activeInterns)[number],
    slot: NonNullable<typeof selectedInternSchedule>["slots"][number]
  ) => {
    const activeId = selectedHandbookId || handbooks[0]?.id;
    if (!activeId) {
      toast.error("Please upload and select a Handbook first.");
      return;
    }
    setAuditingSlotId(slot.id);
    try {
      const res = await analyzeTaskWithHandbookFn({
        data: {
          handbookId: activeId,
          taskTitle: slot.title,
          taskDocName: slot.fileName || `${slot.title}.pdf`,
          taskDocText: [
            `Intern Name: ${intern.full_name}`,
            `Intern ID: ${intern.intern_id || "N/A"}`,
            `Intern Email: ${intern.email}`,
            `Slot #${slot.slotNumber} (Day ${slot.dayNumber} · Due ${slot.scheduledDate})`,
            `Task Title: ${slot.title}`,
            `Instructions: ${slot.instructions || ""}`,
            slot.extractedText ? `Extracted Submission Text:\n${slot.extractedText}` : "",
            `Submitted Document URL: ${slot.fileUrl || "No file URL"}`,
          ].filter(Boolean).join("\n"),
          internId: intern.intern_id || undefined,
          internName: intern.full_name,
          internEmail: intern.email,
          submissionSlotId: slot.id,
          submissionUserId: intern.id,
          autoSendEmail: true,
          reviewedByName: employeeName,
        },
      });
      toast.success(
        `Audited ${slot.title}: ${res.record.overallScore}/100 (${res.record.finalDecision}) — emailed Intern & HR!`
      );
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["handbook-task-drafts"] }),
        qc.invalidateQueries({ queryKey: ["all-intern-task-schedules"] }),
      ]);
    } catch (err: any) {
      toast.error(err?.message || "Failed to audit intern slot.");
    } finally {
      setAuditingSlotId(null);
    }
  };

  return (
    <div className="space-y-6 text-white">
      {/* 1. Upload & Save Handbook */}
      <form
        onSubmit={handleSaveHandbook}
        className="rounded-2xl border border-zinc-800 bg-[#0f0f12] p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-white" />
              Task Handbook Library (Benchmark Standard)
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Upload your official project/task handbook so AI evaluates submissions automatically without requiring a manual report.
            </p>
          </div>
          <span className="text-[11px] font-bold text-zinc-300">
            {handbooks.length} Saved Handbook{handbooks.length === 1 ? "" : "s"}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Input
            value={hbTitle}
            onChange={(e) => setHbTitle(e.target.value)}
            placeholder="Handbook Title (e.g. Week 4 Backend API Handbook)"
            className="bg-black text-white border-zinc-700"
            required
          />
          <Input
            value={hbDesc}
            onChange={(e) => setHbDesc(e.target.value)}
            placeholder="Short description / deliverables (optional)"
            className="bg-black text-white border-zinc-700"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          <Input
            value={manualInternName}
            onChange={(e) => setManualInternName(e.target.value)}
            placeholder="Intern Name (auto-detected if empty)"
            className="bg-black text-white border-zinc-700 text-xs h-9"
          />
          <Input
            value={manualInternId}
            onChange={(e) => setManualInternId(e.target.value)}
            placeholder="Intern ID (e.g. VYNT-12/26-...)"
            className="bg-black text-white border-zinc-700 text-xs h-9"
          />
          <Input
            type="email"
            value={manualInternEmail}
            onChange={(e) => setManualInternEmail(e.target.value)}
            placeholder="Intern Email (auto-detected + CC HR)"
            className="bg-black text-white border-zinc-700 text-xs h-9"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="rounded-xl border border-dashed border-zinc-700 bg-black/60 p-3.5 flex flex-col justify-center gap-2">
            <label className="text-xs font-bold text-zinc-200 flex items-center gap-1.5">
              <Upload className="h-3.5 w-3.5" /> Upload Handbook File (PDF / DOCX / TXT / MD)
            </label>
            <input
              type="file"
              accept=".pdf,.doc,.docx,.txt,.md"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) readFile(f, setHbFileName, setHbFileBase64, setHbText);
              }}
              className="text-xs text-zinc-300"
            />
            {hbFileName && (
              <p className="text-[11px] text-emerald-400 flex items-center gap-1">
                <FileText className="h-3 w-3" /> {hbFileName}
              </p>
            )}
          </div>
          <textarea
            value={hbText}
            onChange={(e) => setHbText(e.target.value)}
            rows={3}
            placeholder="Or paste handbook rules, checklist, and grading criteria here..."
            className="w-full rounded-xl border border-zinc-700 bg-black text-white placeholder:text-zinc-500 p-2.5 text-xs outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {handbooks.map((hb) => (
              <div
                key={hb.id}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold border ${
                  selectedHandbookId === hb.id
                    ? "bg-white text-black border-white"
                    : "bg-zinc-900 text-zinc-200 border-zinc-700"
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedHandbookId(hb.id)}
                  className="cursor-pointer"
                >
                  {hb.title}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteHandbook(hb.id)}
                  className="opacity-70 hover:opacity-100 cursor-pointer"
                  title="Delete Handbook"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>

          <Button
            type="submit"
            disabled={savingHb}
            className="bg-white hover:bg-zinc-200 text-black font-black gap-1.5"
          >
            {savingHb ? <Loader2 className="h-3.5 w-3.5 animate-spin text-black" /> : <BookOpen className="h-3.5 w-3.5 text-black" />}
            Save Handbook
          </Button>
        </div>
      </form>

      {/* 1.5 Active Intern Tasks & Submitted Documents Browser */}
      <div className="rounded-2xl border border-zinc-800 bg-[#0f0f12] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
              <Users className="h-4 w-4 text-emerald-400" />
              Active Intern Tasks &amp; Submitted PDF / Word Reports
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Select an active intern to view their assigned tasks and Super Admin day-wise PDF/Word submissions. Click Review to analyze against your selected Handbook and auto-email Intern + HR.
            </p>
          </div>
          <select
            value={selectedInternUserId}
            onChange={(e) => setSelectedInternUserId(e.target.value)}
            className="h-9 rounded-lg border border-zinc-700 bg-black px-3 text-xs text-white min-w-[260px]"
          >
            <option value="">-- Select Active Intern ({activeInterns.length}) --</option>
            {activeInterns.map((i) => (
              <option key={i.id} value={i.id}>
                {i.full_name} {i.intern_id ? `(${i.intern_id})` : ""}
              </option>
            ))}
          </select>
        </div>

        {selectedIntern && (
          <div className="space-y-3 pt-2 border-t border-zinc-800/80">
            {selectedInternTasks.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {selectedInternTasks.map((t) => (
                  <span
                    key={t.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-700 text-[11px] text-zinc-200"
                  >
                    <span className="font-bold text-white">{t.title}</span>
                    <span className="text-[10px] text-zinc-400">({t.status})</span>
                  </span>
                ))}
              </div>
            )}

            {selectedInternSchedule && selectedInternSchedule.slots.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {selectedInternSchedule.slots.map((slot) => (
                  <div
                    key={slot.id}
                    className="rounded-xl border border-zinc-800 bg-zinc-950 p-3.5 flex flex-col justify-between gap-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded bg-white text-black text-[10px] font-black">
                            Day {slot.dayNumber} · #{slot.slotNumber}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              slot.status === "APPROVED"
                                ? "bg-emerald-500/20 text-emerald-300"
                                : slot.status === "REJECTED"
                                  ? "bg-rose-500/20 text-rose-300"
                                  : slot.status === "SUBMITTED"
                                    ? "bg-sky-500/20 text-sky-300"
                                    : "bg-zinc-800 text-zinc-400"
                            }`}
                          >
                            {slot.status}
                          </span>
                        </div>
                        <p className="text-xs font-bold text-white mt-1.5">{slot.title}</p>
                        <p className="text-[11px] text-zinc-400">Due: {slot.scheduledDate}</p>
                      </div>
                      {typeof slot.score === "number" && (
                        <span className="text-xs font-black text-emerald-400">{slot.score}/100</span>
                      )}
                    </div>

                    {slot.fileUrl ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-800/80">
                        <a
                          href={slot.fileUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] text-sky-300 hover:underline inline-flex items-center gap-1 truncate max-w-[200px]"
                        >
                          <FileText className="h-3.5 w-3.5 shrink-0" />
                          {slot.fileName || "Open Submission"}
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                        <Button
                          type="button"
                          size="sm"
                          disabled={auditingSlotId === slot.id}
                          onClick={() => handleAuditInternSlot(selectedIntern, slot)}
                          className="h-7 bg-white hover:bg-zinc-200 text-black font-black text-[11px] gap-1"
                        >
                          {auditingSlotId === slot.id ? (
                            <Loader2 className="h-3 w-3 animate-spin text-black" />
                          ) : (
                            <Sparkles className="h-3 w-3 text-black" />
                          )}
                          Review vs. Handbook
                        </Button>
                      </div>
                    ) : (
                      <p className="text-[11px] text-zinc-500 italic">
                        Awaiting intern PDF / Word upload.
                      </p>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-zinc-500">
                No Super Admin day-wise upload schedule allocated for {selectedIntern.full_name} yet.
              </p>
            )}
          </div>
        )}
      </div>

      {/* 2. Analyze Task Against Handbook (Auto-Detects Intern ID/Name/Email) */}
      <form
        onSubmit={handleAnalyzeWithHandbook}
        className="rounded-2xl border border-zinc-800 bg-[#0f0f12] p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-white" />
              Audit Intern Task vs. Handbook (Auto-Match Intern &amp; Email Draft)
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              AI extracts Intern ID, Name &amp; Email from the document, matches them in Supabase, scores against the handbook + 80/20 Human rule, and saves a branded email draft.
            </p>
          </div>
          <select
            value={selectedHandbookId || handbooks[0]?.id || ""}
            onChange={(e) => setSelectedHandbookId(e.target.value)}
            className="h-9 rounded-lg border border-zinc-700 bg-black px-3 text-xs text-white"
          >
            <option value="">-- Select Handbook --</option>
            {handbooks.map((h) => (
              <option key={h.id} value={h.id}>
                {h.title}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          <Input
            value={manualInternName}
            onChange={(e) => setManualInternName(e.target.value)}
            placeholder="Intern Name (auto-detected if empty)"
            className="bg-black text-white border-zinc-700 text-xs h-9"
          />
          <Input
            value={manualInternId}
            onChange={(e) => setManualInternId(e.target.value)}
            placeholder="Intern ID (e.g. VYNT-12/26-...)"
            className="bg-black text-white border-zinc-700 text-xs h-9"
          />
          <Input
            type="email"
            value={manualInternEmail}
            onChange={(e) => setManualInternEmail(e.target.value)}
            placeholder="Intern Email (auto-detected + CC HR)"
            className="bg-black text-white border-zinc-700 text-xs h-9"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="space-y-3">
            <Input
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="Task Title (optional — auto-named from handbook if empty)"
              className="bg-black text-white border-zinc-700"
            />
            <div className="rounded-xl border border-dashed border-zinc-700 bg-black/60 p-3.5 space-y-2">
              <label className="text-xs font-bold text-zinc-200 flex items-center gap-1.5">
                <Upload className="h-3.5 w-3.5" /> Upload Intern Task Document (Attached to Email)
              </label>
              <input
                type="file"
                accept=".pdf,.doc,.docx,.txt,.md"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) readFile(f, setTaskDocName, setTaskDocBase64, setTaskDocText);
                }}
                className="text-xs text-zinc-300"
              />
              {taskDocName && (
                <p className="text-[11px] text-emerald-400 flex items-center gap-1">
                  <Paperclip className="h-3 w-3" /> {taskDocName}
                </p>
              )}
            </div>
          </div>

          <textarea
            value={taskDocText}
            onChange={(e) => setTaskDocText(e.target.value)}
            rows={5}
            placeholder="Or paste the intern's task report here (include Intern ID, Name & Email for auto-matching)..."
            className="w-full rounded-xl border border-zinc-700 bg-black text-white placeholder:text-zinc-500 p-2.5 text-xs outline-none"
          />
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-200 cursor-pointer">
            <input
              type="checkbox"
              checked={autoSendEmail}
              onChange={(e) => setAutoSendEmail(e.target.checked)}
              className="rounded border-zinc-600"
            />
            Auto-send branded evaluation email immediately after audit
          </label>

          <Button
            type="submit"
            disabled={auditing}
            className="bg-white hover:bg-zinc-200 text-black font-black gap-1.5"
          >
            {auditing ? <Loader2 className="h-4 w-4 animate-spin text-black" /> : <Sparkles className="h-4 w-4 text-black" />}
            {auditing ? "Auditing vs. Handbook..." : "Analyze vs. Handbook & Save Draft"}
          </Button>
        </div>
      </form>

      {/* 3. Stored Scores & Branded Email Drafts */}
      <div className="rounded-2xl border border-zinc-800 bg-[#0f0f12] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
              <Mail className="h-4 w-4 text-white" />
              Stored Scores &amp; Branded Email Drafts ({audits.length})
            </h3>
            <p className="text-xs text-zinc-400">
              Filter by handbook, review positives/flaws/modifications, and send branded emails with attached documents in one click.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filterHandbookId}
              onChange={(e) => setFilterHandbookId(e.target.value)}
              className="h-8 rounded-lg border border-zinc-700 bg-black px-2.5 text-xs text-white"
            >
              <option value="ALL">All Handbooks</option>
              {handbooks.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.title}
                </option>
              ))}
            </select>
            <Button
              type="button"
              size="sm"
              disabled={sendingEmails || selectedDraftIds.length === 0}
              onClick={() => handleSendDrafts(selectedDraftIds)}
              className="h-8 bg-white hover:bg-zinc-200 text-black font-black text-xs gap-1.5"
            >
              {sendingEmails ? <Loader2 className="h-3.5 w-3.5 animate-spin text-black" /> : <Send className="h-3.5 w-3.5 text-black" />}
              Send to Selected ({selectedDraftIds.length})
            </Button>
          </div>
        </div>

        <Input
          value={customNotes}
          onChange={(e) => setCustomNotes(e.target.value)}
          placeholder="Optional reviewer note to include inside the next dispatched corporate email..."
          className="bg-black text-white border-zinc-700 text-xs"
        />

        {audits.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-800 p-8 text-center text-xs text-zinc-400">
            No handbook-audited drafts yet. Upload a handbook and analyze a task report above.
          </div>
        ) : (
          <div className="space-y-3">
            {audits.map((rec) => (
              <div
                key={rec.id}
                className="rounded-xl border border-zinc-800 bg-black/60 p-4 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={selectedDraftIds.includes(rec.id)}
                      onChange={() => toggleDraft(rec.id)}
                      className="mt-1 rounded border-zinc-600"
                    />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-sm text-white">{rec.internName}</span>
                        <span className="text-[10px] font-mono text-zinc-300 bg-zinc-900 border border-zinc-700 px-2 py-0.5 rounded-md">
                          {rec.internId}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black ${
                            rec.finalDecision === "APPROVED"
                              ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                              : "bg-rose-500/20 text-rose-300 border border-rose-500/40"
                          }`}
                        >
                          {rec.finalDecision === "APPROVED" ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <XCircle className="h-3 w-3" />
                          )}
                          {rec.finalDecision} · {rec.overallScore}/100
                        </span>
                        {rec.matchedProfileId && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-200 text-[10px] font-bold">
                            <UserCheck className="h-3 w-3" /> DB Matched
                          </span>
                        )}
                        {rec.emailSent && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 text-[10px] font-black">
                            {rec.emailStatusMessage || "Emailed Intern + HR"}
                          </span>
                        )}
                        {rec.evaluatedByModel && (
                          <span className="px-2 py-0.5 rounded-full bg-violet-500/15 border border-violet-500/30 text-violet-300 text-[10px] font-bold">
                            {rec.evaluatedByModel}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        {rec.taskTitle} · Handbook: {rec.handbookTitle} · {rec.internEmail || "HR Only (no intern email)"} · Human {rec.humanPercent}% / AI {rec.aiPercent}%
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {rec.resubmitDueAt && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-300">
                        <Clock className="h-3 w-3" /> Due: {new Date(rec.resubmitDueAt).toLocaleDateString("en-IN")}
                      </span>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setPreviewRec(rec)}
                      className="h-7 bg-zinc-900 hover:bg-zinc-800 text-white border-zinc-700 font-bold text-[11px] gap-1"
                    >
                      <Eye className="h-3 w-3" /> Preview Email
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={sendingEmails}
                      onClick={() => handleSendDrafts([rec.id])}
                      className="h-7 bg-white hover:bg-zinc-200 text-black font-black text-[11px] gap-1"
                    >
                      <Send className="h-3 w-3 text-black" />
                      {rec.emailSent ? "Resend" : "Send Email"}
                    </Button>
                  </div>
                </div>

                <p className="text-xs text-zinc-200 bg-zinc-950 rounded-lg p-2.5 border border-zinc-800">
                  {rec.summary}
                </p>

                {/* Deep Multi-Axis Breakdown */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
                  <div className="rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-2">
                    <span className="text-zinc-400 block text-[10px]">Formatting</span>
                    <span className="font-black text-white">{rec.formattingScore ?? rec.handbookComplianceScore}%</span>
                  </div>
                  <div className="rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-2">
                    <span className="text-zinc-400 block text-[10px]">Information</span>
                    <span className="font-black text-white">{rec.informationScore ?? rec.overallScore}%</span>
                  </div>
                  <div className="rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-2">
                    <span className="text-zinc-400 block text-[10px]">Grammar</span>
                    <span className="font-black text-white">{rec.grammarScore ?? 85}%</span>
                  </div>
                  <div className="rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-2">
                    <span className="text-zinc-400 block text-[10px]">Structure</span>
                    <span className="font-black text-white">{rec.structureScore ?? rec.handbookComplianceScore}%</span>
                  </div>
                  <div className="rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-2">
                    <span className="text-zinc-400 block text-[10px]">Footer Branding/ID</span>
                    <span className={`font-black inline-flex items-center gap-1 ${rec.hasFooterBrandingOrInternId ? "text-emerald-400" : "text-amber-400"}`}>
                      <ShieldCheck className="h-3 w-3" />
                      {rec.hasFooterBrandingOrInternId ? "Verified" : "Missing"}
                    </span>
                  </div>
                </div>

                {(rec.grammarMistakes?.length > 0 || rec.formattingNotes) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px]">
                    <div className="rounded-lg bg-zinc-950 border border-zinc-800 p-2.5">
                      <span className="font-bold text-sky-400 block mb-1">Formatting &amp; Footer Audit</span>
                      <span className="text-zinc-300">
                        {rec.formattingNotes || "Checked"} {rec.footerVerificationNotes ? `· ${rec.footerVerificationNotes}` : ""}
                      </span>
                    </div>
                    <div className="rounded-lg bg-zinc-950 border border-zinc-800 p-2.5">
                      <span className="font-bold text-rose-400 block mb-1">Grammar Mistakes</span>
                      <span className="text-zinc-300">
                        {rec.grammarMistakes?.length ? rec.grammarMistakes.join(" · ") : "No major grammar mistakes detected."}
                      </span>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-[11px]">
                  <div className="rounded-lg bg-zinc-950 border border-zinc-800 p-2.5">
                    <span className="font-bold text-emerald-400 block mb-1">Positives</span>
                    <span className="text-zinc-300">{rec.positives?.join(" · ") || "—"}</span>
                  </div>
                  <div className="rounded-lg bg-zinc-950 border border-zinc-800 p-2.5">
                    <span className="font-bold text-amber-400 block mb-1">Flaws &amp; Missing</span>
                    <span className="text-zinc-300">
                      {[...(rec.missingRequirements || []), ...(rec.flawsAndMistakes || [])].join(" · ") || "None"}
                    </span>
                  </div>
                  <div className="rounded-lg bg-zinc-950 border border-zinc-800 p-2.5">
                    <span className="font-bold text-white block mb-1">Modifications Required</span>
                    <span className="text-zinc-300">{rec.modificationsRequired?.join(" · ") || "None"}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Live Branded Corporate Email Preview Modal */}
      {previewRec && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-zinc-800 bg-[#0c0c0f] shadow-2xl">
            {/* Modal Bar */}
            <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-3.5 border-b border-zinc-800 bg-[#0c0c0f]/95 backdrop-blur">
              <div>
                <h4 className="text-sm font-extrabold text-white flex items-center gap-2">
                  <Mail className="h-4 w-4 text-emerald-400" />
                  Live Branded Email Preview
                </h4>
                <p className="text-[11px] text-zinc-400">
                  To: <span className="text-white font-mono">{previewRec.internEmail || "No email extracted"}</span> · Attachment: <span className="text-zinc-200">{previewRec.taskDocName}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewRec(null)}
                className="h-8 w-8 rounded-lg bg-zinc-900 border border-zinc-700 text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Meta Header */}
            <div className="px-5 py-3 bg-zinc-950 border-b border-zinc-800 text-xs space-y-1">
              <div>
                <span className="text-zinc-500 font-semibold">Subject:</span>{" "}
                <span className="text-white font-bold">{previewRec.draftEmailSubject}</span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-400">
                <span>Intern: <strong className="text-white">{previewRec.internName}</strong></span>
                <span>ID: <strong className="text-zinc-200 font-mono">{previewRec.internId}</strong></span>
                <span>DB Sync: <strong className={previewRec.matchedProfileId ? "text-emerald-400" : "text-amber-400"}>{previewRec.matchedProfileId ? "Matched" : "Manual"}</strong></span>
              </div>
            </div>

            {/* Simulated Email Body (exact corporate branding) */}
            <div className="p-5">
              <div className="rounded-xl overflow-hidden border border-zinc-300 bg-white text-slate-900 shadow-lg">
                <div className="bg-slate-900 px-5 py-4 text-white flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[10px] uppercase tracking-widest text-slate-400 font-bold">
                      Vyntyra Consultancy Services · Project VyNexa
                    </div>
                    <div className="text-base font-extrabold mt-1">
                      {previewRec.finalDecision === "APPROVED"
                        ? "Official Task Approval & Evaluation Report"
                        : "Task Review Notice — Resubmission Required"}
                    </div>
                    <div className="text-[11px] text-slate-300 mt-0.5">
                      Handbook: {previewRec.handbookTitle}
                    </div>
                  </div>
                  <span
                    className={`px-3 py-1 rounded-full text-[10px] font-black uppercase text-white shrink-0 ${
                      previewRec.finalDecision === "APPROVED" ? "bg-emerald-600" : "bg-rose-600"
                    }`}
                  >
                    {previewRec.finalDecision === "APPROVED" ? "ACCEPTED" : "REJECTED"}
                  </span>
                </div>

                <div className="p-5 space-y-4 text-xs">
                  <p className="text-slate-800">
                    Dear <strong>{previewRec.internName}</strong> ({previewRec.internId}),
                  </p>
                  <p className="text-slate-600 leading-relaxed">
                    Your submitted task document <strong>&ldquo;{previewRec.taskTitle}&rdquo;</strong> ({previewRec.taskDocName}) has been evaluated against <strong>&ldquo;{previewRec.handbookTitle}&rdquo;</strong> and our 80% Human / 20% AI policy.
                  </p>

                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-center">
                      <div className="text-[9px] uppercase font-bold text-slate-500">Overall Score</div>
                      <div className="text-lg font-black text-slate-900">{previewRec.overallScore}/100</div>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-center">
                      <div className="text-[9px] uppercase font-bold text-slate-500">Handbook Match</div>
                      <div className="text-lg font-black text-slate-900">{previewRec.handbookComplianceScore}%</div>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-center">
                      <div className="text-[9px] uppercase font-bold text-slate-500">Human / AI</div>
                      <div className={`text-sm font-black mt-1 ${previewRec.passes80_20Rule ? "text-emerald-600" : "text-rose-600"}`}>
                        {previewRec.humanPercent}% / {previewRec.aiPercent}%
                      </div>
                    </div>
                  </div>

                  {previewRec.finalDecision === "REJECTED" && previewRec.resubmitDueAt && (
                    <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-rose-900">
                      <div className="font-extrabold uppercase text-[10px]">Why Rejected &amp; 2-Day Deadline</div>
                      <p className="mt-1">{previewRec.summary}</p>
                      <p className="mt-1 font-extrabold">
                        Resubmission Due: {new Date(previewRec.resubmitDueAt).toLocaleString("en-IN")} IST
                      </p>
                    </div>
                  )}

                  {previewRec.positives?.length > 0 && (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3">
                      <div className="font-extrabold text-emerald-800 uppercase text-[10px]">Positive Highlights</div>
                      <ul className="list-disc pl-4 mt-1 text-slate-700 space-y-0.5">
                        {previewRec.positives.map((p: string, i: number) => <li key={i}>{p}</li>)}
                      </ul>
                    </div>
                  )}

                  {(previewRec.missingRequirements?.length > 0 || previewRec.flawsAndMistakes?.length > 0) && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3">
                      <div className="font-extrabold text-amber-800 uppercase text-[10px]">Mistakes &amp; Missing Handbook Items</div>
                      <ul className="list-disc pl-4 mt-1 text-slate-700 space-y-0.5">
                        {[...(previewRec.missingRequirements || []), ...(previewRec.flawsAndMistakes || [])].map((m: string, i: number) => (
                          <li key={i}>{m}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {previewRec.modificationsRequired?.length > 0 && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <div className="font-extrabold text-slate-800 uppercase text-[10px]">Required Modifications</div>
                      <ul className="list-disc pl-4 mt-1 text-slate-700 space-y-0.5">
                        {previewRec.modificationsRequired.map((m: string, i: number) => <li key={i}>{m}</li>)}
                      </ul>
                    </div>
                  )}

                  <div className="border-t border-slate-200 pt-3 text-[11px] text-slate-500">
                    <div className="font-bold text-slate-900">Quality Assurance &amp; Mentorship Directorate</div>
                    <div>Vyntyra Consultancy Services · UDYAM Reg: UDYAM-AP-10-0143100</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer Actions + Send Test Email */}
            <div className="px-5 py-3.5 border-t border-zinc-800 bg-zinc-950 space-y-2.5">
              <div className="flex flex-col sm:flex-row items-center gap-2 justify-between">
                <Input
                  value={customNotes}
                  onChange={(e) => setCustomNotes(e.target.value)}
                  placeholder="Add optional note to email..."
                  className="bg-black text-white border-zinc-700 text-xs h-9"
                />
                <Button
                  type="button"
                  disabled={sendingEmails || !previewRec.internEmail}
                  onClick={async () => {
                    await handleSendDrafts([previewRec.id]);
                    setPreviewRec(null);
                  }}
                  className="bg-white hover:bg-zinc-200 text-black font-black text-xs h-9 shrink-0 gap-1.5"
                >
                  <Send className="h-3.5 w-3.5 text-black" /> Send to Intern + HR
                </Button>
              </div>
              <div className="flex flex-col sm:flex-row items-center gap-2 pt-2 border-t border-zinc-800/80">
                <Input
                  type="email"
                  value={testEmailInput}
                  onChange={(e) => setTestEmailInput(e.target.value)}
                  placeholder="Test recipient email (e.g. your email)..."
                  className="bg-black text-white border-zinc-700 text-xs h-8"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={sendingTestEmail}
                  onClick={() => handleSendTestEmail(previewRec.id)}
                  className="bg-zinc-900 hover:bg-zinc-800 text-white border-zinc-700 font-bold text-xs h-8 shrink-0 gap-1.5"
                >
                  {sendingTestEmail ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FlaskConical className="h-3.5 w-3.5 text-violet-400" />
                  )}
                  Send Test Email
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

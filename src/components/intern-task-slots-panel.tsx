import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  CalendarDays,
  Upload,
  FileText,
  CheckCircle2,
  XCircle,
  Clock,
  Loader2,
  Sparkles,
  ExternalLink,
} from "lucide-react";
import {
  getInternTaskScheduleFn,
  submitInternSlotDocumentFn,
} from "@/lib/task-handbook.functions";
import { extractReadableTextFromFile } from "@/lib/doc-text-extractor";

export function InternTaskSlotsPanel({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const [uploadingSlotId, setUploadingSlotId] = useState<string | null>(null);

  const scheduleQ = useQuery({
    queryKey: ["intern-task-schedule", userId],
    queryFn: () => getInternTaskScheduleFn({ data: { userId } }),
    enabled: Boolean(userId),
  });

  const schedule = scheduleQ.data?.schedule;

  if (scheduleQ.isLoading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-xs text-slate-500">
        Loading your day-wise task submission schedule...
      </div>
    );
  }

  if (!schedule || !schedule.slots?.length) {
    return null;
  }

  const submittedCount = schedule.slots.filter((s) => s.status !== "PENDING").length;

  const handleSlotFileUpload = async (
    slotId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const lower = file.name.toLowerCase();
    if (!/\.(pdf|doc|docx)$/i.test(lower)) {
      toast.error("Invalid file type. Only PDF (.pdf) or Word (.doc, .docx) documents are allowed.");
      e.target.value = "";
      return;
    }

    setUploadingSlotId(slotId);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const s = String(reader.result || "");
          resolve(s.includes(",") ? s.split(",")[1] : s);
        };
        reader.onerror = () => reject(new Error("Failed to read file"));
        reader.readAsDataURL(file);
      });

      const extractedText = await extractReadableTextFromFile(file, 15000);

      await submitInternSlotDocumentFn({
        data: {
          userId,
          slotId,
          fileName: file.name,
          fileMimeType: file.type || "application/pdf",
          fileBase64: base64,
          extractedText: extractedText || undefined,
        },
      });
      toast.success(`Uploaded "${file.name}"! Visible to Employee Mentors & Super Admin.`);
      await qc.invalidateQueries({ queryKey: ["intern-task-schedule", userId] });
    } catch (err: any) {
      toast.error(err?.message || "Failed to upload document.");
    } finally {
      setUploadingSlotId(null);
      e.target.value = "";
    }
  };

  return (
    <div className="rounded-3xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <CalendarDays className="h-5 w-5 text-slate-800" />
            <h2 className="font-extrabold text-slate-900 text-base">
              {schedule.scheduleTitle} — Day-Wise PDF / Word Uploads
            </h2>
          </div>
          <p className="text-xs text-slate-600 mt-0.5">
            {schedule.totalTasks} Tasks across {schedule.totalDays} Days ({schedule.breakIntervalDays > 0 ? `${schedule.breakIntervalDays}-day break between tasks` : "Daily schedule"}) · PDF (.pdf) &amp; Word (.doc/.docx) only
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="px-3 py-1 rounded-full bg-slate-900 text-white text-xs font-bold">
            {submittedCount} / {schedule.slots.length} Submitted
          </span>
        </div>
      </div>

      <div className="p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {schedule.slots.map((slot) => {
          const isUploading = uploadingSlotId === slot.id;
          return (
            <div
              key={slot.id}
              className={`rounded-2xl border p-4 space-y-3 transition-all ${
                slot.status === "APPROVED"
                  ? "border-emerald-200 bg-emerald-50/40"
                  : slot.status === "REJECTED"
                  ? "border-rose-200 bg-rose-50/40"
                  : slot.status === "SUBMITTED"
                  ? "border-indigo-200 bg-indigo-50/30"
                  : "border-slate-200 bg-white"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                    Slot #{slot.slotNumber} · Day {slot.dayNumber} · {slot.scheduledDate}
                  </span>
                  <h3 className="font-bold text-sm text-slate-900 mt-0.5">{slot.title}</h3>
                </div>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${
                    slot.status === "APPROVED"
                      ? "bg-emerald-100 text-emerald-800"
                      : slot.status === "REJECTED"
                      ? "bg-rose-100 text-rose-800"
                      : slot.status === "SUBMITTED"
                      ? "bg-indigo-100 text-indigo-800"
                      : "bg-slate-100 text-slate-700"
                  }`}
                >
                  {slot.status === "APPROVED" ? (
                    <CheckCircle2 className="h-3 w-3" />
                  ) : slot.status === "REJECTED" ? (
                    <XCircle className="h-3 w-3" />
                  ) : (
                    <Clock className="h-3 w-3" />
                  )}
                  {slot.status}
                </span>
              </div>

              {slot.instructions && (
                <p className="text-xs text-slate-600 line-clamp-2">{slot.instructions}</p>
              )}

              {slot.fileName && (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-white border border-slate-200 px-3 py-2 text-xs">
                  <span className="flex items-center gap-1.5 font-semibold text-slate-800 truncate">
                    <FileText className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                    <span className="truncate">{slot.fileName}</span>
                  </span>
                  {slot.fileUrl && (
                    <a
                      href={slot.fileUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-indigo-600 hover:underline shrink-0 inline-flex items-center gap-0.5 font-bold"
                    >
                      View <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              )}

              {slot.score !== undefined && slot.score !== null && (
                <div className="rounded-xl bg-white border border-slate-200 p-2.5 text-xs space-y-1">
                  <div className="font-extrabold text-slate-900 flex items-center gap-1">
                    <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                    AI Evaluation Score: {slot.score}/100
                  </div>
                  {slot.reviewSummary && (
                    <p className="text-[11px] text-slate-600 line-clamp-3">{slot.reviewSummary}</p>
                  )}
                </div>
              )}

              <label className="block">
                <span className="sr-only">Upload PDF or Word document</span>
                <div className="flex items-center justify-center gap-1.5 w-full py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer transition-colors">
                  {isUploading ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Uploading...
                    </>
                  ) : (
                    <>
                      <Upload className="h-3.5 w-3.5" />
                      {slot.fileName ? "Re-Upload PDF / Word" : "Upload PDF / Word"}
                    </>
                  )}
                </div>
                <input
                  type="file"
                  accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  disabled={isUploading}
                  onChange={(e) => handleSlotFileUpload(slot.id, e)}
                  className="hidden"
                />
              </label>
            </div>
          );
        })}
      </div>
    </div>
  );
}

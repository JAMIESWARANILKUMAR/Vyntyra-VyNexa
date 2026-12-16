import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, XCircle, ClipboardCheck, ExternalLink, RefreshCw, Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  listPendingTaskScoreReviewsFn,
  approveEmployeeTaskScoreFn,
  sendTaskToEmployeeForVerificationFn,
  listTeamMembers,
  type TaskScoreReviewItem,
} from "@/lib/operations.functions";

export function AdminTaskScoreApprovals() {
  const qc = useQueryClient();
  const reviewsQ = useQuery({
    queryKey: ["admin-task-score-reviews"],
    queryFn: () => listPendingTaskScoreReviewsFn(),
  });
  const [editedScores, setEditedScores] = useState<Record<string, number>>({});
  const [processingId, setProcessingId] = useState<string | null>(null);

  // Send Task / PDF to Employee for Verification
  const teamQ = useQuery({
    queryKey: ["team-members"],
    queryFn: () => listTeamMembers(),
  });
  const employees = (teamQ.data || []).filter((m: any) => m.role === "employee");
  const interns = (teamQ.data || []).filter((m: any) => m.role === "intern");
  const [empId, setEmpId] = useState("");
  const [internId, setInternId] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [pdfUrl, setPdfUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [sendingToEmp, setSendingToEmp] = useState(false);

  const handleSendToEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!empId || !taskTitle.trim()) {
      toast.error("Please select an Employee and enter a Task Title.");
      return;
    }
    setSendingToEmp(true);
    try {
      await sendTaskToEmployeeForVerificationFn({
        data: {
          employeeId: empId,
          internId: internId || null,
          title: taskTitle.trim(),
          pdfUrl: pdfUrl.trim() || null,
          notes: notes.trim(),
        },
      });
      toast.success("Task & PDF sent to Employee for verification!");
      setTaskTitle("");
      setPdfUrl("");
      setNotes("");
      qc.invalidateQueries({ queryKey: ["tasks"] });
    } catch (err: any) {
      toast.error(err?.message || "Failed to send task to employee");
    } finally {
      setSendingToEmp(false);
    }
  };

  const reviews: TaskScoreReviewItem[] = reviewsQ.data || [];

  const handleDecision = async (item: TaskScoreReviewItem, decision: "approved" | "rejected") => {
    setProcessingId(item.task_id);
    try {
      const finalScore = editedScores[item.task_id] ?? item.proposed_score;
      await approveEmployeeTaskScoreFn({
        data: { taskId: item.task_id, decision, finalScore },
      });
      toast.success(
        decision === "approved"
          ? `Approved score (${finalScore}/100) for ${item.intern_name}! Marks updated automatically.`
          : `Rejected score review for ${item.intern_name}.`
      );
      qc.invalidateQueries({ queryKey: ["admin-task-score-reviews"] });
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["admin-intern-tasks"] });
    } catch (err: any) {
      toast.error(err?.message || "Failed to process review");
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
      <div className="px-5 py-4 border-b flex items-center justify-between bg-slate-50/70">
        <div>
          <h2 className="font-semibold text-sm flex items-center gap-2 text-slate-900">
            <ClipboardCheck className="h-4 w-4 text-emerald-600" /> Employee Task Reviews &amp; Score Approvals
          </h2>
          <p className="text-xs text-slate-500">
            Review scores submitted by employees/mentors for intern tasks &amp; PDFs. Accepting updates the intern&apos;s task marks automatically.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => reviewsQ.refetch()} disabled={reviewsQ.isFetching}>
          <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${reviewsQ.isFetching ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      <div className="p-4 space-y-4">
        {/* Super Admin -> Send Task / PDF to Employee for Verification */}
        <form onSubmit={handleSendToEmployee} className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 space-y-3">
          <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
            <Send className="h-3.5 w-3.5 text-indigo-600" />
            Send Day-to-Day Task / PDF to Employee for Verification
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <select
              value={empId}
              onChange={(e) => setEmpId(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900"
            >
              <option value="">-- Select Employee ({employees.length}) * --</option>
              {employees.map((e: any) => (
                <option key={e.id} value={e.id}>
                  {e.full_name} ({e.employee_id || e.email})
                </option>
              ))}
            </select>
            <select
              value={internId}
              onChange={(e) => setInternId(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900"
            >
              <option value="">-- Optional: Select Intern ({interns.length}) --</option>
              {interns.map((i: any) => (
                <option key={i.id} value={i.id}>
                  {i.full_name} ({i.intern_id || i.email})
                </option>
              ))}
            </select>
            <Input
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="Task Title *"
              className="h-9 text-xs bg-white"
            />
            <Input
              value={pdfUrl}
              onChange={(e) => setPdfUrl(e.target.value)}
              placeholder="PDF / Report URL (optional)"
              className="h-9 text-xs bg-white font-mono"
            />
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Verification instructions for the employee..."
              className="h-9 text-xs bg-white flex-1"
            />
            <Button type="submit" size="sm" disabled={sendingToEmp} className="h-9 px-4 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shrink-0">
              {sendingToEmp ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Send className="h-3.5 w-3.5 mr-1.5" />}
              Send to Employee for Verification
            </Button>
          </div>
        </form>

        {reviews.length === 0 ? (
          <div className="text-center py-6 text-xs text-slate-400">
            No employee task score reviews submitted yet.
          </div>
        ) : (
          reviews.map((r) => (
            <div key={r.id} className="rounded-xl border border-slate-200 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-bold text-sm text-slate-900">{r.task_title}</span>
                  <Badge
                    className={`text-[10px] uppercase ${
                      r.status === "approved"
                        ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                        : r.status === "rejected"
                        ? "bg-rose-100 text-rose-800 border-rose-200"
                        : "bg-amber-100 text-amber-800 border-amber-200"
                    }`}
                  >
                    {r.status === "pending_admin" ? "Pending Super Admin" : r.status}
                  </Badge>
                </div>
                <div className="text-xs text-slate-600">
                  <strong>Intern:</strong> {r.intern_name} · <strong>Reviewed by:</strong> {r.employee_name}
                </div>
                <div className="text-xs text-slate-500">{r.review_notes}</div>
                {r.verified_pdf_url && (
                  <a
                    href={r.verified_pdf_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline pt-1"
                  >
                    View Verified PDF / Report <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-slate-600">Score:</span>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={editedScores[r.task_id] ?? r.proposed_score}
                    onChange={(e) =>
                      setEditedScores((prev) => ({
                        ...prev,
                        [r.task_id]: Number(e.target.value) || 0,
                      }))
                    }
                    className="w-20 h-8 text-xs font-bold"
                  />
                </div>
                <Button
                  size="sm"
                  disabled={processingId === r.task_id}
                  onClick={() => handleDecision(r, "approved")}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white h-8 text-xs gap-1"
                >
                  {processingId === r.task_id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                  Accept &amp; Update Marks
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={processingId === r.task_id}
                  onClick={() => handleDecision(r, "rejected")}
                  className="border-rose-200 text-rose-700 hover:bg-rose-50 h-8 text-xs gap-1"
                >
                  <XCircle className="h-3.5 w-3.5" /> Reject
                </Button>
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
}

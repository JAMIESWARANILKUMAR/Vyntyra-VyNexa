import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, XCircle, ClipboardCheck, ExternalLink, RefreshCw, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  listPendingTaskScoreReviewsFn,
  approveEmployeeTaskScoreFn,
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

      <div className="p-4 space-y-3">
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

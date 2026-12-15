import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, Award, Loader2, Send, ClipboardCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import {
  createMentorTaskForInternFn,
  submitEmployeeTaskScoreFn,
} from "@/lib/operations.functions";

interface EmployeeMentorshipTaskPanelProps {
  interns: any[];
  tasks: any[];
  employeeName: string;
}

export function EmployeeMentorshipTaskPanel({
  interns = [],
  tasks = [],
  employeeName,
}: EmployeeMentorshipTaskPanelProps) {
  const qc = useQueryClient();

  // Assign Task to Mentored Intern
  const [internId, setInternId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [taskFileUrl, setTaskFileUrl] = useState("");
  const [assigning, setAssigning] = useState(false);

  // Review & Score Task for Super Admin Approval
  const [reviewTaskId, setReviewTaskId] = useState("");
  const [score, setScore] = useState(90);
  const [reviewNotes, setReviewNotes] = useState("");
  const [verifiedPdfUrl, setVerifiedPdfUrl] = useState("");
  const [submittingScore, setSubmittingScore] = useState(false);

  const handleAssignTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!internId || !title.trim()) {
      toast.error("Please select a mentored intern and enter a task title.");
      return;
    }
    setAssigning(true);
    try {
      await createMentorTaskForInternFn({
        data: {
          internId,
          title: title.trim(),
          description: description.trim(),
          dueDate: dueDate || undefined,
          taskFileUrl: taskFileUrl.trim() || null,
          priority: "medium",
          credits: 100,
        },
      });
      toast.success("Task assigned to mentored intern!");
      setTitle("");
      setDescription("");
      setTaskFileUrl("");
      qc.invalidateQueries({ queryKey: ["my-tasks"] });
      qc.invalidateQueries({ queryKey: ["tasks"] });
    } catch (err: any) {
      toast.error(err?.message || "Failed to assign task");
    } finally {
      setAssigning(false);
    }
  };

  const handleSubmitScore = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosenTask = tasks.find((t) => t.id === reviewTaskId);
    if (!chosenTask || !reviewNotes.trim()) {
      toast.error("Select a task and enter your review notes.");
      return;
    }
    setSubmittingScore(true);
    try {
      await submitEmployeeTaskScoreFn({
        data: {
          taskId: chosenTask.id,
          taskTitle: chosenTask.title,
          internId: chosenTask.assigned_to || chosenTask.target_user_id || "",
          internName: chosenTask.profiles?.full_name || "Intern",
          employeeName: employeeName || "Mentor",
          proposedScore: Number(score) || 0,
          reviewNotes: reviewNotes.trim(),
          verifiedPdfUrl: verifiedPdfUrl.trim() || chosenTask.task_file_url || null,
        },
      });
      toast.success("Task review & score submitted to Super Admin for final approval!");
      setReviewTaskId("");
      setReviewNotes("");
      setVerifiedPdfUrl("");
      qc.invalidateQueries({ queryKey: ["admin-task-score-reviews"] });
    } catch (err: any) {
      toast.error(err?.message || "Failed to submit score");
    } finally {
      setSubmittingScore(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* 1. Allocate Task to Mentorship Intern */}
      <form
        onSubmit={handleAssignTask}
        className="rounded-3xl border border-slate-800 bg-[#0E131F]/90 p-6 shadow-xl space-y-4 text-slate-100"
      >
        <div className="flex items-center gap-2 text-sm font-bold text-white">
          <Plus className="h-4 w-4 text-indigo-400" />
          Assign Task to Mentored Intern
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <Label className="text-xs text-slate-300">Select Mentored Intern *</Label>
            <select
              value={internId}
              onChange={(e) => setInternId(e.target.value)}
              className="w-full h-9 mt-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 text-xs text-white"
            >
              <option value="">-- Choose Intern ({interns.length}) --</option>
              {interns.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.full_name} ({i.intern_id || i.email})
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label className="text-xs text-slate-300">Due Date</Label>
            <Input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="h-9 mt-1 bg-slate-900 border-slate-700 text-xs text-white"
            />
          </div>
        </div>

        <div>
          <Label className="text-xs text-slate-300">Task Title *</Label>
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Daily API Integration & PDF Report"
            className="h-9 mt-1 bg-slate-900 border-slate-700 text-xs text-white"
          />
        </div>

        <div>
          <Label className="text-xs text-slate-300">Day-to-Day PDF / Task File URL (optional)</Label>
          <Input
            value={taskFileUrl}
            onChange={(e) => setTaskFileUrl(e.target.value)}
            placeholder="https://.../task-guide.pdf"
            className="h-9 mt-1 bg-slate-900 border-slate-700 text-xs text-white font-mono"
          />
        </div>

        <div>
          <Label className="text-xs text-slate-300">Instructions / Deliverables</Label>
          <Textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe day-to-day deliverables..."
            className="mt-1 bg-slate-900 border-slate-700 text-xs text-white"
          />
        </div>

        <Button type="submit" disabled={assigning} className="w-full h-9 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold">
          {assigning ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Send className="h-3.5 w-3.5 mr-1.5" />}
          Assign Task to Intern
        </Button>
      </form>

      {/* 2. Review PDF / Deliverable & Submit Score to Super Admin */}
      <form
        onSubmit={handleSubmitScore}
        className="rounded-3xl border border-slate-800 bg-[#0E131F]/90 p-6 shadow-xl space-y-4 text-slate-100"
      >
        <div className="flex items-center gap-2 text-sm font-bold text-white">
          <ClipboardCheck className="h-4 w-4 text-emerald-400" />
          Review Task / PDF &amp; Score for Super Admin
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <Label className="text-xs text-slate-300">Select Intern Task to Review *</Label>
            <select
              value={reviewTaskId}
              onChange={(e) => setReviewTaskId(e.target.value)}
              className="w-full h-9 mt-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 text-xs text-white"
            >
              <option value="">-- Choose Task ({tasks.length}) --</option>
              {tasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} {t.profiles?.full_name ? `— ${t.profiles.full_name}` : ""}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label className="text-xs text-slate-300">Score (0–100) *</Label>
            <Input
              type="number"
              min={0}
              max={100}
              value={score}
              onChange={(e) => setScore(Number(e.target.value) || 0)}
              className="h-9 mt-1 bg-slate-900 border-slate-700 text-xs text-white font-bold"
            />
          </div>
        </div>

        <div>
          <Label className="text-xs text-slate-300">Verified PDF / Report Link (optional)</Label>
          <Input
            value={verifiedPdfUrl}
            onChange={(e) => setVerifiedPdfUrl(e.target.value)}
            placeholder="https://.../reviewed-report.pdf"
            className="h-9 mt-1 bg-slate-900 border-slate-700 text-xs text-white font-mono"
          />
        </div>

        <div>
          <Label className="text-xs text-slate-300">Mentor Review Remarks *</Label>
          <Textarea
            rows={2}
            value={reviewNotes}
            onChange={(e) => setReviewNotes(e.target.value)}
            placeholder="Summary of PDF/deliverable verification for Super Admin approval..."
            className="mt-1 bg-slate-900 border-slate-700 text-xs text-white"
          />
        </div>

        <Button type="submit" disabled={submittingScore} className="w-full h-9 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold">
          {submittingScore ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Award className="h-3.5 w-3.5 mr-1.5" />}
          Submit Score for Super Admin Acceptance
        </Button>
      </form>
    </div>
  );
}

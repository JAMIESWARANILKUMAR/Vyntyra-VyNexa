import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  FileSpreadsheet, Sparkles, Save, Download, Plus, Trash2,
  Loader2, ShieldCheck, Copy, ExternalLink, Eye, RefreshCw
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { listTeamMembers } from "@/lib/operations.functions";
import {
  listAllMarksheets,
  getInternTasksForMarksheet,
  saveInternMarksheet,
  generateMarksheetId,
  type MarksheetTaskScore,
  type MarksheetRecord,
} from "@/lib/marksheets.functions";
import { MarksheetPreviewCard, downloadMarksheetPdf } from "@/components/marksheet-preview-and-pdf";

export function AdminMarksheetManager({ embedded = false }: { embedded?: boolean }) {
  const qc = useQueryClient();
  const fetchTeam = useServerFn(listTeamMembers);
  const fetchMarksheets = useServerFn(listAllMarksheets);
  const fetchTasks = useServerFn(getInternTasksForMarksheet);
  const doSaveMarksheet = useServerFn(saveInternMarksheet);

  const teamQ = useQuery({ queryKey: ["team-members"], queryFn: () => fetchTeam() });
  const marksheetsQ = useQuery({ queryKey: ["all-marksheets"], queryFn: () => fetchMarksheets() });

  const interns = ((teamQ.data as any[]) || []).filter((m) => m.role === "intern" || m.intern_id);
  const savedMarksheets: MarksheetRecord[] = (marksheetsQ.data as any[]) || [];

  const [selectedUserId, setSelectedUserId] = useState("");
  const [marksheetId, setMarksheetId] = useState("");
  const [taskScores, setTaskScores] = useState<MarksheetTaskScore[]>([]);
  const [directorRemarks, setDirectorRemarks] = useState(
    "Demonstrated strong technical execution, timely delivery, and professionalism during the internship tenure."
  );
  const [isPublished, setIsPublished] = useState(true);
  const [loadingTasks, setLoadingTasks] = useState(false);
  const [showPreview, setShowPreview] = useState(true);

  const selectedIntern = interns.find((i) => i.id === selectedUserId) || null;

  const handleSelectIntern = async (uid: string) => {
    setSelectedUserId(uid);
    if (!uid) {
      setTaskScores([]);
      setMarksheetId("");
      return;
    }
    const intern = interns.find((i) => i.id === uid);
    const existing = savedMarksheets.find((m) => m.user_id === uid);

    if (existing) {
      setMarksheetId(existing.marksheet_id);
      setTaskScores(existing.task_scores || []);
      setDirectorRemarks(existing.director_remarks || directorRemarks);
      setIsPublished(existing.is_published ?? true);
      return;
    }

    setMarksheetId(intern?.marksheet_id || generateMarksheetId(intern?.intern_id, uid));
    setLoadingTasks(true);
    try {
      const loaded = await fetchTasks({ data: { userId: uid } });
      if (loaded && loaded.length > 0) {
        setTaskScores(loaded);
      } else {
        setTaskScores([
          { title: "Core Technical Project & Implementation", maxMarks: 100, obtainedMarks: 88, grade: "A", remarks: "Completed" },
          { title: "Code Quality, Documentation & Standups", maxMarks: 50, obtainedMarks: 45, grade: "A+", remarks: "Verified" },
        ]);
      }
    } catch {
      setTaskScores([
        { title: "Core Technical Project & Implementation", maxMarks: 100, obtainedMarks: 88, grade: "A", remarks: "Completed" },
      ]);
    } finally {
      setLoadingTasks(false);
    }
  };

  const handleLoadLatestTasks = async () => {
    if (!selectedUserId) return;
    setLoadingTasks(true);
    try {
      const loaded = await fetchTasks({ data: { userId: selectedUserId } });
      if (loaded && loaded.length > 0) {
        setTaskScores(loaded);
        toast.success(`Loaded ${loaded.length} task(s) from intern's workspace`);
      } else {
        toast.info("No assigned tasks found for this intern; you can add rows manually.");
      }
    } catch (e: any) {
      toast.error(e?.message || "Failed to load tasks");
    } finally {
      setLoadingTasks(false);
    }
  };

  const totalMax = taskScores.reduce((s, r) => s + Number(r.maxMarks || 0), 0) || 100;
  const totalObtained = taskScores.reduce((s, r) => s + Number(r.obtainedMarks || 0), 0);
  const percentage = totalMax > 0 ? Math.round((totalObtained / totalMax) * 1000) / 10 : 0;
  const overallGrade =
    percentage >= 90 ? "A+ (Distinction)" :
    percentage >= 80 ? "A (Excellent)" :
    percentage >= 70 ? "B+ (Very Good)" :
    percentage >= 60 ? "B (Good)" :
    percentage >= 50 ? "C (Satisfactory)" : "P (Pass)";

  const previewRecord: MarksheetRecord | null = selectedIntern
    ? {
        user_id: selectedIntern.id,
        marksheet_id: marksheetId || generateMarksheetId(selectedIntern.intern_id, selectedIntern.id),
        intern_id: selectedIntern.intern_id,
        full_name: selectedIntern.full_name,
        email: selectedIntern.email,
        college: selectedIntern.college,
        department: selectedIntern.department,
        position: selectedIntern.position,
        start_date: selectedIntern.start_date,
        end_date: selectedIntern.end_date,
        task_scores: taskScores,
        total_max_marks: totalMax,
        total_obtained_marks: totalObtained,
        percentage,
        overall_grade: overallGrade,
        director_remarks: directorRemarks,
        is_published: isPublished,
      }
    : null;

  const saveMut = useMutation({
    mutationFn: async () => {
      if (!selectedIntern) throw new Error("Select an intern first");
      return await doSaveMarksheet({
        data: {
          user_id: selectedIntern.id,
          marksheet_id: marksheetId || generateMarksheetId(selectedIntern.intern_id, selectedIntern.id),
          intern_id: selectedIntern.intern_id,
          full_name: selectedIntern.full_name,
          email: selectedIntern.email,
          college: selectedIntern.college,
          department: selectedIntern.department,
          position: selectedIntern.position,
          start_date: selectedIntern.start_date,
          end_date: selectedIntern.end_date,
          task_scores: taskScores,
          director_remarks: directorRemarks,
          is_published: isPublished,
        },
      });
    },
    onSuccess: (res) => {
      if (res?.marksheet?.marksheet_id) {
        setMarksheetId(res.marksheet.marksheet_id);
      }
      toast.success("Marksheet saved & synced to database!");
      qc.invalidateQueries({ queryKey: ["all-marksheets"] });
      qc.invalidateQueries({ queryKey: ["team-members"] });
    },
    onError: (e: any) => toast.error(e?.message || "Failed to save marksheet"),
  });

  const verifyUrl = previewRecord
    ? `${typeof window !== "undefined" ? window.location.origin : "https://portal.vyntyraconsultancyservices.in"}/verify?tab=certificate&id=${encodeURIComponent(previewRecord.marksheet_id)}`
    : "";

  return (
    <div className={embedded ? "space-y-6" : "min-h-screen bg-[#f8fafc] p-6 max-w-6xl mx-auto space-y-6"}>
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-widest text-slate-500 flex items-center gap-1.5">
            <FileSpreadsheet className="h-3.5 w-3.5 text-slate-900" /> Official Marksheet &amp; Transcript Studio
          </div>
          <h2 className="text-xl font-bold text-slate-900 mt-1">
            Intern Task Marks Editor, PDF Generator &amp; Verification ID
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Modify task-wise marks for every intern, generate a unique verifiable Marksheet ID, preview with Vyntyra branding &amp; Founder signature, and download PDF.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowPreview(!showPreview)}
            className="text-xs h-9 bg-white"
          >
            <Eye className="h-3.5 w-3.5 mr-1.5" /> {showPreview ? "Hide Preview" : "Show Preview"}
          </Button>
          {previewRecord && (
            <Button
              type="button"
              size="sm"
              onClick={() => downloadMarksheetPdf(previewRecord)}
              className="text-xs h-9 bg-slate-900 hover:bg-black text-white font-bold"
            >
              <Download className="h-3.5 w-3.5 mr-1.5" /> Download PDF
            </Button>
          )}
        </div>
      </div>

      {/* Intern Selector & Marksheet ID Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
        <div className="md:col-span-5 space-y-1.5">
          <label className="text-xs font-bold text-slate-700">Select Intern</label>
          <select
            value={selectedUserId}
            onChange={(e) => handleSelectIntern(e.target.value)}
            className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-900"
          >
            <option value="">-- Choose an Intern --</option>
            {interns.map((i) => (
              <option key={i.id} value={i.id}>
                {i.full_name} ({i.intern_id || i.email})
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-5 space-y-1.5">
          <label className="text-xs font-bold text-slate-700">Unique Marksheet ID</label>
          <div className="flex gap-2">
            <Input
              value={marksheetId}
              onChange={(e) => setMarksheetId(e.target.value.toUpperCase())}
              placeholder="MKS-VYNT-08/26-XXXX-2026-AB12"
              className="h-10 text-xs font-mono uppercase bg-white"
              disabled={!selectedIntern}
            />
            <Button
              type="button"
              variant="outline"
              disabled={!selectedIntern}
              onClick={() => {
                const id = generateMarksheetId(selectedIntern?.intern_id, selectedIntern?.id);
                setMarksheetId(id);
                toast.success(`Generated Marksheet ID: ${id}`);
              }}
              className="h-10 text-xs font-bold shrink-0 gap-1"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-600" /> Generate ID
            </Button>
          </div>
        </div>

        <div className="md:col-span-2 flex items-center justify-between md:justify-end gap-2 pb-1">
          <span className="text-xs font-semibold text-slate-700">Published</span>
          <Switch checked={isPublished} onCheckedChange={setIsPublished} disabled={!selectedIntern} />
        </div>
      </div>

      {selectedIntern && (
        <>
          {/* Verify URL Box */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5 mb-1">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" /> Public Marksheet Verification URL
              </div>
              <div className="text-xs font-mono text-slate-500 truncate bg-slate-50 px-2.5 py-1.5 rounded border border-slate-100">
                {verifyUrl}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  navigator.clipboard.writeText(verifyUrl);
                  toast.success("Marksheet Verify URL copied!");
                }}
                className="text-xs h-8"
              >
                <Copy className="h-3.5 w-3.5 mr-1" /> Copy URL
              </Button>
              <a
                href={verifyUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold hover:bg-emerald-100"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Open Verify
              </a>
            </div>
          </div>

          {/* Task Marks Editor */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Task-Wise Marks &amp; Grading</h3>
                <p className="text-xs text-slate-500">
                  Total: <strong>{totalObtained} / {totalMax}</strong> ({percentage}%) &middot; Grade: <strong>{overallGrade}</strong>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleLoadLatestTasks}
                  disabled={loadingTasks}
                  className="text-xs h-8"
                >
                  {loadingTasks ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5 mr-1" />}
                  Sync Intern Tasks
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setTaskScores((prev) => [
                      ...prev,
                      { title: "New Evaluation Task", maxMarks: 100, obtainedMarks: 85, grade: "A", remarks: "Completed" },
                    ])
                  }
                  className="text-xs h-8"
                >
                  <Plus className="h-3.5 w-3.5 mr-1" /> Add Row
                </Button>
              </div>
            </div>

            <div className="space-y-2.5">
              {taskScores.map((row, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="sm:col-span-5">
                    <Input
                      value={row.title}
                      onChange={(e) => {
                        const next = [...taskScores];
                        next[idx] = { ...next[idx], title: e.target.value };
                        setTaskScores(next);
                      }}
                      placeholder="Task / Component Title"
                      className="h-8 text-xs bg-white"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <Input
                      type="number"
                      value={row.maxMarks}
                      onChange={(e) => {
                        const next = [...taskScores];
                        next[idx] = { ...next[idx], maxMarks: Number(e.target.value) || 0 };
                        setTaskScores(next);
                      }}
                      placeholder="Max"
                      className="h-8 text-xs bg-white font-mono"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <Input
                      type="number"
                      value={row.obtainedMarks}
                      onChange={(e) => {
                        const obt = Number(e.target.value) || 0;
                        const max = Number(row.maxMarks) || 100;
                        const pct = max > 0 ? (obt / max) * 100 : 0;
                        const autoGrade = pct >= 90 ? "A+" : pct >= 80 ? "A" : pct >= 70 ? "B+" : pct >= 60 ? "B" : pct >= 50 ? "C" : "P";
                        const next = [...taskScores];
                        next[idx] = { ...next[idx], obtainedMarks: obt, grade: autoGrade };
                        setTaskScores(next);
                      }}
                      placeholder="Obtained"
                      className="h-8 text-xs bg-white font-mono"
                    />
                  </div>
                  <div className="sm:col-span-1">
                    <Input
                      value={row.grade}
                      onChange={(e) => {
                        const next = [...taskScores];
                        next[idx] = { ...next[idx], grade: e.target.value };
                        setTaskScores(next);
                      }}
                      placeholder="Grade"
                      className="h-8 text-xs bg-white text-center font-bold"
                    />
                  </div>
                  <div className="sm:col-span-2 flex items-center gap-1">
                    <Input
                      value={row.remarks || ""}
                      onChange={(e) => {
                        const next = [...taskScores];
                        next[idx] = { ...next[idx], remarks: e.target.value };
                        setTaskScores(next);
                      }}
                      placeholder="Remarks"
                      className="h-8 text-xs bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => setTaskScores((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg shrink-0 cursor-pointer"
                      title="Remove row"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">Directorate Assessment Remarks</label>
              <Textarea
                rows={2}
                value={directorRemarks}
                onChange={(e) => setDirectorRemarks(e.target.value)}
                className="text-xs bg-white"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                onClick={() => saveMut.mutate()}
                disabled={saveMut.isPending}
                className="bg-slate-900 hover:bg-black text-white text-xs font-bold h-10 px-6"
              >
                {saveMut.isPending ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Save className="h-3.5 w-3.5 mr-1.5" />}
                Save &amp; Publish Marksheet
              </Button>
            </div>
          </div>

          {/* Live Branded Marksheet Preview */}
          {showPreview && previewRecord && (
            <MarksheetPreviewCard marksheet={previewRecord} showDownload={true} />
          )}
        </>
      )}
    </div>
  );
}

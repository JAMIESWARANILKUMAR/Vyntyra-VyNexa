import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  FileText,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Users,
  BellRing,
} from "lucide-react";
import {
  listActiveInternsForReviewFn,
  listAllInternTaskSchedulesFn,
  saveInternTaskScheduleFn,
  triggerMissedTaskRemindersFn,
  type InternTaskSchedule,
  type TaskUploadSlot,
} from "@/lib/task-handbook.functions";

interface ActiveInternOption {
  id: string;
  full_name: string;
  email: string;
  intern_id: string | null;
  department: string | null;
  position: string | null;
  role: string;
}

function addDaysIso(startIso: string, offsetDays: number): string {
  const base = startIso ? new Date(`${startIso}T00:00:00`) : new Date();
  if (Number.isNaN(base.getTime())) return new Date().toISOString().slice(0, 10);
  const next = new Date(base);
  next.setDate(next.getDate() + offsetDays);
  return next.toISOString().slice(0, 10);
}

export function AdminTaskSlotGenerator() {
  const [interns, setInterns] = useState<ActiveInternOption[]>([]);
  const [schedules, setSchedules] = useState<InternTaskSchedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [runningReminders, setRunningReminders] = useState(false);

  const [selectedUserId, setSelectedUserId] = useState("");
  const [scheduleTitle, setScheduleTitle] = useState("30-Day Structured Task Submission Plan");
  const [totalTasks, setTotalTasks] = useState(15);
  const [totalDays, setTotalDays] = useState(30);
  const [breakIntervalDays, setBreakIntervalDays] = useState(1);
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [slots, setSlots] = useState<TaskUploadSlot[]>([]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [internRes, schedRes] = await Promise.all([
        listActiveInternsForReviewFn(),
        listAllInternTaskSchedulesFn(),
      ]);
      setInterns(internRes.interns || []);
      setSchedules(schedRes.schedules || []);
    } catch (err: any) {
      toast.error(err?.message || "Failed to load interns and schedules");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const selectedIntern = interns.find((i) => i.id === selectedUserId) || null;

  const handleSelectIntern = (userId: string) => {
    setSelectedUserId(userId);
    const existing = schedules.find((s) => s.userId === userId);
    if (existing) {
      setScheduleTitle(existing.scheduleTitle);
      setTotalTasks(existing.totalTasks);
      setTotalDays(existing.totalDays);
      setBreakIntervalDays(existing.breakIntervalDays);
      setStartDate(existing.startDate || new Date().toISOString().slice(0, 10));
      setSlots(existing.slots || []);
    } else {
      setSlots([]);
    }
  };

  const handleAutoGenerate = () => {
    if (!selectedIntern) {
      toast.error("Please select an active intern first.");
      return;
    }
    const count = Math.max(1, Math.min(90, Number(totalTasks) || 1));
    const days = Math.max(count, Math.min(180, Number(totalDays) || count));
    const gap = Math.max(0, Math.min(14, Number(breakIntervalDays) || 0));
    const step = 1 + gap;

    const generated: TaskUploadSlot[] = [];
    for (let i = 0; i < count; i++) {
      // Distribute across totalDays using the break interval, or proportional if step overflows totalDays
      const rawDay = 1 + i * step;
      const dayNumber = rawDay <= days ? rawDay : Math.min(days, Math.max(1, Math.round(((i + 1) / count) * days)));
      const scheduledDate = addDaysIso(startDate, dayNumber - 1);
      generated.push({
        id: `slot-${Date.now()}-${i + 1}`,
        slotNumber: i + 1,
        dayNumber,
        scheduledDate,
        title: `Task ${i + 1} — Day ${dayNumber} Deliverable Report`,
        instructions: "Submit your completed task report in PDF (.pdf) or Word (.doc/.docx) format with Intern ID & branding in the footer.",
        status: "PENDING",
      });
    }
    setSlots(generated);
    toast.success(`Generated ${generated.length} day-wise task upload slots across ${days} days.`);
  };

  const handleAddSlot = () => {
    const nextNum = slots.length + 1;
    const lastDay = slots.length > 0 ? slots[slots.length - 1].dayNumber + 1 + breakIntervalDays : 1;
    setSlots((prev) => [
      ...prev,
      {
        id: `slot-${Date.now()}-${nextNum}`,
        slotNumber: nextNum,
        dayNumber: lastDay,
        scheduledDate: addDaysIso(startDate, lastDay - 1),
        title: `Task ${nextNum} — Day ${lastDay} Deliverable Report`,
        instructions: "Submit your completed task report in PDF (.pdf) or Word (.doc/.docx) format.",
        status: "PENDING",
      },
    ]);
  };

  const handleUpdateSlot = (idx: number, patch: Partial<TaskUploadSlot>) => {
    setSlots((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const handleRemoveSlot = (idx: number) => {
    setSlots((prev) =>
      prev
        .filter((_, i) => i !== idx)
        .map((s, newIdx) => ({ ...s, slotNumber: newIdx + 1 }))
    );
  };

  const handleSaveSchedule = async () => {
    if (!selectedIntern) {
      toast.error("Select an intern first.");
      return;
    }
    if (slots.length === 0) {
      toast.error("Generate or add at least one task upload slot.");
      return;
    }
    setSaving(true);
    try {
      const normalized = slots.map((s, idx) => ({ ...s, slotNumber: idx + 1 }));
      const res = await saveInternTaskScheduleFn({
        data: {
          userId: selectedIntern.id,
          internId: selectedIntern.intern_id || "",
          internName: selectedIntern.full_name,
          internEmail: selectedIntern.email,
          scheduleTitle: scheduleTitle.trim() || "Task Submission Schedule",
          totalTasks: normalized.length,
          totalDays,
          breakIntervalDays,
          startDate,
          slots: normalized,
        },
      });
      setSchedules((prev) => {
        const filtered = prev.filter((p) => p.userId !== res.schedule.userId);
        return [res.schedule, ...filtered];
      });
      toast.success(`Published ${normalized.length} task upload slots to ${selectedIntern.full_name}'s Intern Dashboard.`);
    } catch (err: any) {
      toast.error(err?.message || "Failed to save schedule");
    } finally {
      setSaving(false);
    }
  };

  const handleRunRemindersNow = async () => {
    setRunningReminders(true);
    try {
      const res = await triggerMissedTaskRemindersFn();
      toast.success(
        `Checked ${res.checkedSchedules} schedule(s) for ${res.todayIst} IST — sent ${res.remindersSent} missed-task reminder email(s).`
      );
    } catch (err: any) {
      toast.error(err?.message || "Failed to run missed-task reminders");
    } finally {
      setRunningReminders(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="rounded-2xl border border-zinc-800 bg-[#0b0d12] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-violet-500/15 border border-violet-500/30 text-[10px] font-black uppercase tracking-wider text-violet-300 mb-2">
              <CalendarClock className="h-3 w-3" /> Super Admin Day-Wise Task Allocator &amp; 12:00 AM IST Reminder Cron
            </div>
            <h2 className="text-lg font-black text-white">
              Allocate Day-Wise PDF / Word Upload Panels per Intern
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Configure total tasks, total days, and break intervals (e.g., 14 tasks with 1-day gap). Missed tasks automatically email a reminder every day at 12:00 AM IST.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleRunRemindersNow}
              disabled={runningReminders}
              className="h-9 px-3 rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-xs font-bold text-amber-300 inline-flex items-center gap-1.5 cursor-pointer"
            >
              {runningReminders ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BellRing className="h-3.5 w-3.5" />}
              Send Missed Reminders Now
            </button>
            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              className="h-9 px-3 rounded-xl border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-xs font-bold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Form Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="space-y-1.5 lg:col-span-2">
            <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5 text-emerald-400" /> Select Active Intern *
            </label>
            <select
              value={selectedUserId}
              onChange={(e) => handleSelectIntern(e.target.value)}
              className="w-full h-10 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-xs text-white focus:outline-none focus:border-violet-500"
            >
              <option value="">-- Choose Intern ({interns.length} active) --</option>
              {interns.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.full_name} {i.intern_id ? `(${i.intern_id})` : ""} — {i.email}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              Start Date
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full h-10 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-xs text-white focus:outline-none focus:border-violet-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              Schedule Title
            </label>
            <input
              type="text"
              value={scheduleTitle}
              onChange={(e) => setScheduleTitle(e.target.value)}
              placeholder="e.g., 30-Day Internship Task Plan"
              className="w-full h-10 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-xs text-white focus:outline-none focus:border-violet-500"
            />
          </div>

          <div className="grid grid-cols-3 gap-2 lg:col-span-2">
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Total Tasks
              </label>
              <input
                type="number"
                min={1}
                max={90}
                value={totalTasks}
                onChange={(e) => setTotalTasks(Number(e.target.value))}
                className="w-full h-10 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-xs text-white focus:outline-none focus:border-violet-500"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Total Days
              </label>
              <input
                type="number"
                min={1}
                max={180}
                value={totalDays}
                onChange={(e) => setTotalDays(Number(e.target.value))}
                className="w-full h-10 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-xs text-white focus:outline-none focus:border-violet-500"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Break Days / Task
              </label>
              <input
                type="number"
                min={0}
                max={14}
                value={breakIntervalDays}
                onChange={(e) => setBreakIntervalDays(Number(e.target.value))}
                className="w-full h-10 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-xs text-white focus:outline-none focus:border-violet-500"
              />
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-800/80">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleAutoGenerate}
              className="h-10 px-4 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-black text-white inline-flex items-center gap-2 cursor-pointer"
            >
              <Sparkles className="h-4 w-4" /> Auto-Generate {totalTasks} Slots ({totalDays} Days)
            </button>
            <button
              type="button"
              onClick={handleAddSlot}
              disabled={!selectedIntern}
              className="h-10 px-3.5 rounded-xl border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 text-xs font-bold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Add Slot
            </button>
          </div>

          <button
            type="button"
            onClick={handleSaveSchedule}
            disabled={saving || !selectedIntern || slots.length === 0}
            className="h-10 px-5 rounded-xl bg-white hover:bg-zinc-200 disabled:opacity-40 text-xs font-black text-black inline-flex items-center gap-2 cursor-pointer"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save &amp; Publish to Intern Dashboard ({slots.length})
          </button>
        </div>
      </div>

      {/* Editable Slots Table / Cards */}
      {slots.length > 0 && (
        <div className="rounded-2xl border border-zinc-800 bg-[#0b0d12] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black text-white flex items-center gap-2">
              <Layers className="h-4 w-4 text-emerald-400" />
              Configured Upload Panels ({slots.length}) — {selectedIntern?.full_name}
            </h3>
            <span className="text-[11px] text-zinc-400">
              1-day break = Day 1, Day 3, Day 5... Editable inline before publishing
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[540px] overflow-y-auto pr-1">
            {slots.map((slot, idx) => (
              <div
                key={slot.id}
                className="rounded-xl border border-zinc-800 bg-zinc-950/80 p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-white text-black text-[10px] font-black">
                      Slot #{slot.slotNumber}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-violet-500/15 border border-violet-500/30 text-violet-300 text-[10px] font-bold">
                      Day {slot.dayNumber}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                        slot.status === "APPROVED"
                          ? "bg-emerald-500/15 text-emerald-300"
                          : slot.status === "REJECTED"
                            ? "bg-rose-500/15 text-rose-300"
                            : slot.status === "SUBMITTED"
                              ? "bg-sky-500/15 text-sky-300"
                              : "bg-zinc-800 text-zinc-400"
                      }`}
                    >
                      {slot.status}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveSlot(idx)}
                    className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                    title="Delete slot"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2">
                    <input
                      type="text"
                      value={slot.title}
                      onChange={(e) => handleUpdateSlot(idx, { title: e.target.value })}
                      className="w-full h-8 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 text-xs font-bold text-white"
                      placeholder="Task title"
                    />
                  </div>
                  <input
                    type="date"
                    value={slot.scheduledDate}
                    onChange={(e) => handleUpdateSlot(idx, { scheduledDate: e.target.value })}
                    className="h-8 rounded-lg border border-zinc-800 bg-zinc-900 px-2 text-[11px] text-zinc-200"
                  />
                </div>

                <div className="grid grid-cols-4 gap-2">
                  <input
                    type="number"
                    min={1}
                    value={slot.dayNumber}
                    onChange={(e) => handleUpdateSlot(idx, { dayNumber: Number(e.target.value) || 1 })}
                    className="h-8 rounded-lg border border-zinc-800 bg-zinc-900 px-2 text-[11px] text-zinc-200"
                    title="Day Number"
                  />
                  <input
                    type="text"
                    value={slot.instructions || ""}
                    onChange={(e) => handleUpdateSlot(idx, { instructions: e.target.value })}
                    className="col-span-3 h-8 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 text-[11px] text-zinc-300"
                    placeholder="Instructions for intern..."
                  />
                </div>

                {slot.fileUrl && (
                  <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1.5 text-[11px]">
                    <span className="text-emerald-300 truncate flex items-center gap-1.5">
                      <FileText className="h-3.5 w-3.5 shrink-0" />
                      {slot.fileName || "Uploaded Document"}
                      {typeof slot.score === "number" ? ` • Score: ${slot.score}%` : ""}
                    </span>
                    <a
                      href={slot.fileUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-white hover:underline font-bold inline-flex items-center gap-1 shrink-0"
                    >
                      Open <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Existing Published Schedules Overview */}
      <div className="rounded-2xl border border-zinc-800 bg-[#0b0d12] p-5 space-y-3">
        <h3 className="text-sm font-black text-white flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-sky-400" />
          Published Intern Schedules ({schedules.length})
        </h3>
        {schedules.length === 0 ? (
          <p className="text-xs text-zinc-500 py-4 text-center">
            No intern day-wise task schedules published yet. Select an intern above to allocate slots.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {schedules.map((sched) => {
              const submittedCount = sched.slots.filter((s) => s.status !== "PENDING").length;
              return (
                <button
                  key={sched.userId}
                  type="button"
                  onClick={() => handleSelectIntern(sched.userId)}
                  className={`text-left rounded-xl border p-4 transition-all cursor-pointer ${
                    selectedUserId === sched.userId
                      ? "border-violet-500 bg-violet-500/10"
                      : "border-zinc-800 bg-zinc-950/70 hover:border-zinc-700"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-white truncate">{sched.internName}</span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">
                      {submittedCount}/{sched.slots.length} uploaded
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-1 truncate">
                    {sched.internId || "No Intern ID"} • {sched.scheduleTitle}
                  </p>
                  <p className="text-[10px] text-zinc-500 mt-1">
                    {sched.totalTasks} tasks / {sched.totalDays} days • Break: {sched.breakIntervalDays}d
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

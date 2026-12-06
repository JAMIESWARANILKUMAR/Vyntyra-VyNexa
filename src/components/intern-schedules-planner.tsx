import { useState, useEffect, useMemo } from "react";
import {
  Calendar,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  Circle,
  Clock,
  Plus,
  Trash2,
  ClipboardList,
  Video,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";

type Horizon = "daily" | "weekly" | "monthly";

interface PersonalItem {
  id: string;
  horizon: Horizon;
  kind: "schedule" | "task";
  title: string;
  timeOrDue: string;
  done: boolean;
}

interface InternSchedulesPlannerProps {
  tasks: any[];
  schedules: any[];
  meetings?: any[];
  internId?: string;
  fullName?: string;
  onOpenTasksTab?: () => void;
}

export function InternSchedulesPlanner({
  tasks = [],
  schedules = [],
  meetings = [],
  internId = "intern",
  onOpenTasksTab,
}: InternSchedulesPlannerProps) {
  const [horizon, setHorizon] = useState<Horizon>("daily");
  const storageKey = `vynt_intern_planner_${internId || "default"}`;

  const [personalItems, setPersonalItems] = useState<PersonalItem[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const [newScheduleTitle, setNewScheduleTitle] = useState("");
  const [newScheduleTime, setNewScheduleTime] = useState("10:00 AM");
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskDue, setNewTaskDue] = useState("Today EOD");

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(personalItems));
    } catch {}
  }, [personalItems, storageKey]);

  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
  const startOfWeek = new Date(startOfDay);
  startOfWeek.setDate(startOfDay.getDate() - startOfDay.getDay());
  const endOfWeek = new Date(startOfWeek);
  endOfWeek.setDate(startOfWeek.getDate() + 6);
  endOfWeek.setHours(23, 59, 59, 999);
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);

  const inHorizon = (dateValue?: string | null): boolean => {
    if (!dateValue) return horizon === "monthly";
    const d = new Date(dateValue);
    if (Number.isNaN(d.getTime())) return false;
    if (horizon === "daily") return d >= startOfDay && d <= endOfDay;
    if (horizon === "weekly") return d >= startOfWeek && d <= endOfWeek;
    return d >= startOfMonth && d <= endOfMonth;
  };

  const filteredSchedules = useMemo(() => {
    const combined = [
      ...schedules.map((s) => ({
        id: s.id,
        title: s.title || s.name || "Scheduled Session",
        date: s.start_time || s.scheduled_at || s.date || s.created_at,
        type: s.type || "Schedule",
        notes: s.description || s.notes || "",
      })),
      ...meetings.map((m) => ({
        id: `mtg-${m.id}`,
        title: m.title || "Mentor Meeting",
        date: m.scheduled_at || m.start_time || m.created_at,
        type: "Meeting",
        notes: m.agenda || m.description || "",
      })),
    ];
    return combined.filter((item) => inHorizon(item.date));
  }, [schedules, meetings, horizon]);

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => inHorizon(t.due_date || t.deadline || t.created_at));
  }, [tasks, horizon]);

  const mySchedules = personalItems.filter((p) => p.horizon === horizon && p.kind === "schedule");
  const myTasks = personalItems.filter((p) => p.horizon === horizon && p.kind === "task");

  const addPersonalItem = (kind: "schedule" | "task") => {
    const title = (kind === "schedule" ? newScheduleTitle : newTaskTitle).trim();
    const timeOrDue = (kind === "schedule" ? newScheduleTime : newTaskDue).trim();
    if (!title) {
      toast.error(`Enter a ${kind} title first`);
      return;
    }
    setPersonalItems((prev) => [
      {
        id: `${kind}-${Date.now()}`,
        horizon,
        kind,
        title,
        timeOrDue: timeOrDue || (horizon === "daily" ? "Today" : horizon === "weekly" ? "This Week" : "This Month"),
        done: false,
      },
      ...prev,
    ]);
    if (kind === "schedule") setNewScheduleTitle("");
    else setNewTaskTitle("");
    toast.success(`Added to your ${horizon} ${kind}s`);
  };

  const toggleItem = (id: string) => {
    setPersonalItems((prev) => prev.map((it) => (it.id === id ? { ...it, done: !it.done } : it)));
  };

  const deleteItem = (id: string) => {
    setPersonalItems((prev) => prev.filter((it) => it.id !== id));
  };

  const horizonLabel =
    horizon === "daily" ? "Day-to-Day (Today)" : horizon === "weekly" ? "Weekly Plan" : "Monthly Roadmap";

  return (
    <div className="space-y-6">
      {/* Header + Horizon Switcher */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-widest text-slate-500 flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 text-slate-900" /> Schedules &amp; Tasks Planner
          </div>
          <h2 className="text-lg font-bold text-slate-900 mt-0.5">
            Day-to-Day, Weekly &amp; Monthly Schedules + Tasks
          </h2>
          <p className="text-xs text-slate-500">
            Track assigned mentor schedules, meetings, and deliverables alongside your own daily, weekly, and monthly goals.
          </p>
        </div>

        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200 self-start">
          <button
            type="button"
            onClick={() => setHorizon("daily")}
            className={`px-3 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              horizon === "daily" ? "bg-slate-900 text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Clock className="h-3.5 w-3.5" /> Day-to-Day
          </button>
          <button
            type="button"
            onClick={() => setHorizon("weekly")}
            className={`px-3 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              horizon === "weekly" ? "bg-slate-900 text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <CalendarDays className="h-3.5 w-3.5" /> Weekly
          </button>
          <button
            type="button"
            onClick={() => setHorizon("monthly")}
            className={`px-3 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              horizon === "monthly" ? "bg-slate-900 text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <CalendarRange className="h-3.5 w-3.5" /> Monthly
          </button>
        </div>
      </div>

      {/* Two-Column Planner: Schedules vs Tasks */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* LEFT: Schedules */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Video className="h-4 w-4 text-blue-600" />
              <h3 className="text-sm font-bold text-slate-900">{horizonLabel} — Schedules</h3>
            </div>
            <Badge variant="outline" className="text-[10px]">
              {filteredSchedules.length + mySchedules.length} Items
            </Badge>
          </div>

          {/* Add Personal Schedule */}
          <div className="flex gap-2">
            <Input
              value={newScheduleTitle}
              onChange={(e) => setNewScheduleTitle(e.target.value)}
              placeholder={`Add ${horizon} schedule block...`}
              className="h-9 text-xs"
            />
            <Input
              value={newScheduleTime}
              onChange={(e) => setNewScheduleTime(e.target.value)}
              placeholder="Time / Day"
              className="h-9 text-xs w-28"
            />
            <Button type="button" size="sm" onClick={() => addPersonalItem("schedule")} className="h-9 px-3 bg-slate-900 text-white">
              <Plus className="h-3.5 w-3.5" />
            </Button>
          </div>

          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
            {mySchedules.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5">
                <button type="button" onClick={() => toggleItem(item.id)} className="flex items-center gap-2.5 text-left flex-1 min-w-0">
                  {item.done ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  ) : (
                    <Circle className="h-4 w-4 text-slate-400 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className={`text-xs font-semibold truncate ${item.done ? "line-through text-slate-400" : "text-slate-900"}`}>
                      {item.title}
                    </div>
                    <div className="text-[10px] text-slate-500">{item.timeOrDue} · Personal Block</div>
                  </div>
                </button>
                <button type="button" onClick={() => deleteItem(item.id)} className="text-slate-400 hover:text-rose-600">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}

            {filteredSchedules.map((s) => (
              <div key={s.id} className="rounded-xl border border-blue-100 bg-blue-50/50 px-3 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">{s.title}</span>
                  <Badge className="bg-blue-100 text-blue-800 border-blue-200 text-[10px]">{s.type}</Badge>
                </div>
                {s.date && (
                  <div className="text-[11px] text-slate-600 mt-1">
                    {new Date(s.date).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                  </div>
                )}
                {s.notes && <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{s.notes}</div>}
              </div>
            ))}

            {filteredSchedules.length === 0 && mySchedules.length === 0 && (
              <div className="text-center py-8 text-xs text-slate-400">
                No {horizon} schedules yet. Add a personal schedule block above!
              </div>
            )}
          </div>
        </div>

        {/* RIGHT: Tasks */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <ClipboardList className="h-4 w-4 text-emerald-600" />
              <h3 className="text-sm font-bold text-slate-900">{horizonLabel} — Tasks</h3>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="text-[10px]">
                {filteredTasks.length + myTasks.length} Tasks
              </Badge>
              {onOpenTasksTab && (
                <Button type="button" variant="outline" size="sm" onClick={onOpenTasksTab} className="h-7 text-[11px]">
                  Full Tasks Board
                </Button>
              )}
            </div>
          </div>

          {/* Add Personal Task Goal */}
          <div className="flex gap-2">
            <Input
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder={`Add ${horizon} task goal...`}
              className="h-9 text-xs"
            />
            <Input
              value={newTaskDue}
              onChange={(e) => setNewTaskDue(e.target.value)}
              placeholder="Target"
              className="h-9 text-xs w-28"
            />
            <Button type="button" size="sm" onClick={() => addPersonalItem("task")} className="h-9 px-3 bg-emerald-600 hover:bg-emerald-700 text-white">
              <Plus className="h-3.5 w-3.5" />
            </Button>
          </div>

          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
            {myTasks.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5">
                <button type="button" onClick={() => toggleItem(item.id)} className="flex items-center gap-2.5 text-left flex-1 min-w-0">
                  {item.done ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  ) : (
                    <Circle className="h-4 w-4 text-slate-400 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className={`text-xs font-semibold truncate ${item.done ? "line-through text-slate-400" : "text-slate-900"}`}>
                      {item.title}
                    </div>
                    <div className="text-[10px] text-slate-500">{item.timeOrDue} · Personal Goal</div>
                  </div>
                </button>
                <button type="button" onClick={() => deleteItem(item.id)} className="text-slate-400 hover:text-rose-600">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}

            {filteredTasks.map((t) => (
              <div key={t.id} className="rounded-xl border border-emerald-100 bg-emerald-50/40 px-3 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">{t.title}</span>
                  <Badge className="bg-white text-slate-700 border-slate-200 text-[10px] uppercase">
                    {t.status || "pending"}
                  </Badge>
                </div>
                {(t.due_date || t.deadline) && (
                  <div className="text-[11px] text-slate-600 mt-1">
                    Due: {new Date(t.due_date || t.deadline).toLocaleDateString("en-IN", { dateStyle: "medium" })}
                  </div>
                )}
              </div>
            ))}

            {filteredTasks.length === 0 && myTasks.length === 0 && (
              <div className="text-center py-8 text-xs text-slate-400">
                No {horizon} tasks found. Add a personal task goal above or check the Full Tasks Board.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

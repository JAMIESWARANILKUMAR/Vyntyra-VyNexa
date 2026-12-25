import { useEffect, useState } from "react";
import { CalendarDays, Clock3, MapPin, Plus, Trash2 } from "lucide-react";

type TimetableSession = {
  id: string;
  subject: string;
  startTime: string;
  endTime: string;
  location: string;
};

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const STORAGE_KEY = "vynexa-student-daily-timetable";

export function StudentDailyTimetable() {
  const [activeDay, setActiveDay] = useState("Monday");
  const [sessions, setSessions] = useState<Record<string, TimetableSession[]>>({});
  const [isAdding, setIsAdding] = useState(false);
  const [subject, setSubject] = useState("");
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("10:00");
  const [location, setLocation] = useState("");
  const [hasLoaded, setHasLoaded] = useState(false);

  useEffect(() => {
    const today = new Intl.DateTimeFormat("en-US", { weekday: "long" }).format(new Date());
    setActiveDay(today);
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) setSessions(JSON.parse(saved));
    } catch {
      setSessions({});
    }
    setHasLoaded(true);
  }, []);

  useEffect(() => {
    if (!hasLoaded) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
    } catch {
      // The timetable remains usable for this page session if storage is unavailable.
    }
  }, [hasLoaded, sessions]);

  const daySessions = [...(sessions[activeDay] || [])].sort((a, b) => a.startTime.localeCompare(b.startTime));

  function addSession(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (endTime <= startTime) return;
    const newSession: TimetableSession = {
      id: crypto.randomUUID(),
      subject: subject.trim(),
      startTime,
      endTime,
      location: location.trim(),
    };
    setSessions((current) => ({
      ...current,
      [activeDay]: [...(current[activeDay] || []), newSession],
    }));
    setSubject("");
    setLocation("");
    setIsAdding(false);
  }

  function removeSession(id: string) {
    setSessions((current) => ({
      ...current,
      [activeDay]: (current[activeDay] || []).filter((session) => session.id !== id),
    }));
  }

  return (
    <section className="space-y-5" aria-labelledby="student-timetable-title">
      <header className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-teal-700">
            <CalendarDays className="h-4 w-4" /> Weekly planner
          </div>
          <h1 id="student-timetable-title" className="text-2xl font-bold text-slate-950">Daily Timetable</h1>
          <p className="mt-1 text-sm text-slate-600">View and organize classes by day. Timetable entries are saved in this browser.</p>
        </div>
        <button
          type="button"
          onClick={() => setIsAdding((open) => !open)}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-slate-900 px-4 text-sm font-semibold text-white transition-colors hover:bg-teal-800"
        >
          <Plus className="h-4 w-4" /> Add class
        </button>
      </header>

      <nav className="flex gap-1 overflow-x-auto border-b border-slate-200" aria-label="Choose timetable day">
        {DAYS.map((day) => (
          <button
            key={day}
            type="button"
            onClick={() => setActiveDay(day)}
            aria-pressed={activeDay === day}
            className={`shrink-0 border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
              activeDay === day
                ? "border-teal-700 text-teal-800"
                : "border-transparent text-slate-500 hover:text-slate-900"
            }`}
          >
            {day}
          </button>
        ))}
      </nav>

      {isAdding && (
        <form onSubmit={addSession} className="grid gap-3 border-b border-slate-200 pb-5 sm:grid-cols-2 lg:grid-cols-5">
          <label className="space-y-1 text-xs font-semibold text-slate-700 lg:col-span-2">
            Class or subject
            <input required value={subject} onChange={(event) => setSubject(event.target.value)} placeholder="e.g. Mathematics" className="h-10 w-full rounded-md border border-slate-300 px-3 text-sm font-normal text-slate-900 outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15" />
          </label>
          <label className="space-y-1 text-xs font-semibold text-slate-700">
            Starts
            <input required type="time" value={startTime} onChange={(event) => setStartTime(event.target.value)} className="h-10 w-full rounded-md border border-slate-300 px-3 text-sm font-normal text-slate-900 outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15" />
          </label>
          <label className="space-y-1 text-xs font-semibold text-slate-700">
            Ends
            <input required type="time" min={startTime} value={endTime} onChange={(event) => setEndTime(event.target.value)} className="h-10 w-full rounded-md border border-slate-300 px-3 text-sm font-normal text-slate-900 outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15" />
          </label>
          <label className="space-y-1 text-xs font-semibold text-slate-700">
            Room (optional)
            <input value={location} onChange={(event) => setLocation(event.target.value)} placeholder="Room or link" className="h-10 w-full rounded-md border border-slate-300 px-3 text-sm font-normal text-slate-900 outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15" />
          </label>
          <div className="flex gap-2 sm:col-span-2 lg:col-span-5">
            <button type="submit" disabled={endTime <= startTime} className="h-9 rounded-md bg-teal-800 px-4 text-sm font-semibold text-white hover:bg-teal-900 disabled:cursor-not-allowed disabled:opacity-50">Save class</button>
            <button type="button" onClick={() => setIsAdding(false)} className="h-9 rounded-md border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>
          </div>
        </form>
      )}

      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-slate-900">{activeDay}</h2>
        <span className="text-xs font-medium text-slate-500">{daySessions.length} {daySessions.length === 1 ? "class" : "classes"}</span>
      </div>

      {daySessions.length ? (
        <ol className="divide-y divide-slate-200 border-y border-slate-200">
          {daySessions.map((session) => (
            <li key={session.id} className="group grid gap-3 py-4 sm:grid-cols-[150px_1fr_auto] sm:items-center">
              <div className="flex items-center gap-2 text-sm font-medium tabular-nums text-teal-800">
                <Clock3 className="h-4 w-4 shrink-0" />
                <span>{session.startTime} – {session.endTime}</span>
              </div>
              <div>
                <h3 className="font-semibold text-slate-900">{session.subject}</h3>
                {session.location && <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-500"><MapPin className="h-3.5 w-3.5" />{session.location}</p>}
              </div>
              <button type="button" onClick={() => removeSession(session.id)} aria-label={`Remove ${session.subject}`} title="Remove class" className="inline-flex h-9 w-9 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-red-50 hover:text-red-700 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100">
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <div className="border-y border-dashed border-slate-300 py-12 text-center">
          <CalendarDays className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-3 font-medium text-slate-700">No classes scheduled for {activeDay}</p>
          <p className="mt-1 text-sm text-slate-500">Add a class to start building this day’s timetable.</p>
        </div>
      )}
    </section>
  );
}
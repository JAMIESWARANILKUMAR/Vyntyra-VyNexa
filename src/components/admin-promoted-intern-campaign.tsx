import { useState, useEffect, useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Award,
  CheckCircle2,
  Loader2,
  Mail,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  listTeamMembers,
  sendPromotedInternCampaignEmail,
} from "@/lib/operations.functions";

const SENDER_PRESETS = [
  { email: "hr@vyntyraconsultancyservices.in", name: "Vyntyra HR Directorate" },
  { email: "noreply@vyntyraconsultancyservices.in", name: "Vyntyra Careers" },
  { email: "internships@vyntyraconsultancyservices.in", name: "Vyntyra Internships" },
];

const DEFAULT_SUBJECT =
  "Congratulations {{full_name}}! Welcome as a Full-Time Employee at Vyntyra Consultancy Services";

const DEFAULT_HTML = `<p>Dear <strong>{{full_name}}</strong>,</p>
<p>Heartiest Congratulations on your remarkable journey with <strong>Project VyNexa</strong>! We are thrilled to officially welcome you as a <strong>Full-Time Employee at Vyntyra Consultancy Services</strong>, transitioning from Intern to a core team member.</p>
<div style="background:#ecfdf5;border:1px solid #a7f3d0;border-left:4px solid #059669;border-radius:10px;padding:16px 18px;margin:18px 0;">
  <div style="font-size:12px;font-weight:800;text-transform:uppercase;color:#065f46;margin-bottom:8px;">Official Promotion &amp; Employment Summary</div>
  <div><strong>Previous Intern ID (Completed):</strong> {{intern_id}}</div>
  <div><strong>New Employee / Promotional ID:</strong> {{employee_id}}</div>
  <div><strong>Full-Time Role:</strong> {{position}}</div>
  <div><strong>Department:</strong> {{department}}</div>
  <div><strong>Full-Time Start Date:</strong> {{promoted_date}}</div>
  <div><strong>Corporate Mail Identity:</strong> {{corporate_email}}</div>
</div>
<p>Your dedication, consistency, and deliverables during your internship earned you this milestone. Your portal has been upgraded to the <strong>Employee Dashboard</strong>, where you can manage tasks, mentor interns, and communicate directly using <strong>{{corporate_email}}</strong>.</p>
<p style="margin:22px 0;">
  <a href="https://portal.vyntyraconsultancyservices.in/employee" style="display:inline-block;background:#0f172a;color:#ffffff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:700;font-size:14px;">Access Your Employee Dashboard &rarr;</a>
</p>
<p>Once again, warm congratulations and welcome aboard as an official Vyntyra Employee!</p>
<p>Warm regards,<br/><strong>Vyntyra HR Directorate</strong><br/>Vyntyra Consultancy Services</p>`;

export function AdminPromotedInternCampaign() {
  const qc = useQueryClient();
  const [members, setMembers] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [filterMode, setFilterMode] = useState<"promoted" | "interns" | "all">("promoted");
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [senderEmail, setSenderEmail] = useState(SENDER_PRESETS[0].email);
  const [senderName, setSenderName] = useState(SENDER_PRESETS[0].name);
  const [subject, setSubject] = useState(DEFAULT_SUBJECT);
  const [htmlBody, setHtmlBody] = useState(DEFAULT_HTML);
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState({ sent: 0, total: 0 });

  const fetchMembers = async () => {
    setLoading(true);
    try {
      const res = await listTeamMembers({ data: { forceRefresh: true } });
      setMembers(res || []);
    } catch (err: any) {
      toast.error(err?.message || "Failed to load directory members");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMembers();
  }, []);

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => {
      const isPromoted = m.role === "employee" && (m.intern_id || m.employee_id || m.promoted_date);
      if (filterMode === "promoted" && !isPromoted) return false;
      if (filterMode === "interns" && m.role !== "intern") return false;
      if (!q) return true;
      return (
        String(m.full_name || "").toLowerCase().includes(q) ||
        String(m.email || "").toLowerCase().includes(q) ||
        String(m.intern_id || "").toLowerCase().includes(q) ||
        String(m.employee_id || "").toLowerCase().includes(q)
      );
    });
  }, [members, filterMode, search]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const selectAllFiltered = () => {
    setSelectedIds(filteredMembers.map((m) => m.id));
  };

  const clearSelection = () => setSelectedIds([]);

  const renderTemplate = (tpl: string, m: any) => {
    const rawName = String(m?.full_name || m?.email?.split("@")[0] || "Team Member");
    const cleanUser = rawName.toLowerCase().replace(/[^a-z0-9]/g, "") || "employee";
    const map: Record<string, string> = {
      full_name: rawName,
      intern_id: m?.intern_id || "Completed Intern",
      employee_id: m?.employee_id || "EMP-VYN-ACTIVE",
      position: m?.position || "Full-Time Employee",
      department: m?.department || "Engineering & Operations",
      promoted_date: m?.promoted_date || new Date().toISOString().slice(0, 10),
      corporate_email: `${cleanUser}@vyntyraconsultancyservices.in`,
    };
    return tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => map[k] ?? `{{${k}}}`);
  };

  const previewMember =
    members.find((m) => selectedIds.includes(m.id)) || filteredMembers[0] || { full_name: "Sarvani Vunna" };

  const handleSendBulk = async () => {
    const targets = members.filter((m) => selectedIds.includes(m.id) && m.email);
    if (targets.length === 0) {
      toast.error("Please select at least one recipient with an email address.");
      return;
    }
    setSending(true);
    setProgress({ sent: 0, total: targets.length });
    let okCount = 0;
    let failCount = 0;
    let lastErr = "";

    for (let i = 0; i < targets.length; i++) {
      const m = targets[i];
      try {
        await sendPromotedInternCampaignEmail({
          data: {
            toEmail: m.email,
            toName: m.full_name || m.email,
            senderEmail,
            senderName,
            subject: renderTemplate(subject, m),
            htmlBody: renderTemplate(htmlBody, m),
          },
        });
        okCount++;
      } catch (err: any) {
        failCount++;
        lastErr = err?.message || String(err);
      }
      setProgress({ sent: i + 1, total: targets.length });
    }

    setSending(false);
    qc.invalidateQueries({ queryKey: ["admin-automated-email-logs"] });
    if (okCount > 0) {
      toast.success(`Sent ${okCount} congratulations email(s) successfully!`);
    }
    if (failCount > 0) {
      toast.error(`${failCount} email(s) failed to send${lastErr ? `: ${lastErr}` : "."}`);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 via-white to-slate-50 p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <Award className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-bold text-slate-900 text-base">
              Promoted &amp; Selected Interns — Employee Congratulations Campaigns
            </h3>
            <p className="text-xs text-slate-600">
              Select any promoted employee or selected intern and send unlimited congratulatory / onboarding emails welcoming them from Intern to Vyntyra Employee.
            </p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={fetchMembers} disabled={loading} className="bg-white h-9 text-xs">
          <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${loading ? "animate-spin" : ""}`} />
          Sync Recipients
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT: Recipient Picker */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <Users className="h-4 w-4 text-slate-700" /> Select Recipients ({selectedIds.length} selected)
            </div>
            <div className="flex gap-1.5">
              <Button type="button" variant="outline" size="sm" onClick={selectAllFiltered} className="h-7 text-[11px]">
                Select All ({filteredMembers.length})
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={clearSelection} className="h-7 text-[11px]">
                Clear
              </Button>
            </div>
          </div>

          {/* Filter Pills */}
          <div className="flex gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200">
            {(
              [
                { id: "promoted", label: "Promoted Employees" },
                { id: "interns", label: "Interns" },
                { id: "all", label: "All" },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilterMode(f.id)}
                className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  filterMode === f.id ? "bg-slate-900 text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-2.5" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, Intern ID, Emp ID..."
              className="pl-8 h-8 text-xs"
            />
          </div>

          <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
            {filteredMembers.length === 0 ? (
              <div className="text-center py-8 text-xs text-slate-400">
                No matching members found in this filter.
              </div>
            ) : (
              filteredMembers.map((m) => {
                const checked = selectedIds.includes(m.id);
                return (
                  <label
                    key={m.id}
                    className={`flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer transition-all ${
                      checked ? "border-emerald-500 bg-emerald-50/50" : "border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSelect(m.id)}
                      className="mt-0.5 accent-emerald-600"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 truncate">{m.full_name}</span>
                        <Badge className="text-[9px] uppercase font-mono bg-slate-900 text-white">
                          {m.role}
                        </Badge>
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">{m.email}</div>
                      <div className="text-[10px] font-mono text-slate-500 mt-0.5 truncate">
                        {[m.employee_id, m.intern_id].filter(Boolean).join(" · ") || "—"}
                      </div>
                    </div>
                  </label>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT: Email Composer & Live Preview */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-emerald-600" /> Congratulations &amp; Greeting Composer
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 text-[11px]"
                onClick={() => {
                  setSubject(DEFAULT_SUBJECT);
                  setHtmlBody(DEFAULT_HTML);
                  toast.success("Loaded default Intern → Employee Congratulations template");
                }}
              >
                Reset Greeting Template
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Sender Preset</Label>
                <select
                  value={senderEmail}
                  onChange={(e) => {
                    const p = SENDER_PRESETS.find((x) => x.email === e.target.value);
                    setSenderEmail(e.target.value);
                    if (p) setSenderName(p.name);
                  }}
                  className="w-full h-9 mt-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs"
                >
                  {SENDER_PRESETS.map((p) => (
                    <option key={p.email} value={p.email}>
                      {p.name} ({p.email})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label className="text-xs">Sender Display Name</Label>
                <Input
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                  className="h-9 text-xs mt-1"
                />
              </div>
            </div>

            <div>
              <Label className="text-xs">Email Subject</Label>
              <Input
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="h-9 text-xs mt-1 font-medium"
              />
            </div>

            <div>
              <Label className="text-xs">
                Congratulations Message (HTML supported · Variables:{" "}
                <span className="font-mono text-[11px]">
                  {"{{full_name}} {{intern_id}} {{employee_id}} {{corporate_email}} {{position}} {{promoted_date}}"}
                </span>
                )
              </Label>
              <Textarea
                rows={8}
                value={htmlBody}
                onChange={(e) => setHtmlBody(e.target.value)}
                className="text-xs font-mono mt-1"
              />
            </div>

            <Button
              type="button"
              disabled={sending || selectedIds.length === 0}
              onClick={handleSendBulk}
              className="w-full h-10 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs"
            >
              {sending ? (
                <>
                  <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                  Sending {progress.sent} / {progress.total}...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4 mr-1.5" />
                  Send Congratulations Email to {selectedIds.length} Selected Recipient(s)
                </>
              )}
            </Button>
          </div>

          {/* Live Preview */}
          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5" /> Live Greeting Preview ({previewMember?.full_name || "Sample"})
              </span>
              <span className="text-[11px] font-normal text-slate-500 flex items-center gap-1">
                <CheckCircle2 className="h-3 w-3 text-emerald-600" /> Unlimited Re-Sends Enabled
              </span>
            </div>
            <div className="p-4 text-xs text-slate-700 space-y-2 max-h-72 overflow-y-auto">
              <div className="text-[11px] text-slate-500 border-b border-slate-100 pb-2">
                <strong>Subject:</strong> {renderTemplate(subject, previewMember)}
              </div>
              <div dangerouslySetInnerHTML={{ __html: renderTemplate(htmlBody, previewMember) }} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

import React, { useState, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  listCelebrationEventsFn,
  saveCelebrationEventFn,
  deleteCelebrationEventFn,
  sendCelebrationEmailFn,
  listCelebrationRecipientsFn,
  type CelebrationEventItem,
} from "@/lib/celebrations.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  PartyPopper,
  Sparkles,
  Send,
  Mail,
  Eye,
  Code2,
  Users,
  CheckCircle2,
  Trash2,
  Save,
  Loader2,
  Search,
  Globe,
  ExternalLink,
} from "lucide-react";

const SAMPLE_SANKRANTI_HTML = `<!DOCTYPE html>
<html>
<head>
<style>
  body { margin:0; padding:24px; background:linear-gradient(135deg,#fff7ed 0%,#fef3c7 50%,#ffedd5 100%); font-family:'Segoe UI',sans-serif; text-align:center; overflow:hidden; }
  .card { position:relative; max-width:520px; margin:0 auto; background:rgba(255,255,255,0.92); border:2px solid #f59e0b; border-radius:20px; padding:28px 20px; box-shadow:0 16px 40px rgba(217,119,6,0.18); }
  .kite { font-size:42px; display:inline-block; animation:floatKite 3s ease-in-out infinite; }
  .kite2 { font-size:32px; display:inline-block; animation:floatKite 2.4s ease-in-out infinite reverse; margin-left:12px; }
  @keyframes floatKite { 0%,100%{ transform:translateY(0) rotate(-6deg); } 50%{ transform:translateY(-14px) rotate(8deg); } }
  h1 { margin:10px 0 6px; font-size:26px; font-weight:900; background:linear-gradient(90deg,#b45309,#ea580c,#d97706); -webkit-background-clip:text; -webkit-text-fill-color:transparent; }
  p { color:#475569; font-size:14px; line-height:1.6; margin:6px 0 0; }
  .badge { display:inline-block; margin-top:14px; padding:6px 14px; border-radius:999px; background:#0f172a; color:#fff; font-size:11px; font-weight:700; letter-spacing:0.6px; }
</style>
</head>
<body>
  <div class="card">
    <div><span class="kite">🪁</span><span class="kite2">☀️</span></div>
    <h1>Happy Sankranti!</h1>
    <p>Wishing you &amp; your family joy, prosperity, and soaring success from <strong>Vyntyra Consultancy Services</strong>.</p>
    <div class="badge">PROJECT VYNEXA • CELEBRATIONS</div>
  </div>
  <script>
    // Subtle sparkle particles
    for (let i = 0; i < 12; i++) {
      const s = document.createElement('div');
      s.textContent = '✨';
      s.style.position = 'fixed';
      s.style.left = Math.random() * 100 + '%';
      s.style.top = Math.random() * 100 + '%';
      s.style.opacity = '0.5';
      s.style.pointerEvents = 'none';
      document.body.appendChild(s);
    }
  </script>
</body>
</html>`;

export function AdminCelebrationsHub() {
  const qc = useQueryClient();
  const fetchEvents = useServerFn(listCelebrationEventsFn);
  const fetchRecipients = useServerFn(listCelebrationRecipientsFn);
  const doSave = useServerFn(saveCelebrationEventFn);
  const doDelete = useServerFn(deleteCelebrationEventFn);
  const doSend = useServerFn(sendCelebrationEmailFn);

  const eventsQ = useQuery({
    queryKey: ["admin-celebrations"],
    queryFn: () => fetchEvents(),
  });

  const recipientsQ = useQuery({
    queryKey: ["celebration-recipients"],
    queryFn: () => fetchRecipients(),
  });

  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [title, setTitle] = useState("Happy Sankranti 2026");
  const [eventType, setEventType] = useState<"festival" | "celebration" | "event" | "congratulations">("festival");
  const [greetingHeadline, setGreetingHeadline] = useState("Happy Sankranti Wishes from Vyntyra Consultancy Services");
  const [subject, setSubject] = useState("Happy Sankranti Wishes from Vyntyra Consultancy Services");
  const [messageBody, setMessageBody] = useState(
    "On this auspicious occasion of Sankranti, Vyntyra Consultancy Services wishes you and your family abundant happiness, good health, and continued success. Thank you for being a valued part of Project VyNexa!"
  );
  const [customAnimationHtml, setCustomAnimationHtml] = useState(SAMPLE_SANKRANTI_HTML);
  const [isPublishedForAll, setIsPublishedForAll] = useState(true);
  const [senderEmail, setSenderEmail] = useState("noreply@vyntyraconsultancyservices.in");
  const [senderName, setSenderName] = useState("Vyntyra Consultancy Services");

  const [previewMode, setPreviewMode] = useState<"animated" | "email">("animated");
  const [recipientMode, setRecipientMode] = useState<"everyone" | "interns" | "employees" | "manual">("everyone");
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [userSearch, setUserSearch] = useState("");
  const [testEmail, setTestEmail] = useState("");

  const [isSaving, setIsSaving] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isSendingTest, setIsSendingTest] = useState(false);

  const recipients = (recipientsQ.data || []) as any[];
  const filteredRecipients = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return recipients;
    return recipients.filter(
      (r) =>
        r.full_name?.toLowerCase().includes(q) ||
        r.email?.toLowerCase().includes(q) ||
        r.intern_id?.toLowerCase().includes(q) ||
        r.employee_id?.toLowerCase().includes(q) ||
        r.role?.toLowerCase().includes(q)
    );
  }, [recipients, userSearch]);

  const applyPreset = (preset: "sankranti" | "congrats" | "event") => {
    setEditingId(undefined);
    if (preset === "sankranti") {
      setEventType("festival");
      setTitle("Happy Sankranti");
      setGreetingHeadline("Happy Sankranti Wishes from Vyntyra Consultancy Services");
      setSubject("Happy Sankranti Wishes from Vyntyra Consultancy Services");
      setMessageBody(
        "On this auspicious occasion of Sankranti, Vyntyra Consultancy Services wishes you and your family abundant joy, harvest of success, and bright new beginnings!"
      );
      setCustomAnimationHtml(SAMPLE_SANKRANTI_HTML);
    } else if (preset === "congrats") {
      setEventType("congratulations");
      setTitle("Congratulations Milestone");
      setGreetingHeadline("Congratulations from Vyntyra Consultancy Services!");
      setSubject("Congratulations on Your Achievement — Vyntyra Consultancy Services");
      setMessageBody(
        "Congratulations on your outstanding performance and dedication with Project VyNexa! We are proud to celebrate this milestone with you."
      );
    } else {
      setEventType("event");
      setTitle("Vyntyra Annual Celebration Event");
      setGreetingHeadline("You're Invited: Special Celebration Event at Vyntyra");
      setSubject("Special Event Invitation — Vyntyra Consultancy Services");
      setMessageBody(
        "Join us in celebrating our community's achievements at Vyntyra Consultancy Services. Click below to view the interactive celebration greeting."
      );
    }
  };

  const handleSave = async () => {
    if (!title.trim() || !greetingHeadline.trim() || !subject.trim()) {
      return toast.error("Please fill in Event Title, Greeting Headline, and Email Subject.");
    }
    setIsSaving(true);
    try {
      const res = await doSave({
        data: {
          id: editingId,
          title,
          event_type: eventType,
          greeting_headline: greetingHeadline,
          subject,
          message_body: messageBody,
          custom_animation_html: customAnimationHtml,
          is_published_for_all: isPublishedForAll,
          sender_email: senderEmail,
          sender_name: senderName,
        },
      });
      if (res.event?.id) setEditingId(res.event.id);
      toast.success(
        isPublishedForAll
          ? "Saved & published for everyone! Interns and Employees will now see this celebration banner."
          : "Celebration draft saved!"
      );
      qc.invalidateQueries({ queryKey: ["admin-celebrations"] });
      qc.invalidateQueries({ queryKey: ["active-celebration-banner"] });
    } catch (e: any) {
      toast.error(e?.message || "Failed to save celebration");
    } finally {
      setIsSaving(false);
    }
  };

  const handleSendTest = async () => {
    if (!testEmail.trim() || !testEmail.includes("@")) {
      return toast.error("Enter a valid Test Email address.");
    }
    setIsSendingTest(true);
    try {
      const res = await doSend({
        data: {
          celebration_id: editingId,
          title,
          event_type: eventType,
          greeting_headline: greetingHeadline,
          subject,
          message_body: messageBody,
          custom_animation_html: customAnimationHtml,
          recipient_mode: "test",
          test_email: testEmail.trim(),
          sender_email: senderEmail,
          sender_name: senderName,
        },
      });
      if (res.celebrationId && !editingId) setEditingId(res.celebrationId);
      toast.success(`Test celebration email sent to ${testEmail.trim()}!`);
      qc.invalidateQueries({ queryKey: ["admin-celebrations"] });
    } catch (e: any) {
      toast.error(e?.message || "Failed to send test email");
    } finally {
      setIsSendingTest(false);
    }
  };

  const handleSendCampaign = async () => {
    if (recipientMode === "manual" && selectedUserIds.length === 0) {
      return toast.error("Please select at least one intern or employee.");
    }
    const label =
      recipientMode === "everyone"
        ? "ALL Interns & Employees"
        : recipientMode === "interns"
        ? "ALL Interns"
        : recipientMode === "employees"
        ? "ALL Employees"
        : `${selectedUserIds.length} selected recipient(s)`;
    if (!confirm(`Send "${subject}" to ${label}?`)) return;

    setIsSending(true);
    try {
      const res = await doSend({
        data: {
          celebration_id: editingId,
          title,
          event_type: eventType,
          greeting_headline: greetingHeadline,
          subject,
          message_body: messageBody,
          custom_animation_html: customAnimationHtml,
          recipient_mode: recipientMode,
          selected_user_ids: selectedUserIds,
          sender_email: senderEmail,
          sender_name: senderName,
        },
      });
      if (res.celebrationId && !editingId) setEditingId(res.celebrationId);
      toast.success(res.message || "Celebration emails dispatched!");
      qc.invalidateQueries({ queryKey: ["admin-celebrations"] });
    } catch (e: any) {
      toast.error(e?.message || "Failed to send celebration emails");
    } finally {
      setIsSending(false);
    }
  };

  const handleLoadSaved = (ev: CelebrationEventItem) => {
    setEditingId(ev.id);
    setTitle(ev.title);
    setEventType(ev.event_type);
    setGreetingHeadline(ev.greeting_headline);
    setSubject(ev.subject);
    setMessageBody(ev.message_body);
    setCustomAnimationHtml(ev.custom_animation_html || "");
    setIsPublishedForAll(Boolean(ev.is_published_for_all));
    setSenderEmail(ev.sender_email || "noreply@vyntyraconsultancyservices.in");
    setSenderName(ev.sender_name || "Vyntyra Consultancy Services");
    toast.info(`Loaded "${ev.title}" into editor.`);
  };

  const handleDeleteSaved = async (id: string) => {
    if (!confirm("Delete this celebration entry?")) return;
    try {
      await doDelete({ data: { id } });
      if (editingId === id) setEditingId(undefined);
      toast.success("Celebration deleted.");
      qc.invalidateQueries({ queryKey: ["admin-celebrations"] });
      qc.invalidateQueries({ queryKey: ["active-celebration-banner"] });
    } catch (e: any) {
      toast.error(e?.message || "Failed to delete");
    }
  };

  const savedEvents = (eventsQ.data || []) as CelebrationEventItem[];

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="h-11 w-11 rounded-2xl bg-slate-900 text-white flex items-center justify-center shrink-0 shadow-xs">
            <PartyPopper className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">
              Celebrations, Events &amp; Festivals Hub
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Paste your Google Gemini animated HTML, CSS &amp; JavaScript greeting, preview it with Vyntyra&apos;s official header/signature/footer, publish for everyone, or dispatch emails to Interns, Employees, or a Test Email.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => applyPreset("sankranti")} className="text-xs font-bold">
            🪁 Sankranti Preset
          </Button>
          <Button size="sm" variant="outline" onClick={() => applyPreset("congrats")} className="text-xs font-bold">
            🎉 Congratulations Preset
          </Button>
          <Button size="sm" variant="outline" onClick={() => applyPreset("event")} className="text-xs font-bold">
            ✨ Event Preset
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left 7 cols: Content + Google Gemini HTML/CSS/JS + Live Preview */}
        <div className="xl:col-span-7 space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Celebration / Festival Name</label>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Happy Sankranti 2026" />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Category</label>
                <select
                  value={eventType}
                  onChange={(e) => setEventType(e.target.value as any)}
                  className="w-full h-10 rounded-md border border-input bg-white px-3 text-sm"
                >
                  <option value="festival">Festival Wishes (Sankranti, Diwali, etc.)</option>
                  <option value="congratulations">Congratulations / Milestone</option>
                  <option value="celebration">Team Celebration</option>
                  <option value="event">Special Corporate Event</option>
                </select>
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">Email Subject Line</label>
              <Input
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Happy Sankranti Wishes from Vyntyra Consultancy Services"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">Greeting Headline (Inside Vyntyra Email)</label>
              <Input
                value={greetingHeadline}
                onChange={(e) => setGreetingHeadline(e.target.value)}
                placeholder="Happy Sankranti Wishes from Vyntyra Consultancy Services"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">Inside Greeting Message (Customizable Content)</label>
              <Textarea
                rows={4}
                value={messageBody}
                onChange={(e) => setMessageBody(e.target.value)}
                placeholder="Write your warm festival or congratulations message..."
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Code2 className="h-3.5 w-3.5 text-indigo-600" />
                  Paste Animated Video / Greeting Code from Google Gemini (HTML + CSS + JS)
                </label>
                <button
                  type="button"
                  onClick={() => setCustomAnimationHtml(SAMPLE_SANKRANTI_HTML)}
                  className="text-[11px] font-bold text-indigo-600 hover:underline"
                >
                  Load Sample Sankranti Animation
                </button>
              </div>
              <Textarea
                rows={8}
                value={customAnimationHtml}
                onChange={(e) => setCustomAnimationHtml(e.target.value)}
                placeholder="Paste your HTML, <style> CSS, and <script> JS animated greeting here..."
                className="font-mono text-xs bg-slate-50"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPublishedForAll}
                  onChange={(e) => setIsPublishedForAll(e.target.checked)}
                  className="h-4 w-4 rounded text-slate-900"
                />
                <Globe className="h-4 w-4 text-emerald-600" />
                <span>Display this animated greeting banner for everyone (Intern &amp; Employee Dashboards)</span>
              </label>

              <Button
                onClick={handleSave}
                disabled={isSaving}
                className="bg-slate-900 hover:bg-black text-white font-bold gap-1.5"
              >
                {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                {isPublishedForAll ? "Save & Publish for Everyone" : "Save Draft"}
              </Button>
            </div>
          </div>

          {/* Live Preview Card */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-extrabold text-slate-900">
                <Eye className="h-4 w-4 text-indigo-600" /> Live Preview
              </div>
              <div className="flex bg-white border border-slate-200 rounded-lg p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setPreviewMode("animated")}
                  className={`px-3 py-1 rounded-md font-bold ${
                    previewMode === "animated" ? "bg-slate-900 text-white" : "text-slate-600"
                  }`}
                >
                  Animated Greeting (HTML+CSS+JS)
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode("email")}
                  className={`px-3 py-1 rounded-md font-bold ${
                    previewMode === "email" ? "bg-slate-900 text-white" : "text-slate-600"
                  }`}
                >
                  Vyntyra Branded Email Shell
                </button>
              </div>
            </div>

            {previewMode === "animated" ? (
              <div className="p-4 bg-slate-100">
                {customAnimationHtml.trim() ? (
                  <iframe
                    title="Animated Celebration Preview"
                    srcDoc={customAnimationHtml}
                    sandbox="allow-scripts"
                    className="w-full h-80 rounded-xl border border-slate-200 bg-white"
                  />
                ) : (
                  <div className="h-48 flex items-center justify-center text-xs text-slate-400">
                    Paste HTML/CSS/JS code above to preview the live animation.
                  </div>
                )}
              </div>
            ) : (
              <div className="p-6 bg-slate-100">
                <div className="max-w-xl mx-auto bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
                  {/* Same Vyntyra Header */}
                  <div className="px-6 py-4 border-b border-slate-200 flex items-center gap-3">
                    <img src="/icon-512.png" alt="Vyntyra Logo" className="h-7 w-7 rounded-md" />
                    <span className="font-semibold text-slate-900 text-sm">Vyntyra Consultancy Services</span>
                  </div>
                  {/* Customizable Inside Content */}
                  <div className="p-6 space-y-3 text-slate-700 text-sm">
                    <span className="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-50 text-amber-800 border border-amber-200">
                      {eventType} • Project VyNexa
                    </span>
                    <h3 className="text-lg font-extrabold text-slate-900">{greetingHeadline}</h3>
                    <p>Dear <strong>[Recipient Name]</strong>,</p>
                    <p className="whitespace-pre-line text-slate-600">{messageBody}</p>
                    <div className="pt-2 text-center">
                      <span className="inline-block bg-slate-900 text-white px-5 py-2.5 rounded-lg text-xs font-bold">
                        Watch Animated Greeting Experience &rarr;
                      </span>
                    </div>
                    {/* Same Founder Signature */}
                    <div className="pt-4 mt-4 border-t border-slate-200">
                      <div className="text-xs text-slate-700">Sincerely,</div>
                      <img src="/signature.png" alt="Signature" className="h-9 my-1.5" />
                      <div className="text-xs font-bold text-slate-900">Jami Eswar Anil Kumar</div>
                      <div className="text-[11px] font-semibold text-sky-600">Founder &amp; Managing Director</div>
                    </div>
                  </div>
                  {/* Same Vyntyra Footer */}
                  <div className="bg-slate-50 px-6 py-4 border-t border-slate-200 text-center text-[11px] text-slate-500">
                    Vyntyra Consultancy Services &middot; Project VyNexa
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right 5 cols: Test Email + Audience Dispatch + Saved List */}
        <div className="xl:col-span-5 space-y-5">
          {/* Test Email Card */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
            <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <Mail className="h-4 w-4 text-sky-600" /> Send Test Email
            </h3>
            <p className="text-xs text-slate-500">
              Enter any email address to preview how the Vyntyra-branded greeting email and animated link look in an inbox.
            </p>
            <div className="flex gap-2">
              <Input
                type="email"
                value={testEmail}
                onChange={(e) => setTestEmail(e.target.value)}
                placeholder="test.email@example.com"
                className="text-xs"
              />
              <Button
                onClick={handleSendTest}
                disabled={isSendingTest}
                variant="outline"
                className="shrink-0 font-bold text-xs gap-1.5"
              >
                {isSendingTest ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                Send Test
              </Button>
            </div>
          </div>

          {/* Audience Dispatch Card */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
            <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <Users className="h-4 w-4 text-emerald-600" /> Select Recipients &amp; Dispatch
            </h3>

            <div className="grid grid-cols-2 gap-2">
              {[
                { id: "everyone", label: "Everyone (Interns + Employees)" },
                { id: "interns", label: "All Interns Only" },
                { id: "employees", label: "All Employees Only" },
                { id: "manual", label: "Manual Multi-Select" },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRecipientMode(opt.id as any)}
                  className={`p-2.5 rounded-xl border text-xs font-bold text-left transition-colors ${
                    recipientMode === opt.id
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {recipientMode === "manual" && (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <Input
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search by name, email, ID, or role..."
                    className="pl-8 h-8 text-xs"
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>{selectedUserIds.length} selected</span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedUserIds(filteredRecipients.map((r) => r.id))}
                      className="font-bold text-slate-800 hover:underline"
                    >
                      Select Filtered
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedUserIds([])}
                      className="font-bold text-rose-600 hover:underline"
                    >
                      Clear
                    </button>
                  </div>
                </div>
                <div className="max-h-52 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
                  {filteredRecipients.map((r) => {
                    const checked = selectedUserIds.includes(r.id);
                    return (
                      <label key={r.id} className="flex items-center gap-2.5 p-2 text-xs hover:bg-slate-50 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) setSelectedUserIds([...selectedUserIds, r.id]);
                            else setSelectedUserIds(selectedUserIds.filter((id) => id !== r.id));
                          }}
                          className="h-3.5 w-3.5 rounded text-slate-900"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-slate-900 truncate">
                            {r.full_name}{" "}
                            <span className="text-[10px] uppercase font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                              {r.role}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">{r.email}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-0.5">Sender Name</label>
                <Input value={senderName} onChange={(e) => setSenderName(e.target.value)} className="h-8 text-xs" />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-0.5">Sender Email</label>
                <Input value={senderEmail} onChange={(e) => setSenderEmail(e.target.value)} className="h-8 text-xs" />
              </div>
            </div>

            <Button
              onClick={handleSendCampaign}
              disabled={isSending}
              className="w-full h-11 bg-slate-900 hover:bg-black text-white font-extrabold gap-2"
            >
              {isSending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              Send Branded Celebration Email
            </Button>
          </div>

          {/* Saved Celebrations List */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
            <h3 className="text-sm font-extrabold text-slate-900">Saved &amp; Published Celebrations ({savedEvents.length})</h3>
            {savedEvents.length === 0 ? (
              <p className="text-xs text-slate-400 italic">No saved celebrations yet.</p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {savedEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="p-3 border border-slate-200 rounded-xl flex items-center justify-between gap-2 hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-bold text-slate-900 truncate">{ev.title}</span>
                        {ev.is_published_for_all && (
                          <span className="px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9px] font-bold inline-flex items-center gap-0.5">
                            <CheckCircle2 className="h-2.5 w-2.5" /> Live for All
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {ev.event_type.toUpperCase()} · Sent: {ev.sent_count || 0}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs"
                        onClick={() => window.open(`/celebration/${ev.id}`, "_blank")}
                        title="Open Public Greeting Page"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </Button>
                      <Button size="sm" variant="outline" className="h-7 px-2 text-xs font-bold" onClick={() => handleLoadSaved(ev)}>
                        Load
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 w-7 p-0 text-rose-600 hover:bg-rose-50"
                        onClick={() => handleDeleteSaved(ev.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

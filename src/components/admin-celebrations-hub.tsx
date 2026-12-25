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
import {
  INDIAN_FESTIVAL_PRESETS,
  applyDynamicYear,
  extractYouTubeId,
  type FestivalPreset,
} from "@/lib/indian-festivals";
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
  Youtube,
  Play,
} from "lucide-react";

export function AdminCelebrationsHub() {
  const qc = useQueryClient();
  const currentYear = new Date().getFullYear();
  const initialPreset = INDIAN_FESTIVAL_PRESETS[0];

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
  const [title, setTitle] = useState(applyDynamicYear(`${initialPreset.name} {{year}}`, currentYear));
  const [eventType, setEventType] = useState<"festival" | "celebration" | "event" | "congratulations">(
    initialPreset.event_type
  );
  const [themeGradient, setThemeGradient] = useState(initialPreset.gradient);
  const [greetingHeadline, setGreetingHeadline] = useState(
    applyDynamicYear(initialPreset.greeting_headline, currentYear)
  );
  const [subject, setSubject] = useState(applyDynamicYear(initialPreset.subject, currentYear));
  const [messageBody, setMessageBody] = useState(applyDynamicYear(initialPreset.message_body, currentYear));
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [customAnimationHtml, setCustomAnimationHtml] = useState(
    applyDynamicYear(initialPreset.animation_html, currentYear)
  );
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

  const applyFestivalPreset = (preset: FestivalPreset) => {
    const yr = new Date().getFullYear();
    setEditingId(undefined);
    setEventType(preset.event_type);
    setThemeGradient(preset.gradient);
    setTitle(applyDynamicYear(`${preset.name} {{year}}`, yr));
    setGreetingHeadline(applyDynamicYear(preset.greeting_headline, yr));
    setSubject(applyDynamicYear(preset.subject, yr));
    setMessageBody(applyDynamicYear(preset.message_body, yr));
    setCustomAnimationHtml(applyDynamicYear(preset.animation_html, yr));
    if (preset.youtube_url) setYoutubeUrl(preset.youtube_url);
    toast.success(`Loaded "${preset.name}" (${yr}) ultra-premium animated template!`);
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
          youtube_url: youtubeUrl,
          theme_gradient: themeGradient,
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
          youtube_url: youtubeUrl,
          theme_gradient: themeGradient,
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
    if (!confirm(`Send "${applyDynamicYear(subject, currentYear)}" to ${label}?`)) return;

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
          youtube_url: youtubeUrl,
          theme_gradient: themeGradient,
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
    setThemeGradient(ev.theme_gradient || initialPreset.gradient);
    setGreetingHeadline(ev.greeting_headline);
    setSubject(ev.subject);
    setMessageBody(ev.message_body);
    setYoutubeUrl(ev.youtube_url || "");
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
  const ytId = extractYouTubeId(youtubeUrl);
  const resolvedAnimHtml = applyDynamicYear(customAnimationHtml, currentYear);
  const resolvedHeadline = applyDynamicYear(greetingHeadline, currentYear);
  const resolvedBody = applyDynamicYear(messageBody, currentYear);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="h-11 w-11 rounded-2xl bg-slate-900 text-white flex items-center justify-center shrink-0 shadow-xs">
              <PartyPopper className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">
                Celebrations, Events &amp; Indian Festivals Hub ({currentYear})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Pick any Indian Festival preset (auto-updates for {currentYear}) or paste your Google Gemini HTML/CSS/JS animation + auto-playing YouTube video. Sends inside Vyntyra&apos;s official branded email shell.
              </p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-extrabold shrink-0">
            Auto-Year: {currentYear}
          </span>
        </div>

        {/* All Indian Festivals & Milestone Presets Strip */}
        <div>
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-2">
            Ultra-Premium Indian Festivals &amp; Celebrations Templates (Click to Load):
          </div>
          <div className="flex flex-wrap gap-2">
            {INDIAN_FESTIVAL_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyFestivalPreset(preset)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-900 hover:text-white hover:border-slate-900 text-xs font-bold text-slate-800 transition-all cursor-pointer"
              >
                <span>{preset.emoji}</span>
                <span>{preset.name}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left 7 cols: Content + YouTube + Google Gemini HTML/CSS/JS + Live Preview */}
        <div className="xl:col-span-7 space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Celebration / Festival Name</label>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Makar Sankranti 2026" />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Category</label>
                <select
                  value={eventType}
                  onChange={(e) => setEventType(e.target.value as any)}
                  className="w-full h-10 rounded-md border border-input bg-white px-3 text-sm"
                >
                  <option value="festival">Indian Festival Wishes</option>
                  <option value="congratulations">Congratulations / Milestone</option>
                  <option value="celebration">Team Celebration / New Year</option>
                  <option value="event">Special Corporate Event</option>
                </select>
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">
                Email Subject Line <span className="text-[10px] text-slate-400">(Supports {"{{year}}"} auto-update)</span>
              </label>
              <Input
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Happy Sankranti Wishes from Vyntyra Consultancy Services"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">Greeting Headline (Inside Vyntyra Email &amp; Banner)</label>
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
              <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5 mb-1">
                <Youtube className="h-4 w-4 text-rose-600" />
                YouTube Celebration Video URL (Auto-Plays on Greeting Page &amp; Previewed in Email)
              </label>
              <Input
                value={youtubeUrl}
                onChange={(e) => setYoutubeUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=... or https://youtu.be/..."
                className="text-xs"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Code2 className="h-3.5 w-3.5 text-indigo-600" />
                  Animated Greeting Code from Google Gemini (HTML + CSS + JS)
                </label>
                <span className="text-[10px] text-slate-400 font-semibold">Auto-replaces {"{{year}}"} &rarr; {currentYear}</span>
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
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between flex-wrap gap-2">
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
                  Auto-Play Video &amp; Animation
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode("email")}
                  className={`px-3 py-1 rounded-md font-bold ${
                    previewMode === "email" ? "bg-slate-900 text-white" : "text-slate-600"
                  }`}
                >
                  Luxury Vyntyra Email Preview
                </button>
              </div>
            </div>

            {previewMode === "animated" ? (
              <div className="p-4 bg-slate-100 space-y-3">
                {ytId && (
                  <div className="rounded-xl overflow-hidden border border-slate-200 bg-black aspect-video shadow-sm">
                    <iframe
                      title="YouTube Autoplay Preview"
                      src={`https://www.youtube.com/embed/${ytId}?autoplay=1&mute=1&loop=1&playlist=${ytId}&rel=0`}
                      allow="autoplay; encrypted-media; picture-in-picture"
                      allowFullScreen
                      className="w-full h-full"
                    />
                  </div>
                )}
                {resolvedAnimHtml.trim() ? (
                  <iframe
                    title="Animated Celebration Preview"
                    srcDoc={resolvedAnimHtml}
                    sandbox="allow-scripts"
                    className="w-full h-80 rounded-xl border border-slate-200 bg-white"
                  />
                ) : (
                  <div className="h-48 flex items-center justify-center text-xs text-slate-400">
                    Select a festival preset above or paste HTML/CSS/JS code to preview the live animation.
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
                  {/* Luxury Gradient Hero Inside Email */}
                  <div className="p-6 space-y-4 text-slate-700 text-sm">
                    <div
                      className="rounded-2xl p-6 text-center text-white shadow-md"
                      style={{ background: themeGradient }}
                    >
                      <span className="inline-block px-3 py-1 rounded-full bg-white/20 border border-white/30 text-[10px] font-extrabold uppercase tracking-widest mb-2">
                        {eventType} • {currentYear}
                      </span>
                      <h3 className="text-xl font-black leading-snug">{resolvedHeadline}</h3>
                      <p className="text-[11px] text-white/90 mt-1">
                        Warm Festive &amp; Corporate Wishes from Vyntyra Consultancy Services
                      </p>
                    </div>

                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
                      <p>Dear <strong>[Recipient Name]</strong>,</p>
                      <p className="whitespace-pre-line text-slate-600">{resolvedBody}</p>
                    </div>

                    {ytId && (
                      <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-900 text-center">
                        <img
                          src={`https://img.youtube.com/vi/${ytId}/hqdefault.jpg`}
                          alt="YouTube Thumbnail"
                          className="w-full h-44 object-cover"
                        />
                        <div className="py-2.5 px-4 text-white text-xs font-extrabold flex items-center justify-center gap-1.5">
                          <Play className="h-3.5 w-3.5 fill-white" /> Watch Auto-Playing Festival Video &amp; Live Animation &rarr;
                        </div>
                      </div>
                    )}

                    <div className="pt-1 text-center">
                      <span
                        className="inline-block text-white px-6 py-3 rounded-xl text-xs font-extrabold shadow-sm"
                        style={{ background: themeGradient }}
                      >
                        ✨ Open Interactive Animated Greeting &rarr;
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
              Enter any email address to preview the luxury Vyntyra greeting email, YouTube preview card, and live animated link.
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

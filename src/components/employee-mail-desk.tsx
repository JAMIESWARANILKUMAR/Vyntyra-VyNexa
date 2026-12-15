import { useState, useEffect } from "react";
import { Mail, Send, Loader2, AtSign, Users, CheckCircle2, Sparkles, Mic, MicOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  sendEmployeeDirectEmail,
  listTeamMembers,
  draftEmployeeEmailWithAiFn,
} from "@/lib/operations.functions";

interface EmployeeMailDeskProps {
  employeeName: string;
  employeeId?: string;
}

export function EmployeeMailDesk({ employeeName, employeeId }: EmployeeMailDeskProps) {
  const defaultUsername =
    employeeName
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "") || "employee";

  const [senderUsername, setSenderUsername] = useState(defaultUsername);
  const [senderName, setSenderName] = useState(employeeName || "Vyntyra Team");
  const [recipientType, setRecipientType] = useState<"intern" | "candidate" | "client" | "custom">("intern");
  const [toEmail, setToEmail] = useState("");
  const [toName, setToName] = useState("");
  const [subject, setSubject] = useState("");
  const [messageBody, setMessageBody] = useState("");
  const [sending, setSending] = useState(false);
  const [directoryMembers, setDirectoryMembers] = useState<any[]>([]);
  const [lastSentFrom, setLastSentFrom] = useState<string | null>(null);
  const [aiPrompt, setAiPrompt] = useState("");
  const [draftingAi, setDraftingAi] = useState(false);
  const [listening, setListening] = useState(false);

  const handleVoiceCommand = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      toast.error("Voice dictation is not supported in this browser.");
      return;
    }
    const rec = new SpeechRec();
    rec.lang = "en-IN";
    rec.interimResults = false;
    setListening(true);
    rec.onresult = (e: any) => {
      const transcript = e.results?.[0]?.[0]?.transcript || "";
      if (transcript) {
        setAiPrompt((prev) => (prev ? `${prev} ${transcript}` : transcript));
        toast.success("Voice command captured! Click 'AI Draft Email' to compose.");
      }
    };
    rec.onerror = () => {
      toast.error("Could not capture voice command.");
      setListening(false);
    };
    rec.onend = () => setListening(false);
    rec.start();
  };

  const handleAiDraft = async () => {
    if (!aiPrompt.trim()) {
      toast.error("Enter or speak an instruction for the AI drafter.");
      return;
    }
    setDraftingAi(true);
    try {
      const res = await draftEmployeeEmailWithAiFn({
        data: {
          prompt: aiPrompt.trim(),
          senderName: senderName.trim() || employeeName,
          recipientType,
          recipientName: toName.trim() || undefined,
        },
      });
      setSubject(res.subject);
      setMessageBody(res.body);
      toast.success("AI drafted email using open model (Llama 3.3 70B)!");
    } catch (err: any) {
      toast.error(err?.message || "Failed to draft email with AI");
    } finally {
      setDraftingAi(false);
    }
  };

  useEffect(() => {
    setSenderName(employeeName || "Vyntyra Team");
    setSenderUsername(
      (employeeName || "employee").toLowerCase().replace(/[^a-z0-9]/g, "") || "employee"
    );
  }, [employeeName]);

  useEffect(() => {
    listTeamMembers()
      .then((res) => setDirectoryMembers(res || []))
      .catch(() => {});
  }, []);

  const cleanUsername =
    senderUsername
      .trim()
      .toLowerCase()
      .replace(/@.*$/, "")
      .replace(/[^a-z0-9._-]/g, "") || "employee";

  const fullFromEmail = `${cleanUsername}@vyntyraconsultancyservices.in`;

  const handleSelectDirectoryMember = (id: string) => {
    const m = directoryMembers.find((item) => item.id === id);
    if (!m) return;
    setToEmail(m.email || "");
    setToName(m.full_name || "");
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!toEmail.trim() || !subject.trim() || !messageBody.trim()) {
      toast.error("Please fill Recipient Email, Subject, and Message.");
      return;
    }
    setSending(true);
    try {
      const res = await sendEmployeeDirectEmail({
        data: {
          senderUsername: cleanUsername,
          senderName: senderName.trim() || employeeName,
          recipientType,
          toEmail: toEmail.trim(),
          toName: toName.trim(),
          subject: subject.trim(),
          messageBody: messageBody.trim(),
        },
      });
      setLastSentFrom(res.fromEmail);
      toast.success(`Email sent via Resend from ${res.fromEmail}!`);
      setSubject("");
      setMessageBody("");
    } catch (err: any) {
      toast.error(err?.message || "Failed to send corporate email");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-widest text-slate-500 flex items-center gap-1.5">
            <Mail className="h-3.5 w-3.5 text-slate-900" /> Employee Corporate Mail Desk
          </div>
          <h2 className="text-lg font-bold text-slate-900 mt-1">
            Send Direct Emails as <span className="font-mono text-blue-700">{fullFromEmail}</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Message any intern, candidate, or client using your dedicated <span className="font-mono">@vyntyraconsultancyservices.in</span> address powered by Resend.
          </p>
        </div>
        {employeeId && (
          <Badge variant="outline" className="font-mono text-xs px-3 py-1 bg-slate-50">
            ID: {employeeId}
          </Badge>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Form */}
        <form onSubmit={handleSend} className="lg:col-span-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          {/* Sender Identity */}
          <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4 space-y-3">
            <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <AtSign className="h-3.5 w-3.5 text-blue-600" />
              Your Employee Sender Identity
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Display Name</Label>
                <Input
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                  placeholder="Sarvani Vunna"
                  className="h-9 text-xs bg-white mt-1"
                />
              </div>
              <div>
                <Label className="text-xs">Email Username (before @)</Label>
                <div className="flex items-center mt-1">
                  <Input
                    value={senderUsername}
                    onChange={(e) => setSenderUsername(e.target.value)}
                    placeholder="sarvanivunna"
                    className="h-9 text-xs font-mono bg-white rounded-r-none"
                  />
                  <span className="h-9 px-2.5 flex items-center bg-slate-100 border border-l-0 border-slate-200 rounded-r-md text-[11px] font-mono text-slate-700 shrink-0">
                    @vyntyraconsultancyservices.in
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Recipient Type + Quick Select */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Recipient Category</Label>
              <div className="flex gap-1.5 mt-1">
                {(["intern", "candidate", "client", "custom"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setRecipientType(t)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold capitalize border transition-all cursor-pointer ${
                      recipientType === t
                        ? "bg-slate-900 text-white border-slate-900"
                        : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <Label className="text-xs flex items-center gap-1">
                <Users className="h-3 w-3" /> Quick-Pick Intern / Member
              </Label>
              <select
                onChange={(e) => handleSelectDirectoryMember(e.target.value)}
                defaultValue=""
                className="w-full h-9 mt-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs"
              >
                <option value="">-- Optional: Select from Directory --</option>
                {directoryMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name} ({m.role}) — {m.email}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Recipient Name (optional)</Label>
              <Input
                value={toName}
                onChange={(e) => setToName(e.target.value)}
                placeholder="Candidate / Intern / Client Name"
                className="h-9 text-xs mt-1"
              />
            </div>
            <div>
              <Label className="text-xs">Recipient Email *</Label>
              <Input
                type="email"
                required
                value={toEmail}
                onChange={(e) => setToEmail(e.target.value)}
                placeholder="recipient@gmail.com"
                className="h-9 text-xs mt-1"
              />
            </div>
          </div>

          {/* AI Open-Model & Voice Command Drafter */}
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                AI Open-Model &amp; Voice Email Drafter
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleVoiceCommand}
                className={`h-7 text-[11px] gap-1 ${listening ? "bg-rose-600 text-white border-rose-600" : "bg-white"}`}
              >
                {listening ? <MicOff className="h-3 w-3" /> : <Mic className="h-3 w-3" />}
                {listening ? "Listening..." : "Voice Command"}
              </Button>
            </div>
            <div className="flex gap-2">
              <Input
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="Tell or speak to AI (e.g. 'Remind intern to submit today's API PDF report by 6 PM')"
                className="h-9 text-xs bg-white"
              />
              <Button
                type="button"
                size="sm"
                disabled={draftingAi}
                onClick={handleAiDraft}
                className="h-9 px-3 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shrink-0"
              >
                {draftingAi ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "AI Draft Email"}
              </Button>
            </div>
          </div>

          <div>
            <Label className="text-xs">Subject *</Label>
            <Input
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Project Update / Task Feedback / Client Follow-up"
              className="h-9 text-xs mt-1"
            />
          </div>

          <div>
            <Label className="text-xs">Message *</Label>
            <Textarea
              required
              rows={6}
              value={messageBody}
              onChange={(e) => setMessageBody(e.target.value)}
              placeholder="Write your message here..."
              className="text-xs mt-1"
            />
          </div>

          <Button type="submit" disabled={sending} className="w-full h-10 bg-slate-900 hover:bg-black text-white font-bold text-xs">
            {sending ? (
              <>
                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> Sending via Resend...
              </>
            ) : (
              <>
                <Send className="h-3.5 w-3.5 mr-1.5" /> Send Email from {fullFromEmail}
              </>
            )}
          </Button>
        </form>

        {/* Right Preview Card */}
        <div className="lg:col-span-4 space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Live Header Preview
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2 text-xs">
              <div>
                <span className="text-slate-400 font-semibold">From:</span>{" "}
                <span className="font-mono text-slate-900 font-bold">
                  {senderName} &lt;{fullFromEmail}&gt;
                </span>
              </div>
              <div>
                <span className="text-slate-400 font-semibold">Reply-To:</span>{" "}
                <span className="font-mono text-blue-700">{fullFromEmail}</span>
              </div>
              <div>
                <span className="text-slate-400 font-semibold">To:</span>{" "}
                <span className="text-slate-800">{toEmail || "recipient@example.com"}</span>
              </div>
              <div>
                <span className="text-slate-400 font-semibold">Subject:</span>{" "}
                <span className="font-semibold text-slate-900">{subject || "—"}</span>
              </div>
            </div>

            {lastSentFrom && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>
                  Last email dispatched from <strong className="font-mono">{lastSentFrom}</strong>
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

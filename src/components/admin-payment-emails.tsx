import React, { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  CreditCard, Receipt, CalendarClock, CheckCircle2, Send, Save,
  Loader2, Sparkles, Link2, Mail, Eye, RefreshCw
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { toast } from "sonner";
import {
  listPaymentEmailTemplates,
  savePaymentEmailTemplate,
  sendPaymentTransactionEmail,
  DEFAULT_PAYMENT_TEMPLATES,
  type PaymentEmailTemplateItem,
} from "@/lib/payment-emails.functions";
import { listTeamMembers } from "@/lib/operations.functions";
import { InvoiceStudio } from "@/components/invoice-studio";

const PAYMENT_SENDER_PRESETS = [
  { email: "payments@vyntyraconsultancyservices.in", name: "Vyntyra Finance & Billing" },
  { email: "noreply@vyntyraconsultancyservices.in", name: "Vyntyra Careers" },
  { email: "internships@vyntyraconsultancyservices.in", name: "Vyntyra Internships" },
  { email: "sales@vyntyraconsultancyservices.in", name: "Vyntyra Sales & Growth" },
  { email: "hr@vyntyraconsultancyservices.in", name: "Vyntyra HR Directorate" },
];

const PAYMENT_VARS = [
  "{{full_name}}",
  "{{intern_id}}",
  "{{amount}}",
  "{{payment_link}}",
  "{{gateway_name}}",
  "{{invoice_number}}",
  "{{due_date}}",
  "{{payment_reference}}",
  "{{payment_mode}}",
];

export function AdminPaymentEmailsView({ embedded = false }: { embedded?: boolean }) {
  const qc = useQueryClient();
  const fetchTemplates = useServerFn(listPaymentEmailTemplates);
  const saveTemplate = useServerFn(savePaymentEmailTemplate);
  const sendPaymentEmail = useServerFn(sendPaymentTransactionEmail);
  const fetchTeam = useServerFn(listTeamMembers);

  const tplQ = useQuery({
    queryKey: ["payment-email-templates"],
    queryFn: () => fetchTemplates(),
  });

  const teamQ = useQuery({
    queryKey: ["team-members"],
    queryFn: () => fetchTeam(),
  });

  const templates: PaymentEmailTemplateItem[] = (tplQ.data as any) || DEFAULT_PAYMENT_TEMPLATES;
  const [activeTab, setActiveTab] = useState<string>("payment_request");
  const currentTpl = templates.find((t) => t.id === activeTab) || templates[0];

  const [subject, setSubject] = useState(currentTpl.subject);
  const [htmlBody, setHtmlBody] = useState(currentTpl.html_body);
  const [senderEmail, setSenderEmail] = useState(currentTpl.sender_email);
  const [senderName, setSenderName] = useState(currentTpl.sender_name);
  const [enabled, setEnabled] = useState(currentTpl.enabled);

  // Dispatch form state
  const [selectedUserId, setSelectedUserId] = useState("");
  const [toEmail, setToEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [internId, setInternId] = useState("");
  const [amount, setAmount] = useState("799");
  const [paymentLink, setPaymentLink] = useState("https://portal.vyntyraconsultancyservices.in/intern?autoPay=true&amount=799");
  const [gatewayName, setGatewayName] = useState("PayU Corporate Gateway (incl. 18% GST)");
  const [invoiceNumber, setInvoiceNumber] = useState(
    `INV-VYN-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`
  );
  const [dueDate, setDueDate] = useState("Within 48 Hours");
  const [paymentRef, setPaymentRef] = useState("");
  const [paymentMode, setPaymentMode] = useState("Online / UPI");
  const [isSending, setIsSending] = useState(false);

  useEffect(() => {
    if (currentTpl) {
      setSubject(currentTpl.subject);
      setHtmlBody(currentTpl.html_body);
      setSenderEmail(currentTpl.sender_email);
      setSenderName(currentTpl.sender_name);
      setEnabled(currentTpl.enabled);
    }
  }, [activeTab, currentTpl?.id]);

  const handleSelectTeamMember = (uid: string) => {
    setSelectedUserId(uid);
    const m = ((teamQ.data as any[]) || []).find((u) => u.id === uid);
    if (m) {
      setToEmail(m.email || "");
      setFullName(m.full_name || "");
      setInternId(m.intern_id || m.employee_id || "");
      setAmount(String(m.exam_fee_amount ?? 199));
      setPaymentRef(m.payment_reference_no || "PENDING");
      setPaymentMode(m.payment_mode || "Online / UPI");
      if (m.fee_payment_deadline) {
        setDueDate(new Date(m.fee_payment_deadline).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }));
      }
    }
  };

  const saveMut = useMutation({
    mutationFn: () =>
      saveTemplate({
        data: {
          id: currentTpl.id,
          title: currentTpl.title,
          transaction_type: currentTpl.transaction_type,
          subject,
          html_body: htmlBody,
          sender_email: senderEmail,
          sender_name: senderName,
          enabled,
        },
      }),
    onSuccess: () => {
      toast.success("Payment email template saved!");
      qc.invalidateQueries({ queryKey: ["payment-email-templates"] });
    },
    onError: (e: any) => toast.error(e?.message || "Failed to save template"),
  });

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!toEmail.trim() || !fullName.trim()) {
      toast.error("Please select a recipient or enter recipient name and email.");
      return;
    }
    setIsSending(true);
    try {
      const res = await sendPaymentEmail({
        data: {
          to_email: toEmail.trim(),
          full_name: fullName.trim(),
          intern_id: internId || "N/A",
          amount: Number(amount) || 199,
          payment_link: paymentLink.trim() || "https://portal.vyntyraconsultancyservices.in/intern",
          gateway_name: gatewayName,
          invoice_number: invoiceNumber,
          due_date: dueDate,
          payment_reference: paymentRef || "PENDING",
          payment_mode: paymentMode,
          subject,
          html_body: htmlBody,
          sender_email: senderEmail,
          sender_name: senderName,
          transaction_type: currentTpl.transaction_type,
        },
      });
      toast.success(`Payment email dispatched to ${toEmail} (Invoice: ${res.invoiceNumber})!`);
      setInvoiceNumber(`INV-VYN-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`);
    } catch (err: any) {
      toast.error(err?.message || "Failed to send payment email");
    } finally {
      setIsSending(false);
    }
  };

  const previewHtml = htmlBody.replace(/\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}/g, (_, k) => {
    const map: Record<string, string> = {
      full_name: fullName || "Priya Sharma",
      intern_id: internId || "VYNT-08/26-A1B2C3",
      amount: amount || "199",
      payment_link: paymentLink || "https://portal.vyntyraconsultancyservices.in/intern",
      gateway_name: gatewayName || "Razorpay / UPI",
      invoice_number: invoiceNumber,
      due_date: dueDate || "Within 48 Hours",
      payment_reference: paymentRef || "UTR-987654321",
      payment_mode: paymentMode || "Online / UPI",
    };
    return map[k] ?? `{{${k}}}`;
  });

  return (
    <div className={embedded ? "space-y-6" : "min-h-screen bg-[#f8fafc] p-6 max-w-6xl mx-auto space-y-6"}>
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-widest text-slate-500 flex items-center gap-1.5">
            <CreditCard className="h-3.5 w-3.5 text-slate-900" /> Payment &amp; Invoice Email Studio
          </div>
          <h2 className="text-xl font-bold text-slate-900 mt-1">
            Payment Gateway Links, Scheduled Reminders &amp; Invoice Templates
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Customize payment request, scheduled fee, tax invoice, and payment confirmation emails with live gateway links and sender controls.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setInvoiceNumber(`INV-VYN-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`)}
          className="text-xs h-9 bg-white"
        >
          <RefreshCw className="h-3.5 w-3.5 mr-1.5" /> New Invoice #
        </Button>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        <TabsList className="grid grid-cols-2 lg:grid-cols-5 gap-2 bg-slate-100 p-1.5 rounded-xl h-auto">
          <TabsTrigger value="payment_request" className="text-xs font-semibold py-2.5 rounded-lg gap-1.5">
            <Link2 className="h-3.5 w-3.5" /> Payment Request
          </TabsTrigger>
          <TabsTrigger value="payment_scheduled" className="text-xs font-semibold py-2.5 rounded-lg gap-1.5">
            <CalendarClock className="h-3.5 w-3.5" /> Scheduled Payment
          </TabsTrigger>
          <TabsTrigger value="payment_invoice" className="text-xs font-semibold py-2.5 rounded-lg gap-1.5">
            <Receipt className="h-3.5 w-3.5" /> Invoice Generation
          </TabsTrigger>
          <TabsTrigger value="payment_confirmed" className="text-xs font-semibold py-2.5 rounded-lg gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5" /> Payment Confirmed
          </TabsTrigger>
          <TabsTrigger value="invoice_studio" className="text-xs font-semibold py-2.5 rounded-lg gap-1.5">
            <Sparkles className="h-3.5 w-3.5" /> Canva Invoice Studio
          </TabsTrigger>
        </TabsList>

        {activeTab === "invoice_studio" ? (
          <InvoiceStudio />
        ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Template Editor + Sender Identity */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">{currentTpl.title}</h3>
                <p className="text-[11px] text-slate-500">Edit subject, sender email, and HTML body</p>
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <span>Active</span>
                <Switch checked={enabled} onCheckedChange={setEnabled} />
              </label>
            </div>

            {/* Sender Email Presets */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">Sender Identity</span>
                <div className="flex flex-wrap gap-1">
                  {PAYMENT_SENDER_PRESETS.map((sp) => (
                    <button
                      key={sp.email}
                      type="button"
                      onClick={() => {
                        setSenderEmail(sp.email);
                        setSenderName(sp.name);
                      }}
                      className={`px-2 py-0.5 rounded-full text-[10px] font-mono border cursor-pointer ${
                        senderEmail === sp.email
                          ? "bg-slate-900 text-white border-slate-900 font-bold"
                          : "bg-white text-slate-700 border-slate-200"
                      }`}
                    >
                      {sp.email.split("@")[0]}@
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <Input value={senderName} onChange={(e) => setSenderName(e.target.value)} placeholder="Sender Name" className="h-8 text-xs bg-white" />
                <Input value={senderEmail} onChange={(e) => setSenderEmail(e.target.value)} placeholder="Sender Email" className="h-8 text-xs bg-white font-mono" />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">Email Subject</label>
              <Input value={subject} onChange={(e) => setSubject(e.target.value)} className="text-xs bg-white" />
            </div>

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-700">Template HTML Body</label>
                <div className="flex flex-wrap gap-1">
                  {PAYMENT_VARS.map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setHtmlBody((prev) => prev + " " + v)}
                      className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 cursor-pointer"
                    >
                      {v}
                    </button>
                  ))}
                </div>
              </div>
              <Textarea
                rows={10}
                value={htmlBody}
                onChange={(e) => setHtmlBody(e.target.value)}
                className="font-mono text-xs bg-white leading-relaxed"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  const def = DEFAULT_PAYMENT_TEMPLATES.find((d) => d.id === activeTab);
                  if (def) {
                    setSubject(def.subject);
                    setHtmlBody(def.html_body);
                    setSenderEmail(def.sender_email);
                    setSenderName(def.sender_name);
                    toast.info("Loaded default payment template");
                  }
                }}
                className="text-xs"
              >
                Reset to Sample
              </Button>
              <Button
                type="button"
                onClick={() => saveMut.mutate()}
                disabled={saveMut.isPending}
                className="bg-slate-900 hover:bg-black text-white text-xs font-bold"
              >
                {saveMut.isPending ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Save className="h-3.5 w-3.5 mr-1.5" />}
                Save Template
              </Button>
            </div>
          </div>

          {/* Right: Live Dispatch + Preview */}
          <div className="lg:col-span-5 space-y-6">
            <form onSubmit={handleSend} className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-3.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Send className="h-4 w-4 text-slate-900" /> Dispatch Payment / Invoice Email
                </h3>
                <span className="text-[10px] font-mono bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-full">
                  Gateway Ready
                </span>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-600 block mb-1">Quick-Select Intern / Candidate</label>
                <select
                  value={selectedUserId}
                  onChange={(e) => handleSelectTeamMember(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-slate-50 text-xs"
                >
                  <option value="">-- Select from Directory or type manually below --</option>
                  {((teamQ.data as any[]) || []).map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.full_name} ({u.intern_id || u.email})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">Recipient Name</label>
                  <Input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Priya Sharma" className="h-8 text-xs" />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">Recipient Email</label>
                  <Input type="email" value={toEmail} onChange={(e) => setToEmail(e.target.value)} placeholder="candidate@gmail.com" className="h-8 text-xs" />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">Intern ID</label>
                  <Input value={internId} onChange={(e) => setInternId(e.target.value)} placeholder="VYNT-08/26-..." className="h-8 text-xs font-mono" />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">Amount (₹)</label>
                  <Input value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="199" className="h-8 text-xs" />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">Invoice #</label>
                  <Input value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} className="h-8 text-xs font-mono" />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">Gateway / Mode</label>
                  <Input value={gatewayName} onChange={(e) => setGatewayName(e.target.value)} placeholder="Razorpay / UPI" className="h-8 text-xs" />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">Payment Ref / UTR</label>
                  <Input value={paymentRef} onChange={(e) => setPaymentRef(e.target.value)} placeholder="UTR-987654321" className="h-8 text-xs font-mono" />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">Due Date</label>
                  <Input value={dueDate} onChange={(e) => setDueDate(e.target.value)} placeholder="Within 48 Hours" className="h-8 text-xs" />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-600 block mb-1">Payment Gateway Link</label>
                <Input value={paymentLink} onChange={(e) => setPaymentLink(e.target.value)} className="h-8 text-xs font-mono" />
              </div>

              <Button type="submit" disabled={isSending} className="w-full h-10 bg-slate-900 hover:bg-black text-white font-bold text-xs">
                {isSending ? <><Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> Sending...</> : <><Send className="h-3.5 w-3.5 mr-1.5" /> Send Transaction Email Now</>}
              </Button>
            </form>

            {/* Live Preview */}
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <Eye className="h-3.5 w-3.5" /> Live Email &amp; Invoice Preview
              </div>
              <div className="p-4 text-xs text-slate-700 space-y-2 max-h-80 overflow-y-auto">
                <div className="text-[11px] text-slate-500 border-b border-slate-100 pb-2">
                  <strong>From:</strong> {senderName} &lt;{senderEmail}&gt;<br />
                  <strong>Subject:</strong> {subject}
                </div>
                <div dangerouslySetInnerHTML={{ __html: previewHtml }} />
              </div>
            </div>
          </div>
        </div>
        )}
      </Tabs>
    </div>
  );
}

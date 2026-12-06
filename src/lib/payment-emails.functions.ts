import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getAdminClient } from "@/integrations/supabase/admin";
import { getEnv } from "@/lib/env";

export interface PaymentEmailTemplateItem {
  id: string;
  title: string;
  transaction_type: "payment_request" | "payment_scheduled" | "payment_invoice" | "payment_confirmed";
  subject: string;
  html_body: string;
  sender_email: string;
  sender_name: string;
  enabled: boolean;
}

export const DEFAULT_PAYMENT_TEMPLATES: PaymentEmailTemplateItem[] = [
  {
    id: "payment_request",
    title: "Payment Request & Gateway Link",
    transaction_type: "payment_request",
    subject: "Action Required: Complete Assessment & Certification Fee (₹{{amount}}) — {{intern_id}}",
    sender_email: "payments@vyntyraconsultancyservices.in",
    sender_name: "Vyntyra Finance & Billing",
    enabled: true,
    html_body: `<p>Dear <strong>{{full_name}}</strong>,</p>
<p>To activate your final CBT assessment, task verification, and official ISO-certified internship credentials under <strong>Project VyNexa</strong>, please complete the fee payment below.</p>
<div style="background:#f8fafc;border:1px solid #e2e8f0;border-left:4px solid #0f172a;border-radius:8px;padding:16px;margin:18px 0;">
  <div><strong>Candidate ID:</strong> {{intern_id}}</div>
  <div><strong>Amount Payable:</strong> ₹{{amount}}</div>
  <div><strong>Payment Gateway:</strong> {{gateway_name}}</div>
  <div><strong>Due Date:</strong> {{due_date}}</div>
</div>
<p style="margin:22px 0;">
  <a href="{{payment_link}}" style="display:inline-block;background:#0f172a;color:#ffffff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:700;font-size:14px;">Pay ₹{{amount}} Online Now &rarr;</a>
</p>
<p style="font-size:12px;color:#64748b;">Once payment is completed, your dashboard and certificate processing will be activated automatically.</p>`,
  },
  {
    id: "payment_scheduled",
    title: "Scheduled Payment Reminder",
    transaction_type: "payment_scheduled",
    subject: "Scheduled Payment Reminder: ₹{{amount}} Due on {{due_date}} — {{intern_id}}",
    sender_email: "payments@vyntyraconsultancyservices.in",
    sender_name: "Vyntyra Finance & Billing",
    enabled: true,
    html_body: `<p>Dear <strong>{{full_name}}</strong>,</p>
<p>This is a scheduled reminder regarding your upcoming assessment &amp; certification fee payment for <strong>{{intern_id}}</strong>.</p>
<div style="background:#fffbeb;border:1px solid #fde68a;border-left:4px solid #d97706;border-radius:8px;padding:16px;margin:18px 0;">
  <div><strong>Scheduled Due Date:</strong> {{due_date}}</div>
  <div><strong>Amount Due:</strong> ₹{{amount}}</div>
  <div><strong>Accepted Gateway:</strong> {{gateway_name}}</div>
</div>
<p style="margin:22px 0;">
  <a href="{{payment_link}}" style="display:inline-block;background:#0f172a;color:#ffffff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:700;font-size:14px;">Complete Scheduled Payment &rarr;</a>
</p>
<p style="font-size:12px;color:#64748b;">If you have already completed this transaction, please reply with your UTR / Reference ID.</p>`,
  },
  {
    id: "payment_invoice",
    title: "Official Tax Invoice & Receipt",
    transaction_type: "payment_invoice",
    subject: "Official Invoice {{invoice_number}} — Vyntyra Consultancy Services (₹{{amount}})",
    sender_email: "payments@vyntyraconsultancyservices.in",
    sender_name: "Vyntyra Finance & Billing",
    enabled: true,
    html_body: `<p>Dear <strong>{{full_name}}</strong>,</p>
<p>Thank you. Please find your official transaction invoice from <strong>Vyntyra Consultancy Services</strong> below.</p>
<table style="width:100%;border-collapse:collapse;margin:18px 0;font-size:13px;border:1px solid #e2e8f0;">
  <thead>
    <tr style="background:#0f172a;color:#ffffff;">
      <th style="padding:10px 12px;text-align:left;">Invoice #</th>
      <th style="padding:10px 12px;text-align:left;">Description</th>
      <th style="padding:10px 12px;text-align:right;">Amount</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-family:monospace;">{{invoice_number}}</td>
      <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;">Project VyNexa Assessment &amp; Certification Fee ({{intern_id}})</td>
      <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;">₹{{amount}}</td>
    </tr>
    <tr style="background:#f8fafc;">
      <td colspan="2" style="padding:10px 12px;font-weight:700;">Payment Mode: {{payment_mode}} &middot; Ref: {{payment_reference}}</td>
      <td style="padding:10px 12px;text-align:right;font-weight:700;color:#059669;">Total: ₹{{amount}}</td>
    </tr>
  </tbody>
</table>
<p style="font-size:12px;color:#64748b;">MSME Reg: UDYAM-AP-10-0143100 &middot; Dwaraka Nagar, Visakhapatnam - 530016, AP, India.</p>`,
  },
  {
    id: "payment_confirmed",
    title: "Payment Verified & Portal Unlocked",
    transaction_type: "payment_confirmed",
    subject: "Payment Confirmed (Ref: {{payment_reference}}) — Dashboard Unlocked | VyNexa",
    sender_email: "payments@vyntyraconsultancyservices.in",
    sender_name: "Vyntyra Finance & Billing",
    enabled: true,
    html_body: `<p>Dear <strong>{{full_name}}</strong>,</p>
<p>Your payment of <strong>₹{{amount}}</strong> has been verified and recorded under Invoice <strong>{{invoice_number}}</strong>.</p>
<div style="background:#ecfdf5;border:1px solid #a7f3d0;border-left:4px solid #059669;border-radius:8px;padding:16px;margin:18px 0;">
  <div><strong>Transaction Reference:</strong> {{payment_reference}}</div>
  <div><strong>Payment Mode:</strong> {{payment_mode}}</div>
  <div><strong>Status:</strong> Verified &amp; Settled</div>
</div>
<p style="margin:22px 0;">
  <a href="https://portal.vyntyraconsultancyservices.in/intern" style="display:inline-block;background:#059669;color:#ffffff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:700;font-size:14px;">Access Intern Dashboard &rarr;</a>
</p>`,
  },
];

export const listPaymentEmailTemplates = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const admin = getAdminClient();
    try {
      const { data, error } = await admin.from("payment_email_templates").select("*");
      if (!error && data && data.length > 0) {
        return DEFAULT_PAYMENT_TEMPLATES.map((def) => {
          const found = data.find((d: any) => d.id === def.id);
          return found ? { ...def, ...found } : def;
        });
      }
    } catch {}
    return DEFAULT_PAYMENT_TEMPLATES;
  });

export const savePaymentEmailTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      id: z.string().min(1),
      title: z.string().min(1),
      transaction_type: z.enum(["payment_request", "payment_scheduled", "payment_invoice", "payment_confirmed"]),
      subject: z.string().min(3),
      html_body: z.string().min(5),
      sender_email: z.string().email(),
      sender_name: z.string().min(1),
      enabled: z.boolean(),
    }).parse(d)
  )
  .handler(async ({ data, context }) => {
    const admin = getAdminClient();
    const { error } = await admin.from("payment_email_templates").upsert({
      ...data,
      updated_by: context.userId,
      updated_at: new Date().toISOString(),
    });
    if (error) {
      // Fallback to site_settings if table doesn't exist yet
      await admin.from("site_settings").upsert({
        id: `payment_tpl_${data.id}`,
        key: `payment_tpl_${data.id}`,
        value: JSON.stringify(data),
        enabled: data.enabled,
      });
    }
    return { ok: true };
  });

export const sendPaymentTransactionEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      to_email: z.string().email(),
      full_name: z.string().min(1),
      intern_id: z.string().optional().default("N/A"),
      amount: z.union([z.number(), z.string()]).optional().default(199),
      payment_link: z.string().optional().default("https://portal.vyntyraconsultancyservices.in/intern"),
      gateway_name: z.string().optional().default("Razorpay / UPI"),
      invoice_number: z.string().optional(),
      due_date: z.string().optional().default("Immediate"),
      payment_reference: z.string().optional().default("PENDING"),
      payment_mode: z.string().optional().default("Online / UPI"),
      subject: z.string().min(1),
      html_body: z.string().min(1),
      sender_email: z.string().email().optional().default("payments@vyntyraconsultancyservices.in"),
      sender_name: z.string().optional().default("Vyntyra Finance & Billing"),
      transaction_type: z.string().optional().default("payment_request"),
    }).parse(d)
  )
  .handler(async ({ data }) => {
    const { sendStatusChangeEmail } = await import("./status-email.server");
    const invNo =
      data.invoice_number?.trim() ||
      `INV-VYN-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

    const vars: Record<string, string> = {
      full_name: data.full_name,
      intern_id: data.intern_id || "N/A",
      amount: String(data.amount ?? 199),
      payment_link: data.payment_link || "https://portal.vyntyraconsultancyservices.in/intern",
      gateway_name: data.gateway_name || "Razorpay / UPI",
      invoice_number: invNo,
      due_date: data.due_date || "Immediate",
      payment_reference: data.payment_reference || "PENDING",
      payment_mode: data.payment_mode || "Online / UPI",
    };

    const sub = data.subject.replace(/\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}/g, (_, k) => vars[k] ?? "");
    const body = data.html_body.replace(/\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}/g, (_, k) => vars[k] ?? "");

    const res = await sendStatusChangeEmail({
      toEmail: data.to_email,
      fullName: data.full_name,
      roleApplied: "Project VyNexa",
      status: data.transaction_type,
      applicationId: invNo,
      portalLink: data.payment_link || "https://portal.vyntyraconsultancyservices.in/intern",
      template: { subject: sub, html_body: body },
      idempotencyKey: `pay-${data.to_email}-${Date.now()}`,
      senderEmail: data.sender_email,
      senderName: data.sender_name,
      internId: data.intern_id,
      paymentLink: data.payment_link,
      invoiceNumber: invNo,
    });

    // Log transaction email (non-fatal)
    try {
      const admin = getAdminClient();
      await admin.from("automated_emails_log").insert({
        recipient_email: data.to_email,
        recipient_name: data.full_name,
        email_type: data.transaction_type,
        subject: sub,
        status: "sent",
        provider: res?.provider || "resend",
      });
    } catch {}

    return { ok: true, invoiceNumber: invNo, provider: res?.provider || "resend" };
  });

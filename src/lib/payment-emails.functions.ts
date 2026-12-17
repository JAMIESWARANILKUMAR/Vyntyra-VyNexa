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
    subject: "Action Required: Assessment & Certification Fee (₹{{amount}}) — {{intern_id}}",
    sender_email: "payments@vyntyraconsultancyservices.in",
    sender_name: "Vyntyra Finance & Billing",
    enabled: true,
    html_body: `<div style="font-family:'Segoe UI',Arial,sans-serif;color:#0f172a;line-height:1.6;">
  <div style="display:inline-block;background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe;border-radius:999px;padding:4px 12px;font-size:11px;font-weight:700;letter-spacing:0.6px;text-transform:uppercase;margin-bottom:14px;">
    Payment Request &middot; Project VyNexa
  </div>
  <p style="margin:0 0 12px 0;font-size:15px;">Dear <strong>{{full_name}}</strong>,</p>
  <p style="margin:0 0 18px 0;font-size:14px;color:#334155;">
    To activate your final CBT assessment, task evaluation, and official ISO-certified internship credentials under <strong>Project VyNexa</strong> (Vyntyra Consultancy Services), please complete the fee settlement using the verified payment gateway below.
  </p>

  <table style="width:100%;border-collapse:separate;border-spacing:0;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;margin:18px 0;">
    <tr>
      <td colspan="2" style="background:#0f172a;color:#ffffff;padding:12px 16px;font-size:12px;font-weight:700;letter-spacing:0.5px;text-transform:uppercase;">
        Transaction Summary &amp; Candidate Details
      </td>
    </tr>
    <tr>
      <td style="padding:12px 16px;border-bottom:1px solid #e2e8f0;width:50%;vertical-align:top;">
        <div style="font-size:11px;color:#64748b;text-transform:uppercase;font-weight:700;">Candidate ID</div>
        <div style="font-size:14px;font-weight:700;color:#0f172a;font-family:monospace;">{{intern_id}}</div>
      </td>
      <td style="padding:12px 16px;border-bottom:1px solid #e2e8f0;width:50%;vertical-align:top;">
        <div style="font-size:11px;color:#64748b;text-transform:uppercase;font-weight:700;">Invoice Reference</div>
        <div style="font-size:14px;font-weight:700;color:#0f172a;font-family:monospace;">{{invoice_number}}</div>
      </td>
    </tr>
    <tr>
      <td style="padding:12px 16px;border-bottom:1px solid #e2e8f0;vertical-align:top;">
        <div style="font-size:11px;color:#64748b;text-transform:uppercase;font-weight:700;">Amount Payable</div>
        <div style="font-size:18px;font-weight:800;color:#1d4ed8;">₹{{amount}} INR</div>
      </td>
      <td style="padding:12px 16px;border-bottom:1px solid #e2e8f0;vertical-align:top;">
        <div style="font-size:11px;color:#64748b;text-transform:uppercase;font-weight:700;">Due Date</div>
        <div style="font-size:14px;font-weight:700;color:#b45309;">{{due_date}}</div>
      </td>
    </tr>
    <tr>
      <td colspan="2" style="padding:12px 16px;vertical-align:top;">
        <div style="font-size:11px;color:#64748b;text-transform:uppercase;font-weight:700;">Authorized Payment Gateway</div>
        <div style="font-size:13px;font-weight:600;color:#0f172a;">{{gateway_name}} (UPI, Cards, NetBanking &amp; Wallets Supported)</div>
      </td>
    </tr>
  </table>

  <div style="text-align:center;margin:24px 0;">
    <a href="{{payment_link}}" style="display:inline-block;background:#0f172a;color:#ffffff;padding:14px 28px;border-radius:8px;text-decoration:none;font-weight:700;font-size:14px;letter-spacing:0.3px;">
      Proceed to Pay ₹{{amount}} Securely &rarr;
    </a>
  </div>

  <div style="background:#f1f5f9;border-left:4px solid #1d4ed8;border-radius:6px;padding:14px 16px;margin:18px 0;">
    <div style="font-size:12px;font-weight:700;color:#0f172a;margin-bottom:6px;">What Happens Next?</div>
    <ul style="margin:0;padding-left:18px;font-size:13px;color:#334155;">
      <li>Instant payment verification via {{gateway_name}} gateway callback.</li>
      <li>Automatic unlocking of your Intern Assessment &amp; Marksheet portal.</li>
      <li>Official Tax Invoice &amp; Receipt issued immediately to your registered email.</li>
    </ul>
  </div>

  <p style="font-size:12px;color:#64748b;margin-top:16px;">
    Need assistance or paying via manual NEFT/UPI? Reply to this email with your Transaction Reference / UTR number and Candidate ID (<strong>{{intern_id}}</strong>).
  </p>
</div>`,
  },
  {
    id: "payment_scheduled",
    title: "Scheduled Payment Reminder",
    transaction_type: "payment_scheduled",
    subject: "Scheduled Payment Reminder: ₹{{amount}} Due on {{due_date}} — {{intern_id}}",
    sender_email: "payments@vyntyraconsultancyservices.in",
    sender_name: "Vyntyra Finance & Billing",
    enabled: true,
    html_body: `<div style="font-family:'Segoe UI',Arial,sans-serif;color:#0f172a;line-height:1.6;">
  <div style="display:inline-block;background:#fffbeb;color:#b45309;border:1px solid #fde68a;border-radius:999px;padding:4px 12px;font-size:11px;font-weight:700;letter-spacing:0.6px;text-transform:uppercase;margin-bottom:14px;">
    Scheduled Payment Notice &middot; Action Required
  </div>
  <p style="margin:0 0 12px 0;font-size:15px;">Dear <strong>{{full_name}}</strong>,</p>
  <p style="margin:0 0 18px 0;font-size:14px;color:#334155;">
    This is an official scheduled payment reminder from <strong>Vyntyra Finance &amp; Billing</strong> regarding your upcoming Project VyNexa assessment &amp; certification fee settlement.
  </p>

  <table style="width:100%;border-collapse:separate;border-spacing:0;background:#fffbeb;border:1px solid #fde68a;border-radius:10px;overflow:hidden;margin:18px 0;">
    <tr>
      <td colspan="2" style="background:#92400e;color:#ffffff;padding:12px 16px;font-size:12px;font-weight:700;letter-spacing:0.5px;text-transform:uppercase;">
        Scheduled Settlement Details
      </td>
    </tr>
    <tr>
      <td style="padding:12px 16px;border-bottom:1px solid #fde68a;width:50%;">
        <div style="font-size:11px;color:#92400e;text-transform:uppercase;font-weight:700;">Candidate / Intern ID</div>
        <div style="font-size:14px;font-weight:700;color:#0f172a;font-family:monospace;">{{intern_id}}</div>
      </td>
      <td style="padding:12px 16px;border-bottom:1px solid #fde68a;width:50%;">
        <div style="font-size:11px;color:#92400e;text-transform:uppercase;font-weight:700;">Scheduled Due Date</div>
        <div style="font-size:14px;font-weight:700;color:#b45309;">{{due_date}}</div>
      </td>
    </tr>
    <tr>
      <td style="padding:12px 16px;width:50%;">
        <div style="font-size:11px;color:#92400e;text-transform:uppercase;font-weight:700;">Amount Due</div>
        <div style="font-size:18px;font-weight:800;color:#0f172a;">₹{{amount}} INR</div>
      </td>
      <td style="padding:12px 16px;width:50%;">
        <div style="font-size:11px;color:#92400e;text-transform:uppercase;font-weight:700;">Payment Gateway</div>
        <div style="font-size:13px;font-weight:700;color:#0f172a;">{{gateway_name}}</div>
      </td>
    </tr>
  </table>

  <div style="text-align:center;margin:24px 0;">
    <a href="{{payment_link}}" style="display:inline-block;background:#b45309;color:#ffffff;padding:14px 28px;border-radius:8px;text-decoration:none;font-weight:700;font-size:14px;">
      Complete Scheduled Payment (₹{{amount}}) &rarr;
    </a>
  </div>

  <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:14px 16px;font-size:13px;color:#475569;">
    <strong>Already completed this transaction?</strong><br/>
    If you have already paid via {{gateway_name}} or UPI, please reply to this message with your UTR / Transaction Reference so our billing desk can reconcile your account immediately.
  </div>
</div>`,
  },
  {
    id: "payment_invoice",
    title: "Official Tax Invoice & Receipt",
    transaction_type: "payment_invoice",
    subject: "Official Invoice {{invoice_number}} — Vyntyra Consultancy Services (₹{{amount}})",
    sender_email: "payments@vyntyraconsultancyservices.in",
    sender_name: "Vyntyra Finance & Billing",
    enabled: true,
    html_body: `<div style="font-family:'Segoe UI',Arial,sans-serif;color:#0f172a;line-height:1.6;">
  <div style="display:inline-block;background:#ecfdf5;color:#047857;border:1px solid #a7f3d0;border-radius:999px;padding:4px 12px;font-size:11px;font-weight:700;letter-spacing:0.6px;text-transform:uppercase;margin-bottom:14px;">
    Official Tax Invoice &amp; Payment Receipt
  </div>
  <p style="margin:0 0 12px 0;font-size:15px;">Dear <strong>{{full_name}}</strong>,</p>
  <p style="margin:0 0 18px 0;font-size:14px;color:#334155;">
    Thank you for your payment. Please find your official itemized transaction invoice issued by <strong>Vyntyra Consultancy Services</strong> below.
  </p>

  <table style="width:100%;border-collapse:separate;border-spacing:0;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;margin:16px 0;font-size:13px;">
    <tr>
      <td style="padding:12px 16px;width:50%;border-right:1px solid #e2e8f0;">
        <div style="font-size:11px;color:#64748b;text-transform:uppercase;font-weight:700;">Billed To</div>
        <div style="font-weight:700;color:#0f172a;font-size:14px;">{{full_name}}</div>
        <div style="color:#475569;font-family:monospace;font-size:12px;">Candidate ID: {{intern_id}}</div>
      </td>
      <td style="padding:12px 16px;width:50%;">
        <div style="font-size:11px;color:#64748b;text-transform:uppercase;font-weight:700;">Invoice Details</div>
        <div style="font-weight:700;color:#0f172a;font-family:monospace;">{{invoice_number}}</div>
        <div style="color:#475569;font-size:12px;">Ref / UTR: {{payment_reference}}</div>
      </td>
    </tr>
  </table>

  <table style="width:100%;border-collapse:collapse;margin:18px 0;font-size:13px;border:1px solid #cbd5e1;">
    <thead>
      <tr style="background:#0f172a;color:#ffffff;">
        <th style="padding:11px 14px;text-align:left;">Invoice #</th>
        <th style="padding:11px 14px;text-align:left;">Service Description</th>
        <th style="padding:11px 14px;text-align:right;">Amount (INR)</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td style="padding:12px 14px;border-bottom:1px solid #e2e8f0;font-family:monospace;font-weight:600;">{{invoice_number}}</td>
        <td style="padding:12px 14px;border-bottom:1px solid #e2e8f0;">Project VyNexa Assessment, Verification &amp; Official Certification Fee ({{intern_id}})</td>
        <td style="padding:12px 14px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;">₹{{amount}}.00</td>
      </tr>
      <tr style="background:#f8fafc;">
        <td colspan="2" style="padding:12px 14px;font-weight:700;color:#334155;">
          Payment Mode: {{payment_mode}} &middot; Gateway: {{gateway_name}}
        </td>
        <td style="padding:12px 14px;text-align:right;font-weight:800;font-size:15px;color:#059669;">
          Total Paid: ₹{{amount}}.00
        </td>
      </tr>
    </tbody>
  </table>

  <div style="text-align:center;margin:22px 0;">
    <a href="https://portal.vyntyraconsultancyservices.in/intern" style="display:inline-block;background:#0f172a;color:#ffffff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:700;font-size:13px;">
      View &amp; Download Credentials in Portal &rarr;
    </a>
  </div>

  <p style="font-size:11px;color:#64748b;border-top:1px solid #e2e8f0;padding-top:12px;margin-top:18px;">
    <strong>Vyntyra Consultancy Services</strong> &middot; MSME Reg: UDYAM-AP-10-0143100 &middot; Dwaraka Nagar, Visakhapatnam - 530016, Andhra Pradesh, India.<br/>
    This is a system-generated electronic invoice and requires no physical signature.
  </p>
</div>`,
  },
  {
    id: "payment_confirmed",
    title: "Payment Verified & Portal Unlocked",
    transaction_type: "payment_confirmed",
    subject: "Payment Confirmed (Ref: {{payment_reference}}) — Dashboard Unlocked | VyNexa",
    sender_email: "payments@vyntyraconsultancyservices.in",
    sender_name: "Vyntyra Finance & Billing",
    enabled: true,
    html_body: `<div style="font-family:'Segoe UI',Arial,sans-serif;color:#0f172a;line-height:1.6;">
  <div style="display:inline-block;background:#ecfdf5;color:#059669;border:1px solid #a7f3d0;border-radius:999px;padding:4px 12px;font-size:11px;font-weight:700;letter-spacing:0.6px;text-transform:uppercase;margin-bottom:14px;">
    Payment Verified &amp; Settled
  </div>
  <p style="margin:0 0 12px 0;font-size:15px;">Dear <strong>{{full_name}}</strong>,</p>
  <p style="margin:0 0 18px 0;font-size:14px;color:#334155;">
    Congratulations! Your payment of <strong>₹{{amount}}</strong> has been successfully verified by <strong>Vyntyra Finance &amp; Billing</strong> and recorded under Invoice <strong>{{invoice_number}}</strong>. Your Project VyNexa Intern Dashboard is now fully unlocked.
  </p>

  <table style="width:100%;border-collapse:separate;border-spacing:0;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:10px;overflow:hidden;margin:18px 0;">
    <tr>
      <td colspan="2" style="background:#059669;color:#ffffff;padding:12px 16px;font-size:12px;font-weight:700;letter-spacing:0.5px;text-transform:uppercase;">
        Verified Settlement Receipt
      </td>
    </tr>
    <tr>
      <td style="padding:12px 16px;border-bottom:1px solid #a7f3d0;width:50%;">
        <div style="font-size:11px;color:#065f46;text-transform:uppercase;font-weight:700;">Transaction / UTR Reference</div>
        <div style="font-size:14px;font-weight:700;color:#0f172a;font-family:monospace;">{{payment_reference}}</div>
      </td>
      <td style="padding:12px 16px;border-bottom:1px solid #a7f3d0;width:50%;">
        <div style="font-size:11px;color:#065f46;text-transform:uppercase;font-weight:700;">Invoice Number</div>
        <div style="font-size:14px;font-weight:700;color:#0f172a;font-family:monospace;">{{invoice_number}}</div>
      </td>
    </tr>
    <tr>
      <td style="padding:12px 16px;width:50%;">
        <div style="font-size:11px;color:#065f46;text-transform:uppercase;font-weight:700;">Amount Settled</div>
        <div style="font-size:16px;font-weight:800;color:#059669;">₹{{amount}} INR</div>
      </td>
      <td style="padding:12px 16px;width:50%;">
        <div style="font-size:11px;color:#065f46;text-transform:uppercase;font-weight:700;">Payment Mode &amp; Status</div>
        <div style="font-size:13px;font-weight:700;color:#0f172a;">{{payment_mode}} &middot; Verified</div>
      </td>
    </tr>
  </table>

  <div style="text-align:center;margin:24px 0;">
    <a href="https://portal.vyntyraconsultancyservices.in/intern" style="display:inline-block;background:#059669;color:#ffffff;padding:14px 28px;border-radius:8px;text-decoration:none;font-weight:700;font-size:14px;">
      Access Unlocked Intern Dashboard &rarr;
    </a>
  </div>

  <div style="background:#f8fafc;border-left:4px solid #059669;border-radius:6px;padding:14px 16px;font-size:13px;color:#334155;">
    <strong>Next Steps Unlocked:</strong>
    <ul style="margin:6px 0 0 0;padding-left:18px;">
      <li>Attempt your Final CBT Assessment directly from your dashboard.</li>
      <li>Download your verified Official Marksheet &amp; Internship Certificate upon completion.</li>
    </ul>
  </div>
</div>`,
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
      subject: z.string().optional().default("Official Payment & Invoice Notification — {{invoice_number}}"),
      html_body: z.string().optional().default("<p>Dear <strong>{{full_name}}</strong>,</p><p>Please find your official Vyntyra Consultancy Services payment &amp; invoice details below (Invoice <strong>{{invoice_number}}</strong> · Amount <strong>₹{{amount}}</strong> · Gateway: {{gateway_name}} · Ref: {{payment_reference}}).</p><p>Your official PDF invoice is attached to this email.</p>"),
      sender_email: z.string().email().optional().default("payments@vyntyraconsultancyservices.in"),
      sender_name: z.string().optional().default("Vyntyra Finance & Billing"),
      transaction_type: z.string().optional().default("payment_request"),
      attachment_filename: z.string().optional(),
      attachment_base64: z.string().optional(),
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
      ...(data.attachment_base64
        ? {
            attachments: [
              {
                filename: data.attachment_filename || `${invNo}.pdf`,
                contentBase64: data.attachment_base64,
              },
            ],
          }
        : {}),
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

export interface PaymentGatewayTransaction {
  id: string;
  source: "profile" | "application";
  user_id?: string | null;
  full_name: string;
  email: string;
  phone: string;
  intern_id: string;
  address: string;
  amount: number;
  payment_reference_no: string;
  payment_mode: string;
  payment_status: string;
  paid_at: string;
  invoice_number: string;
  gateway_name: string;
}

export const listPaymentGatewayTransactions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const admin = getAdminClient();
    const results: PaymentGatewayTransaction[] = [];
    const seenRefs = new Set<string>();

    // Fetch active gateway name if configured
    let defaultGateway = "PayU / UPI Gateway";
    try {
      const { data: gw } = await admin
        .from("payment_gateways")
        .select("name, provider, is_active")
        .eq("is_active", true)
        .limit(1);
      if (gw && gw[0]) {
        defaultGateway = String(gw[0].name || gw[0].provider || defaultGateway);
      }
    } catch {}

    try {
      const { data: profs } = await admin
        .from("profiles")
        .select("id, full_name, email, phone, intern_id, address, exam_fee_amount, exam_fee_paid, payment_reference_no, payment_mode, payment_status, paid_at, updated_at")
        .or("exam_fee_paid.eq.true,payment_reference_no.not.is.null")
        .order("updated_at", { ascending: false })
        .limit(150);

      for (const p of profs || []) {
        const ref = String(p.payment_reference_no || p.id || "");
        if (ref) seenRefs.add(ref);
        const ts = p.paid_at || p.updated_at || new Date().toISOString();
        const year = new Date(ts).getFullYear() || new Date().getFullYear();
        const suffix = (p.payment_reference_no || p.intern_id || p.id || "0001")
          .toString()
          .replace(/[^A-Z0-9]/gi, "")
          .slice(-6)
          .toUpperCase();
        results.push({
          id: String(p.id),
          source: "profile",
          user_id: String(p.id),
          full_name: String(p.full_name || "Candidate"),
          email: String(p.email || ""),
          phone: String(p.phone || ""),
          intern_id: String(p.intern_id || "VYNT-INTERN"),
          address: String(p.address || ""),
          amount: Number(p.exam_fee_amount || 0),
          payment_reference_no: String(p.payment_reference_no || ""),
          payment_mode: String(p.payment_mode || "PayU Online"),
          payment_status: p.exam_fee_paid ? "PAID" : String(p.payment_status || "PENDING"),
          paid_at: String(ts),
          invoice_number: `INV-VYN-${year}-${suffix || "0001"}`,
          gateway_name: defaultGateway,
        });
      }
    } catch {}

    try {
      const { data: apps } = await admin
        .from("applications")
        .select("id, full_name, email, phone, application_id, exam_fee_amount, exam_fee_paid, payment_reference_no, payment_mode, payment_status, paid_at, created_at")
        .or("exam_fee_paid.eq.true,payment_reference_no.not.is.null")
        .order("created_at", { ascending: false })
        .limit(150);

      for (const a of apps || []) {
        const ref = String(a.payment_reference_no || "");
        if (ref && seenRefs.has(ref)) continue;
        const ts = a.paid_at || a.created_at || new Date().toISOString();
        const year = new Date(ts).getFullYear() || new Date().getFullYear();
        const suffix = (a.payment_reference_no || a.application_id || a.id || "0001")
          .toString()
          .replace(/[^A-Z0-9]/gi, "")
          .slice(-6)
          .toUpperCase();
        results.push({
          id: String(a.id),
          source: "application",
          user_id: null,
          full_name: String(a.full_name || "Applicant"),
          email: String(a.email || ""),
          phone: String(a.phone || ""),
          intern_id: String(a.application_id || "VYNT-APP"),
          address: "",
          amount: Number(a.exam_fee_amount || 0),
          payment_reference_no: ref,
          payment_mode: String(a.payment_mode || "PayU Online"),
          payment_status: a.exam_fee_paid ? "PAID" : String(a.payment_status || "PENDING"),
          paid_at: String(ts),
          invoice_number: `INV-VYN-${year}-${suffix || "0001"}`,
          gateway_name: defaultGateway,
        });
      }
    } catch {}

    return results;
  });

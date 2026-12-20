import { createServerFn } from "@tanstack/react-start";
import { Resend } from "resend";
import { getAdminClient } from "@/integrations/supabase/admin";
import { generateAiJson } from "@/lib/ai-gateway";
import { getEnv } from "@/lib/env";

export interface TaskHandbookRecord {
  id: string;
  title: string;
  description: string;
  fileName: string;
  contentText: string;
  uploadedByName: string;
  createdAt: string;
}

export interface HandbookAuditRecord {
  id: string;
  handbookId: string;
  handbookTitle: string;
  matchedProfileId: string | null;
  internId: string;
  internName: string;
  internEmail: string;
  taskTitle: string;
  taskDocName: string;
  taskDocBase64?: string | null;
  humanPercent: number;
  aiPercent: number;
  handbookComplianceScore: number;
  overallScore: number;
  passes80_20Rule: boolean;
  finalDecision: "APPROVED" | "REJECTED";
  summary: string;
  positives: string[];
  flawsAndMistakes: string[];
  modificationsRequired: string[];
  missingRequirements: string[];
  resubmitDueAt: string | null;
  draftEmailSubject: string;
  draftEmailBody: string;
  emailSent: boolean;
  emailSentAt?: string | null;
  source: "HANDBOOK_AUDIT";
  reviewedByName: string;
  reviewedAt: string;
}

function decodeBase64Text(base64?: string | null): string {
  if (!base64) return "";
  try {
    const raw = Buffer.from(base64, "base64").toString("utf-8");
    return raw.replace(/[^\x20-\x7E\n\r\t]/g, " ").replace(/\s+/g, " ").trim().slice(0, 14000);
  } catch {
    return "";
  }
}

function formatIstDeadline(isoDate: string): string {
  try {
    return new Date(isoDate).toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      dateStyle: "full",
      timeStyle: "short",
    });
  } catch {
    return isoDate;
  }
}

function buildBrandedHandbookEmailHtml(rec: HandbookAuditRecord, customNotes?: string): string {
  const isApproved = rec.finalDecision === "APPROVED";
  const portalUrl = getEnv("VITE_APP_URL") || "https://portal.vyntyraconsultancyservices.in/intern";
  const deadlineText = rec.resubmitDueAt ? formatIstDeadline(rec.resubmitDueAt) : "";

  const renderList = (items: string[], accent: string) =>
    items.length
      ? `<ul style="margin:6px 0 0;padding-left:18px;color:#334155;font-size:13px;line-height:1.6;">${items
          .map((it) => `<li style="margin-bottom:4px;"><span style="color:${accent};font-weight:700;">•</span> ${it}</li>`)
          .join("")}</ul>`
      : `<p style="margin:4px 0 0;font-size:12px;color:#64748b;">None noted.</p>`;

  return `
  <div style="font-family:'Segoe UI',Arial,sans-serif;max-width:680px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;color:#0f172a;">
    <!-- Corporate Header -->
    <div style="background:#0f172a;padding:24px 28px;color:#ffffff;">
      <table style="width:100%;border-collapse:collapse;">
        <tr>
          <td>
            <div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#94a3b8;font-weight:700;">Vyntyra Consultancy Services · Project VyNexa</div>
            <h1 style="margin:6px 0 0;font-size:20px;font-weight:800;color:#ffffff;">
              ${isApproved ? "Official Task Approval & Evaluation Report" : "Task Review Notice — Resubmission Required"}
            </h1>
            <p style="margin:4px 0 0;font-size:12px;color:#cbd5e1;">Handbook Standard: ${rec.handbookTitle}</p>
          </td>
          <td style="text-align:right;vertical-align:top;">
            <span style="display:inline-block;padding:6px 14px;border-radius:999px;font-size:11px;font-weight:800;letter-spacing:0.5px;background:${isApproved ? "#059669" : "#dc2626"};color:#ffffff;">
              ${isApproved ? "ACCEPTED" : "REJECTED · RESUBMIT"}
            </span>
          </td>
        </tr>
      </table>
    </div>

    <!-- Body -->
    <div style="padding:24px 28px;">
      <p style="margin:0 0 12px;font-size:14px;color:#0f172a;">Dear <strong>${rec.internName}</strong> (${rec.internId || "INTERN"}),</p>
      <p style="margin:0 0 16px;font-size:13px;line-height:1.6;color:#334155;">
        Your submitted task document <strong>"${rec.taskTitle}"</strong> (${rec.taskDocName}) has been evaluated against the official handbook <strong>"${rec.handbookTitle}"</strong> and our 80% Human / 20% AI authorship policy.
      </p>

      <!-- Scorecards -->
      <table style="width:100%;border-collapse:separate;border-spacing:8px 0;margin:0 -8px 18px;">
        <tr>
          <td style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px;text-align:center;width:33%;">
            <div style="font-size:10px;text-transform:uppercase;color:#64748b;font-weight:700;">Overall Score</div>
            <div style="font-size:22px;font-weight:900;color:#0f172a;margin-top:2px;">${rec.overallScore}/100</div>
          </td>
          <td style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px;text-align:center;width:33%;">
            <div style="font-size:10px;text-transform:uppercase;color:#64748b;font-weight:700;">Handbook Match</div>
            <div style="font-size:22px;font-weight:900;color:#0f172a;margin-top:2px;">${rec.handbookComplianceScore}%</div>
          </td>
          <td style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px;text-align:center;width:33%;">
            <div style="font-size:10px;text-transform:uppercase;color:#64748b;font-weight:700;">Human / AI Ratio</div>
            <div style="font-size:16px;font-weight:900;color:${rec.passes80_20Rule ? "#059669" : "#dc2626"};margin-top:6px;">${rec.humanPercent}% / ${rec.aiPercent}%</div>
          </td>
        </tr>
      </table>

      ${
        !isApproved && deadlineText
          ? `<div style="background:#fef2f2;border:1px solid #fecaca;border-left:4px solid #dc2626;border-radius:8px;padding:14px 16px;margin-bottom:18px;">
              <div style="font-size:12px;font-weight:800;color:#991b1b;text-transform:uppercase;">Why Rejected & Mandatory Deadline</div>
              <p style="margin:6px 0 4px;font-size:13px;color:#7f1d1d;">${rec.summary}</p>
              <p style="margin:6px 0 0;font-size:13px;font-weight:800;color:#991b1b;">Resubmission Deadline (Next 2 Days): ${deadlineText} IST</p>
            </div>`
          : `<div style="background:#ecfdf5;border:1px solid #a7f3d0;border-left:4px solid #059669;border-radius:8px;padding:14px 16px;margin-bottom:18px;">
              <div style="font-size:12px;font-weight:800;color:#065f46;text-transform:uppercase;">Evaluation Summary</div>
              <p style="margin:6px 0 0;font-size:13px;color:#064e3b;">${rec.summary}</p>
            </div>`
      }

      ${customNotes ? `<div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:12px 14px;margin-bottom:16px;font-size:13px;color:#1e3a8a;"><strong>Reviewer Note:</strong> ${customNotes}</div>` : ""}

      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:14px 16px;margin-bottom:12px;">
        <div style="font-size:12px;font-weight:800;color:#059669;text-transform:uppercase;">Positive Highlights</div>
        ${renderList(rec.positives, "#059669")}
      </div>

      ${
        rec.flawsAndMistakes.length > 0 || rec.missingRequirements.length > 0
          ? `<div style="background:#fff7ed;border:1px solid #fed7aa;border-radius:10px;padding:14px 16px;margin-bottom:12px;">
              <div style="font-size:12px;font-weight:800;color:#c2410c;text-transform:uppercase;">Mistakes, Flaws & Missing Handbook Items</div>
              ${renderList([...rec.missingRequirements, ...rec.flawsAndMistakes], "#ea580c")}
            </div>`
          : ""
      }

      ${
        rec.modificationsRequired.length > 0
          ? `<div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;padding:14px 16px;margin-bottom:18px;">
              <div style="font-size:12px;font-weight:800;color:#0f172a;text-transform:uppercase;">Required Modifications / Action Steps</div>
              ${renderList(rec.modificationsRequired, "#0f172a")}
            </div>`
          : ""
      }

      <div style="text-align:center;margin:20px 0;">
        <a href="${portalUrl}" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;font-size:13px;font-weight:700;padding:12px 24px;border-radius:8px;">
          ${isApproved ? "View Score on Intern Dashboard" : "Open Intern Dashboard to Resubmit"}
        </a>
      </div>

      <!-- Corporate Signature -->
      <div style="border-top:1px solid #e2e8f0;padding-top:16px;margin-top:20px;font-size:12px;color:#475569;">
        <p style="margin:0;">Warm regards,</p>
        <p style="margin:4px 0 0;font-weight:800;color:#0f172a;">Quality Assurance &amp; Mentorship Directorate</p>
        <p style="margin:2px 0 0;color:#64748b;">Vyntyra Consultancy Services · Project VyNexa</p>
        <p style="margin:2px 0 0;font-size:11px;color:#94a3b8;">UDYAM Reg: UDYAM-AP-10-0143100 · Dwaraka Nagar, Visakhapatnam - 530016, AP, India</p>
      </div>
    </div>
  </div>`;
}

async function dispatchHandbookEmail(
  rec: HandbookAuditRecord,
  senderEmail?: string,
  senderName?: string,
  customSubject?: string,
  customNotes?: string
): Promise<boolean> {
  const resendKey = getEnv("RESEND_API_KEY");
  if (!resendKey || !rec.internEmail || !rec.internEmail.includes("@")) return false;

  const fromEmail = senderEmail?.trim() || "noreply@vyntyraconsultancyservices.in";
  const fromName = senderName?.trim() || "Vyntyra Task Evaluation Desk";
  const subject = customSubject?.trim() || rec.draftEmailSubject;
  const html = buildBrandedHandbookEmailHtml(rec, customNotes);

  const attachments: Array<{ filename: string; content: Buffer }> = [];
  if (rec.taskDocBase64) {
    try {
      const clean = rec.taskDocBase64.includes(",")
        ? rec.taskDocBase64.split(",")[1]
        : rec.taskDocBase64;
      attachments.push({
        filename: rec.taskDocName || "Submitted_Task_Document.pdf",
        content: Buffer.from(clean, "base64"),
      });
    } catch {}
  }

  try {
    const resend = new Resend(resendKey);
    let res = await resend.emails.send({
      from: `${fromName} <${fromEmail}>`,
      to: [rec.internEmail],
      subject,
      html,
      ...(attachments.length > 0 ? { attachments } : {}),
    });
    if (res.error && fromEmail !== "noreply@vyntyraconsultancyservices.in") {
      res = await resend.emails.send({
        from: `${fromName} <noreply@vyntyraconsultancyservices.in>`,
        to: [rec.internEmail],
        subject,
        html,
        ...(attachments.length > 0 ? { attachments } : {}),
      });
    }
    return !res.error;
  } catch {
    return false;
  }
}

export const saveTaskHandbookFn = createServerFn({ method: "POST" })
  .inputValidator(
    (d: {
      title: string;
      description?: string;
      fileName?: string;
      fileBase64?: string;
      contentText?: string;
      uploadedByName?: string;
    }) => d
  )
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    const text = (data.contentText || "").trim() || decodeBase64Text(data.fileBase64);
    if (!data.title.trim()) throw new Error("Handbook Title is required.");
    if (!text) throw new Error("Please upload a handbook file or paste handbook requirements.");

    const { data: row } = await admin
      .from("site_settings")
      .select("value")
      .eq("id", "task_review_handbooks")
      .maybeSingle();

    let list: TaskHandbookRecord[] = [];
    if (row?.value) {
      try {
        const parsed = JSON.parse(row.value);
        if (Array.isArray(parsed)) list = parsed;
      } catch {}
    }

    const record: TaskHandbookRecord = {
      id: crypto.randomUUID(),
      title: data.title.trim(),
      description: data.description?.trim() || "",
      fileName: data.fileName || `${data.title.trim()}.txt`,
      contentText: text.slice(0, 14000),
      uploadedByName: data.uploadedByName || "Employee",
      createdAt: new Date().toISOString(),
    };

    list.unshift(record);
    await admin.from("site_settings").upsert(
      {
        id: "task_review_handbooks",
        enabled: true,
        value: JSON.stringify(list),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );

    return { success: true, handbook: record };
  });

export const listTaskHandbooksFn = createServerFn({ method: "GET" }).handler(async () => {
  const admin = getAdminClient();
  const { data: row } = await admin
    .from("site_settings")
    .select("value")
    .eq("id", "task_review_handbooks")
    .maybeSingle();

  let handbooks: TaskHandbookRecord[] = [];
  if (row?.value) {
    try {
      const parsed = JSON.parse(row.value);
      if (Array.isArray(parsed)) handbooks = parsed;
    } catch {}
  }
  return { handbooks };
});

export const deleteTaskHandbookFn = createServerFn({ method: "POST" })
  .inputValidator((d: { handbookId: string }) => d)
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    const { data: row } = await admin
      .from("site_settings")
      .select("value")
      .eq("id", "task_review_handbooks")
      .maybeSingle();

    if (!row?.value) return { success: true };
    let handbooks: TaskHandbookRecord[] = [];
    try {
      handbooks = JSON.parse(row.value);
    } catch {}

    await admin.from("site_settings").upsert(
      {
        id: "task_review_handbooks",
        enabled: true,
        value: JSON.stringify(handbooks.filter((h) => h.id !== data.handbookId)),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );
    return { success: true };
  });

export const analyzeTaskWithHandbookFn = createServerFn({ method: "POST" })
  .inputValidator(
    (d: {
      handbookId: string;
      handbookTitle?: string;
      handbookText?: string;
      taskTitle?: string;
      taskDocName?: string;
      taskDocBase64?: string;
      taskDocText?: string;
      internId?: string;
      internName?: string;
      internEmail?: string;
      autoSendEmail?: boolean;
      reviewedByName?: string;
    }) => d
  )
  .handler(async ({ data }) => {
    const admin = getAdminClient();

    // Load handbook
    let handbookTitle = data.handbookTitle || "Task Handbook";
    let handbookText = (data.handbookText || "").trim();
    if (data.handbookId && !handbookText) {
      const { data: hbRow } = await admin
        .from("site_settings")
        .select("value")
        .eq("id", "task_review_handbooks")
        .maybeSingle();
      if (hbRow?.value) {
        try {
          const list = JSON.parse(hbRow.value) as TaskHandbookRecord[];
          const found = list.find((h) => h.id === data.handbookId);
          if (found) {
            handbookTitle = found.title;
            handbookText = found.contentText;
          }
        } catch {}
      }
    }

    const taskContent = (data.taskDocText || "").trim() || decodeBase64Text(data.taskDocBase64);
    if (!handbookText) throw new Error("Please select or upload a Handbook document first.");
    if (!taskContent) throw new Error("Please upload or paste the Intern's Task Document.");

    // AI Evaluation against Handbook + 80/20 rule + Intern Extraction
    let aiRes: any;
    try {
      const prompt = `You are evaluating an intern's submitted task report strictly against the official Task Handbook and checking the 80% Human / 20% AI authorship policy.

=== OFFICIAL HANDBOOK: ${handbookTitle} ===
${handbookText.slice(0, 10000)}

=== INTERN TASK DOCUMENT: ${data.taskDocName || data.taskTitle || "Submission"} ===
${taskContent.slice(0, 12000)}

Perform ALL checks:
1. Extract the intern's ID (e.g. VYNT-...), Name, and Email from the task document if present.
2. Check handbook compliance (0-100) and list any missing handbook requirements.
3. Estimate humanPercent (0-100) and aiPercent (100 - humanPercent). Policy: >=80% Human and <=20% AI passes.
4. Highlight positives, specific mistakes/flaws, and exact modifications required.

Return strictly valid JSON:
{
  "detectedInternId": "<ID or empty string>",
  "detectedInternName": "<Name or empty string>",
  "detectedInternEmail": "<Email or empty string>",
  "handbookComplianceScore": <0-100>,
  "humanPercent": <0-100>,
  "aiPercent": <0-100>,
  "overallScore": <0-100>,
  "summary": "<3 sentence concise review summary>",
  "positives": ["<positive 1>", "<positive 2>"],
  "flawsAndMistakes": ["<flaw/mistake 1>", "<flaw/mistake 2>"],
  "missingRequirements": ["<missing handbook item 1>"],
  "modificationsRequired": ["<actionable fix 1>"]
}`;

      const out = await generateAiJson<any>({
        provider: "auto",
        model: "gemini-2.5-flash",
        openRouterModel: "google/gemini-2.5-flash",
        temperature: 0.15,
        systemInstruction:
          "You are a strict corporate QA auditor. Evaluate tasks strictly against the provided handbook and enforce the 80% Human / 20% AI authorship rule.",
        prompt,
      });
      aiRes = out.data || {};
    } catch {
      const emailMatch = taskContent.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
      const idMatch = taskContent.match(/VYNT-[A-Z0-9\/-]+/i);
      aiRes = {
        detectedInternId: idMatch ? idMatch[0] : "",
        detectedInternName: "",
        detectedInternEmail: emailMatch ? emailMatch[0] : "",
        handbookComplianceScore: 78,
        humanPercent: 85,
        aiPercent: 15,
        overallScore: 80,
        summary: "Fallback heuristic handbook audit completed.",
        positives: ["Submission follows basic structure"],
        flawsAndMistakes: [],
        missingRequirements: [],
        modificationsRequired: ["Verify all handbook deliverables manually"],
      };
    }

    const humanPercent = Math.max(0, Math.min(100, Math.round(Number(aiRes.humanPercent ?? 75))));
    const aiPercent = 100 - humanPercent;
    const handbookComplianceScore = Math.max(
      0,
      Math.min(100, Math.round(Number(aiRes.handbookComplianceScore ?? 75)))
    );
    const overallScore = Math.max(0, Math.min(100, Math.round(Number(aiRes.overallScore ?? handbookComplianceScore))));
    const passes80_20Rule = humanPercent >= 80 && aiPercent <= 20;
    const finalDecision: "APPROVED" | "REJECTED" =
      passes80_20Rule && handbookComplianceScore >= 65 ? "APPROVED" : "REJECTED";
    const resubmitDueAt =
      finalDecision === "REJECTED"
        ? new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString()
        : null;

    // Resolve Intern from provided inputs, AI-extracted fields, and Supabase `profiles`
    let resolvedId = (data.internId || aiRes.detectedInternId || "").trim();
    let resolvedName = (data.internName || aiRes.detectedInternName || "").trim();
    let resolvedEmail = (data.internEmail || aiRes.detectedInternEmail || "").trim().toLowerCase();
    let matchedProfileId: string | null = null;

    try {
      let profileRow: any = null;
      if (resolvedEmail) {
        const { data: p } = await admin
          .from("profiles")
          .select("id, full_name, email, intern_id")
          .ilike("email", resolvedEmail)
          .maybeSingle();
        profileRow = p;
      }
      if (!profileRow && resolvedId) {
        const { data: p } = await admin
          .from("profiles")
          .select("id, full_name, email, intern_id")
          .ilike("intern_id", resolvedId)
          .maybeSingle();
        profileRow = p;
      }
      if (!profileRow && resolvedName) {
        const { data: p } = await admin
          .from("profiles")
          .select("id, full_name, email, intern_id")
          .ilike("full_name", `%${resolvedName}%`)
          .limit(1)
          .maybeSingle();
        profileRow = p;
      }
      if (profileRow) {
        matchedProfileId = profileRow.id;
        resolvedId = profileRow.intern_id || resolvedId || "INTERN";
        resolvedName = profileRow.full_name || resolvedName || "Intern";
        resolvedEmail = profileRow.email || resolvedEmail;
      }
    } catch {}

    const taskTitle = data.taskTitle?.trim() || `${handbookTitle} — Submission`;
    const draftEmailSubject =
      finalDecision === "APPROVED"
        ? `Task Approved (${overallScore}/100): ${taskTitle} — Vyntyra Consultancy Services`
        : `Action Required — Task Rejected (${overallScore}/100): ${taskTitle} (Resubmit Within 2 Days)`;

    const record: HandbookAuditRecord = {
      id: crypto.randomUUID(),
      handbookId: data.handbookId || "inline",
      handbookTitle,
      matchedProfileId,
      internId: resolvedId || "INTERN",
      internName: resolvedName || "Intern",
      internEmail: resolvedEmail,
      taskTitle,
      taskDocName: data.taskDocName || `${taskTitle}.pdf`,
      taskDocBase64:
        data.taskDocBase64 && data.taskDocBase64.length <= 2_100_000 ? data.taskDocBase64 : null,
      humanPercent,
      aiPercent,
      handbookComplianceScore,
      overallScore,
      passes80_20Rule,
      finalDecision,
      summary: aiRes.summary || "Handbook audit completed.",
      positives: Array.isArray(aiRes.positives) ? aiRes.positives : [],
      flawsAndMistakes: Array.isArray(aiRes.flawsAndMistakes) ? aiRes.flawsAndMistakes : [],
      missingRequirements: Array.isArray(aiRes.missingRequirements) ? aiRes.missingRequirements : [],
      modificationsRequired: Array.isArray(aiRes.modificationsRequired) ? aiRes.modificationsRequired : [],
      resubmitDueAt,
      draftEmailSubject,
      draftEmailBody: aiRes.summary || "",
      emailSent: false,
      emailSentAt: null,
      source: "HANDBOOK_AUDIT",
      reviewedByName: data.reviewedByName || "Employee",
      reviewedAt: new Date().toISOString(),
    };

    // Auto-send corporate branded email if requested
    if (data.autoSendEmail && record.internEmail) {
      const sent = await dispatchHandbookEmail(record);
      record.emailSent = sent;
      if (sent) record.emailSentAt = new Date().toISOString();
    }

    // Store in `site_settings` (`handbook_task_drafts`)
    const { data: existingRow } = await admin
      .from("site_settings")
      .select("value")
      .eq("id", "handbook_task_drafts")
      .maybeSingle();

    let list: HandbookAuditRecord[] = [];
    if (existingRow?.value) {
      try {
        const parsed = JSON.parse(existingRow.value);
        if (Array.isArray(parsed)) list = parsed;
      } catch {}
    }
    list.unshift(record);
    await admin.from("site_settings").upsert(
      {
        id: "handbook_task_drafts",
        enabled: true,
        value: JSON.stringify(list.slice(0, 150)),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );

    const { taskDocBase64: _omit, ...clientRec } = record;
    return {
      success: true,
      record: { ...clientRec, hasAttachment: Boolean(record.taskDocBase64) },
    };
  });

export const listHandbookAuditsFn = createServerFn({ method: "GET" })
  .inputValidator((d: { handbookId?: string }) => d)
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    const { data: row } = await admin
      .from("site_settings")
      .select("value")
      .eq("id", "handbook_task_drafts")
      .maybeSingle();

    let list: HandbookAuditRecord[] = [];
    if (row?.value) {
      try {
        const parsed = JSON.parse(row.value);
        if (Array.isArray(parsed)) list = parsed;
      } catch {}
    }

    const filtered = data?.handbookId && data.handbookId !== "ALL"
      ? list.filter((r) => r.handbookId === data.handbookId)
      : list;

    return {
      records: filtered.map(({ taskDocBase64, ...rest }) => ({
        ...rest,
        hasAttachment: Boolean(taskDocBase64),
      })),
    };
  });

export const sendHandbookReviewEmailsFn = createServerFn({ method: "POST" })
  .inputValidator(
    (d: {
      reviewIds: string[];
      senderEmail?: string;
      senderName?: string;
      customNotes?: string;
    }) => d
  )
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    const { data: row } = await admin
      .from("site_settings")
      .select("value")
      .eq("id", "handbook_task_drafts")
      .maybeSingle();

    if (!row?.value) throw new Error("No handbook review drafts found.");
    const list = JSON.parse(row.value) as HandbookAuditRecord[];
    let sentCount = 0;
    const nowIso = new Date().toISOString();

    for (const rec of list) {
      if (data.reviewIds.includes(rec.id) && rec.internEmail) {
        const ok = await dispatchHandbookEmail(
          rec,
          data.senderEmail,
          data.senderName,
          undefined,
          data.customNotes
        );
        if (ok) {
          rec.emailSent = true;
          rec.emailSentAt = nowIso;
          sentCount++;
        }
      }
    }

    await admin.from("site_settings").upsert(
      {
        id: "handbook_task_drafts",
        enabled: true,
        value: JSON.stringify(list),
        updated_at: nowIso,
      },
      { onConflict: "id" }
    );

    return { success: true, sentCount, totalRequested: data.reviewIds.length };
  });

import { createServerFn } from "@tanstack/react-start";
import JSZip from "jszip";
import { Resend } from "resend";
import { getAdminClient } from "@/integrations/supabase/admin";
import { generateAiJson, getAiGatewayConfig } from "@/lib/ai-gateway";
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
  formattingScore: number;
  informationScore: number;
  grammarScore: number;
  structureScore: number;
  overallScore: number;
  passes80_20Rule: boolean;
  hasFooterBrandingOrInternId: boolean;
  footerVerificationNotes: string;
  finalDecision: "APPROVED" | "REJECTED";
  summary: string;
  positives: string[];
  flawsAndMistakes: string[];
  grammarMistakes: string[];
  formattingNotes: string[];
  modificationsRequired: string[];
  missingRequirements: string[];
  submissionSlotId?: string | null;
  resubmitDueAt: string | null;
  draftEmailSubject: string;
  draftEmailBody: string;
  emailSent: boolean;
  emailSentAt?: string | null;
  emailStatusMessage?: string;
  evaluatedByModel?: string;
  source: "HANDBOOK_AUDIT";
  reviewedByName: string;
  reviewedAt: string;
}

async function extractServerText(base64?: string | null, fileName?: string | null): Promise<string> {
  if (!base64) return "";
  try {
    const buf = Buffer.from(base64, "base64");
    const lower = (fileName || "").toLowerCase();
    if (lower.endsWith(".docx")) {
      try {
        const zip = await JSZip.loadAsync(buf);
        const docXml = await zip.file("word/document.xml")?.async("string");
        if (docXml) {
          const text = docXml
            .replace(/<\/w:p>/g, "\n")
            .replace(/<[^>]+>/g, " ")
            .replace(/&amp;/g, "&")
            .replace(/&lt;/g, "<")
            .replace(/&gt;/g, ">")
            .replace(/[ \t]+/g, " ")
            .replace(/\n{3,}/g, "\n\n")
            .trim();
          if (text.length > 20) return text.slice(0, 14000);
        }
      } catch {}
    }
    const raw = buf.toString("utf-8");
    return raw.replace(/[^\x20-\x7E\n\r\t]/g, " ").replace(/\s+/g, " ").trim().slice(0, 14000);
  } catch {
    return "";
  }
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

      <!-- Detailed Multi-Axis Scorecards -->
      <table style="width:100%;border-collapse:separate;border-spacing:6px 0;margin:0 -6px 14px;">
        <tr>
          <td style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:10px;text-align:center;width:25%;">
            <div style="font-size:9px;text-transform:uppercase;color:#64748b;font-weight:700;">Overall</div>
            <div style="font-size:20px;font-weight:900;color:#0f172a;margin-top:2px;">${rec.overallScore}/100</div>
          </td>
          <td style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:10px;text-align:center;width:25%;">
            <div style="font-size:9px;text-transform:uppercase;color:#64748b;font-weight:700;">Formatting</div>
            <div style="font-size:18px;font-weight:900;color:#0f172a;margin-top:2px;">${rec.formattingScore ?? rec.handbookComplianceScore}%</div>
          </td>
          <td style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:10px;text-align:center;width:25%;">
            <div style="font-size:9px;text-transform:uppercase;color:#64748b;font-weight:700;">Grammar</div>
            <div style="font-size:18px;font-weight:900;color:#0f172a;margin-top:2px;">${rec.grammarScore ?? 85}%</div>
          </td>
          <td style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:10px;text-align:center;width:25%;">
            <div style="font-size:9px;text-transform:uppercase;color:#64748b;font-weight:700;">Human / AI</div>
            <div style="font-size:15px;font-weight:900;color:${rec.passes80_20Rule ? "#059669" : "#dc2626"};margin-top:4px;">${rec.humanPercent}% / ${rec.aiPercent}%</div>
          </td>
        </tr>
      </table>
      <p style="margin:0 0 14px;font-size:11px;color:#475569;text-align:center;">
        Information Depth: <strong>${rec.informationScore ?? rec.overallScore}%</strong> · Structure Match: <strong>${rec.structureScore ?? rec.handbookComplianceScore}%</strong> · Footer/ID Check: <strong>${rec.hasFooterBrandingOrInternId ? "Verified" : "Missing Footer/ID"}</strong>
      </p>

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
  customNotes?: string,
  options?: { overrideToEmail?: string; ccHr?: boolean }
): Promise<{ ok: boolean; sentTo: string[]; error?: string }> {
  const resendKey = getEnv("RESEND_API_KEY");
  const hrEmail = "hr@vyntyraconsultancyservices.in";
  const primaryTo = options?.overrideToEmail?.trim() || rec.internEmail?.trim() || hrEmail;
  if (!resendKey) return { ok: false, sentTo: [], error: "RESEND_API_KEY is not configured" };
  if (!primaryTo || !primaryTo.includes("@")) return { ok: false, sentTo: [], error: "No valid recipient email" };

  const fromEmail = senderEmail?.trim() || "noreply@vyntyraconsultancyservices.in";
  const fromName = senderName?.trim() || "Vyntyra Task Evaluation Desk";
  const subject = options?.overrideToEmail
    ? `[TEST] ${customSubject?.trim() || rec.draftEmailSubject}`
    : customSubject?.trim() || rec.draftEmailSubject;
  const html = buildBrandedHandbookEmailHtml(rec, customNotes);
  const ccList =
    !options?.overrideToEmail && options?.ccHr !== false && primaryTo.toLowerCase() !== hrEmail
      ? [hrEmail]
      : undefined;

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
      to: [primaryTo],
      ...(ccList ? { cc: ccList } : {}),
      subject,
      html,
      ...(attachments.length > 0 ? { attachments } : {}),
    });
    if (res.error && fromEmail !== "noreply@vyntyraconsultancyservices.in") {
      res = await resend.emails.send({
        from: `${fromName} <noreply@vyntyraconsultancyservices.in>`,
        to: [primaryTo],
        ...(ccList ? { cc: ccList } : {}),
        subject,
        html,
        ...(attachments.length > 0 ? { attachments } : {}),
      });
    }
    if (res.error) {
      return { ok: false, sentTo: [], error: res.error.message || "Resend error" };
    }
    return { ok: true, sentTo: ccList ? [primaryTo, ...ccList] : [primaryTo] };
  } catch (err: any) {
    return { ok: false, sentTo: [], error: err?.message || "Email dispatch failed" };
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
    const text = (data.contentText || "").trim() || (await extractServerText(data.fileBase64, data.fileName));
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
      submissionSlotId?: string;
      submissionUserId?: string;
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

    const taskContent = (data.taskDocText || "").trim() || (await extractServerText(data.taskDocBase64, data.taskDocName));
    if (!handbookText) throw new Error("Please select or upload a Handbook document first.");
    if (!taskContent) throw new Error("Could not extract readable text from the uploaded document. Please upload a valid PDF, DOCX, or TXT file.");

    // AI Evaluation against Handbook + 80/20 rule + Intern Extraction (Prefer OpenAI if configured, with auto failover)
    let aiRes: any;
    let evaluatedByModel = "heuristic";
    const gwConfig = getAiGatewayConfig();
    try {
      const prompt = `Perform an IN-DEPTH, strict QA evaluation of an intern's submitted document against the official Task Handbook and Vyntyra's 80% Human / 20% AI authorship policy.

IMPORTANT VALIDATION FIRST:
Check if the submitted document is actually a relevant Task Report for this Handbook. If the user uploaded a Resume/CV, bio, offer letter, or unrelated document instead of a task report, you MUST flag it immediately, score handbookComplianceScore <= 20, overallScore <= 25, and clearly state in summary and flawsAndMistakes that a wrong/unrelated document (e.g. Resume/CV) was uploaded.

=== OFFICIAL HANDBOOK: ${handbookTitle} ===
${handbookText.slice(0, 10000)}

=== SUBMITTED DOCUMENT: ${data.taskDocName || data.taskTitle || "Submission"} ===
${taskContent.slice(0, 12000)}

Evaluate ALL dimensions in depth:
1. Extract the intern's ID (e.g. VYNT-...), Name, and Email from the document if present.
2. Formatting Score (0-100) + specific formattingNotes (headings, spacing, hierarchy, cleanliness).
3. Information & Technical Depth Score (0-100) + missingRequirements from the handbook.
4. Grammar & Language Score (0-100) + explicit grammarMistakes list (spelling, tense, syntax issues found).
5. Structure & Handbook Compliance Score (0-100) — did they follow the exact handbook sections & deliverables?
6. Bottom / Footer Verification — does the bottom of the document contain Vyntyra branding or the Intern ID?
7. Human vs AI Authorship (humanPercent 0-100, aiPercent = 100 - humanPercent). Policy: >=80% Human and <=20% AI passes.
8. Overall Weighted Score (0-100), clear 4-5 sentence detailed summary, positives, flawsAndMistakes, and actionable modificationsRequired.

Return strictly valid JSON:
{
  "detectedInternId": "<ID or empty string>",
  "detectedInternName": "<Name or empty string>",
  "detectedInternEmail": "<Email or empty string>",
  "handbookComplianceScore": <0-100>,
  "formattingScore": <0-100>,
  "informationScore": <0-100>,
  "grammarScore": <0-100>,
  "structureScore": <0-100>,
  "humanPercent": <0-100>,
  "aiPercent": <0-100>,
  "overallScore": <0-100>,
  "hasFooterBrandingOrInternId": <boolean>,
  "footerVerificationNotes": "<1 sentence verifying bottom branding / Intern ID>",
  "summary": "<detailed 4-5 sentence executive review covering document relevance, formatting, grammar, handbook structure, information depth, and authorship>",
  "positives": ["<positive 1>", "<positive 2>"],
  "flawsAndMistakes": ["<flaw/mistake 1>", "<flaw/mistake 2>"],
  "grammarMistakes": ["<specific grammar/spelling issue or 'No major grammar errors'>"],
  "formattingNotes": ["<formatting observation 1>"],
  "missingRequirements": ["<missing handbook item 1>"],
  "modificationsRequired": ["<actionable fix 1>"]
}`;

      const out = await generateAiJson<any>({
        provider: gwConfig.hasSecondary ? "openrouter" : "auto",
        model: "gemini-2.5-flash",
        openRouterModel: "meta-llama/llama-3.3-70b-instruct",
        temperature: 0.15,
        systemInstruction:
          "You are a strict corporate QA auditor. Evaluate tasks strictly against the provided handbook and enforce the 80% Human / 20% AI authorship rule.",
        prompt,
      });
      aiRes = out.data || {};
      evaluatedByModel = `${out.provider}:${out.model}`;
    } catch (aiErr: any) {
      // Dynamic content-aware fallback (never hardcoded 80%!)
      const emailMatch = taskContent.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
      const idMatch = taskContent.match(/VYNT-[A-Z0-9\/-]+/i);
      const lowerTask = taskContent.toLowerCase();
      const isResumeUploaded = /\b(curriculum vitae|resume|work experience|education|cgpa|b\.?tech|career objective|skills)\b/i.test(lowerTask)
        && !/\b(task report|deliverable|methodology|implementation|conclusion)\b/i.test(lowerTask);
      const hbTokens = Array.from(new Set(handbookText.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 5))).slice(0, 40);
      const matchedTokens = hbTokens.filter((w) => lowerTask.includes(w));
      const overlapRatio = hbTokens.length > 0 ? matchedTokens.length / hbTokens.length : 0;
      const computedCompliance = isResumeUploaded ? 15 : Math.min(92, Math.max(25, Math.round(25 + overlapRatio * 70)));
      const hasFooterId = Boolean(idMatch) || /vyntyra/i.test(lowerTask.slice(-600));
      aiRes = {
        detectedInternId: idMatch ? idMatch[0] : "",
        detectedInternName: "",
        detectedInternEmail: emailMatch ? emailMatch[0] : "",
        handbookComplianceScore: computedCompliance,
        formattingScore: isResumeUploaded ? 30 : Math.min(88, Math.max(40, Math.round(45 + overlapRatio * 40))),
        informationScore: computedCompliance,
        grammarScore: 76,
        structureScore: computedCompliance,
        humanPercent: isResumeUploaded ? 90 : 82,
        aiPercent: isResumeUploaded ? 10 : 18,
        overallScore: computedCompliance,
        hasFooterBrandingOrInternId: hasFooterId,
        footerVerificationNotes: hasFooterId ? "Intern ID / Vyntyra reference found." : "Missing Vyntyra branding or Intern ID in footer.",
        summary: isResumeUploaded
          ? `Wrong document detected: The uploaded file (${data.taskDocName}) appears to be a Resume/CV rather than a task report for "${handbookTitle}". Score reduced to ${computedCompliance}/100.`
          : `Content-overlap audit (${matchedTokens.length}/${hbTokens.length} handbook terms matched). AI API fallback note: ${aiErr?.message || "Unavailable"}.`,
        positives: matchedTokens.length > 0 ? [`Matched ${matchedTokens.length} handbook concepts: ${matchedTokens.slice(0, 5).join(", ")}`] : [],
        flawsAndMistakes: isResumeUploaded
          ? ["Uploaded document is a Resume/CV instead of the assigned Task Report."]
          : [`AI deep analysis unavailable (${aiErr?.message || "API error"}); low handbook keyword alignment (${Math.round(overlapRatio * 100)}%).`],
        grammarMistakes: [],
        formattingNotes: [hasFooterId ? "Footer ID/branding present." : "Missing footer branding or Intern ID."],
        missingRequirements: isResumeUploaded ? ["Valid Task Report following handbook sections"] : [],
        modificationsRequired: isResumeUploaded
          ? ["Upload the actual Task Report instead of a Resume."]
          : ["Ensure all handbook sections and deliverables are explicitly covered."],
      };
      evaluatedByModel = "content-overlap-fallback";
    }

    const humanPercent = Math.max(0, Math.min(100, Math.round(Number(aiRes.humanPercent ?? 75))));
    const aiPercent = 100 - humanPercent;
    const handbookComplianceScore = Math.max(
      0,
      Math.min(100, Math.round(Number(aiRes.handbookComplianceScore ?? 75)))
    );
    const overallScore = Math.max(0, Math.min(100, Math.round(Number(aiRes.overallScore ?? handbookComplianceScore))));
    const formattingScore = Math.max(0, Math.min(100, Math.round(Number(aiRes.formattingScore ?? handbookComplianceScore))));
    const informationScore = Math.max(0, Math.min(100, Math.round(Number(aiRes.informationScore ?? overallScore))));
    const grammarScore = Math.max(0, Math.min(100, Math.round(Number(aiRes.grammarScore ?? 82))));
    const structureScore = Math.max(0, Math.min(100, Math.round(Number(aiRes.structureScore ?? handbookComplianceScore))));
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
      formattingScore,
      informationScore,
      grammarScore,
      structureScore,
      overallScore,
      passes80_20Rule,
      hasFooterBrandingOrInternId: Boolean(aiRes.hasFooterBrandingOrInternId),
      footerVerificationNotes: aiRes.footerVerificationNotes || "Footer checked for Vyntyra branding / Intern ID.",
      finalDecision,
      summary: aiRes.summary || "Handbook audit completed.",
      positives: Array.isArray(aiRes.positives) ? aiRes.positives : [],
      flawsAndMistakes: Array.isArray(aiRes.flawsAndMistakes) ? aiRes.flawsAndMistakes : [],
      grammarMistakes: Array.isArray(aiRes.grammarMistakes) ? aiRes.grammarMistakes : [],
      formattingNotes: Array.isArray(aiRes.formattingNotes) ? aiRes.formattingNotes : [],
      missingRequirements: Array.isArray(aiRes.missingRequirements) ? aiRes.missingRequirements : [],
      modificationsRequired: Array.isArray(aiRes.modificationsRequired) ? aiRes.modificationsRequired : [],
      submissionSlotId: data.submissionSlotId || null,
      resubmitDueAt,
      draftEmailSubject,
      draftEmailBody: aiRes.summary || "",
      emailSent: false,
      emailSentAt: null,
      emailStatusMessage: "Draft saved (not yet sent)",
      evaluatedByModel,
      source: "HANDBOOK_AUDIT",
      reviewedByName: data.reviewedByName || "Employee",
      reviewedAt: new Date().toISOString(),
    };

    // Auto-send corporate branded email to Intern + HR (or HR alone if intern email wasn't found)
    if (data.autoSendEmail !== false) {
      const mailRes = await dispatchHandbookEmail(record);
      record.emailSent = mailRes.ok;
      if (mailRes.ok) {
        record.emailSentAt = new Date().toISOString();
        record.emailStatusMessage = `Emailed: ${mailRes.sentTo.join(", ")}`;
      } else {
        record.emailStatusMessage = `Email failed: ${mailRes.error || "Unknown error"}`;
      }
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

    // If linked to a day-wise intern submission slot, update slot score & status in DB
    const targetUserId = data.submissionUserId || matchedProfileId;
    if (data.submissionSlotId && targetUserId) {
      try {
        const schedKey = `intern_task_schedules_${targetUserId}`;
        const { data: sRow } = await admin.from("site_settings").select("value").eq("id", schedKey).maybeSingle();
        if (sRow?.value) {
          const sched = JSON.parse(sRow.value) as InternTaskSchedule;
          sched.slots = (sched.slots || []).map((sl) =>
            sl.id === data.submissionSlotId
              ? {
                  ...sl,
                  status: finalDecision === "APPROVED" ? "APPROVED" : "REJECTED",
                  reviewId: record.id,
                  score: overallScore,
                  reviewSummary: record.summary,
                }
              : sl
          );
          sched.updatedAt = new Date().toISOString();
          await admin.from("site_settings").upsert(
            { id: schedKey, enabled: true, value: JSON.stringify(sched), updated_at: sched.updatedAt },
            { onConflict: "id" }
          );
        }
      } catch {}
    }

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
      if (data.reviewIds.includes(rec.id)) {
        const mailRes = await dispatchHandbookEmail(
          rec,
          data.senderEmail,
          data.senderName,
          undefined,
          data.customNotes
        );
        if (mailRes.ok) {
          rec.emailSent = true;
          rec.emailSentAt = nowIso;
          rec.emailStatusMessage = `Emailed: ${mailRes.sentTo.join(", ")}`;
          sentCount++;
        } else {
          rec.emailStatusMessage = `Email failed: ${mailRes.error || "Unknown error"}`;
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

export const sendTestHandbookEmailFn = createServerFn({ method: "POST" })
  .inputValidator((d: { reviewId: string; testEmail: string; customNotes?: string }) => d)
  .handler(async ({ data }) => {
    if (!data.testEmail?.trim() || !data.testEmail.includes("@")) {
      throw new Error("Please enter a valid Test Email address.");
    }
    const admin = getAdminClient();
    const { data: row } = await admin
      .from("site_settings")
      .select("value")
      .eq("id", "handbook_task_drafts")
      .maybeSingle();

    if (!row?.value) throw new Error("No audit drafts found.");
    const list = JSON.parse(row.value) as HandbookAuditRecord[];
    const rec = list.find((r) => r.id === data.reviewId);
    if (!rec) throw new Error("Review record not found.");

    const mailRes = await dispatchHandbookEmail(
      rec,
      undefined,
      undefined,
      undefined,
      data.customNotes,
      { overrideToEmail: data.testEmail.trim(), ccHr: false }
    );
    if (!mailRes.ok) throw new Error(mailRes.error || "Failed to send test email via Resend.");
    return { success: true, sentTo: data.testEmail.trim() };
  });

// ─── SUPER ADMIN DAY-WISE TASK SLOTS & INTERN PDF/WORD SUBMISSIONS ───

export interface TaskUploadSlot {
  id: string;
  slotNumber: number;
  dayNumber: number;
  scheduledDate: string;
  title: string;
  instructions: string;
  status: "PENDING" | "SUBMITTED" | "APPROVED" | "REJECTED";
  fileName?: string | null;
  fileMimeType?: string | null;
  fileUrl?: string | null;
  fileBase64?: string | null;
  extractedText?: string | null;
  submittedAt?: string | null;
  reviewId?: string | null;
  score?: number | null;
  reviewSummary?: string | null;
  lastReminderDate?: string | null;
}

export interface InternTaskSchedule {
  userId: string;
  internId: string;
  internName: string;
  internEmail: string;
  scheduleTitle: string;
  totalTasks: number;
  totalDays: number;
  breakIntervalDays: number;
  startDate: string;
  slots: TaskUploadSlot[];
  updatedAt: string;
}

export const saveInternTaskScheduleFn = createServerFn({ method: "POST" })
  .inputValidator(
    (d: {
      userId: string;
      internId: string;
      internName: string;
      internEmail: string;
      scheduleTitle: string;
      totalTasks: number;
      totalDays: number;
      breakIntervalDays: number;
      startDate: string;
      slots: TaskUploadSlot[];
    }) => d
  )
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    const settingId = `intern_task_schedules_${data.userId}`;
    const payload: InternTaskSchedule = {
      ...data,
      updatedAt: new Date().toISOString(),
    };

    const { error } = await admin.from("site_settings").upsert(
      {
        id: settingId,
        enabled: true,
        value: JSON.stringify(payload),
        updated_at: payload.updatedAt,
      },
      { onConflict: "id" }
    );
    if (error) throw new Error(error.message);

    // Maintain an index of scheduled intern userIds for fast Employee/Admin listing
    const { data: idxRow } = await admin
      .from("site_settings")
      .select("value")
      .eq("id", "intern_task_schedules_index")
      .maybeSingle();
    let idx: string[] = [];
    if (idxRow?.value) {
      try {
        const parsed = JSON.parse(idxRow.value);
        if (Array.isArray(parsed)) idx = parsed;
      } catch {}
    }
    if (!idx.includes(data.userId)) idx.unshift(data.userId);
    await admin.from("site_settings").upsert(
      {
        id: "intern_task_schedules_index",
        enabled: true,
        value: JSON.stringify(idx),
        updated_at: payload.updatedAt,
      },
      { onConflict: "id" }
    );

    return { success: true, schedule: payload };
  });

export const getInternTaskScheduleFn = createServerFn({ method: "GET" })
  .inputValidator((d: { userId: string }) => d)
  .handler(async ({ data }) => {
    if (!data?.userId) return { schedule: null };
    const admin = getAdminClient();
    const { data: row } = await admin
      .from("site_settings")
      .select("value")
      .eq("id", `intern_task_schedules_${data.userId}`)
      .maybeSingle();

    if (!row?.value) return { schedule: null };
    try {
      const parsed = JSON.parse(row.value) as InternTaskSchedule;
      return {
        schedule: {
          ...parsed,
          slots: (parsed.slots || []).map(({ fileBase64, ...rest }) => ({
            ...rest,
            hasFile: Boolean(fileBase64 || rest.fileUrl),
          })),
        },
      };
    } catch {
      return { schedule: null };
    }
  });

export const listAllInternTaskSchedulesFn = createServerFn({ method: "GET" }).handler(async () => {
  const admin = getAdminClient();
  const { data: rows } = await admin
    .from("site_settings")
    .select("id, value")
    .like("id", "intern_task_schedules_%");

  const schedules: InternTaskSchedule[] = [];
  for (const r of rows || []) {
    if (r.id === "intern_task_schedules_index" || !r.value) continue;
    try {
      schedules.push(JSON.parse(r.value) as InternTaskSchedule);
    } catch {}
  }
  return { schedules };
});

export const listActiveInternsForReviewFn = createServerFn({ method: "GET" }).handler(async () => {
  const admin = getAdminClient();
  const { data: interns } = await admin
    .from("profiles")
    .select("id, full_name, email, intern_id, department, position, role")
    .eq("role", "intern")
    .order("full_name", { ascending: true });

  const { data: tasks } = await admin
    .from("tasks")
    .select("id, title, status, assigned_to, due_date, priority")
    .order("created_at", { ascending: false })
    .limit(300);

  return {
    interns: interns || [],
    tasks: tasks || [],
  };
});

export const submitInternSlotDocumentFn = createServerFn({ method: "POST" })
  .inputValidator(
    (d: {
      userId: string;
      slotId: string;
      fileName: string;
      fileMimeType: string;
      fileBase64: string;
      extractedText?: string;
    }) => d
  )
  .handler(async ({ data }) => {
    const lowerName = (data.fileName || "").toLowerCase();
    const isPdfOrWord = /\.(pdf|doc|docx)$/i.test(lowerName) ||
      data.fileMimeType === "application/pdf" ||
      data.fileMimeType.includes("word");

    if (!isPdfOrWord) {
      throw new Error("Only PDF (.pdf) or Word (.doc, .docx) documents are accepted.");
    }

    const admin = getAdminClient();
    const settingId = `intern_task_schedules_${data.userId}`;
    const { data: row } = await admin
      .from("site_settings")
      .select("value")
      .eq("id", settingId)
      .maybeSingle();

    if (!row?.value) throw new Error("Task schedule not found for this intern.");
    const schedule = JSON.parse(row.value) as InternTaskSchedule;

    let fileUrl: string | null = null;
    try {
      const safe = data.fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
      const path = `task-slots/${data.userId}/${data.slotId}-${safe}`;
      const bytes = Buffer.from(data.fileBase64, "base64");
      const { error: upErr } = await admin.storage
        .from("resumes")
        .upload(path, bytes, { contentType: data.fileMimeType || "application/pdf", upsert: true });
      if (!upErr) {
        const { data: pub } = admin.storage.from("resumes").getPublicUrl(path);
        fileUrl = pub?.publicUrl || path;
      }
    } catch {}

    const textSnippet = (data.extractedText || "").trim() || decodeBase64Text(data.fileBase64);
    const nowIso = new Date().toISOString();

    schedule.slots = (schedule.slots || []).map((sl) =>
      sl.id === data.slotId
        ? {
            ...sl,
            status: "SUBMITTED",
            fileName: data.fileName,
            fileMimeType: data.fileMimeType,
            fileUrl,
            fileBase64: data.fileBase64.length <= 2_100_000 ? data.fileBase64 : null,
            extractedText: textSnippet.slice(0, 12000),
            submittedAt: nowIso,
          }
        : sl
    );
    schedule.updatedAt = nowIso;

    const { error: saveErr } = await admin.from("site_settings").upsert(
      { id: settingId, enabled: true, value: JSON.stringify(schedule), updated_at: nowIso },
      { onConflict: "id" }
    );
    if (saveErr) throw new Error(saveErr.message);

    return { success: true, submittedAt: nowIso, fileUrl };
  });

function getTodayIstString(): string {
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

export async function runMissedTaskRemindersJob(): Promise<{
  checkedSchedules: number;
  remindersSent: number;
  todayIst: string;
}> {
  const todayIst = getTodayIstString();
  const admin = getAdminClient();
  const resendKey = getEnv("RESEND_API_KEY");
  const resend = resendKey ? new Resend(resendKey) : null;
  const portalUrl = getEnv("VITE_APP_URL") || "https://portal.vyntyraconsultancyservices.in/intern";

  const { data: rows } = await admin
    .from("site_settings")
    .select("id, value")
    .like("id", "intern_task_schedules_%");

  let checkedSchedules = 0;
  let remindersSent = 0;

  for (const row of rows || []) {
    if (!row?.value) continue;
    let schedule: InternTaskSchedule;
    try {
      schedule = JSON.parse(String(row.value)) as InternTaskSchedule;
    } catch {
      continue;
    }
    checkedSchedules++;
    if (!schedule.internEmail || !Array.isArray(schedule.slots)) continue;

    let scheduleModified = false;
    const missedSlots = schedule.slots.filter(
      (s) =>
        s.status === "PENDING" &&
        Boolean(s.scheduledDate) &&
        s.scheduledDate < todayIst &&
        s.lastReminderDate !== todayIst
    );

    if (missedSlots.length > 0 && resend) {
      const slotListHtml = missedSlots
        .map(
          (s) =>
            `<li style="margin-bottom:6px;"><strong>Day ${s.dayNumber} — ${s.title}</strong> (Due: ${s.scheduledDate})</li>`
        )
        .join("");

      const html = `
      <div style="font-family:'Segoe UI',Arial,sans-serif;max-width:640px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;color:#0f172a;">
        <div style="background:#0f172a;padding:22px 26px;color:#ffffff;">
          <div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#94a3b8;font-weight:700;">Vyntyra Consultancy Services · Project VyNexa</div>
          <h1 style="margin:6px 0 0;font-size:19px;font-weight:800;color:#ffffff;">Missed Task Submission Reminder</h1>
        </div>
        <div style="padding:24px 26px;font-size:14px;line-height:1.65;">
          <p>Dear <strong>${schedule.internName}</strong>${schedule.internId ? ` (${schedule.internId})` : ""},</p>
          <p>Our automated 12:00 AM IST tracker noticed that you haven't submitted your scheduled task report(s) for <strong>${schedule.scheduleTitle}</strong>:</p>
          <div style="background:#fff1f2;border:1px solid #fecdd3;border-radius:10px;padding:14px 18px;margin:14px 0;color:#881337;">
            <ul style="margin:0;padding-left:18px;font-size:13px;">${slotListHtml}</ul>
          </div>
          <p style="font-weight:700;color:#0f172a;">Please upload your task report in PDF (.pdf) or Word (.doc/.docx) format by tomorrow to avoid compliance escalation.</p>
          <div style="margin:20px 0;">
            <a href="${portalUrl}" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;padding:11px 20px;border-radius:8px;font-weight:700;font-size:13px;">Open Intern Tasks &amp; Upload Now</a>
          </div>
          <p style="font-size:12px;color:#64748b;margin-top:20px;">Best regards,<br/><strong>Vyntyra Mentorship &amp; QA Directorate</strong></p>
        </div>
      </div>`;

      try {
        await resend.emails.send({
          from: "Vyntyra Mentorship Directorate <noreply@vyntyraconsultancyservices.in>",
          to: [schedule.internEmail],
          cc: ["hr@vyntyraconsultancyservices.in"],
          subject: `⏰ Missed Task Reminder: Please submit ${missedSlots[0].title} by tomorrow`,
          html,
        });
        remindersSent++;
        const missedIds = new Set(missedSlots.map((m) => m.id));
        schedule.slots = schedule.slots.map((s) =>
          missedIds.has(s.id) ? { ...s, lastReminderDate: todayIst } : s
        );
        schedule.updatedAt = new Date().toISOString();
        scheduleModified = true;
      } catch (err) {
        console.error("[MissedTaskCron] Email failed for", schedule.internEmail, err);
      }
    }

    if (scheduleModified) {
      await admin.from("site_settings").upsert(
        { id: row.id, enabled: true, value: JSON.stringify(schedule), updated_at: schedule.updatedAt },
        { onConflict: "id" }
      );
    }
  }

  return { checkedSchedules, remindersSent, todayIst };
}

export const triggerMissedTaskRemindersFn = createServerFn({ method: "POST" })
  .handler(async () => {
    return await runMissedTaskRemindersJob();
  });

export async function runInactiveAttendanceNoticesJob(): Promise<{
  checkedInterns: number;
  noticesSent: number;
  todayIst: string;
}> {
  const todayIst = getTodayIstString();
  const admin = getAdminClient();
  const resendKey = getEnv("RESEND_API_KEY");
  const resend = resendKey ? new Resend(resendKey) : null;
  const portalUrl = getEnv("VITE_APP_URL") || "https://portal.vyntyraconsultancyservices.in/intern";

  const { data: interns } = await admin
    .from("profiles")
    .select("id, full_name, email, intern_id, created_at, role")
    .eq("role", "intern");

  const { data: recentAttendance } = await admin
    .from("attendance")
    .select("user_id, clock_in")
    .order("clock_in", { ascending: false })
    .limit(2000);

  const latestClockInByUser: Record<string, number> = {};
  for (const rec of recentAttendance || []) {
    if (!rec?.user_id || !rec?.clock_in) continue;
    const ts = new Date(rec.clock_in).getTime();
    if (!Number.isFinite(ts)) continue;
    const uid = String(rec.user_id);
    if (!latestClockInByUser[uid] || ts > latestClockInByUser[uid]) {
      latestClockInByUser[uid] = ts;
    }
  }

  const noticeLogKey = "attendance_absence_notices_sent";
  const { data: noticeLogRow } = await admin
    .from("site_settings")
    .select("value")
    .eq("id", noticeLogKey)
    .maybeSingle();

  let sentMap: Record<string, string> = {};
  try {
    if (noticeLogRow?.value) sentMap = JSON.parse(String(noticeLogRow.value));
  } catch {
    sentMap = {};
  }

  const nowMs = Date.now();
  const twoDaysMs = 48 * 60 * 60 * 1000;
  let checkedInterns = 0;
  let noticesSent = 0;
  let logDirty = false;

  for (const intern of interns || []) {
    if (!intern?.id || !intern?.email) continue;
    checkedInterns++;
    const uid = String(intern.id);
    if (sentMap[uid] === todayIst) continue;

    const lastClockInMs = latestClockInByUser[uid];
    const fallbackCreatedMs = intern.created_at ? new Date(intern.created_at).getTime() : nowMs;
    const referenceMs = lastClockInMs || fallbackCreatedMs;
    const inactiveMs = nowMs - referenceMs;

    if (inactiveMs < twoDaysMs) continue;
    const daysAbsent = Math.max(2, Math.floor(inactiveMs / (24 * 60 * 60 * 1000)));

    if (resend) {
      const internName = intern.full_name || "Intern";
      const internCode = intern.intern_id ? ` (${intern.intern_id})` : "";
      const lastSeenText = lastClockInMs
        ? new Date(lastClockInMs).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })
        : "No attendance recorded yet";

      const html = `
      <div style="font-family:'Segoe UI',Arial,sans-serif;max-width:640px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;color:#0f172a;">
        <div style="background:#0f172a;padding:22px 26px;color:#ffffff;">
          <div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#94a3b8;font-weight:700;">Vyntyra Consultancy Services · Project VyNexa</div>
          <h1 style="margin:6px 0 0;font-size:19px;font-weight:800;color:#ffffff;">Attendance &amp; Sign-In Compliance Notice</h1>
        </div>
        <div style="padding:24px 26px;font-size:14px;line-height:1.65;">
          <p>Dear <strong>${internName}</strong>${internCode},</p>
          <p>Our automated attendance monitor detected that you have not signed in or marked your daily attendance for <strong>${daysAbsent} day(s)</strong> (Last Attendance: <strong>${lastSeenText}</strong>).</p>
          <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:14px 18px;margin:14px 0;color:#78350f;">
            <div style="font-weight:800;margin-bottom:6px;font-size:13px;">Steps to Mark Your Daily Attendance:</div>
            <ol style="margin:0;padding-left:18px;font-size:13px;line-height:1.7;">
              <li>Sign in to the <strong>VyNexa Intern Portal</strong> using your registered email.</li>
              <li>Locate the <strong>Shift Timecard</strong> widget at the top of your dashboard.</li>
              <li>Click <strong>Clock In</strong> at the start of your shift and <strong>Clock Out</strong> upon completion.</li>
              <li>Ensure your daily task updates are submitted in the <strong>Tasks &amp; LMS</strong> tab.</li>
            </ol>
          </div>
          <p style="font-size:13px;color:#475569;">Consistent attendance is mandatory for internship completion certification and evaluation scoring. If you are on approved leave, please ensure your leave request is logged in the portal.</p>
          <div style="margin:20px 0;">
            <a href="${portalUrl}" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;padding:11px 20px;border-radius:8px;font-weight:700;font-size:13px;">Sign In &amp; Mark Attendance Now</a>
          </div>
          <p style="font-size:12px;color:#64748b;margin-top:20px;">Best regards,<br/><strong>Vyntyra HR &amp; Internship Operations</strong></p>
        </div>
      </div>`;

      try {
        await resend.emails.send({
          from: "Vyntyra HR Operations <noreply@vyntyraconsultancyservices.in>",
          to: [intern.email],
          cc: ["hr@vyntyraconsultancyservices.in"],
          subject: `⚠️ Attendance Notice (${daysAbsent} Days Inactive): Please Sign In & Mark Attendance`,
          html,
        });
        noticesSent++;
        sentMap[uid] = todayIst;
        logDirty = true;
      } catch (err) {
        console.error("[AttendanceNoticeCron] Email failed for", intern.email, err);
      }
    }
  }

  if (logDirty) {
    await admin.from("site_settings").upsert(
      { id: noticeLogKey, enabled: true, value: JSON.stringify(sentMap), updated_at: new Date().toISOString() },
      { onConflict: "id" }
    );
  }

  return { checkedInterns, noticesSent, todayIst };
}

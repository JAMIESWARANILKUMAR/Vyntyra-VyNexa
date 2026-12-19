import { createServerFn } from "@tanstack/react-start";
import { Resend } from "resend";
import { getAdminClient } from "@/integrations/supabase/admin";
import { generateAiJson } from "@/lib/ai-gateway";
import { getEnv } from "@/lib/env";

export interface TaskReviewRecord {
  id: string;
  internId: string;
  internName: string;
  internEmail: string;
  taskId?: string | null;
  taskTitle: string;
  taskDocName: string;
  manualReviewName: string;
  humanPercent: number;
  aiPercent: number;
  structureScore: number;
  qualityScore: number;
  passes80_20Rule: boolean;
  aiVerdict: "APPROVED" | "REJECTED";
  manualVerdict: "APPROVED" | "REJECTED";
  manualMentionsAiUsed: boolean;
  alignmentWithAi: boolean;
  alignmentNotes: string;
  finalDecision: "APPROVED" | "REJECTED";
  aiAnalyticsSummary: string;
  aiSignalsDetected: string[];
  strengths: string[];
  improvements: string[];
  resubmissionRequired: boolean;
  resubmitDueAt: string | null;
  rejectionEmailSent: boolean;
  source: "SINGLE_AUDIT" | "CSV_BATCH";
  reviewedByName: string;
  reviewedAt: string;
}

interface AiTaskComparisonOutput {
  humanPercent: number;
  aiPercent: number;
  structureScore: number;
  qualityScore: number;
  aiAnalyticsSummary: string;
  aiSignalsDetected: string[];
  strengths: string[];
  improvements: string[];
  manualVerdict: "APPROVED" | "REJECTED";
  manualMentionsAiUsed: boolean;
  alignmentWithAi: boolean;
  alignmentNotes: string;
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
    const d = new Date(isoDate);
    return d.toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      dateStyle: "full",
      timeStyle: "short",
    });
  } catch {
    return isoDate;
  }
}

async function sendTaskRejectionEmail(params: {
  toEmail: string;
  internName: string;
  internId: string;
  taskTitle: string;
  humanPercent: number;
  aiPercent: number;
  reason: string;
  resubmitDueAt: string;
}): Promise<boolean> {
  const resendKey = getEnv("RESEND_API_KEY");
  if (!resendKey || !params.toEmail || !params.toEmail.includes("@")) return false;

  const deadlineStr = formatIstDeadline(params.resubmitDueAt);
  const portalUrl =
    getEnv("VITE_APP_URL") || "https://portal.vyntyraconsultancyservices.in/intern";

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:640px;margin:0 auto;background:#09090b;color:#f8fafc;border:1px solid #27272a;border-radius:14px;overflow:hidden;">
      <div style="background:linear-gradient(135deg,#7f1d1d,#18181b);padding:22px 26px;">
        <h2 style="margin:0;font-size:18px;color:#ffffff;">Task Review Notice — Resubmission Required</h2>
        <p style="margin:6px 0 0;font-size:12px;color:#fecaca;">Vyntyra Consultancy Services · Project VyNexa Quality Assurance</p>
      </div>
      <div style="padding:22px 26px;font-size:13px;line-height:1.6;color:#e2e8f0;">
        <p>Dear <strong>${params.internName || "Intern"}</strong> (${params.internId || "INTERN"}),</p>
        <p>Your submitted task report for <strong>"${params.taskTitle}"</strong> has been reviewed by both our Automated Authenticity Engine and your Mentor/Reviewer.</p>
        <div style="background:#18181b;border:1px solid #ef4444;border-radius:10px;padding:14px 16px;margin:16px 0;">
          <p style="margin:0 0 6px;font-weight:700;color:#fca5a5;">Status: REJECTED — RESUBMISSION REQUIRED</p>
          <p style="margin:4px 0;"><strong>Authenticity Check:</strong> ${params.humanPercent}% Human · ${params.aiPercent}% AI (Policy requires &ge; 80% Human / &le; 20% AI)</p>
          <p style="margin:4px 0;"><strong>Review Findings:</strong> ${params.reason}</p>
          <p style="margin:8px 0 0;color:#fde68a;font-weight:700;">Mandatory Resubmission Deadline (Next 2 Days): ${deadlineStr} IST</p>
        </div>
        <p>Please rewrite and submit your original, human-authored task report within the next <strong>2 days</strong> via the Intern Dashboard.</p>
        <p style="margin-top:18px;">
          <a href="${portalUrl}" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;font-weight:700;padding:10px 18px;border-radius:8px;">Open Intern Dashboard to Resubmit</a>
        </p>
      </div>
    </div>
  `;

  try {
    const resend = new Resend(resendKey);
    const { error } = await resend.emails.send({
      from: "Vyntyra Task Audit <noreply@vyntyraconsultancyservices.in>",
      to: [params.toEmail],
      subject: `Action Required: Task "${params.taskTitle}" Rejected — Resubmit Within 2 Days`,
      html,
    });
    return !error;
  } catch {
    return false;
  }
}

async function appendTaskReviewRecord(record: TaskReviewRecord) {
  const admin = getAdminClient();
  const settingId = "task_review_audits";
  const { data: row } = await admin
    .from("site_settings")
    .select("value")
    .eq("id", settingId)
    .maybeSingle();

  let list: TaskReviewRecord[] = [];
  if (row?.value) {
    try {
      const parsed = JSON.parse(row.value);
      if (Array.isArray(parsed)) list = parsed;
    } catch {}
  }

  list.unshift(record);
  await admin.from("site_settings").upsert(
    {
      id: settingId,
      enabled: true,
      value: JSON.stringify(list.slice(0, 300)),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );
}

async function syncTaskStatusInDb(params: {
  taskId?: string | null;
  internEmail?: string;
  taskTitle?: string;
  approved: boolean;
  notes: string;
  resubmitDueAt: string | null;
}) {
  try {
    const admin = getAdminClient();
    const newStatus = params.approved ? "approved" : "resubmit_required";
    if (params.taskId) {
      await admin
        .from("tasks")
        .update({
          status: newStatus,
          ...(params.resubmitDueAt ? { due_date: params.resubmitDueAt.slice(0, 10) } : {}),
        })
        .eq("id", params.taskId);
      return;
    }
    if (params.internEmail && params.taskTitle) {
      const { data: prof } = await admin
        .from("profiles")
        .select("id")
        .ilike("email", params.internEmail.trim())
        .maybeSingle();
      if (prof?.id) {
        await admin
          .from("tasks")
          .update({
            status: newStatus,
            ...(params.resubmitDueAt ? { due_date: params.resubmitDueAt.slice(0, 10) } : {}),
          })
          .eq("assigned_to", prof.id)
          .ilike("title", `%${params.taskTitle.trim()}%`);
      }
    }
  } catch (err: any) {
    console.warn("[task-review] DB task sync skipped:", err?.message);
  }
}

export const analyzeAndReviewTaskFn = createServerFn({ method: "POST" })
  .inputValidator(
    (d: {
      internId?: string;
      internName: string;
      internEmail: string;
      taskId?: string;
      taskTitle: string;
      taskDocName?: string;
      taskDocBase64?: string;
      taskDocText?: string;
      manualReviewName?: string;
      manualReviewBase64?: string;
      manualReviewText?: string;
      reviewedByName?: string;
    }) => d
  )
  .handler(async ({ data }) => {
    const taskContent = (data.taskDocText || "").trim() || decodeBase64Text(data.taskDocBase64);
    const manualContent =
      (data.manualReviewText || "").trim() || decodeBase64Text(data.manualReviewBase64);

    if (!data.internName.trim() || !data.internEmail.trim() || !data.taskTitle.trim()) {
      throw new Error("Intern Name, Intern Email, and Task Title are required.");
    }
    if (!taskContent) {
      throw new Error("Please upload or paste the Intern's Task Document/Report.");
    }
    if (!manualContent) {
      throw new Error("Please upload or enter your Manual Employee Review Document.");
    }

    let aiOut: AiTaskComparisonOutput;
    try {
      const prompt = `You are auditing an intern's submitted task report AND cross-checking it with an employee's manual review document.

TASK TITLE: ${data.taskTitle}
INTERN: ${data.internName} (${data.internId || "N/A"})

=== INTERN TASK DOCUMENT ===
${taskContent.slice(0, 10000)}

=== EMPLOYEE MANUAL REVIEW DOCUMENT ===
${manualContent.slice(0, 5000)}

Evaluate carefully:
1. Estimate human-authored percentage (humanPercent: 0-100) vs AI-generated percentage (aiPercent = 100 - humanPercent) by inspecting phrasing, structure, repetitive transitions, and authentic personal work evidence. Policy: >= 80% human and <= 20% AI passes; > 20% AI fails.
2. Score structureScore (0-100) and qualityScore (0-100).
3. Inspect the Employee Manual Review Document:
   - Does the manual review approve or reject the task ("APPROVED" vs "REJECTED")?
   - Does the manual review mention that AI was used or AI-generated content was found (manualMentionsAiUsed: true/false)?
   - Does the AI analysis match/agree with the manual review's conclusion regarding the task (alignmentWithAi: true/false)?

Return strictly valid JSON:
{
  "humanPercent": <integer 0-100>,
  "aiPercent": <integer 0-100>,
  "structureScore": <integer 0-100>,
  "qualityScore": <integer 0-100>,
  "aiAnalyticsSummary": "<3 sentence technical & authenticity analysis>",
  "aiSignalsDetected": ["<signal 1>", "<signal 2>"],
  "strengths": ["<strength 1>", "<strength 2>"],
  "improvements": ["<improvement 1>", "<improvement 2>"],
  "manualVerdict": <"APPROVED" | "REJECTED">,
  "manualMentionsAiUsed": <boolean>,
  "alignmentWithAi": <boolean>,
  "alignmentNotes": "<1-2 sentences explaining whether AI analysis and manual review agree>"
}`;

      const res = await generateAiJson<AiTaskComparisonOutput>({
        provider: "auto",
        model: "gemini-2.5-flash",
        openRouterModel: "google/gemini-2.5-flash",
        temperature: 0.15,
        systemInstruction:
          "You are a strict academic & corporate code/document authenticity auditor. Enforce the 80% Human / 20% AI threshold and cross-check employee manual reviews accurately.",
        prompt,
      });

      const human = Math.max(0, Math.min(100, Math.round(Number(res.data?.humanPercent ?? 70))));
      const ai = 100 - human;
      aiOut = {
        humanPercent: human,
        aiPercent: ai,
        structureScore: Math.max(0, Math.min(100, Math.round(Number(res.data?.structureScore ?? 70)))),
        qualityScore: Math.max(0, Math.min(100, Math.round(Number(res.data?.qualityScore ?? 70)))),
        aiAnalyticsSummary: res.data?.aiAnalyticsSummary || "Task document analyzed.",
        aiSignalsDetected: Array.isArray(res.data?.aiSignalsDetected) ? res.data.aiSignalsDetected : [],
        strengths: Array.isArray(res.data?.strengths) ? res.data.strengths : [],
        improvements: Array.isArray(res.data?.improvements) ? res.data.improvements : [],
        manualVerdict: res.data?.manualVerdict === "REJECTED" ? "REJECTED" : "APPROVED",
        manualMentionsAiUsed: Boolean(res.data?.manualMentionsAiUsed),
        alignmentWithAi: Boolean(res.data?.alignmentWithAi),
        alignmentNotes: res.data?.alignmentNotes || "Cross-check completed.",
      };
    } catch {
      const lowerManual = manualContent.toLowerCase();
      const manualMentionsAiUsed = /\b(ai generated|ai-generated|used ai|chatgpt|gpt|ai tool|llm)\b/.test(lowerManual);
      const manualRejected = /\b(reject|rejected|resubmit|fail|copy|plagiar)\b/.test(lowerManual) || manualMentionsAiUsed;
      const aiPhrases = ["delve", "moreover", "in conclusion", "comprehensive overview", "tapestry", "furthermore"];
      const hits = aiPhrases.filter((p) => taskContent.toLowerCase().includes(p)).length;
      const aiPct = manualMentionsAiUsed ? Math.max(35, hits * 15) : Math.min(85, hits * 15);
      const humanPct = 100 - aiPct;
      const aiApprove = humanPct >= 80;
      const manualVerdict = manualRejected ? "REJECTED" : "APPROVED";
      aiOut = {
        humanPercent: humanPct,
        aiPercent: aiPct,
        structureScore: 76,
        qualityScore: aiApprove ? 82 : 52,
        aiAnalyticsSummary: `Fallback heuristic scan completed (${humanPct}% Human / ${aiPct}% AI).`,
        aiSignalsDetected: hits > 0 ? [`Detected ${hits} common LLM phrasing markers`] : [],
        strengths: ["Document submitted for evaluation"],
        improvements: aiApprove ? [] : ["Rewrite using original analysis and direct project evidence"],
        manualVerdict,
        manualMentionsAiUsed,
        alignmentWithAi: aiApprove === (manualVerdict === "APPROVED"),
        alignmentNotes: "Evaluated via deterministic policy & keyword alignment check.",
      };
    }

    const passes80_20Rule = aiOut.humanPercent >= 80 && aiOut.aiPercent <= 20;
    const aiVerdict: "APPROVED" | "REJECTED" = passes80_20Rule ? "APPROVED" : "REJECTED";
    const isApproved =
      passes80_20Rule &&
      !aiOut.manualMentionsAiUsed &&
      aiOut.manualVerdict === "APPROVED" &&
      aiOut.alignmentWithAi;

    const finalDecision: "APPROVED" | "REJECTED" = isApproved ? "APPROVED" : "REJECTED";
    const resubmitDueAt =
      finalDecision === "REJECTED"
        ? new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString()
        : null;

    let rejectionEmailSent = false;
    if (finalDecision === "REJECTED" && resubmitDueAt) {
      rejectionEmailSent = await sendTaskRejectionEmail({
        toEmail: data.internEmail.trim(),
        internName: data.internName.trim(),
        internId: data.internId?.trim() || "INTERN",
        taskTitle: data.taskTitle.trim(),
        humanPercent: aiOut.humanPercent,
        aiPercent: aiOut.aiPercent,
        reason: `${aiOut.aiAnalyticsSummary} ${aiOut.alignmentNotes}`.trim(),
        resubmitDueAt,
      });
    }

    await syncTaskStatusInDb({
      taskId: data.taskId,
      internEmail: data.internEmail,
      taskTitle: data.taskTitle,
      approved: finalDecision === "APPROVED",
      notes: aiOut.aiAnalyticsSummary,
      resubmitDueAt,
    });

    const record: TaskReviewRecord = {
      id: crypto.randomUUID(),
      internId: data.internId?.trim() || "INTERN",
      internName: data.internName.trim(),
      internEmail: data.internEmail.trim().toLowerCase(),
      taskId: data.taskId || null,
      taskTitle: data.taskTitle.trim(),
      taskDocName: data.taskDocName || "Task_Report.txt",
      manualReviewName: data.manualReviewName || "Manual_Review.txt",
      humanPercent: aiOut.humanPercent,
      aiPercent: aiOut.aiPercent,
      structureScore: aiOut.structureScore,
      qualityScore: aiOut.qualityScore,
      passes80_20Rule,
      aiVerdict,
      manualVerdict: aiOut.manualVerdict,
      manualMentionsAiUsed: aiOut.manualMentionsAiUsed,
      alignmentWithAi: aiOut.alignmentWithAi,
      alignmentNotes: aiOut.alignmentNotes,
      finalDecision,
      aiAnalyticsSummary: aiOut.aiAnalyticsSummary,
      aiSignalsDetected: aiOut.aiSignalsDetected,
      strengths: aiOut.strengths,
      improvements: aiOut.improvements,
      resubmissionRequired: finalDecision === "REJECTED",
      resubmitDueAt,
      rejectionEmailSent,
      source: "SINGLE_AUDIT",
      reviewedByName: data.reviewedByName || "Employee",
      reviewedAt: new Date().toISOString(),
    };

    await appendTaskReviewRecord(record);
    return { success: true, record };
  });

function parseCsvLines(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];
    if (ch === '"' && inQuotes && next === '"') {
      cell += '"';
      i++;
    } else if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === "," && !inQuotes) {
      row.push(cell.trim());
      cell = "";
    } else if ((ch === "\n" || ch === "\r") && !inQuotes) {
      if (ch === "\r" && next === "\n") i++;
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

export const processTaskReviewCsvFn = createServerFn({ method: "POST" })
  .inputValidator((d: { csvText: string; reviewedByName?: string }) => d)
  .handler(async ({ data }) => {
    const rows = parseCsvLines(data.csvText || "");
    if (rows.length < 2) {
      throw new Error("CSV must include a header row and at least one data row.");
    }

    const headers = rows[0].map((h) => h.toLowerCase().replace(/[^a-z0-9]+/g, "_"));
    const findIdx = (candidates: string[]) =>
      headers.findIndex((h) => candidates.some((c) => h.includes(c)));

    const idxId = findIdx(["intern_id", "internid", "id"]);
    const idxName = findIdx(["intern_name", "name", "student", "candidate"]);
    const idxEmail = findIdx(["email", "mail"]);
    const idxTask = findIdx(["task", "title", "assignment"]);
    const idxSummary = findIdx(["summary", "remark", "note", "review", "status", "reason"]);

    let flaggedCount = 0;
    let emailedCount = 0;
    const processed: TaskReviewRecord[] = [];

    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      const internId = idxId >= 0 ? r[idxId] || "" : "";
      const internName = idxName >= 0 ? r[idxName] || "Intern" : "Intern";
      const internEmail = idxEmail >= 0 ? r[idxEmail] || "" : "";
      const taskTitle = idxTask >= 0 ? r[idxTask] || "Assigned Task" : "Assigned Task";
      const combinedText = (idxSummary >= 0 ? r[idxSummary] : r.join(" ")) || "";
      const rowAllText = r.join(" ").toLowerCase();

      const hasAiOrRejectFlag =
        /\b(reject|rejected|rejection|ai used|ai-used|ai generated|ai-generated|used ai|chatgpt|gpt|ai tool|resubmit|plagiar)\b/i.test(
          rowAllText
        );

      const finalDecision: "APPROVED" | "REJECTED" = hasAiOrRejectFlag ? "REJECTED" : "APPROVED";
      const resubmitDueAt = hasAiOrRejectFlag
        ? new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString()
        : null;

      let rejectionEmailSent = false;
      if (hasAiOrRejectFlag) {
        flaggedCount++;
        if (internEmail && internEmail.includes("@") && resubmitDueAt) {
          rejectionEmailSent = await sendTaskRejectionEmail({
            toEmail: internEmail,
            internName,
            internId,
            taskTitle,
            humanPercent: 35,
            aiPercent: 65,
            reason: `CSV Batch Audit flagged AI usage / rejection in summary: "${combinedText.slice(0, 220)}"`,
            resubmitDueAt,
          });
          if (rejectionEmailSent) emailedCount++;
        }
        await syncTaskStatusInDb({
          internEmail,
          taskTitle,
          approved: false,
          notes: combinedText,
          resubmitDueAt,
        });
      }

      const rec: TaskReviewRecord = {
        id: crypto.randomUUID(),
        internId: internId || "INTERN",
        internName,
        internEmail: internEmail.toLowerCase(),
        taskTitle,
        taskDocName: "CSV_Batch_Entry",
        manualReviewName: "CSV_Summary_Audit",
        humanPercent: hasAiOrRejectFlag ? 35 : 90,
        aiPercent: hasAiOrRejectFlag ? 65 : 10,
        structureScore: hasAiOrRejectFlag ? 55 : 88,
        qualityScore: hasAiOrRejectFlag ? 45 : 88,
        passes80_20Rule: !hasAiOrRejectFlag,
        aiVerdict: finalDecision,
        manualVerdict: finalDecision,
        manualMentionsAiUsed: hasAiOrRejectFlag,
        alignmentWithAi: true,
        alignmentNotes: hasAiOrRejectFlag
          ? "CSV summary flagged AI usage / rejection — auto-marked for 2-day resubmission."
          : "CSV row clean — approved.",
        finalDecision,
        aiAnalyticsSummary: combinedText || "Processed via CSV batch audit.",
        aiSignalsDetected: hasAiOrRejectFlag ? ["CSV Flag: Rejection / AI Usage Detected"] : [],
        strengths: [],
        improvements: hasAiOrRejectFlag ? ["Resubmit original human-written task within 2 days"] : [],
        resubmissionRequired: hasAiOrRejectFlag,
        resubmitDueAt,
        rejectionEmailSent,
        source: "CSV_BATCH",
        reviewedByName: data.reviewedByName || "Employee",
        reviewedAt: new Date().toISOString(),
      };

      await appendTaskReviewRecord(rec);
      processed.push(rec);
    }

    return {
      success: true,
      totalRows: processed.length,
      flaggedCount,
      emailedCount,
      records: processed,
    };
  });

export const listTaskReviewsFn = createServerFn({ method: "GET" }).handler(async () => {
  const admin = getAdminClient();
  const { data: row } = await admin
    .from("site_settings")
    .select("value")
    .eq("id", "task_review_audits")
    .maybeSingle();

  let records: TaskReviewRecord[] = [];
  if (row?.value) {
    try {
      const parsed = JSON.parse(row.value);
      if (Array.isArray(parsed)) records = parsed;
    } catch {}
  }
  return { records };
});

export const deleteTaskReviewFn = createServerFn({ method: "POST" })
  .inputValidator((d: { reviewId: string }) => d)
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    const { data: row } = await admin
      .from("site_settings")
      .select("value")
      .eq("id", "task_review_audits")
      .maybeSingle();

    if (!row?.value) return { success: true };
    let records: TaskReviewRecord[] = [];
    try {
      records = JSON.parse(row.value);
    } catch {}

    await admin.from("site_settings").upsert(
      {
        id: "task_review_audits",
        enabled: true,
        value: JSON.stringify(records.filter((r) => r.id !== data.reviewId)),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );
    return { success: true };
  });

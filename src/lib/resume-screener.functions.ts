import { createServerFn } from "@tanstack/react-start";
import JSZip from "jszip";
import { Resend } from "resend";
import { getAdminClient } from "@/integrations/supabase/admin";
import { generateAiJson } from "@/lib/ai-gateway";
import { getEnv } from "@/lib/env";

export interface ResumeAuditRecord {
  id: string;
  date: string;
  fullName: string;
  email: string;
  phone: string;
  appliedRole: string;
  domain: string;
  resumeFileName: string;
  resumeMimeType: string;
  resumeUrl?: string | null;
  resumeBase64?: string | null;
  resumeTextSnippet: string;
  matchScore: number;
  isShortlisted: boolean;
  verdict: "SHORTLISTED" | "NEEDS_REVIEW" | "NOT_SUITABLE";
  summary: string;
  strengths: string[];
  gaps: string[];
  marketTrends?: string;
  requiredIndustrySkills?: string[];
  missingSkills?: string[];
  projectAlignmentNotes?: string;
  applicationId?: string | null;
  hrDecision?: "APPROVED" | "REJECTED" | "PENDING";
  hrReviewedBy?: string;
  hrReviewedAt?: string;
  emailSent: boolean;
  screenedByName: string;
  screenedAt: string;
}

interface AiScreeningOutput {
  matchScore: number;
  isShortlisted: boolean;
  verdict: "SHORTLISTED" | "NEEDS_REVIEW" | "NOT_SUITABLE";
  summary: string;
  strengths: string[];
  gaps: string[];
  marketTrends: string;
  requiredIndustrySkills: string[];
  missingSkills: string[];
  projectAlignmentNotes: string;
}

function getTodayIstDate(): string {
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

function decodeBase64ToTextFallback(base64?: string | null): string {
  if (!base64) return "";
  try {
    const raw = Buffer.from(base64, "base64").toString("utf-8");
    // Keep printable ASCII / UTF-8 words so PDF binary streams still yield readable text tokens
    const cleaned = raw.replace(/[^\x20-\x7E\n\r\t]/g, " ").replace(/\s+/g, " ").trim();
    return cleaned.slice(0, 12000);
  } catch {
    return "";
  }
}

function deterministicFallbackScreening(
  appliedRole: string,
  domain: string,
  resumeText: string
): AiScreeningOutput {
  const targetTokens = `${appliedRole} ${domain}`
    .toLowerCase()
    .split(/[^a-z0-9+#]+/)
    .filter((t) => t.length >= 2);
  const haystack = resumeText.toLowerCase();
  const matched = targetTokens.filter((t) => haystack.includes(t));
  const ratio = targetTokens.length > 0 ? matched.length / targetTokens.length : 0;
  const matchScore = Math.min(95, Math.max(35, Math.round(40 + ratio * 55)));
  const isShortlisted = matchScore >= 65;
  return {
    matchScore,
    isShortlisted,
    verdict: isShortlisted ? "SHORTLISTED" : matchScore >= 50 ? "NEEDS_REVIEW" : "NOT_SUITABLE",
    summary: isShortlisted
      ? `Candidate demonstrates relevant alignment for ${appliedRole} (${domain}) with ${matched.length} matching domain keywords.`
      : `Limited direct keyword overlap for ${appliedRole} (${domain}) in the extracted resume text; manual review recommended.`,
    strengths: matched.length ? matched.slice(0, 5).map((m) => `Relevant keyword/skill: ${m}`) : ["Profile submitted for evaluation"],
    gaps: isShortlisted ? [] : [`Verify hands-on experience in ${appliedRole}`],
    marketTrends: `Current IT hiring demand for ${appliedRole} (${domain}) emphasizes production cloud deployment, CI/CD, API design, and verifiable real-world project architecture.`,
    requiredIndustrySkills: [appliedRole, domain, "Git/CI-CD", "System Design", "Testing & Deployment"],
    missingSkills: isShortlisted ? [] : [`Demonstrated ${appliedRole} production portfolio`],
    projectAlignmentNotes: "Automated keyword benchmark completed; review candidate project repositories for production readiness.",
  };
}

function escapeCsv(val: unknown): string {
  const s = String(val ?? "").replace(/"/g, '""');
  return `"${s}"`;
}

async function createDailyZipArchive(date: string, records: ResumeAuditRecord[]) {
  const zip = new JSZip();

  const headers = [
    "Audit ID",
    "Date",
    "Full Name",
    "Email",
    "Phone / WhatsApp",
    "Applied Role",
    "Domain",
    "AI Match Score (%)",
    "Shortlisted",
    "Verdict",
    "AI Summary",
    "Strengths",
    "Gaps",
    "Application ID",
    "Confirmation Email Sent",
    "Screened By",
    "Screened At",
  ];

  const csvRows = [
    headers.map(escapeCsv).join(","),
    ...records.map((r) =>
      [
        r.id,
        r.date,
        r.fullName,
        r.email,
        r.phone,
        r.appliedRole,
        r.domain,
        r.matchScore,
        r.isShortlisted ? "YES" : "NO",
        r.verdict,
        r.summary,
        (r.strengths || []).join(" | "),
        (r.gaps || []).join(" | "),
        r.applicationId || "",
        r.emailSent ? "YES" : "NO",
        r.screenedByName,
        r.screenedAt,
      ]
        .map(escapeCsv)
        .join(",")
    ),
  ];

  zip.file(`Resume_Audit_Report_${date}.csv`, csvRows.join("\r\n"));

  const folder = zip.folder("resumes");
  for (const r of records) {
    const safeCandidate = r.fullName.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 40) || "Candidate";
    const origName = r.resumeFileName || `${safeCandidate}.txt`;
    const ext = origName.includes(".") ? origName.split(".").pop() : "txt";
    const fileName = `${safeCandidate}_${r.id.slice(0, 8)}.${ext}`;

    if (r.resumeBase64) {
      folder?.file(fileName, r.resumeBase64, { base64: true });
    } else if (r.resumeTextSnippet) {
      folder?.file(`${safeCandidate}_${r.id.slice(0, 8)}.txt`, r.resumeTextSnippet);
    }
  }

  const zipBase64 = await zip.generateAsync({ type: "base64", compression: "DEFLATE" });
  return {
    zipBase64,
    fileName: `Vyntyra_Resume_Audits_${date}.zip`,
    totalCount: records.length,
    shortlistedCount: records.filter((r) => r.isShortlisted).length,
  };
}

export const screenAndSaveResumeFn = createServerFn({ method: "POST" })
  .inputValidator(
    (d: {
      fullName: string;
      email: string;
      phone: string;
      appliedRole: string;
      domain: string;
      resumeFileName?: string;
      resumeMimeType?: string;
      resumeBase64?: string;
      resumeText?: string;
      screenedByName?: string;
      autoEmailOnShortlist?: boolean;
      date?: string;
    }) => d
  )
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    const todayDate = data.date || getTodayIstDate();
    const auditId = crypto.randomUUID();
    const cleanEmail = data.email.trim().toLowerCase();
    const extractedText =
      (data.resumeText || "").trim() || decodeBase64ToTextFallback(data.resumeBase64);

    if (!data.fullName.trim() || !cleanEmail || !data.appliedRole.trim()) {
      throw new Error("Full Name, Email, and Applied Role are required.");
    }

    // 1. Evaluate resume with AI Gateway
    let aiResult: AiScreeningOutput;
    try {
      const prompt = `Evaluate this candidate's resume for the applied role and domain at Vyntyra Consultancy Services, benchmarked against current global IT & software industry hiring standards.

APPLIED ROLE: ${data.appliedRole}
APPLIED DOMAIN: ${data.domain}
CANDIDATE NAME: ${data.fullName}

RESUME CONTENT:
${extractedText.slice(0, 12000) || `Filename: ${data.resumeFileName || "Resume"}`}

Analyze thoroughly:
1. How well the candidate's skills, experience, and projects match the applied role and domain.
2. Current global IT/software market trends for "${data.appliedRole}" (what top IT companies expect in 2026).
3. Required industry skills vs. missing skills in this candidate's resume/projects.

Return strictly valid JSON with this exact schema:
{
  "matchScore": <integer 0-100>,
  "isShortlisted": <boolean, true if matchScore >= 65 and core skills fit the role>,
  "verdict": <"SHORTLISTED" | "NEEDS_REVIEW" | "NOT_SUITABLE">,
  "summary": "<comprehensive 3-4 sentence assessment covering role fit, technical depth, and hiring recommendation>",
  "strengths": ["<strength 1>", "<strength 2>", "<strength 3>", "<strength 4>"],
  "gaps": ["<gap 1>", "<gap 2>", "<gap 3>"],
  "marketTrends": "<2-3 sentences on how IT companies globally are hiring for this role right now and emerging stack expectations>",
  "requiredIndustrySkills": ["<must-have skill 1>", "<must-have skill 2>", "<must-have skill 3>", "<must-have skill 4>", "<must-have skill 5>"],
  "missingSkills": ["<missing skill or tool 1>", "<missing skill or tool 2>", "<missing skill or tool 3>"],
  "projectAlignmentNotes": "<2 sentences evaluating whether the candidate's listed projects demonstrate production-ready skills for this role or what project gaps exist>"
}`;

      const res = await generateAiJson<AiScreeningOutput>({
        provider: "auto",
        model: "gemini-2.5-flash",
        openRouterModel: "google/gemini-2.5-flash",
        temperature: 0.2,
        systemInstruction:
          "You are an expert global IT technical recruiter, market intelligence analyst, and ATS evaluator. Benchmark every resume against real-world software/IT company hiring trends and explicitly identify missing skills and project gaps.",
        prompt,
      });

      const score = Math.max(0, Math.min(100, Math.round(Number(res.data?.matchScore ?? 0))));
      const isShortlisted =
        typeof res.data?.isShortlisted === "boolean" ? res.data.isShortlisted : score >= 65;
      aiResult = {
        matchScore: score,
        isShortlisted,
        verdict:
          res.data?.verdict === "SHORTLISTED" ||
          res.data?.verdict === "NEEDS_REVIEW" ||
          res.data?.verdict === "NOT_SUITABLE"
            ? res.data.verdict
            : isShortlisted
            ? "SHORTLISTED"
            : score >= 50
            ? "NEEDS_REVIEW"
            : "NOT_SUITABLE",
        summary: res.data?.summary || "Evaluation completed.",
        strengths: Array.isArray(res.data?.strengths) ? res.data.strengths.slice(0, 6) : [],
        gaps: Array.isArray(res.data?.gaps) ? res.data.gaps.slice(0, 6) : [],
        marketTrends: res.data?.marketTrends || "",
        requiredIndustrySkills: Array.isArray(res.data?.requiredIndustrySkills)
          ? res.data.requiredIndustrySkills.slice(0, 8)
          : [],
        missingSkills: Array.isArray(res.data?.missingSkills)
          ? res.data.missingSkills.slice(0, 8)
          : [],
        projectAlignmentNotes: res.data?.projectAlignmentNotes || "",
      };
    } catch (aiErr: any) {
      console.warn("[resume-screener] AI gateway fallback triggered:", aiErr?.message);
      aiResult = deterministicFallbackScreening(data.appliedRole, data.domain, extractedText);
    }

    // 2. Upload resume file to Supabase Storage (if base64 provided)
    let resumeUrl: string | null = null;
    if (data.resumeBase64) {
      try {
        const safeName = (data.resumeFileName || "resume.pdf").replace(/[^a-zA-Z0-9._-]/g, "_");
        const storagePath = `resume-audits/${todayDate}/${auditId}-${safeName}`;
        const bytes = Buffer.from(data.resumeBase64, "base64");
        const { error: uploadErr } = await admin.storage
          .from("resumes")
          .upload(storagePath, bytes, {
            contentType: data.resumeMimeType || "application/pdf",
            upsert: true,
          });
        if (!uploadErr) {
          const { data: pubData } = admin.storage.from("resumes").getPublicUrl(storagePath);
          resumeUrl = pubData?.publicUrl || storagePath;
        }
      } catch (storageErr: any) {
        console.warn("[resume-screener] storage upload skipped:", storageErr?.message);
      }
    }

    // 3. If shortlisted, auto-insert into `applications` and send Resend confirmation email
    let applicationId: string | null = null;
    let emailSent = false;

    if (aiResult.isShortlisted) {
      applicationId = crypto.randomUUID();
      const fullInsert: Record<string, any> = {
        id: applicationId,
        full_name: data.fullName.trim(),
        email: cleanEmail,
        phone: data.phone.trim() || "N/A",
        role_applied: data.appliedRole.trim(),
        position: data.appliedRole.trim(),
        domain: data.domain.trim() || data.appliedRole.trim(),
        sub_domain: data.appliedRole.trim(),
        resume_path: resumeUrl || data.resumeFileName || null,
        status: "shortlisted",
        skills: aiResult.strengths.join(", "),
        experience_summary: `[AI Screened ${aiResult.matchScore}%] ${aiResult.summary}`,
      };

      const { error: insErr } = await admin.from("applications").insert([fullInsert]);
      if (insErr) {
        console.warn("[resume-screener] full application insert fallback:", insErr.message);
        const minimalInsert = {
          id: applicationId,
          full_name: data.fullName.trim(),
          email: cleanEmail,
          phone: data.phone.trim() || "N/A",
          role_applied: data.appliedRole.trim(),
          position: data.appliedRole.trim(),
          status: "shortlisted",
        };
        const { error: minErr } = await admin.from("applications").insert([minimalInsert]);
        if (minErr) {
          console.error("[resume-screener] minimal application insert failed:", minErr.message);
          applicationId = null;
        }
      }

      if (data.autoEmailOnShortlist === true && applicationId) {
        try {
          const { notifyAdminOfApplication } = await import("./notify.server");
          await notifyAdminOfApplication({
            applicationId,
            fullName: data.fullName.trim(),
            email: cleanEmail,
            phone: data.phone.trim() || "N/A",
            roleApplied: data.appliedRole.trim(),
            domain: data.domain.trim() || undefined,
            subDomain: data.appliedRole.trim(),
            hasResume: Boolean(resumeUrl || data.resumeFileName),
          });
          emailSent = true;
        } catch (emailErr: any) {
          console.warn("[resume-screener] confirmation email skipped:", emailErr?.message);
        }

        try {
          const { insertNotification } = await import("./notifications.functions");
          await insertNotification({
            type: "new_application",
            title: "AI Shortlisted Candidate Added",
            message: `${data.fullName.trim()} (${aiResult.matchScore}% match) shortlisted for ${data.appliedRole.trim()} by ${data.screenedByName || "Employee"}.`,
            metadata: { applicationId, email: cleanEmail, matchScore: aiResult.matchScore },
          });
        } catch {}
      }
    }

    // 4. Save day-wise audit record in site_settings (`resume_audits_<YYYY-MM-DD>`)
    const settingId = `resume_audits_${todayDate}`;
    const { data: existingRow } = await admin
      .from("site_settings")
      .select("value")
      .eq("id", settingId)
      .maybeSingle();

    let list: ResumeAuditRecord[] = [];
    if (existingRow?.value) {
      try {
        const parsed = JSON.parse(existingRow.value);
        if (Array.isArray(parsed)) list = parsed;
      } catch {}
    }

    const record: ResumeAuditRecord = {
      id: auditId,
      date: todayDate,
      fullName: data.fullName.trim(),
      email: cleanEmail,
      phone: data.phone.trim(),
      appliedRole: data.appliedRole.trim(),
      domain: data.domain.trim(),
      resumeFileName: data.resumeFileName || `${data.fullName.trim()}.txt`,
      resumeMimeType: data.resumeMimeType || "text/plain",
      resumeUrl,
      // Keep base64 (capped at ~1.5MB) so daily ZIP archive always includes the actual resume file
      resumeBase64:
        data.resumeBase64 && data.resumeBase64.length <= 2_100_000 ? data.resumeBase64 : null,
      resumeTextSnippet: extractedText.slice(0, 4000),
      matchScore: aiResult.matchScore,
      isShortlisted: aiResult.isShortlisted,
      verdict: aiResult.verdict,
      summary: aiResult.summary,
      strengths: aiResult.strengths,
      gaps: aiResult.gaps,
      marketTrends: aiResult.marketTrends,
      requiredIndustrySkills: aiResult.requiredIndustrySkills,
      missingSkills: aiResult.missingSkills,
      projectAlignmentNotes: aiResult.projectAlignmentNotes,
      applicationId,
      emailSent,
      hrDecision: aiResult.isShortlisted ? "PENDING" : "PENDING",
      screenedByName: data.screenedByName || "Employee",
      screenedAt: new Date().toISOString(),
    };

    list.unshift(record);

    const { error: saveErr } = await admin.from("site_settings").upsert(
      {
        id: settingId,
        enabled: true,
        value: JSON.stringify(list),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );

    if (saveErr) {
      throw new Error(`Failed to save day-wise resume audit: ${saveErr.message}`);
    }

    const { resumeBase64: _omit, ...clientRecord } = record;
    return {
      success: true,
      record: { ...clientRecord, hasFile: Boolean(record.resumeBase64 || record.resumeUrl) },
    };
  });

export const listDailyResumeAuditsFn = createServerFn({ method: "GET" })
  .inputValidator((d: { date?: string }) => d)
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    const targetDate = data?.date || getTodayIstDate();
    const settingId = `resume_audits_${targetDate}`;
    const { data: row } = await admin
      .from("site_settings")
      .select("value")
      .eq("id", settingId)
      .maybeSingle();

    let records: ResumeAuditRecord[] = [];
    if (row?.value) {
      try {
        const parsed = JSON.parse(row.value);
        if (Array.isArray(parsed)) records = parsed;
      } catch {}
    }

    return {
      date: targetDate,
      records: records.map(({ resumeBase64, ...rest }) => ({
        ...rest,
        hasFile: Boolean(resumeBase64 || rest.resumeUrl),
      })),
    };
  });

export const deleteResumeAuditFn = createServerFn({ method: "POST" })
  .inputValidator((d: { date: string; auditId: string }) => d)
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    const settingId = `resume_audits_${data.date}`;
    const { data: row } = await admin
      .from("site_settings")
      .select("value")
      .eq("id", settingId)
      .maybeSingle();

    if (!row?.value) return { success: true };
    let records: ResumeAuditRecord[] = [];
    try {
      records = JSON.parse(row.value);
    } catch {}

    const filtered = records.filter((r) => r.id !== data.auditId);
    await admin.from("site_settings").upsert(
      {
        id: settingId,
        enabled: true,
        value: JSON.stringify(filtered),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );
    return { success: true };
  });

export const buildDailyResumeZipFn = createServerFn({ method: "POST" })
  .inputValidator((d: { date?: string }) => d)
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    const targetDate = data?.date || getTodayIstDate();
    const { data: row } = await admin
      .from("site_settings")
      .select("value")
      .eq("id", `resume_audits_${targetDate}`)
      .maybeSingle();

    let records: ResumeAuditRecord[] = [];
    if (row?.value) {
      try {
        records = JSON.parse(row.value);
      } catch {}
    }

    if (records.length === 0) {
      throw new Error(`No resume audits found for ${targetDate}.`);
    }

    return createDailyZipArchive(targetDate, records);
  });

export const sendDailyResumeZipToAdminFn = createServerFn({ method: "POST" })
  .inputValidator((d: { date?: string; recipientEmail?: string }) => d)
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    const targetDate = data?.date || getTodayIstDate();
    const { data: row } = await admin
      .from("site_settings")
      .select("value")
      .eq("id", `resume_audits_${targetDate}`)
      .maybeSingle();

    let records: ResumeAuditRecord[] = [];
    if (row?.value) {
      try {
        records = JSON.parse(row.value);
      } catch {}
    }

    if (records.length === 0) {
      throw new Error(`No resume audits recorded for ${targetDate} to email.`);
    }

    const archive = await createDailyZipArchive(targetDate, records);
    const resendKey = getEnv("RESEND_API_KEY");
    if (!resendKey) {
      throw new Error("RESEND_API_KEY is not configured.");
    }

    const recipients = data?.recipientEmail?.trim()
      ? [data.recipientEmail.trim()]
      : ["hr@vyntyraconsultancyservices.in", "jamianil37@gmail.com"];

    const tableRows = records
      .map(
        (r) => `
        <tr>
          <td style="padding:8px;border:1px solid #e2e8f0;font-weight:600;">${r.fullName}</td>
          <td style="padding:8px;border:1px solid #e2e8f0;">${r.appliedRole} (${r.domain})</td>
          <td style="padding:8px;border:1px solid #e2e8f0;text-align:center;font-weight:700;">${r.matchScore}%</td>
          <td style="padding:8px;border:1px solid #e2e8f0;text-align:center;color:${r.isShortlisted ? "#047857" : "#b91c1c"};font-weight:700;">${r.verdict}</td>
          <td style="padding:8px;border:1px solid #e2e8f0;">${r.phone || r.email}</td>
        </tr>`
      )
      .join("");

    const html = `
      <div style="font-family:Arial,sans-serif;max-width:720px;margin:0 auto;color:#0f172a;">
        <div style="background:#0f172a;color:#fff;padding:20px 24px;border-radius:10px 10px 0 0;">
          <h2 style="margin:0;font-size:18px;">Vyntyra Consultancy Services — Daily AI Resume Audit Digest</h2>
          <p style="margin:6px 0 0;font-size:13px;color:#cbd5e1;">Date: ${targetDate} · Total Screened: ${archive.totalCount} · Shortlisted: ${archive.shortlistedCount}</p>
        </div>
        <div style="padding:20px 24px;border:1px solid #e2e8f0;border-top:none;border-radius:0 0 10px 10px;">
          <p style="font-size:14px;">Attached is the day-wise archive <strong>${archive.fileName}</strong> containing the CSV audit report and all candidate resumes screened on <strong>${targetDate}</strong>.</p>
          <table style="width:100%;border-collapse:collapse;font-size:12px;margin-top:14px;">
            <thead>
              <tr style="background:#f8fafc;">
                <th style="padding:8px;border:1px solid #e2e8f0;text-align:left;">Candidate</th>
                <th style="padding:8px;border:1px solid #e2e8f0;text-align:left;">Role & Domain</th>
                <th style="padding:8px;border:1px solid #e2e8f0;text-align:center;">Score</th>
                <th style="padding:8px;border:1px solid #e2e8f0;text-align:center;">Verdict</th>
                <th style="padding:8px;border:1px solid #e2e8f0;text-align:left;">Contact</th>
              </tr>
            </thead>
            <tbody>${tableRows}</tbody>
          </table>
        </div>
      </div>
    `;

    const resend = new Resend(resendKey);
    const { data: mailData, error: mailErr } = await resend.emails.send({
      from: "Vyntyra AI Recruitment <noreply@vyntyraconsultancyservices.in>",
      to: recipients,
      subject: `Daily AI Resume Audit Report (${targetDate}) — ${archive.shortlistedCount}/${archive.totalCount} Shortlisted`,
      html,
      attachments: [
        {
          filename: archive.fileName,
          content: Buffer.from(archive.zipBase64, "base64"),
        },
      ],
    });

    if (mailErr) {
      throw new Error(`Failed to email daily ZIP report: ${mailErr.message}`);
    }

    return {
      success: true,
      emailId: mailData?.id || null,
      recipients,
      fileName: archive.fileName,
      totalCount: archive.totalCount,
      shortlistedCount: archive.shortlistedCount,
    };
  });

export const updateResumeAuditDecisionFn = createServerFn({ method: "POST" })
  .inputValidator(
    (d: {
      date: string;
      auditId: string;
      decision: "APPROVED" | "REJECTED";
      reviewedByName?: string;
    }) => d
  )
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    const settingId = `resume_audits_${data.date}`;
    const { data: row } = await admin
      .from("site_settings")
      .select("value")
      .eq("id", settingId)
      .maybeSingle();

    if (!row?.value) {
      throw new Error(`No resume audits found for ${data.date}.`);
    }

    let records: ResumeAuditRecord[] = [];
    try {
      records = JSON.parse(row.value);
    } catch {}

    const target = records.find((r) => r.id === data.auditId);
    if (!target) {
      throw new Error("Resume audit record not found.");
    }

    const appStatus = data.decision === "APPROVED" ? "shortlisted" : "rejected";
    let applicationId = target.applicationId || null;

    if (applicationId) {
      await admin
        .from("applications")
        .update({ status: appStatus })
        .eq("id", applicationId);
    } else {
      applicationId = crypto.randomUUID();
      const fullInsert: Record<string, any> = {
        id: applicationId,
        full_name: target.fullName,
        email: target.email,
        phone: target.phone || "N/A",
        role_applied: target.appliedRole,
        position: target.appliedRole,
        domain: target.domain || target.appliedRole,
        sub_domain: target.appliedRole,
        resume_path: target.resumeUrl || target.resumeFileName || null,
        status: appStatus,
        skills: (target.strengths || []).join(", "),
        experience_summary: `[AI Screened ${target.matchScore}% · HR ${data.decision}] ${target.summary}`,
      };
      const { error: insErr } = await admin.from("applications").insert([fullInsert]);
      if (insErr) {
        const { error: minErr } = await admin.from("applications").insert([
          {
            id: applicationId,
            full_name: target.fullName,
            email: target.email,
            phone: target.phone || "N/A",
            role_applied: target.appliedRole,
            position: target.appliedRole,
            status: appStatus,
          },
        ]);
        if (minErr) applicationId = null;
      }
    }

    const updatedRecords = records.map((r) =>
      r.id === data.auditId
        ? {
            ...r,
            applicationId,
            hrDecision: data.decision,
            hrReviewedBy: data.reviewedByName || "HR / Employee",
            hrReviewedAt: new Date().toISOString(),
            isShortlisted: data.decision === "APPROVED",
            verdict: (data.decision === "APPROVED" ? "SHORTLISTED" : "NOT_SUITABLE") as ResumeAuditRecord["verdict"],
          }
        : r
    );

    const { error: saveErr } = await admin.from("site_settings").upsert(
      {
        id: settingId,
        enabled: true,
        value: JSON.stringify(updatedRecords),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );
    if (saveErr) throw new Error(saveErr.message);

    return {
      success: true,
      decision: data.decision,
      applicationId,
    };
  });

export interface ApplicationAiAuditResult {
  applicationId: string;
  fullName: string;
  email: string;
  phone: string;
  appliedRole: string;
  domain: string;
  matchScore: number;
  isShortlisted: boolean;
  verdict: "SHORTLISTED" | "NEEDS_REVIEW" | "NOT_SUITABLE";
  summary: string;
  strengths: string[];
  gaps: string[];
  requiredIndustrySkills: string[];
  missingSkills: string[];
  marketTrends: string;
  projectAlignmentNotes: string;
  auditedAt: string;
}

export const getStoredApplicationAuditFn = createServerFn({ method: "POST" })
  .inputValidator((d: { applicationId: string }) => d)
  .handler(async ({ data }): Promise<{ audit: ApplicationAiAuditResult | null }> => {
    const admin = getAdminClient();
    const { data: row } = await admin
      .from("site_settings")
      .select("value")
      .eq("id", `app_ai_audit_${data.applicationId}`)
      .maybeSingle();
    if (!row?.value) return { audit: null };
    try {
      return { audit: JSON.parse(String(row.value)) as ApplicationAiAuditResult };
    } catch {
      return { audit: null };
    }
  });

export const auditStoredApplicationFn = createServerFn({ method: "POST" })
  .inputValidator((d: { applicationId: string }) => d)
  .handler(async ({ data }): Promise<{ audit: ApplicationAiAuditResult }> => {
    const admin = getAdminClient();
    const { data: app, error } = await admin
      .from("applications")
      .select("*")
      .eq("id", data.applicationId)
      .single();
    if (error || !app) throw new Error(error?.message || "Application not found");

    const fullName = String(app.full_name || "Candidate");
    const email = String(app.email || "");
    const phone = String(app.phone || "N/A");
    const appliedRole = String(app.role_applied || app.position || app.opportunity_type || "Intern");
    const domain = String(app.domain || app.sub_domain || "Technology & Software");

    let resumeText = "";
    if (app.resume_path) {
      try {
        const { data: fileBlob } = await admin.storage.from("resumes").download(String(app.resume_path));
        if (fileBlob) {
          const buf = Buffer.from(await fileBlob.arrayBuffer());
          resumeText = decodeBase64ToTextFallback(buf.toString("base64"));
        }
      } catch {
        // fallback to application metadata below
      }
    }

    const combinedContext = [
      `Applicant Name: ${fullName}`,
      `Email: ${email}`,
      `Phone: ${phone}`,
      `Applied Role: ${appliedRole}`,
      `Domain / Specialization: ${domain}`,
      app.sub_domain ? `Sub-Domain: ${app.sub_domain}` : "",
      app.years_experience ? `Experience: ${app.years_experience}` : "",
      app.message ? `Cover Letter / Message: ${app.message}` : "",
      resumeText ? `Extracted Resume Content:\n${resumeText}` : "Resume binary uploaded; evaluate metadata + available tokens.",
    ]
      .filter(Boolean)
      .join("\n");

    let aiOut: AiScreeningOutput;
    try {
      const prompt = `You are an expert Technical Recruiter & IT Industry Benchmarker at Vyntyra Consultancy Services.
Audit this received job/internship application against current IT industry requirements for "${appliedRole}" in the "${domain}" domain.

APPLICATION & RESUME DATA:
${combinedContext.slice(0, 12000)}

Return strict JSON matching:
{
  "matchScore": <integer 0-100>,
  "isShortlisted": <boolean true if matchScore >= 65>,
  "verdict": <"SHORTLISTED" | "NEEDS_REVIEW" | "NOT_SUITABLE">,
  "summary": "<concise 2-3 sentence evaluation of candidate fit, role alignment, and industry readiness>",
  "strengths": ["<matched skill or strength found in resume/profile>"],
  "gaps": ["<notable gap>"],
  "requiredIndustrySkills": ["<6-8 key skills currently required in the IT industry for this exact role & domain>"],
  "missingSkills": ["<industry-required skills that are missing or weak in the candidate's resume>"],
  "marketTrends": "<1-2 sentences on current industry expectations for this role>",
  "projectAlignmentNotes": "<brief note on portfolio/experience alignment>"
}`;
      aiOut = await generateAiJson<AiScreeningOutput>(prompt, {
        temperature: 0.2,
        maxTokens: 1100,
      });
    } catch {
      aiOut = deterministicFallbackScreening(appliedRole, domain, combinedContext);
    }

    const audit: ApplicationAiAuditResult = {
      applicationId: data.applicationId,
      fullName,
      email,
      phone,
      appliedRole,
      domain,
      matchScore: Math.max(0, Math.min(100, Math.round(Number(aiOut.matchScore) || 50))),
      isShortlisted: Boolean(aiOut.isShortlisted),
      verdict: aiOut.verdict || (aiOut.matchScore >= 65 ? "SHORTLISTED" : aiOut.matchScore >= 50 ? "NEEDS_REVIEW" : "NOT_SUITABLE"),
      summary: String(aiOut.summary || ""),
      strengths: Array.isArray(aiOut.strengths) ? aiOut.strengths.slice(0, 8) : [],
      gaps: Array.isArray(aiOut.gaps) ? aiOut.gaps.slice(0, 6) : [],
      requiredIndustrySkills: Array.isArray(aiOut.requiredIndustrySkills) ? aiOut.requiredIndustrySkills.slice(0, 8) : [],
      missingSkills: Array.isArray(aiOut.missingSkills) ? aiOut.missingSkills.slice(0, 8) : [],
      marketTrends: String(aiOut.marketTrends || ""),
      projectAlignmentNotes: String(aiOut.projectAlignmentNotes || ""),
      auditedAt: new Date().toISOString(),
    };

    await admin.from("site_settings").upsert(
      {
        id: `app_ai_audit_${data.applicationId}`,
        enabled: true,
        value: JSON.stringify(audit),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );

    return { audit };
  });

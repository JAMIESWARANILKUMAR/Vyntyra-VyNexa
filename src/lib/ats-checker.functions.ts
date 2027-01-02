import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { GoogleGenAI } from "@google/genai";
import { getAiGatewayConfig } from "@/lib/ai-gateway";

export interface AtsMissingKeyword {
  keyword: string;
  importance: "Critical" | "High" | "Nice to Have";
  reason: string;
}

export interface AtsSectionDiagnostic {
  section: string;
  status: "Strong" | "Needs Work" | "Missing";
  score: number;
  feedback: string;
}

export interface AtsActionableSuggestion {
  priority: "Critical" | "High" | "Medium";
  title: string;
  issue: string;
  fixExample: string;
}

export interface AtsRecommendedCourse {
  title: string;
  provider: string;
  skillCovered: string;
  duration: string;
  level: "Beginner" | "Intermediate" | "Advanced";
  reason: string;
}

export interface AtsScoreResult {
  overallScore: number;
  verdict: "Strong ATS Match" | "Competitive Fit" | "Needs Optimization" | "High Rejection Risk";
  targetRoleSummary: string;
  executiveSummary: string;
  focusScores: {
    keywordMatch: number;
    formattingParseability: number;
    impactQuantification: number;
    experienceRelevance: number;
    educationAndCompleteness: number;
  };
  matchedKeywords: string[];
  missingKeywords: AtsMissingKeyword[];
  sectionDiagnostics: AtsSectionDiagnostic[];
  actionableSuggestions: AtsActionableSuggestion[];
  recommendedCourses: AtsRecommendedCourse[];
  modelUsed: string;
}

function extractJsonObject(raw: string): any {
  const cleaned = raw
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error("AI returned invalid JSON structure.");
  }
}

function clampScore(val: any, fallback = 50): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n)));
}

/**
 * Public PDF OCR fallback using Google Gemini API key so scanned/Canva resumes
 * work seamlessly on the public homepage without requiring login.
 */
export const extractPublicResumeTextWithGeminiFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        fileName: z.string().min(1),
        pageImages: z.array(z.string()).optional(),
        fileBase64: z.string().optional(),
      })
      .parse(d)
  )
  .handler(async ({ data }): Promise<{ text: string; error?: string }> => {
    const { geminiKey, hasPrimary } = getAiGatewayConfig();
    if (!hasPrimary) {
      return { text: "", error: "Gemini API key is not configured on the server." };
    }

    const ai = new GoogleGenAI({ apiKey: geminiKey });
    const geminiModels = [
      "gemini-2.5-flash",
      "gemini-2.0-flash",
      "gemini-flash-latest",
      "gemini-3-flash-preview",
    ];

    const parts: any[] = [
      {
        text: `Extract ALL text from this resume "${data.fileName}" cleanly in plain text, preserving headings, contact info, skills, experience, projects, education, and certifications.`,
      },
    ];

    if (data.fileBase64) {
      const cleanB64 = data.fileBase64.includes(",") ? data.fileBase64.split(",")[1] : data.fileBase64;
      if (cleanB64) {
        parts.push({ inlineData: { mimeType: "application/pdf", data: cleanB64 } });
      }
    } else if (data.pageImages && data.pageImages.length > 0) {
      for (const img of data.pageImages.slice(0, 5)) {
        const imgB64 = img.includes(",") ? img.split(",")[1] : img;
        if (imgB64) {
          parts.push({ inlineData: { mimeType: "image/jpeg", data: imgB64 } });
        }
      }
    } else {
      return { text: "", error: "No readable PDF pages or binary payload provided." };
    }

    let lastErr = "";
    for (const model of geminiModels) {
      try {
        const resp = await ai.models.generateContent({ model, contents: parts });
        const txt = resp.text?.trim() || "";
        if (txt.length >= 25) return { text: txt };
      } catch (err: any) {
        lastErr = err?.message || String(err);
      }
    }

    return { text: "", error: lastErr || "Unable to extract text from scanned PDF." };
  });

/**
 * Public Corporate-Grade AI ATS Resume Score Checker powered by Google Gemini API.
 */
export const analyzePublicResumeAtsFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        resumeText: z.string().min(40, "Resume text is too short to evaluate."),
        resumeFileName: z.string().optional(),
        mode: z.enum(["company_jd", "vynexa_domain"]),
        companyName: z.string().optional(),
        jobDescription: z.string().optional(),
        vynexaDomain: z.string().optional(),
        vynexaSubdomain: z.string().optional(),
      })
      .parse(d)
  )
  .handler(async ({ data }): Promise<AtsScoreResult> => {
    const { geminiKey, hasPrimary } = getAiGatewayConfig();
    if (!hasPrimary) {
      throw new Error("Google Gemini API key is not configured.");
    }

    const targetContext =
      data.mode === "company_jd"
        ? `TARGET MODE: External Corporate Application
COMPANY NAME: ${data.companyName?.trim() || "Unspecified Enterprise"}
JOB DESCRIPTION (JD):
${(data.jobDescription || "").trim().slice(0, 6000) || "General industry benchmark for the candidate's primary role."}`
        : `TARGET MODE: VyNexa / Vyntyra Consultancy Services Domain Benchmark
SELECTED DOMAIN: ${data.vynexaDomain?.trim() || "Engineering & Technology"}
SELECTED SPECIALIZATION: ${data.vynexaSubdomain?.trim() || "General Track"}
COMPANY STANDARD: Vyntyra Consultancy Services Pvt. Ltd. enterprise internship & full-time engineering/corporate hiring bar.`;

    const prompt = `You are an enterprise Applicant Tracking System (ATS) engine modeled on Workday, Greenhouse, Lever, and Taleo used by top corporate recruiters (Google, Microsoft, TCS, Infosys, Accenture, Deloitte, and high-growth startups).

Perform a strict, realistic, 100% evidence-based ATS audit of the candidate's resume against the target below. Do NOT inflate scores—grade strictly like a real corporate ATS parser and technical/HR screener.

${targetContext}

CANDIDATE RESUME (${data.resumeFileName || "Uploaded Resume"}):
"""
${data.resumeText.slice(0, 14000)}
"""

Return ONLY valid JSON matching this exact schema (no markdown fences, no commentary):
{
  "overallScore": <integer 0-100>,
  "verdict": "<Strong ATS Match | Competitive Fit | Needs Optimization | High Rejection Risk>",
  "targetRoleSummary": "<1 sentence describing what target role/company/domain this was scored against>",
  "executiveSummary": "<3-4 crisp sentences summarizing ATS readiness, biggest strengths, and primary rejection risks>",
  "focusScores": {
    "keywordMatch": <integer 0-100>,
    "formattingParseability": <integer 0-100>,
    "impactQuantification": <integer 0-100>,
    "experienceRelevance": <integer 0-100>,
    "educationAndCompleteness": <integer 0-100>
  },
  "matchedKeywords": ["<exact skill/tool/keyword present in resume>", ...],
  "missingKeywords": [
    {
      "keyword": "<missing required skill/tool/concept>",
      "importance": "<Critical | High | Nice to Have>",
      "reason": "<why corporate ATS filters look for this>"
    }
  ],
  "sectionDiagnostics": [
    {
      "section": "<Contact & Links | Professional Summary | Technical & Core Skills | Experience & Projects | Education & Certifications>",
      "status": "<Strong | Needs Work | Missing>",
      "score": <integer 0-100>,
      "feedback": "<specific observation from the resume>"
    }
  ],
  "actionableSuggestions": [
    {
      "priority": "<Critical | High | Medium>",
      "title": "<short action title>",
      "issue": "<exact gap found in this resume>",
      "fixExample": "<concrete rewritten bullet or exact fix to apply>"
    }
  ],
  "recommendedCourses": [
    {
      "title": "<specific course or certification name>",
      "provider": "<Coursera | NPTEL | Google | AWS | Microsoft Learn | freeCodeCamp | Udemy | Vyntyra Academy>",
      "skillCovered": "<missing skill this course bridges>",
      "duration": "<e.g. 4 weeks / 12 hours>",
      "level": "<Beginner | Intermediate | Advanced>",
      "reason": "<how completing this boosts ATS score for the target role>"
    }
  ]
}

Rules:
- Provide 8-18 matchedKeywords (only ones actually present in the resume!).
- Provide 4-10 missingKeywords relevant to the JD or domain.
- Provide all 5 sectionDiagnostics.
- Provide 4-6 actionableSuggestions with concrete fixExample rewrites.
- Provide 3-6 recommendedCourses tailored to the missing skills/gaps.
- overallScore must be consistent with the weighted average of focusScores (approx: keywordMatch 35%, experienceRelevance 25%, impactQuantification 20%, formattingParseability 10%, educationAndCompleteness 10%).`;

    const ai = new GoogleGenAI({ apiKey: geminiKey });
    const geminiModels = [
      "gemini-2.5-flash",
      "gemini-2.0-flash",
      "gemini-flash-latest",
      "gemini-3-flash-preview",
    ];

    let parsed: any = null;
    let modelUsed = "";
    let lastError = "";

    for (const model of geminiModels) {
      try {
        const resp = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            responseMimeType: "application/json",
            temperature: 0.15,
          },
        });
        const raw = resp.text?.trim() || "";
        if (!raw) continue;
        parsed = extractJsonObject(raw);
        modelUsed = model;
        break;
      } catch (err: any) {
        lastError = err?.message || String(err);
        console.warn(`[analyzePublicResumeAtsFn] Gemini model ${model} failed:`, lastError);
      }
    }

    if (!parsed) {
      throw new Error(`Gemini ATS analysis failed: ${lastError || "Please try again in a moment."}`);
    }

    const focus = {
      keywordMatch: clampScore(parsed?.focusScores?.keywordMatch, 50),
      formattingParseability: clampScore(parsed?.focusScores?.formattingParseability, 65),
      impactQuantification: clampScore(parsed?.focusScores?.impactQuantification, 45),
      experienceRelevance: clampScore(parsed?.focusScores?.experienceRelevance, 50),
      educationAndCompleteness: clampScore(parsed?.focusScores?.educationAndCompleteness, 70),
    };

    const computedWeighted = Math.round(
      focus.keywordMatch * 0.35 +
        focus.experienceRelevance * 0.25 +
        focus.impactQuantification * 0.2 +
        focus.formattingParseability * 0.1 +
        focus.educationAndCompleteness * 0.1
    );
    const overallScore = clampScore(parsed?.overallScore, computedWeighted);

    const verdict: AtsScoreResult["verdict"] =
      overallScore >= 80
        ? "Strong ATS Match"
        : overallScore >= 65
        ? "Competitive Fit"
        : overallScore >= 45
        ? "Needs Optimization"
        : "High Rejection Risk";

    return {
      overallScore,
      verdict,
      targetRoleSummary: String(
        parsed?.targetRoleSummary ||
          (data.mode === "company_jd"
            ? `${data.companyName || "Target Company"} Job Description`
            : `${data.vynexaDomain || "VyNexa"} — ${data.vynexaSubdomain || "Track"}`)
      ),
      executiveSummary: String(parsed?.executiveSummary || "ATS evaluation complete."),
      focusScores: focus,
      matchedKeywords: Array.isArray(parsed?.matchedKeywords)
        ? parsed.matchedKeywords.map((k: any) => String(k)).filter(Boolean).slice(0, 20)
        : [],
      missingKeywords: Array.isArray(parsed?.missingKeywords)
        ? parsed.missingKeywords.slice(0, 12).map((m: any) => ({
            keyword: String(m?.keyword || ""),
            importance:
              m?.importance === "Critical" || m?.importance === "Nice to Have" ? m.importance : "High",
            reason: String(m?.reason || "Expected by corporate ATS filters for this role."),
          }))
        : [],
      sectionDiagnostics: Array.isArray(parsed?.sectionDiagnostics)
        ? parsed.sectionDiagnostics.slice(0, 6).map((s: any) => ({
            section: String(s?.section || "Resume Section"),
            status: s?.status === "Strong" || s?.status === "Missing" ? s.status : "Needs Work",
            score: clampScore(s?.score, 60),
            feedback: String(s?.feedback || ""),
          }))
        : [],
      actionableSuggestions: Array.isArray(parsed?.actionableSuggestions)
        ? parsed.actionableSuggestions.slice(0, 8).map((a: any) => ({
            priority: a?.priority === "Critical" || a?.priority === "Medium" ? a.priority : "High",
            title: String(a?.title || "Optimize Section"),
            issue: String(a?.issue || ""),
            fixExample: String(a?.fixExample || ""),
          }))
        : [],
      recommendedCourses: Array.isArray(parsed?.recommendedCourses)
        ? parsed.recommendedCourses.slice(0, 6).map((c: any) => ({
            title: String(c?.title || "Recommended Course"),
            provider: String(c?.provider || "Coursera / NPTEL"),
            skillCovered: String(c?.skillCovered || "Core Skill"),
            duration: String(c?.duration || "Self-paced"),
            level:
              c?.level === "Beginner" || c?.level === "Advanced" ? c.level : "Intermediate",
            reason: String(c?.reason || "Bridges missing ATS skill requirement."),
          }))
        : [],
      modelUsed,
    };
  });

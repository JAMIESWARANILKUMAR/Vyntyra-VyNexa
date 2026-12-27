import { getEnv } from "@/lib/env";
import { createServerFn } from "@tanstack/react-start";
import { GoogleGenAI } from "@google/genai";
import { generateAiJson, getAiGatewayConfig } from "@/lib/ai-gateway";
import { z } from "zod";
import { getAdminClient } from "@/integrations/supabase/admin";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getOrSetCache, invalidateCache } from "@/lib/server-cache";

function normalizeCbtDeadlineIso(deadline?: string | null): string | null {
  if (!deadline || !String(deadline).trim()) return null;
  const raw = String(deadline).trim();
  const hasTz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw);
  const parsed = new Date(hasTz ? raw : `${raw}:00+05:30`.replace(/:00:00\+/, ":00+"));
  if (Number.isNaN(parsed.getTime())) return raw;
  return parsed.toISOString();
}

function formatCbtDeadlineIST(deadline?: string | null): string {
  if (!deadline) return "No expiration deadline (Continuous evaluation)";
  const d = new Date(deadline);
  if (Number.isNaN(d.getTime())) return String(deadline);
  return (
    d.toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      dateStyle: "medium",
      timeStyle: "short",
    }) + " IST"
  );
}

export const extractDocumentTextWithAiFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    fileName: z.string(),
    pageImages: z.array(z.string()).optional(),
    fileBase64: z.string().optional(),
  }).parse(d))
  .handler(async ({ data }) => {
    const gwConfig = getAiGatewayConfig();
    let lastErr = "";

    // 1. OpenRouter Vision on rendered PDF page images (works for Canva / scanned PDFs)
    if (data.pageImages && data.pageImages.length > 0 && gwConfig.hasSecondary) {
      try {
        const contentParts: any[] = [
          {
            type: "text",
            text: `Extract ALL readable text, headings, tasks, instructions, bullet points, and tables from these pages of "${data.fileName}". Return clean plain text preserving all structure and details.`,
          },
          ...data.pageImages.slice(0, 6).map((img) => ({
            type: "image_url",
            image_url: { url: img },
          })),
        ];
        const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${gwConfig.openRouterKey}`,
            "Content-Type": "application/json",
            "HTTP-Referer": "https://vyntyraconsultancyservices.in",
            "X-Title": "VyNexa Connect",
          },
          body: JSON.stringify({
            model: "google/gemini-2.5-flash",
            models: ["google/gemini-2.5-flash", "openai/gpt-4o-mini"],
            messages: [{ role: "user", content: contentParts }],
            max_tokens: 4096,
            temperature: 0.1,
          }),
        });
        if (res.ok) {
          const json = await res.json();
          const txt = json?.choices?.[0]?.message?.content?.trim() || "";
          if (txt.length > 20) return { text: txt };
        } else {
          lastErr = `OpenRouter HTTP ${res.status}`;
        }
      } catch (e: any) {
        lastErr = e?.message || String(e);
        console.warn("[extractDocumentTextWithAiFn] OpenRouter vision notice:", e);
      }
    }

    // 2. Gemini inlineData PDF + Vision OCR fallback across multiple Gemini models
    if (gwConfig.hasPrimary && (data.fileBase64 || (data.pageImages && data.pageImages.length > 0))) {
      const ai = new GoogleGenAI({ apiKey: gwConfig.geminiKey });
      const geminiModels = ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-flash-latest", "gemini-3-flash-preview"];
      const parts: any[] = [
        { text: `Extract ALL readable text, headings, tasks, instructions, bullet points, and tables from "${data.fileName}" cleanly. Preserve all details.` },
      ];

      if (data.fileBase64) {
        const cleanB64 = data.fileBase64.includes(",") ? data.fileBase64.split(",")[1] : data.fileBase64;
        if (cleanB64) {
          parts.push({ inlineData: { mimeType: "application/pdf", data: cleanB64 } });
        }
      } else if (data.pageImages && data.pageImages.length > 0) {
        for (const img of data.pageImages.slice(0, 6)) {
          const imgB64 = img.includes(",") ? img.split(",")[1] : img;
          if (imgB64) parts.push({ inlineData: { mimeType: "image/jpeg", data: imgB64 } });
        }
      }

      for (const m of geminiModels) {
        try {
          const resp = await ai.models.generateContent({
            model: m,
            contents: parts,
          });
          const txt = resp.text?.trim() || "";
          if (txt.length > 20) return { text: txt };
        } catch (e: any) {
          lastErr = e?.message || String(e);
          console.warn(`[extractDocumentTextWithAiFn] Gemini (${m}) OCR notice:`, e);
        }
      }
    }

    return { text: "", error: lastErr || undefined };
  });

export const matchHandbookAndReportForCbtFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    internName: z.string().optional(),
    internId: z.string().optional(),
    internDomain: z.string().optional(),
    handbookFileName: z.string().optional(),
    handbookText: z.string().min(1),
    taskReportFileName: z.string().optional(),
    taskReportText: z.string().min(1),
  }).parse(d))
  .handler(async ({ data }) => {
    const gwConfig = getAiGatewayConfig();
    const internLabel = data.internName
      ? `${data.internName}${data.internId ? ` (${data.internId})` : ""}${data.internDomain ? ` — Domain: ${data.internDomain}` : ""}`
      : "Intern";

    try {
      const prompt = `You are a Senior Domain Examiner at Vyntyra Consultancy Services.
Compare the provided HANDBOOK / TASK GUIDE against the INTERN'S SUBMITTED TASK REPORT.

=== INTERN ===
${internLabel}
Selected Domain: ${data.internDomain || "Infer strictly from the Task Report & Handbook"}

=== HANDBOOK / TASK GUIDE (${data.handbookFileName || "Handbook"}) ===
${data.handbookText.slice(0, 9000)}

=== INTERN SUBMITTED TASK REPORT (${data.taskReportFileName || "Task Report"}) ===
${data.taskReportText.slice(0, 9000)}

Tasks:
1. Identify the specific task/topic from the Handbook (e.g. "Task 1: ...") that corresponds to the Intern's submitted Task Report.
2. Determine if the Task Report matches that Handbook task/topic ("matched": true/false, "matchScore": 0-100).
3. Generate a crisp, domain-accurate Exam Title ("suggestedExamTitle") and Exam Description ("suggestedExamDescription") tailored strictly to the matched task topic and the intern's report (whether technical or non-technical).

Return strictly valid JSON:
{
  "matched": <boolean>,
  "matchScore": <0-100>,
  "matchedTaskTopic": "<exact task/topic name matched>",
  "suggestedExamTitle": "<concise exam title>",
  "suggestedExamDescription": "<2 sentence exam description grounded in the matched task and report>",
  "matchSummary": "<1-2 sentence explanation of how the task report aligns with the handbook>"
}`;

      const res = await generateAiJson<any>({
        provider: "gemini",
        model: "gemini-3-flash-preview",
        temperature: 0.2,
        maxTokens: 1200,
        prompt,
      });
      const out = res.data || {};
      return {
        matched: Boolean(out.matched ?? true),
        matchScore: Math.max(0, Math.min(100, Math.round(Number(out.matchScore) || 80))),
        matchedTaskTopic: String(out.matchedTaskTopic || data.taskReportFileName || "Matched Task Topic"),
        suggestedExamTitle: String(out.suggestedExamTitle || `CBT Assessment: ${data.taskReportFileName || "Task Report"}`),
        suggestedExamDescription: String(out.suggestedExamDescription || `Domain-specific CBT assessment evaluating ${internLabel}'s submitted task report against ${data.handbookFileName || "the Handbook"}.`),
        matchSummary: String(out.matchSummary || "Task report matched against handbook."),
      };
    } catch {
      const hbTokens = Array.from(new Set(data.handbookText.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4))).slice(0, 60);
      const repLower = data.taskReportText.toLowerCase();
      const hits = hbTokens.filter((w) => repLower.includes(w));
      const score = hbTokens.length ? Math.min(96, Math.max(30, Math.round((hits.length / Math.min(25, hbTokens.length)) * 100))) : 75;
      const firstTopicLine =
        data.taskReportText.split(/\r?\n/).map((l) => l.trim()).find((l) => l.length > 8 && l.length < 100) ||
        data.taskReportFileName ||
        "Submitted Task Report";
      return {
        matched: score >= 40,
        matchScore: score,
        matchedTaskTopic: firstTopicLine,
        suggestedExamTitle: `CBT Verification: ${firstTopicLine.slice(0, 60)}`,
        suggestedExamDescription: `Assessment grounded strictly in ${internLabel}'s submitted report (${data.taskReportFileName || "Task Report"}) and ${data.handbookFileName || "Task Handbook"}.`,
        matchSummary: `Matched ${hits.length} key concepts between the Handbook and Task Report.`,
      };
    }
  });

export const generateAiTestFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    taskContext: z.string(),
    documentText: z.string().optional(),
    handbookText: z.string().optional(),
    taskReportText: z.string().optional(),
    internName: z.string().optional(),
    internId: z.string().optional(),
    internDomain: z.string().optional(),
    modules: z.array(z.string()),
    questionCount: z.number().optional(),
    defaultTimeSeconds: z.number().optional()
  }).parse(d))
  .handler(async ({ data: args }) => {
    const targetCount = Number(args.questionCount) > 0 ? Number(args.questionCount) : 10;
    const defaultTimer = Number(args.defaultTimeSeconds) > 0 ? Number(args.defaultTimeSeconds) : 60;
    const modules = (args.modules && args.modules.length > 0) ? args.modules : ["mcq"];

    // 1. Stage 1: Deep Study of Handbook first, then Intern's Submitted Task Report
    let studyBrief = "";
    try {
      studyBrief = await studyHandbookAndTaskReport({
        handbookText: args.handbookText || args.taskContext,
        taskReportText: args.taskReportText || args.documentText || args.taskContext,
        internName: args.internName,
        internId: args.internId,
        internDomain: args.internDomain,
      });
    } catch (studyErr: any) {
      console.warn("[generateAiTestFn] Study phase notice:", studyErr?.message);
    }

    // 2. Stage 2: Attempt AI Generation strictly via Google Gemini AI (no garbage template fallback)
    if (targetCount <= 10) {
      const questions = await generateQuestionBatch({
        taskContext: args.taskContext,
        documentText: args.documentText,
        handbookText: args.handbookText,
        taskReportText: args.taskReportText,
        studyBrief,
        internName: args.internName,
        internId: args.internId,
        internDomain: args.internDomain,
        modules,
        count: targetCount,
        defaultTimer,
        batchIndex: 1,
        totalBatches: 1
      });
      if (!questions || questions.length === 0) {
        throw new Error("Gemini AI returned 0 questions. Please verify your Handbook & Task Report content.");
      }
      return { questions: questions.slice(0, targetCount) };
    } else {
      // Staggered batching (8 questions/call, max 2 concurrent) to avoid Gemini 429 RPM bursts & JSON truncation
      const BATCH_SIZE = 8;
      const totalBatches = Math.ceil(targetCount / BATCH_SIZE);
      const batchResults: any[][] = [];

      for (let i = 0; i < totalBatches; i += 2) {
        const wave: Promise<any[]>[] = [];
        for (let j = i; j < Math.min(i + 2, totalBatches); j++) {
          const currentBatchCount = Math.min(BATCH_SIZE, targetCount - (j * BATCH_SIZE));
          wave.push(
            generateQuestionBatch({
              taskContext: args.taskContext,
              documentText: args.documentText,
              handbookText: args.handbookText,
              taskReportText: args.taskReportText,
              studyBrief,
              internName: args.internName,
              internId: args.internId,
              internDomain: args.internDomain,
              modules,
              count: currentBatchCount,
              defaultTimer,
              batchIndex: j + 1,
              totalBatches,
            })
          );
        }
        const waveResults = await Promise.all(wave);
        batchResults.push(...waveResults);
        if (i + 2 < totalBatches) {
          await new Promise((r) => setTimeout(r, 500));
        }
      }
      const aggregatedQuestions = batchResults.flat();
      if (aggregatedQuestions.length === 0) {
        throw new Error("Gemini AI failed to generate questions for the uploaded Handbook & Task Report.");
      }
      return { questions: aggregatedQuestions.slice(0, targetCount) };
    }
  });

async function studyHandbookAndTaskReport(params: {
  handbookText?: string;
  taskReportText?: string;
  internName?: string;
  internId?: string;
  internDomain?: string;
}): Promise<string> {
  const domainLabel = params.internDomain || "the intern's selected domain in the Task Report";
  const studyPrompt = `You are a Senior Domain Examiner in "${domainLabel}" at Vyntyra Consultancy Services.
You are preparing to cross-examine the intern directly (${params.internName || "Intern"}${params.internId ? `, ID: ${params.internId}` : ""}, Domain: ${domainLabel}) to verify they personally authored and deeply understand their own submitted Task Report.

STEP 1 — STUDY THE HANDBOOK:
${(params.handbookText || "None").slice(0, 7000)}

STEP 2 — STUDY THE INTERN'S SUBMITTED TASK REPORT:
${(params.taskReportText || "None").slice(0, 9000)}

Analyze strictly within "${domainLabel}":
1. Exact topics, deliverables, workflows, and standards required by the Handbook.
2. Specific claims, numbers, methods, findings, metrics, decisions, and steps the intern wrote in their Task Report.
3. Subtle, probing ("sly") cross-examination angles directly questioning the intern about why they made specific choices in their report, what happens if a constraint/metric changes, and any hidden assumptions or trade-offs — strictly within "${domainLabel}" (zero out-of-domain topics).

Return strict JSON:
{
  "handbookCoreTopics": ["<topic 1>", "<topic 2>"],
  "reportSpecificFindings": ["<specific claim/method/metric from intern report>"],
  "deepVerificationAngles": ["<challenging analytical angle testing real mastery of the report>"]
}`;

  const res = await generateAiJson<any>({
    provider: "gemini",
    model: "gemini-3-flash-preview",
    temperature: 0.2,
    maxTokens: 1600,
    prompt: studyPrompt,
  });

  const d = res.data || {};
  return [
    `HANDBOOK CORE TOPICS: ${(d.handbookCoreTopics || []).join("; ")}`,
    `INTERN REPORT SPECIFIC FINDINGS: ${(d.reportSpecificFindings || []).join("; ")}`,
    `CHALLENGING VERIFICATION ANGLES: ${(d.deepVerificationAngles || []).join("; ")}`,
  ].join("\n");
}

async function generateQuestionBatch(params: {
  taskContext: string;
  documentText?: string;
  handbookText?: string;
  taskReportText?: string;
  studyBrief?: string;
  internName?: string;
  internId?: string;
  internDomain?: string;
  modules: string[];
  count: number;
  defaultTimer: number;
  batchIndex: number;
  totalBatches: number;
}): Promise<any[]> {
  const { taskContext, documentText, handbookText, taskReportText, studyBrief, internName, internId, internDomain, modules, count, defaultTimer, batchIndex, totalBatches } = params;
  const entropy = `${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
  const gwConfig = getAiGatewayConfig();
  const domainLabel = internDomain || "the exact domain of the Task Report";

  const prompt = `You are a Senior Domain Examiner in "${domainLabel}" at Vyntyra Consultancy Services.
You are directly questioning the intern ${internName ? `${internName}${internId ? ` (ID: ${internId})` : ""}` : ""} (Selected Domain: ${domainLabel}) in a 1-on-1 CBT defense of THEIR OWN submitted Task Report.

=== DEEP STUDY ANALYSIS (HANDBOOK + TASK REPORT) ===
${studyBrief || "Use the Handbook and Intern Task Report below."}

=== TASK HANDBOOK / GUIDE ===
${(handbookText || taskContext || "None").slice(0, 6500)}

=== INTERN'S SUBMITTED TASK REPORT (PRIMARY SOURCE FOR EVERY QUESTION) ===
${(taskReportText || documentText || taskContext || "None").slice(0, 8500)}

=== ASSESSMENT PARAMETERS ===
- Intern Domain (STRICT BOUNDARY): ${domainLabel}
- Requested Question Count for this batch: ${count} (Batch ${batchIndex} of ${totalBatches})
- Requested Modules: ${modules.join(', ')}
- Entropy / Variation Key: ${entropy}
- Base timer per question: ${defaultTimer} seconds

=== STRICT RULES (CRITICAL) ===
1. QUESTION THE INTERN DIRECTLY ("YOU" / "YOUR REPORT") — NEVER FROM HR'S PERSPECTIVE:
   - Address the intern directly in second person (e.g., "In your submitted report on...", "When you evaluated...", "Why did your analysis conclude...", "If you were asked to defend your rating of...").
   - Do NOT phrase questions as if asking HR, a recruiter, or an external admin. The intern is defending their own task submission.
2. SLY, PROBING VERIFICATION OF THEIR OWN ANSWERS:
   - Do NOT ask obvious definitions or surface-level recall. Cross-examine the intern slyly on the exact figures, decisions, methods, gaps, and recommendations they wrote in their report.
   - Test whether they truly did the work vs. copy-pasted it: introduce subtle variations, challenge an assumption or metric from their report, or include plausible domain traps in the 4 MCQ options.
3. 100% DOMAIN-LOCKED TO "${domainLabel}" ONLY:
   - Every single question MUST stay strictly inside "${domainLabel}" and the uploaded Task Report / Handbook.
   - NEVER ask any unrelated technical or non-technical questions outside "${domainLabel}" (e.g., zero Python/SQL/HTML/coding/software questions if the domain is HR/Management/Marketing/Finance; zero HR/admin questions if the domain is Software/AI/Engineering).
4. PRE-MARKED SOLUTIONS & EXPLANATION: Every question MUST have "correct_answer" pre-marked and an in-depth "explanation" citing the exact section/finding from the intern's Task Report and Handbook.
5. Timers: Set "time_limit_seconds" to ${defaultTimer} seconds (or 45-180s). Set "max_points" (typically 10).

Output STRICT JSON in this exact structure:
{
  "questions": [
    {
      "question_type": "mcq" | "coding" | "aptitude" | "short_answer" | "scenario" | "true_false",
      "question_text": "...",
      "options": [{ "id": "A", "text": "..." }, { "id": "B", "text": "..." }, { "id": "C", "text": "..." }, { "id": "D", "text": "..." }],
      "correct_answer": "A",
      "explanation": "...",
      "max_points": 10,
      "time_limit_seconds": ${defaultTimer}
    }
  ]
}`;

  const tokenBudget = Math.min(8192, Math.max(4096, count * 600));
  const result = await generateAiJson<{ questions: any[] }>({
    provider: "gemini",
    prompt,
    model: 'gemini-3-flash-preview',
    temperature: 0.35,
    maxTokens: tokenBudget,
  });

  const parsed = result.data;
  if (parsed?.questions && Array.isArray(parsed.questions)) {
    return parsed.questions.map((q: any) => ({
      ...q,
      time_limit_seconds: Number(q.time_limit_seconds) || defaultTimer,
      max_points: Number(q.max_points) || 10
    }));
  }
  return [];
}

function synthesizeQuestionsFromContext(
  taskContext: string, 
  documentText?: string, 
  modules: string[] = ["mcq", "scenario"],
  requestedCount: number = 10,
  defaultTimeSeconds: number = 60
): { questions: any[] } {
  const combined = `${taskContext || ""} ${documentText || ""}`.trim();
  const lower = combined.toLowerCase();
  const selectedModules = (modules && modules.length > 0) ? modules : ["mcq", "scenario"];
  const questions: any[] = [];
  const addQ = (q: any) => questions.push(q);

  // Extract custom lines, headings, or key phrases from the user's input resource
  const lines = combined
    .split(/\r?\n/)
    .map(l => l.replace(/^[#\-*0-9.]+\s*/, "").trim())
    .filter(l => l.length > 15 && !l.startsWith("---"));

  // Detect specific technology / engineering domains ONLY when not grounded in a non-coding document
  const hasCustomDocument = lines.length >= 4;
  const isPython = !hasCustomDocument && /\b(python|pandas|numpy|django|flask|pydantic|pytest|fastapi)\b/i.test(lower);
  const isJava = !hasCustomDocument && /\b(java|springboot|hibernate|maven|gradle)\b/i.test(lower);
  const isWeb = !hasCustomDocument && /\b(html5|css3|javascript|reactjs|vuejs|angular|nextjs)\b/i.test(lower);
  const isAIML = !hasCustomDocument && /\b(machine learning|deep learning|neural network|pytorch|tensorflow)\b/i.test(lower);
  const isDatabase = !hasCustomDocument && /\b(mysql|postgresql|mongodb|nosql|sql server)\b/i.test(lower);
  const isCloudDevOps = !hasCustomDocument && /\b(kubernetes|terraform|docker compose|devops|serverless)\b/i.test(lower);
  const isCybersecurity = !hasCustomDocument && /\b(penetration testing|owasp|cybersecurity|cryptography)\b/i.test(lower);

  // 1. Python Domain Questions
  if (isPython) {
    if (selectedModules.includes("mcq")) {
      addQ({
        question_type: "mcq",
        question_text: "In Python, what is the key difference between a shallow copy (copy.copy) and a deep copy (copy.deepcopy)?",
        options: [
          { id: "A", text: "A shallow copy constructs a new compound object and inserts references into it; deep copy constructs a new object and recursively inserts copies of the child objects." },
          { id: "B", text: "A shallow copy duplicates all nested mutable objects; deep copy only copies the memory pointer of the root object." },
          { id: "C", text: "Shallow copy converts objects to immutable tuples; deep copy converts objects to dictionaries." },
          { id: "D", text: "There is no difference in Python 3; both perform identical recursive byte cloning." }
        ],
        correct_answer: "A",
        explanation: "Shallow copy creates a new object but references the original nested objects. Deep copy recursively copies all nested structures.",
        max_points: 10,
        time_limit_seconds: defaultTimeSeconds
      });
      addQ({
        question_type: "mcq",
        question_text: "What does Python's Global Interpreter Lock (GIL) enforce during the execution of multithreaded CPython programs?",
        options: [
          { id: "A", text: "It allows only one native thread to execute Python bytecode at a time, preventing multi-core concurrency for CPU-bound tasks in a single process." },
          { id: "B", text: "It prevents network sockets from transmitting data concurrently." },
          { id: "C", text: "It automatically compiles Python scripts into static C binaries before runtime." },
          { id: "D", text: "It restricts file system operations to read-only mode." }
        ],
        correct_answer: "A",
        explanation: "CPython's GIL ensures thread-safe memory management by allowing only one thread to execute Python bytecode at any moment.",
        max_points: 10,
        time_limit_seconds: defaultTimeSeconds
      });
    }
    if (selectedModules.includes("scenario")) {
      addQ({
        question_type: "scenario",
        question_text: "Scenario: An analytics script processing 50 GB log files encounters MemoryError on an 8 GB RAM server. What Python mechanism should be applied?",
        options: [
          { id: "A", text: "Use Python generators (yield) or chunked iteration to stream and process logs lazily without loading the whole file into memory." },
          { id: "B", text: "Read the entire file into a Python list using file.readlines()." },
          { id: "C", text: "Disable Python garbage collection with gc.disable()." },
          { id: "D", text: "Convert the log strings to floating point numbers." }
        ],
        correct_answer: "A",
        explanation: "Generators yield items one by one, keeping memory usage constant regardless of file size.",
        max_points: 10,
        time_limit_seconds: Math.max(defaultTimeSeconds, 90)
      });
    }
  }

  // 2. Java Domain Questions
  if (isJava) {
    if (selectedModules.includes("mcq")) {
      addQ({
        question_type: "mcq",
        question_text: "In the Java Virtual Machine (JVM) memory model, which memory area is shared across all threads and primarily holds class metadata and bytecode?",
        options: [
          { id: "A", text: "Metaspace (formerly Permanent Generation)" },
          { id: "B", text: "Thread Stack" },
          { id: "C", text: "Program Counter (PC) Register" },
          { id: "D", text: "Native Method Stack" }
        ],
        correct_answer: "A",
        explanation: "Since Java 8, Metaspace resides in native memory and stores class metadata shared across all threads.",
        max_points: 10,
        time_limit_seconds: defaultTimeSeconds
      });
    }
    if (selectedModules.includes("scenario")) {
      addQ({
        question_type: "scenario",
        question_text: "Scenario: A Spring Boot microservice experiences frequent 'OutOfMemoryError: Java heap space' under peak traffic. What diagnostic step is most effective?",
        options: [
          { id: "A", text: "Capture and analyze a JVM Heap Dump (.hprof) using Eclipse Memory Analyzer (MAT) to identify memory leaks and large retained objects." },
          { id: "B", text: "Call System.gc() after every incoming HTTP controller invocation." },
          { id: "C", text: "Remove all Spring annotations from the codebase." },
          { id: "D", text: "Reboot the physical server on an hourly cron job." }
        ],
        correct_answer: "A",
        explanation: "Heap dumps capture the state of JVM memory, pinpointing memory leaks, retained objects, and dominant class loaders.",
        max_points: 10,
        time_limit_seconds: Math.max(defaultTimeSeconds, 90)
      });
    }
  }

  // 3. Web Technologies & Frontend
  if (isWeb) {
    if (selectedModules.includes("mcq")) {
      addQ({
        question_type: "mcq",
        question_text: "In modern HTML5 specifications, which semantic element is specifically designated to encapsulate self-contained content that could be independently distributed or syndicated?",
        options: [
          { id: "A", text: "<article>" },
          { id: "B", text: "<section>" },
          { id: "C", text: "<aside>" },
          { id: "D", text: "<div>" },
        ],
        correct_answer: "A",
        explanation: "The <article> element represents a complete, self-contained composition in a document intended to be independently distributable or reusable.",
        max_points: 10,
        time_limit_seconds: defaultTimeSeconds,
      });
      addQ({
        question_type: "mcq",
        question_text: "In CSS layout mechanics, how does the CSS Box Model calculate the rendered element width when 'box-sizing: border-box' is applied?",
        options: [
          { id: "A", text: "The specified width includes content, padding, and border (only margins remain external)." },
          { id: "B", text: "The specified width applies only to content, and padding and border are added additionally on top." },
          { id: "C", text: "The border is excluded and only margin and padding are included." },
          { id: "D", text: "The width is overridden by viewport minimum constraints dynamically." },
        ],
        correct_answer: "A",
        explanation: "With 'box-sizing: border-box', the element's width includes content, padding, and border, preventing unexpected layout overflows.",
        max_points: 10,
        time_limit_seconds: defaultTimeSeconds,
      });
    }
    if (selectedModules.includes("scenario")) {
      addQ({
        question_type: "scenario",
        question_text: "Scenario: Users report that double-clicking the 'Submit Registration' button causes duplicate candidate records in the database. What enterprise web pattern must be implemented?",
        options: [
          { id: "A", text: "Implement client-side button debouncing/disabling and enforce backend Idempotency Keys." },
          { id: "B", text: "Force a full browser window refresh after each character typed in form fields." },
          { id: "C", text: "Store all user entries in client cookies before form submission." },
          { id: "D", text: "Drop database unique constraints to permit duplicates." },
        ],
        correct_answer: "A",
        explanation: "Client-side button debouncing prevents multiple accidental dispatches, and backend idempotency keys guarantee that duplicate requests do not create duplicate records.",
        max_points: 10,
        time_limit_seconds: Math.max(defaultTimeSeconds, 90),
      });
    }
  }

  // 4. AI & Machine Learning
  if (isAIML) {
    if (selectedModules.includes("mcq")) {
      addQ({
        question_type: "mcq",
        question_text: "In supervised learning, what metric is most appropriate when evaluating a classification model on an imbalanced dataset where false negatives are critical?",
        options: [
          { id: "A", text: "Recall (Sensitivity)" },
          { id: "B", text: "Accuracy" },
          { id: "C", text: "Mean Squared Error (MSE)" },
          { id: "D", text: "R-Squared" },
        ],
        correct_answer: "A",
        explanation: "Recall measures the proportion of actual positives correctly identified, making it vital when false negatives carry severe consequences.",
        max_points: 10,
        time_limit_seconds: defaultTimeSeconds,
      });
      addQ({
        question_type: "mcq",
        question_text: "Which regularization technique adds a penalty proportional to the square of the magnitude of coefficients (L2 penalty) to prevent neural network overfitting?",
        options: [
          { id: "A", text: "Ridge Regularization (L2)" },
          { id: "B", text: "Lasso Regularization (L1)" },
          { id: "C", text: "ElasticNet without L2" },
          { id: "D", text: "Early Stopping without penalties" },
        ],
        correct_answer: "A",
        explanation: "Ridge regularization adds the sum of squared weights as a penalty term to the loss function, shrinking weights smoothly toward zero.",
        max_points: 10,
        time_limit_seconds: defaultTimeSeconds,
      });
    }
  }

  // 5. Database & SQL
  if (isDatabase) {
    if (selectedModules.includes("mcq")) {
      addQ({
        question_type: "mcq",
        question_text: "Which SQL clause is used to filter records resulting from aggregate functions (such as COUNT, AVG, SUM), as opposed to filtering raw rows?",
        options: [
          { id: "A", text: "HAVING" },
          { id: "B", text: "WHERE" },
          { id: "C", text: "GROUP BY" },
          { id: "D", text: "ORDER BY" },
        ],
        correct_answer: "A",
        explanation: "WHERE filters rows before aggregation; HAVING filters aggregated groups after GROUP BY operations.",
        max_points: 10,
        time_limit_seconds: defaultTimeSeconds,
      });
    }
    if (selectedModules.includes("scenario")) {
      addQ({
        question_type: "scenario",
        question_text: "Scenario: An analytical query on a 10-million row 'orders' table takes 14 seconds to execute a filter on 'created_at'. How should database performance be optimized?",
        options: [
          { id: "A", text: "Create a B-tree index on the 'created_at' column." },
          { id: "B", text: "Convert the column data type from TIMESTAMP to VARCHAR." },
          { id: "C", text: "Remove the WHERE clause and filter results in client browser memory." },
          { id: "D", text: "Restart the database server after each query." },
        ],
        correct_answer: "A",
        explanation: "A B-tree index on 'created_at' enables logarithmic index scans instead of sequential table scans, reducing query execution time.",
        max_points: 10,
        time_limit_seconds: Math.max(defaultTimeSeconds, 90),
      });
    }
  }

  // 6. Cloud & DevOps
  if (isCloudDevOps) {
    if (selectedModules.includes("mcq")) {
      addQ({
        question_type: "mcq",
        question_text: "In Kubernetes container orchestration, what is the primary function of an Ingress Controller?",
        options: [
          { id: "A", text: "To manage external access to HTTP/HTTPS services within the cluster, providing load balancing, SSL termination, and name-based virtual hosting." },
          { id: "B", text: "To compile source code into Docker image layers on worker nodes." },
          { id: "C", text: "To execute database schema migrations on container restart." },
          { id: "D", text: "To act as the primary etcd cluster storage engine." }
        ],
        correct_answer: "A",
        explanation: "Ingress controllers act as reverse proxies routing external inbound traffic to internal Kubernetes Service endpoints.",
        max_points: 10,
        time_limit_seconds: defaultTimeSeconds
      });
    }
  }

  // 7. Cybersecurity
  if (isCybersecurity) {
    if (selectedModules.includes("mcq")) {
      addQ({
        question_type: "mcq",
        question_text: "Which of the following best mitigates SQL Injection vulnerabilities in backend database interactions?",
        options: [
          { id: "A", text: "Parameterized Queries (Prepared Statements) and Object-Relational Mapping (ORM) abstraction." },
          { id: "B", text: "Concatenating user input directly into SQL strings using string interpolation." },
          { id: "C", text: "Storing database passwords in plain text inside client cookies." },
          { id: "D", text: "Allowing users to enter raw SQL commands in login text inputs." }
        ],
        correct_answer: "A",
        explanation: "Parameterized queries separate SQL code from user-supplied parameters, preventing malicious code injection.",
        max_points: 10,
        time_limit_seconds: defaultTimeSeconds
      });
    }
  }

  // 8. Dynamic Resource / Syllabus Sentence-Derived Question Synthesis
  // If the admin provided custom resource text (or if we still need more questions)
  if (lines.length > 0) {
    for (let i = 0; i < lines.length && questions.length < requestedCount; i++) {
      const line = lines[i];
      const lineSummary = line.length > 120 ? line.substring(0, 117) + "..." : line;
      const qIndex = questions.length + 1;

      if (selectedModules.includes("mcq")) {
        addQ({
          question_type: "mcq",
          question_text: `According to the syllabus/resource provided, which statement accurately reflects the principles of: "${lineSummary}"?`,
          options: [
            { id: "A", text: line },
            { id: "B", text: `It explicitly contradicts the verified standards of ${lineSummary}.` },
            { id: "C", text: "It is strictly deprecated and replaced by unverified manual protocols." },
            { id: "D", text: "It only applies to deprecated legacy hardware architectures." },
          ],
          correct_answer: "A",
          explanation: `The uploaded course syllabus and resource documentation specifically specifies: "${line}".`,
          max_points: 10,
          time_limit_seconds: defaultTimeSeconds,
        });
      }

      if (questions.length < requestedCount && selectedModules.includes("scenario")) {
        addQ({
          question_type: "scenario",
          question_text: `Scenario: In an enterprise setting applying the guideline "${lineSummary}", an engineer encounters an anomaly during deployment. What is the recommended best practice?`,
          options: [
            { id: "A", text: `Verify that implementation directly complies with the established specification: "${lineSummary}".` },
            { id: "B", text: "Bypass standard verification checks and force deployment without testing." },
            { id: "C", text: "Disable all monitoring alerts and logging outputs." },
            { id: "D", text: "Manually alter raw production data without an audit trail." },
          ],
          correct_answer: "A",
          explanation: `Best practices require aligning system operations with established documentation and syllabus criteria: "${lineSummary}".`,
          max_points: 10,
          time_limit_seconds: Math.max(defaultTimeSeconds, 90),
        });
      }

      if (questions.length < requestedCount && selectedModules.includes("true_false")) {
        addQ({
          question_type: "true_false",
          question_text: `True or False: According to the provided study syllabus, "${lineSummary}" represents a valid technical requirement or concept.`,
          options: [
            { id: "A", text: "True" },
            { id: "B", text: "False" }
          ],
          correct_answer: "A",
          explanation: `Confirmed by the provided resource material: "${line}".`,
          max_points: 5,
          time_limit_seconds: Math.max(30, Math.floor(defaultTimeSeconds / 2)),
        });
      }

      if (questions.length < requestedCount && selectedModules.includes("short_answer")) {
        addQ({
          question_type: "short_answer",
          question_text: `Explain the practical application and key technical objectives of: "${lineSummary}".`,
          options: [],
          correct_answer: line,
          explanation: `A comprehensive answer should reference: ${line}`,
          max_points: 10,
          time_limit_seconds: Math.max(defaultTimeSeconds, 120),
        });
      }
    }
  }

  // 9. Procedural Dynamic Filler: Guarantees that ANY requested count (up to 250) can be fulfilled
  let cycle = 1;
  while (questions.length < requestedCount) {
    const topicLabel = lines.length > 0 
      ? lines[(questions.length + cycle) % lines.length] 
      : (taskContext ? taskContext.substring(0, 80) : "Core Technical Competency");

    const qNum = questions.length + 1;
    addQ({
      question_type: selectedModules[qNum % selectedModules.length] || "mcq",
      question_text: `Assessment Item #${qNum}: When implementing and evaluating principles associated with "${topicLabel}", which approach guarantees optimal correctness and maintainability?`,
      options: [
        { id: "A", text: `Adhere strictly to verified architecture patterns and formal criteria outlined for ${topicLabel}.` },
        { id: "B", text: "Omit integration testing and deploy unchecked configurations directly." },
        { id: "C", text: "Rely solely on client-side state without backend data validation." },
        { id: "D", text: "Disable standard security firewalls and CORS protection." }
      ],
      correct_answer: "A",
      explanation: `Enterprise standards require rigorous validation, structured testing, and adherence to established criteria for ${topicLabel}.`,
      max_points: 10,
      time_limit_seconds: defaultTimeSeconds
    });
    cycle++;
  }

  // Final normalization and timer attachment
  const finalQuestions = questions.slice(0, requestedCount).map((q, idx) => ({
    ...q,
    id: q.id || `q_${idx + 1}`,
    time_limit_seconds: q.time_limit_seconds || defaultTimeSeconds,
    max_points: q.max_points || 10
  }));

  return { questions: finalQuestions };
}

function formatQuestionTypes(types?: string[]): string {
  if (!types || types.length === 0) return "Multiple Choice (MCQ), Scenario-Based Assessment";
  const labelMap: Record<string, string> = {
    mcq: "Multiple Choice Questions (MCQ)",
    multiple_choice: "Multiple Choice Questions (MCQ)",
    coding: "Live Code Implementation & Automated Test Verification",
    scenario: "Real-World Industrial Scenario Analysis",
    aptitude: "Quantitative & Analytical Aptitude",
    subjective: "Subjective & Architectural Review",
    long_answer: "Comprehensive Technical Analysis",
    short_answer: "Concise Technical Theory",
    true_false: "Core Concept Validation (True/False)"
  };
  return types.map(t => labelMap[t.toLowerCase()] || t.toUpperCase()).join(", ");
}

export function normalizeCbtOptions(options: any, questionType?: string): Array<{ id: string; text: string }> {
  let opts = options;
  if (typeof opts === 'string') {
    try { opts = JSON.parse(opts); } catch (e) {}
  }

  if (Array.isArray(opts) && opts.length > 0) {
    return opts.map((opt, idx) => {
      if (typeof opt === 'string') {
        return { id: String.fromCharCode(65 + idx), text: opt };
      }
      if (typeof opt === 'object' && opt !== null) {
        return {
          id: String(opt.id || String.fromCharCode(65 + idx)),
          text: String(opt.text ?? opt.value ?? opt.label ?? opt.title ?? '')
        };
      }
      return { id: String.fromCharCode(65 + idx), text: String(opt) };
    });
  }

  if (opts && typeof opts === 'object' && !Array.isArray(opts)) {
    const keys = Object.keys(opts);
    if (keys.length > 0) {
      return keys.map((k, idx) => ({
        id: k.length <= 2 ? k.toUpperCase() : String.fromCharCode(65 + idx),
        text: String(opts[k])
      }));
    }
  }

  // Fallback for true_false questions if missing or empty
  if (questionType === 'true_false') {
    return [
      { id: "A", text: "True" },
      { id: "B", text: "False" }
    ];
  }

  return [];
}

interface SendCbtAssignmentEmailInput {
  to: string;
  internName: string;
  internId?: string;
  internRole?: string;
  examId?: string;
  testId?: string;
  testTitle: string;
  description?: string;
  totalQuestions?: number;
  timeLimitMinutes?: number;
  questionTypes?: string[];
  maxAttempts?: number;
  totalScore?: number;
  passingScore?: number;
  enableCamera?: boolean;
  cameraStrictness?: string;
  deadline?: string | null;
  isExtension?: boolean;
}

async function sendCbtAssignmentEmail(params: SendCbtAssignmentEmailInput) {
  const {
    to,
    internName: initialInternName,
    testTitle,
    description,
    timeLimitMinutes = 30,
    passingScore = 50,
    enableCamera = true,
    cameraStrictness = "standard",
    deadline,
    isExtension = false,
  } = params;

  const adminClient = getAdminClient();
  const resolvedExamId = params.examId || params.testId || "EXAM-VYN-CBT";

  // Dynamic candidate profile enrichment if internId or internRole is missing
  let internName = initialInternName || "Candidate";
  let internId = params.internId;
  let internRole = params.internRole;

  if ((!internId || !internRole || internName === "Candidate" || internName === "Intern") && to) {
    try {
      const { data: prof } = await adminClient
        .from('profiles')
        .select('id, intern_id, position, department, full_name')
        .eq('email', to)
        .maybeSingle();
      if (prof) {
        if (!internId) internId = prof.intern_id || `VCS-INT-${prof.id?.slice(0, 8)?.toUpperCase() || "PROV"}`;
        if (!internRole) internRole = prof.position || prof.department || "Technical Intern";
        if (internName === "Candidate" || internName === "Intern") internName = prof.full_name || internName;
      }
    } catch (_) {}
  }
  internId = internId || "VCS-INT-2026-PROV";
  internRole = internRole || "Technical Intern";

  // Dynamic question counts and scoring enrichment if not passed
  let totalQuestions = params.totalQuestions || 0;
  let totalScore = params.totalScore || 0;
  let questionTypes = params.questionTypes || [];
  let maxAttempts = params.maxAttempts || 1;

  if (totalQuestions === 0 && resolvedExamId) {
    try {
      const { data: qData } = await adminClient
        .from('cbt_questions')
        .select('question_type, max_points')
        .or(`exam_id.eq.${resolvedExamId},test_id.eq.${resolvedExamId}`);
      if (qData && qData.length > 0) {
        totalQuestions = qData.length;
        totalScore = totalScore || qData.reduce((acc: number, q: any) => acc + (Number(q.max_points) || 10), 0);
        if (questionTypes.length === 0) {
          questionTypes = Array.from(new Set(qData.map((q: any) => q.question_type || 'mcq')));
        }
      }
    } catch (_) {}
  }
  if (totalQuestions === 0) totalQuestions = 10;
  if (totalScore === 0) totalScore = totalQuestions * 10;

  const brevoKey = getEnv("BREVO_API_KEY");
  const resendKey = getEnv("RESEND_API_KEY");

  if (!brevoKey && !resendKey) {
    console.warn("[CBT Email] Neither BREVO_API_KEY nor RESEND_API_KEY configured; skipping dispatch.");
    return { sent: false, reason: "No email API key configured" };
  }

  const subject = isExtension
    ? `[VyNexa Connect] Assessment Deadline Extended: ${testTitle} (Exam ID: ${resolvedExamId})`
    : `[VyNexa Connect] Official CBT Assessment Allocation: ${testTitle} (Exam ID: ${resolvedExamId})`;

  const portalUrl = "https://portal.vyntyraconsultancyservices.in";
  const careersUrl = "https://portal.vyntyraconsultancyservices.in";
  const appUrl = "https://vynexaconnect.vyntyraconsultancyservices.in";
  const examUrl = `${portalUrl}/cbt/${resolvedExamId}`;
  const mirrorExamUrl = `${appUrl}/cbt/${resolvedExamId}`;
  const formattedDeadline = formatCbtDeadlineIST(deadline);

  const formattedTypes = formatQuestionTypes(questionTypes);
  const proctoringLabel = enableCamera !== false 
    ? `Webcam AI Monitoring Required (${cameraStrictness.toUpperCase()} enforcement)` 
    : "Focus Tracking Active (Camera Not Mandatory)";

  const html = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${subject}</title>
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f1f5f9; margin: 0; padding: 32px 12px; color: #1e293b; line-height: 1.5;">
  <table width="100%" border="0" cellspacing="0" cellpadding="0" style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 8px; overflow: hidden; border: 1px solid #e5e7eb;">
    
    <!-- Corporate Minimal Header with Logo -->
    <tr>
      <td style="padding: 24px 36px; border-bottom: 1px solid #e5e7eb;">
        <table role="presentation" border="0" cellspacing="0" cellpadding="0">
          <tr>
            <td style="width: 36px; vertical-align: middle;">
              <img src="https://portal.vyntyraconsultancyservices.in/icon-512.png" alt="Vyntyra Logo" width="30" height="30" style="display: block; border-radius: 4px;">
            </td>
            <td style="padding-left: 12px; vertical-align: middle;">
              <div style="color: #111827; font-size: 18px; font-weight: 600; letter-spacing: -0.01em;">Vyntyra Consultancy Services</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>

    <!-- Main Content Area -->
    <tr>
      <td style="padding: 32px 28px;">
        <h2 style="color: #0f172a; font-size: 19px; font-weight: 700; margin-top: 0; margin-bottom: 8px;">
          ${isExtension ? "Assessment Deadline Notice" : "New Assessment Allocated"}
        </h2>
        <p style="color: #475569; font-size: 14px; line-height: 1.6; margin-top: 0; margin-bottom: 22px;">
          Dear <strong>${internName}</strong>,<br/>
          ${
            isExtension
              ? `The submission deadline for your assigned evaluation assessment has been officially updated. Please ensure your submission is completed within the revised timeline specified below.`
              : `You have been allocated an official evaluation assessment on the VyNexa Connect enterprise testing engine. Review your candidate details, examination specifications, and proctoring rules carefully before launching.`
          }
        </p>

        <!-- Candidate & Assessment Details Card -->
        <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; border-radius: 10px; border: 1px solid #e2e8f0; margin-bottom: 26px; overflow: hidden;">
          <tr>
            <td colspan="2" style="background-color: #f1f5f9; padding: 12px 18px; border-bottom: 1px solid #e2e8f0;">
              <span style="color: #0f172a; font-size: 13px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.5px;">
                Candidate &amp; Examination Credentials
              </span>
            </td>
          </tr>
          <tr>
            <td style="padding: 10px 18px; border-bottom: 1px solid #f1f5f9; width: 40%;"><span style="color: #64748b; font-size: 13px; font-weight: 600;">Candidate Name:</span></td>
            <td style="padding: 10px 18px; border-bottom: 1px solid #f1f5f9; width: 60%;"><strong style="color: #0f172a; font-size: 13px;">${internName}</strong></td>
          </tr>
          <tr>
            <td style="padding: 10px 18px; border-bottom: 1px solid #f1f5f9;"><span style="color: #64748b; font-size: 13px; font-weight: 600;">Intern ID:</span></td>
            <td style="padding: 10px 18px; border-bottom: 1px solid #f1f5f9;"><code style="color: #4f46e5; background-color: #eef2ff; padding: 2px 8px; border-radius: 4px; font-weight: 700; font-size: 12px;">${internId}</code></td>
          </tr>
          <tr>
            <td style="padding: 10px 18px; border-bottom: 1px solid #f1f5f9;"><span style="color: #64748b; font-size: 13px; font-weight: 600;">Intern Role / Domain:</span></td>
            <td style="padding: 10px 18px; border-bottom: 1px solid #f1f5f9;"><strong style="color: #0f172a; font-size: 13px;">${internRole}</strong></td>
          </tr>
          <tr>
            <td style="padding: 10px 18px; border-bottom: 1px solid #f1f5f9;"><span style="color: #64748b; font-size: 13px; font-weight: 600;">Unique Exam ID:</span></td>
            <td style="padding: 10px 18px; border-bottom: 1px solid #f1f5f9;"><code style="color: #0369a1; background-color: #e0f2fe; padding: 2px 8px; border-radius: 4px; font-weight: 700; font-size: 11px;">${resolvedExamId}</code></td>
          </tr>
          <tr>
            <td style="padding: 10px 18px; border-bottom: 1px solid #f1f5f9;"><span style="color: #64748b; font-size: 13px; font-weight: 600;">Candidate Portal:</span></td>
            <td style="padding: 10px 18px; border-bottom: 1px solid #f1f5f9;"><a href="${portalUrl}" style="color: #4f46e5; font-size: 13px; font-weight: 700; text-decoration: underline;">portal.vyntyraconsultancyservices.in</a></td>
          </tr>
          <tr>
            <td style="padding: 10px 18px; border-bottom: 1px solid #f1f5f9;"><span style="color: #64748b; font-size: 13px; font-weight: 600;">Careers Portal:</span></td>
            <td style="padding: 10px 18px; border-bottom: 1px solid #f1f5f9;"><a href="${portalUrl}" style="color: #0284c7; font-size: 13px; font-weight: 700; text-decoration: underline;">portal.vyntyraconsultancyservices.in</a></td>
          </tr>
          <tr>
            <td style="padding: 10px 18px; border-bottom: 1px solid #f1f5f9;"><span style="color: #64748b; font-size: 13px; font-weight: 600;">Assessment Name:</span></td>
            <td style="padding: 10px 18px; border-bottom: 1px solid #f1f5f9;"><strong style="color: #0f172a; font-size: 13px;">${testTitle}</strong></td>
          </tr>
          ${
            description
              ? `<tr>
            <td style="padding: 10px 18px; border-bottom: 1px solid #f1f5f9;"><span style="color: #64748b; font-size: 13px; font-weight: 600;">Description:</span></td>
            <td style="padding: 10px 18px; border-bottom: 1px solid #f1f5f9;"><span style="color: #334155; font-size: 13px;">${description}</span></td>
          </tr>`
              : ""
          }
          <tr>
            <td style="padding: 10px 18px; border-bottom: 1px solid #f1f5f9;"><span style="color: #64748b; font-size: 13px; font-weight: 600;">Total Questions:</span></td>
            <td style="padding: 10px 18px; border-bottom: 1px solid #f1f5f9;"><strong style="color: #0f172a; font-size: 13px;">${totalQuestions} Questions</strong></td>
          </tr>
          <tr>
            <td style="padding: 10px 18px; border-bottom: 1px solid #f1f5f9;"><span style="color: #64748b; font-size: 13px; font-weight: 600;">Assessment Duration:</span></td>
            <td style="padding: 10px 18px; border-bottom: 1px solid #f1f5f9;"><strong style="color: #0f172a; font-size: 13px;">${timeLimitMinutes} Minutes</strong></td>
          </tr>
          <tr>
            <td style="padding: 10px 18px; border-bottom: 1px solid #f1f5f9;"><span style="color: #64748b; font-size: 13px; font-weight: 600;">Question Types:</span></td>
            <td style="padding: 10px 18px; border-bottom: 1px solid #f1f5f9;"><span style="color: #334155; font-size: 12px; font-weight: 600;">${formattedTypes}</span></td>
          </tr>
          <tr>
            <td style="padding: 10px 18px; border-bottom: 1px solid #f1f5f9;"><span style="color: #64748b; font-size: 13px; font-weight: 600;">Allowed Attempts:</span></td>
            <td style="padding: 10px 18px; border-bottom: 1px solid #f1f5f9;"><strong style="color: #0f172a; font-size: 13px;">${maxAttempts} Attempt(s) (Single Active Session)</strong></td>
          </tr>
          <tr>
            <td style="padding: 10px 18px; border-bottom: 1px solid #f1f5f9;"><span style="color: #64748b; font-size: 13px; font-weight: 600;">Total Score / Passing:</span></td>
            <td style="padding: 10px 18px; border-bottom: 1px solid #f1f5f9;"><strong style="color: #059669; font-size: 13px;">${totalScore} Marks (Passing: ${passingScore}%)</strong></td>
          </tr>
          <tr>
            <td style="padding: 10px 18px; border-bottom: 1px solid #f1f5f9;"><span style="color: #64748b; font-size: 13px; font-weight: 600;">Proctoring Mode:</span></td>
            <td style="padding: 10px 18px; border-bottom: 1px solid #f1f5f9;"><span style="color: ${enableCamera !== false ? "#b91c1c" : "#0284c7"}; font-size: 12px; font-weight: 700;">${proctoringLabel}</span></td>
          </tr>
          <tr>
            <td style="padding: 10px 18px;"><span style="color: #64748b; font-size: 13px; font-weight: 600;">Submission Deadline:</span></td>
            <td style="padding: 10px 18px;"><strong style="color: #e11d48; font-size: 13px;">${formattedDeadline}</strong></td>
          </tr>
        </table>

        <!-- CBT Model Instructions & Guidelines -->
        <div style="background-color: #fffbeb; border: 1px solid #fef3c7; border-left: 4px solid #f59e0b; border-radius: 8px; padding: 18px; margin-bottom: 26px;">
          <h3 style="color: #92400e; font-size: 14px; font-weight: 800; margin: 0 0 10px; text-transform: uppercase; letter-spacing: 0.5px;">
            Mandatory CBT Instructions &amp; Proctoring Rules
          </h3>
          <ul style="color: #78350f; font-size: 12px; margin: 0; padding-left: 18px; line-height: 1.7;">
            <li><strong>Desktop / Laptop Only:</strong> Access is strictly restricted to desktop browsers (screen width &ge; 1024px). Mobile devices and tablets are blocked.</li>
            <li><strong>Browser Recommendation:</strong> Use the latest stable version of Google Chrome or Microsoft Edge. Ensure all browser extensions and ad-blockers are disabled.</li>
            <li><strong>Camera &amp; Audio Readiness:</strong> ${enableCamera !== false ? "Active HD webcam access is mandatory. The AI proctor continuously monitors candidate presence, facial orientation, and multiple face infractions." : "Focus-tracking is enforced throughout your assessment."}</li>
            <li><strong>Full-Screen Lockdown:</strong> The assessment operates in forced full-screen mode. Do not press ESC or attempt to exit full-screen mode during the exam.</li>
            <li><strong>Anti-Malpractice Protocol:</strong> Tab-switching, Alt-Tabbing, minimizing the window, opening developer tools (F12/Inspect), or right-clicking is logged immediately. <strong>Accumulating two (2) infractions results in instantaneous test termination.</strong></li>
            <li><strong>Continuous Timer &amp; Autosave:</strong> The timer runs continuously in real time. Answers are autosaved as you progress. Upon timer expiration (00:00:00), the exam will auto-freeze and submit.</li>
          </ul>
        </div>

        <!-- Call-to-Action Launch Button -->
        <table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin-bottom: 26px;">
          <tr>
            <td>
              <a href="${examUrl}" style="display: inline-block; background-color: #0f172a; color: #ffffff; font-size: 14px; font-weight: 600; text-decoration: none; padding: 12px 24px; border-radius: 6px;">
                Launch Assessment &rarr;
              </a>
              <p style="color: #64748b; font-size: 12px; margin: 12px 0 4px;">
                Direct Assessment URL: <a href="${examUrl}" style="color: #0284c7; text-decoration: underline; word-break: break-all;">${examUrl}</a>
              </p>
            </td>
          </tr>
        </table>

        <!-- Official Corporate & Candidate Portals Directory -->
        <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; margin-bottom: 26px; overflow: hidden;">
          <tr>
            <td colspan="2" style="background-color: #f1f5f9; padding: 10px 18px; border-bottom: 1px solid #e2e8f0;">
              <span style="color: #0f172a; font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.5px;">
                Official Corporate Portals Directory
              </span>
            </td>
          </tr>
          <tr>
            <td style="padding: 10px 18px; border-bottom: 1px solid #f1f5f9; width: 45%;">
              <span style="color: #475569; font-size: 12px; font-weight: 600;">Candidate &amp; Intern Portal:</span>
            </td>
            <td style="padding: 10px 18px; border-bottom: 1px solid #f1f5f9; width: 55%;">
              <a href="${portalUrl}" target="_blank" style="color: #4f46e5; font-size: 12px; font-weight: 700; text-decoration: underline;">
                portal.vyntyraconsultancyservices.in
              </a>
            </td>
          </tr>
          <tr>
            <td style="padding: 10px 18px; border-bottom: 1px solid #f1f5f9;">
              <span style="color: #475569; font-size: 12px; font-weight: 600;">Candidate &amp; Opportunities Portal:</span>
            </td>
            <td style="padding: 10px 18px; border-bottom: 1px solid #f1f5f9;">
              <a href="${portalUrl}" target="_blank" style="color: #0284c7; font-size: 12px; font-weight: 700; text-decoration: underline;">
                portal.vyntyraconsultancyservices.in
              </a>
            </td>
          </tr>
          <tr>
            <td style="padding: 10px 18px;">
              <span style="color: #475569; font-size: 12px; font-weight: 600;">VyNexa Connect Worksuite:</span>
            </td>
            <td style="padding: 10px 18px;">
              <a href="${appUrl}" target="_blank" style="color: #4f46e5; font-size: 12px; font-weight: 700; text-decoration: underline;">
                vynexaconnect.vyntyraconsultancyservices.in
              </a>
            </td>
          </tr>
        </table>

        <!-- Official Sign-off & Signature Block -->
        <div style="border-top: 1px solid #e5e7eb; padding-top: 20px; margin-top: 20px;">
          <p style="margin: 0 0 8px 0; color: #111827; font-size: 15px;">Sincerely,</p>
          <div style="margin: 8px 0 10px 0;">
            <img src="https://portal.vyntyraconsultancyservices.in/signature.png" alt="Executive Signature" width="130" style="display: block; max-width: 130px; height: auto;" />
          </div>
          <div style="font-size: 15px; font-weight: 700; color: #111827; line-height: 1.4;">Jami Eswar Anil Kumar</div>
          <div style="font-size: 13px; color: #0284c7; font-weight: 600;">Founder &amp; Managing Director</div>
          <div style="font-size: 12px; color: #64748b;">Vyntyra Technical Evaluation Board &middot; Project VyNexa</div>
        </div>

      </td>
    </tr>

    <!-- Confidentiality Notice & Legal Disclaimer -->
    <tr>
      <td style="background-color: #f8fafc; padding: 22px 28px; border-top: 1px solid #e2e8f0;">
        <div style="background-color: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 6px; padding: 12px 14px; margin-bottom: 12px;">
          <p style="color: #475569; font-size: 10px; line-height: 1.5; margin: 0;">
            <strong>CONFIDENTIALITY &amp; PROPRIETARY ASSESSMENT NOTICE:</strong> This electronic transmission and the embedded examination materials contain proprietary, confidential, and legally protected information owned by Vyntyra Consultancy Services Private Limited. This assessment is exclusively designated for the candidate identified above (<strong>${internName}</strong>, ID: <strong>${internId}</strong>). Any unauthorized reproduction, recording, screenshotting, sharing, public posting, or distribution of any part of this test or its solutions is strictly prohibited under the terms of your Internship Confidentiality Agreement and Non-Disclosure Agreement (NDA). Infractions will lead to immediate cancellation of your internship program, voiding of certifications, and potential legal remedies.
          </p>
        </div>
        <p style="color: #64748b; font-size: 11px; text-align: center; margin: 0 0 2px;">
          &copy; ${new Date().getFullYear()} Vyntyra Consultancy Services. All rights reserved.
        </p>
        <p style="color: #94a3b8; font-size: 10px; text-align: center; margin: 0;">
          Automated Transmission from VyNexa Secure Evaluation Engine.
        </p>
      </td>
    </tr>

  </table>
</body>
</html>`;

  let messageId: string | null = null;
  let providerUsed: "brevo" | "resend" = "brevo";
  let dispatchError: string | null = null;

  // 1. Primary: Brevo Email API (as requested by user)
  if (brevoKey) {
    try {
      const bRes = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "accept": "application/json",
          "content-type": "application/json",
          "api-key": brevoKey,
        },
        body: JSON.stringify({
          sender: {
            name: "Vyntyra Assessments • VyNexa Connect",
            email: "careers@vyntyraconsultancyservices.in",
          },
          to: [{ email: to, name: internName }],
          replyTo: {
            email: "careers@vyntyraconsultancyservices.in",
            name: "VyNexa Technical Evaluation Board",
          },
          subject,
          htmlContent: html,
        }),
      });

      const bData = await bRes.json().catch(() => ({}));
      if (bRes.ok) {
        messageId = bData.messageId || bData.id || `brevo-${Date.now()}`;
        providerUsed = "brevo";
      } else {
        const errMsg = bData.message || bData.code || `Brevo HTTP error ${bRes.status}`;
        console.warn("[cbt-email] Brevo primary dispatch failed, falling back to Resend:", errMsg);
        dispatchError = errMsg;
      }
    } catch (bErr: any) {
      console.warn("[cbt-email] Brevo request exception, falling back to Resend:", bErr.message);
      dispatchError = bErr.message;
    }
  }

  // 2. Secondary Fallback: Resend (if Brevo failed or Brevo key missing)
  if (!messageId && resendKey) {
    try {
      const { Resend } = await import("resend");
      const resend = new Resend(resendKey);
      let result = await resend.emails.send({
        from: `VyNexa Connect <careers@vyntyraconsultancyservices.in>`,
        to,
        subject,
        html,
      });

      if (result.error && (result.error.message.includes("domain") || result.error.message.includes("verify") || result.error.message.includes("validation"))) {
        result = await resend.emails.send({
          from: `VyNexa Connect <onboarding@resend.dev>`,
          to,
          subject,
          html,
        });
      }

      if (!result.error && result.data?.id) {
        messageId = result.data.id;
        providerUsed = "resend";
        dispatchError = null;
      } else if (result.error) {
        dispatchError = result.error.message;
      }
    } catch (rErr: any) {
      console.error("[cbt-email] Resend fallback error:", rErr.message);
      dispatchError = rErr.message;
    }
  }

  // 3. Log to automated_email_logs & automated_emails_log
  try {
    await adminClient.from("automated_email_logs").insert({
      recipient_email: to,
      recipient_name: internName,
      campaign_type: isExtension ? "cbt_deadline_extension" : "cbt_assessment_assigned",
      subject,
      status: messageId ? "sent" : "failed",
      provider_used: providerUsed,
      resend_message_id: messageId,
      error_message: dispatchError,
      created_at: new Date().toISOString(),
    });
  } catch (_) {}

  try {
    await adminClient.from("automated_emails_log").insert({
      recipient_email: to,
      recipient_name: internName,
      domain: internRole || "Technology",
      subject,
      status: messageId ? "sent" : "failed",
      provider: providerUsed,
      provider_message_id: messageId,
      error_message: dispatchError,
      sent_at: new Date().toISOString(),
    });
  } catch (_) {}

  if (messageId) {
    return { sent: true, id: messageId, provider: providerUsed };
  } else {
    return { sent: false, reason: dispatchError || "Email dispatch failed" };
  }
}

export const saveGeneratedTestFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    testMetadata: z.any(),
    questions: z.array(z.any())
  }).parse(d))
  .handler(async ({ data: args, context }) => {
    const adminClient = getAdminClient();
    const userId = context.user.id;
    
    const { 
      title, 
      description, 
      target_type, 
      target_id, 
      target_ids,
      target_intern_ids,
      target_team_ids,
      passing_score, 
      time_limit_minutes, 
      enable_camera, 
      camera_strictness,
      deadline, 
      shuffle_questions,
      show_instant_results,
      max_attempts,
      proctoring_mode,
      allow_ctrl_keys,
      category 
    } = args.testMetadata;
    
    // Multi-target resolution: support arrays of interns and teams
    let resolvedInternIds: string[] = [];
    let resolvedTeamIds: string[] = [];

    if (Array.isArray(target_intern_ids)) {
      resolvedInternIds.push(...target_intern_ids.filter(Boolean));
    }
    if (Array.isArray(target_team_ids)) {
      resolvedTeamIds.push(...target_team_ids.filter(Boolean));
    }

    // Process target_ids or target_id based on target_type
    const rawTargetPool: string[] = [];
    if (Array.isArray(target_ids)) {
      rawTargetPool.push(...target_ids.filter(Boolean));
    }
    if (Array.isArray(target_id)) {
      rawTargetPool.push(...target_id.filter(Boolean));
    } else if (typeof target_id === 'string' && target_id && target_id !== 'none') {
      rawTargetPool.push(target_id.trim());
    }

    if (target_type === 'team') {
      resolvedTeamIds.push(...rawTargetPool);
    } else if (target_type === 'intern' || target_type === 'manual') {
      resolvedInternIds.push(...rawTargetPool);
    }

    // Dedup
    resolvedInternIds = Array.from(new Set(resolvedInternIds.filter(Boolean)));
    resolvedTeamIds = Array.from(new Set(resolvedTeamIds.filter(Boolean)));

    const allocationMode = resolvedTeamIds.length > 0 && resolvedInternIds.length === 0 ? 'team' : 'individual';

    // 1. Create the CBT Exam with graceful multi-tier fallback
    const resolvedProctoringMode = proctoring_mode || (enable_camera !== false ? (camera_strictness === "monitoring" ? "camera_monitoring" : "camera_malpractice") : "focus_only");
    const fullPayload: any = {
      title: title || 'New AI CBT Exam',
      description: description || 'Generated AI Assessment',
      category: category || 'General',
      passing_score: Number(passing_score) || 50,
      created_by: userId,
      status: 'published',
      allocation_mode: allocationMode,
      team_ids: resolvedTeamIds,
      intern_ids: resolvedInternIds,
      time_limit_minutes: Number(time_limit_minutes) || 30,
      enable_camera: enable_camera !== false,
      camera_required: enable_camera !== false,
      camera_strictness: camera_strictness || 'standard',
      proctoring_mode: resolvedProctoringMode,
      allow_ctrl_keys: Boolean(allow_ctrl_keys),
      allow_screen_share: Boolean(args.testMetadata?.allow_screen_share),
      deadline: normalizeCbtDeadlineIso(deadline),
      shuffle_questions: Boolean(shuffle_questions),
      show_instant_results: show_instant_results !== false,
      max_attempts: Number(max_attempts) || 1,
      pdf_url: null,
      csv_url: null,
    };

    let exam: any = null;
    let examInsertRes = await adminClient.from('cbt_exams').insert(fullPayload).select('id, title, passing_score, time_limit_minutes').single();

    if (examInsertRes.error) {
      console.warn("[saveGeneratedTestFn] Primary insert failed, trying reduced payload:", examInsertRes.error.message);
      const reducedPayload = {
        title: title || 'New AI CBT Exam',
        description: description || 'Generated AI Assessment',
        category: category || 'General',
        passing_score: Number(passing_score) || 50,
        created_by: userId,
        status: 'published',
        allocation_mode: allocationMode,
        team_ids: resolvedTeamIds,
        intern_ids: resolvedInternIds,
        time_limit_minutes: Number(time_limit_minutes) || 30,
        enable_camera: enable_camera !== false,
        camera_required: enable_camera !== false,
        deadline: normalizeCbtDeadlineIso(deadline),
      };
      examInsertRes = await adminClient.from('cbt_exams').insert(reducedPayload).select('id, title, passing_score, time_limit_minutes').single();
    }

    if (examInsertRes.error) {
      console.warn("[saveGeneratedTestFn] Reduced insert failed, trying base table columns:", examInsertRes.error.message);
      const basePayload = {
        title: title || 'New AI CBT Exam',
        description: description || 'Generated AI Assessment',
        category: category || 'General',
        passing_score: Number(passing_score) || 50,
        created_by: userId,
        status: 'published',
        allocation_mode: allocationMode,
        team_ids: resolvedTeamIds,
        intern_ids: resolvedInternIds,
      };
      examInsertRes = await adminClient.from('cbt_exams').insert(basePayload).select('id, title, passing_score, time_limit_minutes').single();
    }

    if (examInsertRes.error || !examInsertRes.data) {
      throw new Error("Failed to create CBT Exam: " + (examInsertRes.error?.message || "Unknown error"));
    }

    exam = examInsertRes.data;

    // Persist guaranteed max_attempts & delivery metadata in site_settings (immune to optional column fallbacks)
    const resolvedMaxAttempts = Number(max_attempts) || 1;
    try {
      await adminClient.from('site_settings').upsert(
        {
          id: `cbt_exam_meta_${exam.id}`,
          enabled: true,
          value: JSON.stringify({ max_attempts: resolvedMaxAttempts, updated_at: new Date().toISOString() }),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );
      await adminClient.from('cbt_exams').update({ max_attempts: resolvedMaxAttempts }).eq('id', exam.id);
    } catch {}

    // 2. Insert Questions into cbt_questions with robust multi-column schema fallback
    const questionsToInsert = args.questions.map((q: any, i: number) => ({
      exam_id: exam.id,
      question_text: q.question_text || `Question ${i + 1}`,
      question_type: q.question_type || 'mcq',
      options: typeof q.options === 'string' ? JSON.parse(q.options) : (q.options || {}),
      correct_answer: typeof q.correct_answer === 'object' && q.correct_answer !== null
        ? (q.correct_answer.id || JSON.stringify(q.correct_answer))
        : String(q.correct_answer ?? ''),
      time_limit_seconds: Number(q.time_limit_seconds) || 60,
      max_points: Number(q.max_points) || 10,
      order_index: i
    }));

    let candidateQuestions: any[] = questionsToInsert;
    let qInsertRes = await adminClient.from('cbt_questions').insert(candidateQuestions);

    if (qInsertRes.error) {
      console.warn("[saveGeneratedTestFn] First insert attempt failed:", qInsertRes.error.message);
      
      // If error indicates exam_id column not found, fallback to test_id
      if (qInsertRes.error.message.includes("exam_id")) {
        console.info("[saveGeneratedTestFn] Retrying question insert with 'test_id' instead of 'exam_id'");
        candidateQuestions = candidateQuestions.map(({ exam_id, ...rest }) => ({
          ...rest,
          test_id: exam.id
        }));
        qInsertRes = await adminClient.from('cbt_questions').insert(candidateQuestions);
      }

      // If error mentions max_points or time_limit_seconds, strip unsupported columns
      if (qInsertRes.error && (qInsertRes.error.message.includes("max_points") || qInsertRes.error.message.includes("time_limit_seconds"))) {
        console.info("[saveGeneratedTestFn] Retrying question insert without extended timer/points columns");
        candidateQuestions = candidateQuestions.map(({ max_points, time_limit_seconds, ...rest }: any) => rest);
        qInsertRes = await adminClient.from('cbt_questions').insert(candidateQuestions);
      }

      if (qInsertRes.error) {
        throw new Error("Failed to insert CBT questions into Supabase: " + qInsertRes.error.message);
      }
    }

    // 3. Automated Branded PDF & CSV Question Paper Generation (Stored in Cloudflare R2)
    let generatedPdfUrl = "";
    let generatedCsvUrl = "";
    try {
      const { exportAndStoreExamPaper } = await import("./cbt-exam-export.server");
      
      const targetLabels: string[] = [];
      if (resolvedInternIds.length > 0) {
        const { data: profs } = await adminClient.from('profiles').select('full_name, email').in('id', resolvedInternIds.slice(0, 5));
        if (profs) targetLabels.push(...profs.map(p => p.full_name || p.email));
        if (resolvedInternIds.length > 5) targetLabels.push(`+${resolvedInternIds.length - 5} more candidates`);
      }
      if (resolvedTeamIds.length > 0) {
        targetLabels.push(...resolvedTeamIds.map(t => `Team: ${t}`));
      }

      const exportResult = await exportAndStoreExamPaper({
        exam: { ...fullPayload, id: exam.id },
        questions: args.questions,
        targetLabels
      });

      generatedPdfUrl = exportResult.pdfUrl;
      generatedCsvUrl = exportResult.csvUrl;

      if (generatedPdfUrl || generatedCsvUrl) {
        await adminClient.from('cbt_exams').update({
          pdf_url: generatedPdfUrl || null,
          csv_url: generatedCsvUrl || null
        }).eq('id', exam.id);
      }
    } catch (paperErr) {
      console.error("[saveGeneratedTestFn] Branded Paper generation notice:", paperErr);
    }

    if (max_attempts !== undefined) {
      try {
        await adminClient.from('site_settings').upsert(
          {
            id: `cbt_exam_meta_${testId}`,
            enabled: true,
            value: JSON.stringify({ max_attempts: Number(max_attempts) || 1, updated_at: new Date().toISOString() }),
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'id' }
        );
      } catch {}
    }

    invalidateCache("admin_cbt_tests");

    // 4. Automated Candidate Notification Emails via Brevo
    try {
      let targetEmails: { email: string; name: string; internId?: string; internRole?: string }[] = [];
      if (resolvedInternIds.length > 0) {
        const { data: profiles } = await adminClient
          .from('profiles')
          .select('id, email, full_name, intern_id, position, department')
          .in('id', resolvedInternIds);
        if (profiles) {
          targetEmails.push(...profiles.map(p => ({ 
            email: p.email, 
            name: p.full_name || "Intern",
            internId: p.intern_id || `VCS-INT-${p.id.slice(0, 8).toUpperCase()}`,
            internRole: p.position || p.department || "Technical Intern"
          })));
        }
      }
      if (resolvedTeamIds.length > 0) {
        const { data: taskProfiles } = await adminClient
          .from('tasks')
          .select('assigned_to, profiles:assigned_to(id, email, full_name, intern_id, position, department)')
          .in('team_id', resolvedTeamIds);
        if (taskProfiles) {
          const seen = new Set(targetEmails.map(t => t.email));
          for (const t of taskProfiles) {
            const prof: any = t.profiles;
            if (prof?.email && !seen.has(prof.email)) {
              seen.add(prof.email);
              targetEmails.push({ 
                email: prof.email, 
                name: prof.full_name || "Intern",
                internId: prof.intern_id || `VCS-INT-${prof.id?.slice(0, 8)?.toUpperCase() || "PROV"}`,
                internRole: prof.position || prof.department || "Technical Intern"
              });
            }
          }
        }
      }

      const totalQuestions = args.questions.length;
      const totalScore = args.questions.reduce((sum: number, q: any) => sum + (Number(q.max_points) || 10), 0);
      const questionTypes = Array.from(new Set(args.questions.map((q: any) => q.question_type || 'mcq')));

      for (const target of targetEmails) {
        if (target.email) {
          await sendCbtAssignmentEmail({
            to: target.email,
            internName: target.name,
            internId: target.internId,
            internRole: target.internRole,
            examId: exam.id,
            testId: exam.id,
            testTitle: title || 'New Assessment',
            description,
            totalQuestions,
            timeLimitMinutes: Number(time_limit_minutes) || 30,
            questionTypes,
            maxAttempts: Number(max_attempts) || 1,
            totalScore,
            passingScore: Number(passing_score) || 50,
            enableCamera: enable_camera !== false,
            cameraStrictness: camera_strictness || 'standard',
            deadline,
            isExtension: false
          });
        }
      }
    } catch (emailErr) {
      console.warn("[saveGeneratedTestFn] Automated email dispatch encountered an issue:", emailErr);
    }

    const totalAssignedCount = resolvedInternIds.length + resolvedTeamIds.length;
    return { 
      success: true, 
      testId: exam.id, 
      pdfUrl: generatedPdfUrl,
      csvUrl: generatedCsvUrl,
      message: `Exam successfully created and assigned to ${totalAssignedCount > 0 ? `${totalAssignedCount} candidate/team targets` : "candidates"}! Branded PDF question paper & CSV generated and stored securely.` 
    };
  });

export const getInternTestSessionFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ testId: z.string() }).parse(d))
  .handler(async ({ data: args, context }) => {
    const adminClient = getAdminClient();
    
    const [{ data: test, error: testErr }, { data: questions, error: qErr }, { data: profile }, { data: userSubmissions }, { data: metaRow }] = await Promise.all([
      adminClient.from('cbt_exams').select('*').eq('id', args.testId).single(),
      adminClient.from('cbt_questions').select('*').eq('exam_id', args.testId).order('order_index', { ascending: true }),
      adminClient.from('profiles').select('id, intern_id, employee_id, full_name, email').eq('id', context.user.id).single(),
      adminClient.from('cbt_submissions').select('id, submitted_at, total_score').eq('exam_id', args.testId).eq('intern_id', context.user.id),
      adminClient.from('site_settings').select('value').eq('id', `cbt_exam_meta_${args.testId}`).maybeSingle()
    ]);
    if (testErr || !test) throw new Error("Test not found");

    let metaMaxAttempts: number | null = null;
    try {
      if (metaRow?.value) metaMaxAttempts = Number(JSON.parse(String(metaRow.value)).max_attempts) || null;
    } catch {}

    const completedSubmissions = (userSubmissions || []).filter(
      (s: any) => Boolean(s.submitted_at) || s.status === "submitted" || s.status === "graded"
    );
    const attemptsUsed = completedSubmissions.length;
    const maxAttempts = metaMaxAttempts ?? (Number(test.max_attempts) || 1);
    const isUnlimited = maxAttempts >= 999 || maxAttempts === 0;
    const canAttempt = isUnlimited || attemptsUsed < maxAttempts;

    if (!canAttempt) {
      throw new Error(`Maximum attempt limit reached. You have completed all ${maxAttempts} allowed attempt(s) for this assessment.`);
    }

    // Track live "Taking Exam" status immediately in cbt_submissions
    try {
      const existingInProgress = (userSubmissions || []).find(
        (s: any) => !s.submitted_at && s.status !== "submitted" && s.status !== "graded"
      );
      if (!existingInProgress) {
        await adminClient.from("cbt_submissions").insert({
          exam_id: args.testId,
          intern_id: context.user.id,
          status: "in_progress",
          started_at: new Date().toISOString(),
        });
        invalidateCache("admin_cbt_tests");
      }
    } catch (liveErr) {
      console.warn("[startInternTestFn] in_progress tracking notice:", liveErr);
    }
    
    let questionsData = questions;
    if (qErr && qErr.message?.includes("exam_id")) {
      const { data: fallbackQ } = await adminClient
        .from('cbt_questions')
        .select('*')
        .eq('test_id', args.testId)
        .order('order_index', { ascending: true });
      questionsData = fallbackQ;
    }

    let safeQuestions = (questionsData || []).map((q: any) => {
      const normalizedOpts = normalizeCbtOptions(q.options, q.question_type);
      let testCases = q.test_cases;
      try { if (typeof testCases === 'string') testCases = JSON.parse(testCases); } catch (e) {}

      return {
        id: q.id,
        question_type: q.question_type || 'mcq',
        question_text: q.question_text,
        options: normalizedOpts.length > 0 ? normalizedOpts : null,
        reference_code: q.reference_code || q.code_snippet || null,
        test_cases: Array.isArray(testCases) ? testCases : null,
        max_points: q.max_points || 10,
        time_limit_seconds: q.time_limit_seconds || 60
      };
    });

    if (test.shuffle_questions) {
      safeQuestions = [...safeQuestions].sort(() => Math.random() - 0.5);
    }

    const candidateId = profile?.intern_id || profile?.employee_id || "INT-PENDING";
    const candidateEmail = profile?.email || context.user.email || "";
    const resolvedProctoringMode = test.proctoring_mode || (test.enable_camera !== false ? (test.camera_strictness === "monitoring" ? "camera_monitoring" : "camera_malpractice") : "focus_only");

    return { 
      test: {
        ...test,
        internId: candidateId,
        internEmail: candidateEmail,
        internName: profile?.full_name || candidateEmail || "Candidate",
        attemptsUsed,
        maxAttempts,
        isUnlimited,
        currentAttemptNumber: attemptsUsed + 1,
        proctoring_mode: resolvedProctoringMode,
        allow_ctrl_keys: Boolean(test.allow_ctrl_keys),
        allow_screen_share: Boolean(test.allow_screen_share)
      }, 
      questions: safeQuestions,
      internId: candidateId,
      internEmail: candidateEmail
    };
  });

export const submitCbtExamFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    testId: z.string(),
    answers: z.any(),
    proctoringLogs: z.any()
  }).parse(d))
  .handler(async ({ data: args, context }) => {
    const adminClient = getAdminClient();
    const userId = context.user.id;

    let sub: any = null;
    const { data: inProg } = await adminClient
      .from('cbt_submissions')
      .select('id')
      .eq('exam_id', args.testId)
      .eq('intern_id', userId)
      .is('submitted_at', null)
      .limit(1)
      .maybeSingle();

    if (inProg?.id) {
      const { data: updatedSub } = await adminClient
        .from('cbt_submissions')
        .update({
          status: "submitted",
          submitted_at: new Date().toISOString(),
        })
        .eq('id', inProg.id)
        .select()
        .single();
      sub = updatedSub;
    } else {
      const { data: insertedSub } = await adminClient
        .from('cbt_submissions')
        .insert({
          exam_id: args.testId,
          intern_id: userId,
          status: "submitted",
          submitted_at: new Date().toISOString(),
        })
        .select()
        .single();
      sub = insertedSub;
    }

    invalidateCache("admin_cbt_tests");
    if (!sub) throw new Error("Failed to save submission");

    const subId = sub.id;

    let pLogs = args.proctoringLogs || [];
    try { if (typeof pLogs === 'string') pLogs = JSON.parse(pLogs); } catch(e){}

    if (Array.isArray(pLogs) && pLogs.length > 0) {
      await adminClient.from('cbt_malpractice_logs').insert(
        pLogs.map((l: any) => ({
           submission_id: subId,
           infraction_type: l.reason,
           description: JSON.stringify(l),
           timestamp: l.time || new Date().toISOString()
        }))
      );
    }

    // Trigger grading via AI Gateway immediately
    let { data: questions, error: qErr } = await adminClient.from('cbt_questions').select('*').eq('exam_id', args.testId);
    if (!questions || questions.length === 0 || (qErr && qErr.message?.includes("exam_id"))) {
      const qFallback = await adminClient.from('cbt_questions').select('*').eq('test_id', args.testId);
      if (qFallback.data && qFallback.data.length > 0) {
        questions = qFallback.data;
      }
    }
    const { data: test } = await adminClient.from('cbt_exams').select('*').eq('id', args.testId).single();
    
    let totalScore = 0;
    
    let answersObj = args.answers;
    try { if (typeof answersObj === 'string') answersObj = JSON.parse(answersObj); } catch (e) {}

    let insertAnswers: any[] = [];
    let globalAiFeedback: any = {};
    let questionsReview: any[] = [];

    for (const q of (questions || [])) {
      const internAnswer = answersObj ? answersObj[q.id] : null;
      let correctAnswer = q.correct_answer;
      try { if (typeof correctAnswer === 'string') correctAnswer = JSON.parse(correctAnswer); } catch(e) {}
      
      let qScore = 0;
      let qFeedback = "";
      let isQuestionCorrect = false;
      let codingVerification: any = null;

      const normalizedOpts = normalizeCbtOptions(q.options, q.question_type);
      const isOptionBased = normalizedOpts.length > 0 || q.question_type === 'mcq' || q.question_type === 'true_false' || q.question_type === 'aptitude';

      if (isOptionBased) {
        if (!internAnswer) {
          qScore = 0;
          isQuestionCorrect = false;
          qFeedback = "Unanswered question.";
        } else {
          const internId = typeof internAnswer === 'object' ? String(internAnswer?.id || '') : String(internAnswer);
          const internText = typeof internAnswer === 'object' ? String(internAnswer?.text || '') : String(internAnswer);
          const correctId = typeof correctAnswer === 'object' ? String(correctAnswer?.id || '') : String(correctAnswer ?? '');
          const correctText = typeof correctAnswer === 'object' ? String(correctAnswer?.text || '') : String(correctAnswer ?? '');

          let matchingCorrectOpt = normalizedOpts.find((o: any) => 
            String(o.id).trim().toLowerCase() === correctId.trim().toLowerCase() ||
            String(o.text).trim().toLowerCase() === correctId.trim().toLowerCase()
          );

          const isMatch = 
            (Boolean(internId) && Boolean(correctId) && internId.trim().toLowerCase() === correctId.trim().toLowerCase()) ||
            (Boolean(internText) && Boolean(correctText) && internText.trim().toLowerCase() === correctText.trim().toLowerCase()) ||
            (Boolean(internId) && Boolean(correctText) && internId.trim().toLowerCase() === correctText.trim().toLowerCase()) ||
            (Boolean(matchingCorrectOpt) && Boolean(internId) && String(matchingCorrectOpt?.id).trim().toLowerCase() === internId.trim().toLowerCase()) ||
            (Boolean(matchingCorrectOpt) && Boolean(internText) && String(matchingCorrectOpt?.text).trim().toLowerCase() === internText.trim().toLowerCase()) ||
            (q.question_type === 'true_false' && (
              (correctId.toLowerCase().startsWith('t') && (internId.toLowerCase().startsWith('t') || internId.toLowerCase() === 'a' || internText.toLowerCase().startsWith('t'))) ||
              (correctId.toLowerCase().startsWith('f') && (internId.toLowerCase().startsWith('f') || internId.toLowerCase() === 'b' || internText.toLowerCase().startsWith('f'))) ||
              (correctId.toLowerCase() === 'a' && (internId.toLowerCase().startsWith('t') || internId.toLowerCase() === 'a' || internText.toLowerCase().startsWith('t'))) ||
              (correctId.toLowerCase() === 'b' && (internId.toLowerCase().startsWith('f') || internId.toLowerCase() === 'b' || internText.toLowerCase().startsWith('f')))
            ));

          qScore = isMatch ? (q.max_points || 10) : 0;
          isQuestionCorrect = isMatch;
          qFeedback = isMatch ? 'Correct. Selected option matches verified solution.' : 'Incorrect. Option mismatch.';
          totalScore += qScore;
        }
      } else if (q.question_type === 'coding') {
        const studentCode = typeof internAnswer === 'string' ? internAnswer.trim() : (internAnswer ? JSON.stringify(internAnswer) : "");
        if (!studentCode) {
          qScore = 0;
          isQuestionCorrect = false;
          qFeedback = "No code submitted. Output check failed.";
          codingVerification = {
            output_matches: false,
            passed_test_cases: 0,
            total_test_cases: 1,
            actual_output: "None (unanswered)",
            expected_output: "Refer to problem test cases",
            allocated_score: 0
          };
        } else {
          try {
            const prompt = `You are an automated code verification test runner and unit test judge.
EVALUATE CANDIDATE SUBMITTED CODE:
Problem: ${q.question_text}
Reference Context / Required Output / Expected Solution: ${JSON.stringify(correctAnswer)}
Candidate Submitted Code:
\`\`\`
${studentCode}
\`\`\`
Max Possible Points: ${q.max_points || 10}

Verification Instructions:
1. Determine whether the candidate code compiles/runs and produces the EXACT required output.
2. If required output is produced correctly, set output_matches to true and allocate full score (${q.max_points || 10}). If partially correct, allocate proportionate points. If non-working or wrong output, allocate 0.

Respond strictly in valid JSON format:
{
  "output_matches": boolean,
  "allocated_score": number,
  "passed_test_cases": number,
  "total_test_cases": number,
  "actual_output": "...",
  "expected_output": "...",
  "feedback": "..."
}`;
            const res = await generateAiJson<{
              output_matches: boolean;
              allocated_score: number;
              passed_test_cases: number;
              total_test_cases: number;
              actual_output: string;
              expected_output: string;
              feedback: string;
            }>({
              model: 'gemini-1.5-flash',
              prompt,
            });
            const resJson = res.data || ({} as any);
            const matches = Boolean(resJson.output_matches);
            qScore = typeof resJson.allocated_score === 'number' 
              ? resJson.allocated_score 
              : (matches ? (q.max_points || 10) : 0);
            isQuestionCorrect = matches || qScore >= ((q.max_points || 10) * 0.7);
            qFeedback = `${matches ? "✓ Required output verified & passed." : "✗ Required output check failed."} ${resJson.feedback || ""}`;
            codingVerification = {
              output_matches: matches,
              passed_test_cases: resJson.passed_test_cases ?? (matches ? 1 : 0),
              total_test_cases: resJson.total_test_cases ?? 1,
              actual_output: resJson.actual_output || "",
              expected_output: resJson.expected_output || "",
              allocated_score: qScore
            };
            totalScore += qScore;
          } catch (e) {
            console.error("[Coding verification error]:", e);
            qScore = 0;
            qFeedback = 'Automated verification error during evaluation.';
          }
        }
      } else {
        if (!internAnswer) {
          qFeedback = 'No answer provided.';
        } else {
          try {
            const prompt = `Evaluate this student answer strictly for technical correctness and provide constructive feedback.
Question: ${q.question_text}
Expected Answer Context: ${JSON.stringify(correctAnswer)}
Student Answer: ${JSON.stringify(internAnswer)}
Max Points Possible: ${q.max_points || 10}

Return JSON with exactly this schema: { "score": number, "feedback": "reasoning" }`;
            const res = await generateAiJson<{ score: number; feedback: string }>({
              model: 'gemini-1.5-flash',
              prompt,
            });
            const resJson = res.data || ({} as any);
            qScore = resJson.score || 0;
            qFeedback = resJson.feedback || "";
            isQuestionCorrect = qScore >= ((q.max_points || 10) * 0.6);
            totalScore += qScore;
          } catch (e) {
            qFeedback = 'Error grading with AI.';
          }
        }
      }

      globalAiFeedback[q.id] = { score: qScore, max: q.max_points, feedback: qFeedback, coding_verification: codingVerification };

      questionsReview.push({
        question_id: q.id,
        question_text: q.question_text,
        question_type: q.question_type,
        options: normalizedOpts.length > 0 ? normalizedOpts : q.options,
        intern_answer: internAnswer,
        correct_answer: correctAnswer,
        explanation: q.explanation || "Official pre-marked solution.",
        test_cases: q.test_cases || null,
        coding_verification: codingVerification,
        is_correct: isQuestionCorrect,
        score: qScore,
        max_points: q.max_points || 10,
        feedback: qFeedback
      });

      insertAnswers.push({
         submission_id: subId,
         question_id: q.id,
         selected_option: isOptionBased ? (typeof internAnswer === 'string' ? internAnswer : JSON.stringify(internAnswer)) : null,
         subjective_answer: !isOptionBased ? (typeof internAnswer === 'string' ? internAnswer : JSON.stringify(internAnswer)) : null,
         ai_score: qScore,
         ai_feedback: qFeedback
      });
    }

    if (insertAnswers.length > 0) {
      await adminClient.from('cbt_answers').insert(insertAnswers);
    }
    
    const maxPossibleScore = (questions || []).reduce((acc: number, curr: any) => acc + (curr.max_points || 10), 0) || 100;
    const percentage = Math.round((totalScore / maxPossibleScore) * 100);
    const passed = percentage >= (test?.passing_score || 50);

    const finalScore = Math.round(totalScore);
    const submissionSummary = {
      totalScore: finalScore,
      maxPossibleScore,
      percentage,
      passed,
      passing_score: test?.passing_score || 50,
      questionsReview,
      submittedAt: new Date().toISOString()
    };
    
    try {
      const { error: updErr } = await adminClient.from('cbt_submissions').update({
         total_score: finalScore,
         ai_feedback: JSON.stringify(submissionSummary),
         status: 'graded'
      }).eq('id', subId);
      if (updErr) {
        console.warn("[submitCbtExamFn] Error updating full submission payload, attempting minimal update:", updErr.message);
        await adminClient.from('cbt_submissions').update({
           total_score: finalScore,
           status: 'graded'
        }).eq('id', subId);
      }
    } catch (e: any) {
      console.error("[submitCbtExamFn] Failed to update cbt_submissions:", e);
      try {
        await adminClient.from('cbt_submissions').update({
           total_score: finalScore,
           status: 'graded'
        }).eq('id', subId);
      } catch (_) {}
    }
    
    invalidateCache("all_cbt_submissions");
    return { 
      success: true, 
      submissionId: subId, 
      score: finalScore, 
      maxPossibleScore, 
      percentage, 
      passed, 
      questionsReview 
    };
  });

export const listAdminTestsFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async (): Promise<any[]> => {
    return getOrSetCache("admin_cbt_tests", 5000, async () => {
      const adminClient = getAdminClient();
      const [{ data: exams }, { data: subs }] = await Promise.all([
        adminClient.from('cbt_exams').select('*').order('created_at', { ascending: false }),
        adminClient.from('cbt_submissions').select('id, exam_id, intern_id, status, started_at, submitted_at'),
      ]);
      const statsByExam: Record<string, { inProgress: number; submitted: number }> = {};
      for (const s of (subs || [])) {
        const eid = s.exam_id;
        if (!eid) continue;
        if (!statsByExam[eid]) statsByExam[eid] = { inProgress: 0, submitted: 0 };
        if (s.submitted_at || s.status === 'submitted' || s.status === 'graded') {
          statsByExam[eid].submitted += 1;
        } else {
          statsByExam[eid].inProgress += 1;
        }
      }
      return (exams || []).map((ex: any) => ({
        ...ex,
        in_progress_count: statsByExam[ex.id]?.inProgress || 0,
        submitted_count: statsByExam[ex.id]?.submitted || 0,
      }));
    });
  });

export const deleteAdminTestFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) => z.object({ testId: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const adminClient = getAdminClient();
    const testId = data.testId;

    try {
      // 1. Fetch all submission IDs belonging to this exam
      const { data: subs, error: subFetchErr } = await adminClient
        .from('cbt_submissions')
        .select('id')
        .or(`exam_id.eq.${testId},test_id.eq.${testId}`);

      if (subFetchErr) {
        console.warn("[deleteAdminTestFn] Submissions lookup notice:", subFetchErr.message);
      }

      const subIds = (subs || []).map((s: any) => s.id).filter(Boolean);

      // 2. Cascade delete dependent child records (answers and malpractice logs)
      if (subIds.length > 0) {
        const [ansDel, logsDel] = await Promise.all([
          adminClient.from('cbt_answers').delete().in('submission_id', subIds),
          adminClient.from('cbt_malpractice_logs').delete().in('submission_id', subIds),
        ]);
        if (ansDel.error) console.warn("[deleteAdminTestFn] answers delete notice:", ansDel.error.message);
        if (logsDel.error) console.warn("[deleteAdminTestFn] malpractice logs delete notice:", logsDel.error.message);

        // 3. Delete submissions
        const { error: subDelErr } = await adminClient.from('cbt_submissions').delete().in('id', subIds);
        if (subDelErr) console.warn("[deleteAdminTestFn] submissions delete notice:", subDelErr.message);
      }

      // Also clean up any orphan submissions by exam_id or test_id
      await adminClient.from('cbt_submissions').delete().or(`exam_id.eq.${testId},test_id.eq.${testId}`);

      // 4. Cascade delete all questions for this exam
      const { error: qDelErr } = await adminClient
        .from('cbt_questions')
        .delete()
        .or(`exam_id.eq.${testId},test_id.eq.${testId}`);
      if (qDelErr) {
        console.warn("[deleteAdminTestFn] questions delete notice:", qDelErr.message);
      }

      // 5. Delete the main exam entry
      const { error: examDelErr } = await adminClient
        .from('cbt_exams')
        .delete()
        .eq('id', testId);

      if (examDelErr) {
        throw new Error(`Database error while deleting exam: ${examDelErr.message}`);
      }

      // 6. Clean up metadata & immediately invalidate server caches
      try {
        await adminClient.from('site_settings').delete().eq('id', `cbt_exam_meta_${testId}`);
      } catch {}

      invalidateCache("admin_cbt_tests");
      invalidateCache("cbt_targets_v2");

      return { success: true, testId };
    } catch (err: any) {
      console.error("[deleteAdminTestFn] Cascade delete failed:", err);
      throw new Error(err.message || "Failed to delete assigned test.");
    }
  });

export const toggleAdminTestStatusFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) => z.object({ testId: z.string(), status: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const adminClient = getAdminClient();
    const { error } = await adminClient.from('cbt_exams').update({ status: data.status }).eq('id', data.testId);
    if (error) throw new Error(error.message);
    if (max_attempts !== undefined) {
      try {
        await adminClient.from('site_settings').upsert(
          {
            id: `cbt_exam_meta_${testId}`,
            enabled: true,
            value: JSON.stringify({ max_attempts: Number(max_attempts) || 1, updated_at: new Date().toISOString() }),
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'id' }
        );
      } catch {}
    }

    invalidateCache("admin_cbt_tests");
    return { success: true };
  });

export const getInternSubmissionResultFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ testId: z.string(), submissionId: z.string().optional() }).parse(d))
  .handler(async ({ data: args, context }) => {
    const adminClient = getAdminClient();
    const userId = context.user.id;
    
    let query = adminClient
      .from('cbt_submissions')
      .select('*, cbt_exams(*)')
      .eq('exam_id', args.testId);

    if (args.submissionId) {
      query = query.eq('id', args.submissionId);
    } else {
      query = query.eq('intern_id', userId);
    }

    const { data: sub } = await query.order('started_at', { ascending: false }).limit(1).maybeSingle();
    if (!sub) return null;

    let parsedFeedback: any = null;
    try {
      if (typeof sub.ai_feedback === 'string') {
        parsedFeedback = JSON.parse(sub.ai_feedback);
      }
    } catch {}

    const [{ data: questions }, { data: answers }, { data: logs }] = await Promise.all([
      adminClient.from('cbt_questions').select('*').eq('exam_id', args.testId).order('order_index', { ascending: true }),
      adminClient.from('cbt_answers').select('*').eq('submission_id', sub.id),
      adminClient.from('cbt_malpractice_logs').select('*').eq('submission_id', sub.id).order('timestamp', { ascending: true })
    ]);

    const passingScore = sub.cbt_exams?.passing_score || 50;
    const maxScore = (questions || []).reduce((acc: number, q: any) => acc + (q.max_points || 10), 0) || 100;
    const pointsFromAnswers = (answers || []).reduce((acc: number, a: any) => acc + (Number(a.ai_score) || 0), 0);
    const actualScore = Math.max(Number(sub.total_score) || 0, pointsFromAnswers);
    const percentage = parsedFeedback?.percentage ?? (maxScore > 0 ? Math.round((actualScore / maxScore) * 100) : 0);
    const passed = percentage >= passingScore;

    // Auto-heal DB row if total_score is 0 or less than answer points, or if status is still 'submitted'
    if (((sub.total_score === 0 || !sub.total_score) && actualScore > 0) || sub.status === 'submitted') {
      sub.total_score = Math.round(actualScore);
      sub.status = 'graded';
      try {
        await adminClient.from('cbt_submissions').update({
          total_score: Math.round(actualScore),
          status: 'graded'
        }).eq('id', sub.id);
        invalidateCache("all_cbt_submissions");
      } catch (_) {}
    }

    const maxAttempts = sub.cbt_exams?.max_attempts ?? 1;
    const isUnlimited = maxAttempts >= 999 || maxAttempts === 0;
    const { count: attemptsUsedCount } = await adminClient
      .from('cbt_submissions')
      .select('*', { count: 'exact', head: true })
      .eq('exam_id', args.testId)
      .eq('intern_id', sub.intern_id);
    const attemptsUsed = attemptsUsedCount || 1;
    const canRetake = isUnlimited || (attemptsUsed < maxAttempts);

    return {
      ...sub,
      score: actualScore,
      percentage,
      passed,
      maxScore,
      passingScore,
      questions: questions || [],
      answers: answers || [],
      questionsReview: parsedFeedback?.questionsReview || null,
      proctoring_logs: logs || [],
      canRetake,
      attemptsUsed,
      maxAttempts,
      isUnlimited
    };
  });

export const getUniversalSubmissionScoreFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ submissionId: z.string().optional(), testId: z.string().optional() }).parse(d))
  .handler(async ({ data: args }) => {
    const adminClient = getAdminClient();
    let query = adminClient
      .from('cbt_submissions')
      .select('*, cbt_exams(*), profiles:intern_id(id, full_name, email, intern_id)');

    if (args.submissionId) {
      query = query.eq('id', args.submissionId);
    } else if (args.testId) {
      query = query.eq('exam_id', args.testId);
    } else {
      return null;
    }

    const { data: sub } = await query.order('submitted_at', { ascending: false }).limit(1).maybeSingle();
    if (!sub) return null;

    let parsedFeedback: any = null;
    try {
      if (typeof sub.ai_feedback === 'string') {
        parsedFeedback = JSON.parse(sub.ai_feedback);
      }
    } catch {}

    const [{ data: questions }, { data: answers }, { data: logs }] = await Promise.all([
      adminClient.from('cbt_questions').select('*').eq('exam_id', sub.exam_id).order('order_index', { ascending: true }),
      adminClient.from('cbt_answers').select('*').eq('submission_id', sub.id),
      adminClient.from('cbt_malpractice_logs').select('*').eq('submission_id', sub.id).order('timestamp', { ascending: true })
    ]);

    const passingScore = sub.cbt_exams?.passing_score || 50;
    const maxScore = (questions || []).reduce((acc: number, q: any) => acc + (q.max_points || 10), 0) || 100;
    const percentage = parsedFeedback?.percentage ?? Math.round(((sub.total_score || 0) / maxScore) * 100);
    const passed = parsedFeedback?.passed ?? (percentage >= passingScore);

    return {
      submission: sub,
      score: sub.total_score,
      percentage,
      passed,
      maxScore,
      passingScore,
      questions: questions || [],
      answers: answers || [],
      questionsReview: parsedFeedback?.questionsReview || null,
      proctoring_logs: logs || []
    };
  });

export const getAdminTestQuestionsFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ testId: z.string() }).parse(d))
  .handler(async ({ data: args }) => {
    const adminClient = getAdminClient();
    let { data: questions, error } = await adminClient
      .from('cbt_questions')
      .select('*')
      .eq('exam_id', args.testId)
      .order('order_index', { ascending: true });

    if (error && error.message?.includes("exam_id")) {
      const res = await adminClient
        .from('cbt_questions')
        .select('*')
        .eq('test_id', args.testId)
        .order('order_index', { ascending: true });
      questions = res.data;
    }
    return questions || [];
  });

export const recordInternLoginSessionFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    sessionId: z.string(),
    expiresAt: z.number(),
    userAgent: z.string().optional()
  }).parse(d))
  .handler(async ({ data: args, context }) => {
    const adminClient = getAdminClient();
    const userId = context.user.id;
    try {
      await adminClient.from("site_settings").upsert({
        id: `intern_session_${userId}`,
        value: {
          user_id: userId,
          session_id: args.sessionId,
          expires_at: new Date(args.expiresAt).toISOString(),
          created_at: new Date().toISOString(),
          duration_days: 7,
          user_agent: args.userAgent || "browser"
        },
        updated_at: new Date().toISOString()
      });
    } catch (e) {
      console.warn("[recordInternLoginSessionFn] session log notice:", e);
    }
    return { success: true, sessionId: args.sessionId };
  });

export const listInternSubmissionsFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<any[]> => {
    const adminClient = getAdminClient();
    const userId = context.user.id;
    const [{ data: subs }, { data: metaRows }] = await Promise.all([
      adminClient.from('cbt_submissions').select('*, cbt_exams(*)').eq('intern_id', userId).order('started_at', { ascending: false }),
      adminClient.from('site_settings').select('id, value').like('id', 'cbt_exam_meta_%')
    ]);
    const metaMap: Record<string, number> = {};
    for (const r of (metaRows || [])) {
      try {
        const eid = String(r.id).replace('cbt_exam_meta_', '');
        const parsed = JSON.parse(String(r.value || '{}'));
        if (parsed.max_attempts) metaMap[eid] = Number(parsed.max_attempts);
      } catch {}
    }
    
    // Count submissions per exam
    const attemptsPerExam: Record<string, number> = {};
    for (const s of (subs || [])) {
      attemptsPerExam[s.exam_id] = (attemptsPerExam[s.exam_id] || 0) + 1;
    }

    const enriched = (subs || []).map((sub: any) => {
      const exam = sub.cbt_exams;
      const maxAttempts = metaMap[sub.exam_id] ?? (Number(exam?.max_attempts) || 1);
      const isUnlimited = maxAttempts >= 999 || maxAttempts === 0;
      const attemptsCount = attemptsPerExam[sub.exam_id] || 1;
      const canRetake = exam?.status === 'published' && (isUnlimited || attemptsCount < maxAttempts);

      return {
        ...sub,
        attemptsUsed: attemptsCount,
        maxAttempts,
        isUnlimited,
        canRetake,
      };
    });

    return enriched;
  });

export const listCbtTargetsFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    return getOrSetCache("cbt_targets_v2", 10000, async () => {
      const supabase = getAdminClient();
      
      const [{ data: interns }, { data: tasks }] = await Promise.all([
        supabase.from("profiles").select("id, full_name, email, intern_id, position, department").in("role", ["intern", "employee"]),
        supabase.from("tasks").select("team_id, team_name").not("team_id", "is", null)
      ]);
      
      const uniqueTeams: any[] = [];
      const seenIds = new Set();
      for (const t of (tasks || [])) {
         if (!seenIds.has(t.team_id)) {
            seenIds.add(t.team_id);
            uniqueTeams.push({ id: t.team_id, name: t.team_name || t.team_id });
         }
      }
      
      return { interns: interns || [], teams: uniqueTeams };
    });
  });
export const listAdminTestSubmissionsFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) => z.object({ testId: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const adminClient = getAdminClient();
    const { data: subs } = await adminClient
      .from('cbt_submissions')
      .select('*, profiles(full_name, email)')
      .eq('exam_id', data.testId)
      .order('submitted_at', { ascending: false });

    if (!subs || subs.length === 0) return [];

    // Auto-heal any 0 or missing score submissions by checking their answers
    const zeroSubs = subs.filter(s => !s.total_score || s.total_score === 0);
    if (zeroSubs.length > 0) {
      const zeroSubIds = zeroSubs.map(s => s.id);
      const { data: ans } = await adminClient
        .from('cbt_answers')
        .select('submission_id, ai_score')
        .in('submission_id', zeroSubIds);

      if (ans && ans.length > 0) {
        const sumBySub: Record<string, number> = {};
        for (const a of ans) {
          sumBySub[a.submission_id] = (sumBySub[a.submission_id] || 0) + (Number(a.ai_score) || 0);
        }
        for (const s of subs) {
          if (sumBySub[s.id] && sumBySub[s.id] > 0) {
            s.total_score = Math.round(sumBySub[s.id]);
            // heal row asynchronously
            adminClient
              .from('cbt_submissions')
              .update({ total_score: Math.round(sumBySub[s.id]), status: 'graded' })
              .eq('id', s.id)
              .then(() => {}, () => {});
          }
        }
      }
    }

    return subs;
  });
export const listInternAvailableExamsFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const adminClient = getAdminClient();
    const userId = context.user.id;
    
    // Fetch all needed data in parallel
    const [{ data: exams }, { data: userTasks }, { data: submissions }, { data: metaRows }] = await Promise.all([
      adminClient.from('cbt_exams').select('*').eq('status', 'published'),
      adminClient.from('tasks').select('team_id').eq('assigned_to', userId).not('team_id', 'is', null),
      adminClient.from('cbt_submissions').select('id, exam_id, total_score, submitted_at').eq('intern_id', userId),
      adminClient.from('site_settings').select('id, value').like('id', 'cbt_exam_meta_%')
    ]);
    const metaMap: Record<string, number> = {};
    for (const r of (metaRows || [])) {
      try {
        const eid = String(r.id).replace('cbt_exam_meta_', '');
        const parsed = JSON.parse(String(r.value || '{}'));
        if (parsed.max_attempts) metaMap[eid] = Number(parsed.max_attempts);
      } catch {}
    }
    
    const userTeams = Array.from(new Set((userTasks || []).map(t => t.team_id)));
    
    // Filter exams where intern_ids contains userId OR team_ids overlaps with userTeams
    const targetedExams = (exams || []).filter(exam => {
      const isTargetedIntern = exam.intern_ids && exam.intern_ids.includes(userId);
      const isTargetedTeam = exam.team_ids && exam.team_ids.some((tid: string) => userTeams.includes(tid));
      return isTargetedIntern || isTargetedTeam;
    });
    
    const subsByExam: Record<string, any[]> = {};
    for (const s of (submissions || [])) {
      if (!subsByExam[s.exam_id]) subsByExam[s.exam_id] = [];
      subsByExam[s.exam_id].push(s);
    }

    const availableExams = targetedExams.map(exam => {
      const examSubs = subsByExam[exam.id] || [];
      const attemptsUsed = examSubs.length;
      const maxAttempts = metaMap[exam.id] ?? (Number(exam.max_attempts) || 1);
      const isUnlimited = maxAttempts >= 999 || maxAttempts === 0;
      const hasAttemptsRemaining = isUnlimited || attemptsUsed < maxAttempts;
      const lastScore = examSubs.length > 0 ? examSubs[0].total_score : null;

      return {
        ...exam,
        attemptsUsed,
        maxAttempts,
        isUnlimited,
        hasAttemptsRemaining,
        canRetake: hasAttemptsRemaining && attemptsUsed > 0,
        isNew: attemptsUsed === 0,
        lastScore
      };
    });
    
    // Return exams that have attempts remaining
    return availableExams.filter(exam => exam.hasAttemptsRemaining);
  });

export const reassignAdminTestFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    testId: z.string(),
    target_type: z.enum(['intern', 'team', 'manual']),
    target_id: z.union([z.string(), z.array(z.string())]).optional(),
    target_ids: z.array(z.string()).optional(),
    target_intern_ids: z.array(z.string()).optional(),
    target_team_ids: z.array(z.string()).optional(),
    deadline: z.string().optional(),
    enable_camera: z.boolean().optional(),
    camera_strictness: z.string().optional(),
    proctoring_mode: z.string().optional(),
    allow_ctrl_keys: z.boolean().optional(),
    allow_screen_share: z.boolean().optional(),
    max_attempts: z.number().optional(),
    time_limit_minutes: z.number().optional(),
    passing_score: z.number().optional(),
  }).parse(d))
  .handler(async ({ data: args }) => {
    const adminClient = getAdminClient();
    const { 
      testId, 
      target_type, 
      target_id, 
      target_ids, 
      target_intern_ids, 
      target_team_ids, 
      deadline, 
      enable_camera, 
      camera_strictness, 
      proctoring_mode,
      allow_ctrl_keys,
      allow_screen_share,
      max_attempts,
      time_limit_minutes, 
      passing_score 
    } = args;

    const { data: test, error: fetchErr } = await adminClient
      .from('cbt_exams')
      .select('*')
      .eq('id', testId)
      .single();

    if (fetchErr || !test) throw new Error("Exam not found");

    const updatePayload: any = {
      status: 'published',
    };

    if (deadline !== undefined) {
      updatePayload.deadline = normalizeCbtDeadlineIso(deadline);
      invalidateCache("admin_cbt_tests");
    }
    if (enable_camera !== undefined) {
      updatePayload.enable_camera = enable_camera;
      updatePayload.camera_required = enable_camera;
    }
    if (camera_strictness !== undefined) updatePayload.camera_strictness = camera_strictness;
    if (proctoring_mode !== undefined) updatePayload.proctoring_mode = proctoring_mode;
    if (allow_ctrl_keys !== undefined) updatePayload.allow_ctrl_keys = Boolean(allow_ctrl_keys);
    if (allow_screen_share !== undefined) updatePayload.allow_screen_share = Boolean(allow_screen_share);
    if (max_attempts !== undefined) updatePayload.max_attempts = Number(max_attempts);
    if (time_limit_minutes !== undefined) updatePayload.time_limit_minutes = Number(time_limit_minutes);
    if (passing_score !== undefined) updatePayload.passing_score = Number(passing_score);

    // Resolve multi-targets
    const newInterns: string[] = Array.isArray(target_intern_ids) ? [...target_intern_ids] : [];
    const newTeams: string[] = Array.isArray(target_team_ids) ? [...target_team_ids] : [];

    const rawTargets: string[] = [];
    if (Array.isArray(target_ids)) rawTargets.push(...target_ids);
    if (Array.isArray(target_id)) rawTargets.push(...target_id);
    else if (typeof target_id === 'string' && target_id && target_id !== 'none') rawTargets.push(target_id.trim());

    if (target_type === 'team') {
      newTeams.push(...rawTargets);
    } else {
      newInterns.push(...rawTargets);
    }

    const existingTeams = Array.isArray(test.team_ids) ? test.team_ids : [];
    const existingInterns = Array.isArray(test.intern_ids) ? test.intern_ids : [];

    const finalTeams = Array.from(new Set([...existingTeams, ...newTeams].filter(Boolean)));
    const finalInterns = Array.from(new Set([...existingInterns, ...newInterns].filter(Boolean)));

    updatePayload.team_ids = finalTeams;
    updatePayload.intern_ids = finalInterns;
    updatePayload.allocation_mode = finalTeams.length > 0 && finalInterns.length === 0 ? 'team' : 'individual';

    let { error: updateErr } = await adminClient
      .from('cbt_exams')
      .update(updatePayload)
      .eq('id', testId);

    if (updateErr) {
      console.warn("[reassignAdminTestFn] Primary update failed, trying safe fallback:", updateErr.message);
      const fallbackPayload: any = {
        status: 'published',
      };
      if (deadline !== undefined) fallbackPayload.deadline = deadline || null;
      if (enable_camera !== undefined) fallbackPayload.enable_camera = enable_camera;
      if (time_limit_minutes !== undefined) fallbackPayload.time_limit_minutes = Number(time_limit_minutes);
      if (passing_score !== undefined) fallbackPayload.passing_score = Number(passing_score);
      if (camera_strictness !== undefined) fallbackPayload.camera_strictness = camera_strictness;
      
      const fallbackRes = await adminClient.from('cbt_exams').update(fallbackPayload).eq('id', testId);
      if (fallbackRes.error) {
        throw new Error("Failed to assign exam: " + fallbackRes.error.message);
      }
    }

    if (max_attempts !== undefined) {
      try {
        await adminClient.from('site_settings').upsert(
          {
            id: `cbt_exam_meta_${testId}`,
            enabled: true,
            value: JSON.stringify({ max_attempts: Number(max_attempts) || 1, updated_at: new Date().toISOString() }),
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'id' }
        );
      } catch {}
    }

    invalidateCache("admin_cbt_tests");

    // Send notification email to all newly assigned targets via Brevo
    try {
      let targetEmails: { email: string; name: string; internId?: string; internRole?: string }[] = [];
      if (newInterns.length > 0) {
        const { data: profiles } = await adminClient
          .from('profiles')
          .select('id, email, full_name, intern_id, position, department')
          .in('id', newInterns);
        if (profiles) {
          targetEmails.push(...profiles.map(p => ({ 
            email: p.email, 
            name: p.full_name || "Intern",
            internId: p.intern_id || `VCS-INT-${p.id.slice(0, 8).toUpperCase()}`,
            internRole: p.position || p.department || "Technical Intern"
          })));
        }
      }
      if (newTeams.length > 0) {
        const { data: taskProfiles } = await adminClient
          .from('tasks')
          .select('assigned_to, profiles:assigned_to(id, email, full_name, intern_id, position, department)')
          .in('team_id', newTeams);
        if (taskProfiles) {
          const seen = new Set(targetEmails.map(t => t.email));
          for (const t of taskProfiles) {
            const prof: any = t.profiles;
            if (prof?.email && !seen.has(prof.email)) {
              seen.add(prof.email);
              targetEmails.push({ 
                email: prof.email, 
                name: prof.full_name || "Intern",
                internId: prof.intern_id || `VCS-INT-${prof.id?.slice(0, 8)?.toUpperCase() || "PROV"}`,
                internRole: prof.position || prof.department || "Technical Intern"
              });
            }
          }
        }
      }

      for (const target of targetEmails) {
        if (target.email) {
          await sendCbtAssignmentEmail({
            to: target.email,
            internName: target.name,
            internId: target.internId,
            internRole: target.internRole,
            examId: testId,
            testId,
            testTitle: test.title,
            description: test.description,
            timeLimitMinutes: updatePayload.time_limit_minutes || test.time_limit_minutes || 30,
            passingScore: updatePayload.passing_score || test.passing_score || 50,
            enableCamera: updatePayload.enable_camera ?? (test.enable_camera !== false),
            cameraStrictness: updatePayload.camera_strictness || test.camera_strictness || 'standard',
            deadline: updatePayload.deadline ?? test.deadline,
            isExtension: false
          });
        }
      }
    } catch (err) {
      console.warn("[reassignAdminTestFn] Email notification warning:", err);
    }

    return { 
      success: true, 
      message: `Exam successfully assigned to ${newInterns.length + newTeams.length} candidate(s)/team(s)! Notification emails dispatched.` 
    };
  });

export const getAdminExamPaperDownloadsFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ 
    testId: z.string(),
    regenerate: z.boolean().optional()
  }).parse(d))
  .handler(async ({ data: args, context }) => {
    const adminClient = getAdminClient();
    const userId = context.user.id;

    // Admin authorization check: only admins can download official exam papers & solution guides
    const { data: profile } = await adminClient
      .from('profiles')
      .select('role')
      .eq('id', userId)
      .single();

    const role = (profile?.role || '').toLowerCase();
    const isAdmin = ['admin', 'super_admin', 'director', 'founder', 'manager'].includes(role);
    if (!isAdmin) {
      throw new Error("Access restricted: Official Exam Papers & Solution Guides are strictly restricted to administrators.");
    }

    const { data: exam, error: examErr } = await adminClient
      .from('cbt_exams')
      .select('*')
      .eq('id', args.testId)
      .single();

    if (examErr || !exam) throw new Error("Exam not found");

    if (exam.pdf_url && exam.csv_url && !args.regenerate) {
      return { 
        pdfUrl: exam.pdf_url, 
        csvUrl: exam.csv_url, 
        title: exam.title 
      };
    }

    // Generate papers on demand if not present
    const { data: questions } = await adminClient
      .from('cbt_questions')
      .select('*')
      .eq('exam_id', args.testId)
      .order('order_index', { ascending: true });

    const { exportAndStoreExamPaper } = await import("./cbt-exam-export.server");
    const { pdfUrl, csvUrl } = await exportAndStoreExamPaper({
      exam,
      questions: questions || [],
      targetLabels: exam.allocation_mode === 'team' ? (exam.team_ids || []) : (exam.intern_ids || [])
    });

    if (pdfUrl || csvUrl) {
      await adminClient.from('cbt_exams').update({
        pdf_url: pdfUrl || exam.pdf_url,
        csv_url: csvUrl || exam.csv_url,
      }).eq('id', args.testId);
      if (max_attempts !== undefined) {
      try {
        await adminClient.from('site_settings').upsert(
          {
            id: `cbt_exam_meta_${testId}`,
            enabled: true,
            value: JSON.stringify({ max_attempts: Number(max_attempts) || 1, updated_at: new Date().toISOString() }),
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'id' }
        );
      } catch {}
    }

    invalidateCache("admin_cbt_tests");
    }

    return { 
      pdfUrl: pdfUrl || exam.pdf_url || "", 
      csvUrl: csvUrl || exam.csv_url || "",
      title: exam.title
    };
  });

export const extendAdminTestDeadlineFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    testId: z.string(),
    deadline: z.string(),
    notifyInterns: z.boolean().optional(),
  }).parse(d))
  .handler(async ({ data: args }) => {
    const adminClient = getAdminClient();
    const { testId, deadline, notifyInterns = true } = args;

    const { data: test, error: fetchErr } = await adminClient
      .from('cbt_exams')
      .select('*')
      .eq('id', testId)
      .single();

    if (fetchErr || !test) throw new Error("Exam not found");

    const { error: updateErr } = await adminClient
      .from('cbt_exams')
      .update({ deadline: normalizeCbtDeadlineIso(deadline) || deadline })
      .eq('id', testId);

    if (updateErr) throw new Error("Failed to extend deadline: " + updateErr.message);
    invalidateCache("admin_cbt_tests");

    if (notifyInterns) {
      try {
        let targetEmails: { email: string; name: string; internId?: string; internRole?: string }[] = [];
        if (test.intern_ids && test.intern_ids.length > 0) {
          const { data: profiles } = await adminClient
            .from('profiles')
            .select('id, email, full_name, intern_id, position, department')
            .in('id', test.intern_ids);
          if (profiles) {
            targetEmails = profiles.map(p => ({ 
              email: p.email, 
              name: p.full_name || "Intern",
              internId: p.intern_id || `VCS-INT-${p.id.slice(0, 8).toUpperCase()}`,
              internRole: p.position || p.department || "Technical Intern"
            }));
          }
        }
        if (test.team_ids && test.team_ids.length > 0) {
          const { data: taskProfiles } = await adminClient
            .from('tasks')
            .select('assigned_to, profiles:assigned_to(id, email, full_name, intern_id, position, department)')
            .in('team_id', test.team_ids);
          if (taskProfiles) {
            const seen = new Set(targetEmails.map(t => t.email));
            for (const t of taskProfiles) {
              const prof: any = t.profiles;
              if (prof?.email && !seen.has(prof.email)) {
                seen.add(prof.email);
                targetEmails.push({ 
                  email: prof.email, 
                  name: prof.full_name || "Intern",
                  internId: prof.intern_id || `VCS-INT-${prof.id?.slice(0, 8)?.toUpperCase() || "PROV"}`,
                  internRole: prof.position || prof.department || "Technical Intern"
                });
              }
            }
          }
        }

        for (const target of targetEmails) {
          if (target.email) {
            await sendCbtAssignmentEmail({
              to: target.email,
              internName: target.name,
              internId: target.internId,
              internRole: target.internRole,
              examId: testId,
              testId,
              testTitle: test.title,
              description: test.description,
              timeLimitMinutes: test.time_limit_minutes || 30,
              passingScore: test.passing_score || 50,
              enableCamera: test.enable_camera !== false,
              cameraStrictness: test.camera_strictness || 'standard',
              deadline,
              isExtension: true
            });
          }
        }
      } catch (err) {
        console.warn("[extendAdminTestDeadlineFn] Email dispatch error:", err);
      }
    }

    return { 
      success: true, 
      message: `Deadline updated to ${formatCbtDeadlineIST(normalizeCbtDeadlineIso(deadline) || deadline)}` 
    };
  });

export const getAdminSubmissionDetailFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ submissionId: z.string() }).parse(d))
  .handler(async ({ data: args }) => {
    const adminClient = getAdminClient();
    const { data: submission, error: subErr } = await adminClient
      .from('cbt_submissions')
      .select('*, profiles(id, full_name, email, intern_id), cbt_exams(*)')
      .eq('id', args.submissionId)
      .single();

    if (subErr || !submission) throw new Error("Submission not found");

    const [{ data: answers }, { data: malpracticeLogs }, { data: questions }] = await Promise.all([
      adminClient.from('cbt_answers').select('*').eq('submission_id', args.submissionId),
      adminClient.from('cbt_malpractice_logs').select('*').eq('submission_id', args.submissionId).order('timestamp', { ascending: true }),
      adminClient.from('cbt_questions').select('*').eq('exam_id', submission.exam_id).order('order_index', { ascending: true }),
    ]);

    const answersList = answers || [];
    const questionsList = questions || [];
    const pointsFromAnswers = answersList.reduce((acc: number, a: any) => acc + (Number(a.ai_score) || 0), 0);
    const maxScore = questionsList.reduce((acc: number, q: any) => acc + (Number(q.max_points) || 10), 0) || 100;
    const actualScore = Math.max(Number(submission.total_score) || 0, pointsFromAnswers);

    // Auto-heal DB row if total_score was 0 or less than answer points, or if status was still 'submitted'
    if (((submission.total_score === 0 || !submission.total_score) && pointsFromAnswers > 0) || submission.status === 'submitted') {
      submission.total_score = Math.round(actualScore);
      submission.status = 'graded';
      try {
        await adminClient.from('cbt_submissions').update({
          total_score: Math.round(actualScore),
          status: 'graded'
        }).eq('id', args.submissionId);
        invalidateCache("all_cbt_submissions");
      } catch (err: any) {
        console.warn("[getAdminSubmissionDetailFn] Healing update error:", err?.message);
      }
    } else if (actualScore > (submission.total_score || 0)) {
      submission.total_score = Math.round(actualScore);
    }

    return {
      submission,
      answers: answersList,
      malpracticeLogs: malpracticeLogs || [],
      questions: questionsList,
      totalPointsAwarded: actualScore,
      maxScore,
    };
  });

export const overrideSubmissionScoreFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    submissionId: z.string(),
    newScore: z.number().min(0).max(100),
    reviewRemarks: z.string().optional()
  }).parse(d))
  .handler(async ({ data: args }) => {
    const adminClient = getAdminClient();
    const { error } = await adminClient
      .from('cbt_submissions')
      .update({
        total_score: args.newScore,
        ai_feedback: args.reviewRemarks || "Score manually verified and updated by administrator.",
        status: 'graded'
      })
      .eq('id', args.submissionId);

    if (error) throw new Error(error.message);
    invalidateCache("all_cbt_submissions");
    return { success: true, message: "Submission score updated successfully!" };
  });

export const listAllCbtSubmissionsFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    return getOrSetCache("all_cbt_submissions", 5000, async () => {
      const adminClient = getAdminClient();
      const { data: subs, error } = await adminClient
        .from('cbt_submissions')
        .select('*, cbt_exams(title, passing_score), profiles(full_name, email, intern_id)')
        .order('submitted_at', { ascending: false });
      if (error) {
        console.error(error);
        return [];
      }
      return subs || [];
    });
  });

export const grantInternRetakeFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    submissionId: z.string(),
    reason: z.string().optional()
  }).parse(d))
  .handler(async ({ data: args }) => {
    const adminClient = getAdminClient();
    const { submissionId, reason } = args;

    const { data: sub, error: subErr } = await adminClient
      .from('cbt_submissions')
      .select('*, profiles(email, full_name), cbt_exams(title, id)')
      .eq('id', submissionId)
      .single();

    if (subErr || !sub) throw new Error("Submission not found");

    // Cleanly delete submission and answers to allow fresh retake
    await adminClient.from('cbt_answers').delete().eq('submission_id', submissionId);
    await adminClient.from('cbt_malpractice_logs').delete().eq('submission_id', submissionId);
    await adminClient.from('cbt_submissions').delete().eq('id', submissionId);

    invalidateCache("all_cbt_submissions");

    // Send automated email to candidate
    const candidateEmail = sub.profiles?.email;
    if (candidateEmail) {
      const brevoKey = getEnv("BREVO_API_KEY");
      const resendKey = getEnv("RESEND_API_KEY");
      const portalUrl = "https://portal.vyntyraconsultancyservices.in";
      const careersUrl = "https://portal.vyntyraconsultancyservices.in";
      const examUrl = `${portalUrl}/cbt/${sub.cbt_exams?.id || sub.exam_id}`;
      const examTitle = sub.cbt_exams?.title || "Assessment";
      const candidateName = sub.profiles?.full_name || "Candidate";

      const retakeHtml = `<!doctype html>
<html>
<head><meta charset="utf-8"><title>Assessment Retake Approved</title></head>
<body style="margin:0;padding:32px 16px;background-color:#f9fafb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111827;">
  <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background-color:#ffffff;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;">
    <tr>
      <td style="padding:28px 36px;border-bottom:1px solid #e5e7eb;">
        <table role="presentation" border="0" cellspacing="0" cellpadding="0">
          <tr>
            <td style="vertical-align:middle;width:36px;">
              <img src="https://portal.vyntyraconsultancyservices.in/icon-512.png" alt="Vyntyra" width="32" height="32" style="display:block;border-radius:6px;" />
            </td>
            <td style="vertical-align:middle;padding-left:12px;">
              <span style="font-size:17px;font-weight:600;color:#111827;letter-spacing:-0.01em;">Vyntyra Assessment Directorate</span>
            </td>
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td style="padding:36px;line-height:1.6;font-size:15px;color:#111827;">
        <h2 style="font-size:22px;font-weight:600;color:#111827;margin:0 0 16px;letter-spacing:-0.02em;">Assessment Retake Approved</h2>
        <p style="margin:0 0 16px;color:#374151;">Dear <strong>${candidateName}</strong>,</p>
        <p style="margin:0 0 20px;color:#374151;">Your previous assessment submission for <strong>${examTitle}</strong> has been officially reset and approved for a fresh attempt by the assessment administrator.</p>
        
        <div style="border:1px solid #e5e7eb;border-radius:6px;padding:16px 20px;background:#f9fafb;margin-bottom:24px;">
          <div style="font-size:11px;font-weight:600;color:#6b7280;text-transform:uppercase;letter-spacing:0.05em;margin-bottom:4px;">Assessment Name</div>
          <div style="font-size:15px;font-weight:600;color:#111827;">${examTitle}</div>
          ${reason ? `<div style="margin-top:10px;padding-top:10px;border-top:1px solid #e5e7eb;font-size:13px;color:#374151;"><strong>Administrator Remarks:</strong> ${reason}</div>` : ""}
        </div>

        <p style="margin:0 0 24px;color:#374151;">Please ensure you are connected to a stable internet network and have enabled screen recording and camera permissions prior to launching.</p>
        
        <div style="margin:24px 0;">
          <a href="${examUrl}" style="display:inline-block;background-color:#0f172a;color:#ffffff;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:600;font-size:14px;">Launch Retake Assessment</a>
        </div>

        <div style="margin-top:32px;padding-top:20px;border-top:1px solid #e5e7eb;">
          <p style="margin:0 0 8px 0;color:#111827;font-size:15px;">Sincerely,</p>
          <div style="margin:8px 0 10px 0;">
            <img src="https://portal.vyntyraconsultancyservices.in/signature.png" alt="Executive Signature" width="130" style="display:block;max-width:130px;height:auto;" />
          </div>
          <div style="font-size:15px;font-weight:700;color:#111827;line-height:1.4;">Jami Eswar Anil Kumar</div>
          <div style="font-size:13px;color:#0284c7;font-weight:600;">Founder &amp; Managing Director</div>
          <div style="font-size:12px;color:#64748b;">Vyntyra Consultancy Services &middot; Project VyNexa</div>
        </div>
      </td>
    </tr>
    <tr>
      <td style="background-color:#f9fafb;border-top:1px solid #e5e7eb;padding:24px 36px;color:#64748b;font-size:11.5px;line-height:1.6;">
        <div><strong>Vyntyra Consultancy Services</strong> &middot; ISO 9001:2015 Certified &middot; MSME Registered</div>
        <div style="margin-top:4px;">Candidate Portal: <a href="${portalUrl}" style="color:#0284c7;text-decoration:none;">${portalUrl}</a> &middot; Support: <a href="mailto:careers@vyntyraconsultancyservices.in" style="color:#0284c7;text-decoration:none;">careers@vyntyraconsultancyservices.in</a></div>
      </td>
    </tr>
  </table>
</body>
</html>`;

      let sent = false;
      if (brevoKey) {
        try {
          const bRes = await fetch("https://api.brevo.com/v3/smtp/email", {
            method: "POST",
            headers: {
              "accept": "application/json",
              "content-type": "application/json",
              "api-key": brevoKey,
            },
            body: JSON.stringify({
              sender: { name: "Vyntyra Assessments", email: "careers@vyntyraconsultancyservices.in" },
              to: [{ email: candidateEmail, name: candidateName }],
              subject: `[VyNexa Connect] Retake Approved: ${examTitle}`,
              htmlContent: retakeHtml,
            }),
          });
          if (bRes.ok) sent = true;
        } catch (e) {
          console.warn("[grantInternRetakeFn] Brevo retake dispatch error:", e);
        }
      }

      if (!sent && resendKey) {
        try {
          const { Resend } = await import("resend");
          const resend = new Resend(resendKey);
          await resend.emails.send({
            from: "VyNexa Connect <noreply@vyntyraconsultancyservices.in>",
            to: candidateEmail,
            subject: `[VyNexa Connect] Retake Approved: ${examTitle}`,
            html: retakeHtml,
          });
        } catch (err) {
          console.warn("[grantInternRetakeFn] Resend retake dispatch error:", err);
        }
      }
    }

    return { success: true, message: "Attempt reset! Intern has been granted a fresh retake and notified via email." };
  });

export const clearSubmissionStrikesFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    submissionId: z.string(),
  }).parse(d))
  .handler(async ({ data: args }) => {
    const adminClient = getAdminClient();
    await adminClient.from('cbt_malpractice_logs').delete().eq('submission_id', args.submissionId);
    await adminClient.from('cbt_submissions').update({ malpractice_warnings: 0 }).eq('id', args.submissionId);
    invalidateCache("all_cbt_submissions");
    return { success: true, message: "All violations and strikes cleared for this candidate." };
  });

export const toggleAdminExamScreenShareFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    testId: z.string(),
    allowScreenShare: z.boolean(),
  }).parse(d))
  .handler(async ({ data: args }) => {
    const adminClient = getAdminClient();
    const { error } = await adminClient
      .from('cbt_exams')
      .update({ allow_screen_share: args.allowScreenShare })
      .eq('id', args.testId);

    if (error) {
      console.error("[toggleAdminExamScreenShareFn] Error:", error);
      throw new Error(error.message);
    }

    invalidateCache("admin_cbt_exams");
    return { success: true, allowScreenShare: args.allowScreenShare };
  });


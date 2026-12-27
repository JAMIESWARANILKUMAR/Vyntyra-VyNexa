import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

export interface CbtQuestionAudit {
  question_id: string;
  question_number: number;
  question_text: string;
  question_type: string;
  max_points: number;
  awarded_score: number;
  is_correct: boolean;
  candidate_answer: string;
  correct_answer: string;
  explanation?: string;
  feedback?: string;
}

export interface CbtNextAttemptSuggestion {
  title: string;
  category: "concept" | "technique" | "strategy" | "benchmark";
  advice: string;
}

export interface CbtReportData {
  candidateName: string;
  candidateEmail: string;
  internId: string;
  examTitle: string;
  examDescription?: string;
  submittedAt: string;
  submissionId: string;
  totalScore: number;
  maxScore: number;
  percentage: number;
  passingScore: number;
  passed: boolean;
  totalQuestions: number;
  correctCount: number;
  partialCount: number;
  incorrectCount: number;
  accuracyRate: number;
  infractionsCount: number;
  malpracticeLogs?: any[];
  questions: CbtQuestionAudit[];
  suggestions: CbtNextAttemptSuggestion[];
  reportMode?: "intern" | "admin";
}

export function generateNextAttemptSuggestions(
  questions: CbtQuestionAudit[],
  passingScore: number,
  percentage: number,
  totalScore: number,
  maxScore: number
): CbtNextAttemptSuggestion[] {
  const suggestions: CbtNextAttemptSuggestion[] = [];
  const missedQuestions = questions.filter((q) => q.awarded_score < q.max_points);

  if (percentage < passingScore) {
    const pointsNeeded = Math.max(1, Math.ceil((passingScore / 100) * maxScore) - totalScore);
    suggestions.push({
      title: "Score Target for Passing Qualification",
      category: "benchmark",
      advice: `You are currently at ${percentage}%. You need ${pointsNeeded} additional points to cross the ${passingScore}% passing threshold. Turning ${Math.ceil(pointsNeeded / 10)} of your ${missedQuestions.length} missed questions into full marks will secure qualification.`,
    });
  } else {
    suggestions.push({
      title: "Passing Benchmark Achieved",
      category: "benchmark",
      advice: `Congratulations on clearing the ${passingScore}% benchmark with ${percentage}%! To reach the 90%+ master tier on your next attempt, focus on eliminating partial marks in subjective and scenario questions.`,
    });
  }

  const missedTf = missedQuestions.filter((q) => q.question_type.toLowerCase() === "true_false");
  if (missedTf.length > 0) {
    suggestions.push({
      title: "True / False Conceptual Precision",
      category: "technique",
      advice: `You missed ${missedTf.length} True/False question(s). Look carefully at qualifiers and verify every statement against your submitted task report.`,
    });
  }

  const missedSubjective = missedQuestions.filter((q) => {
    const t = q.question_type.toLowerCase();
    return t === "short_answer" || t === "long_answer" || t === "subjective";
  });
  if (missedSubjective.length > 0) {
    suggestions.push({
      title: "Structured Written Explanations",
      category: "strategy",
      advice: `In written answers, provide concrete domain reasoning, metrics, and direct references from your task report to capture full rubric marks.`,
    });
  }

  if (suggestions.length < 3) {
    suggestions.push({
      title: "Time Allocation & Exam Pacing",
      category: "strategy",
      advice: "Allocate 45-60 seconds per MCQ/True-False item and reserve extra time for scenario and written analysis questions.",
    });
  }

  return suggestions;
}

/**
 * Formats an answer concisely for the Answer Key table:
 * - True/False -> "True" or "False"
 * - MCQ / Option letter -> "A", "B", "C", "D"
 * - Long subjective text -> concise preview (full text rendered in structured layout below)
 */
function formatConciseAnswer(raw: string, questionType: string): { short: string; isLong: boolean } {
  const cleaned = String(raw || "").trim();
  if (!cleaned || cleaned === "(Unanswered)") {
    return { short: "(Unanswered)", isLong: false };
  }

  const qType = (questionType || "").toLowerCase();

  if (qType === "true_false") {
    const low = cleaned.toLowerCase();
    if (low === "true" || low === "t" || low.startsWith("true ") || low.startsWith("true.") || low === "a") {
      return { short: "True", isLong: false };
    }
    if (low === "false" || low === "f" || low.startsWith("false ") || low.startsWith("false.") || low === "b") {
      return { short: "False", isLong: false };
    }
  }

  // Handle JSON object answer like {"id":"A","text":"..."}
  if (cleaned.startsWith("{")) {
    try {
      const parsed = JSON.parse(cleaned);
      const id = parsed?.id || parsed?.answer || parsed?.option;
      if (id) return formatConciseAnswer(String(id), questionType);
    } catch {}
  }

  // Extract single option letter A/B/C/D if it's an MCQ/Scenario/Aptitude choice
  const optionMatch = cleaned.match(/^([A-Da-d])(?:[\.\)\:\-\s]|$)/);
  if (optionMatch && (qType === "mcq" || qType === "scenario" || qType === "aptitude" || cleaned.length <= 3 || /^[A-Da-d][\.\)\:\s]/.test(cleaned))) {
    return { short: optionMatch[1].toUpperCase(), isLong: false };
  }

  if (cleaned.length > 55) {
    return { short: `${cleaned.slice(0, 52)}... (See Detailed Layout)`, isLong: true };
  }

  return { short: cleaned, isLong: false };
}

/**
 * Generates a deterministic 64-bit (16 hex chars) secret verification key for the marksheet.
 */
async function generate64BitSecretKey(seed: string): Promise<string> {
  try {
    if (typeof crypto !== "undefined" && crypto.subtle) {
      const buf = new TextEncoder().encode(seed);
      const hash = await crypto.subtle.digest("SHA-256", buf);
      const bytes = Array.from(new Uint8Array(hash)).slice(0, 8); // 8 bytes = 64 bits
      const hex = bytes.map((b) => b.toString(16).padStart(2, "0").toUpperCase()).join("");
      return `${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}`;
    }
  } catch {}
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < seed.length; i++) {
    h1 ^= seed.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= seed.charCodeAt(i) + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const hex =
    (h1 >>> 0).toString(16).padStart(8, "0").toUpperCase() +
    (h2 >>> 0).toString(16).padStart(8, "0").toUpperCase();
  return `${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}`;
}

async function fetchImageAsDataUrl(url: string): Promise<string | null> {
  if (typeof window === "undefined" || !url) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/**
 * Draws a crisp vector barcode with encoded bars + human-readable code underneath.
 */
function drawVectorBarcode(
  doc: jsPDF,
  code: string,
  x: number,
  y: number,
  width: number,
  height: number,
  label?: string
) {
  doc.setFillColor(15, 23, 42);
  let cursor = x;
  const endX = x + width;
  // Start guard bars
  doc.rect(cursor, y, 0.7, height, "F");
  cursor += 1.2;
  doc.rect(cursor, y, 0.4, height, "F");
  cursor += 1.0;

  let idx = 0;
  while (cursor < endX - 2.5) {
    const ch = code.charCodeAt(idx % Math.max(1, code.length)) || 65;
    const barW = ((ch + idx * 7) % 3 === 0 ? 0.95 : (ch + idx) % 2 === 0 ? 0.6 : 0.35);
    const gapW = ((ch + idx * 3) % 2 === 0 ? 0.55 : 0.85);
    if (cursor + barW <= endX - 2.2) {
      doc.rect(cursor, y, barW, height, "F");
    }
    cursor += barW + gapW;
    idx++;
  }

  // End guard bars
  doc.rect(endX - 1.6, y, 0.4, height, "F");
  doc.rect(endX - 0.8, y, 0.7, height, "F");

  doc.setFont("courier", "bold");
  doc.setFontSize(6);
  doc.setTextColor(51, 65, 85);
  doc.text(label || code, x + width / 2, y + height + 2.6, { align: "center" });
}

export async function downloadCbtDetailedReportPdf(data: CbtReportData): Promise<void> {
  const doc = new jsPDF({ format: "a4", unit: "mm" });
  const PW = 210;
  const PH = 297;
  const ML = 14;
  const MR = PW - 14;
  const TW = MR - ML;

  const black: [number, number, number] = [15, 23, 42];
  const slate: [number, number, number] = [71, 85, 105];
  const redQ: [number, number, number] = [200, 24, 24]; // Questions in Red
  const greenA: [number, number, number] = [21, 128, 61]; // Answers in Green
  const emerald: [number, number, number] = [16, 185, 129];
  const rose: [number, number, number] = [225, 29, 72];

  const examCode = `VYN-CBT-${(data.submissionId || data.internId || "2026").replace(/[^A-Za-z0-9]/g, "").slice(0, 10).toUpperCase()}`;
  const secretKey64 = await generate64BitSecretKey(
    `${data.submissionId}|${data.internId}|${data.examTitle}|${data.totalScore}/${data.maxScore}|${data.submittedAt}`
  );

  // Load VyNexa Logo & Founder Signature cleanly
  const [logoDataUrl, sigDataUrl] = await Promise.all([
    fetchImageAsDataUrl("/icon-512.png"),
    fetchImageAsDataUrl("/signature.png"),
  ]);

  const paintWhitePage = () => {
    doc.setFillColor(255, 255, 255);
    doc.rect(0, 0, PW, PH, "F");
  };

  paintWhitePage();

  // ── TOP BRANDING HEADER (WHITE BACKGROUND) ──
  let y = 10;

  // Left: VyNexa Logo + Brand Title
  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, "PNG", ML, y, 14, 14);
    } catch {}
  } else {
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.5);
    doc.rect(ML, y, 14, 14);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.text("VYN", ML + 7, y + 8.5, { align: "center" });
  }

  const brandX = ML + 17;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(...black);
  doc.text("VYNTYRA CONSULTANCY SERVICES", brandX, y + 4.5);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(...slate);
  doc.text("PROJECT VYNEXA • OFFICIAL CBT MARKSHEET & ANSWER SHEET", brandX, y + 8.8);

  doc.setFont("courier", "bold");
  doc.setFontSize(7);
  doc.setTextColor(...black);
  doc.text(`EXAM CODE: ${examCode}   |   INTERN ID: ${data.internId || "VCS-INT"}`, brandX, y + 12.8);

  // Right: Top Barcode + Qualification Badge
  drawVectorBarcode(doc, `${examCode}-${data.internId}`, MR - 48, y, 48, 7.5, examCode);

  const badgeText = data.passed ? "QUALIFIED / PASSED" : "RETAKE REQUIRED";
  const badgeBg = data.passed ? emerald : rose;
  doc.setFillColor(...badgeBg);
  doc.roundedRect(MR - 48, y + 11.5, 48, 5.5, 1, 1, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  doc.setTextColor(255, 255, 255);
  doc.text(badgeText, MR - 24, y + 15.2, { align: "center" });

  y += 20;
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.4);
  doc.line(ML, y, MR, y);
  y += 4;

  // ── CANDIDATE & EXAMINATION DETAILS ──
  autoTable(doc, {
    startY: y,
    head: [["CANDIDATE DETAILS", "EXAMINATION DETAILS"]],
    body: [
      [
        `Name:       ${data.candidateName}\nEmail:      ${data.candidateEmail}\nIntern ID:  ${data.internId}`,
        `Exam Title: ${data.examTitle}\nExam ID:    ${examCode}\nSubmitted:  ${data.submittedAt}`,
      ],
    ],
    theme: "grid",
    headStyles: { fillColor: [248, 250, 252], textColor: black, fontStyle: "bold", fontSize: 7.5, lineColor: [203, 213, 225], lineWidth: 0.2 },
    bodyStyles: { fillColor: [255, 255, 255], fontSize: 7.5, textColor: black, cellPadding: 3, font: "courier", lineColor: [203, 213, 225], lineWidth: 0.2 },
    styles: { overflow: "linebreak" },
    margin: { left: ML, right: ML, top: 24, bottom: 26 },
  });

  // @ts-ignore
  y = (doc.lastAutoTable?.finalY || y + 24) + 4;

  // ── SCORECARD SUMMARY ──
  autoTable(doc, {
    startY: y,
    head: [["SCORE", "PERCENTAGE", "PASS MARK", "CORRECT", "PARTIAL", "INCORRECT", "ACCURACY"]],
    body: [
      [
        `${data.totalScore} / ${data.maxScore}`,
        `${data.percentage}%`,
        `${data.passingScore}%`,
        `${data.correctCount} / ${data.totalQuestions}`,
        `${data.partialCount}`,
        `${data.incorrectCount}`,
        `${data.accuracyRate}%`,
      ],
    ],
    theme: "grid",
    headStyles: { fillColor: [241, 245, 249], textColor: black, fontStyle: "bold", fontSize: 7, halign: "center", lineColor: [203, 213, 225], lineWidth: 0.2 },
    bodyStyles: { fillColor: [255, 255, 255], fontSize: 8, fontStyle: "bold", textColor: black, halign: "center", cellPadding: 2.5, lineColor: [203, 213, 225], lineWidth: 0.2 },
    margin: { left: ML, right: ML, top: 24, bottom: 26 },
  });

  // @ts-ignore
  y = (doc.lastAutoTable?.finalY || y + 18) + 5;

  // ── STRUCTURED ANSWER SHEET TABLE (QUESTION IN RED, CONCISE ANSWER IN GREEN) ──
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(...black);
  doc.text("OFFICIAL ANSWER SHEET (QUESTION-WISE CONCISE KEY & RESPONSE)", ML, y);
  y += 2.5;

  const longAnswerItems: { qNum: number; qType: string; question: string; candidateAns: string; correctAns: string; feedback: string }[] = [];

  const answerRows = data.questions.map((q) => {
    const qTypeLabel = (q.question_type || "mcq").toUpperCase().replace(/_/g, " ");
    const cand = formatConciseAnswer(q.candidate_answer, q.question_type);
    const corr = formatConciseAnswer(q.correct_answer, q.question_type);

    if (cand.isLong || corr.isLong) {
      longAnswerItems.push({
        qNum: q.question_number,
        qType: qTypeLabel,
        question: q.question_text,
        candidateAns: q.candidate_answer || "(Unanswered)",
        correctAns: q.correct_answer || "Refer to explanation",
        feedback: q.feedback || q.explanation || "",
      });
    }

    return [
      `Q${q.question_number}`,
      qTypeLabel,
      q.question_text,
      cand.short,
      corr.short,
      `${q.awarded_score}/${q.max_points}`,
    ];
  });

  autoTable(doc, {
    startY: y,
    head: [["#", "TYPE", "QUESTION (RED)", "YOUR ANSWER (GREEN)", "CORRECT ANSWER (GREEN)", "MARKS"]],
    body: answerRows,
    theme: "grid",
    headStyles: { fillColor: [248, 250, 252], textColor: black, fontStyle: "bold", fontSize: 7, halign: "center", lineColor: [203, 213, 225], lineWidth: 0.25 },
    bodyStyles: { fillColor: [255, 255, 255], fontSize: 7.2, cellPadding: 2.5, lineColor: [226, 232, 240], lineWidth: 0.2, valign: "top" },
    columnStyles: {
      0: { cellWidth: 10, halign: "center", fontStyle: "bold", textColor: black },
      1: { cellWidth: 22, halign: "center", fontStyle: "bold", fontSize: 6.2, textColor: slate },
      2: { cellWidth: 84, textColor: redQ, fontStyle: "bold" }, // Question in RED
      3: { cellWidth: 26, halign: "center", textColor: greenA, fontStyle: "bold" }, // Candidate Answer in GREEN
      4: { cellWidth: 26, halign: "center", textColor: greenA, fontStyle: "bold" }, // Correct Answer in GREEN
      5: { cellWidth: 14, halign: "center", fontStyle: "bold", textColor: black },
    },
    didParseCell: (hookData) => {
      if (hookData.section === "body" && hookData.column.index === 5) {
        const text = String(hookData.cell.raw || "");
        if (text.startsWith("0/")) {
          hookData.cell.styles.textColor = redQ;
        } else {
          hookData.cell.styles.textColor = greenA;
        }
      }
    },
    margin: { left: ML, right: ML, top: 24, bottom: 26 },
  });

  // @ts-ignore
  y = (doc.lastAutoTable?.finalY || y + 30) + 6;

  // ── DETAILED STRUCTURED LAYOUT FOR LONG / SCENARIO / WRITTEN ANSWERS (NEVER OVERLAYS) ──
  if (longAnswerItems.length > 0) {
    if (y > PH - 55) {
      doc.addPage();
      paintWhitePage();
      y = 26;
    }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(...black);
    doc.text("DETAILED WRITTEN & SCENARIO RESPONSE LAYOUT", ML, y);
    y += 3;

    autoTable(doc, {
      startY: y,
      head: [["Q#", "TYPE", "DETAILED QUESTION (RED) & COMPLETE STRUCTURED ANSWER (GREEN)"]],
      body: longAnswerItems.map((item) => [
        `Q${item.qNum}`,
        item.qType,
        `QUESTION: ${item.question}\n\nCANDIDATE RESPONSE: ${item.candidateAns}\n\nBENCHMARK ANSWER: ${item.correctAns}${item.feedback ? `\n\nEXAMINER NOTE: ${item.feedback}` : ""}`,
      ]),
      theme: "grid",
      headStyles: { fillColor: [248, 250, 252], textColor: black, fontStyle: "bold", fontSize: 7, lineColor: [203, 213, 225], lineWidth: 0.25 },
      bodyStyles: { fillColor: [255, 255, 255], fontSize: 7.2, cellPadding: 3, lineColor: [226, 232, 240], lineWidth: 0.2, textColor: greenA },
      columnStyles: {
        0: { cellWidth: 12, halign: "center", fontStyle: "bold", textColor: black },
        1: { cellWidth: 24, halign: "center", fontStyle: "bold", fontSize: 6.5, textColor: slate },
        2: { cellWidth: TW - 36, textColor: greenA },
      },
      margin: { left: ML, right: ML, top: 24, bottom: 26 },
    });

    // @ts-ignore
    y = (doc.lastAutoTable?.finalY || y + 30) + 6;
  }

  // ── EXAMINER RECOMMENDATIONS (CLEAN TABLE SO IT NEVER OVERLAPS) ──
  if (data.suggestions && data.suggestions.length > 0) {
    if (y > PH - 55) {
      doc.addPage();
      paintWhitePage();
      y = 26;
    }

    autoTable(doc, {
      startY: y,
      head: [["EXAMINER AUDIT & RECOMMENDATIONS"]],
      body: data.suggestions.slice(0, 4).map((s) => [`${s.title}: ${s.advice}`]),
      theme: "grid",
      headStyles: { fillColor: [248, 250, 252], textColor: black, fontStyle: "bold", fontSize: 7.5, lineColor: [203, 213, 225], lineWidth: 0.25 },
      bodyStyles: { fillColor: [255, 255, 255], fontSize: 7, textColor: slate, cellPadding: 2.5, lineColor: [226, 232, 240], lineWidth: 0.2 },
      margin: { left: ML, right: ML, top: 24, bottom: 32 },
    });

    // @ts-ignore
    y = (doc.lastAutoTable?.finalY || y + 20) + 6;
  }

  // ── SUPER ADMIN ONLY: PROCTORING TELEMETRY & DETAILED RUBRIC FEEDBACK ──
  if (data.reportMode === "admin") {
    if (y > PH - 55) {
      doc.addPage();
      paintWhitePage();
      y = 26;
    }

    const logs = Array.isArray(data.malpracticeLogs) ? data.malpracticeLogs : [];
    const logRows = logs.length > 0
      ? logs.slice(0, 20).map((log: any, idx: number) => [
          `#${idx + 1}`,
          String(log.infraction_type || log.type || "PROCTOR_EVENT").toUpperCase(),
          log.created_at ? new Date(log.created_at).toLocaleString() : "Recorded",
          String(log.details || log.reason || "Flagged by CBT proctoring monitor"),
        ])
      : [["—", "CLEAN SESSION", "0 Infractions", "No tab-switch, clipboard, or camera anomalies detected."]];

    autoTable(doc, {
      startY: y,
      head: [["#", "PROCTORING EVENT", "TIMESTAMP", "ADMIN TELEMETRY DETAILS"]],
      body: logRows,
      theme: "grid",
      headStyles: { fillColor: [248, 250, 252], textColor: black, fontStyle: "bold", fontSize: 7, lineColor: [203, 213, 225], lineWidth: 0.25 },
      bodyStyles: { fillColor: [255, 255, 255], fontSize: 6.8, textColor: slate, cellPadding: 2.2, lineColor: [226, 232, 240], lineWidth: 0.2 },
      columnStyles: {
        0: { cellWidth: 10, halign: "center", fontStyle: "bold" },
        1: { cellWidth: 34, fontStyle: "bold", textColor: logs.length > 0 ? redQ : greenA },
        2: { cellWidth: 34 },
        3: { cellWidth: TW - 78 },
      },
      margin: { left: ML, right: ML, top: 24, bottom: 26 },
    });

    // @ts-ignore
    y = (doc.lastAutoTable?.finalY || y + 24) + 6;

    if (y > PH - 55) {
      doc.addPage();
      paintWhitePage();
      y = 26;
    }

    autoTable(doc, {
      startY: y,
      head: [["Q#", "SCORE", "ADMIN RUBRIC FEEDBACK & EVALUATION NOTES"]],
      body: data.questions.map((q) => [
        `Q${q.question_number}`,
        `${q.awarded_score}/${q.max_points}`,
        [q.feedback ? `Examiner Feedback: ${q.feedback}` : "", q.explanation ? `Reference Note: ${q.explanation}` : "", `Candidate: ${q.candidate_answer} | Expected: ${q.correct_answer}`]
          .filter(Boolean)
          .join("\n"),
      ]),
      theme: "grid",
      headStyles: { fillColor: [248, 250, 252], textColor: black, fontStyle: "bold", fontSize: 7, lineColor: [203, 213, 225], lineWidth: 0.25 },
      bodyStyles: { fillColor: [255, 255, 255], fontSize: 6.8, textColor: slate, cellPadding: 2.2, lineColor: [226, 232, 240], lineWidth: 0.2 },
      columnStyles: {
        0: { cellWidth: 12, halign: "center", fontStyle: "bold", textColor: black },
        1: { cellWidth: 18, halign: "center", fontStyle: "bold", textColor: greenA },
        2: { cellWidth: TW - 30 },
      },
      margin: { left: ML, right: ML, top: 24, bottom: 26 },
    });

    // @ts-ignore
    y = (doc.lastAutoTable?.finalY || y + 24) + 6;
  }

  // ── FINAL AUTHENTICATION BLOCK: FOUNDER SIGNATURE + 64-BIT SECRET KEY + BOTTOM BARCODE ──
  if (y > PH - 62) {
    doc.addPage();
    paintWhitePage();
    y = 28;
  }

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.roundedRect(ML, y, TW, 32, 1.5, 1.5, "S");

  // Left: 64-bit Encrypted Secret Key & Exam Verification
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(...black);
  doc.text("CRYPTOGRAPHIC VERIFICATION & 64-BIT SECRET KEY", ML + 4, y + 6);

  doc.setFont("courier", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(...greenA);
  doc.text(`KEY-64: ${secretKey64}`, ML + 4, y + 11);

  doc.setFont("courier", "normal");
  doc.setFontSize(6.3);
  doc.setTextColor(...slate);
  doc.text(`Exam Code: ${examCode} | Intern: ${data.internId}`, ML + 4, y + 15.5);
  drawVectorBarcode(doc, `${secretKey64}-${examCode}`, ML + 4, y + 18, 60, 5.5, "");

  // Right: Founder Signature
  const sigX = MR - 56;
  if (sigDataUrl) {
    try {
      doc.addImage(sigDataUrl, "PNG", sigX + 6, y + 3, 38, 13);
    } catch {}
  }
  doc.setDrawColor(148, 163, 184);
  doc.line(sigX, y + 19, MR - 4, y + 19);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  doc.setTextColor(...black);
  doc.text("Founder & Managing Director", sigX + 26, y + 23.5, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.2);
  doc.setTextColor(...slate);
  doc.text("Vyntyra Consultancy Services Pvt. Ltd.", sigX + 26, y + 27, { align: "center" });

  // ── PER-PAGE HEADER (PAGES 2+) & PER-PAGE FOOTER (ALL PAGES) ──
  // @ts-ignore
  const totalPages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    const pageCode = `${examCode}-P${String(i).padStart(2, "0")}-${secretKey64.slice(0, 4)}`;

    // Compact repeating header on pages 2..N
    if (i > 1) {
      if (logoDataUrl) {
        try {
          doc.addImage(logoDataUrl, "PNG", ML, 6, 9, 9);
        } catch {}
      }
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(...black);
      doc.text("VYNTYRA CONSULTANCY SERVICES • CBT ANSWER SHEET", ML + 11, 10.5);

      doc.setFont("courier", "bold");
      doc.setFontSize(6.8);
      doc.setTextColor(...slate);
      doc.text(`EXAM: ${examCode} | INTERN: ${data.internId} | PAGE CODE: ${pageCode}`, ML + 11, 14.5);

      drawVectorBarcode(doc, pageCode, MR - 36, 6, 36, 6, pageCode);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.3);
      doc.line(ML, 18, MR, 18);
    }

    // Footer on every page: Per-page barcode + 64-bit key + page code + Page X of Y
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.line(ML, PH - 20, MR, PH - 20);

    drawVectorBarcode(doc, pageCode, ML, PH - 18, 36, 5.5, "");

    doc.setFont("courier", "bold");
    doc.setFontSize(6.3);
    doc.setTextColor(...black);
    doc.text(`KEY-64: ${secretKey64}  |  TEST: ${examCode}`, ML + 40, PH - 14.5);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.2);
    doc.setTextColor(...slate);
    doc.text(`Vyntyra VyNexa ${data.reportMode === "admin" ? "Admin Audit" : "Official Marksheet"} • ${data.candidateName} (${data.internId}) • ${pageCode}`, ML + 40, PH - 10);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(...black);
    doc.text(`Page ${i} of ${totalPages}`, MR, PH - 12, { align: "right" });
  }

  const safeCandidate = data.candidateName.replace(/[^a-zA-Z0-9_-]/g, "_") || "Candidate";
  const safeExam = data.examTitle.replace(/[^a-zA-Z0-9_-]/g, "_") || "CBT_Exam";
  const prefix = data.reportMode === "admin" ? "VCS_Admin_Audit_Marksheet" : "VCS_CBT_Marksheet";
  doc.save(`${prefix}_${safeCandidate}_${safeExam}.pdf`);
}

import React, { useState, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  Sparkles,
  Upload,
  FileText,
  Building2,
  Briefcase,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  BookOpen,
  GraduationCap,
  Target,
  TrendingUp,
  Layers,
  Loader2,
  ArrowRight,
  RotateCcw,
  ShieldCheck,
  Award,
  Clock,
  ChevronRight,
  Copy,
  Check,
} from "lucide-react";
import { toast } from "sonner";
import { listCareerDomains, DEFAULT_CAREER_DOMAINS, type DomainItem } from "@/lib/domains.functions";
import { extractReadableTextFromFile, renderPdfPagesToImages } from "@/lib/doc-text-extractor";
import {
  analyzePublicResumeAtsFn,
  extractPublicResumeTextWithGeminiFn,
  type AtsScoreResult,
} from "@/lib/ats-checker.functions";

interface AtsResumeCheckerProps {
  compact?: boolean;
}

export function AtsResumeChecker({ compact = false }: AtsResumeCheckerProps) {
  const [mode, setMode] = useState<"vynexa_domain" | "company_jd">("vynexa_domain");
  const [companyName, setCompanyName] = useState("");
  const [jobDescription, setJobDescription] = useState("");
  const [selectedDomain, setSelectedDomain] = useState(DEFAULT_CAREER_DOMAINS[0]?.name || "Engineering & Technology");
  const [selectedSubdomain, setSelectedSubdomain] = useState(
    DEFAULT_CAREER_DOMAINS[0]?.subdomains?.[0]?.name || ""
  );

  const [resumeFileName, setResumeFileName] = useState("");
  const [resumeText, setResumeText] = useState("");
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [result, setResult] = useState<AtsScoreResult | null>(null);
  const [copiedFixIdx, setCopiedFixIdx] = useState<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const resultsRef = useRef<HTMLDivElement | null>(null);

  const { data: domainsData } = useQuery({
    queryKey: ["public-career-domains-ats"],
    queryFn: () => listCareerDomains(),
    staleTime: 5 * 60 * 1000,
  });

  const domains: DomainItem[] =
    Array.isArray(domainsData) && domainsData.length > 0 ? domainsData : DEFAULT_CAREER_DOMAINS;

  const activeDomainObj =
    domains.find((d) => d.name === selectedDomain) || domains[0] || DEFAULT_CAREER_DOMAINS[0];

  const handleDomainChange = (newDomain: string) => {
    setSelectedDomain(newDomain);
    const found = domains.find((d) => d.name === newDomain);
    setSelectedSubdomain(found?.subdomains?.[0]?.name || "");
  };

  const processResumeFile = async (file: File) => {
    setIsExtracting(true);
    setResumeFileName(file.name);
    try {
      let text = await extractReadableTextFromFile(file, 16000);
      if (!text || text.length < 40) {
        const lower = file.name.toLowerCase();
        if (lower.endsWith(".pdf") || file.type === "application/pdf") {
          toast.info(`Running Gemini Vision OCR on "${file.name}"...`);
          const pageImages = await renderPdfPagesToImages(file, 5);
          const fileBase64 = await new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ""));
            reader.onerror = () => resolve("");
            reader.readAsDataURL(file);
          });
          const ocrRes = await extractPublicResumeTextWithGeminiFn({
            data: {
              fileName: file.name,
              pageImages: pageImages.length > 0 ? pageImages : undefined,
              fileBase64: fileBase64 && fileBase64.length <= 12_000_000 ? fileBase64 : undefined,
            },
          });
          if (ocrRes?.text && ocrRes.text.length >= 40) {
            text = ocrRes.text;
          } else if (ocrRes?.error) {
            toast.warning(`OCR note: ${ocrRes.error.slice(0, 120)}`);
          }
        }
      }

      if (!text || text.length < 40) {
        toast.error(`Could not extract text from "${file.name}". Try pasting your resume text below.`);
        setShowPasteBox(true);
        setResumeText("");
        return;
      }

      setResumeText(text);
      toast.success(`Resume "${file.name}" parsed (${text.length.toLocaleString()} chars). Ready for ATS scan!`);
    } catch (err: any) {
      toast.error(err?.message || "Failed to read resume file.");
    } finally {
      setIsExtracting(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await processResumeFile(file);
    e.target.value = "";
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) await processResumeFile(file);
  };

  const handleRunAnalysis = async () => {
    if (!resumeText || resumeText.trim().length < 40) {
      toast.error("Please upload your resume (PDF/DOCX/TXT) or paste at least 40 characters of resume text.");
      return;
    }
    if (mode === "company_jd" && !companyName.trim() && !jobDescription.trim()) {
      toast.error("Please enter a Target Company Name or Job Description (JD).");
      return;
    }

    setIsAnalyzing(true);
    try {
      const res = await analyzePublicResumeAtsFn({
        data: {
          resumeText: resumeText.trim(),
          resumeFileName: resumeFileName || "Pasted_Resume.txt",
          mode,
          companyName: companyName.trim() || undefined,
          jobDescription: jobDescription.trim() || undefined,
          vynexaDomain: activeDomainObj?.name,
          vynexaSubdomain: selectedSubdomain || activeDomainObj?.subdomains?.[0]?.name,
        },
      });
      setResult(res);
      toast.success(`ATS Score Ready: ${res.overallScore}/100 (${res.verdict})`);
      setTimeout(() => {
        resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 100);
    } catch (err: any) {
      toast.error(err?.message || "Failed to analyze resume. Please try again.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleCopyFix = (idx: number, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedFixIdx(idx);
    toast.success("Copied fix example to clipboard!");
    setTimeout(() => setCopiedFixIdx(null), 2000);
  };

  const scoreColor =
    !result
      ? "#10b981"
      : result.overallScore >= 80
      ? "#10b981"
      : result.overallScore >= 65
      ? "#0ea5e9"
      : result.overallScore >= 45
      ? "#f59e0b"
      : "#ef4444";

  const focusMetrics = result
    ? [
        {
          label: "Keyword & Skills Match",
          weight: "35% Weight",
          score: result.focusScores.keywordMatch,
          icon: Target,
        },
        {
          label: "Experience & Role Alignment",
          weight: "25% Weight",
          score: result.focusScores.experienceRelevance,
          icon: Briefcase,
        },
        {
          label: "Quantified Impact & Verbs",
          weight: "20% Weight",
          score: result.focusScores.impactQuantification,
          icon: TrendingUp,
        },
        {
          label: "ATS Formatting & Parseability",
          weight: "10% Weight",
          score: result.focusScores.formattingParseability,
          icon: Layers,
        },
        {
          label: "Education & Completeness",
          weight: "10% Weight",
          score: result.focusScores.educationAndCompleteness,
          icon: GraduationCap,
        },
      ]
    : [];

  return (
    <div className="rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-950 via-[#0a1329] to-slate-950 text-white shadow-2xl overflow-hidden relative">
      {/* Subtle ambient glow */}
      <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-amber-500/10 blur-[100px] pointer-events-none" />
      <div className="absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-emerald-500/10 blur-[100px] pointer-events-none" />

      {/* Top Header Strip */}
      <div className="relative z-10 border-b border-white/10 px-6 sm:px-8 py-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 bg-white/[0.02]">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-amber-300">
            <Sparkles className="h-3 w-3" />
            Google Gemini AI · Enterprise ATS Engine
          </div>
          <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
            AI ATS Resume Score Checker &amp; Skill Gap Advisor
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
            Benchmark your resume against real corporate ATS filters (Workday / Greenhouse / Lever logic). Upload your resume, pick a VyNexa domain or paste any company JD, and get instant multi-focus scoring + course recommendations.
          </p>
        </div>

        {compact && (
          <Link
            to="/ats-checker"
            className="inline-flex items-center gap-2 self-start lg:self-center rounded-full border border-white/20 bg-white/5 hover:bg-white/10 px-4 py-2 text-xs font-semibold text-white transition-all shrink-0"
          >
            Open Full-Screen Tracker <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>

      {/* Input Workspace */}
      <div className="relative z-10 p-6 sm:p-8 grid lg:grid-cols-[1.05fr_1fr] gap-6 sm:gap-8">
        {/* Left: Target Role / Company / JD / VyNexa Domain */}
        <div className="space-y-5 bg-white/[0.03] border border-white/10 rounded-xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-amber-300">
              Step 1 · Select Evaluation Target
            </span>
            <span className="text-[11px] text-slate-400">100% Free · Instant Audit</span>
          </div>

          {/* Mode Switcher */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-900/90 border border-white/10">
            <button
              type="button"
              onClick={() => setMode("vynexa_domain")}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-bold transition-all ${
                mode === "vynexa_domain"
                  ? "bg-amber-400 text-slate-950 shadow-md"
                  : "text-slate-300 hover:text-white hover:bg-white/5"
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              VyNexa Domains
            </button>
            <button
              type="button"
              onClick={() => setMode("company_jd")}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-bold transition-all ${
                mode === "company_jd"
                  ? "bg-amber-400 text-slate-950 shadow-md"
                  : "text-slate-300 hover:text-white hover:bg-white/5"
              }`}
            >
              <Building2 className="h-3.5 w-3.5" />
              Company &amp; JD
            </button>
          </div>

          {mode === "vynexa_domain" ? (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  VyNexa Career Domain
                </label>
                <select
                  value={activeDomainObj?.name || ""}
                  onChange={(e) => handleDomainChange(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-slate-900 text-white px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400/60"
                >
                  {domains.map((d) => (
                    <option key={d.id} value={d.name} className="bg-slate-900 text-white">
                      {d.name} ({d.category})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Specialization / Role Track
                </label>
                <select
                  value={selectedSubdomain}
                  onChange={(e) => setSelectedSubdomain(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-slate-900 text-white px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400/60"
                >
                  {(activeDomainObj?.subdomains || []).map((s) => (
                    <option key={s.id} value={s.name} className="bg-slate-900 text-white">
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3.5 text-xs text-emerald-200 flex items-start gap-2.5">
                <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  Scores your resume directly against <strong>{activeDomainObj?.name}</strong> hiring benchmarks &amp; live VyNexa project skill requirements.
                </span>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Target Company Name
                </label>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="e.g., Google, TCS, Infosys, Zomato, Deloitte..."
                  className="w-full rounded-lg border border-white/15 bg-slate-900 text-white placeholder:text-slate-500 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400/60"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Job Description (JD)
                </label>
                <textarea
                  rows={5}
                  value={jobDescription}
                  onChange={(e) => setJobDescription(e.target.value)}
                  placeholder="Paste the full job description, required skills, responsibilities, and qualifications..."
                  className="w-full rounded-lg border border-white/15 bg-slate-900 text-white placeholder:text-slate-500 px-3.5 py-2.5 text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-amber-400/60"
                />
              </div>
            </div>
          )}
        </div>

        {/* Right: Resume Upload & Action */}
        <div className="space-y-5 bg-white/[0.03] border border-white/10 rounded-xl p-5 sm:p-6 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                Step 2 · Upload Resume
              </span>
              <button
                type="button"
                onClick={() => setShowPasteBox((p) => !p)}
                className="text-[11px] font-semibold text-amber-300 hover:text-amber-200 underline underline-offset-2"
              >
                {showPasteBox ? "Hide Text Box" : "Or Paste Resume Text"}
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,.txt,.md"
              onChange={handleFileChange}
              className="hidden"
            />

            <div
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`cursor-pointer rounded-xl border-2 border-dashed p-6 text-center transition-all ${
                isDragging
                  ? "border-amber-400 bg-amber-400/10"
                  : resumeText
                  ? "border-emerald-400/50 bg-emerald-500/5 hover:bg-emerald-500/10"
                  : "border-white/20 bg-slate-900/60 hover:border-amber-400/50 hover:bg-white/5"
              }`}
            >
              {isExtracting ? (
                <div className="flex flex-col items-center gap-2 py-2">
                  <Loader2 className="h-8 w-8 text-amber-400 animate-spin" />
                  <p className="text-xs font-semibold text-amber-200">
                    Extracting resume content &amp; running OCR if needed...
                  </p>
                </div>
              ) : resumeText ? (
                <div className="flex flex-col items-center gap-2">
                  <div className="h-10 w-10 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
                    <FileText className="h-5 w-5" />
                  </div>
                  <div className="text-sm font-bold text-white truncate max-w-full">
                    {resumeFileName || "Resume Text Loaded"}
                  </div>
                  <div className="text-[11px] text-emerald-300 font-medium">
                    {resumeText.length.toLocaleString()} characters parsed · Click to replace file
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2 py-2">
                  <div className="h-11 w-11 rounded-full bg-white/10 text-amber-300 flex items-center justify-center">
                    <Upload className="h-5 w-5" />
                  </div>
                  <div className="text-sm font-bold text-white">
                    Drop your resume here or click to browse
                  </div>
                  <div className="text-xs text-slate-400">
                    Supports PDF (including Canva/scanned), DOCX, TXT
                  </div>
                </div>
              )}
            </div>

            {showPasteBox && (
              <textarea
                rows={4}
                value={resumeText}
                onChange={(e) => setResumeText(e.target.value)}
                placeholder="Paste your resume text here..."
                className="w-full rounded-lg border border-white/15 bg-slate-900 text-white placeholder:text-slate-500 px-3.5 py-2.5 text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-emerald-400/60"
              />
            )}
          </div>

          <div className="pt-2 space-y-2.5">
            <button
              type="button"
              onClick={handleRunAnalysis}
              disabled={isAnalyzing || isExtracting}
              className="w-full flex items-center justify-center gap-2.5 rounded-xl bg-gradient-to-r from-amber-400 via-amber-500 to-emerald-400 hover:brightness-105 text-slate-950 font-black text-sm py-3.5 px-6 shadow-lg transition-all disabled:opacity-50 cursor-pointer"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Running Corporate ATS Audit via Gemini...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Get Instant AI ATS Score &amp; Course Plan
                </>
              )}
            </button>
            <p className="text-[11px] text-center text-slate-400">
              Evaluates Keyword Match, ATS Formatting, Quantified Impact, Experience &amp; Education.
            </p>
          </div>
        </div>
      </div>

      {/* Results Dashboard */}
      {result && (
        <div
          ref={resultsRef}
          className="relative z-10 border-t border-white/10 bg-slate-950/90 p-6 sm:p-8 space-y-8"
        >
          {/* Top Score + 5-Focus Bars */}
          <div className="grid lg:grid-cols-[300px_1fr] gap-6 items-center bg-white/[0.03] border border-white/10 rounded-2xl p-6">
            {/* Radial Gauge */}
            <div className="flex flex-col items-center text-center space-y-3">
              <div className="relative h-40 w-40 flex items-center justify-center">
                <svg className="h-40 w-40 -rotate-90" viewBox="0 0 140 140">
                  <circle
                    cx="70"
                    cy="70"
                    r="58"
                    fill="none"
                    stroke="rgba(255,255,255,0.08)"
                    strokeWidth="12"
                  />
                  <circle
                    cx="70"
                    cy="70"
                    r="58"
                    fill="none"
                    stroke={scoreColor}
                    strokeWidth="12"
                    strokeLinecap="round"
                    strokeDasharray={2 * Math.PI * 58}
                    strokeDashoffset={2 * Math.PI * 58 * (1 - result.overallScore / 100)}
                    className="transition-all duration-700"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-4xl font-black text-white">{result.overallScore}</span>
                  <span className="text-[10px] uppercase tracking-widest text-slate-400 font-bold">
                    ATS Score / 100
                  </span>
                </div>
              </div>

              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-extrabold border ${
                  result.overallScore >= 80
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                    : result.overallScore >= 65
                    ? "bg-sky-500/15 text-sky-300 border-sky-500/30"
                    : result.overallScore >= 45
                    ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                    : "bg-rose-500/15 text-rose-300 border-rose-500/30"
                }`}
              >
                {result.verdict}
              </span>
              <p className="text-[11px] text-slate-400 leading-snug">{result.targetRoleSummary}</p>
            </div>

            {/* Executive Summary + 5 Focus Bars */}
            <div className="space-y-5">
              <div className="rounded-xl bg-white/[0.03] border border-white/10 p-4">
                <div className="text-[10px] font-bold uppercase tracking-widest text-amber-300 mb-1">
                  Recruiter &amp; ATS Verdict
                </div>
                <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                  {result.executiveSummary}
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-3.5">
                {focusMetrics.map((m) => {
                  const Icon = m.icon;
                  const barColor =
                    m.score >= 80
                      ? "bg-emerald-400"
                      : m.score >= 60
                      ? "bg-sky-400"
                      : m.score >= 45
                      ? "bg-amber-400"
                      : "bg-rose-400";
                  return (
                    <div
                      key={m.label}
                      className="rounded-xl border border-white/10 bg-slate-900/70 p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Icon className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                          <span className="text-xs font-bold text-white truncate">{m.label}</span>
                        </div>
                        <span className="text-xs font-black text-white shrink-0">{m.score}%</span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${barColor} transition-all duration-700`}
                          style={{ width: `${m.score}%` }}
                        />
                      </div>
                      <div className="text-[10px] text-slate-400">{m.weight}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Keywords Matrix: Matched vs Missing */}
          <div className="grid md:grid-cols-2 gap-6">
            <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.04] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4" /> Matched ATS Keywords ({result.matchedKeywords.length})
                </h3>
              </div>
              <div className="flex flex-wrap gap-2">
                {result.matchedKeywords.map((kw, i) => (
                  <span
                    key={i}
                    className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-200"
                  >
                    <Check className="h-3 w-3" /> {kw}
                  </span>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-rose-500/25 bg-rose-500/[0.04] p-5 space-y-3">
              <h3 className="text-sm font-bold text-rose-300 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4" /> Missing High-Impact Keywords ({result.missingKeywords.length})
              </h3>
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {result.missingKeywords.map((mk, i) => (
                  <div
                    key={i}
                    className="rounded-lg border border-white/10 bg-slate-900/80 p-2.5 flex items-start justify-between gap-3"
                  >
                    <div>
                      <div className="text-xs font-bold text-white">{mk.keyword}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{mk.reason}</div>
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                        mk.importance === "Critical"
                          ? "bg-rose-500/20 text-rose-300 border border-rose-500/30"
                          : mk.importance === "High"
                          ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                          : "bg-slate-700 text-slate-300"
                      }`}
                    >
                      {mk.importance}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Section-by-Section Diagnostics */}
          <div className="space-y-3">
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-300">
              Section-by-Section ATS Parseability Audit
            </h3>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {result.sectionDiagnostics.map((sec, i) => (
                <div
                  key={i}
                  className="rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white">{sec.section}</span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        sec.status === "Strong"
                          ? "bg-emerald-500/20 text-emerald-300"
                          : sec.status === "Missing"
                          ? "bg-rose-500/20 text-rose-300"
                          : "bg-amber-500/20 text-amber-300"
                      }`}
                    >
                      {sec.status} · {sec.score}%
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">{sec.feedback}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Actionable Suggestions & Rewrites */}
          <div className="space-y-3">
            <h3 className="text-sm font-bold uppercase tracking-wider text-amber-300">
              Actionable Resume Fixes &amp; Bullet Rewrites
            </h3>
            <div className="grid md:grid-cols-2 gap-4">
              {result.actionableSuggestions.map((sug, i) => (
                <div
                  key={i}
                  className="rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white">{sug.title}</span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        sug.priority === "Critical"
                          ? "bg-rose-500/20 text-rose-300"
                          : sug.priority === "High"
                          ? "bg-amber-500/20 text-amber-300"
                          : "bg-sky-500/20 text-sky-300"
                      }`}
                    >
                      {sug.priority}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300">{sug.issue}</p>
                  {sug.fixExample && (
                    <div className="rounded-lg bg-slate-900 border border-emerald-500/20 p-3 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                          Recommended Rewrite / Fix
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyFix(i, sug.fixExample)}
                          className="inline-flex items-center gap-1 text-[10px] text-slate-400 hover:text-white"
                        >
                          {copiedFixIdx === i ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-400" /> Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" /> Copy
                            </>
                          )}
                        </button>
                      </div>
                      <p className="text-xs text-emerald-100 leading-relaxed">{sug.fixExample}</p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Recommended Courses & Certifications */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <h3 className="text-sm font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-2">
                <BookOpen className="h-4 w-4" /> Recommended Courses to Close Skill Gaps
              </h3>
              <span className="text-[11px] text-slate-400">
                Tailored to your missing keywords &amp; target role
              </span>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {result.recommendedCourses.map((course, i) => (
                <div
                  key={i}
                  className="rounded-xl border border-amber-400/20 bg-gradient-to-br from-amber-500/[0.06] to-slate-900/80 p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-400/15 text-amber-300">
                        {course.provider}
                      </span>
                      <span className="text-[10px] font-semibold text-slate-400 flex items-center gap-1">
                        <Clock className="h-3 w-3" /> {course.duration}
                      </span>
                    </div>
                    <h4 className="text-sm font-bold text-white leading-snug">{course.title}</h4>
                    <div className="text-[11px] font-semibold text-emerald-300">
                      Covers: {course.skillCovered} · {course.level}
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">{course.reason}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Bottom Actions */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-white/10">
            <button
              type="button"
              onClick={() => {
                setResult(null);
              }}
              className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/5 hover:bg-white/10 px-4 py-2 text-xs font-semibold text-white transition-all"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Re-Scan / Upload Updated Resume
            </button>

            <div className="flex flex-wrap items-center gap-3">
              <Link
                to="/careers"
                className="inline-flex items-center gap-2 rounded-full bg-gold hover:bg-gold/90 text-gold-foreground font-bold px-5 py-2.5 text-xs shadow-md transition-all"
              >
                Explore VyNexa Roles &amp; Apply <ChevronRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

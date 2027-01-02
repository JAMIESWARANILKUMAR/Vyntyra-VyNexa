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
  BookOpen,
  GraduationCap,
  Target,
  TrendingUp,
  Layers,
  Loader2,
  ArrowRight,
  RotateCcw,
  ShieldCheck,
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
  const [selectedDomain, setSelectedDomain] = useState(
    DEFAULT_CAREER_DOMAINS[0]?.name || "Engineering & Technology"
  );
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
      toast.success(
        `Resume "${file.name}" parsed (${text.length.toLocaleString()} chars). Ready for ATS scan!`
      );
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
      toast.error(
        "Please upload your resume (PDF/DOCX/TXT) or paste at least 40 characters of resume text."
      );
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
      ? "#059669"
      : result.overallScore >= 80
      ? "#059669"
      : result.overallScore >= 65
      ? "#0284c7"
      : result.overallScore >= 45
      ? "#d97706"
      : "#e11d48";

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
    <div className="rounded-2xl border border-border bg-card text-card-foreground shadow-xl overflow-hidden">
      {/* Corporate Navy & Gold Header Banner */}
      <div className="relative bg-gradient-hero text-primary-foreground px-6 sm:px-8 py-6 sm:py-7 border-b border-border/40 overflow-hidden">
        <div className="absolute inset-0 corporate-grid opacity-60 pointer-events-none" />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 rounded-sm border border-gold/40 bg-gold/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-gold">
              <Sparkles className="h-3 w-3 text-gold" />
              Google Gemini AI · Enterprise ATS Engine
            </div>
            <h2 className="text-xl sm:text-2xl lg:text-3xl font-black tracking-tight text-white">
              AI ATS Resume Score Checker &amp; Skill Gap Advisor
            </h2>
            <p className="text-xs sm:text-sm text-primary-foreground/80 max-w-2xl leading-relaxed">
              Benchmark your resume against corporate ATS filters (Workday, Greenhouse, Lever). Choose a VyNexa domain or paste any company JD for instant multi-focus scoring &amp; course recommendations.
            </p>
          </div>

          {compact && (
            <Link
              to="/ats-checker"
              className="inline-flex items-center gap-2 self-start lg:self-center rounded-full bg-gold hover:bg-gold/90 text-gold-foreground px-5 py-2.5 text-xs font-bold shadow-md transition-all shrink-0"
            >
              Open Full-Screen Tracker <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>
      </div>

      {/* Input Workspace */}
      <div className="p-6 sm:p-8 bg-surface/40 grid lg:grid-cols-[1.05fr_1fr] gap-6 sm:gap-8">
        {/* Left: Target Role / Company / JD / VyNexa Domain */}
        <div className="space-y-5 bg-card border border-border rounded-xl p-5 sm:p-6 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-primary">
              Step 1 · Select Evaluation Target
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700">
              100% Free · Instant Audit
            </span>
          </div>

          {/* Mode Switcher */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-surface border border-border">
            <button
              type="button"
              onClick={() => setMode("vynexa_domain")}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                mode === "vynexa_domain"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-primary hover:bg-card"
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              VyNexa Domains
            </button>
            <button
              type="button"
              onClick={() => setMode("company_jd")}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                mode === "company_jd"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-primary hover:bg-card"
              }`}
            >
              <Building2 className="h-3.5 w-3.5" />
              Company &amp; JD
            </button>
          </div>

          {mode === "vynexa_domain" ? (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-primary mb-1.5">
                  VyNexa Career Domain
                </label>
                <select
                  value={activeDomainObj?.name || ""}
                  onChange={(e) => handleDomainChange(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background text-foreground px-3.5 py-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary/30"
                >
                  {domains.map((d) => (
                    <option key={d.id} value={d.name}>
                      {d.name} ({d.category})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-primary mb-1.5">
                  Specialization / Role Track
                </label>
                <select
                  value={selectedSubdomain}
                  onChange={(e) => setSelectedSubdomain(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background text-foreground px-3.5 py-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary/30"
                >
                  {(activeDomainObj?.subdomains || []).map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-emerald-900 flex items-start gap-2.5">
                <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  Scores your resume directly against <strong>{activeDomainObj?.name}</strong> hiring benchmarks &amp; live VyNexa project skill requirements.
                </span>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-primary mb-1.5">
                  Target Company Name
                </label>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="e.g., Google, TCS, Infosys, Zomato, Deloitte..."
                  className="w-full rounded-lg border border-border bg-background text-foreground placeholder:text-muted-foreground px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-primary mb-1.5">
                  Job Description (JD)
                </label>
                <textarea
                  rows={5}
                  value={jobDescription}
                  onChange={(e) => setJobDescription(e.target.value)}
                  placeholder="Paste the full job description, required skills, responsibilities, and qualifications..."
                  className="w-full rounded-lg border border-border bg-background text-foreground placeholder:text-muted-foreground px-3.5 py-2.5 text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>
            </div>
          )}
        </div>

        {/* Right: Resume Upload & Action */}
        <div className="space-y-5 bg-card border border-border rounded-xl p-5 sm:p-6 shadow-xs flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-primary">
                Step 2 · Upload Resume
              </span>
              <button
                type="button"
                onClick={() => setShowPasteBox((p) => !p)}
                className="text-[11px] font-bold text-primary hover:text-gold underline underline-offset-2 cursor-pointer"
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
                  ? "border-gold bg-gold/10"
                  : resumeText
                  ? "border-emerald-400 bg-emerald-50/50 hover:bg-emerald-50/80"
                  : "border-border bg-surface/60 hover:border-primary/40 hover:bg-surface"
              }`}
            >
              {isExtracting ? (
                <div className="flex flex-col items-center gap-2 py-2">
                  <Loader2 className="h-8 w-8 text-primary animate-spin" />
                  <p className="text-xs font-semibold text-primary">
                    Extracting resume content &amp; running OCR if needed...
                  </p>
                </div>
              ) : resumeText ? (
                <div className="flex flex-col items-center gap-2">
                  <div className="h-10 w-10 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center">
                    <FileText className="h-5 w-5" />
                  </div>
                  <div className="text-sm font-bold text-primary truncate max-w-full">
                    {resumeFileName || "Resume Text Loaded"}
                  </div>
                  <div className="text-[11px] text-emerald-700 font-semibold">
                    {resumeText.length.toLocaleString()} characters parsed · Click to replace file
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2 py-2">
                  <div className="h-11 w-11 rounded-full bg-primary/10 text-primary flex items-center justify-center">
                    <Upload className="h-5 w-5" />
                  </div>
                  <div className="text-sm font-bold text-primary">
                    Drop your resume here or click to browse
                  </div>
                  <div className="text-xs text-muted-foreground">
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
                className="w-full rounded-lg border border-border bg-background text-foreground placeholder:text-muted-foreground px-3.5 py-2.5 text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            )}
          </div>

          <div className="pt-2 space-y-2.5">
            <button
              type="button"
              onClick={handleRunAnalysis}
              disabled={isAnalyzing || isExtracting}
              className="w-full flex items-center justify-center gap-2.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-sm py-3.5 px-6 shadow-md transition-all disabled:opacity-50 cursor-pointer"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin text-gold" />
                  Running Corporate ATS Audit via Gemini...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4 text-gold" />
                  Get Instant AI ATS Score &amp; Course Plan
                </>
              )}
            </button>
            <p className="text-[11px] text-center text-muted-foreground">
              Evaluates Keyword Match, ATS Formatting, Quantified Impact, Experience &amp; Education.
            </p>
          </div>
        </div>
      </div>

      {/* Results Dashboard */}
      {result && (
        <div
          ref={resultsRef}
          className="border-t border-border bg-surface/50 p-6 sm:p-8 space-y-8"
        >
          {/* Top Score + 5-Focus Bars */}
          <div className="grid lg:grid-cols-[300px_1fr] gap-6 items-center bg-card border border-border rounded-2xl p-6 shadow-sm">
            {/* Radial Gauge */}
            <div className="flex flex-col items-center text-center space-y-3">
              <div className="relative h-40 w-40 flex items-center justify-center">
                <svg className="h-40 w-40 -rotate-90" viewBox="0 0 140 140">
                  <circle
                    cx="70"
                    cy="70"
                    r="58"
                    fill="none"
                    stroke="#e2e8f0"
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
                  <span className="text-4xl font-black text-primary">{result.overallScore}</span>
                  <span className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold">
                    ATS Score / 100
                  </span>
                </div>
              </div>

              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-extrabold border ${
                  result.overallScore >= 80
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : result.overallScore >= 65
                    ? "bg-sky-50 text-sky-700 border-sky-200"
                    : result.overallScore >= 45
                    ? "bg-amber-50 text-amber-800 border-amber-200"
                    : "bg-rose-50 text-rose-700 border-rose-200"
                }`}
              >
                {result.verdict}
              </span>
              <p className="text-[11px] text-muted-foreground leading-snug">
                {result.targetRoleSummary}
              </p>
            </div>

            {/* Executive Summary + 5 Focus Bars */}
            <div className="space-y-5">
              <div className="rounded-xl bg-surface border border-border p-4">
                <div className="text-[10px] font-extrabold uppercase tracking-widest text-primary mb-1">
                  Recruiter &amp; ATS Verdict
                </div>
                <p className="text-xs sm:text-sm text-foreground leading-relaxed">
                  {result.executiveSummary}
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-3.5">
                {focusMetrics.map((m) => {
                  const Icon = m.icon;
                  const barColor =
                    m.score >= 80
                      ? "bg-emerald-600"
                      : m.score >= 60
                      ? "bg-sky-600"
                      : m.score >= 45
                      ? "bg-amber-500"
                      : "bg-rose-600";
                  return (
                    <div
                      key={m.label}
                      className="rounded-xl border border-border bg-background p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Icon className="h-3.5 w-3.5 text-primary shrink-0" />
                          <span className="text-xs font-bold text-primary truncate">{m.label}</span>
                        </div>
                        <span className="text-xs font-black text-primary shrink-0">{m.score}%</span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${barColor} transition-all duration-700`}
                          style={{ width: `${m.score}%` }}
                        />
                      </div>
                      <div className="text-[10px] text-muted-foreground font-medium">{m.weight}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Keywords Matrix: Matched vs Missing */}
          <div className="grid md:grid-cols-2 gap-6">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5 space-y-3">
              <h3 className="text-sm font-bold text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" /> Matched ATS Keywords (
                {result.matchedKeywords.length})
              </h3>
              <div className="flex flex-wrap gap-2">
                {result.matchedKeywords.map((kw, i) => (
                  <span
                    key={i}
                    className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-800 shadow-2xs"
                  >
                    <Check className="h-3 w-3 text-emerald-600" /> {kw}
                  </span>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-rose-200 bg-rose-50/50 p-5 space-y-3">
              <h3 className="text-sm font-bold text-rose-800 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-rose-600" /> Missing High-Impact Keywords (
                {result.missingKeywords.length})
              </h3>
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {result.missingKeywords.map((mk, i) => (
                  <div
                    key={i}
                    className="rounded-lg border border-rose-200/80 bg-white p-2.5 flex items-start justify-between gap-3"
                  >
                    <div>
                      <div className="text-xs font-bold text-primary">{mk.keyword}</div>
                      <div className="text-[11px] text-muted-foreground mt-0.5">{mk.reason}</div>
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                        mk.importance === "Critical"
                          ? "bg-rose-100 text-rose-700 border border-rose-200"
                          : mk.importance === "High"
                          ? "bg-amber-100 text-amber-800 border border-amber-200"
                          : "bg-slate-100 text-slate-700 border border-slate-200"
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
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-primary">
              Section-by-Section ATS Parseability Audit
            </h3>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {result.sectionDiagnostics.map((sec, i) => (
                <div
                  key={i}
                  className="rounded-xl border border-border bg-card p-4 space-y-2 shadow-2xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-primary">{sec.section}</span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        sec.status === "Strong"
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : sec.status === "Missing"
                          ? "bg-rose-50 text-rose-700 border border-rose-200"
                          : "bg-amber-50 text-amber-800 border border-amber-200"
                      }`}
                    >
                      {sec.status} · {sec.score}%
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">{sec.feedback}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Actionable Suggestions & Rewrites */}
          <div className="space-y-3">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-primary">
              Actionable Resume Fixes &amp; Bullet Rewrites
            </h3>
            <div className="grid md:grid-cols-2 gap-4">
              {result.actionableSuggestions.map((sug, i) => (
                <div
                  key={i}
                  className="rounded-xl border border-border bg-card p-4 space-y-2.5 shadow-2xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-primary">{sug.title}</span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        sug.priority === "Critical"
                          ? "bg-rose-50 text-rose-700 border border-rose-200"
                          : sug.priority === "High"
                          ? "bg-amber-50 text-amber-800 border border-amber-200"
                          : "bg-sky-50 text-sky-700 border border-sky-200"
                      }`}
                    >
                      {sug.priority}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">{sug.issue}</p>
                  {sug.fixExample && (
                    <div className="rounded-lg bg-emerald-50/70 border border-emerald-200 p-3 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700">
                          Recommended Rewrite / Fix
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyFix(i, sug.fixExample)}
                          className="inline-flex items-center gap-1 text-[10px] font-semibold text-primary hover:text-emerald-700 cursor-pointer"
                        >
                          {copiedFixIdx === i ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-600" /> Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" /> Copy
                            </>
                          )}
                        </button>
                      </div>
                      <p className="text-xs text-emerald-950 leading-relaxed">{sug.fixExample}</p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Recommended Courses & Certifications */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-primary flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-emerald-600" /> Recommended Courses to Close Skill Gaps
              </h3>
              <span className="text-[11px] text-muted-foreground">
                Tailored to your missing keywords &amp; target role
              </span>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {result.recommendedCourses.map((course, i) => (
                <div
                  key={i}
                  className="rounded-xl border border-amber-200/90 bg-card p-4 flex flex-col justify-between gap-3 shadow-2xs hover:shadow-md transition-shadow"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800">
                        {course.provider}
                      </span>
                      <span className="text-[10px] font-semibold text-muted-foreground flex items-center gap-1">
                        <Clock className="h-3 w-3" /> {course.duration}
                      </span>
                    </div>
                    <h4 className="text-sm font-bold text-primary leading-snug">{course.title}</h4>
                    <div className="text-[11px] font-semibold text-emerald-700">
                      Covers: {course.skillCovered} · {course.level}
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">{course.reason}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Bottom Actions */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-border">
            <button
              type="button"
              onClick={() => {
                setResult(null);
              }}
              className="inline-flex items-center gap-2 rounded-full border border-border bg-background hover:bg-surface px-4 py-2 text-xs font-semibold text-primary transition-all cursor-pointer"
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

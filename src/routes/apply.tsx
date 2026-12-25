import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { getApplicationsOpen } from "@/lib/settings.functions";
import { listActiveJobPostings } from "@/lib/job-postings.functions";
import { incrementVisitorCount } from "@/lib/visitor.functions";
import { toast } from "sonner";
import {
  Search,
  Shield,
  CheckCircle2,
  Upload,
  Link as LinkIcon,
  Loader2,
  ArrowRight,
  Lock,
  Globe2,
  Building2,
  Phone,
  MapPin,
  Mail,
  X,
  ChevronRight,
  GraduationCap,
  Plus,
  Trash2,
  FileText,
  Clock,
  Menu,
  Sparkles,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { submitApplication, checkExistingApplication } from "@/lib/applications.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { COLLEGES, STATES, graduationYears, type StateName } from "@/lib/colleges";
import { SearchableCampusPicker } from "@/components/searchable-campus-picker";
import { WorldClocks } from "@/components/world-clocks";
import { InstallPwaButton } from "@/components/install-pwa-button";
import { CloudflareTurnstile } from "@/components/cloudflare-turnstile";
import { Header } from "@/components/Header";
import { AccreditationsRouteMap } from "@/components/accreditations-route-map";
import { CareerJourneyRouteMap } from "@/components/career-journey-route-map";
import { HiringCompaniesMarquee } from "@/components/hiring-companies-marquee";
import { lookupReferralCodePricing } from "@/lib/operations.functions";
import { listCareerDomains, resolveDomainPricing, type DomainItem, DEFAULT_CAREER_DOMAINS } from "@/lib/domains.functions";
import { GLOBAL_SEO_META_TAGS } from "@/lib/seo-metadata";

export const Route = createFileRoute("/apply")({
  head: () => ({
    meta: [
      { title: "Application Portal — Vyntyra Consultancy Services" },
      {
        name: "description",
        content:
          "Submit your application to Vyntyra Consultancy Services — Great Place to Work® Certified 2026-27. Full-time engineering roles, AI solutions positions, and accredited internship cohorts.",
      },
      ...GLOBAL_SEO_META_TAGS,
    ],
  }),
  component: ApplicationPage,
});

const ROLES = [
  "Software Engineer — Full-Stack & Cloud",
  "Machine Learning Engineer — Enterprise AI & NLP",
  "Frontend Engineer",
  "Backend Engineer",
  "DevOps / SRE",
  "Data Engineer",
  "Product Designer",
  "Product Manager",
  "Marketing / Growth",
  "Business Development",
  "Internship — Engineering",
  "Internship — Research",
  "Other",
];

const EXPERIENCE = ["0-1 years", "1-3 years", "3-5 years", "5-8 years", "8+ years"];
const AVAILABILITY = ["Immediately", "Within 15 days", "Within 30 days", "Within 60 days", "Flexible"];

const OPPORTUNITY_TYPES = ["Internship", "Full Time Role"] as const;

const INTERNSHIP_DOMAINS = [
  // B.Tech & BCA (Technology & Engineering)
  "Computer Science & Software Engineering (B.Tech / BCA)",
  "Artificial Intelligence & Machine Learning (B.Tech / BCA)",
  "Data Science & Big Data Analytics (B.Tech / BCA)",
  "Full Stack Web Development (B.Tech / BCA)",
  "Mobile App Development — Flutter/React Native (B.Tech / BCA)",
  "Cyber Security & Ethical Hacking (B.Tech / BCA)",
  "Cloud Computing & DevOps (B.Tech / BCA)",
  "Embedded Systems, IoT & Robotics (B.Tech)",
  "Information Technology & Systems (B.Tech / BCA)",
  
  // MBA & BBA (Management & Business)
  "Human Resources (HR) & Talent Acquisition (MBA / BBA)",
  "Digital Marketing & Growth Hacking (MBA / BBA)",
  "Financial Analytics & Corporate Finance (MBA / BBA)",
  "Business Development & Sales Strategy (MBA / BBA)",
  "Operations & Supply Chain Management (MBA / BBA)",
  "Product Management & Market Research (MBA / BBA)",
  "Brand Communications & Public Relations (MBA / BBA)",
  "International Business & Corporate Strategy (MBA / BBA)",
];

const MAX_SIZE = 5 * 1024 * 1024;
const ACCEPTED_EXT = /\.(pdf|docx?|rtf)$/i;
const ACCEPTED_MIME = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/rtf",
  "text/rtf",
]);

const DOMAIN_SUBDOMAINS_MAP: Record<string, string[]> = {
  "Engineering & Technology": [
    "Full-Stack Development (React/Next.js + Node)",
    "MERN Stack (MongoDB, Express, React, Node.js)",
    "MEAN Stack (MongoDB, Express, Angular, Node.js)",
    "Frontend Engineering (React, Next.js, Vue, UI/UX)",
    "Backend Engineering (Node.js, Python, Go, PostgreSQL)",
    "DevOps, Cloud & Infrastructure (AWS, Docker, K8s)",
    "Mobile App Development (Flutter, React Native, iOS, Android)",
    "Data Engineering & Pipeline Systems",
    "QA & Automated Software Testing",
    "Cybersecurity & Information Security"
  ],
  "Marketing & Growth": [
    "Digital Marketing & Growth Hacking",
    "Content Strategy & Copywriting",
    "SEO & SEM Optimization",
    "Social Media Strategy & Management",
    "Performance Marketing & Paid Ads (Meta, Google)",
    "Brand Strategy & Public Relations (PR)",
    "Email Marketing & Lead Lifecycle Operations"
  ],
  "Customer Operations": [
    "Customer Support & Helpdesk Specialist",
    "Technical Support Engineer (L1/L2/L3)",
    "Client Success & Account Management",
    "Service Desk & SLA Operations",
    "Customer Experience (CX) Specialist"
  ],
  "Research & Development (R&D)": [
    "Artificial Intelligence & Machine Learning (AI/ML)",
    "Deep Learning & LLM Fine-Tuning",
    "Data Science & Predictive Analytics",
    "Robotics & Embedded Hardware Systems",
    "Applied Scientific Research & Prototyping"
  ],
  "Design & Product": [
    "UI/UX Design & User Research",
    "Product Design (Figma, Design Systems)",
    "Graphic Design & Visual Branding",
    "Motion Graphics & Video Production",
    "Technical Product Management"
  ],
  "Finance & HR": [
    "HR Operations & Talent Acquisition",
    "Payroll & Compensation Specialist",
    "Financial Analyst & Corporate Accounting",
    "Legal, Regulatory & Compliance Specialist",
    "Business Development & Corporate Strategy"
  ]
};

type ApplicationForm = {
  full_name: string;
  email: string;
  phone: string;
  opportunity_type: "Internship" | "Full Time Role" | "";
  domain: string;
  sub_domain: string;
  role_applied: string;
  profile_photo_url: string;
  message: string;
  company: string;
  position: string;
  linkedin_url: string;
  years_experience: string;
  portfolio_url: string;
  availability: string;
  state: StateName | "";
  college: string;
  graduation_year: string;
  hod_name: string;
  hod_contact: string;
  hod_email: string;
  tp_officer_name: string;
  tp_officer_contact: string;
  tp_officer_email: string;
  job_posting_id: string;
  referral_code_used: string;
};

type ProjectEntry = {
  title: string;
  summary: string;
  project_url: string;
  document_path: string;
  document_name: string;
  uploading?: boolean;
};

function ApplicationPage() {
  const submit = useServerFn(submitApplication);
  const checkExisting = useServerFn(checkExistingApplication);
  const fetchOpen = useServerFn(getApplicationsOpen);
  const fetchJobs = useServerFn(listActiveJobPostings);
  const incrementVisit = useServerFn(incrementVisitorCount);
  const fetchDomains = useServerFn(listCareerDomains);
  const [careerDomains, setCareerDomains] = useState<DomainItem[]>(DEFAULT_CAREER_DOMAINS);
  const [submitting, setSubmitting] = useState(false);
  const [wasModified, setWasModified] = useState(false);
  const [duplicateApp, setDuplicateApp] = useState<any | null>(null);
  const [modifyExistingId, setModifyExistingId] = useState<string | null>(null);
  const [agreementOpen, setAgreementOpen] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [hasReferral, setHasReferral] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [resumePath, setResumePath] = useState("");
  const [resumeName, setResumeName] = useState("");
  const [resumeSize, setResumeSize] = useState(0);
  const [success, setSuccess] = useState<string | null>(null);
  const [applicationsOpen, setApplicationsOpen] = useState(true);
  const [jobPostings, setJobPostings] = useState<any[]>([]);

  const handleStateChange = (v: string) => {
    update("state")(v);
    setForm((s: ApplicationForm) => ({ ...s, college: "" }));
  };

  const handleAgreementChange = (v: boolean | "indeterminate") => {
    setAgreed(v === true);
  };

  useEffect(() => {
    fetchOpen().then((r: { enabled: boolean }) => setApplicationsOpen(r.enabled)).catch(() => {});
    fetchJobs().then((r: any[]) => setJobPostings(r ?? [])).catch(() => {});
    fetchDomains().then((res: DomainItem[]) => { if (res && res.length) setCareerDomains(res); }).catch(() => {});
    incrementVisit().catch(() => {});
  }, [fetchOpen, fetchJobs, fetchDomains, incrementVisit]);

  const [form, setForm] = useState<ApplicationForm>({
    full_name: "", email: "", phone: "",
    opportunity_type: "Internship",
    domain: "",
    sub_domain: "",
    role_applied: "", message: "",
    profile_photo_url: "",
    company: "", position: "", linkedin_url: "", years_experience: "",
    portfolio_url: "", availability: "",
    state: "" as StateName | "",
    college: "",
    graduation_year: "" as string,
    hod_name: "", hod_contact: "", hod_email: "",
    tp_officer_name: "", tp_officer_contact: "", tp_officer_email: "",
    job_posting_id: "",
    referral_code_used: "",
  });

  const doLookupReferral = useServerFn(lookupReferralCodePricing);
  const [referralInfo, setReferralInfo] = useState<{
    valid: boolean;
    custom_exam_fee?: number;
    discount_amount?: number;
    referrer_name?: string;
    message?: string;
  } | null>(null);
  const [isValidatingReferral, setIsValidatingReferral] = useState(false);

  useEffect(() => {
    const code = (form.referral_code_used || "").trim().toUpperCase();
    if (!code || code.length < 3) {
      setReferralInfo(null);
      return;
    }

    const timer = setTimeout(async () => {
      setIsValidatingReferral(true);
      try {
        const res = await doLookupReferral({ data: { code } });
        setReferralInfo(res);
      } catch (e) {
        setReferralInfo(null);
      } finally {
        setIsValidatingReferral(false);
      }
    }, 400);

    return () => clearTimeout(timer);
  }, [form.referral_code_used]);

  const [projects, setProjects] = useState<ProjectEntry[]>([]);
  const update = (k: keyof ApplicationForm) => (v: string) => setForm((s: ApplicationForm) => ({ ...s, [k]: v }));

  function addProject() {
    if (projects.length >= 30) { toast.error("Maximum 30 projects"); return; }
    setProjects((p: ProjectEntry[]) => [...p, { title: "", summary: "", project_url: "", document_path: "", document_name: "" }]);
  }
  function removeProject(i: number) {
    const p = projects[i];
    if (p?.document_path) {
        supabase.storage.from("default").remove([p.document_path]).catch(() => {});
    }
    setProjects((s: ProjectEntry[]) => s.filter((_: ProjectEntry, idx: number) => idx !== i));
  }
  function updateProject(i: number, patch: Partial<ProjectEntry>) {
    setProjects((s: ProjectEntry[]) => s.map((p: ProjectEntry, idx: number) => (idx === i ? { ...p, ...patch } : p)));
  }
  async function uploadProjectDoc(i: number, file: File | null) {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) { toast.error("Project document must be under 10 MB"); return; }
    updateProject(i, { uploading: true });
    const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `project-docs/${new Date().getFullYear()}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${safe}`;
    try {
        const { error } = await supabase.storage.from("default").upload(path, file, { contentType: file.type || "application/octet-stream" });
        if (error) throw error;
        updateProject(i, { document_path: path, document_name: file.name, uploading: false });
        toast.success("Project document uploaded");
    } catch(error: any) {
        toast.error("Upload failed: " + error.message); updateProject(i, { uploading: false }); return;
    }
  }

  async function handleResume(file: File | null) {
    if (!file) return;
    if (file.size > MAX_SIZE) { toast.error("Resume must be under 5 MB"); return; }
    if (!ACCEPTED_EXT.test(file.name)) { toast.error("Only PDF, DOC, DOCX or RTF files are accepted"); return; }
    if (file.type && !ACCEPTED_MIME.has(file.type) && !ACCEPTED_EXT.test(file.name)) {
      toast.error("Unsupported file type"); return;
    }
    setUploading(true);
    const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `resumes/${new Date().getFullYear()}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${safe}`;
    try {
        const { error } = await supabase.storage.from("default").upload(path, file, { contentType: file.type || "application/octet-stream" });
        if (error) throw error;
        setResumePath(path);
        setResumeName(file.name);
        setResumeSize(file.size);
        toast.success("Resume uploaded securely");
    } catch (error: any) {
        toast.error("Upload failed: " + error.message); return;
    } finally {
        setUploading(false);
    }
  }

  async function handlePhotoUpload(file: File | null) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { toast.error("Photo must be under 5 MB"); return; }
    setUploadingPhoto(true);
    const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `profile-photos/${new Date().getFullYear()}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${safe}`;
    try {
      const { error } = await supabase.storage.from("default").upload(path, file, { contentType: file.type || "image/jpeg" });
      if (error) throw error;
      const { data: pubUrl } = supabase.storage.from("default").getPublicUrl(path);
      const url = pubUrl?.publicUrl || path;
      update("profile_photo_url")(url);
      toast.success("Profile photo uploaded!");
    } catch (error: any) {
      toast.error("Photo upload failed: " + error.message);
    } finally {
      setUploadingPhoto(false);
    }
  }

  function removeResume() {
    if (resumePath) {
        supabase.storage.from("default").remove([resumePath]).catch(() => {});
    }
    setResumePath(""); setResumeName(""); setResumeSize(0);
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!agreed) { setAgreementOpen(true); return; }
    for (const k of ["full_name", "email", "phone"] as const) {
      if (!form[k].trim()) { toast.error("Please complete all required fields"); return; }
    }
    if (!form.opportunity_type) {
      toast.error("Please select an Opportunity Type (Internship or Full Time Role)");
      return;
    }
    if (form.opportunity_type === "Internship" && !form.domain && !form.role_applied) {
      toast.error("Please select an Internship Domain");
      return;
    }
    if (form.opportunity_type === "Full Time Role" && !form.role_applied) {
      toast.error("Please select a Role");
      return;
    }
    for (const p of projects) {
      if (!p.title.trim() || !p.summary.trim()) { toast.error("Each project needs a title and summary"); return; }
    }
    const computedRole = form.role_applied || form.domain || (form.opportunity_type === "Internship" ? "Internship Applicant" : "Full Time Applicant");
    setSubmitting(true);
    try {
      const res = await submit({ data: {
        ...form,
        role_applied: computedRole,
        graduation_year: form.graduation_year ? parseInt(form.graduation_year, 10) : null,
        resume_path: resumePath,
        job_posting_id: form.job_posting_id || null,
        projects: projects.map((p: ProjectEntry) => ({
          title: p.title, summary: p.summary,
          project_url: p.project_url, document_path: p.document_path,
        })),
        agreement_accepted: true as const,
        turnstile_token: turnstileToken,
        modify_existing_id: modifyExistingId,
      } });
      if ((res as any).duplicate && (res as any).existingApplication) {
        setDuplicateApp((res as any).existingApplication);
        toast.warning("Your application is already received previously. Click 'Modify Here' if you want to update it.");
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      setWasModified(Boolean((res as any).modified));
      setDuplicateApp(null);
      setSuccess(res.id);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err: any) {
      const msg = (err?.message || String(err || "")).trim();
      if (msg.includes("<html") || msg.includes("<!DOCTYPE") || msg.includes("<body") || msg.length > 250) {
        toast.error("Application submission encountered a server error. Please try again or contact support.");
      } else {
        toast.error(msg || "Submission failed. Please try again.");
      }
    } finally { setSubmitting(false); }
  }

  if (success) {
    return (
      <div className="min-h-screen bg-background flex flex-col">
        <TopBar live={applicationsOpen} />
        <div className="flex-1 flex items-center justify-center px-6 py-16">
          <div className="max-w-2xl w-full">
            <div className="rounded-md border border-border bg-card shadow-corp overflow-hidden">
              <div className="border-l-4 border-l-secondary bg-surface px-8 py-10 text-center">
                <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-secondary/10">
                  <CheckCircle2 className="h-7 w-7 text-secondary" strokeWidth={2} />
                </div>
                <h1 className="text-3xl font-semibold text-primary tracking-tight">
                  {wasModified ? "Application Updated" : "Application Received"}
                </h1>
                <p className="mt-3 text-muted-foreground max-w-lg mx-auto">
                  Thank you for applying to <span className="font-medium text-foreground">Vyntyra Consultancy Services</span>.
                  A confirmation has been dispatched to <span className="font-medium text-foreground">{form.email}</span>.
                </p>
                <div className="mt-6 inline-flex items-center gap-3 rounded-sm border border-border bg-background px-5 py-2.5 text-sm">
                  <span className="text-xs uppercase tracking-widest text-muted-foreground">Reference ID</span>
                  <span className="font-mono text-primary font-medium">{success.slice(0, 8).toUpperCase()}</span>
                </div>
                <p className="mt-6 text-xs text-muted-foreground">
                  Our Talent Acquisition team will review your profile within <span className="font-medium">5–7 business days</span>.
                </p>
              </div>
              <div className="px-8 py-5 bg-card border-t border-border flex flex-col sm:flex-row items-center justify-between gap-3">
                <a href="/track" className="text-sm text-secondary font-medium hover:underline inline-flex items-center gap-1">
                  Track application status <ChevronRight className="h-4 w-4" />
                </a>
                <a href="https://vyntyraconsultancyservices.in" target="_blank" rel="noreferrer"
                  className="text-sm text-muted-foreground hover:text-primary inline-flex items-center gap-1">
                  Visit Vyntyra <ChevronRight className="h-4 w-4" />
                </a>
              </div>
            </div>
          </div>
        </div>

      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {(jobPostings || []).map((job) => (
         <script type="application/ld+json" key={`ld-${job.id}`} dangerouslySetInnerHTML={{ __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "JobPosting",
            title: job.title,
            description: job.description || job.title,
            datePosted: job.created_at,
            employmentType: job.type === "Full-time" ? "FULL_TIME" : job.type === "Internship" ? "INTERN" : "OTHER",
            hiringOrganization: {
              "@type": "Organization",
              name: "Vyntyra Consultancy Services",
              sameAs: "https://vyntyraconsultancyservices.in"
            },
            jobLocation: {
              "@type": "Place",
              address: {
                "@type": "PostalAddress",
                addressLocality: job.location,
                addressCountry: "IN"
              }
            }
         })}} />
      ))}
      <Header live={applicationsOpen} />
      <div className="bg-gradient-hero text-primary-foreground py-10 sm:py-14 border-b border-border relative overflow-hidden">
        <div className="absolute inset-0 corporate-grid opacity-30 pointer-events-none" />
        <div className="relative mx-auto w-full max-w-6xl px-4 sm:px-6 z-10">
          <div className="flex items-center gap-2 text-xs text-primary-foreground/60 mb-2">
            <a href="/" className="hover:text-gold transition-colors">Home</a>
            <span>/</span>
            <a href="/careers" className="hover:text-gold transition-colors">Careers</a>
            <span>/</span>
            <span className="text-gold font-medium">Application Portal</span>
          </div>
          <div className="inline-flex items-center gap-2 rounded-sm border border-gold/40 bg-gold/10 px-3 py-1 text-[11px] font-medium text-gold uppercase tracking-[0.18em] mb-3">
            <Sparkles className="h-3 w-3 text-gold" />
            Official Corporate Careers & Internships
          </div>
          <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-white">
            Corporate Application Portal
          </h1>
          <p className="mt-2 text-sm sm:text-base text-primary-foreground/80 max-w-2xl leading-relaxed">
            Apply for full-time engineering roles, enterprise AI positions, and accredited student internship cohorts at Vyntyra Consultancy Services.
          </p>
        </div>
      </div>

      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 pt-6 space-y-4">
        <WorldClocks />
        <OperationsStrip />
      </div>

      <main id="form" className="mx-auto w-full max-w-6xl px-4 sm:px-6 pb-16 sm:pb-24">
        <div className="grid lg:grid-cols-[280px_1fr] gap-6 lg:gap-8">
          {/* Left rail — steps + trust */}
          <aside className="hidden lg:block">
            <div className="sticky top-24 space-y-6">
              <div>
                <div className="text-[10px] font-medium uppercase tracking-widest text-secondary mb-3">Application Sections</div>
                <ol className="space-y-1">
                  {[
                    { n: "01", t: "Personal Information" },
                    { n: "02", t: "Education & HOD Contacts" },
                    { n: "03", t: "Professional Background" },
                    { n: "04", t: "Portfolio & Resume" },
                    { n: "05", t: "Recent Projects" },
                    { n: "06", t: "Cover Message" },
                    { n: "07", t: "Review & Submit" },
                  ].map((s) => (
                    <li key={s.n} className="flex items-start gap-3 py-2 border-l-2 border-border pl-3 hover:border-secondary transition-colors">
                      <span className="font-mono text-[11px] text-muted-foreground mt-0.5">{s.n}</span>
                      <span className="text-sm text-foreground">{s.t}</span>
                    </li>
                  ))}
                </ol>
              </div>
              <div className="rounded-sm border border-border bg-surface p-4">
                <div className="flex items-center gap-2 text-xs text-secondary font-medium mb-2">
                  <Lock className="h-3.5 w-3.5" /> Data Protection
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  All submissions are encrypted in transit and at rest. Resume files are stored in a private, access-controlled vault and are accessible only to authorised HR personnel.
                </p>
              </div>
            </div>
          </aside>

          {/* Form column */}
          <div className="rounded-md border border-border bg-card shadow-corp overflow-hidden">
            <div className="border-b border-border bg-surface px-5 sm:px-8 py-5 sm:py-6">
              <div className="flex items-center gap-3">
                <div className="h-1 w-10 bg-secondary rounded-full" />
                <span className="text-[11px] font-medium uppercase tracking-[0.2em] text-secondary">
                  Careers & Internships · Vyntyra Consultancy Services
                </span>
              </div>
              <h2 className="mt-3 text-xl sm:text-2xl font-semibold text-primary tracking-tight">Submit Your Application</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Fields marked with <span className="text-destructive">*</span> are required. Estimated time: 6–8 minutes.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="px-4 sm:px-8 py-6 sm:py-8 space-y-8 sm:space-y-10">
              {duplicateApp && !modifyExistingId && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-5 text-amber-950 shadow-sm space-y-3">
                  <div>
                    <h3 className="text-sm font-bold text-amber-950">
                      Your application is already received previously
                    </h3>
                    <p className="text-xs text-amber-900 mt-1 leading-relaxed">
                      We found an existing application for <strong>{duplicateApp.email}</strong> (Ref:{" "}
                      <span className="font-mono font-bold">{String(duplicateApp.id).slice(0, 8).toUpperCase()}</span>, Role:{" "}
                      <strong>{duplicateApp.role_applied}</strong>). If you would like to modify your application, click{" "}
                      <strong>Modify Here</strong>; otherwise please register after some time.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button
                      type="button"
                      size="sm"
                      className="bg-amber-900 hover:bg-amber-950 text-white font-semibold"
                      onClick={() => {
                        setModifyExistingId(duplicateApp.id);
                        setForm((prev) => ({
                          ...prev,
                          full_name: duplicateApp.full_name || prev.full_name,
                          email: duplicateApp.email || prev.email,
                          phone: duplicateApp.phone || prev.phone,
                          opportunity_type: duplicateApp.opportunity_type || prev.opportunity_type,
                          domain: duplicateApp.domain || prev.domain,
                          sub_domain: duplicateApp.sub_domain || prev.sub_domain,
                          role_applied: duplicateApp.role_applied || prev.role_applied,
                          company: duplicateApp.company || prev.company,
                          position: duplicateApp.position || prev.position,
                          linkedin_url: duplicateApp.linkedin_url || prev.linkedin_url,
                          years_experience: duplicateApp.years_experience || prev.years_experience,
                          portfolio_url: duplicateApp.portfolio_url || prev.portfolio_url,
                          availability: duplicateApp.availability || prev.availability,
                          state: duplicateApp.state || prev.state,
                          college: duplicateApp.college || prev.college,
                          graduation_year: duplicateApp.graduation_year ? String(duplicateApp.graduation_year) : prev.graduation_year,
                          hod_name: duplicateApp.hod_name || prev.hod_name,
                          hod_contact: duplicateApp.hod_contact || prev.hod_contact,
                          hod_email: duplicateApp.hod_email || prev.hod_email,
                          tp_officer_name: duplicateApp.tp_officer_name || prev.tp_officer_name,
                          tp_officer_contact: duplicateApp.tp_officer_contact || prev.tp_officer_contact,
                          tp_officer_email: duplicateApp.tp_officer_email || prev.tp_officer_email,
                          message: duplicateApp.message || prev.message,
                          profile_photo_url: duplicateApp.profile_photo_url || prev.profile_photo_url,
                          referral_code_used: duplicateApp.referral_code_used || prev.referral_code_used,
                        }));
                        toast.info("Loaded your previous application. Edit your details and submit to update.");
                      }}
                    >
                      Modify Here
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="border-amber-300 text-amber-900 hover:bg-amber-100"
                      onClick={() => setDuplicateApp(null)}
                    >
                      Dismiss
                    </Button>
                  </div>
                </div>
              )}

              {modifyExistingId && (
                <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-900 flex items-center justify-between gap-2">
                  <span>
                    <strong>Modify Mode Active:</strong> Updating existing application (Ref:{" "}
                    <span className="font-mono font-bold">{modifyExistingId.slice(0, 8).toUpperCase()}</span>).
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setModifyExistingId(null);
                      setDuplicateApp(null);
                    }}
                    className="font-semibold underline hover:text-blue-950"
                  >
                    Cancel Modify
                  </button>
                </div>
              )}
              <Section title="Personal Information & Role Choice" step="01">
                <div className="grid md:grid-cols-2 gap-5">
                  <Field label="Full name" required>
                    <Input value={form.full_name} onChange={(e) => update("full_name")(e.target.value)} placeholder="John Doe" />
                  </Field>
                  <Field label="Email address" required>
                    <Input
                      type="email"
                      value={form.email}
                      onChange={(e) => update("email")(e.target.value)}
                      onBlur={async () => {
                        const em = form.email.trim();
                        if (!em || !em.includes("@") || modifyExistingId) return;
                        try {
                          const res = await checkExisting({ data: { email: em, phone: form.phone.trim() || undefined } });
                          if (res.exists && res.application) {
                            setDuplicateApp(res.application);
                          }
                        } catch {}
                      }}
                      placeholder="you@example.com"
                    />
                  </Field>
<Field label="Phone number" required>
                    <Input value={form.phone} onChange={(e) => update("phone")(e.target.value)} placeholder="+91 98765 43210" />
                  </Field>

                  {/* Opportunity Type: Internship vs Full Time Role */}
                  <Field label="Opportunity Type (Applying for)" required>
                    <Select 
                      value={form.opportunity_type} 
                      onValueChange={(val: "Internship" | "Full Time Role") => {
                        update("opportunity_type")(val);
                        if (val === "Full Time Role") {
                          if (!form.role_applied || form.role_applied.startsWith("Internship")) {
                            update("role_applied")("Software Engineer — Search Infrastructure");
                          }
                        } else {
                          if (form.domain) {
                            update("role_applied")(`Internship — ${form.domain}`);
                          }
                        }
                      }}
                    >
                      <SelectTrigger><SelectValue placeholder="Select Internship or Full Time Role" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Internship">🎓 Internship</SelectItem>
                        <SelectItem value="Full Time Role">💼 Full Time Role</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>

                  {/* Active Job Openings Dropdown (Synced with Admin Postings) */}
                  {jobPostings.length > 0 && (
                    <Field label="Active Job Openings (Synced)" className="md:col-span-2">
                      <Select value={form.job_posting_id} onValueChange={(v) => {
                        update("job_posting_id")(v);
                        const job = jobPostings.find((j: any) => j.id === v);
                        if (job) {
                          update("role_applied")(job.title);
                          const matchedDomain = Object.keys(DOMAIN_SUBDOMAINS_MAP).find(d => 
                            job.department?.toLowerCase().includes(d.toLowerCase()) || 
                            job.title?.toLowerCase().includes(d.toLowerCase())
                          ) || "Engineering & Technology";
                          update("domain")(matchedDomain);
                        }
                      }}>
                        <SelectTrigger><SelectValue placeholder="-- Select from Live Posted Openings (Optional) --" /></SelectTrigger>
                        <SelectContent className="max-h-80">
                          {(jobPostings || []).map((j: any) => (
                            <SelectItem key={j.id} value={j.id}>
                              <div className="flex items-center justify-between gap-4 w-full">
                                <span className="font-semibold text-foreground">{j.title}</span>
                                <span className="text-xs text-secondary bg-secondary/10 px-2 py-0.5 rounded font-mono">{j.department} · {j.location}</span>
                              </div>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                  )}

                  {/* Primary Domain Selection */}
                  <Field label="Primary Domain / Department" required>
                    <Select 
                      value={form.domain} 
                      onValueChange={(val) => {
                        update("domain")(val);
                        update("sub_domain")("");
                        if (form.opportunity_type === "Internship") {
                          update("role_applied")(`Internship — ${val}`);
                        }
                      }}
                    >
                      <SelectTrigger><SelectValue placeholder="Select Primary Domain" /></SelectTrigger>
                      <SelectContent>
                        {(careerDomains || []).map((d) => (
                          <SelectItem key={d.id || d.name} value={d.name}>
                            <div className="flex items-center justify-between gap-2 w-full">
                              <span>{d.name}</span>
                              <div className="flex items-center gap-1.5">
                                {d.fee_amount !== undefined && d.fee_amount !== null && (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                    ₹{d.fee_amount}
                                  </span>
                                )}
                                {d.is_new && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider bg-emerald-600 text-white shadow-xs animate-pulse">
                                    <Sparkles className="h-2.5 w-2.5" /> NEW
                                  </span>
                                )}
                              </div>
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>

                  {/* Sub-Domain / Track Selection */}
                  <Field label="Sub-Domain / Specialization Track (MERN, Fullstack, DevOps, etc.)" required>
                    <Select 
                      value={form.sub_domain} 
                      onValueChange={(val) => {
                        update("sub_domain")(val);
                      }}
                      disabled={!form.domain}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder={form.domain ? "Select Sub-Domain Track" : "First choose a Primary Domain"} />
                      </SelectTrigger>
                      <SelectContent className="max-h-80">
                        {(() => {
                          const matchedDomain = careerDomains.find((d) => d.name === form.domain);
                          const subList = matchedDomain?.subdomains || (DOMAIN_SUBDOMAINS_MAP[form.domain] || []).map((s) => ({ id: s, name: s, is_new: false }));

                          return subList.map((sub) => (
                            <SelectItem key={sub.id || sub.name} value={sub.name}>
                              <div className="flex items-center justify-between gap-2 w-full">
                                <span>{sub.name}</span>
                                {sub.is_new && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider bg-emerald-600 text-white shadow-xs animate-pulse">
                                    <Sparkles className="h-2.5 w-2.5" /> NEW
                                  </span>
                                )}
                              </div>
                            </SelectItem>
                          ));
                        })()}
                      </SelectContent>
                    </Select>
                  </Field>

                  {/* Auto-Displayed Domain Pricing & 14-Day Post-Joining Policy */}
                  {form.domain && (() => {
                    const pricing = resolveDomainPricing(careerDomains, form.domain, form.sub_domain);
                    if (pricing.feeAmount === null) return null;
                    return (
                      <div className="md:col-span-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-700 text-white">
                              Domain Program Pricing
                            </span>
                            <span className="text-xs font-bold text-slate-900">
                              {form.sub_domain || form.domain}
                            </span>
                          </div>
                          <p className="text-xs text-slate-700 leading-relaxed">
                            <strong>No upfront payment needed to register.</strong> If you are interested and join, you can pay the domain fee after{" "}
                            <strong>{pricing.paymentAfterDays} days since joining</strong>.
                          </p>
                        </div>
                        <div className="shrink-0 bg-white border border-emerald-200 rounded-xl px-4 py-2.5 text-center shadow-xs">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Domain Fee</div>
                          <div className="text-2xl font-black text-emerald-700 font-mono">₹{pricing.feeAmount}</div>
                          <div className="text-[10px] text-slate-500 font-medium">Pay after {pricing.paymentAfterDays} days</div>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Profile Photo URL & Upload Field */}
                  <Field label="Profile Photo URL (used for your Dashboard Avatar if selected)" className="md:col-span-2">
                    <div className="space-y-2">
                      <div className="flex gap-2 items-center">
                        <Input 
                          value={form.profile_photo_url} 
                          onChange={(e) => update("profile_photo_url")(e.target.value)} 
                          placeholder="https://example.com/my-photo.jpg (or upload below)" 
                        />
                        <label className="relative shrink-0 cursor-pointer">
                          <Button type="button" variant="outline" size="sm" disabled={uploadingPhoto} className="gap-1.5 h-10">
                            {uploadingPhoto ? <Loader2 className="h-4 w-4 animate-spin text-secondary" /> : <Upload className="h-4 w-4 text-secondary" />}
                            <span>{uploadingPhoto ? "Uploading…" : "Upload Photo"}</span>
                          </Button>
                          <input 
                            type="file" 
                            className="hidden" 
                            accept="image/*" 
                            onChange={(e) => handlePhotoUpload(e.target.files?.[0] ?? null)} 
                            disabled={uploadingPhoto} 
                          />
                        </label>
                      </div>
                      {form.profile_photo_url && (
                        <div className="flex items-center gap-3 p-2.5 bg-secondary/5 border border-secondary/20 rounded-sm">
                          <img src={form.profile_photo_url} alt="Profile Avatar Preview" className="h-9 w-9 rounded-full object-cover border border-border" />
                          <div className="text-xs text-muted-foreground truncate flex-1">{form.profile_photo_url}</div>
                          <span className="text-[10px] bg-secondary/10 text-secondary px-2 py-0.5 rounded font-medium">Dashboard Preview</span>
                        </div>
                      )}
                    </div>
                  </Field>
                </div>
                {jobPostings.length > 0 && form.job_posting_id && form.opportunity_type === "Full Time Role" && (() => {
                  const selJob = jobPostings.find((j: any) => j.id === form.job_posting_id);
                  if (!selJob) return null;
                  return (
                    <div className="mt-4 rounded-sm border border-secondary/30 bg-secondary/5 p-4">
                      <div className="text-[11px] uppercase tracking-widest text-secondary font-medium mb-2">Selected Position Details</div>
                      <div className="text-sm font-medium text-foreground">{selJob.title}</div>
                      <div className="text-xs text-muted-foreground mt-1">{selJob.department} · {selJob.location} · {selJob.type}</div>
                      {selJob.description && <p className="text-sm text-muted-foreground mt-2 leading-relaxed whitespace-pre-wrap line-clamp-4">{selJob.description}</p>}
                      {selJob.requirements && (
                        <div className="mt-2">
                          <div className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium">Requirements</div>
                          <p className="text-sm text-muted-foreground mt-1 whitespace-pre-wrap line-clamp-3">{selJob.requirements}</p>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </Section>

              <Section title="Education & Department Contacts" step="02">
                <div className="grid md:grid-cols-2 gap-5">
                  <Field label="State" required>
                    <Select value={form.state} onValueChange={handleStateChange}>
                      <SelectTrigger><SelectValue placeholder="Select state" /></SelectTrigger>
                      <SelectContent>{STATES.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent>
                    </Select>
                  </Field>
                  <Field label="College / Institution" required><SearchableCampusPicker value={form.college} selectedState={form.state || undefined} placeholder={form.state ? "Search campus by name or area..." : "Search campus by name, area, or state..."} onSelect={(c) => { if (!form.state && c.state) { update("state")(c.state); } update("college")(c.name); }} /></Field>
                  <Field label="Graduation year" required>
                    <Select value={form.graduation_year} onValueChange={update("graduation_year")}>
                      <SelectTrigger><SelectValue placeholder="Select year" /></SelectTrigger>
                      <SelectContent>{graduationYears().map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}</SelectContent>
                    </Select>
                  </Field>
                  <Field label="HOD name"><Input value={form.hod_name} onChange={(e) => update("hod_name")(e.target.value)} placeholder="Dr. …" /></Field>
                  <Field label="HOD contact"><Input value={form.hod_contact} onChange={(e) => update("hod_contact")(e.target.value)} placeholder="+91 …" /></Field>
                  <Field label="HOD email"><Input type="email" value={form.hod_email} onChange={(e) => update("hod_email")(e.target.value)} placeholder="hod@college.edu" /></Field>
                  <div className="md:col-span-2 grid md:grid-cols-3 gap-5 pt-3 mt-2 border-t border-border">
                    <div className="md:col-span-3 text-[11px] uppercase tracking-widest text-muted-foreground font-medium flex items-center gap-2">
                      <GraduationCap className="h-3.5 w-3.5" /> Training & Placement (optional)
                    </div>
                    <Field label="T&P officer name"><Input value={form.tp_officer_name} onChange={(e) => update("tp_officer_name")(e.target.value)} placeholder="Prof. …" /></Field>
                    <Field label="T&P officer contact"><Input value={form.tp_officer_contact} onChange={(e) => update("tp_officer_contact")(e.target.value)} placeholder="+91 …" /></Field>
                    <Field label="T&P officer email"><Input type="email" value={form.tp_officer_email} onChange={(e) => update("tp_officer_email")(e.target.value)} placeholder="tpo@college.edu" /></Field>
                  </div>
                </div>
              </Section>

              <Section title="Professional Background" step="03">
                <div className="grid md:grid-cols-2 gap-5">
                  <Field label="Current company"><Input value={form.company} onChange={(e) => update("company")(e.target.value)} placeholder="Acme Corp" /></Field>
                  <Field label="Current position"><Input value={form.position} onChange={(e) => update("position")(e.target.value)} placeholder="Senior Engineer" /></Field>
                  <Field label="Years of experience">
                    <Select value={form.years_experience} onValueChange={update("years_experience")}>
                      <SelectTrigger><SelectValue placeholder="Select range" /></SelectTrigger>
                      <SelectContent>{EXPERIENCE.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent>
                    </Select>
                  </Field>
                  <Field label="LinkedIn profile">
                    <div className="relative">
                      <LinkIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input className="pl-9" value={form.linkedin_url} onChange={(e) => update("linkedin_url")(e.target.value)} placeholder="https://linkedin.com/in/…" />
                    </div>
                  </Field>
                </div>
              </Section>

              <Section title="Portfolio & Resume" step="04">
                <div className="grid md:grid-cols-2 gap-5">
                  <Field label="Portfolio / GitHub URL">
                    <div className="relative">
                      <LinkIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input className="pl-9" value={form.portfolio_url} onChange={(e) => update("portfolio_url")(e.target.value)} placeholder="https://github.com/…" />
                    </div>
                  </Field>
                  <Field label="Availability to join">
                    <Select value={form.availability} onValueChange={update("availability")}>
                      <SelectTrigger><SelectValue placeholder="Select availability" /></SelectTrigger>
                      <SelectContent>{AVAILABILITY.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent>
                    </Select>
                  </Field>
                  <Field label="Resume / CV — PDF, DOC, DOCX or RTF (max 5 MB)" className="md:col-span-2" required>
                    {resumeName ? (
                      <div className="flex items-center justify-between gap-3 rounded-sm border border-secondary/40 bg-secondary/5 px-4 py-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="h-9 w-9 flex-shrink-0 rounded-sm bg-secondary/10 flex items-center justify-center">
                            <CheckCircle2 className="h-5 w-5 text-secondary" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-foreground truncate">{resumeName}</div>
                            <div className="text-xs text-muted-foreground">
                              {(resumeSize / 1024).toFixed(0)} KB · uploaded securely
                            </div>
                          </div>
                        </div>
                        <button type="button" onClick={removeResume}
                          className="text-muted-foreground hover:text-destructive p-1" aria-label="Remove resume">
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    ) : (
                      <label className="flex items-center gap-4 rounded-sm border-2 border-dashed border-border bg-surface px-5 py-6 cursor-pointer hover:border-secondary hover:bg-secondary/5 transition-colors">
                        <div className="h-10 w-10 rounded-sm bg-secondary/10 flex items-center justify-center">
                          {uploading
                            ? <Loader2 className="h-5 w-5 text-secondary animate-spin" />
                            : <Upload className="h-5 w-5 text-secondary" />}
                        </div>
                        <div className="flex-1">
                          <div className="text-sm font-medium text-foreground">
                            {uploading ? "Uploading securely…" : "Click to upload your resume"}
                          </div>
                          <div className="text-xs text-muted-foreground mt-0.5">
                            PDF, DOC, DOCX, RTF · 5 MB maximum · Encrypted & confidential
                          </div>
                        </div>
                        <input type="file" className="hidden" accept=".pdf,.doc,.docx,.rtf,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/rtf"
                          onChange={(e) => handleResume(e.target.files?.[0] ?? null)} disabled={uploading} />
                      </label>
                    )}
                  </Field>
                </div>
              </Section>

              <Section title="Recent Projects (optional)" step="05">
                <div className="space-y-4">
                  {projects.length === 0 && (
                    <p className="text-sm text-muted-foreground">Add any relevant academic, personal, or professional projects. You can include a URL, document, and summary.</p>
                  )}
                  {projects.map((p, i) => (
                    <div key={i} className="rounded-sm border border-border bg-surface p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="text-[11px] uppercase tracking-widest text-secondary font-medium">Project {i + 1}</div>
                        <button type="button" onClick={() => removeProject(i)} className="text-muted-foreground hover:text-destructive p-1">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="grid md:grid-cols-2 gap-4">
                        <Field label="Project title" required>
                          <Input value={p.title} onChange={(e) => updateProject(i, { title: e.target.value })} placeholder="e.g. Distributed Search Prototype" />
                        </Field>
                        <Field label="Project URL">
                          <Input value={p.project_url} onChange={(e) => updateProject(i, { project_url: e.target.value })} placeholder="https://…" />
                        </Field>
                        <Field label="Summary" required className="md:col-span-2">
                          <Textarea rows={3} value={p.summary} onChange={(e) => updateProject(i, { summary: e.target.value })} placeholder="Problem, approach, your role, outcome…" />
                        </Field>
                        <Field label="Document (PDF/DOC/ZIP, max 10 MB)" className="md:col-span-2">
                          {p.document_name ? (
                            <div className="flex items-center justify-between rounded-sm border border-secondary/40 bg-secondary/5 px-3 py-2 text-sm">
                              <span className="flex items-center gap-2 min-w-0"><FileText className="h-4 w-4 text-secondary" /><span className="truncate">{p.document_name}</span></span>
                              <button type="button" onClick={() => updateProject(i, { document_path: "", document_name: "" })} className="text-muted-foreground hover:text-destructive p-1"><X className="h-3.5 w-3.5" /></button>
                            </div>
                          ) : (
                            <label className="flex items-center gap-3 rounded-sm border border-dashed border-border bg-background px-3 py-2 cursor-pointer hover:border-secondary text-sm text-muted-foreground">
                              {p.uploading ? <Loader2 className="h-4 w-4 animate-spin text-secondary" /> : <Upload className="h-4 w-4 text-secondary" />}
                              <span>{p.uploading ? "Uploading…" : "Attach project document"}</span>
                              <input type="file" className="hidden" onChange={(e) => uploadProjectDoc(i, e.target.files?.[0] ?? null)} disabled={p.uploading} />
                            </label>
                          )}
                        </Field>
                      </div>
                    </div>
                  ))}
                  <Button type="button" variant="outline" onClick={addProject} className="w-full">
                    <Plus className="h-4 w-4 mr-2" /> Add project {projects.length > 0 && `(${projects.length}/30)`}
                  </Button>
                </div>
              </Section>

              <Section title="Cover Message" step="06">
                <Field label="Why do you want to join Vyntyra Consultancy Services?">
                  <Textarea rows={5} value={form.message} onChange={(e) => update("message")(e.target.value)}
                    placeholder="Tell us briefly about your motivation, relevant experience, and what you'd bring to the team…" />
                </Field>

                <div className="mt-6 border-t border-border/50 pt-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <Checkbox 
                      id="hasReferral" 
                      checked={hasReferral}
                      onCheckedChange={(checked: any) => {
                        setHasReferral(checked === true);
                        if (checked !== true) {
                          update("referral_code_used")("");
                          setReferralInfo(null);
                        }
                      }}
                    />
                    <label htmlFor="hasReferral" className="text-sm font-medium text-foreground cursor-pointer select-none flex items-center gap-2">
                      <span>Do you have a referral code or campus promo code?</span>
                      <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                        Fee Benefits
                      </span>
                    </label>
                  </div>
                  {hasReferral && (
                    <div className="pl-6 pt-1 space-y-2 animate-in fade-in slide-in-from-top-1 duration-200">
                      <Field label="Enter Referral Code" required>
                        <Input 
                          value={form.referral_code_used || ""}
                          onChange={(e) => update("referral_code_used")(e.target.value.toUpperCase())}
                          placeholder="e.g. JAVYE4, CAMPUS99"
                          maxLength={15}
                          className="max-w-[240px] uppercase font-mono tracking-wider font-bold text-sm"
                        />
                      </Field>

                      {form.referral_code_used && (
                        <div className="max-w-md pt-1">
                          {isValidatingReferral ? (
                            <div className="flex items-center gap-2 text-xs text-slate-500 bg-slate-50 p-2.5 rounded-lg border">
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" /> Validating referral code pricing...
                            </div>
                          ) : referralInfo ? (
                            <div className={`p-3 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-2xs ${
                              referralInfo.valid 
                                ? "bg-emerald-50 border-emerald-300 text-emerald-950" 
                                : "bg-slate-50 border-slate-200 text-slate-600"
                            }`}>
                              <div className="flex items-start gap-2.5">
                                {referralInfo.valid ? (
                                  <div className="h-6 w-6 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 mt-0.5 border border-emerald-200">
                                    <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                                  </div>
                                ) : (
                                  <Shield className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
                                )}
                                <div>
                                  <span className="font-bold text-slate-900 block">
                                    {referralInfo.valid ? "🎉 Hurray! You have a chance to win up to 60–80% off in the fee once selected." : referralInfo.message}
                                  </span>
                                  {referralInfo.valid && referralInfo.referrer_name && (
                                    <span className="text-[11px] text-emerald-700 font-medium block mt-0.5">
                                      Referral Partner: {referralInfo.referrer_name}
                                    </span>
                                  )}
                                </div>
                              </div>
                              {referralInfo.valid && (
                                <div className="shrink-0 font-sans font-bold text-[11px] px-2.5 py-1 bg-emerald-600 text-white rounded-lg shadow-xs text-center flex items-center gap-1">
                                  <CheckCircle2 className="h-3 w-3" /> Benefit Applied
                                </div>
                              )}
                            </div>
                          ) : null}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </Section>

              {/* Exam Fee & Performance Stipend Notice Banner */}
              <div className="rounded-xl border border-amber-300 bg-amber-50/90 p-4.5 space-y-2 text-xs shadow-2xs">
                <div className="flex items-center gap-2 font-bold text-amber-950 text-sm">
                  <Sparkles className="h-4 w-4 text-amber-600 shrink-0" />
                  Important Notice: Certification Exam Fee &amp; Performance Stipend Policy
                </div>
                <p className="text-amber-900 leading-relaxed font-medium text-xs">
                  <strong>Note / Information:</strong> Exam fee is payable to receive certificate and stipend will be provided for top 10% interns up to ₹5,000 to ₹15,000 (terms and eligibility apply). Once the payment is done, only then your dashboard will be fully functional.
                </p>
              </div>

              <div className={`rounded-sm border p-5 ${agreed ? "border-secondary/40 bg-secondary/5" : "border-border bg-surface"}`}>
                <div className="flex items-start gap-3">
                  <Checkbox id="agreement" checked={agreed}
                    onCheckedChange={handleAgreementChange} className="mt-0.5" />
                  <label htmlFor="agreement" className="text-sm text-foreground leading-relaxed cursor-pointer select-none">
                    I confirm I have read and agree to the{" "}
                    <a href="/terms" target="_blank" rel="noreferrer"
                      className="text-secondary font-medium underline underline-offset-4 hover:text-primary">
                      Applicant Terms
                    </a>{" "}and{" "}
                    <a href="/privacy" target="_blank" rel="noreferrer"
                      className="text-secondary font-medium underline underline-offset-4 hover:text-primary">
                      Privacy Notice & Data Handling Policy
                    </a>
                    . I confirm all information provided is accurate to the best of my knowledge.{" "}
                    <button type="button" onClick={() => setAgreementOpen(true)}
                      className="text-muted-foreground underline underline-offset-4 hover:text-primary">
                      View full summary
                    </button>
                  </label>
                </div>
                {!agreed && (
                  <p className="mt-3 pl-7 text-[11px] text-muted-foreground">
                    Submission is disabled until you confirm the agreement above.
                  </p>
                )}
              </div>

              {!applicationsOpen && (
                <div className="rounded-sm border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
                  Applications are currently paused. Please check back soon or track existing applications via the portal.
                </div>
              )}

              {applicationsOpen && (
                <div className="py-2 flex flex-col items-center justify-center border-t border-border/50">
                  <div className="text-[11px] text-muted-foreground mb-1.5 font-medium flex items-center gap-1.5">
                    <Shield className="h-3.5 w-3.5 text-secondary" /> Protected by Cloudflare Turnstile
                  </div>
                  <CloudflareTurnstile 
                    onVerify={(token) => setTurnstileToken(token)}
                  />
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pt-2 border-t border-border">
                <p className="text-xs text-muted-foreground flex items-center gap-2">
                  <Shield className="h-3.5 w-3.5 text-secondary" /> Secure submission · TLS 1.3 · ISO-aligned data handling
                </p>
                <Button type="submit" size="lg" disabled={submitting || !agreed || !applicationsOpen}
                  className="bg-primary hover:bg-secondary text-primary-foreground min-w-[220px] font-medium">
                  {submitting
                    ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Submitting…</>
                    : !applicationsOpen
                      ? <>Applications Paused</>
                      : <>Submit Application <ArrowRight className="ml-2 h-4 w-4" /></>}
                </Button>
              </div>
            </form>
          </div>
        </div>
      </main>


      <AgreementDialog open={agreementOpen} onOpenChange={setAgreementOpen}
        onAccept={() => { setAgreed(true); setAgreementOpen(false); }} />
    </div>
  );
}

function UtilityBar() {
  return (
    <div className="border-b border-border bg-primary text-primary-foreground/80 text-[11px] sm:text-xs">
      <div className="mx-auto w-full max-w-6xl px-3 sm:px-6 h-8 sm:h-9 flex items-center justify-between gap-2 sm:gap-3">
        <div className="flex items-center gap-2 sm:gap-4 min-w-0 flex-1">
          <span className="inline-flex items-center gap-1 sm:gap-1.5 shrink-0"><Globe2 className="h-3 w-3 shrink-0" /> IN · Global</span>
          <span className="opacity-40 hidden xs:inline sm:inline">|</span>
          <a href="mailto:hr@vyntyraconsultancyservices.in" className="inline-flex items-center gap-1 sm:gap-1.5 truncate hover:text-gold min-w-0">
            <Mail className="h-3 w-3 shrink-0" />
            <span className="truncate">hr@vyntyraconsultancyservices.in</span>
          </a>
        </div>
        <div className="flex items-center gap-2 sm:gap-4 ml-auto shrink-0">
          <a href="https://vyntyraconsultancyservices.in" target="_blank" rel="noreferrer" className="hover:text-gold hidden sm:inline">Vyntyra.in</a>
          <span className="opacity-40 hidden sm:inline">|</span>
          <a href="/status" className="hover:text-gold">Track</a>
          <span className="opacity-40">|</span>
          <a href="/auth/admin" className="hover:text-gold">Super Admin</a>
        </div>
      </div>
    </div>
  );
}

const APPLY_PHRASES = ["Apply Now", "Interested to work on VyNexa"] as const;

function AnimatedApplyText({ className = "" }: { className?: string }) {
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      timeoutId = setTimeout(() => {
        setIdx((i) => (i + 1) % APPLY_PHRASES.length);
        schedule();
      }, 30000);
    };
    const clear = () => {
      if (timeoutId) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
    };
    const onVisibility = () => {
      clear();
      if (!document.hidden) schedule();
    };
    schedule();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clear();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);
  return (
    <span className={"relative inline-block " + className}>
      <span key={idx} className="inline-block animate-fade-in whitespace-nowrap">
        {APPLY_PHRASES[idx]}
      </span>
    </span>
  );
}

function TopBar({ live = true }: { live?: boolean }) {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <header className="border-b border-border bg-card sticky top-0 z-40 backdrop-blur">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2">
        <a href="/" className="flex items-center gap-3 min-w-0 shrink">
          <img src="/icon-512.png" alt="Vyntyra Consultancy Services" className="h-8 sm:h-11 w-auto shrink-0" />
        </a>
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {live ? (
            <span className="hidden sm:inline-flex items-center gap-1.5 rounded-sm border border-destructive/30 bg-destructive/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-destructive">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-destructive opacity-75"></span>
                <span className="relative inline-flex h-2 w-2 rounded-full bg-destructive"></span>
              </span>
              Live · Accepting Applications
            </span>
          ) : (
            <span className="hidden sm:inline-flex items-center gap-1.5 rounded-sm border border-border bg-surface px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              <span className="h-2 w-2 rounded-full bg-muted-foreground/60" />
              Applications Paused
            </span>
          )}
          <InstallPwaButton />
          <nav className="hidden md:flex items-center gap-1 text-sm">
            <a href="/" className="px-3 py-2 text-muted-foreground hover:text-primary hover:bg-surface rounded-sm">About</a>
            <a href="#form" className="px-3 py-2 text-muted-foreground hover:text-primary hover:bg-surface rounded-sm">Careers</a>
            <a href="/status" className="px-3 py-2 text-muted-foreground hover:text-primary hover:bg-surface rounded-sm">Track Status</a>
            <div className="flex items-center gap-2 ml-2">
              <a href="/auth/employee" className="px-3 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors">Employee</a>
              <a href="/auth/intern" className="px-3 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors">Intern</a>
              <a href="/auth/admin" className="px-3 py-1.5 text-xs font-medium text-gold/80 hover:text-gold transition-colors">Super Admin</a>
            </div>
            <div className="w-px h-5 bg-border mx-2" />
            <a href="#form" className="group relative inline-flex items-center gap-1.5 bg-primary hover:bg-secondary text-primary-foreground px-4 py-2 rounded-sm text-sm font-medium transition-colors overflow-hidden">
              <span className="pointer-events-none absolute inset-0 -translate-x-full group-hover:translate-x-full bg-gradient-to-r from-transparent via-white/25 to-transparent transition-transform duration-700 ease-out" />
              <AnimatedApplyText />
              <ArrowRight className="h-3.5 w-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" />
            </a>
          </nav>
          {/* Mobile: Apply Now + Hamburger */}
          <a
            href="#form"
            onClick={(e) => {
              if (menuOpen) {
                e.preventDefault();
                setMenuOpen(false);
                setTimeout(() => {
                  const el = document.getElementById("form");
                  if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
                  else window.location.hash = "form";
                }, 320);
              }
            }}
            className="group relative md:hidden inline-flex items-center gap-1 bg-primary hover:bg-secondary text-primary-foreground px-3 py-1.5 rounded-sm text-xs font-medium overflow-hidden max-w-[62vw]"
          >
            <span className="pointer-events-none absolute inset-0 -translate-x-full group-active:translate-x-full bg-gradient-to-r from-transparent via-white/25 to-transparent transition-transform duration-700 ease-out" />
            <AnimatedApplyText className="truncate" />
            <ArrowRight className="h-3 w-3 shrink-0" />
          </a>
          <button
            type="button"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
            className="md:hidden inline-flex items-center justify-center h-9 w-9 rounded-sm border border-border text-primary hover:bg-surface transition-colors"
          >
            <span className="relative h-5 w-5">
              <Menu className={`absolute inset-0 h-5 w-5 transition-all duration-300 ${menuOpen ? "rotate-90 opacity-0 scale-75" : "rotate-0 opacity-100 scale-100"}`} />
              <X className={`absolute inset-0 h-5 w-5 transition-all duration-300 ${menuOpen ? "rotate-0 opacity-100 scale-100" : "-rotate-90 opacity-0 scale-75"}`} />
            </span>
          </button>
        </div>
      </div>
      {/* Mobile menu panel */}
      <div
        className={`md:hidden overflow-hidden transition-all duration-300 ease-in-out ${menuOpen ? "max-h-[500px] opacity-100" : "max-h-0 opacity-0"}`}
      >
        <div className="border-t border-border bg-card">
          <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 py-3 flex flex-col text-sm">
            {live ? (
              <span className="sm:hidden inline-flex items-center gap-1.5 self-start rounded-sm border border-destructive/30 bg-destructive/10 px-2 py-1 mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-destructive">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-destructive opacity-75"></span>
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-destructive"></span>
                </span>
                Live · Accepting Applications
              </span>
            ) : (
              <span className="sm:hidden inline-flex items-center gap-1.5 self-start rounded-sm border border-border bg-surface px-2 py-1 mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                <span className="h-2 w-2 rounded-full bg-muted-foreground/60" />
                Applications Paused
              </span>
            )}
            <a href="/" onClick={() => setMenuOpen(false)} className="px-2 py-2.5 border-b border-border text-primary hover:bg-surface rounded-sm transition-colors">About</a>
            <a href="#form" onClick={() => setMenuOpen(false)} className="px-2 py-2.5 border-b border-border text-primary hover:bg-surface rounded-sm transition-colors">Careers</a>
            <a href="/status" onClick={() => setMenuOpen(false)} className="px-2 py-2.5 border-b border-border text-primary hover:bg-surface rounded-sm transition-colors">Track Status</a>
            <div className="flex flex-col gap-2 pt-4 px-2">
              <a href="/auth/employee" onClick={() => setMenuOpen(false)} className="px-3 py-2 text-sm text-center font-medium text-slate-500 hover:text-slate-900 transition-colors border border-transparent hover:bg-slate-50 rounded-sm">Employee</a>
              <a href="/auth/intern" onClick={() => setMenuOpen(false)} className="px-3 py-2 text-sm text-center font-medium text-slate-500 hover:text-slate-900 transition-colors border border-transparent hover:bg-slate-50 rounded-sm">Intern</a>
              <a href="/auth/admin" onClick={() => setMenuOpen(false)} className="px-3 py-2 text-sm text-center font-medium text-gold/80 hover:text-gold transition-colors border border-transparent hover:bg-gold/5 rounded-sm">Super Admin</a>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section className="relative min-h-[580px] sm:min-h-[640px] flex flex-col justify-center overflow-hidden bg-gradient-hero text-primary-foreground py-16 sm:py-24">
      <div className="absolute inset-0 corporate-grid" />
      <div className="absolute inset-y-0 right-0 w-1/3 bg-gradient-to-l from-gold/10 to-transparent hidden lg:block" />
      <div className="absolute top-[20%] right-[10%] w-[450px] h-[450px] rounded-full bg-blue-600/15 blur-[120px] pointer-events-none" />

      <div className="relative mx-auto w-full max-w-6xl px-4 sm:px-6 z-10">
        <div className="grid lg:grid-cols-[1.5fr_1fr] gap-8 lg:gap-12 items-center">
          <div className="space-y-6">
            <div className="inline-flex items-center gap-2 rounded-sm border border-gold/40 bg-gold/10 px-3 py-1 text-[11px] font-medium text-gold uppercase tracking-[0.18em]">
              NOW HIRING · FOUNDING TEAM
            </div>
            
            <h1 className="text-3xl sm:text-5xl md:text-6xl font-bold leading-[1.1] tracking-tight text-white">
              Build the next <br className="hidden sm:inline" />
              generation of{" "}
              <span className="text-gold">
                intelligent search.
              </span>
            </h1>
            
            <p className="text-base lg:text-lg text-primary-foreground/75 max-w-2xl leading-relaxed">
              Vyntyra Consultancy Services is assembling a founding team for{" "}
              <strong className="text-white font-medium">Project VyNexa</strong> — a private, intelligent search engine designed for how people actually find things today. Apply securely through our corporate careers portal.
            </p>
            
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <a
                href="#form"
                className="inline-flex items-center gap-2 bg-gold hover:bg-gold/90 text-gold-foreground font-semibold px-6 py-3 rounded-full text-sm shadow-md transition-all hover:scale-[1.02]"
              >
                Apply Now <ArrowRight className="h-4 w-4" />
              </a>
              <a
                href="/about"
                className="inline-flex items-center gap-2 border border-primary-foreground/20 bg-primary-foreground/5 hover:bg-primary-foreground/10 text-primary-foreground font-medium px-6 py-3 rounded-full text-sm transition-all backdrop-blur-sm"
              >
                About Vyntyra
              </a>
            </div>
          </div>

          {/* Right-side At a Glance Glass Card */}
          <div className="hidden lg:block">
            <div className="rounded-sm border border-primary-foreground/15 bg-primary-foreground/[0.04] backdrop-blur-md p-6 shadow-2xl">
              <div className="text-[10px] font-medium uppercase tracking-[0.2em] text-gold mb-5">
                AT A GLANCE
              </div>

              <dl className="space-y-5">
                <div className="pb-3.5 border-b border-primary-foreground/10">
                  <dt className="text-xs uppercase tracking-wider text-primary-foreground/60 mb-1.5 font-medium">
                    LOCATIONS
                  </dt>
                  <dd className="text-sm font-medium leading-relaxed text-white">
                    India — Visakhapatnam, Bengaluru, Hyderabad, Uttar Pradesh{" "}
                    <span className="text-primary-foreground/60">· Remote</span>
                  </dd>
                </div>
                <div className="flex justify-between items-baseline pb-3.5 border-b border-primary-foreground/10">
                  <dt className="text-xs uppercase tracking-wider text-primary-foreground/60 font-medium">
                    RESPONSE TIME
                  </dt>
                  <dd className="text-3xl font-bold text-white tracking-tight">5–7 days</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wider text-primary-foreground/60 mb-1.5 font-medium">
                    DATA HANDLING
                  </dt>
                  <dd className="text-sm font-medium leading-relaxed text-white">
                    Secured by Cloudflare Technologies
                    <span className="block text-primary-foreground/70 mt-1 text-xs font-normal">
                      ISO-aligned · NASSCOM Verified · Registered under MSME
                    </span>
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}


function WhyJoinUs() {
  return (
    <section className="py-20 sm:py-24 px-4 sm:px-6 max-w-6xl mx-auto border-t border-border bg-background">
      <div className="grid lg:grid-cols-2 gap-12 items-center">
        <div className="space-y-6">
          <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-secondary">Why Join Vyntyra</span>
          <h2 className="text-3xl sm:text-4xl font-bold text-primary tracking-tight">Accelerating Careers through Real-World Engineering</h2>
          <p className="text-muted-foreground leading-relaxed text-sm sm:text-base">
            At Vyntyra Consultancy Services, we build full-stack web architectures, cross-platform mobile apps, and enterprise AI automation systems. Our interns and engineers collaborate with certified mentors, complete verifiable deliverables, and prepare for premier placements.
          </p>
          <ul className="space-y-3.5 pt-2">
            {[
              "Great Place to Work® Certified Culture (2026–27)",
              "NASSCOM FutureSkills Prime & MSME Aligned Framework",
              "1:1 Live AI Mock Interviews & Executive Placement Coaching",
              "Dedicated LMS Portal with 6 to 12 ISO-Graded Tasks"
            ].map((item, i) => (
              <li key={i} className="flex items-center gap-3 text-foreground font-medium text-sm">
                <CheckCircle2 className="h-5 w-5 text-secondary shrink-0" />
                {item}
              </li>
            ))}
          </ul>
        </div>
        
        <div className="relative group">
          <div className="absolute inset-0 bg-secondary/10 rounded-2xl blur-2xl transition-all duration-500" />
          <div className="relative rounded-2xl overflow-hidden bg-card border border-border aspect-[4/3] flex items-center justify-center p-8">
             <div className="absolute inset-0 corporate-grid opacity-50" />
             <div className="relative z-10 w-full h-full border border-border rounded-xl bg-surface flex items-center justify-center shadow-corp overflow-hidden">
                <div className="w-32 h-32 rounded-full border-4 border-t-gold border-r-primary border-b-secondary border-l-transparent animate-spin" style={{ animationDuration: '8s' }} />
                <div className="absolute w-24 h-24 rounded-full border-4 border-b-gold/70 border-l-primary/70 border-t-secondary/70 border-r-transparent animate-spin" style={{ animationDuration: '4s', animationDirection: 'reverse' }} />
             </div>
          </div>
        </div>
      </div>
    </section>
  );
}


function TrustStrip() {
  const items: Array<{ icon: typeof Globe2; label: string; value: string }> = [
    { icon: Shield, label: "Confidential Process", value: "Your application is visible only to authorised HR personnel." },
    { icon: Lock, label: "Encrypted at Rest", value: "TLS 1.3 in transit; encrypted vault for resumes." },
    { icon: Building2, label: "Merit-Based Review", value: "Equal-opportunity evaluation, transparent workflow." },
    { icon: CheckCircle2, label: "Trackable Status", value: "Automated email updates at every stage." },
  ];
  return (
    <section className="border-b border-border bg-card">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 py-6 sm:py-8 grid grid-cols-2 lg:grid-cols-4 gap-5 sm:gap-6">
        {items.map((i) => (
          <div key={i.label} className="flex items-start gap-3">
            <div className="h-9 w-9 flex-shrink-0 rounded-sm bg-secondary/10 flex items-center justify-center">
              <i.icon className="h-4.5 w-4.5 text-secondary" strokeWidth={2} />
            </div>
            <div>
              <div className="text-sm font-medium text-primary">{i.label}</div>
              <div className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{i.value}</div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function OperationsStrip() {
  const items = [
    {
      icon: MapPin,
      label: "Locations",
      value: "India · Visakhapatnam · Bengaluru · Hyderabad · Uttar Pradesh · Remote",
    },
    {
      icon: Clock,
      label: "Response Time",
      value: "5–7 business days",
    },
    {
      icon: Shield,
      label: "Data Handling",
      value: "Great Place to Work® 2026–27 · NASSCOM FutureSkills Prime · MSME Registered · AmbitionBox 4.5★",
    },
  ];
  return (
    <div className="rounded-md border border-border bg-card">
      <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-border">
        {items.map((i) => (
          <div key={i.label} className="flex items-start gap-2.5 sm:gap-3 px-3 sm:px-4 py-2.5 sm:py-3">
            <div className="h-7 w-7 sm:h-8 sm:w-8 flex-shrink-0 rounded-sm bg-secondary/10 flex items-center justify-center">
              <i.icon className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-secondary" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[9px] sm:text-[10px] uppercase tracking-[0.16em] sm:tracking-[0.18em] text-secondary font-semibold">
                {i.label}
              </div>
              <div className="text-[12px] sm:text-sm text-foreground mt-0.5 leading-snug break-words">{i.value}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}


function Section({ title, step, children }: { title: string; step: string; children: ReactNode }) {
  return (
    <div>
      <div className="flex items-center gap-3 mb-5 pb-3 border-b border-border">
        <span className="inline-flex items-center justify-center h-7 w-7 rounded-sm bg-primary text-primary-foreground text-[11px] font-semibold font-mono">
          {step}
        </span>
        <h3 className="text-base font-semibold text-primary tracking-tight">{title}</h3>
      </div>
      {children}
    </div>
  );
}

function Field({ label, required, children, className = "" }: { label: string; required?: boolean; children: ReactNode; className?: string }) {
  return (
    <div className={"space-y-1.5 " + className}>
      <Label className="text-xs font-medium text-foreground/80">
        {label} {required && <span className="text-destructive">*</span>}
      </Label>
      {children}
    </div>
  );
}


function AgreementDialog({ open, onOpenChange, onAccept }: { open: boolean; onOpenChange: (v: boolean) => void; onAccept: () => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-2xl text-primary tracking-tight">Applicant Agreement</DialogTitle>
          <DialogDescription>Please read the terms below before submitting your application.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 text-sm text-foreground leading-relaxed">
          {[
            ["Accuracy of Information", "You confirm that all information provided in this application, including personal details, employment history, and uploaded documents, is true, complete, and accurate to the best of your knowledge. Any misrepresentation may lead to disqualification."],
            ["Data Collection & Purpose", "Vyntyra Consultancy Services collects the information you submit solely for the purpose of evaluating your candidacy for Project VyNexa. Data is stored securely on encrypted infrastructure and access is restricted to authorised talent-acquisition personnel."],
            ["Data Retention", "Application data is retained for up to 24 months to consider you for future openings unless you request earlier deletion by writing to hr@vyntyraconsultancyservices.in."],
            ["Confidentiality", "Any information regarding Project VyNexa disclosed during the recruitment process (interviews, assignments, technical discussions) is confidential and shall not be shared with third parties."],
            ["Non-Discrimination", "Vyntyra is an equal-opportunity employer. Applications are evaluated on merit, without regard to race, gender, religion, age, disability, or any protected characteristic."],
            ["Your Rights", "You have the right to access, correct, or request deletion of your personal data. Contact our data-protection team at hr@vyntyraconsultancyservices.in for any privacy requests."],
            ["Communication", "By submitting, you consent to receive application-status emails at the address provided. You will not receive marketing communications."],
            ["Contact & Use", "I shall agree to all the terms and conditions, let Vyntyra & officials can contact and use my information for employment."]
          ].map(([h, p], i) => (
            <div key={h}>
              <h4 className="font-semibold text-primary mb-1">{i + 1}. {h}</h4>
              <p className="text-muted-foreground">{p}</p>
            </div>
          ))}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button className="bg-primary hover:bg-secondary" onClick={onAccept}>I Agree & Continue</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

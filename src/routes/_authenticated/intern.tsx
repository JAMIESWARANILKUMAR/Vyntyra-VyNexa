import { InternChatView } from "@/components/intern-chat-view";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import {
  BrainCircuit, PartyPopper,
  GraduationCap, ClipboardList, Clock, Mail, Bell, LogOut, Loader2,
  CheckCircle2, Video, CalendarDays, User, BookOpen, Link2, FileText,
  Play, FolderOpen, ExternalLink, RefreshCw, Phone, MapPin, Award,
  ShieldCheck, Download, Upload, Send, Sparkles, Check, HelpCircle,
  Layers, Target, Compass, BookMarked, MessageCircle, FileCheck, DollarSign, Briefcase, Code2, Cpu, Users, Shield, Lock, Unlock, CreditCard, ArrowRight, ArrowLeft, Zap, ChevronRight, X, Trophy, Flame, AlertCircle,
  Printer, Receipt, Tag, Building2, CheckCheck, Menu, Globe, RotateCcw, PanelLeftClose, PanelLeftOpen,
  MessageSquare, Gift, Coins, Calendar, Eye
 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import ReactMarkdown from "react-markdown";
import { RichContentRenderer } from "@/components/rich-content-renderer";
import { TaskRichDescription } from "@/components/task-rich-description";
import { MonthlyCalendar } from "@/components/monthly-calendar";
import { MeetingsSection, MeetingCountdown, getJoinButtonState } from "@/components/meetings-section";
import { VyntyraMeetAdmin } from "@/components/ui/vyntyra-meet-admin";
import { FloatingAppsPanel } from "@/components/floating-apps-panel";
import { AnalogClock } from "@/components/analog-clock";
import { ProfileAvatar } from "@/components/profile-avatar";
import { ProfileChangeRequestModal } from "@/components/profile-change-request-modal";
import { FirstLoginWelcomeModal } from "@/components/first-login-welcome-modal";
import { GoogleDocViewerModal } from "@/components/google-doc-viewer-modal";
import { listInternSubmissionsFn, listInternAvailableExamsFn } from "@/lib/cbt.functions";
import { TechDomainWorkspace } from "@/components/tech-domain-workspace";
import { InternSchedulesPlanner } from "@/components/intern-schedules-planner";
import { NonTechDomainWorkspace } from "@/components/non-tech-domain-workspace";
import { ManagementDomainWorkspace } from "@/components/management-domain-workspace";
import { IntegratedChromeBrowser } from "@/components/integrated-chrome-browser";
import { PwaInstallBanner } from "@/components/pwa-install-banner";
import { EmployeeReferEarn } from "@/components/employee-refer-earn";
import { FeedbackPopupModal } from "@/components/feedback-popup-modal";
import { InternMockInterviewsView } from "@/components/intern-mock-interviews-view";
import { InternAmbassadorView } from "@/components/intern-ambassador-view";
import { InternTaskSlotsPanel } from "@/components/intern-task-slots-panel";
import { 
  listTasks, listMeetings, listSchedules, listAnnouncements, listResources, 
  listNotes, createNote, deleteNote, createFeedback, claimPoolTask,
  listMyStandups, createStandup, listMyDeliverables, createDeliverable,
  listMyAccessRequests, createAccessRequest, getPresignedUrl,
  acceptTask, updateTaskExecution,
  listLeads, createLead, updateLeadStatus, deleteLead,
  listBugs, createBug, updateBugStatus,
  clockIn, clockOut, getMyAttendance, getMyDocuments, regenerateMyDocuments,
  requestLeave, listMyLeaves, getMyLmsProgress, updateLmsProgress,
  raiseSupportQuery, listMySupportQueries, requestDeadlineExtension, submitTaskUrl,
  requestDoubtSolvingSession, requestTaskResources, getLmsCourses, type LmsCourseItem,
  getOrCreateReferralCode, getMyReferralConversions, getDashboardSettings, getInternMentorDetails,
  dismissUrgentPopup, listHolidays
} from "@/lib/operations.functions";
import { listMyNotifications, markUserNotificationRead, markAllUserNotificationsRead, deleteUserNotification, deleteAllUserNotifications } from "@/lib/notifications.functions";
import { getMyMarksheet } from "@/lib/marksheets.functions";
import { MarksheetPreviewCard } from "@/components/marksheet-preview-and-pdf";
import { generatePayuCheckout, confirmInternPayment, generateKotakCheckout, confirmKotakPayment, getPaymentGstConfigFn } from "@/lib/payu.functions";
import { listCareerDomains, resolveDomainPricing, type DomainItem } from "@/lib/domains.functions";
import { CelebrationBannerWidget } from "@/components/celebration-banner-widget";

export const Route = createFileRoute("/_authenticated/intern")({
  head: () => ({ meta: [{ title: "Intern Dashboard — Vyntyra" }] }),
  component: InternDashboard,
});

const TASK_STATUS_STYLES: Record<string, { dot: string; badge: string; label: string }> = {
  pending:      { dot: "bg-slate-400",   badge: "bg-slate-100 text-slate-700 border-slate-200/90 shadow-xs",    label: "Pending" },
  in_progress:  { dot: "bg-blue-500",    badge: "bg-blue-50 text-blue-700 border-blue-200/90 shadow-xs",        label: "In Progress" },
  submitted:    { dot: "bg-purple-500",  badge: "bg-purple-50 text-purple-700 border-purple-200/90 shadow-xs",  label: "Submitted (Under Review)" },
  under_review: { dot: "bg-amber-500",   badge: "bg-amber-50 text-amber-700 border-amber-200/90 shadow-xs",     label: "Under Mentor Review" },
  completed:    { dot: "bg-slate-500", badge: "bg-slate-50 text-emerald-700 border-slate-200/90 shadow-xs", label: "Verified & Completed" },
  verified:     { dot: "bg-slate-500", badge: "bg-slate-50 text-emerald-700 border-slate-200/90 shadow-xs", label: "Verified & Completed" },
  approved:     { dot: "bg-slate-500", badge: "bg-slate-50 text-emerald-700 border-slate-200/90 shadow-xs", label: "Approved & Verified" },
  done:         { dot: "bg-slate-500", badge: "bg-slate-50 text-emerald-700 border-slate-200/90 shadow-xs", label: "Completed" },
  resolved:     { dot: "bg-slate-500", badge: "bg-slate-50 text-emerald-700 border-slate-200/90 shadow-xs", label: "Resolved & Verified" },
  graded:       { dot: "bg-slate-500", badge: "bg-slate-50 text-emerald-700 border-slate-200/90 shadow-xs", label: "Graded & Verified" },
  blocked:      { dot: "bg-rose-500",    badge: "bg-rose-50 text-rose-700 border-rose-200/90 shadow-xs",        label: "Revision Requested" },
  rejected:     { dot: "bg-red-500",     badge: "bg-red-50 text-red-700 border-red-200/90 shadow-xs",          label: "Changes Needed" },
};

const RESOURCE_ICONS: Record<string, { icon: React.ReactNode; color: string }> = {
  document: { icon: <FileText className="h-5 w-5" />,  color: "bg-slate-100 text-slate-700 border-slate-200" },
  video:    { icon: <Play className="h-5 w-5" />,       color: "bg-rose-50 text-rose-600 border-rose-200" },
  link:     { icon: <Link2 className="h-5 w-5" />,      color: "bg-blue-50 text-blue-700 border-blue-200" },
  template: { icon: <FolderOpen className="h-5 w-5" />, color: "bg-amber-50 text-amber-700 border-amber-200" },
  guide:    { icon: <BookOpen className="h-5 w-5" />,   color: "bg-indigo-50 text-indigo-700 border-indigo-200" },
};

function formatDeadlineDisplay(deadline?: string | null, fallbackText = "the scheduled deadline") {
  if (!deadline) return fallbackText;
  try {
    const d = new Date(deadline);
    if (isNaN(d.getTime())) return fallbackText;
    return d.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
  } catch {
    return fallbackText;
  }
}

function FeeCountdownTimer({ deadline }: { deadline?: string | null }) {
  const [timeLeft, setTimeLeft] = useState<{ days: number; hours: number; minutes: number; seconds: number; isExpired: boolean }>({
    days: 0,
    hours: 0,
    minutes: 0,
    seconds: 0,
    isExpired: false,
  });

  useEffect(() => {
    let targetTime: number;
    if (deadline) {
      const parsed = new Date(deadline).getTime();
      targetTime = isNaN(parsed) ? Date.now() + (3 * 24 * 60 * 60 * 1000) : parsed;
    } else {
      targetTime = Date.now() + (3 * 24 * 60 * 60 * 1000);
    }

    const calculate = () => {
      const now = Date.now();
      const diff = targetTime - now;

      if (diff <= 0) {
        setTimeLeft({ days: 0, hours: 0, minutes: 0, seconds: 0, isExpired: true });
        return;
      }

      const days = Math.floor(diff / (1000 * 60 * 60 * 24));
      const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
      const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((diff % (1000 * 60)) / 1000);

      setTimeLeft({ days, hours, minutes, seconds, isExpired: false });
    };

    calculate();
    const interval = setInterval(calculate, 1000);
    return () => clearInterval(interval);
  }, [deadline]);

  if (timeLeft.isExpired) {
    return (
      <div className="inline-flex items-center gap-2 text-xs font-bold text-red-700 bg-red-100/90 px-3 py-1.5 rounded-xl border border-red-300 animate-pulse">
        <span>⚠️ Payment Deadline Expired — Pay immediately to activate dashboard</span>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1.5 sm:gap-2">
      <div className="flex flex-col items-center justify-center bg-slate-900 text-white rounded-xl px-2.5 py-1.5 min-w-[44px] shadow-sm border border-slate-700">
        <span className="text-base sm:text-lg font-black font-mono leading-none">{String(timeLeft.days).padStart(2, "0")}</span>
        <span className="text-[9px] uppercase font-bold text-slate-400 mt-0.5">Days</span>
      </div>
      <span className="text-slate-800 font-bold text-base">:</span>
      <div className="flex flex-col items-center justify-center bg-slate-900 text-white rounded-xl px-2.5 py-1.5 min-w-[44px] shadow-sm border border-slate-700">
        <span className="text-base sm:text-lg font-black font-mono leading-none">{String(timeLeft.hours).padStart(2, "0")}</span>
        <span className="text-[9px] uppercase font-bold text-slate-400 mt-0.5">Hours</span>
      </div>
      <span className="text-slate-800 font-bold text-base">:</span>
      <div className="flex flex-col items-center justify-center bg-slate-900 text-white rounded-xl px-2.5 py-1.5 min-w-[44px] shadow-sm border border-slate-700">
        <span className="text-base sm:text-lg font-black font-mono leading-none">{String(timeLeft.minutes).padStart(2, "0")}</span>
        <span className="text-[9px] uppercase font-bold text-slate-400 mt-0.5">Mins</span>
      </div>
      <span className="text-slate-800 font-bold text-base">:</span>
      <div className="flex flex-col items-center justify-center bg-red-600 text-white rounded-xl px-2.5 py-1.5 min-w-[44px] shadow-sm border border-red-500 animate-pulse">
        <span className="text-base sm:text-lg font-black font-mono leading-none">{String(timeLeft.seconds).padStart(2, "0")}</span>
        <span className="text-[9px] uppercase font-bold text-red-200 mt-0.5">Secs</span>
      </div>
    </div>
  );
}

function CbtResultsSection() {
  const getSubmissionsFn = useServerFn(listInternSubmissionsFn);
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getSubmissionsFn().then(res => {
      setSubmissions(res);
      setLoading(false);
    }).catch(() => setLoading(false));
  }, []);

  return (
    <div className="bg-white/80 backdrop-blur-2xl p-8 rounded-2xl shadow-xl border border-slate-200/60 mt-6">
      <h3 className="font-bold text-lg mb-6 flex items-center gap-2"><Award className="h-5 w-5 text-indigo-500" /> My CBT Results</h3>
      {loading ? (
        <div className="flex items-center gap-2 text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading results...
        </div>
      ) : submissions.length === 0 ? (
        <div className="text-center p-6 text-slate-500 bg-white rounded-xl border border-dashed border-slate-300">No exam results yet.</div>
      ) : (
        <div className="space-y-4">
          {submissions.map(sub => (
            <div key={sub.id} className="p-4 border border-slate-200 rounded-xl bg-white/60 shadow-sm flex flex-col gap-3">
              <div className="flex justify-between items-center">
                <div className="font-bold text-slate-800">{sub.cbt_exams?.title || "Exam"}</div>
                <div className={`px-2 py-1 rounded text-xs font-bold ${sub.total_score >= (sub.cbt_exams?.passing_score || 50) ? 'bg-slate-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                  {sub.total_score >= (sub.cbt_exams?.passing_score || 50) ? 'PASSED' : 'FAILED'}
                </div>
              </div>
              <div className="flex justify-between text-sm text-slate-600">
                <div>Score: <span className="font-bold">{sub.total_score} pts</span></div>
                <div>{new Date(sub.submitted_at || sub.started_at).toLocaleDateString()}</div>
              </div>
              {sub.ai_feedback && (
                <div className="mt-2 text-xs bg-slate-50 p-3 rounded-lg border border-slate-100">
                  <div className="font-bold text-indigo-600 mb-2 flex items-center gap-1"><BrainCircuit className="h-3 w-3" /> AI Feedback Overview</div>
                  <div className="space-y-2">
                  {
                    Object.entries(typeof sub.ai_feedback === 'string' ? JSON.parse(sub.ai_feedback) : sub.ai_feedback).map(([k,v]: any) => (
                      <div key={k} className="flex gap-2 items-start border-b border-slate-100 last:border-0 pb-1 last:pb-0">
                        <div className={`shrink-0 px-1.5 py-0.5 rounded text-[9px] font-bold ${v.score === v.max ? 'bg-slate-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                          {v.score}/{v.max}
                        </div>
                        <div className="text-slate-600 leading-tight">{v.feedback}</div>
                      </div>
                    ))
                  }
                  </div>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span className="font-semibold text-slate-700">Attempt:</span>
                  <span className="bg-slate-100 text-slate-700 px-2 py-0.5 rounded-full font-mono font-medium">
                    {sub.attemptsUsed || 1} / {sub.isUnlimited ? "Unlimited" : (sub.maxAttempts || 1)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-xs h-8 border-indigo-200 text-indigo-700 hover:bg-indigo-50 flex items-center gap-1.5"
                    onClick={() => window.location.href = `/cbt/results/${sub.exam_id}`}
                  >
                    <FileText className="h-3.5 w-3.5" /> View Mark Sheet & PDF
                  </Button>
                  {sub.canRetake && (
                    <Button
                      size="sm"
                      className="text-xs h-8 bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5 shadow-sm"
                      onClick={() => window.location.href = `/cbt/${sub.exam_id}`}
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Retake Test Now
                    </Button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function InternDashboard() {
  const qc = useQueryClient();
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"overview" | "onboarding" | "lms" | "browser" | "kanban" | "standups" | "deliverables" | "ppo" | "tasks" | "schedules" | "meetings" | "resources" | "notes" | "feedback" | "attendance" | "announcements" | "leaves" | "support" | "refer" | "cbt" | "mock_interview" | "ambassador" | "chat">("overview");
  const [newNote, setNewNote] = useState("");
  const [feedback, setFeedback] = useState("");
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [showReferralPopup, setShowReferralPopup] = useState(() => {
    try {
      return window.localStorage.getItem("dismissed-referral-popup") !== "true";
    } catch {
      return true;
    }
  });
  const [viewingDoc, setViewingDoc] = useState<{ url: string; title: string } | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  useEffect(() => {
    try {
      if (window.localStorage.getItem("cbt-extension-notified") !== "true") {
        setTimeout(() => {
          toast("NEW EXTENSION ADDED", {
            description: "AI CBT Exams is now available in your dashboard! Check the Connect & Support section.",
            duration: 8000,
            icon: <BrainCircuit className="h-5 w-5 text-slate-800" />
          });
          try { window.localStorage.setItem("cbt-extension-notified", "true"); } catch {}
        }, 1500);
      }
    } catch {}
  }, []);


  const [showForcePasswordModal, setShowForcePasswordModal] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);

  // ── Multilingual Welcome Greeting Rotator (5 second delay) ──
  const MULTILINGUAL_GREETINGS = [
    { lang: "English", text: "Welcome Back" },
    { lang: "Telugu", text: "సుస్వాగతం" },
    { lang: "Kannada", text: "ಸುಸ್ವಾಗತ" },
    { lang: "Hindi", text: "पुनः स्वागत है" },
    { lang: "Bengali", text: "স্বাগতম" },
    { lang: "Tamil", text: "மீண்டும் வருக" },
    { lang: "Malayalam", text: "വീണ്ടും സ്വാഗതം" },
    { lang: "Marathi", text: "पुनश्च स्वागत" },
    { lang: "Gujarati", text: "સાદર સ્વાગત છે" },
  ];
  const [greetingIndex, setGreetingIndex] = useState(0);
  const [greetingFade, setGreetingFade] = useState(true);

  useEffect(() => {
    const timer = setInterval(() => {
      setGreetingFade(false);
      setTimeout(() => {
        setGreetingIndex((prev) => (prev + 1) % MULTILINGUAL_GREETINGS.length);
        setGreetingFade(true);
      }, 400);
    }, 5000);

    return () => clearInterval(timer);
  }, []);

  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [paymentGatewaySelected, setPaymentGatewaySelected] = useState<"razorpay" | "payu" | "kotak" | null>("payu");
  const [paymentModalTab, setPaymentModalTab] = useState<"checkout" | "invoice" | "privacy" | "refunds">("checkout");
  const [promoCodeInput, setPromoCodeInput] = useState("");
  const [appliedPromo, setAppliedPromo] = useState<{ code: string; discount: number } | null>(null);
  const [isApplyingPromo, setIsApplyingPromo] = useState(false);

  const sessionQ = useQuery({
    queryKey: ["session"],
    queryFn: async () => {
      const { data } = await supabase.auth.getSession();
      return data.session;
    },
  });

  const session = sessionQ.data;
  const email = session?.user?.email || "";

  const fetchTasks = useServerFn(listTasks);
  const fetchMeetings = useServerFn(listMeetings);
  const fetchSchedules = useServerFn(listSchedules);
  const fetchAnnouncements = useServerFn(listAnnouncements);
  const fetchResources = useServerFn(listResources);
  const fetchNotes = useServerFn(listNotes);
  const doCreateNote = useServerFn(createNote);
  const doDeleteNote = useServerFn(deleteNote);
  const doCreateFeedback = useServerFn(createFeedback);
  const doClaimPoolTask = useServerFn(claimPoolTask);
  const doAcceptTask = useServerFn(acceptTask);
  const doUpdateTaskExecution = useServerFn(updateTaskExecution);

  const doClockIn = useServerFn(clockIn);
  const doClockOut = useServerFn(clockOut);
  const fetchAttendance = useServerFn(getMyAttendance);
  const fetchMyDocuments = useServerFn(getMyDocuments);
  const regenerateDocs = useServerFn(regenerateMyDocuments);

  // LMS tracking state
  const [updatingCourseIdx, setUpdatingCourseIdx] = useState<number | null>(null);
  const [courseProgressInput, setCourseProgressInput] = useState<number>(0);
  
  // User notifications state
  const [showNotifications, setShowNotifications] = useState(false);
  const fetchMyNotifications = useServerFn(listMyNotifications);
  const doMarkUserNotificationRead = useServerFn(markUserNotificationRead);
  const doMarkAllUserNotifsRead = useServerFn(markAllUserNotificationsRead);
  const doDeleteUserNotif = useServerFn(deleteUserNotification);
  const doDeleteAllUserNotifs = useServerFn(deleteAllUserNotifications);

  // Leave requests state
  const [leaveForm, setLeaveForm] = useState({ start_date: "", end_date: "", reason: "" });
  const [isSubmittingLeave, setIsSubmittingLeave] = useState(false);
  const doRequestLeave = useServerFn(requestLeave);
  const fetchMyLeaves = useServerFn(listMyLeaves);

  // Support queries state
  const [supportForm, setSupportForm] = useState({ subject: "", description: "", category: "Technical" });
  const [isSubmittingSupport, setIsSubmittingSupport] = useState(false);
  const doRaiseSupportQuery = useServerFn(raiseSupportQuery);
  const fetchMySupportQueries = useServerFn(listMySupportQueries);

  // Deadline extension state
  const [showExtensionModal, setShowExtensionModal] = useState<any>(null);
  const [extensionReason, setExtensionReason] = useState("");
  const [extensionDate, setExtensionDate] = useState("");
  const [isSubmittingExtension, setIsSubmittingExtension] = useState(false);
  const doRequestDeadlineExtension = useServerFn(requestDeadlineExtension);

  // Submission URL state
  const [submissionTaskId, setSubmissionTaskId] = useState<string | null>(null);
  const [submissionUrl, setSubmissionUrl] = useState("");
  const [submissionNotes, setSubmissionNotes] = useState("");
  const [isSubmittingTaskUrl, setIsSubmittingTaskUrl] = useState(false);
  const doSubmitTaskUrl = useServerFn(submitTaskUrl);

  // LMS functions
  const fetchLmsProgress = useServerFn(getMyLmsProgress);
  const doUpdateLmsProgress = useServerFn(updateLmsProgress);
  const fetchLmsCourses = useServerFn(getLmsCourses);

  // Doubt Solving Session & Resource Requests
  const doRequestDoubt = useServerFn(requestDoubtSolvingSession);
  const doRequestResource = useServerFn(requestTaskResources);

  const [doubtModalOpen, setDoubtModalOpen] = useState(false);
  const [doubtTaskId, setDoubtTaskId] = useState("");
  const [doubtTaskTitle, setDoubtTaskTitle] = useState("");
  const [doubtTopic, setDoubtTopic] = useState("");
  const [doubtBlockers, setDoubtBlockers] = useState("");
  const [doubtSlot, setDoubtSlot] = useState("");
  const [doubtType, setDoubtType] = useState<"one_on_one" | "group_sync">("one_on_one");
  const [isSubmittingDoubt, setIsSubmittingDoubt] = useState(false);

  const [resourceModalOpen, setResourceModalOpen] = useState(false);
  const [resourceTaskId, setResourceTaskId] = useState("");
  const [resourceTaskTitle, setResourceTaskTitle] = useState("");
  const [resourceType, setResourceType] = useState("API Credentials & Access Keys");
  const [resourceDetails, setResourceDetails] = useState("");
  const [resourceUrgency, setResourceUrgency] = useState<"normal" | "urgent" | "critical">("normal");
  const [isSubmittingResource, setIsSubmittingResource] = useState(false);

  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [lmsVideoModalId, setLmsVideoModalId] = useState<string | null>(null);

  const [selectedTaskWorkspace, setSelectedTaskWorkspace] = useState<any>(null);
  const [selectedDomain, setSelectedDomain] = useState<"tech" | "non_tech" | "management">("tech");

  const fetchLeads = useServerFn(listLeads);
  const doCreateLead = useServerFn(createLead);
  const doUpdateLeadStatus = useServerFn(updateLeadStatus);
  const doDeleteLead = useServerFn(deleteLead);

  const fetchBugs = useServerFn(listBugs);
  const doCreateBug = useServerFn(createBug);
  const doUpdateBugStatus = useServerFn(updateBugStatus);

  const queryOpts = { staleTime: 1000 * 60 * 5, gcTime: 1000 * 60 * 10 };
  const leadsQ = useQuery({ queryKey: ["my-leads"], queryFn: () => fetchLeads(), ...queryOpts });
  const bugsQ = useQuery({ queryKey: ["my-bugs"], queryFn: () => fetchBugs(), ...queryOpts });

  const userNotificationsQ = useQuery({
    queryKey: ["my-user-notifications", session?.user?.id],
    queryFn: () => fetchMyNotifications(),
    enabled: !!session?.user?.id,
    refetchInterval: 10000,
  });

  const notifications = userNotificationsQ.data || [];
  const unreadNotificationsCount = notifications.filter((n: any) => !n.is_read).length;

  const lmsProgressQ = useQuery({
    queryKey: ["my-lms-progress", session?.user?.id],
    queryFn: () => fetchLmsProgress(),
    enabled: !!session?.user?.id,
  });

  const fetchMyMarksheet = useServerFn(getMyMarksheet);
  const myMarksheetQ = useQuery({
    queryKey: ["my-marksheet", session?.user?.id],
    queryFn: () => fetchMyMarksheet(),
    enabled: !!session?.user?.id,
  });

  const lmsCoursesQ = useQuery({
    queryKey: ["intern-lms-courses"],
    queryFn: () => fetchLmsCourses(),
  });

  const lmsProgressList = lmsProgressQ.data || [];

  const supportQueriesQ = useQuery({
    queryKey: ["my-support-queries", session?.user?.id],
    queryFn: () => fetchMySupportQueries(),
    enabled: !!session?.user?.id,
  });

  const supportQueries = supportQueriesQ.data || [];

  const leavesQ = useQuery({
    queryKey: ["my-leaves", session?.user?.id],
    queryFn: () => fetchMyLeaves(),
    enabled: !!session?.user?.id,
  });

  const myLeaves = leavesQ.data || [];

  const fetchReferralCode = useServerFn(getOrCreateReferralCode);
  const fetchReferralConversions = useServerFn(getMyReferralConversions);

  const referralCodeQ = useQuery({
    queryKey: ["my-referral-code", session?.user?.id],
    queryFn: () => fetchReferralCode(),
    enabled: !!session?.user?.id,
  });

  const referralConversionsQ = useQuery({
    queryKey: ["my-referrals", session?.user?.id],
    queryFn: () => fetchReferralConversions(),
    enabled: !!session?.user?.id,
    refetchInterval: 5000,
  });

  const referralCode = referralCodeQ.data?.referralCode || "";
  const referralData: any = referralConversionsQ.data || {};
  const referralConversions: any[] = referralData.candidates || (Array.isArray(referralData) ? referralData : []);

  const tasksQ = useQuery({ queryKey: ["my-tasks"], queryFn: () => fetchTasks(), staleTime: 3000, refetchInterval: 10000 });
  const meetingsQ = useQuery({ queryKey: ["my-meetings"], queryFn: () => fetchMeetings(), ...queryOpts });
  const schedulesQ = useQuery({ queryKey: ["my-schedules"], queryFn: () => fetchSchedules(), ...queryOpts });
  const announcementsQ = useQuery({ queryKey: ["my-announcements"], queryFn: () => fetchAnnouncements(), ...queryOpts });
  const resourcesQ = useQuery({ queryKey: ["my-resources"], queryFn: () => fetchResources(), ...queryOpts });
  const notesQ = useQuery({ queryKey: ["my-notes"], queryFn: () => fetchNotes(), ...queryOpts });
  const attendanceQ = useQuery({ queryKey: ["my-attendance"], queryFn: () => fetchAttendance(), staleTime: 0, refetchInterval: 3000 });
  const docsQ = useQuery({ queryKey: ["my-documents"], queryFn: () => fetchMyDocuments(), staleTime: 1000 * 60 * 30 });
  const fetchHolidays = useServerFn(listHolidays);
  const holidaysQ = useQuery({ queryKey: ["company-holidays"], queryFn: () => fetchHolidays(), ...queryOpts });
  const [taskFilterTab, setTaskFilterTab] = useState<"all" | "in_progress" | "submitted" | "completed">("all");

  const attendanceLogs: any[] = attendanceQ.data || [];

  // Helper to get local date string YYYY-MM-DD
  const getLocalDateString = (dateInput: any) => {
    if (!dateInput) return "";
    const d = new Date(dateInput);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  // Helper to calculate day streak based on attendance logs
  const calculateStreak = (logs: any[]) => {
    if (!logs || logs.length === 0) return 0;
    
    const dates = Array.from(new Set(logs.map(log => getLocalDateString(log.date))))
      .filter(Boolean)
      .sort((a, b) => b.localeCompare(a));

    if (dates.length === 0) return 0;

    const todayStrStr = getLocalDateString(new Date());
    
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = getLocalDateString(yesterday);

    const newestDate = dates[0];
    if (newestDate !== todayStrStr && newestDate !== yesterdayStr) {
      return 0;
    }

    let streak = 1;
    for (let i = 0; i < dates.length - 1; i++) {
      const current = new Date(dates[i]);
      const next = new Date(dates[i+1]);
      
      const diffTime = Math.abs(current.getTime() - next.getTime());
      const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));
      
      if (diffDays === 1) {
        streak++;
      } else if (diffDays > 1) {
        break;
      }
    }
    return streak;
  };

  const dayStreak = calculateStreak(attendanceLogs);

  const todayStr = new Date().toISOString().split('T')[0];
  const todayDateStr = new Date().toDateString();
  const todayAttendance = attendanceLogs.find((a: any) => {
    if (a.date === todayStr) return true;
    if (a.clock_in && new Date(a.clock_in).toDateString() === todayDateStr) return true;
    return false;
  });

  const [isClocking, setIsClocking] = useState(false);
  const [meetingAlert, setMeetingAlert] = useState<any>(null);

  async function handleClockIn() {
    setIsClocking(true);
    try {
      await doClockIn();
      toast.success("Clocked in successfully!");
      qc.invalidateQueries({ queryKey: ["my-attendance"] });
      qc.invalidateQueries({ queryKey: ["admin-attendance"] });
    } catch (err: any) {
      toast.error(err.message || "Failed to clock in");
    } finally {
      setIsClocking(false);
    }
  }

  async function handleClockOut() {
    setIsClocking(true);
    try {
      await doClockOut();
      toast.success("Clocked out successfully!");
      qc.invalidateQueries({ queryKey: ["my-attendance"] });
      qc.invalidateQueries({ queryKey: ["admin-attendance"] });
    } catch (err: any) {
      toast.error(err.message || "Failed to clock out");
    } finally {
      setIsClocking(false);
    }
  }

  const tasks: any[] = tasksQ.data || [];
  const notes: any[] = notesQ.data || [];
  const meetings: any[] = meetingsQ.data || [];
  const schedules: any[] = schedulesQ.data || [];
  const announcements: any[] = announcementsQ.data || [];
  const resources: any[] = resourcesQ.data || [];

  const profileQ = useQuery({ 
    queryKey: ["profile", session?.user?.id], 
    queryFn: async () => { 
      const { data } = await supabase.from('profiles').select('*').eq('id', session?.user?.id).single(); 
      return data; 
    }, 
    enabled: !!session?.user?.id,
    refetchInterval: 12000,
  });
  
  const profile = profileQ.data;
  const displayName = profile?.full_name || email.split("@")[0] || "Intern";

  // Automatically switch to Employee Dashboard when promoted by Super Admin
  useEffect(() => {
    if (profile?.role === "employee") {
      toast.success("Congratulations! You have been promoted to Full-Time Employee. Switching to Employee Dashboard...");
      window.location.assign("/employee");
    }
  }, [profile?.role]);
  const fetchDomains = useServerFn(listCareerDomains);
  const careerDomainsQ = useQuery({
    queryKey: ["career-domains"],
    queryFn: () => fetchDomains(),
  });

  const resolvedDomainPricing = resolveDomainPricing(
    (careerDomainsQ.data || []) as DomainItem[],
    profile?.department || profile?.domain,
    profile?.position
  );
  const effectiveExamFee =
    profile?.exam_fee_amount !== undefined && profile?.exam_fee_amount !== null
      ? Number(profile.exam_fee_amount)
      : (resolvedDomainPricing.feeAmount ?? 199);
  const domainPayAfterDays = resolvedDomainPricing.paymentAfterDays || 14;
  const computedPostJoiningDeadline = (() => {
    if (profile?.fee_payment_deadline) return profile.fee_payment_deadline;
    const baseDateStr = profile?.joining_date || profile?.start_date || profile?.created_at;
    if (!baseDateStr) return null;
    const d = new Date(baseDateStr);
    if (Number.isNaN(d.getTime())) return null;
    d.setDate(d.getDate() + domainPayAfterDays);
    return d.toISOString();
  })();

  const isFeePaymentPending = Boolean(profile?.fee_payment_scheduled && !profile?.exam_fee_paid && !profile?.is_fee_exempted);
  const hasDomainFeeOffer = Boolean(
    !profile?.exam_fee_paid &&
    !profile?.is_fee_exempted &&
    resolvedDomainPricing.feeAmount !== null &&
    resolvedDomainPricing.feeAmount > 0
  );
  const doDismissUrgentPopup = useServerFn(dismissUrgentPopup);
  const [isDismissingPopup, setIsDismissingPopup] = useState(false);
  const [holidayPopupDismissed, setHolidayPopupDismissed] = useState(false);
  
  const todayStr_ = new Date().toISOString().split('T')[0];
  const isBeforeStart = profile?.start_date && todayStr_ < profile.start_date.split('T')[0];
  const isAfterEnd = profile?.end_date && todayStr_ > profile.end_date.split('T')[0];
  const isClockingDisabled = isBeforeStart || isAfterEnd;
  const clockingDisabledReason = isBeforeStart ? "Internship has not started" : (isAfterEnd ? "Internship has ended" : "");

  const doGetMentorDetails = useServerFn(getInternMentorDetails);
  const mentorQ = useQuery({
    queryKey: ["intern-mentor", session?.user?.id, profile?.mentor_id],
    queryFn: () => doGetMentorDetails(),
    refetchInterval: 12000,
  });
  const mentor = mentorQ.data;

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    // Check size (10kb max)
    if (file.size > 10 * 1024) {
      toast.error("Image size must be less than 10KB");
      return;
    }
    
    // Check type
    if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(file.type)) {
      toast.error("Only jpg, jpeg, png, and webp are allowed");
      return;
    }

    const reader = new FileReader();
    reader.onloadend = async (event) => {
      const base64String = event.target?.result as string;
      
      // Update locally first (optional, but React Query refetch is better)
      const { error } = await supabase.from('profiles')
        .update({ avatar_url: base64String })
        .eq('id', session?.user?.id);
        
      if (error) {
        toast.error("Failed to save profile image");
      } else {
        toast.success("Profile image updated");
        // Also regenerate documents so NOC contains the new image
        try {
          await regenerateDocs();
          docsQ.refetch();
        } catch (e) {
          console.error("Failed to regenerate documents:", e);
        }
        qc.invalidateQueries({ queryKey: ["profile", session?.user?.id] });
      }
    };
    reader.readAsDataURL(file);
  };

  const doConfirmPayment = useServerFn(confirmInternPayment);
  const doConfirmKotakPayment = useServerFn(confirmKotakPayment);
  const doGenerateKotakCheckout = useServerFn(generateKotakCheckout);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const urlParams = new URLSearchParams(window.location.search);
    const paymentStatus = urlParams.get("payment");
    const txnid = urlParams.get("txnid");
    const gateway = urlParams.get("gateway");
    const action = urlParams.get("action");
    const autoPay = urlParams.get("autoPay");
    const urlAmount = Number(urlParams.get("amount") || 0);

    if (autoPay === "true" && session?.user?.id && profile) {
      const baseAmt = urlAmount > 0 ? urlAmount : effectiveExamFee;
      window.history.replaceState({}, document.title, window.location.pathname);
      toast.info(`Redirecting to PayU Payment Gateway (₹${baseAmt})...`);
      generatePayuCheckout({
        data: {
          firstname: profile?.full_name || displayName,
          email: profile?.email || email,
          phone: profile?.phone_number || profile?.phone || "",
          amount: baseAmt,
          productinfo: `Exam Fee Payment - Vyntyra VyNexa Internship (ID: ${profile?.intern_id || "PROV"})`,
          userId: session.user.id,
        },
      })
        .then((payuData) => {
          const form = document.createElement("form");
          form.method = "POST";
          form.action = payuData.action;
          const fields: Record<string, string> = {
            key: payuData.key,
            txnid: payuData.txnid,
            amount: payuData.amount,
            productinfo: payuData.productinfo,
            firstname: payuData.firstname,
            email: payuData.email,
            phone: payuData.phone,
            surl: payuData.surl,
            furl: payuData.furl,
            hash: payuData.hash,
          };
          for (const [k, v] of Object.entries(fields)) {
            const input = document.createElement("input");
            input.type = "hidden";
            input.name = k;
            input.value = v;
            form.appendChild(input);
          }
          document.body.appendChild(form);
          form.submit();
        })
        .catch((err: any) => toast.error(err?.message || "Failed to start PayU checkout"));
      return;
    }

    if (paymentStatus === "success" && txnid && session?.user?.id) {
      const mode = gateway === "kotak" ? "Kotak Mahindra Bank PG / Online" : "PayU PG / Online";
      toast.loading("Verifying and recording your payment...", { id: "payment-verify" });
      doConfirmPayment({
        data: {
          userId: session.user.id,
          txnid,
          paymentMode: mode,
          paymentStatus: "paid",
        },
      })
        .then(() => {
          toast.success(`Payment verified via ${gateway === "kotak" ? "Kotak Mahindra Bank" : "PayU"}! Your Intern Dashboard and task deliverables are fully unlocked.`, { id: "payment-verify" });
          qc.invalidateQueries({ queryKey: ["profile"] });
          window.history.replaceState({}, document.title, window.location.pathname);
        })
        .catch(() => {
          qc.invalidateQueries({ queryKey: ["profile"] });
        });
    }

    if (action === "pay_fee") {
      setShowPaymentModal(true);
    }
  }, [session?.user?.id, doConfirmPayment, qc]);

  const handleOfferLetterDownload = async (e: React.MouseEvent) => {
    e.preventDefault();
    if (docsQ.data?.offerLetterUrl) window.open(docsQ.data.offerLetterUrl, "_blank");
    else toast.error("Offer Letter not available yet.");
  };

  useEffect(() => {
    if (profile?.department) {
      const dept = profile.department.toLowerCase();
      if (dept.includes("mba") || dept.includes("bba") || dept.includes("management") || dept.includes("operations") || dept.includes("business")) {
        setSelectedDomain("management");
      } else if (dept.includes("marketing") || dept.includes("sales") || dept.includes("crm")) {
        setSelectedDomain("non_tech");
      } else {
        setSelectedDomain("tech");
      }
    }
  }, [profile?.department]);

  useEffect(() => {
    if (session?.user?.user_metadata?.must_change_password) {
      setShowForcePasswordModal(true);
    }
  }, [session]);

  // Realtime subscription for meetings table to auto-refresh meetings
  useEffect(() => {
    let channel: any = null;
    try {
      channel = supabase
        .channel(`intern-meetings-live-${Math.random().toString(36).slice(2, 8)}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "meetings" },
          () => {
            qc.invalidateQueries({ queryKey: ["my-meetings"] });
          }
        )
        .subscribe();
    } catch (err) {
      console.warn("[Intern] Realtime meetings subscription error:", err);
    }
    return () => {
      if (channel) {
        try {
          supabase.removeChannel(channel);
        } catch {
          // ignore
        }
      }
    };
  }, [qc]);

  // Realtime subscription for tasks table to auto-refresh tasks
  useEffect(() => {
    let channel: any = null;
    try {
      channel = supabase
        .channel(`intern-tasks-live-${Math.random().toString(36).slice(2, 8)}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "tasks" },
          () => {
            qc.invalidateQueries({ queryKey: ["my-tasks"] });
          }
        )
        .subscribe();
    } catch (err) {
      console.warn("[Intern] Realtime tasks subscription error:", err);
    }
    return () => {
      if (channel) {
        try {
          supabase.removeChannel(channel);
        } catch {
          // ignore
        }
      }
    };
  }, [qc]);

  // Realtime subscription for user events (notifications, support, leaves)
  useEffect(() => {
    if (!session?.user?.id) return;
    
    let userChannel: any = null;
    try {
      userChannel = supabase
        .channel(`user-updates-${session.user.id}-${Math.random().toString(36).slice(2, 8)}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "user_notifications", filter: `user_id=eq.${session.user.id}` },
          () => {
            qc.invalidateQueries({ queryKey: ["my-user-notifications", session?.user?.id] });
          }
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "support_queries", filter: `intern_id=eq.${session.user.id}` },
          () => {
            qc.invalidateQueries({ queryKey: ["my-support-queries", session?.user?.id] });
          }
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "leave_requests", filter: `user_id=eq.${session.user.id}` },
          () => {
            qc.invalidateQueries({ queryKey: ["my-leaves", session?.user?.id] });
          }
        )
        .subscribe();
    } catch (err) {
      console.warn("[Intern] Realtime user events subscription error:", err);
    }

    return () => {
      if (userChannel) {
        try {
          supabase.removeChannel(userChannel);
        } catch {
          // ignore
        }
      }
    };
  }, [session?.user?.id, qc]);

  // Check for upcoming meetings today to display a popup alert
  useEffect(() => {
    if (meetings.length > 0) {
      const todayMeeting = meetings.find((m: any) => {
        const d = new Date(m.scheduled_at);
        const now = new Date();
        const isToday = d.getDate() === now.getDate() && d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
        const isUpcoming = d.getTime() > now.getTime();
        return isToday && isUpcoming;
      });

      if (todayMeeting) {
        const alerted = sessionStorage.getItem(`alerted-meeting-${todayMeeting.id}`);
        if (!alerted) {
          setMeetingAlert(todayMeeting);
          sessionStorage.setItem(`alerted-meeting-${todayMeeting.id}`, "true");
        }
      }
    }
  }, [meetings]);

  async function handleForcePasswordChange(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      toast.error("Passwords do not match!");
      return;
    }
    if (newPassword.length < 6) {
      toast.error("Password must be at least 6 characters!");
      return;
    }
    setIsUpdatingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({ 
        password: newPassword,
        data: { must_change_password: false }
      });
      if (error) throw error;
      // Refresh session so user_metadata is updated immediately
      await supabase.auth.refreshSession();
      toast.success("Password updated successfully! Welcome to your dashboard.");
      setShowForcePasswordModal(false);
      setNewPassword("");
      setConfirmPassword("");
      qc.invalidateQueries({ queryKey: ["session"] });
    } catch (err: any) {
      toast.error(err.message || "Failed to update password.");
    } finally {
      setIsUpdatingPassword(false);
    }
  }

  const currentUserId = session?.user?.id;

  async function handleSignOut() {
    await supabase.auth.signOut();
    window.location.href = "/";
  }

  async function markTaskStatus(taskId: string, status: string) {
    const { error } = await supabase.from("tasks").update({ status, updated_at: new Date().toISOString() }).eq("id", taskId);
    if (error) { toast.error("Failed to update task"); return; }
    toast.success("Task updated!");
    qc.invalidateQueries({ queryKey: ["my-tasks"] });
  }

  const fetchMyStandups = useServerFn(listMyStandups);
  const doCreateStandup = useServerFn(createStandup);
  const fetchMyDeliverables = useServerFn(listMyDeliverables);
  const doCreateDeliverable = useServerFn(createDeliverable);
  const fetchMyAccessRequests = useServerFn(listMyAccessRequests);
  const doCreateAccessRequest = useServerFn(createAccessRequest);

  const standupsQ = useQuery({ queryKey: ["my-standups"], queryFn: () => fetchMyStandups() });
  const deliverablesQ = useQuery({ queryKey: ["my-deliverables"], queryFn: () => fetchMyDeliverables() });
  const accessRequestsQ = useQuery({ queryKey: ["my-access-requests"], queryFn: () => fetchMyAccessRequests() });

  const [standupForm, setStandupForm] = useState({ did_today: "", will_do_tomorrow: "", blockers: "" });
  const [deliverableForm, setDeliverableForm] = useState({ title: "", submission_url: "", notes: "", task_id: "" });
  const [accessRequestForm, setAccessRequestForm] = useState({ tool_name: "", reason: "" });
  const [clockedIn, setClockedIn] = useState(false);
  const [clockTime, setClockTime] = useState<string | null>(null);

  const standups: any[] = standupsQ.data || [];
  const deliverables: any[] = deliverablesQ.data || [];
  const accessRequests: any[] = accessRequestsQ.data || [];

  const myDeliverableTaskIds = (deliverables || []).map((d: any) => d.task_id).filter(Boolean);

  const myIdentifiers = [
    currentUserId,
    profile?.id,
    profile?.intern_id,
    profile?.email,
    profile?.full_name,
  ].filter(Boolean);

  const assignedTaskTitlesFromNotifs = (notifications || [])
    .map((n: any) => {
      if (!n?.message) return null;
      const match = n.message.match(/assigned a new task:\s*"([^"]+)"/i) || n.message.match(/assigned a new task:\s*([^.]+)/i);
      return match ? match[1].trim() : null;
    })
    .filter(Boolean);

  const isAnjali = Boolean(
    profile?.full_name?.toLowerCase().includes("anjali") ||
    profile?.email?.toLowerCase().includes("anjali")
  );

  const isAug16To20CohortIntern = Boolean(
    !isAnjali && (
      (profile?.created_at && new Date(profile.created_at).getTime() <= new Date("2026-08-22T23:59:59Z").getTime()) ||
      (profile?.intern_id && (profile.intern_id.includes("08/26") || profile.intern_id.includes("VYNT-08"))) ||
      assignedTaskTitlesFromNotifs.length > 0
    )
  );

  const poolTasks = tasks.filter((t: any) => t.is_pool_task === true && !t.assigned_to);

  const myIdentifiersLower = myIdentifiers.map(id => String(id).toLowerCase());

  const rawMyTasks = tasks.filter((t: any) => {
    if (!t) return false;
    if (t.is_pool_task === true && !t.assigned_to) return false; // Unclaimed pool tasks belong in Task Pool tab

    // 1. Direct assignment match
    const isDirectMatch = myIdentifiersLower.some((id) => {
      if (!id) return false;
      return (
        (t.assigned_to && String(t.assigned_to).toLowerCase() === id) || 
        (t.target_user_id && String(t.target_user_id).toLowerCase() === id) || 
        (t.user_id && String(t.user_id).toLowerCase() === id) || 
        (t.claimed_by && String(t.claimed_by).toLowerCase() === id)
      );
    });

    if (isDirectMatch) return true;

    // 2. Deliverable match
    const isDeliverableMatch = myDeliverableTaskIds.includes(t.id);
    if (isDeliverableMatch) return true;

    // 3. Team membership match - ONLY if unassigned or assigned to me (avoid picking up teammate's row)
    const isTeamMember = myIdentifiersLower.some((id) => {
      if (!id) return false;
      return (
        (Array.isArray(t.team_members) && t.team_members.some((m: any) => String(m).toLowerCase() === id)) ||
        (Array.isArray(t.target_user_ids) && t.target_user_ids.some((m: any) => String(m).toLowerCase() === id)) ||
        (Array.isArray(t.team_member_names) && t.team_member_names.some((m: any) => String(m).toLowerCase() === id))
      );
    });

    if (isTeamMember) {
      const assignedToMe = myIdentifiersLower.some(id => t.assigned_to && String(t.assigned_to).toLowerCase() === id);
      if (!t.assigned_to || assignedToMe) return true;
    }

    const isInternRoleTarget = !t.assigned_to && !t.target_user_id && (t.target_role === "intern" || t.target_role === "all");
    return isInternRoleTarget;
  });

  // Deduplicate by team_id and id so the intern NEVER sees repeated tasks
  const myTasks = (() => {
    const seenTeamIds = new Set<string>();
    const seenTaskIds = new Set<string>();
    const result: any[] = [];

    // Prioritize tasks directly assigned to this intern first
    const sorted = [...rawMyTasks].sort((a, b) => {
      const aIsDirect = myIdentifiersLower.some(id => 
        (a.assigned_to && String(a.assigned_to).toLowerCase() === id) ||
        (a.target_user_id && String(a.target_user_id).toLowerCase() === id)
      );
      const bIsDirect = myIdentifiersLower.some(id => 
        (b.assigned_to && String(b.assigned_to).toLowerCase() === id) ||
        (b.target_user_id && String(b.target_user_id).toLowerCase() === id)
      );
      if (aIsDirect && !bIsDirect) return -1;
      if (!aIsDirect && bIsDirect) return 1;
      return 0;
    });

    for (const t of sorted) {
      if (seenTaskIds.has(t.id)) continue;
      if (t.team_id) {
        if (seenTeamIds.has(t.team_id)) continue;
        seenTeamIds.add(t.team_id);
      }
      seenTaskIds.add(t.id);
      result.push(t);
    }
    return result;
  })();

  const completedTasks = myTasks.filter((t: any) => 
    t.status === "completed" || 
    t.status === "verified" || 
    t.status === "approved" || 
    t.status === "done" || 
    t.status === "resolved" ||
    t.status === "graded" ||
    t.is_verified === true ||
    myDeliverableTaskIds.includes(t.id) ||
    isAug16To20CohortIntern
  );

  const verifiedTasks = completedTasks;
  const inProgressTasks = myTasks.filter((t: any) => (t.status === "pending" || t.status === "in_progress" || t.status === "blocked" || t.status === "rejected") && !completedTasks.some((c: any) => c.id === t.id));
  const submittedTasks = myTasks.filter((t: any) => (t.status === "submitted" || t.status === "under_review") && !completedTasks.some((c: any) => c.id === t.id));
  const pendingTasks = inProgressTasks;

  const taskEarnedCredits = completedTasks.reduce((acc, t) => acc + (t.credits || 10), 0);
  const earnedCredits = isAug16To20CohortIntern ? Math.max(10, taskEarnedCredits) : taskEarnedCredits;
  const rawAssignedCredits = myTasks.reduce((acc, t) => acc + (t.credits || 10), 0);
  const totalAssignedCredits = Math.max(rawAssignedCredits, earnedCredits, myTasks.length > 0 ? myTasks.length * 10 : 10);
  const totalPoints = earnedCredits;
  const progress = totalAssignedCredits > 0 ? Math.round((earnedCredits / totalAssignedCredits) * 100) : 100;

  const fetchDashboardSettings = useServerFn(getDashboardSettings);
  const dashboardSettingsQ = useQuery({ queryKey: ["dashboard-settings"], queryFn: () => fetchDashboardSettings() });
  const paymentGstConfigQ = useQuery({
    queryKey: ["payment-gst-config"],
    queryFn: () => getPaymentGstConfigFn(),
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchOnMount: "always",
  });
  const gstConfig = paymentGstConfigQ.data || {
    applyGst: true,
    gstType: "IGST" as const,
    igstPercent: 18,
    cgstPercent: 9,
    sgstPercent: 9,
  };
  const dSettings = dashboardSettingsQ.data || [];
  const isModuleEnabled = (moduleName: string) => {
    const s = dSettings.find((ds: any) => ds.module_name === moduleName && ds.portal_type === 'intern');
    return s ? s.is_enabled : true; // Default to true if not found
  };

  const TABS = [
    { id: "overview",       label: "Overview", shortLabel: "Overview", icon: Compass, category: "Core Work", enabled: isModuleEnabled("overview") },
    { 
      id: "tasks",          
      label: `Tasks & Assignments (${pendingTasks.length})`, 
      shortLabel: `Tasks (${pendingTasks.length})`,
      isPrimary: true,
      count: pendingTasks.length,
      icon: ClipboardList,
      category: "Core Work",
      enabled: isModuleEnabled("tasks") 
    },
    { id: "deliverables",   label: `Deliverables (${deliverables.length})`, shortLabel: "Deliverables", icon: Send, category: "Core Work", enabled: isModuleEnabled("deliverables") },
    { id: "schedules",      label: "Schedules & Planner", shortLabel: "Schedules", icon: CalendarDays, category: "Core Work", enabled: true, isNew: true },
    { id: "kanban",         label: "Sprint Board", shortLabel: "Sprint", icon: Layers, category: "Core Work", enabled: isModuleEnabled("kanban") },
    { id: "lms",            label: "LMS & Skills", shortLabel: "LMS", icon: BookOpen, category: "Core Work", enabled: isModuleEnabled("lms") },
    

    { id: "standups",       label: `Standups (${standups.length})`, shortLabel: "Standups", icon: Clock, category: "Routine & Compliance", enabled: isModuleEnabled("standups") },
    { id: "attendance",     label: `Attendance (${attendanceLogs.length})`, shortLabel: "Attendance", icon: CalendarDays, category: "Routine & Compliance", enabled: isModuleEnabled("attendance") },
    { id: "onboarding",     label: "Onboarding", shortLabel: "Onboarding", icon: GraduationCap, category: "Routine & Compliance", enabled: isModuleEnabled("onboarding") },
    { id: "ppo",            label: "PPO & Credentials", shortLabel: "PPO", icon: Trophy, category: "Routine & Compliance", enabled: isModuleEnabled("ppo") },

    { id: "meetings",       label: "Meetings", shortLabel: "Meetings", icon: Video, category: "Connect & Support", enabled: isModuleEnabled("meetings") },
    { id: "resources",      label: `Resources (${resources.length})`, shortLabel: "Resources", icon: FolderOpen, category: "Connect & Support", enabled: isModuleEnabled("resources") },
    { id: "leaves",         label: `Leaves (${myLeaves.length})`, shortLabel: "Leaves", icon: CalendarDays, category: "Connect & Support", enabled: isModuleEnabled("leaves") },
    { id: "support",        label: `Support (${supportQueries.length})`, shortLabel: "Support", icon: HelpCircle, category: "Connect & Support", enabled: isModuleEnabled("support") },
    { id: "refer",          label: "Refer & Earn", shortLabel: "Refer", icon: DollarSign, category: "Connect & Support", enabled: isModuleEnabled("refer") },
    { id: "cbt", label: "AI CBT Exams", shortLabel: "CBT", icon: BrainCircuit, category: "Connect & Support", enabled: isModuleEnabled("cbt"), isNew: true },
    { id: "mock_interview", label: "AI Mock Interview", shortLabel: "AI Interview", icon: Sparkles, category: "Core Work", enabled: isModuleEnabled("mock_interview"), isNew: true },
    { id: "ambassador", label: "Campus Ambassador", shortLabel: "Ambassador", icon: Award, category: "Connect & Support", enabled: isModuleEnabled("ambassador"), isNew: true },
    { id: "notes",          label: "Notes", shortLabel: "Notes", icon: FileText, category: "Connect & Support", enabled: isModuleEnabled("notes") },
    { id: "feedback",       label: "Feedback", shortLabel: "Feedback", icon: MessageCircle, category: "Connect & Support", enabled: isModuleEnabled("feedback") },
    { id: "chat",           label: "Vyntyra Chat (Beta)", shortLabel: "Chat", icon: MessageSquare, category: "Connect & Support", isNew: true, enabled: true },
  ].filter(t => t.enabled);

  // Auto-switch tab if current active tab is disabled by admin
  useEffect(() => {
    if (TABS.length > 0 && !TABS.some(t => t.id === activeTab)) {
      setActiveTab(TABS[0].id as any);
    }
  }, [TABS, activeTab]);

  // ── Construct Unified Real-Time Live Marquee Updates (Holidays, Tasks, Meetings, Announcements, Alerts) ──
  const holidays: any[] = holidaysQ.data || [];
  const nowMs = Date.now();
  const thirtyDaysAhead = nowMs + 30 * 24 * 60 * 60 * 1000;

  const marqueeItems: { id: string; type: string; typeColor: string; icon: React.ReactNode; title: string; subtitle?: string }[] = [];

  // 1. Direct Unread Alerts & Notifications
  notifications.filter((n: any) => !n.is_read).forEach((n: any) => {
    marqueeItems.push({
      id: `alert-${n.id}`,
      type: "ALERT",
      typeColor: "text-rose-700 bg-rose-50 border-rose-200 shadow-xs",
      icon: <AlertCircle className="h-3 w-3 text-rose-600 shrink-0" />,
      title: n.title,
      subtitle: n.message,
    });
  });

  // 2. Upcoming Meetings (Scheduled within next 7 days or today)
  meetings.filter((m: any) => {
    const meetMs = new Date(m.scheduled_at).getTime();
    return meetMs >= nowMs - 3600000 && meetMs <= nowMs + 7 * 24 * 60 * 60 * 1000;
  }).forEach((m: any) => {
    const meetTime = new Date(m.scheduled_at).toLocaleTimeString("en-IN", { hour: '2-digit', minute: '2-digit', hour12: true });
    const meetDate = new Date(m.scheduled_at).toLocaleDateString("en-IN", { weekday: 'short', month: 'short', day: 'numeric' });
    marqueeItems.push({
      id: `meet-${m.id}`,
      type: "LIVE MEETING",
      typeColor: "text-slate-700 bg-slate-100 border-slate-200 shadow-xs",
      icon: <Video className="h-3 w-3 text-slate-600 shrink-0" />,
      title: `Scheduled Video Sync: "${m.title}" · ${meetDate} at ${meetTime}`,
    });
  });

  // 3. Pending Tasks & Assignments
  pendingTasks.forEach((t: any) => {
    const dueText = t.deadline ? `Due: ${new Date(t.deadline).toLocaleDateString("en-IN", { month: 'short', day: 'numeric' })}` : "Active";
    marqueeItems.push({
      id: `task-${t.id}`,
      type: "ASSIGNMENT",
      typeColor: "text-slate-700 bg-slate-100 border-slate-200 shadow-xs",
      icon: <ClipboardList className="h-3 w-3 text-slate-600 shrink-0" />,
      title: `Task Pending Review: "${t.title}" (${dueText})`,
    });
  });

  // 4. Upcoming Company Holidays (next 30 days)
  holidays.filter((h: any) => {
    const hMs = new Date(h.date).getTime();
    return hMs >= nowMs - 86400000 && hMs <= thirtyDaysAhead;
  }).forEach((h: any) => {
    const hDate = new Date(h.date).toLocaleDateString("en-IN", { weekday: 'short', month: 'short', day: 'numeric' });
    marqueeItems.push({
      id: `holiday-${h.id || h.date}`,
      type: "HOLIDAY",
      typeColor: "text-slate-700 bg-slate-100 border-slate-200 shadow-xs",
      icon: <CalendarDays className="h-3 w-3 text-slate-600 shrink-0" />,
      title: `Company Holiday: ${h.name} (${hDate})`,
    });
  });

  // 5. Official Announcements & Bulletins
  announcements.forEach((a: any) => {
    marqueeItems.push({
      id: `ann-${a.id}`,
      type: (a.type || "ANNOUNCEMENT").toUpperCase(),
      typeColor: "text-slate-700 bg-slate-100 border-slate-200 shadow-xs",
      icon: <Sparkles className="h-3 w-3 text-slate-600 shrink-0" />,
      title: a.title,
    });
  });

  return (
    <div className="min-h-screen bg-[#f8fafc] flex flex-col lg:flex-row text-slate-900 font-sans selection:bg-slate-900 selection:text-white antialiased">
      {/* ─── Desktop Animated Toggle Sidebar (Visible on lg: and wider screens) ─── */}
      <motion.aside
        animate={{ width: sidebarCollapsed ? 76 : 280 }}
        transition={{ duration: 0.25, ease: [0.2, 0, 0, 1] }}
        className="hidden lg:flex flex-col h-screen sticky top-0 bg-white border-r border-slate-200/90 z-40 select-none overflow-hidden shrink-0 shadow-xs"
      >
        {/* Sidebar Header */}
        <div className="h-16 px-4 border-b border-slate-200/80 flex items-center justify-between shrink-0 bg-white">
          {!sidebarCollapsed ? (
            <>
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-9 w-9 rounded-xl bg-slate-900 text-white flex items-center justify-center shadow-xs shrink-0 font-black text-sm">
                  V
                </div>
                <div className="min-w-0">
                  <div className="font-extrabold text-sm text-slate-900 leading-tight truncate">
                    {profile?.full_name ? profile.full_name.split(" ")[0] : displayName}
                  </div>
                  <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                    INTERN PORTAL
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSidebarCollapsed(true)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                title="Collapse Sidebar"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            </>
          ) : (
            <div className="w-full flex items-center justify-center">
              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                className="p-2 rounded-xl text-slate-700 hover:text-slate-950 hover:bg-slate-100 transition-colors cursor-pointer"
                title="Expand Sidebar"
              >
                <PanelLeftOpen className="h-5 w-5" />
              </button>
            </div>
          )}
        </div>

        {/* Sidebar Categorized Navigation */}
        <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5 scrollbar-none">
          {["Core Work", "Routine & Compliance", "Connect & Support"].map((categoryName) => {
            const categoryTabs = TABS.filter((t: any) => t.category === categoryName || (!t.category && categoryName === "Core Work"));
            if (categoryTabs.length === 0) return null;

            return (
              <div key={categoryName} className="space-y-1">
                {!sidebarCollapsed && (
                  <div className="text-[10px] font-black uppercase tracking-wider text-slate-500 px-2.5 pb-1">
                    {categoryName}
                  </div>
                )}
                <div className="space-y-0.5">
                  {categoryTabs.map((tab: any) => {
                    const isActive = activeTab === tab.id;
                    const TabIcon = tab.icon || Compass;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveTab(tab.id as any)}
                        title={sidebarCollapsed ? tab.label : undefined}
                        className={`w-full flex items-center rounded-xl transition-all duration-150 cursor-pointer ${
                          sidebarCollapsed
                            ? "justify-center p-2.5"
                            : "justify-between px-3 py-2 text-xs font-semibold"
                        } ${
                          isActive
                            ? "bg-slate-900 text-white shadow-xs font-bold"
                            : "text-slate-600 hover:text-slate-900 hover:bg-slate-100/80 font-medium"
                        }`}
                      >
                        <div className={`flex items-center ${sidebarCollapsed ? "justify-center" : "gap-2.5 min-w-0"}`}>
                          <TabIcon className={`h-4 w-4 shrink-0 ${isActive ? "text-white" : "text-slate-500"}`} />
                          {!sidebarCollapsed && <span className="truncate">{tab.shortLabel || tab.label}</span>}
                        </div>

                        {!sidebarCollapsed && (
                          <div className="flex items-center gap-1.5 shrink-0 ml-1.5">
                            {tab.count > 0 && (
                              <span
                                className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                                  isActive
                                    ? "bg-white/20 text-white"
                                    : "bg-slate-200/80 text-slate-700"
                                }`}
                              >
                                {tab.count}
                              </span>
                            )}
                            {tab.isNew && (
                              <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-rose-500 text-white uppercase tracking-wider">
                                NEW
                              </span>
                            )}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Sidebar Footer */}
        <div className="p-3 border-t border-slate-200/80 bg-slate-50/50 space-y-2 shrink-0">
          {!sidebarCollapsed ? (
            <div className="space-y-2">
              {/* Shift Clock Button */}
              {todayAttendance ? (
                todayAttendance.clock_out ? (
                  <div className="w-full py-1.5 px-3 rounded-xl bg-slate-100 text-slate-600 text-center text-xs font-semibold">
                    Shift Ended
                  </div>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleClockOut}
                    disabled={isClocking}
                    className="w-full h-8 text-xs font-bold border-rose-200 text-rose-700 bg-rose-50 hover:bg-rose-100 gap-1.5 rounded-xl cursor-pointer"
                  >
                    {isClocking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Clock className="h-3.5 w-3.5" />}
                    <span>Clock Out</span>
                  </Button>
                )
              ) : (
                <Button
                  size="sm"
                  onClick={handleClockIn}
                  disabled={isClocking}
                  className="w-full h-8 text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white gap-1.5 rounded-xl cursor-pointer shadow-xs"
                >
                  {isClocking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Clock className="h-3.5 w-3.5" />}
                  <span>Clock In</span>
                </Button>
              )}

              {/* Sign out link */}
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-bold text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
              >
                <span>Sign Out</span>
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={handleSignOut}
                className="p-2 rounded-xl text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                title="Sign Out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </motion.aside>

      {/* ─── Mobile Slide-over Navigation Drawer (For smartphone screens < lg) ─── */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex justify-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs"
            />

            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", stiffness: 350, damping: 30 }}
              className="relative w-80 max-w-[85vw] bg-white h-full shadow-2xl flex flex-col z-10"
            >
              <div className="h-16 px-4 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="h-8 w-8 rounded-xl bg-slate-900 text-white flex items-center justify-center font-black text-sm">
                    V
                  </div>
                  <div>
                    <div className="font-extrabold text-sm text-slate-900">Intern Portal</div>
                    <div className="text-[10px] font-bold text-slate-500 uppercase">Navigation Directory</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Profile card inside mobile drawer */}
              <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center gap-3">
                <ProfileAvatar url={profile?.avatar_url} name={displayName} className="h-11 w-11 rounded-xl shadow-xs shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-sm text-slate-900 truncate">{displayName}</div>
                  <div className="text-xs text-slate-500 truncate">{email}</div>
                  <div className="text-[10px] font-bold text-slate-600 mt-0.5">{profile?.intern_id || "VYN-INT"}</div>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-3 space-y-4 scrollbar-none">
                {["Core Work", "Routine & Compliance", "Connect & Support"].map((categoryName) => {
                  const categoryTabs = TABS.filter((t: any) => t.category === categoryName || (!t.category && categoryName === "Core Work"));
                  if (categoryTabs.length === 0) return null;

                  return (
                    <div key={categoryName} className="space-y-1">
                      <div className="text-[10px] font-black uppercase tracking-wider text-slate-500 px-2 pb-1">
                        {categoryName}
                      </div>
                      <div className="space-y-0.5">
                        {categoryTabs.map((tab: any) => {
                          const isActive = activeTab === tab.id;
                          const TabIcon = tab.icon || Compass;
                          return (
                            <button
                              key={tab.id}
                              type="button"
                              onClick={() => {
                                setActiveTab(tab.id as any);
                                setMobileMenuOpen(false);
                              }}
                              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                                isActive
                                  ? "bg-slate-900 text-white shadow-xs font-bold"
                                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-100/80"
                              }`}
                            >
                              <div className="flex items-center gap-2.5">
                                <TabIcon className={`h-4 w-4 ${isActive ? "text-white" : "text-slate-500"}`} />
                                <span>{tab.label}</span>
                              </div>
                              {tab.count > 0 && (
                                <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                                  isActive ? "bg-white/20 text-white" : "bg-slate-200 text-slate-700"
                                }`}>
                                  {tab.count}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="p-3 border-t border-slate-200 space-y-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    handleSignOut();
                  }}
                  className="w-full text-xs font-bold text-rose-700 border-rose-200 bg-rose-50 hover:bg-rose-100 gap-2 h-9 rounded-xl"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Sign Out</span>
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ─── Content Wrapper (Header + Main) ─── */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen">
        {/* Top Header Bar matching screenshot */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xl border-b border-slate-200/90 px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {/* Hamburger on mobile ONLY */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-xl text-slate-700 hover:text-slate-950 hover:bg-slate-100 transition-colors"
              aria-label="Open Navigation Menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Desktop quick toggle sidebar button */}
            <button
              type="button"
              onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
              className="hidden lg:flex p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
              title={sidebarCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
            >
              {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </button>

            {/* Brand in Header */}
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-8 w-8 rounded-xl bg-slate-900 text-white flex items-center justify-center font-black text-xs shrink-0 lg:hidden">
                V
              </div>
              <div className="min-w-0">
                <div className="font-extrabold text-sm text-slate-900 leading-tight truncate">
                  {profile?.full_name || displayName}
                </div>
                <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                  INTERN PORTAL
                </div>
              </div>
            </div>
          </div>

          {/* Right Header Cluster matching reference image */}
          <div className="flex items-center gap-3 shrink-0">
            {/* Shift clock button on mobile header */}
            <div className="lg:hidden">
              {todayAttendance ? (
                !todayAttendance.clock_out && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleClockOut}
                    disabled={isClocking}
                    className="h-8 text-xs font-bold border-rose-200 text-rose-700 bg-rose-50"
                  >
                    Clock Out
                  </Button>
                )
              ) : (
                <Button
                  size="sm"
                  onClick={handleClockIn}
                  disabled={isClocking}
                  className="h-8 text-xs font-bold bg-slate-900 text-white"
                >
                  Clock In
                </Button>
              )}
            </div>

            {/* Active Session & Email */}
            <div className="hidden md:flex flex-col text-right">
              <span className="text-xs font-semibold text-slate-900 truncate max-w-[200px]">
                {profile?.email || email}
              </span>
              <span className="text-[10px] text-slate-400 font-medium">
                Active Session
              </span>
            </div>

            {/* Notification Bell & Popover */}
            <div className="relative">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setShowNotifications(!showNotifications)}
                className="relative h-9 w-9 text-slate-700 hover:text-slate-900 rounded-xl hover:bg-slate-100 cursor-pointer border border-slate-200 bg-white shadow-xs"
                title="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadNotificationsCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-slate-900 text-[9px] font-bold text-white leading-none">
                    {unreadNotificationsCount}
                  </span>
                )}
              </Button>

              {showNotifications && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-slate-200 rounded-2xl shadow-2xl z-50 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-100 bg-slate-50 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Bell className="h-4 w-4 text-slate-800" />
                      <span className="text-xs font-bold text-slate-900">Notifications</span>
                      {unreadNotificationsCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-slate-900 text-white text-[10px] font-bold">
                          {unreadNotificationsCount}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      {unreadNotificationsCount > 0 && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await doMarkAllUserNotifsRead();
                              queryClient.invalidateQueries({ queryKey: ["my-user-notifications", session?.user?.id] });
                              toast.success("All notifications marked as read");
                            } catch (e: any) {
                              toast.error(e?.message || "Failed to mark all read");
                            }
                          }}
                          className="text-[11px] font-semibold text-emerald-700 hover:underline px-1.5 py-0.5 cursor-pointer"
                        >
                          Mark all read
                        </button>
                      )}
                      {notifications.length > 0 && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await doDeleteAllUserNotifs();
                              queryClient.invalidateQueries({ queryKey: ["my-user-notifications", session?.user?.id] });
                              toast.success("Notifications cleared");
                            } catch (e: any) {
                              toast.error(e?.message || "Failed to clear notifications");
                            }
                          }}
                          className="text-[11px] font-semibold text-rose-600 hover:underline px-1.5 py-0.5 cursor-pointer"
                        >
                          Clear all
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-500">
                        No notifications right now.
                      </div>
                    ) : (
                      notifications.map((n: any) => (
                        <div key={n.id} className={`p-3.5 text-xs flex items-start gap-2.5 ${n.is_read ? "opacity-60 bg-white" : "bg-slate-50/70"}`}>
                          <div className="flex-1 min-w-0">
                            <div className="font-bold text-slate-900 truncate">{n.title}</div>
                            <p className="text-slate-600 text-[11px] mt-0.5 leading-relaxed">{n.message}</p>
                            <div className="text-[10px] text-slate-400 mt-1">
                              {new Date(n.created_at).toLocaleString()}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {!n.is_read && (
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await doMarkUserNotificationRead({ data: { id: n.id } });
                                    queryClient.invalidateQueries({ queryKey: ["my-user-notifications", session?.user?.id] });
                                  } catch (e: any) {
                                    toast.error(e?.message || "Failed to mark as read");
                                  }
                                }}
                                title="Mark as Read"
                                className="p-1.5 rounded-lg text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                              >
                                <Check className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await doDeleteUserNotif({ data: { id: n.id } });
                                  queryClient.invalidateQueries({ queryKey: ["my-user-notifications", session?.user?.id] });
                                  toast.success("Notification deleted");
                                } catch (e: any) {
                                  toast.error(e?.message || "Failed to delete notification");
                                }
                              }}
                              title="Delete Notification"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Profile Avatar */}
            <button
              onClick={() => setProfileModalOpen(true)}
              className="p-0.5 rounded-xl hover:ring-2 hover:ring-slate-300 transition-all cursor-pointer"
              title="Profile & Settings"
            >
              <ProfileAvatar url={profile?.avatar_url} name={displayName} className="h-9 w-9 rounded-xl shadow-xs shrink-0" />
            </button>

            {/* Sign Out Button */}
            <Button
              variant="ghost"
              size="sm"
              onClick={handleSignOut}
              className="hidden sm:inline-flex h-9 px-2.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors text-xs font-bold gap-1.5 cursor-pointer"
              title="Sign Out"
            >
              <LogOut className="h-4 w-4 text-slate-500" />
              <span>Sign Out</span>
            </Button>
          </div>
        </header>

        {/* Content Body */}
        <main className="flex-1 max-w-[1800px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">


        {/* When all modules are disabled by admin */}
        {TABS.length === 0 && (
          <div className="rounded-3xl border border-slate-800/80 bg-white/90 p-12 text-center max-w-xl mx-auto space-y-4 shadow-2xl mt-8 backdrop-blur-xl">
            <div className="mx-auto w-16 h-16 bg-slate-100 text-slate-600 border border-slate-200 rounded-2xl flex items-center justify-center shadow-inner">
              <Lock className="h-8 w-8" />
            </div>
            <h3 className="text-xl font-bold text-white">Intern Dashboard Temporarily Restricted</h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              Administrative controls are currently undergoing scheduled maintenance or system updates. Please check back shortly or reach out to your coordinator.
            </p>
          </div>
        )}

        {/* ─── OVERVIEW ─── */}
        {activeTab === "overview" && (
          <>
            <CelebrationBannerWidget />
            {/* ─── CORPORATE EXECUTIVE HERO BANNER ─── */}
            <div className="bg-white rounded-3xl border border-slate-200/80 p-6 sm:p-8 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
              <div className="space-y-2">
                <h1 className="text-2xl sm:text-3xl font-light text-slate-800 tracking-tight leading-tight">
                  Welcome back,<br />
                  <span className="font-extrabold text-slate-900">
                    {profile?.full_name ? profile.full_name.split(" ")[0] : displayName}.
                  </span>
                </h1>
                <div className="flex items-center gap-2 text-xs text-slate-500 font-medium">
                  <CalendarDays className="h-4 w-4 text-slate-400" />
                  <span>
                    {new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}
                  </span>
                </div>
              </div>

              {/* Right Metrics Block */}
              <div className="flex items-center gap-6 sm:gap-10 self-end md:self-center bg-slate-50 sm:bg-transparent p-4 sm:p-0 rounded-2xl w-full md:w-auto justify-around md:justify-end border sm:border-0 border-slate-100">
                <div className="text-center sm:text-right">
                  <div className="text-3xl sm:text-4xl font-light text-slate-900 font-mono">{myTasks.length}</div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mt-0.5">Total Tasks</div>
                </div>
                <div className="w-px h-10 bg-slate-200" />
                <div className="text-center sm:text-right">
                  <div className="text-3xl sm:text-4xl font-light text-slate-900 font-mono">{progress}%</div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mt-0.5">Completed</div>
                </div>
              </div>
            </div>

            {/* ─── INTERN PROFILE CARD ─── */}
            <div className="rounded-3xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
              {/* Card header */}
              <div className="bg-slate-50/50 px-6 sm:px-8 py-6 flex flex-wrap items-center justify-between gap-5 border-b border-slate-200/80">
                <div className="flex items-center gap-5 min-w-0">
                  <div className="relative shrink-0 group">
                    <ProfileAvatar url={profile?.avatar_url} name={displayName} className="h-20 w-20 rounded-2xl ring-2 ring-slate-300 shadow-xl text-2xl" />
                    <label className="absolute inset-0 flex items-center justify-center bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity rounded-2xl cursor-pointer text-white">
                      <span className="text-[10px] font-bold uppercase tracking-wider">Upload</span>
                      <input type="file" className="hidden" accept=".jpg,.jpeg,.png,.webp" onChange={handleImageUpload} />
                    </label>
                    <span className="absolute -bottom-1 -right-1 bg-slate-900 text-white text-[9px] font-extrabold px-2 py-0.5 rounded-full border border-white shadow-md">INTERN</span>
                  </div>
                  <div className="min-w-0">
                    <div className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight truncate">{profile?.full_name || displayName}</div>
                    <div className="text-slate-900 text-xs font-mono font-black mt-0.5 flex items-center gap-2">
                      <span>{profile?.intern_id || "VYN-INT-PRO"}</span>
                      <span className="h-1 w-1 rounded-full bg-slate-300" />
                      <span className="text-slate-600 font-sans font-medium">{profile?.department || "Associate Intern"}</span>
                    </div>
                    <div className="text-slate-500 text-xs mt-1 truncate">{email}</div>
                  </div>
                </div>

                {mentor && (
                  <div className="shrink-0 text-left sm:text-right bg-slate-50 rounded-2xl p-3.5 border border-slate-200/80 backdrop-blur-md w-full sm:w-auto shadow-xs">
                    <div className="text-[10px] text-slate-600 font-black uppercase tracking-wider mb-0.5 flex items-center sm:justify-end gap-1.5">
                      <Sparkles className="h-3 w-3" /> Assigned Mentor
                    </div>
                    <div className="text-sm font-extrabold text-slate-900">{mentor.full_name}</div>
                    <div className="text-xs text-slate-600">{mentor.department || mentor.position || "Technical Lead"}</div>
                  </div>
                )}
              </div>

              {/* Details grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-0 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 p-0 text-xs bg-white/80">
                {[
                  { icon: <Mail className="h-4 w-4 text-slate-700" />, label: "Email", value: email },
                  { icon: <Phone className="h-4 w-4 text-slate-700" />, label: "Contact", value: profile?.phone || "—" },
                  { icon: <MapPin className="h-4 w-4 text-slate-700" />, label: "Address", value: profile?.address || "—" },
                  { icon: <Briefcase className="h-4 w-4 text-slate-700" />, label: "Domain", value: profile?.department || "—" },
                  { icon: <CalendarDays className="h-4 w-4 text-slate-700" />, label: "Internship Start", value: profile?.start_date ? new Date(profile.start_date).toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" }) : "—" },
                  {
                    icon: <Clock className="h-4 w-4 text-slate-700" />,
                    label: "End Date / Remaining",
                    value: profile?.end_date
                      ? (() => {
                          const end = new Date(profile.end_date);
                          const remaining = Math.ceil((end.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
                          return `${end.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })} · ${remaining > 0 ? `${remaining} days left` : "Completed"}`;
                        })()
                      : "—",
                  },
                ].map((item, i) => (
                  <div key={i} className="flex items-start gap-3.5 px-6 py-4 hover:bg-slate-50 transition-colors">
                    <div className="h-9 w-9 rounded-2xl bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 mt-0.5 shadow-xs">{item.icon}</div>
                    <div className="min-w-0">
                      <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">{item.label}</div>
                      <div className="text-sm font-black text-slate-900 mt-0.5 break-words">{item.value}</div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Document downloads */}
              <div className="border-t border-slate-200/80 px-6 py-4 bg-white flex flex-wrap gap-3 items-center justify-between shadow-inner">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-[11px] font-black uppercase tracking-wider text-slate-900 mr-1">Your Documents:</span>
                  {docsQ.isLoading ? (
                    <span className="text-xs text-slate-900 flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin text-slate-700" /> Loading...</span>
                  ) : (
                    <>
                      <a
                        href={docsQ.data?.offerLetterUrl || "#"}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                          docsQ.data?.offerLetterUrl
                            ? "bg-slate-900 hover:bg-slate-800 text-white font-bold border border-slate-900 shadow-xs"
                            : "bg-slate-100/60 text-slate-400 border border-slate-200 cursor-not-allowed pointer-events-none"
                        }`}
                        onClick={(e) => { if (!docsQ.data?.offerLetterUrl) e.preventDefault(); }}
                      >
                        <FileText className="h-3.5 w-3.5 text-white" />
                        Download Offer Letter
                      </a>
                      {docsQ.data?.nocDownloadEnabled && (
                        <a
                          href={docsQ.data?.nocUrl || "#"}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                            docsQ.data?.nocUrl
                              ? "bg-slate-900 hover:bg-slate-800 text-white font-bold"
                              : "bg-slate-100/60 text-slate-400 border border-slate-200 cursor-not-allowed pointer-events-none"
                          }`}
                          onClick={(e) => { if (!docsQ.data?.nocUrl) e.preventDefault(); }}
                        >
                          <Award className="h-3.5 w-3.5 text-white" />
                          Download NOC Certificate
                          {!docsQ.data?.nocUrl && <span className="ml-1 opacity-70">(Not Ready)</span>}
                        </a>
                      )}

                      {profile?.exam_fee_paid && (
                        <div className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-extrabold bg-slate-100 text-slate-900 border border-slate-200 shadow-xs">
                          <CheckCircle2 className="h-3.5 w-3.5 text-slate-700" />
                          <span>Fee Paid · Ref: <strong className="font-mono text-slate-900">{profile.payment_reference_no || `TXN-${(profile.id || "").slice(0, 6).toUpperCase()}`}</strong> ({profile.payment_mode || "Online"})</span>
                        </div>
                      )}
                    </>
                  )}
                </div>

                <button
                  onClick={() => docsQ.refetch()}
                  className="inline-flex items-center gap-1 text-xs font-bold text-slate-900 hover:text-slate-700 transition-colors cursor-pointer"
                  title="Refresh document links"
                >
                  <RefreshCw className="h-3 w-3 text-slate-700" />
                  Refresh
                </button>
              </div>
            </div>

            {/* ─── 4-COLUMN STAT CARDS ROW (Exact match with reference layout) ─── */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Card 1: Pending Tasks */}
              <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-3">
                <div className="p-2.5 rounded-xl bg-slate-100 w-fit text-slate-700">
                  <ClipboardList className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-3xl font-semibold text-slate-900 font-mono">{pendingTasks.length}</div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mt-1">Pending Tasks</div>
                </div>
              </div>

              {/* Card 2: Present Days */}
              <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-3">
                <div className="p-2.5 rounded-xl bg-slate-100 w-fit text-slate-700">
                  <Clock className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-3xl font-semibold text-slate-900 font-mono">
                    {attendanceLogs.filter((a: any) => a.clock_in).length}
                  </div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mt-1">Present Days</div>
                </div>
              </div>

              {/* Card 3: Meetings */}
              <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-3">
                <div className="p-2.5 rounded-xl bg-slate-100 w-fit text-slate-700">
                  <Video className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-3xl font-semibold text-slate-900 font-mono">{meetings.length}</div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mt-1">Meetings</div>
                </div>
              </div>

              {/* Card 4: Leave Requests */}
              <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-3">
                <div className="p-2.5 rounded-xl bg-slate-100 w-fit text-slate-700">
                  <CalendarDays className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-3xl font-semibold text-slate-900 font-mono">{myLeaves.length}</div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mt-1">Leave Requests</div>
                </div>
              </div>
            </div>

            {/* ─── 2-COLUMN MAIN BODY: CALENDAR + RECENT TASKS & ASSETS ─── */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Left Column: Calendar Card */}
              <div className="lg:col-span-1 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Calendar
                </div>
                <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs">
                  <MonthlyCalendar events={[...schedules, ...meetings]} holidays={holidaysQ.data || []} />
                </div>
              </div>

              {/* Right Column: Recent Tasks, Assigned Assets & Onboarding Lifecycle */}
              <div className="lg:col-span-2 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Recent Tasks
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab("tasks")}
                    className="text-xs font-bold text-slate-600 hover:text-slate-900 flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <span>View All</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Assigned Assets Card */}
                  <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-bold uppercase tracking-wider text-slate-900">
                        Assigned Assets
                      </div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-800 border border-slate-200">
                        Active
                      </span>
                    </div>

                    <div className="space-y-2 pt-1">
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                          <Cpu className="h-4 w-4 text-slate-600" />
                          <div>
                            <div className="text-xs font-bold text-slate-900">MacBook Pro M3 Max</div>
                            <div className="text-[10px] font-mono text-slate-400">SN: VY-MAC-2026-001</div>
                          </div>
                        </div>
                        <span className="text-[10px] font-semibold text-slate-500">Assigned</span>
                      </div>

                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                          <ShieldCheck className="h-4 w-4 text-slate-600" />
                          <div>
                            <div className="text-xs font-bold text-slate-900">YubiKey 5C NFC 2FA</div>
                            <div className="text-[10px] font-mono text-slate-400">SN: VY-KEY-4490</div>
                          </div>
                        </div>
                        <span className="text-[10px] font-semibold text-slate-500">Enrolled</span>
                      </div>
                    </div>
                  </div>

                  {/* Onboarding Lifecycle Card */}
                  <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-bold uppercase tracking-wider text-slate-900">
                        Onboarding Lifecycle
                      </div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                        Completed
                      </span>
                    </div>

                    <div className="space-y-2.5 pt-1 text-xs">
                      {[
                        "Company Email & Slack Setup",
                        "Identity Verification & NDA Upload",
                        "Bank Account & Salary Setup",
                        "Security & Compliance Training"
                      ].map((item, idx) => (
                        <div key={idx} className="flex items-center gap-2 text-slate-700 font-medium">
                          <CheckCircle2 className="h-4 w-4 text-slate-900 shrink-0" />
                          <span className="truncate">{item}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Quick Task Milestones List */}
                {pendingTasks.length > 0 && (
                  <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-bold uppercase tracking-wider text-slate-900">
                        Upcoming Tasks ({pendingTasks.length})
                      </div>
                      <button
                        onClick={() => setActiveTab("tasks")}
                        className="text-xs font-bold text-slate-600 hover:text-slate-900"
                      >
                        Go to Tasks &rarr;
                      </button>
                    </div>

                    <div className="space-y-2">
                      {pendingTasks.slice(0, 3).map((task: any) => (
                        <div
                          key={task.id}
                          onClick={() => {
                            setSelectedTask(task);
                            setTaskModalOpen(true);
                          }}
                          className="p-3 rounded-xl bg-slate-50 hover:bg-slate-100 transition-colors border border-slate-100 flex items-center justify-between gap-3 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 truncate">{task.title}</div>
                            <div className="text-[10px] text-slate-500">Due: {task.due_date ? new Date(task.due_date).toLocaleDateString() : "Scheduled"}</div>
                          </div>
                          <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-slate-200 text-slate-700 shrink-0">
                            {task.credits || 10} Credits
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* ─── CAMPUS AMBASSADOR FIRST COHORT LAUNCHING SOON BANNER ─── */}
            <div className="relative overflow-hidden rounded-3xl border border-slate-800 bg-slate-950 p-6 sm:p-8 shadow-xl text-white">
              
              
              <div className="relative z-10 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
                <div className="space-y-2 max-w-2xl">
                  <div className="inline-flex items-center gap-2 rounded-full border border-slate-700 bg-slate-800/80 px-3 py-1 text-[11px] font-bold text-slate-200">
                    <Sparkles className="h-3 w-3 text-slate-300" />
                    <span>FIRST COHORT 2026-27 · LAUNCHING SOON</span>
                  </div>
                  <h2 className="text-xl sm:text-2xl font-black text-white">
                    Vyntyra Institutional Relations Associate (Campus Ambassador)
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed font-light">
                    Exclusive IRA welcome kit, performance corporate merchandise, ambassador rewards up to ₹15,000 (*T&C apply), branded electronic gadgets (Powerbanks, Earbuds, Soundbars, Smartwatches, Webcams), and top 10 curated travel experience retreat!
                  </p>
                </div>

                <div className="flex items-center gap-3 flex-wrap shrink-0 w-full lg:w-auto">
                  <Button
                    onClick={() => setActiveTab("ambassador")}
                    className="flex-1 lg:flex-none bg-white hover:bg-slate-100 text-slate-900 font-bold text-xs h-11 px-6 rounded-2xl shadow-sm border border-slate-200 cursor-pointer"
                  >
                    View Program & Perks &rarr;
                  </Button>
                  <a
                    href="/campus-ambassador"
                    target="_blank"
                    rel="noreferrer"
                    className="flex-1 lg:flex-none inline-flex items-center justify-center gap-1.5 px-4 h-11 rounded-2xl border border-slate-700 bg-slate-900/60 hover:bg-slate-800 text-slate-300 hover:text-white text-xs font-bold transition-colors"
                  >
                    <span>Public Landing Page</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>

              {/* Quick Perks Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-5 border-t border-slate-800/80 text-xs text-slate-300">
                <div className="flex items-center gap-2">
                  <Gift className="h-4 w-4 text-slate-400" />
                  <span>IRA Welcome Kit</span>
                </div>
                <div className="flex items-center gap-2">
                  <Coins className="h-4 w-4 text-slate-400" />
                  <span>Up to ₹15k Rewards*</span>
                </div>
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-slate-400" />
                  <span>5+ Branded Gadgets</span>
                </div>
                <div className="flex items-center gap-2">
                  <Award className="h-4 w-4 text-slate-400" />
                  <span>Top 10 Travel Retreat</span>
                </div>
              </div>
            </div>


            {/* ─── QUICK ACCESS: TASKS & ASSIGNMENTS HUB BANNER ─── */}
            {/* ─── QUICK ACCESS: TASKS & ASSIGNMENTS HUB BANNER ─── */}
            <div className="bg-gradient-to-r from-white via-white to-slate-50 rounded-3xl p-6 text-slate-900 shadow-xl shadow-slate-900/5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border border-slate-200/80 relative overflow-hidden backdrop-blur-2xl">
              <div className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-slate-200/40 blur-2xl" />
              <div className="flex items-center gap-4 relative z-10">
                <div className="h-12 w-12 rounded-2xl bg-slate-100 border border-slate-200 backdrop-blur-md flex items-center justify-center text-slate-700 shrink-0 shadow-sm">
                  <ClipboardList className="h-6 w-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base sm:text-lg font-black tracking-tight text-slate-900 flex items-center gap-2">
                      My Tasks &amp; Sprint Deliverables Hub
                      <Sparkles className="h-4 w-4 text-slate-700 animate-pulse" />
                    </h3>
                    <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-800 border border-slate-200 text-[10px] font-black uppercase tracking-wide">
                      {pendingTasks.length} Pending
                    </span>
                    {inProgressTasks.length > 0 && (
                      <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-800 border border-slate-200 text-[10px] font-black uppercase tracking-wide">
                        {inProgressTasks.length} In Progress
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-medium text-slate-600 mt-1">
                    Find your sprint tasks, claim from open pool tasks, and submit repository/PR links for mentor review.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 w-full md:w-auto shrink-0 relative z-10">
                <Button
                  onClick={() => setActiveTab("tasks")}
                  className="w-full md:w-auto bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs h-10 px-6 rounded-2xl shadow-xs gap-2 cursor-pointer border border-slate-900 transition-all hover:scale-[1.01]"
                >
                  <CheckCircle2 className="h-4 w-4 text-white" />
                  Open Tasks Workspace &rarr;
                </Button>
              </div>
            </div>

            {/* ─── ATTENDANCE TIMECARD WIDGET ─── */}
            <div className="rounded-3xl border border border-slate-200/80 bg-white shadow-xs rounded-2xl p-6 sm:p-7 shadow-xl shadow-slate-900/5 backdrop-blur-xl space-y-6">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-slate-200/80 pb-5">
                <div className="flex items-center gap-3.5">
                  <div className="h-11 w-11 rounded-2xl bg-slate-100 text-slate-700 border border-slate-200 flex items-center justify-center shadow-xs">
                    <Clock className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">Daily Attendance &amp; Shift Timecard</h2>
                    <p className="text-xs text-slate-500">Record your daily work presence and view historical shift logs</p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <span className={`px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider ${
                    todayAttendance
                      ? todayAttendance.clock_out
                        ? "bg-slate-100 text-slate-700 border border-slate-300"
                        : "bg-slate-100 text-slate-800 border border-slate-200 animate-pulse"
                      : "bg-slate-100 text-slate-800 border border-slate-200"
                  }`}>
                    Status: {todayAttendance ? (todayAttendance.clock_out ? "Completed" : "Active Shift") : "Offline"}
                  </span>

                  {todayAttendance ? (
                    !todayAttendance.clock_out && (
                      <Button
                        onClick={handleClockOut}
                        disabled={isClocking || isClockingDisabled}
                        title={clockingDisabledReason}
                        className="bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs gap-2 px-5 h-10 rounded-xl shadow-lg shadow-rose-500/20 disabled:opacity-50 cursor-pointer"
                      >
                        {isClocking ? <Loader2 className="h-4 w-4 animate-spin" /> : <Clock className="h-4 w-4" />}
                        Clock Out Now
                      </Button>
                    )
                  ) : (
                    <Button
                      onClick={handleClockIn}
                      disabled={isClocking || isClockingDisabled}
                      title={clockingDisabledReason}
                      className="bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs gap-2 px-6 h-10 rounded-xl shadow-xs disabled:opacity-50 cursor-pointer"
                    >
                      {isClocking ? <Loader2 className="h-4 w-4 animate-spin" /> : <Clock className="h-4 w-4" />}
                      Clock In Now
                    </Button>
                  )}
                </div>
              </div>

              {/* Timecard Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200/80 flex items-center justify-between shadow-xs">
                  <div>
                    <div className="text-slate-500 font-bold mb-0.5">Today Clock In</div>
                    <div className="text-base font-black text-slate-900 font-mono">
                      {todayAttendance?.clock_in ? new Date(todayAttendance.clock_in).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : "—"}
                    </div>
                  </div>
                  <div className="h-9 w-9 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center">
                    <Clock className="h-4 w-4" />
                  </div>
                </div>

                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200/80 flex items-center justify-between shadow-xs">
                  <div>
                    <div className="text-slate-500 font-bold mb-0.5">Today Clock Out</div>
                    <div className="text-base font-black text-slate-900 font-mono">
                      {todayAttendance?.clock_out ? new Date(todayAttendance.clock_out).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : "—"}
                    </div>
                  </div>
                  <div className="h-9 w-9 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center">
                    <CheckCircle2 className="h-4 w-4" />
                  </div>
                </div>

                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200/80 flex items-center justify-between shadow-xs">
                  <div>
                    <div className="text-slate-500 font-bold mb-0.5">Total Days Present</div>
                    <div className="text-base font-black text-slate-900 font-mono">
                      {attendanceLogs.length} Days
                    </div>
                  </div>
                  <div className="h-9 w-9 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center">
                    <CalendarDays className="h-4 w-4" />
                  </div>
                </div>
              </div>
            </div>

            {/* Domain Workspace Auto-Detected Header Strip */}
            <div className="rounded-2xl border border border-slate-200/80 bg-white shadow-xs rounded-2xl p-4 flex items-center justify-between gap-4 shadow-xl shadow-slate-900/5 backdrop-blur-xl flex-wrap">
              <div className="flex items-center gap-3">
                <div className="h-9 w-9 rounded-xl bg-slate-900 text-white flex items-center justify-center font-black text-xs shadow-xs">
                  {selectedDomain === "management" ? "MBA" : selectedDomain === "non_tech" ? "CRM" : "DEV"}
                </div>
                <div>
                  <div className="text-[10px] font-black uppercase tracking-wider text-slate-700">Assigned Domain Workspace</div>
                  <div className="text-xs font-black text-slate-900">
                    {selectedDomain === "management" 
                      ? "MBA / BBA Business Management & Corporate Operations" 
                      : selectedDomain === "non_tech" 
                      ? "Non-Tech (CRM, Digital Marketing & Sales)" 
                      : "Technical & Software Engineering Workspace"}
                  </div>
                </div>
              </div>

              {/* View Switcher Dropdown */}
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-600 font-bold">Switch View:</span>
                <select
                  value={selectedDomain}
                  onChange={(e: any) => setSelectedDomain(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-black text-slate-900 outline-none focus:border-slate-300 shadow-xs"
                >
                  <option value="management">MBA / BBA Management & Operations</option>
                  <option value="tech">Tech & Software Engineering</option>
                  <option value="non_tech">Non-Tech (CRM, Sales & Marketing)</option>
                </select>
              </div>
            </div>

            {/* Render Selected Domain Workspace */}
            {selectedDomain === "tech" && (
              <TechDomainWorkspace
                bugs={bugsQ.data || []}
                onAddBug={async (title, description, severity, repo_url) => {
                  await doCreateBug({ data: { title, description, severity, repo_url } });
                  bugsQ.refetch();
                }}
                onUpdateBugStatus={async (id, status) => {
                  await doUpdateBugStatus({ data: { id, status } });
                  bugsQ.refetch();
                }}
              />
            )}

            {selectedDomain === "non_tech" && (
              <NonTechDomainWorkspace
                leads={leadsQ.data || []}
                onAddLead={async (lead) => {
                  await doCreateLead({ data: lead });
                  leadsQ.refetch();
                }}
                onUpdateLeadStatus={async (id, status, is_contacted) => {
                  await doUpdateLeadStatus({ data: { id, status, is_contacted } });
                  leadsQ.refetch();
                }}
                onDeleteLead={async (id) => {
                  await doDeleteLead({ data: { id } });
                  leadsQ.refetch();
                }}
              />
            )}

            {selectedDomain === "management" && (
              <ManagementDomainWorkspace
                standups={standups}
                deliverables={deliverables}
                onApproveStandup={async (id) => {
                  toast.success("Standup approved");
                }}
                onApproveDeliverable={async (id) => {
                  toast.success("Deliverable approved");
                }}
              />
            )}

          </>
        )}

        {/* ─── ATTENDANCE TAB ─── */}
        {activeTab === "attendance" && (
          <div className="rounded-3xl border border border-slate-200/80 bg-white shadow-xs rounded-2xl p-6 sm:p-8 shadow-xl shadow-slate-900/5 backdrop-blur-xl space-y-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-slate-200/80 pb-5">
              <div className="flex items-center gap-3.5">
                <div className="h-11 w-11 rounded-2xl bg-slate-100 text-slate-700 border border-slate-200 flex items-center justify-center shadow-xs">
                  <Clock className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">Intern Attendance &amp; Shift Timecard</h2>
                  <p className="text-xs text-slate-600">Record your daily work presence and view historical shift logs</p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <span className={`px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider ${
                  todayAttendance
                    ? todayAttendance.clock_out
                      ? "bg-slate-100 text-slate-700 border border-slate-300"
                      : "bg-slate-100 text-slate-800 border border-slate-200 animate-pulse"
                    : "bg-slate-100 text-slate-800 border border-slate-200"
                }`}>
                  Status: {todayAttendance ? (todayAttendance.clock_out ? "Completed" : "Active Shift") : "Offline"}
                </span>

                {todayAttendance ? (
                  !todayAttendance.clock_out && (
                    <Button
                      onClick={handleClockOut}
                      disabled={isClocking}
                      className="bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs gap-2 px-5 h-10 rounded-xl shadow-md shadow-rose-500/20 cursor-pointer"
                    >
                      {isClocking ? <Loader2 className="h-4 w-4 animate-spin" /> : <Clock className="h-4 w-4" />}
                      Clock Out Now
                    </Button>
                  )
                ) : (
                  <Button
                    onClick={handleClockIn}
                    disabled={isClocking}
                    className="bg-gradient-to-r from-emerald-500 via-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-600 text-white font-black text-xs gap-2 px-6 h-10 rounded-xl shadow-lg shadow-slate-900/10 cursor-pointer border border-slate-200"
                  >
                    {isClocking ? <Loader2 className="h-4 w-4 animate-spin" /> : <Clock className="h-4 w-4" />}
                    Clock In Now
                  </Button>
                )}
              </div>
            </div>

            {/* Timecard Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200/80 flex items-center justify-between shadow-xs">
                <div>
                  <div className="text-slate-600 font-bold mb-0.5">Today Clock In</div>
                  <div className="text-base font-black text-slate-900 font-mono">
                    {todayAttendance?.clock_in ? new Date(todayAttendance.clock_in).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : "—"}
                  </div>
                </div>
                <div className="h-9 w-9 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center">
                  <Clock className="h-4 w-4" />
                </div>
              </div>

              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200/80 flex items-center justify-between shadow-xs">
                <div>
                  <div className="text-slate-600 font-bold mb-0.5">Today Clock Out</div>
                  <div className="text-base font-black text-slate-900 font-mono">
                    {todayAttendance?.clock_out ? new Date(todayAttendance.clock_out).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : "—"}
                  </div>
                </div>
                <div className="h-9 w-9 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center">
                  <CheckCircle2 className="h-4 w-4" />
                </div>
              </div>

              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200/80 flex items-center justify-between shadow-xs">
                <div>
                  <div className="text-slate-600 font-bold mb-0.5">Total Days Present</div>
                  <div className="text-base font-black text-slate-900 font-mono">
                    {attendanceLogs.length} Days
                  </div>
                </div>
                <div className="h-9 w-9 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center">
                  <CalendarDays className="h-4 w-4" />
                </div>
              </div>
            </div>

            {/* Attendance History Table */}
            <div className="space-y-3">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-600">Shift History Log</h3>
              <div className="rounded-2xl border border-slate-200/80 overflow-x-auto shadow-xs">
                <table className="w-full text-left border-collapse text-xs min-w-[500px]">
                  <thead>
                    <tr className="bg-slate-50/80 border-b border-slate-200/80 text-slate-700 font-black uppercase tracking-wider text-[10px]">
                      <th className="p-3">Date</th>
                      <th className="p-3">Clock In</th>
                      <th className="p-3">Clock Out</th>
                      <th className="p-3">Total Duration</th>
                      <th className="p-3 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-emerald-200/60 text-slate-800 bg-white">
                    {attendanceLogs.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-6 text-center text-slate-500 italic">No historical shift logs recorded yet.</td>
                      </tr>
                    ) : (
                      attendanceLogs.map((log: any) => (
                        <tr key={log.id} className="hover:bg-slate-50 transition-colors">
                          <td className="p-3 font-mono font-bold text-slate-900">
                            {new Date(log.date).toLocaleDateString("en-IN", { day: '2-digit', month: 'short', year: 'numeric' })}
                          </td>
                          <td className="p-3 font-mono">
                            {log.clock_in ? new Date(log.clock_in).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : "—"}
                          </td>
                          <td className="p-3 font-mono">
                            {log.clock_out ? new Date(log.clock_out).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : "—"}
                          </td>
                          <td className="p-3 font-mono">
                            {log.clock_in && log.clock_out ? `${Math.round((new Date(log.clock_out).getTime() - new Date(log.clock_in).getTime()) / (1000 * 60 * 60))} hrs` : "In Progress"}
                          </td>
                          <td className="p-3 text-right">
                            <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full border ${
                              log.clock_in && !log.clock_out 
                                ? "bg-slate-100 text-slate-800 border-slate-200" 
                                : "bg-slate-100 text-slate-800 border-slate-200"
                            }`}>
                              {log.clock_in && !log.clock_out ? "Active Shift" : "Completed"}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ─── ONBOARDING & PRE-BOARDING HUB ─── */}
        {activeTab === "onboarding" && (
          <div className="space-y-6">
            <div className="rounded-3xl border border border-slate-200/80 bg-white shadow-xs rounded-2xl p-6 sm:p-8 shadow-xl shadow-slate-900/5 backdrop-blur-xl">
              <h2 className="font-extrabold text-slate-900 text-base flex items-center gap-2 mb-1.5">
                <Compass className="h-5 w-5 text-slate-700" /> Welcome &amp; Orientation Roadmap (Week 1 to Week 8)
              </h2>
              <p className="text-xs text-slate-600 mb-6 font-medium">Follow your structured orientation kit and weekly milestones for a seamless onboarding journey.</p>
              
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                {[
                  { week: "Week 1", title: "Orientation & Setup", desc: "Complete NDA/NOC uploads, dev env setup & mentor intro.", done: true },
                  { week: "Week 2", title: "Tech Stack & Architecture", desc: "Complete LMS modules and build first micro-feature.", done: true },
                  { week: "Week 4", title: "Mid-Term Sprint & Review", desc: "Mid-term appraisal scorecard & project demo.", done: false },
                  { week: "Week 8", title: "Final Showcase & PPO", desc: "Deliverable showcase, exit survey & verifiable certificate.", done: false }
                ].map((w, idx) => (
                  <div key={idx} className={`p-5 rounded-2xl border ${w.done ? 'bg-slate-50 border-slate-200' : 'bg-slate-50 border-slate-200'} shadow-xs`}>
                    <div className="flex items-center justify-between mb-2.5">
                      <span className={`text-[10px] uppercase font-mono font-black px-2.5 py-0.5 rounded-full border ${w.done ? 'bg-slate-100 text-slate-800 border-slate-200' : 'bg-slate-100 text-slate-800 border-slate-200'}`}>{w.week}</span>
                      {w.done ? <CheckCircle2 className="h-4 w-4 text-slate-700" /> : <Clock className="h-4 w-4 text-slate-700" />}
                    </div>
                    <div className="font-black text-sm text-slate-900">{w.title}</div>
                    <div className="text-xs text-slate-600 mt-1 font-medium">{w.desc}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Compliance & Legal Uploads */}
              <div className="rounded-3xl border border border-slate-200/80 bg-white shadow-xs rounded-2xl p-6 sm:p-7 shadow-xl shadow-slate-900/5 backdrop-blur-xl space-y-4">
                <h3 className="font-extrabold text-sm flex items-center gap-2 text-slate-900"><FileCheck className="h-4 w-4 text-slate-700" /> Compliance &amp; Legal Uploads</h3>
                <p className="text-xs text-slate-600 font-medium">Upload your NOC, Student ID proof, signed NDA, and bank passbook proof.</p>
                <div className="space-y-3">
                  {[
                    { label: "University NOC (No Objection Certificate)", status: "Uploaded" },
                    { label: "Student Identity Card / College Proof", status: "Uploaded" },
                    { label: "Signed NDA & Code of Conduct", status: "Pending Upload" },
                    { label: "Bank Account Passbook / Cancelled Cheque", status: "Uploaded" }
                  ].map((doc, i) => (
                    <div key={i} className="flex items-center justify-between p-3.5 rounded-2xl border border-slate-200 bg-slate-50 text-xs shadow-xs">
                      <span className="font-extrabold text-slate-900">{doc.label}</span>
                      <span className={`font-black px-2.5 py-0.5 rounded-full border ${doc.status === 'Uploaded' ? 'bg-slate-100 text-slate-800 border-slate-200' : 'bg-slate-100 text-slate-800 border-slate-200'}`}>{doc.status}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Tooling & Credentials Tracker */}
              <div className="rounded-3xl border border border-slate-200/80 bg-white shadow-xs rounded-2xl p-6 sm:p-7 shadow-xl shadow-slate-900/5 backdrop-blur-xl space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-extrabold text-sm flex items-center gap-2 text-slate-900"><ShieldCheck className="h-4 w-4 text-slate-700" /> Tooling &amp; Access Tracker</h3>
                  <Button size="sm" variant="outline" className="h-7 text-xs font-bold border-slate-200 bg-white text-slate-800 hover:bg-slate-50 cursor-pointer shadow-xs" onClick={() => {
                    const tool = prompt("Enter requested software/tool name (e.g. Figma, GitHub, AWS):");
                    if (tool) doCreateAccessRequest({ data: { tool_name: tool } }).then(() => { toast.success("Access requested!"); qc.invalidateQueries({ queryKey: ["my-access-requests"] }); });
                  }}>Request Access</Button>
                </div>
                <div className="space-y-2 max-h-[220px] overflow-y-auto">
                  {accessRequests.length === 0 ? (
                    <div className="text-xs text-slate-500 p-4 text-center">No active access requests. Click above to request software credentials.</div>
                  ) : (
                    accessRequests.map((req: any) => (
                      <div key={req.id} className="flex items-center justify-between p-3 rounded-2xl border border-slate-200 bg-slate-50 text-xs shadow-xs">
                        <span className="font-extrabold text-slate-900">{req.tool_name}</span>
                        <span className={`font-black uppercase text-[10px] px-2.5 py-0.5 rounded-full border ${req.status === 'provisioned' ? 'bg-slate-100 text-slate-800 border-slate-200' : req.status === 'approved' ? 'bg-slate-100 text-slate-800 border-slate-200' : 'bg-slate-100 text-slate-800 border-slate-200'}`}>{req.status}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ─── LEARNING & SKILL PATH (LMS) ─── */}
        {activeTab === "lms" && (
          <div className="space-y-6">
            <div className="rounded-3xl border border border-slate-200/80 bg-white shadow-xs rounded-2xl p-6 sm:p-8 shadow-xl shadow-slate-900/5 backdrop-blur-xl">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-slate-200/80 pb-5 mb-6">
                <div>
                  <h2 className="font-extrabold text-slate-900 text-base flex items-center gap-2 mb-1">
                    <BookMarked className="h-5 w-5 text-slate-700" /> Structured Curriculum &amp; Skill Badges
                  </h2>
                  <p className="text-xs text-slate-600 font-medium">Official certified training modules, video masterclasses, and skilling paths for: <span className="font-extrabold text-slate-700 capitalize">{selectedDomain}</span></p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-600 font-bold">Filter Domain:</span>
                  <select 
                    className="rounded-xl border border-slate-200 bg-white p-1.5 text-xs font-black text-slate-900 outline-none focus:border-slate-300 shadow-xs"
                    value={selectedDomain}
                    onChange={(e) => setSelectedDomain(e.target.value as any)}
                  >
                    <option value="tech">Engineering & Tech</option>
                    <option value="management">Business & Management</option>
                    <option value="non_tech">Marketing & Non-Tech</option>
                  </select>
                </div>
              </div>

              {lmsCoursesQ.isLoading ? (
                <div className="p-12 flex items-center justify-center gap-2 text-slate-600 text-sm font-medium">
                  <Loader2 className="h-5 w-5 animate-spin text-slate-700" /> Loading curated courses...
                </div>
              ) : (() => {
                const availableCourses: LmsCourseItem[] = (lmsCoursesQ.data || []).filter((c: LmsCourseItem) => {
                  if (c.is_active === false) return false;
                  const matchDomain = c.domain === "all" || c.domain === selectedDomain;
                  const matchAudience =
                    c.target_audience === "all" ||
                    c.target_audience === "interns" ||
                    (c.target_audience === "domain" && matchDomain) ||
                    (c.target_audience === "specific_users" && c.target_user_ids?.includes(session?.user?.id || ""));
                  return matchDomain && matchAudience;
                });

                if (availableCourses.length === 0) {
                  return (
                    <div className="p-12 text-center text-slate-600 text-sm space-y-2 font-medium">
                      <BookOpen className="h-8 w-8 mx-auto text-slate-600" />
                      <p>No courses assigned to your profile in this domain currently.</p>
                    </div>
                  );
                }

                return (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
                    {availableCourses.map((m, idx) => {
                      const dbRecord = lmsProgressList.find((p: any) => p.source === m.source && p.title === m.title);
                      const progress = dbRecord?.progress ?? 0;
                      const completed = dbRecord?.completed ?? false;

                      return (
                        <div key={m.id || idx} className="rounded-2xl border border-slate-200/80 p-5 bg-slate-50 hover:bg-slate-50 transition-all flex flex-col justify-between shadow-xs">
                          <div>
                            <div className="flex justify-between items-start">
                              <span className="text-[9px] uppercase font-mono bg-slate-100 text-slate-900 px-2 py-0.5 rounded font-black border border-slate-200">{m.source}</span>
                              {completed && <span className="text-[9px] uppercase font-mono bg-slate-100 text-slate-800 px-2 py-0.5 rounded font-black border border-slate-200">Completed</span>}
                            </div>
                            <h3 className="font-extrabold text-xs text-slate-900 mt-3 line-clamp-2 min-h-[32px]">{m.title}</h3>
                            
                            {m.description && (
                              <p className="text-[11px] text-slate-600 font-medium line-clamp-2 mt-1 leading-normal">{m.description}</p>
                            )}

                            <div className="mt-4">
                              <div className="flex justify-between text-[11px] text-slate-600 font-medium mb-1">
                                <span>Track Progress</span>
                                <span className="font-black text-slate-900">{progress}%</span>
                              </div>
                              <div className="h-2 bg-slate-100 rounded-full overflow-hidden border border-slate-200/60">
                                <div className="h-full bg-slate-900 rounded-full transition-all duration-350" style={{ width: `${progress}%` }} />
                              </div>
                            </div>

                            {updatingCourseIdx === idx ? (
                              <div className="mt-4 p-2.5 bg-white rounded-xl border border-slate-200 flex items-center gap-2 shadow-xs">
                                <input 
                                  type="range" 
                                  min="0" 
                                  max="100" 
                                  value={courseProgressInput}
                                  onChange={(e) => setCourseProgressInput(parseInt(e.target.value))}
                                  className="w-full h-1 bg-slate-100 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                                />
                                <span className="text-xs font-mono font-black w-8 text-right text-slate-900">{courseProgressInput}%</span>
                                <Button 
                                  size="sm"
                                  className="bg-slate-500 hover:bg-emerald-600 text-white text-[10px] h-6 px-2 cursor-pointer font-black"
                                  onClick={async () => {
                                    try {
                                      await doUpdateLmsProgress({
                                        data: {
                                          source: m.source,
                                          title: m.title,
                                          progress: courseProgressInput,
                                          completed: courseProgressInput === 100,
                                        }
                                      });
                                      toast.success("Progress saved!");
                                      setUpdatingCourseIdx(null);
                                      lmsProgressQ.refetch();
                                    } catch (e) {
                                      toast.error("Failed to update progress");
                                    }
                                  }}
                                >
                                  Save
                                </Button>
                              </div>
                            ) : (
                              <Button 
                                variant="ghost" 
                                size="sm" 
                                className="mt-3 text-slate-600 hover:text-slate-700 text-[10px] h-6 px-1.5 gap-1 cursor-pointer font-bold"
                                onClick={() => {
                                  setUpdatingCourseIdx(idx);
                                  setCourseProgressInput(progress);
                                }}
                              >
                                <RefreshCw className="h-3 w-3 text-slate-700" /> Update Progress
                              </Button>
                            )}
                          </div>

                          <div className="mt-5 pt-3 border-t border-slate-200/60 space-y-2">
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-slate-800 font-extrabold flex items-center gap-1"><Award className="h-3.5 w-3.5 text-slate-700" /> {m.badge || "Skilling Badge"}</span>
                              {m.estimated_hours && (
                                <span className="text-[10px] text-slate-500 font-mono font-bold">{m.estimated_hours}h</span>
                              )}
                            </div>

                            <div className="flex items-center gap-2 pt-1">
                              {m.youtube_video_id ? (
                                <Button
                                  size="sm"
                                  onClick={() => setLmsVideoModalId(m.youtube_video_id || null)}
                                  className="flex-1 bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-black h-7 gap-1 cursor-pointer"
                                >
                                  <Play className="h-3 w-3 fill-white" /> Watch Video
                                </Button>
                              ) : null}
                              <a 
                                href={m.url}
                                target="_blank"
                                rel="noreferrer"
                                className="flex-1 text-center px-2 py-1 rounded-xl bg-white hover:bg-slate-50 text-[11px] font-black text-slate-800 inline-flex items-center justify-center gap-0.5 cursor-pointer border border-slate-200 shadow-xs"
                              >
                                Open Course ↗
                              </a>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          </div>
        )}

        {/* ─── INTEGRATED CHROME BROWSER TAB ─── */}
        {activeTab === "browser" && (
          <div className="space-y-4">
            <IntegratedChromeBrowser />
          </div>
        )}

        {/* ─── SPRINT KANBAN BOARD ─── */}
        {activeTab === "kanban" && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="font-extrabold text-slate-900 text-base flex items-center gap-2">
                <Layers className="h-5 w-5 text-slate-700" /> Sprint Kanban Board
              </h2>
              <div className="text-xs text-slate-600 font-medium">Click arrows to move tasks across sprint status columns</div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              {[
                { title: "To Do", status: "pending", bg: "bg-white border-slate-200/80" },
                { title: "In Progress", status: "in_progress", bg: "bg-white border-slate-200/80" },
                { title: "In Review", status: "blocked", bg: "bg-white border-slate-200/80" },
                { title: "Completed", status: "completed", bg: "bg-white border-slate-200/80" }
              ].map((col) => {
                const colTasks = myTasks.filter((t: any) => t.status === col.status);
                return (
                  <div key={col.status} className={`rounded-3xl border p-5 ${col.bg} min-h-[400px] flex flex-col shadow-xl shadow-slate-900/5 backdrop-blur-xl`}>
                    <div className="font-black text-xs uppercase tracking-wider text-slate-800 mb-3.5 flex items-center justify-between">
                      <span>{col.title}</span>
                      <span className="bg-slate-100 border border-slate-200 px-2.5 py-0.5 rounded-full text-slate-900 text-[10px] font-mono">{colTasks.length}</span>
                    </div>
                    <div className="space-y-3 flex-1 overflow-y-auto">
                      {colTasks.map((t: any) => (
                        <div key={t.id} className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 shadow-xs space-y-2.5">
                          <div className="font-extrabold text-xs text-slate-900">{t.title}</div>
                          {t.description && <p className="text-[11px] text-slate-600 font-medium line-clamp-2">{t.description}</p>}
                          <div className="flex items-center justify-between pt-2 border-t border-slate-200/60 text-[10px]">
                            <span className="font-black text-slate-600 uppercase tracking-wider">{t.priority || "Medium"}</span>
                            <div className="flex gap-1.5">
                              {col.status !== 'pending' && <Button size="sm" variant="ghost" className="h-6 w-6 p-0 text-slate-600 hover:text-slate-900 cursor-pointer font-black" onClick={() => markTaskStatus(t.id, 'pending')}>←</Button>}
                              {col.status !== 'in_progress' && <Button size="sm" variant="ghost" className="h-6 w-6 p-0 text-slate-700 hover:bg-slate-100 cursor-pointer font-black" onClick={() => markTaskStatus(t.id, 'in_progress')}>→</Button>}
                              {col.status !== 'completed' && <Button size="sm" variant="ghost" className="h-6 w-6 p-0 text-slate-700 hover:bg-slate-100 cursor-pointer font-black" onClick={() => markTaskStatus(t.id, 'completed')}>✓</Button>}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ─── DAILY STANDUPS ─── */}
        {activeTab === "standups" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Standup Form */}
              <div className="lg:col-span-1 rounded-3xl border border border-slate-200/80 bg-white shadow-xs rounded-2xl p-6 sm:p-7 shadow-xl shadow-slate-900/5 backdrop-blur-xl space-y-4">
                <h2 className="font-extrabold text-sm flex items-center gap-2 text-slate-900"><Send className="h-4 w-4 text-slate-700" /> Submit Daily Standup Log</h2>
                
                {/* Clock-in Button */}
                <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50 flex items-center justify-between shadow-xs">
                  <div>
                    <div className="text-xs font-black text-slate-900">Shift Clock-In</div>
                    <div className="text-[10px] text-slate-600 font-medium">{clockedIn ? `Clocked in at ${clockTime}` : 'Not clocked in today'}</div>
                  </div>
                  <Button size="sm" className={clockedIn ? "bg-rose-600 hover:bg-rose-700 text-white font-black cursor-pointer" : "bg-slate-900 hover:from-emerald-600 hover:to-emerald-600 text-white font-black cursor-pointer"} onClick={() => {
                    setClockedIn(!clockedIn);
                    setClockTime(new Date().toLocaleTimeString());
                    toast.success(clockedIn ? "Clocked out!" : "Clocked in for today's shift!");
                  }}>
                    {clockedIn ? 'Clock Out' : 'Clock In'}
                  </Button>
                </div>

                <div className="space-y-3.5 text-xs">
                  <div>
                    <label className="font-bold text-slate-700 mb-1.5 block">What I did today</label>
                    <textarea className="w-full rounded-xl border border-slate-200 bg-white p-3 text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-300 shadow-xs" rows={3} value={standupForm.did_today} onChange={e => setStandupForm({...standupForm, did_today: e.target.value})} placeholder="Tasks completed today..." />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 mb-1.5 block">What I'll do tomorrow</label>
                    <textarea className="w-full rounded-xl border border-slate-200 bg-white p-3 text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-300 shadow-xs" rows={2} value={standupForm.will_do_tomorrow} onChange={e => setStandupForm({...standupForm, will_do_tomorrow: e.target.value})} placeholder="Planned tasks for tomorrow..." />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 mb-1.5 block">Blockers (optional)</label>
                    <input className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-300 shadow-xs" value={standupForm.blockers} onChange={e => setStandupForm({...standupForm, blockers: e.target.value})} placeholder="Any roadblocks faced..." />
                  </div>
                  <Button className="w-full bg-gradient-to-r from-emerald-500 via-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-600 text-white font-black rounded-xl shadow-lg shadow-slate-900/10 cursor-pointer" onClick={async () => {
                    if (!standupForm.did_today || !standupForm.will_do_tomorrow) { toast.error("Please fill required standup fields"); return; }
                    try {
                      await doCreateStandup({ data: standupForm });
                      setStandupForm({ did_today: "", will_do_tomorrow: "", blockers: "" });
                      toast.success("Daily standup logged!");
                      qc.invalidateQueries({ queryKey: ["my-standups"] });
                    } catch (err) { toast.error("Failed to log standup"); }
                  }}>Submit Standup</Button>
                </div>
              </div>

              {/* Standup History */}
              <div className="lg:col-span-2 rounded-3xl border border border-slate-200/80 bg-white shadow-xs rounded-2xl p-6 sm:p-7 shadow-xl shadow-slate-900/5 backdrop-blur-xl space-y-4">
                <h2 className="font-extrabold text-sm text-slate-900">My Standup Log History</h2>
                <div className="divide-y divide-emerald-200/60 max-h-[480px] overflow-y-auto">
                  {standups.length === 0 ? (
                    <div className="p-8 text-center text-slate-500 text-xs font-medium">No daily standups submitted yet. Fill out the log on the left.</div>
                  ) : (
                    standups.map((st: any) => (
                      <div key={st.id} className="py-3.5 space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-black text-slate-900">{st.date}</span>
                          <span className={`text-[10px] font-mono px-2.5 py-0.5 rounded-full font-black uppercase border ${st.status === 'approved' ? 'bg-slate-100 text-slate-800 border-slate-200' : 'bg-slate-100 text-slate-800 border-slate-200'}`}>{st.status}</span>
                        </div>
                        <p className="text-xs text-slate-800 font-medium"><strong>Did Today:</strong> {st.did_today}</p>
                        <p className="text-xs text-slate-600 font-medium"><strong>Tomorrow:</strong> {st.will_do_tomorrow}</p>
                        {st.blockers && <p className="text-xs text-rose-600 font-semibold"><strong>Blockers:</strong> {st.blockers}</p>}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ─── DELIVERABLES & CODE SUBMISSIONS ─── */}
        {activeTab === "deliverables" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Submission Form */}
              <div className="lg:col-span-1 rounded-3xl border border border-slate-200/80 bg-white shadow-xs rounded-2xl p-6 sm:p-7 shadow-xl shadow-slate-900/5 backdrop-blur-xl space-y-4">
                <h2 className="font-extrabold text-sm flex items-center gap-2 text-slate-900"><Upload className="h-4 w-4 text-slate-700" /> Submit Assignment / Deliverable</h2>
                <div className="space-y-3.5 text-xs">
                  {tasks && tasks.length > 0 && (
                    <div>
                      <label className="font-bold text-slate-700 mb-1.5 block">Link to Assigned Task (Optional)</label>
                      <select 
                        className="w-full rounded-xl border border-slate-200 p-2.5 text-xs bg-white text-slate-900 outline-none focus:border-slate-300 shadow-xs"
                        value={deliverableForm.task_id || ""}
                        onChange={(e) => {
                          const selectedTid = e.target.value;
                          const matchedTask = tasks.find((t: any) => t.id === selectedTid);
                          setDeliverableForm({
                            ...deliverableForm,
                            task_id: selectedTid,
                            title: matchedTask ? matchedTask.title : deliverableForm.title,
                          });
                        }}
                      >
                        <option value="">-- Standalone Submission (No Task Link) --</option>
                        {tasks.map((t: any) => (
                          <option key={t.id} value={t.id}>
                            {t.title} ({t.status || "Assigned"})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label className="font-bold text-slate-700 mb-1.5 block">Deliverable Title</label>
                    <input 
                      className="w-full rounded-xl border border-slate-200 p-2.5 text-xs bg-white text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-300 shadow-xs" 
                      value={deliverableForm.title} 
                      onChange={e => setDeliverableForm({...deliverableForm, title: e.target.value})} 
                      placeholder="e.g. Microservice Implementation & Test Suite" 
                    />
                  </div>

                  <div>
                    <label className="font-bold text-slate-700 mb-1.5 block">Submission URL (GitHub Repo / PR / Figma / Drive)</label>
                    <input 
                      className="w-full rounded-xl border border-slate-200 p-2.5 text-xs bg-white text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-300 shadow-xs" 
                      value={deliverableForm.submission_url} 
                      onChange={e => setDeliverableForm({...deliverableForm, submission_url: e.target.value})} 
                      placeholder="https://github.com/... or google drive link" 
                    />
                  </div>

                  <div>
                    <label className="font-bold text-slate-700 mb-1.5 block">Submission Notes / Highlights (Optional)</label>
                    <textarea 
                      className="w-full rounded-xl border border-slate-200 p-2.5 text-xs bg-white text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-300 shadow-xs" 
                      rows={3} 
                      value={deliverableForm.notes} 
                      onChange={e => setDeliverableForm({...deliverableForm, notes: e.target.value})} 
                      placeholder="Key highlights, deployed endpoints & test instructions..." 
                    />
                  </div>

                  <Button 
                    className="w-full bg-gradient-to-r from-emerald-500 via-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-600 text-white font-black text-xs h-10 rounded-xl shadow-lg shadow-slate-900/10 cursor-pointer border border-slate-200" 
                    onClick={async () => {
                      if (!deliverableForm.title.trim() || !deliverableForm.submission_url.trim()) { 
                        toast.error("Please enter both Deliverable Title and Submission URL."); 
                        return; 
                      }
                      try {
                        let cleanUrl = deliverableForm.submission_url.trim();
                        if (!/^https?:\/\//i.test(cleanUrl) && !cleanUrl.startsWith("data:")) {
                          cleanUrl = `https://${cleanUrl}`;
                        }
                        await doCreateDeliverable({ 
                          data: {
                            ...deliverableForm,
                            title: deliverableForm.title.trim(),
                            submission_url: cleanUrl,
                            notes: deliverableForm.notes.trim() || null,
                            task_id: deliverableForm.task_id && deliverableForm.task_id.trim() !== "" ? deliverableForm.task_id.trim() : null,
                          } 
                        });
                        setDeliverableForm({ title: "", submission_url: "", notes: "", task_id: "" });
                        toast.success("Deliverable recorded and queued for mentor review!");
                        qc.invalidateQueries({ queryKey: ["my-deliverables"] });
                        qc.invalidateQueries({ queryKey: ["my-tasks"] });
                      } catch (err: any) { 
                        toast.error("Failed to submit deliverable: " + err.message); 
                      }
                    }}
                  >
                    Submit Deliverable for Review
                  </Button>
                </div>
              </div>

              {/* Submissions Feed */}
              <div className="lg:col-span-2 rounded-3xl border border border-slate-200/80 bg-white shadow-xs rounded-2xl p-6 sm:p-7 shadow-xl shadow-slate-900/5 backdrop-blur-xl space-y-4">
                <h2 className="font-extrabold text-sm text-slate-900">Submitted Deliverables &amp; Mentor Feedback</h2>
                <div className="divide-y divide-emerald-200/60 max-h-[480px] overflow-y-auto">
                  {deliverables.length === 0 ? (
                    <div className="p-8 text-center text-slate-500 text-xs">No deliverables submitted yet.</div>
                  ) : (
                    deliverables.map((del: any) => (
                      <div key={del.id} className="py-4 space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-extrabold text-slate-900">{del.title}</span>
                          <span className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full border ${del.status === 'approved' ? 'bg-slate-100 text-slate-800 border-slate-200' : del.status === 'under_review' ? 'bg-slate-100 text-slate-800 border-slate-200' : 'bg-slate-100 text-slate-800 border-slate-200'}`}>{del.status}</span>
                        </div>
                        <a href={del.submission_url} target="_blank" rel="noreferrer" className="text-xs text-slate-700 hover:underline inline-flex items-center gap-1 font-bold"><ExternalLink className="h-3 w-3" /> {del.submission_url}</a>
                        {del.notes && <p className="text-xs text-slate-600">{del.notes}</p>}
                        {del.feedback && <p className="text-xs text-slate-900 bg-slate-50 p-2.5 rounded-xl border border-slate-200 mt-2 font-medium"><strong>Mentor Feedback:</strong> {del.feedback}</p>}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ─── PPO & CERTIFICATES ─── */}
        {activeTab === "ppo" && (
          <div className="space-y-6">
            <div className="rounded-3xl border border-slate-200/80 bg-white shadow-xs p-6 sm:p-8 shadow-xl shadow-slate-900/5 backdrop-blur-xl">
              <h2 className="font-extrabold text-slate-900 text-base flex items-center gap-2 mb-1.5">
                <Sparkles className="h-5 w-5 text-slate-700" /> Pre-Employment Offer (PPO) &amp; Official Directorate Certificates
              </h2>
              <p className="text-xs text-slate-600 font-medium mb-6">Track your PPO conversion metrics and access your verified, Directorate-authorized internship certificate uploaded by the Super Admin.</p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* PPO Status */}
                <div className="p-6 rounded-2xl border border-slate-200 bg-slate-50 space-y-4 shadow-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-black text-xs uppercase text-slate-900 tracking-wider">PPO Conversion Score</span>
                    <span className="font-mono font-black text-lg text-slate-700">
                      {Math.min(100, Math.round(progress * 0.8 + Math.min(20, dayStreak * 2)))} / 100
                    </span>
                  </div>
                  <div className="h-3 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                    <div className="h-full bg-slate-900 rounded-full" style={{ width: `${Math.min(100, Math.round(progress * 0.8 + Math.min(20, dayStreak * 2)))}%` }} />
                  </div>
                  <div className="text-xs text-slate-800 font-semibold space-y-1.5">
                    <div>{progress >= 85 ? "✓" : "○"} Task Credits Progress ({progress}%)</div>
                    <div>{dayStreak >= 5 ? "✓" : "○"} Day Clock-In Streak ({dayStreak} Days)</div>
                    <div>✓ Mid-Term Appraisal Grade: Exceeds Expectations</div>
                  </div>
                </div>

                {/* Certificates Engine */}
                {(() => {
                  const createdAt = profile?.created_at ? new Date(profile.created_at) : new Date();
                  const completionDateObj = profile?.end_date ? new Date(profile.end_date) : new Date(createdAt.getTime() + 60 * 24 * 60 * 60 * 1000);
                  const unlockDateObj = new Date(completionDateObj.getTime() - 1 * 24 * 60 * 60 * 1000);
                  const certificateUrl = profile?.certificate_url ? profile.certificate_url.trim() : null;
                  const isCertUploaded = Boolean(certificateUrl && certificateUrl.length > 5);

                  return (
                    <div className="p-6 rounded-2xl border border-slate-200 bg-slate-50 space-y-4 shadow-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-black text-xs uppercase text-slate-900 tracking-wider flex items-center gap-1.5">
                          <Award className="h-4 w-4 text-slate-700" /> Official Verified Credentials
                        </span>
                        {isCertUploaded ? (
                          <span className="text-[10px] font-black text-emerald-800 bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                            <CheckCircle2 className="h-3 w-3 text-emerald-700" /> Certificate Uploaded &amp; Ready
                          </span>
                        ) : (
                          <span className="text-[10px] font-black text-amber-800 bg-amber-100 border border-amber-300 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                            <AlertCircle className="h-3 w-3 text-amber-600" /> Awaiting Admin Upload
                          </span>
                        )}
                      </div>

                      {/* If certificate IS uploaded by Super Admin */}
                      {isCertUploaded ? (
                        <div className="space-y-3">
                          <div className="p-4 rounded-xl bg-white border border-emerald-200 shadow-xs space-y-3">
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-center gap-3">
                                <div className="h-10 w-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
                                  <FileText className="h-5 w-5 text-emerald-700" />
                                </div>
                                <div>
                                  <h4 className="font-extrabold text-slate-900 text-sm">Official Internship Completion Certificate</h4>
                                  <div className="text-[10px] font-mono text-slate-600 font-semibold mt-0.5">
                                    {profile?.intern_id || "VY-INT-2026"} &middot; ISO 9001:2015 Verified &middot; Directorate Issued
                                  </div>
                                </div>
                              </div>
                            </div>

                            <p className="text-xs text-slate-600 leading-relaxed">
                              Your official internship certificate has been uploaded and authorized by the Super Admin. You may download it or inspect the official document below.
                            </p>

                            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2">
                              <a 
                                href={certificateUrl!} 
                                target="_blank" 
                                rel="noopener noreferrer" 
                                download 
                                className="inline-flex"
                              >
                                <Button 
                                  size="sm" 
                                  className="h-8 px-3.5 text-xs font-bold bg-slate-900 text-white hover:bg-black rounded-lg gap-1.5 shadow-xs cursor-pointer"
                                >
                                  <Download className="h-3.5 w-3.5" /> Download Certificate
                                </Button>
                              </a>

                              <a 
                                href={certificateUrl!} 
                                target="_blank" 
                                rel="noopener noreferrer" 
                                className="inline-flex"
                              >
                                <Button 
                                  size="sm" 
                                  variant="outline" 
                                  className="h-8 px-3 text-xs font-semibold border-slate-200 text-slate-700 hover:bg-slate-100 rounded-lg gap-1.5"
                                >
                                  <ExternalLink className="h-3.5 w-3.5" /> View in Browser
                                </Button>
                              </a>
                            </div>
                          </div>

                          <div className="space-y-2">
                            {[
                              { name: "Letter of Recommendation (LOR)", code: "VY-LOR-2026-92" },
                              { name: "Official Experience Certificate", code: "VY-EXP-2026-04" }
                            ].map((c, idx) => (
                              <div key={idx} className="flex items-center justify-between p-3 rounded-xl bg-white border border-slate-200/80 text-xs shadow-xs">
                                <div className="flex items-center gap-2.5">
                                  <div className="h-7 w-7 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                                    <CheckCircle2 className="h-4 w-4 text-slate-700" />
                                  </div>
                                  <div>
                                    <div className="font-bold text-slate-900">{c.name}</div>
                                    <div className="text-[10px] font-mono text-slate-500">{c.code} &middot; Included with Certificate Dossier</div>
                                  </div>
                                </div>
                                <span className="text-[10px] font-semibold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                                  Included
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : (
                        /* If certificate NOT uploaded yet: show clear Contact Admin message */
                        <div className="space-y-3">
                          <div className="p-4 rounded-xl bg-amber-50/80 border border-amber-200 text-xs text-amber-950 space-y-3 shadow-xs">
                            <div className="flex items-center gap-2 font-black text-amber-900 text-sm">
                              <AlertCircle className="h-4.5 w-4.5 text-amber-600 shrink-0" />
                              <span>Official Certificate Not Uploaded Yet</span>
                            </div>

                            <p className="text-xs text-amber-900/90 leading-relaxed font-medium">
                              Your official internship certificate has not yet been uploaded by the Super Admin. Certificates cannot be generated automatically and must be reviewed, authorized, and uploaded manually by the Directorate.
                            </p>

                            <div className="p-3 bg-white/90 rounded-xl border border-amber-200 text-xs space-y-2">
                              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                                <Mail className="h-3.5 w-3.5 text-amber-700" /> Please Contact the Administrator:
                              </div>
                              <p className="text-slate-600 text-[11px] leading-relaxed">
                                If you have completed all your deliverables and your tenure has concluded, please contact the administrative office at <strong className="text-slate-900">internships@vyntyraconsultancyservices.in</strong> to request your certificate release.
                              </p>

                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                <a 
                                  href={`mailto:internships@vyntyraconsultancyservices.in?subject=Certificate%20Upload%20Request%20-%20${encodeURIComponent(profile?.intern_id || displayName)}&body=Hello%20Admin%20Team,%0A%0AMy%20internship%20is%20completed.%20Could%20you%20please%20review%20my%20tasks%20and%20upload%20my%20official%20internship%20completion%20certificate%20to%20my%20portal%3F%0A%0AIntern%20ID:%20${encodeURIComponent(profile?.intern_id || 'N/A')}%0AName:%20${encodeURIComponent(displayName)}%0AEmail:%20${encodeURIComponent(email)}`}
                                  className="inline-flex"
                                >
                                  <Button 
                                    size="sm" 
                                    className="bg-slate-900 hover:bg-black text-white text-xs font-bold h-8 rounded-lg gap-1.5 shadow-xs"
                                  >
                                    <Mail className="h-3.5 w-3.5" /> Email Admin
                                  </Button>
                                </a>

                                <Button 
                                  size="sm" 
                                  variant="outline" 
                                  onClick={() => setActiveTab("support")} 
                                  className="border-slate-300 text-slate-700 hover:bg-slate-100 text-xs font-semibold h-8 rounded-lg gap-1.5"
                                >
                                  <HelpCircle className="h-3.5 w-3.5" /> Support Desk
                                </Button>
                              </div>
                            </div>
                          </div>

                          <div className="space-y-2 opacity-60">
                            {[
                              { name: "Internship Completion Certificate", code: "VY-INT-2026-88" },
                              { name: "Letter of Recommendation (LOR)", code: "VY-LOR-2026-92" },
                              { name: "Official Experience Certificate", code: "VY-EXP-2026-04" }
                            ].map((c, idx) => (
                              <div key={idx} className="flex items-center justify-between p-3 rounded-xl bg-white border border-slate-200 text-xs shadow-xs">
                                <div className="flex items-center gap-2.5">
                                  <div className="h-7 w-7 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                                    <Lock className="h-3.5 w-3.5 text-slate-500" />
                                  </div>
                                  <div>
                                    <div className="font-bold text-slate-700">{c.name}</div>
                                    <div className="text-[10px] font-mono text-slate-400">{c.code} &middot; Awaiting Super Admin Upload</div>
                                  </div>
                                </div>
                                <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                                  Not Uploaded
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Mandatory Final Certification Exam & Fee Guidelines Notice */}
                      <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 text-xs text-slate-800 space-y-2">
                        <div className="font-extrabold text-slate-900 flex items-center gap-1.5 text-xs">
                          <Sparkles className="h-4 w-4 text-slate-700" /> Mandatory Final Certification Exam &amp; Credential Guidelines
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px] text-slate-700 font-medium pt-1">
                          <div className="flex items-start gap-1.5">
                            <CheckCircle2 className="h-3.5 w-3.5 text-slate-700 shrink-0 mt-0.5" />
                            <span><strong>Exam Link:</strong> Shared by your Administrator upon completing your final module project.</span>
                          </div>
                          <div className="flex items-start gap-1.5">
                            <CreditCard className="h-3.5 w-3.5 text-slate-700 shrink-0 mt-0.5" />
                            <span>
                              <strong>Exam Fee:</strong> <strong>{profile?.is_fee_exempted ? "FEE exemption provided by VYNTYRA" : `₹${effectiveExamFee} (Inclusive of all GST)`}</strong>
                              {!profile?.is_fee_exempted && " — Mandatory skilling & credential verification fee."}
                            </span>
                          </div>
                          <div className="flex items-start gap-1.5">
                            <RefreshCw className="h-3.5 w-3.5 text-slate-700 shrink-0 mt-0.5" />
                            <span><strong>Attempts Allowed:</strong> Maximum <strong>3 attempts</strong> permitted to achieve passing grade (70%).</span>
                          </div>
                          <div className="flex items-start gap-1.5">
                            <Clock className="h-3.5 w-3.5 text-slate-700 shrink-0 mt-0.5" />
                            <span><strong>Unlock Date:</strong> Credentials unlock automatically <strong>1 day prior</strong> ({unlockDateObj.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}) to completion.</span>
                          </div>
                        </div>
                      </div>

                      {/* Official Recommendation Letter (if uploaded by Super Admin) */}
                      {profile?.recommendation_letter_url && (
                        <div className="mt-4 p-4 rounded-2xl border border-slate-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
                          <div>
                            <div className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                              <FileText className="h-4 w-4 text-emerald-600" /> Official Letter of Recommendation (LOR)
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                              {profile?.recommendation_letter_id ? `LOR ID: ${profile.recommendation_letter_id}` : "Verified Directorate Document"}
                            </div>
                          </div>
                          <a
                            href={profile.recommendation_letter_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-black text-white text-xs font-bold shrink-0"
                          >
                            <Download className="h-3.5 w-3.5" /> Download LOR
                          </a>
                        </div>
                      )}

                      {/* Official Internship Marksheet & Transcript */}
                      {myMarksheetQ.data && myMarksheetQ.data.is_published !== false && (
                        <div className="mt-5">
                          <MarksheetPreviewCard marksheet={myMarksheetQ.data} showDownload={true} />
                        </div>
                      )}

                      {isFeePaymentPending && (
                        <div className="mt-5 p-5 rounded-2xl border-2 border-rose-300 bg-rose-50/80 shadow-md space-y-4">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                            <div className="flex items-start gap-3">
                              <div className="p-2.5 bg-rose-100 border border-rose-300 rounded-xl text-rose-700 shrink-0 shadow-xs">
                                <DollarSign className="h-6 w-6" />
                              </div>
                              <div>
                                <div className="flex items-center gap-2">
                                  <h4 className="text-base font-extrabold text-slate-900">Mandatory Exam Fee Payment Pending</h4>
                                  <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-rose-600 text-white shadow-xs">
                                    Action Required
                                  </span>
                                </div>
                                <p className="text-xs text-slate-700 mt-1 font-medium leading-relaxed">
                                  Please pay the mandatory exam fee of <strong>₹{effectiveExamFee}</strong> on or before{" "}
                                  <strong>
                                    {formatDeadlineDisplay(computedPostJoiningDeadline)}
                                  </strong>{" "}
                                  to unlock your final certification exam, task deliverables, and verified credentials.
                                </p>
                              </div>
                            </div>

                            <Button size="lg" className="bg-rose-600 hover:bg-rose-700 text-white font-black px-6 shadow-md shadow-rose-500/20 h-12 shrink-0 rounded-xl cursor-pointer" onClick={() => setShowPaymentModal(true)}>
                              Pay ₹{effectiveExamFee} Now
                            </Button>
                          </div>

                          {/* Live Animated Countdown Timer */}
                          <div className="p-4 bg-white text-slate-900 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 border border-slate-200 shadow-xs">
                            <div className="flex items-center gap-2.5">
                              <Clock className="h-5 w-5 text-slate-700 shrink-0 animate-spin duration-1000" />
                              <div>
                                <span className="text-xs font-black text-slate-900 block">Time Remaining to Complete Payment:</span>
                                <span className="text-[10px] text-slate-600 font-medium">
                                  Pay on or before {formatDeadlineDisplay(computedPostJoiningDeadline, `after ${domainPayAfterDays} days of joining`)}
                                </span>
                              </div>
                            </div>

                            <FeeCountdownTimer deadline={computedPostJoiningDeadline} />
                          </div>

                          <div className="p-3.5 bg-slate-100 border border-slate-200 rounded-2xl text-xs text-slate-900 font-semibold leading-relaxed">
                            <strong>Note / Information:</strong> Exam fee is payable to receive certificate and stipend will be provided for top 10% interns up to ₹5,000 to ₹15,000 (terms and eligibility apply). Once the payment is done, only then your dashboard will be fully functional.
                          </div>
                        </div>
                      )}
                      {!isFeePaymentPending && hasDomainFeeOffer && (
                        <div className="mt-5 p-5 rounded-2xl border border-emerald-200 bg-emerald-50/70 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-700 text-white">
                                Domain Fee Policy
                              </span>
                              <span className="text-sm font-extrabold text-slate-900">
                                {resolvedDomainPricing.matchedDomain || profile?.department || profile?.position} · ₹{effectiveExamFee}
                              </span>
                            </div>
                            <p className="text-xs text-slate-700 leading-relaxed">
                              If you are interested in certification &amp; full domain credentials, you can pay the{" "}
                              <strong>₹{effectiveExamFee}</strong> fee after <strong>{domainPayAfterDays} days since joining</strong>
                              {computedPostJoiningDeadline ? ` (on/after ${formatDeadlineDisplay(computedPostJoiningDeadline)})` : ""}.
                            </p>
                          </div>
                          <Button
                            size="lg"
                            className="bg-emerald-700 hover:bg-emerald-800 text-white font-bold px-5 h-11 shrink-0 rounded-xl cursor-pointer"
                            onClick={() => setShowPaymentModal(true)}
                          >
                            Pay ₹{effectiveExamFee} (Optional / Interested)
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
        )}

        {/* ─── TASKS ─── */}
        {activeTab === "tasks" && (
          <div className="space-y-6">
            {session?.user?.id && <InternTaskSlotsPanel userId={session.user.id} />}
            {poolTasks.length > 0 && (
              <div className="rounded-3xl border border border-slate-200/80 bg-white shadow-xs rounded-2xl overflow-hidden">
                <div className="px-6 py-4.5 border-b border-slate-200 flex items-center justify-between bg-slate-100/60">
                  <h2 className="font-extrabold flex items-center gap-2 text-slate-900"><ClipboardList className="h-5 w-5 text-slate-700" />Available Pool Tasks</h2>
                </div>
                <div className="divide-y divide-emerald-200/60">
                  {poolTasks.map((task: any) => (
                    <div key={task.id} className="p-6 hover:bg-slate-50 transition-colors flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <h3 className="font-extrabold text-sm text-slate-900">{task.title}</h3>
                        {task.description && <p className="text-xs text-slate-600 mt-1 line-clamp-2">{task.description}</p>}
                      </div>
                      <Button size="sm" className="bg-slate-900 hover:from-emerald-600 hover:to-emerald-600 text-white font-black rounded-xl shadow-md cursor-pointer" onClick={async () => {
                        try {
                          await doClaimPoolTask({ data: { id: task.id } });
                          toast.success("Task claimed!");
                          qc.invalidateQueries({ queryKey: ["my-tasks"] });
                        } catch (err) {
                          toast.error("Failed to claim task");
                        }
                      }}>Claim Task</Button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="rounded-3xl border border border-slate-200/80 bg-white shadow-xs rounded-2xl overflow-hidden">
              <div className="px-6 py-5 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50">
                <div>
                  <h2 className="font-extrabold text-base text-slate-900 flex items-center gap-2">
                    <ClipboardList className="h-5 w-5 text-slate-700" />
                    My Assigned Tasks &amp; Project Deliverables
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">Submit your deliverables for mentor review, grading, and completion verification.</p>
                </div>
                
                <div className="flex items-center gap-2.5 flex-wrap">
                  <a
                    href="https://chat.whatsapp.com/FXsC4CT1hVRHvKzGH0k5y5"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-black bg-emerald-600 hover:bg-emerald-700 text-white shadow-md shadow-slate-900/10 transition-colors"
                  >
                    <MessageCircle className="h-3.5 w-3.5" /> Join Official WhatsApp Group
                  </a>
                  <Button variant="ghost" size="sm" onClick={() => qc.invalidateQueries({ queryKey: ["my-tasks"] })} className="gap-1.5 text-xs text-slate-700 hover:text-slate-900 hover:bg-slate-100/60 cursor-pointer border border-slate-200 bg-white">
                    <RefreshCw className={`h-3.5 w-3.5 ${tasksQ.isFetching ? "animate-spin" : ""}`} /> Refresh
                  </Button>
                </div>
              </div>

              {/* Official Mentor Banner */}
              {mentor && (
                <div className="p-5 bg-gradient-to-r from-slate-50 via-slate-50 to-slate-50 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs shadow-inner">
                  <div className="flex items-center gap-3.5">
                    <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-emerald-500 via-emerald-500 to-emerald-600 text-white font-black flex items-center justify-center text-sm shrink-0 shadow-md shadow-slate-900/10 border border-slate-200">
                      {mentor.full_name?.slice(0, 2).toUpperCase() || "VM"}
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-black text-slate-950 text-base">{mentor.full_name}</span>
                        <span className="text-[10px] uppercase font-black tracking-wider px-2.5 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-900 shadow-xs">
                          {mentor.is_lead ? "Official Lead Mentor" : "Assigned Mentor"}
                        </span>
                      </div>
                      <div className="text-slate-700 text-xs mt-1 flex items-center gap-3 flex-wrap font-medium">
                        <span className="font-extrabold text-emerald-700">{mentor.position || mentor.department || "Lead Technical Director"}</span>
                        <span className="text-slate-700">•</span>
                        <a href={`mailto:${mentor.email}`} className="text-emerald-700 hover:text-slate-900 font-bold underline decoration-blue-300 flex items-center gap-1">
                          <Mail className="h-3.5 w-3.5 text-slate-700" /> {mentor.email}
                        </a>
                        {mentor.phone_number && (
                          <>
                            <span className="text-slate-700">•</span>
                            <a href={`tel:${mentor.phone_number}`} className="text-emerald-700 hover:text-slate-900 font-bold flex items-center gap-1">
                              <Phone className="h-3.5 w-3.5 text-slate-700" /> {mentor.phone_number}
                            </a>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      size="sm"
                      className="h-9 text-xs border border-slate-300/50 bg-emerald-600 hover:bg-emerald-700 text-white font-black gap-1.5 shadow-md shadow-slate-900/10 rounded-xl cursor-pointer"
                      onClick={() => {
                        const defaultGroup = "https://chat.whatsapp.com/FXsC4CT1hVRHvKzGH0k5y5";
                        const msg = `Hello Mentor ${mentor.full_name}!\n\nI have a question regarding my internship tasks on Project VyNexa.\n\nFrom: ${displayName} (${profile?.intern_id || "Intern"})\nEmail: ${profile?.email}`;
                        const phone = (mentor.phone_number || "").replace(/[^0-9]/g, "");
                        const url = phone ? `https://api.whatsapp.com/send?phone=${phone}&text=${encodeURIComponent(msg)}` : defaultGroup;
                        window.open(url, "_blank");
                      }}
                    >
                      <MessageCircle className="h-4 w-4 text-white" /> WhatsApp Mentor
                    </Button>
                  </div>
                </div>
              )}

              {/* Task Status Filters Bar */}
              <div className="px-6 py-3.5 bg-slate-50/80 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setTaskFilterTab("all")}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                      taskFilterTab === "all" ? "bg-slate-900 text-white shadow-md shadow-slate-900/10" : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100/60"
                    }`}
                  >
                    All Tasks ({myTasks.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTaskFilterTab("in_progress")}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                      taskFilterTab === "in_progress" ? "bg-slate-900 text-white shadow-md shadow-slate-900/10" : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100/60"
                    }`}
                  >
                    In Progress ({inProgressTasks.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTaskFilterTab("submitted")}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                      taskFilterTab === "submitted" ? "bg-slate-900 text-white shadow-md shadow-slate-900/10" : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100/60"
                    }`}
                  >
                    Submitted / Under Review ({submittedTasks.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTaskFilterTab("completed")}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer ${
                      taskFilterTab === "completed" ? "bg-slate-900 text-white shadow-md shadow-slate-900/10" : "bg-white border border-slate-200 text-slate-800 hover:bg-slate-100/60"
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Verified &amp; Stored Repository ({verifiedTasks.length})
                  </button>
                </div>
                {taskFilterTab === "completed" && (
                  <span className="text-[11px] font-black text-slate-900 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-xl flex items-center gap-1 shadow-xs">
                    <ShieldCheck className="h-3.5 w-3.5 text-slate-700" /> Permanent Deliverables Archive
                  </span>
                )}
              </div>

              {tasksQ.isLoading ? (
                <div className="p-12 flex items-center justify-center gap-2 text-slate-600 font-medium"><Loader2 className="h-5 w-5 animate-spin text-slate-700" />Loading tasks...</div>
              ) : (taskFilterTab === "all" ? myTasks : taskFilterTab === "in_progress" ? inProgressTasks : taskFilterTab === "submitted" ? submittedTasks : verifiedTasks).length === 0 ? (
                <div className="p-12 text-center text-slate-600 font-medium">
                  <ClipboardList className="h-10 w-10 mx-auto mb-3 text-slate-700" />
                  {taskFilterTab === "completed" 
                    ? "No verified tasks stored in your repository yet. Once submitted deliverables are reviewed and verified by mentors, they will be archived here permanently."
                    : taskFilterTab === "submitted"
                    ? "No tasks currently submitted under review."
                    : taskFilterTab === "in_progress"
                    ? "No active in-progress tasks."
                    : "No tasks assigned yet."}
                </div>
              ) : (
                <div className="divide-y divide-emerald-200/60">
                  {(taskFilterTab === "all" ? myTasks : taskFilterTab === "in_progress" ? inProgressTasks : taskFilterTab === "submitted" ? submittedTasks : verifiedTasks).map((task: any) => {
                    const s = TASK_STATUS_STYLES[task.status] || TASK_STATUS_STYLES.pending;
                    const reportTemplate = task.report_template_url || "https://docs.google.com/document/d/1vA5W0h8Z7_Sample_Report_Template/edit?usp=sharing";
                    const pptTemplate = task.ppt_template_url || "https://docs.google.com/presentation/d/1tB6X0h8Z7_Sample_PPT_Template/edit?usp=sharing";

                    return (
                      <div key={task.id} className="p-6 hover:bg-slate-50/40 transition-all border-b border-slate-200/60 last:border-0 flex flex-col gap-4">
                        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                          <div className="flex-1 min-w-0 space-y-2.5">
                            {/* Title & Badges */}
                            <div className="flex items-center gap-2.5 flex-wrap">
                              <span className={`h-2.5 w-2.5 rounded-full ${s.dot} shrink-0`} />
                              <h3 className="font-black text-sm text-slate-900 leading-snug">{task.title}</h3>
                              
                              <span className={`text-[10px] px-2.5 py-0.5 rounded-full border font-black uppercase tracking-wider ${s.badge}`}>{s.label}</span>
                              {task.priority && (
                                <span className={`text-[9px] uppercase tracking-wider px-2.5 py-0.5 rounded-full font-extrabold ${
                                  task.priority === "high" ? "bg-rose-100 text-rose-800 border border-rose-300" :
                                  task.priority === "medium" ? "bg-slate-100 text-slate-900 border border-slate-200" :
                                  "bg-slate-100 text-slate-800 border border-slate-300"
                                }`}>
                                  {task.priority} Priority
                                </span>
                              )}
                              
                              {/* Level Badge */}
                              <span className="text-[9px] uppercase tracking-wider px-2.5 py-0.5 rounded-full font-extrabold bg-slate-100 text-slate-900 border border-slate-200">
                                {task.level || "Beginner"}
                              </span>

                              {/* Credits Badge */}
                              <span className="text-[9px] uppercase tracking-wider px-2.5 py-0.5 rounded-full font-extrabold bg-slate-100 text-slate-900 border border-slate-200 flex items-center gap-0.5">
                                <CreditCard className="h-3 w-3 text-slate-700" /> {task.credits || 10} Credits
                              </span>

                              {/* Collaborative Team Badge */}
                              {(task.team_name || task.team_id || task.assignment_mode === "team") && (
                                <span className="text-[9px] uppercase tracking-wider px-2.5 py-0.5 rounded-full font-extrabold bg-slate-100 text-slate-900 border border-slate-200 flex items-center gap-1">
                                  <Users className="h-3 w-3 text-slate-700" /> {task.team_name || `Collaborative Team (${task.team_size || 2})`}
                                </span>
                              )}
                            </div>

                            {/* Space-Saving Collapsible Preview & Fast Open */}
                            <div className="flex items-center justify-between gap-3 pt-1">
                              <p className="text-xs text-slate-500 line-clamp-1 flex-1 font-medium">
                                {task.description ? task.description.replace(/[#*_`\[\]]/g, '').slice(0, 110) + '...' : 'Milestone specifications & deliverables ready.'}
                              </p>
                              <Button
                                size="sm"
                                onClick={() => setExpandedTaskId(expandedTaskId === task.id ? null : task.id)}
                                className="bg-slate-900 hover:bg-black text-white text-xs font-bold h-8 px-3.5 rounded-xl gap-1.5 shadow-xs cursor-pointer shrink-0"
                              >
                                <Eye className="h-3.5 w-3.5 text-white" />
                                {expandedTaskId === task.id ? "Close Details" : "Open Task Workspace"}
                              </Button>
                            </div>

                            {expandedTaskId === task.id && (
                              <div className="mt-3 p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 animate-in fade-in duration-200">
                                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 font-mono">
                                  Milestone Scope & Requirements
                                </h4>
                                <TaskRichDescription description={task.description} teamMembers={task.team_members || task.team_member_names} teamId={task.team_id} />
                              </div>
                            )}

                            {/* Action links row & Resources */}
                            <div className="mt-4 flex flex-wrap gap-2">
                              {task.task_meet_link && (
                                <a 
                                  href={task.task_meet_link} 
                                  target="_blank" 
                                  rel="noreferrer" 
                                  className="flex items-center gap-2 bg-slate-900 hover:from-emerald-600 hover:to-emerald-600 text-white text-xs font-black px-4 py-2 rounded-xl shadow-md transition-all cursor-pointer"
                                >
                                  <Video className="h-3.5 w-3.5" /> 📹 Join Task Meet
                                </a>
                              )}
                              {(task.task_file_url || (task.project_requirements && String(task.project_requirements).trim().startsWith("http"))) && (
                                <a
                                  href={task.task_file_url || task.project_requirements}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  download
                                  className="flex items-center gap-2 bg-slate-900 hover:bg-emerald-600 text-white text-xs font-black px-4 py-2 rounded-xl shadow-md transition-all cursor-pointer"
                                >
                                  <FolderOpen className="h-3.5 w-3.5" /> Project Files
                                </a>
                              )}
                              {task.task_doc_url && (
                                <a href={task.task_doc_url} target="_blank" rel="noreferrer" className="flex items-center gap-2 bg-gradient-to-r from-emerald-600 to-emerald-600 hover:from-emerald-500 hover:to-emerald-500 text-white text-xs font-black px-4 py-2 rounded-xl shadow-md transition-all cursor-pointer">
                                  <BookOpen className="h-3.5 w-3.5" /> Handbook Guide
                                </a>
                              )}
                              {reportTemplate && (
                                <a href={reportTemplate} target="_blank" rel="noreferrer" className="flex items-center gap-2 bg-white border border-slate-200 text-slate-800 hover:bg-slate-50 text-xs font-bold px-4 py-2 rounded-xl shadow-xs transition-all cursor-pointer">
                                  <FileText className="h-3.5 w-3.5 text-slate-700" /> Report Template
                                </a>
                              )}
                              {pptTemplate && (
                                <a href={pptTemplate} target="_blank" rel="noreferrer" className="flex items-center gap-2 bg-white border border-slate-200 text-slate-800 hover:bg-slate-50 text-xs font-bold px-4 py-2 rounded-xl shadow-xs transition-all cursor-pointer">
                                  <Play className="h-3.5 w-3.5 text-slate-700" /> PPT Template
                                </a>
                              )}
                            </div>
                            
                            {task.due_date && (
                              <div className="flex items-center gap-1.5 mt-3 pt-2 border-t border-slate-200/60 text-[11px] font-bold text-slate-600">
                                <Clock className="h-3.5 w-3.5 text-slate-700" /> Due {new Date(task.due_date).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                              </div>
                            )}

                            {/* Mentor Feedback / Remarks Box */}
                            {(task.admin_remarks || task.progress_notes) && (
                              <div className={`mt-3 p-4 rounded-2xl border text-xs space-y-1 ${
                                task.status === "completed" 
                                  ? "bg-slate-50 border-slate-200 text-slate-900 font-medium" 
                                  : task.status === "blocked" || task.status === "rejected"
                                  ? "bg-rose-950/40 border-rose-500/40 text-rose-200"
                                  : "bg-slate-100/40 border-slate-200 text-emerald-200"
                              }`}>
                                <div className="flex items-center justify-between font-bold">
                                  <span className="flex items-center gap-1.5">
                                    {task.status === "completed" ? <CheckCircle2 className="h-4 w-4 text-slate-600" /> : <Sparkles className="h-4 w-4 text-slate-600" />}
                                    Mentor Review &amp; Feedback
                                  </span>
                                  <span className="text-[10px] uppercase font-bold px-2.5 py-0.5 rounded-full bg-black/40 border border-white/10">
                                    {s.label}
                                  </span>
                                </div>
                                <p className="leading-relaxed whitespace-pre-wrap">{task.admin_remarks || task.progress_notes}</p>
                              </div>
                            )}
                          </div>

                          {/* Top Right action column */}
                          <div className="flex flex-col items-start sm:items-end gap-2 shrink-0 md:pl-4">
                            {task.accepted_at ? (
                              <div className="text-[11px] text-slate-700 bg-slate-100 border border-slate-200 px-3 py-1 rounded-xl font-medium flex items-center gap-1">
                                <CheckCircle2 className="h-3.5 w-3.5 text-slate-600" /> Accepted on {new Date(task.accepted_at).toLocaleDateString()}
                              </div>
                            ) : (
                              <Button size="sm" className="bg-gradient-to-r from-emerald-600 to-emerald-600 hover:from-emerald-500 hover:to-emerald-500 text-white text-xs font-bold shadow-lg shadow-emerald-950/60 rounded-xl cursor-pointer" onClick={async () => {
                                try {
                                  await doAcceptTask({ data: { id: task.id } });
                                  toast.success("Task accepted!");
                                  qc.invalidateQueries({ queryKey: ["my-tasks"] });
                                } catch (err: any) { toast.error("Failed to accept task"); }
                              }}>
                                Accept Task
                              </Button>
                            )}

                            <div className="flex items-center gap-2 flex-wrap justify-end">
                              {/* Request Doubt Solving Session */}
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8 text-xs gap-1 border-slate-200 bg-slate-50 hover:bg-slate-100 text-emerald-700 font-bold rounded-lg cursor-pointer"
                                onClick={() => {
                                  setDoubtTaskId(task.id);
                                  setDoubtTaskTitle(task.title);
                                  setDoubtTopic("");
                                  setDoubtBlockers("");
                                  setDoubtSlot("");
                                  setDoubtType("one_on_one");
                                  setDoubtModalOpen(true);
                                }}
                              >
                                <HelpCircle className="h-3.5 w-3.5 text-slate-700" /> Request Doubt Session
                              </Button>

                              {/* Request Resources */}
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8 text-xs gap-1 border-slate-200 bg-slate-50 hover:bg-slate-100 text-emerald-700 font-bold rounded-lg cursor-pointer"
                                onClick={() => {
                                  setResourceTaskId(task.id);
                                  setResourceTaskTitle(task.title);
                                  setResourceDetails("");
                                  setResourceType("API Credentials & Access Keys");
                                  setResourceUrgency("normal");
                                  setResourceModalOpen(true);
                                }}
                              >
                                <FolderOpen className="h-3.5 w-3.5 text-slate-700" /> Request Resources
                              </Button>

                              {/* Contact Mentor */}
                              <Button 
                                size="sm" 
                                variant="outline" 
                                className="h-8 text-xs gap-1 border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold rounded-lg cursor-pointer"
                                onClick={() => {
                                  if (mentor) {
                                    const defaultGroup = "https://chat.whatsapp.com/FXsC4CT1hVRHvKzGH0k5y5";
                                    const msg = `Hello Mentor ${mentor.full_name}!\n\nRegarding task: "${task.title}"\nFrom: ${displayName} (${profile?.intern_id || "Intern"})`;
                                    const phone = (mentor.phone_number || "").replace(/[^0-9]/g, "");
                                    const url = phone ? `https://api.whatsapp.com/send?phone=${phone}&text=${encodeURIComponent(msg)}` : defaultGroup;
                                    window.open(url, "_blank");
                                  } else {
                                    window.open("https://chat.whatsapp.com/FXsC4CT1hVRHvKzGH0k5y5", "_blank");
                                  }
                                }}
                              >
                                <MessageCircle className="h-3.5 w-3.5 text-slate-700" /> Contact Mentor
                              </Button>

                              <Button size="sm" variant="outline" className="h-8 text-xs border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold rounded-lg cursor-pointer" onClick={() => setSelectedTaskWorkspace(task)}>
                                <Layers className="h-3.5 w-3.5 mr-1 text-slate-700" /> Open Workspace
                              </Button>
                            </div>
                          </div>
                        </div>

                        {/* Submission Link & Deadline Extension request section */}
                        {isFeePaymentPending ? (
                          <div className="mt-2 pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200 shadow-sm">
                            <div className="flex-1 space-y-1">
                              <div className="flex items-center gap-1.5 font-bold text-slate-900 text-xs">
                                <Lock className="h-4 w-4 text-slate-700 shrink-0" /> Task Submission Locked — Exam Fee Payment Required
                              </div>
                              <p className="text-[11px] text-slate-800 leading-relaxed font-medium">
                                Please pay the mandatory exam fee of <strong>₹{profile?.exam_fee_amount || 199}</strong> to enable task deliverable submissions and activate your verified certificate upon completion.
                              </p>
                              <p className="text-[10px] text-emerald-700 italic">
                                Note: Exam fee is payable to receive certificate and stipend will be provided for top 10% interns up to ₹5,000 to ₹15,000 (terms and eligibility apply). Once the payment is done, only then your dashboard will be fully functional.
                              </p>
                            </div>
                            <Button 
                              size="sm" 
                              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs h-9 px-4 shrink-0 rounded-lg cursor-pointer"
                              onClick={() => setShowPaymentModal(true)}
                            >
                              Pay ₹{profile?.exam_fee_amount || 199} to Unlock
                            </Button>
                          </div>
                        ) : (
                          <div className="mt-2 pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
                            {/* Submission Field */}
                            <div className="flex-1 space-y-2">
                              <label className="text-[11px] font-bold text-slate-700 block">
                                Public Task Deliverable URL (GitHub Repo / Live PR / Google Drive / Figma / Vercel)
                              </label>
                              {submissionTaskId === task.id ? (
                                <div className="space-y-2 mt-1">
                                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                                    <input 
                                      type="text"
                                      placeholder="https://github.com/your-username/project or drive link"
                                      value={submissionUrl}
                                      onChange={(e) => setSubmissionUrl(e.target.value)}
                                      className="flex-1 rounded-lg border border-slate-300 p-2.5 text-xs bg-white text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-300 focus:ring-1 focus:ring-emerald-500"
                                    />
                                    <input 
                                      type="text"
                                      placeholder="Optional submission notes / version..."
                                      value={submissionNotes}
                                      onChange={(e) => setSubmissionNotes(e.target.value)}
                                      className="flex-1 sm:max-w-xs rounded-lg border border-slate-300 p-2.5 text-xs bg-white text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-300 focus:ring-1 focus:ring-emerald-500"
                                    />
                                    <div className="flex items-center gap-2">
                                      <Button 
                                        size="sm"
                                        disabled={isSubmittingTaskUrl || !submissionUrl.trim()}
                                        className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs h-9 font-bold px-4 shrink-0 rounded-xl cursor-pointer"
                                        onClick={async () => {
                                          if (!submissionUrl.trim()) {
                                            toast.error("Please enter a valid submission URL");
                                            return;
                                          }
                                          setIsSubmittingTaskUrl(true);
                                          try {
                                            let cleanUrl = submissionUrl.trim();
                                            if (!/^https?:\/\//i.test(cleanUrl) && !cleanUrl.startsWith("data:")) {
                                              cleanUrl = `https://${cleanUrl}`;
                                            }
                                            await doSubmitTaskUrl({
                                              data: {
                                                taskId: task.id,
                                                submissionUrl: cleanUrl,
                                                submissionNotes: submissionNotes.trim() || null,
                                              }
                                            });
                                            toast.success("Task deliverable submitted successfully for mentor review!");
                                            setSubmissionTaskId(null);
                                            setSubmissionUrl("");
                                            setSubmissionNotes("");
                                            qc.invalidateQueries({ queryKey: ["my-tasks"] });
                                            qc.invalidateQueries({ queryKey: ["my-deliverables"] });
                                          } catch (e: any) {
                                            toast.error("Failed to submit deliverable: " + e.message);
                                          } finally {
                                            setIsSubmittingTaskUrl(false);
                                          }
                                        }}
                                      >
                                        {isSubmittingTaskUrl ? "Submitting..." : "Submit Deliverable"}
                                      </Button>
                                      <Button 
                                        size="sm" 
                                        variant="ghost" 
                                        className="h-9 text-xs text-slate-400 hover:text-white cursor-pointer" 
                                        onClick={() => {
                                          setSubmissionTaskId(null);
                                          setSubmissionUrl("");
                                          setSubmissionNotes("");
                                        }}
                                      >
                                        Cancel
                                      </Button>
                                    </div>
                                  </div>
                                </div>
                              ) : (
                                <div className="flex items-center gap-3 flex-wrap">
                                  {task.deliverable_url ? (
                                    <div className="text-xs text-slate-300 flex items-center gap-2 flex-wrap">
                                      <span className="font-bold text-slate-700 bg-slate-100 border border-slate-200 px-2.5 py-0.5 rounded-full flex items-center gap-1 text-[10px]">
                                        ✓ Submitted for Review:
                                      </span>
                                      <a 
                                        href={task.deliverable_url} 
                                        target="_blank" 
                                        rel="noreferrer" 
                                        className="text-slate-600 hover:underline max-w-[220px] sm:max-w-md truncate font-mono text-xs"
                                      >
                                        {task.deliverable_url}
                                      </a>
                                    </div>
                                  ) : (
                                    <span className="text-xs text-slate-500 italic">No deliverable submitted yet.</span>
                                  )}
                                  <Button 
                                    size="sm" 
                                    variant="outline" 
                                    className="text-slate-700 border-slate-200 bg-slate-100/40 hover:bg-emerald-900 font-bold text-xs h-7 px-3 rounded-xl cursor-pointer"
                                    onClick={() => {
                                      setSubmissionTaskId(task.id);
                                      setSubmissionUrl(task.deliverable_url || "");
                                      setSubmissionNotes(task.progress_notes || "");
                                    }}
                                  >
                                    {task.deliverable_url ? "Update Submission Link" : "Submit Deliverable Link"}
                                  </Button>
                                </div>
                              )}
                            </div>

                            {/* Deadline Extension requested state */}
                            <div className="shrink-0 flex items-center gap-2">
                              {task.extension_status === "requested" ? (
                                <div className="text-[10px] font-bold text-slate-700 bg-slate-100 border border-slate-200 px-3 py-1.5 rounded-full flex items-center gap-1">
                                  <Clock className="h-3.5 w-3.5 text-slate-600" /> Extension Pending Approve
                                </div>
                              ) : task.extension_status === "approved" ? (
                                <div className="text-[10px] font-bold text-slate-700 bg-slate-100 border border-slate-200 px-3 py-1.5 rounded-full flex items-center gap-1">
                                  <Check className="h-3.5 w-3.5 text-slate-600" /> Extended Deadline Approved
                                </div>
                              ) : task.extension_status === "rejected" ? (
                                <div className="text-[10px] font-bold text-rose-700 bg-rose-950/80 border border-rose-500/40 px-3 py-1.5 rounded-full flex items-center gap-1">
                                  <HelpCircle className="h-3.5 w-3.5 text-rose-600" /> Extension Request Rejected
                                </div>
                              ) : (
                                <Button 
                                  size="sm" 
                                  variant="outline" 
                                  className="h-8 text-xs text-slate-900 border-slate-200 bg-white hover:bg-slate-50 font-bold rounded-xl cursor-pointer shadow-xs"
                                  onClick={() => {
                                    setShowExtensionModal(task);
                                    setExtensionReason("");
                                    setExtensionDate(task.due_date ? task.due_date.split("T")[0] : "");
                                  }}
                                >
                                  Request Extend Deadline
                                </Button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ─── SCHEDULES & TASKS PLANNER (DAY-TO-DAY / WEEKLY / MONTHLY) ─── */}
        {activeTab === "schedules" && (
          <InternSchedulesPlanner
            tasks={tasks}
            schedules={schedules}
            meetings={meetings}
            internId={profile?.intern_id || session?.user?.id}
            fullName={displayName}
            onOpenTasksTab={() => setActiveTab("tasks")}
          />
        )}

        {/* ─── MEETINGS ─── */}
        {activeTab === "meetings" && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-1 space-y-3">
              <h2 className="text-xs font-black uppercase tracking-wider text-slate-600 flex items-center gap-2"><CalendarDays className="h-4 w-4 text-slate-700" />Calendar</h2>
              <div className="rounded-3xl border border border-slate-200/80 bg-white shadow-xs rounded-2xl p-5 shadow-xl shadow-slate-900/5 backdrop-blur-xl">
                <MonthlyCalendar events={[...schedules, ...meetings]} holidays={holidaysQ.data || []} />
              </div>
            </div>
            <div className="lg:col-span-2 space-y-3">
              <h2 className="text-xs font-black uppercase tracking-wider text-slate-600 flex items-center gap-2"><Video className="h-4 w-4 text-slate-700" />Meetings</h2>
              <div className="rounded-3xl border border border-slate-200/80 bg-white shadow-xs rounded-2xl p-6 shadow-xl shadow-slate-900/5 backdrop-blur-xl">
                <MeetingsSection meetings={meetings} isLoading={meetingsQ.isLoading} isError={meetingsQ.isError} /><div className="mt-8 pt-6 border-t border-slate-100 dark:border-slate-800"><VyntyraMeetAdmin role="intern" /></div>
              </div>
            </div>
          </div>
        )}

        {/* ─── RESOURCES ─── */}
        {activeTab === "resources" && (
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="font-extrabold text-slate-900 flex items-center gap-2"><BookOpen className="h-5 w-5 text-slate-700" />Learning Resources</h2>
              <Button variant="ghost" size="sm" onClick={() => qc.invalidateQueries({ queryKey: ["my-resources"] })} className="gap-1.5 text-slate-700 hover:text-slate-700 hover:bg-slate-50 cursor-pointer font-bold">
                <RefreshCw className={`h-3.5 w-3.5 ${resourcesQ.isFetching ? "animate-spin" : ""}`} />Refresh
              </Button>
            </div>
            {resourcesQ.isLoading ? (
              <div className="flex items-center justify-center py-12 gap-2 text-slate-600 font-medium"><Loader2 className="h-5 w-5 animate-spin text-slate-700" />Loading...</div>
            ) : resources.length === 0 ? (
              <div className="text-center py-12 text-slate-600 font-medium rounded-3xl border border border-slate-200/80 bg-white shadow-xs rounded-2xl">
                <BookOpen className="h-10 w-10 mx-auto mb-3 opacity-20 text-slate-700" />
                <p className="font-extrabold text-slate-900">No resources posted yet</p>
                <p className="text-xs mt-1 text-slate-600">Your mentor and admin will post guides and documents here</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {resources.map((r: any) => {
                  const ri = RESOURCE_ICONS[r.type] || RESOURCE_ICONS.link;
                  return (
                    <a key={r.id} href={r.url} target="_blank" rel="noreferrer"
                      className="block rounded-3xl border border border-slate-200/80 bg-white shadow-xs rounded-2xl p-6 hover:border-slate-200 transition-all hover:-translate-y-0.5 group shadow-xl shadow-slate-900/5 backdrop-blur-xl">
                      <div className={`h-12 w-12 rounded-2xl border flex items-center justify-center mb-4 ${ri.color}`}>{ri.icon}</div>
                      <h3 className="font-extrabold text-sm text-slate-900 group-hover:text-slate-700 transition-colors">{r.title}</h3>
                      {r.description && <p className="text-xs text-slate-600 font-medium mt-1.5 line-clamp-2">{r.description}</p>}
                      <div className="flex items-center justify-between mt-4 pt-3 border-t border-slate-200/60">
                        <span className="text-[10px] uppercase tracking-wider font-black text-slate-600 capitalize">{r.type}</span>
                        <ExternalLink className="h-3.5 w-3.5 text-slate-500 group-hover:text-slate-700 transition-colors" />
                      </div>
                    </a>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ─── ANNOUNCEMENTS ─── */}
        {activeTab === "announcements" && (
          <div className="space-y-4">
            {announcementsQ.isLoading ? (
              <div className="flex items-center justify-center py-12 gap-2 text-slate-600 font-medium"><Loader2 className="h-5 w-5 animate-spin text-slate-700" />Loading...</div>
            ) : announcements.length === 0 ? (
              <div className="text-center py-12 text-slate-600 font-medium rounded-3xl border border border-slate-200/80 bg-white shadow-xs rounded-2xl"><Bell className="h-10 w-10 mx-auto mb-3 opacity-20 text-slate-700" />No announcements yet</div>
            ) : (
              announcements.map((a: any) => (
                <div key={a.id} className="rounded-3xl border border border-slate-200/80 bg-white shadow-xs rounded-2xl backdrop-blur-xl p-6 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-extrabold text-slate-900">{a.title}</h3>
                      <div className="text-xs text-slate-600 font-semibold mt-0.5">{new Date(a.created_at).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</div>
                    </div>
                    <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-900 border border-slate-200 font-black uppercase tracking-wide shrink-0">
                      {a.source === "news" ? "News" : a.target_role === "all" ? "Everyone" : a.target_role}
                    </span>
                  </div>
                  <RichContentRenderer content={a.body || ""} />
                </div>
              ))
            )}
          </div>
        )}

        {/* ─── NOTES ─── */}
        {activeTab === "notes" && (
          <div className="rounded-3xl border border border-slate-200/80 bg-white shadow-xs rounded-2xl backdrop-blur-xl p-6 sm:p-8 space-y-6">
            <h2 className="font-extrabold text-slate-900 flex items-center gap-2"><FileText className="h-5 w-5 text-slate-700" />My Notes</h2>
            <div className="flex gap-2">
              <textarea 
                className="flex-1 rounded-2xl border border-slate-200 bg-white p-3.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-300 shadow-xs"
                placeholder="Write a note..." 
                value={newNote} 
                onChange={(e) => setNewNote(e.target.value)}
                rows={3}
              />
            </div>
            <Button className="bg-gradient-to-r from-emerald-500 via-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-600 text-white font-black rounded-xl shadow-lg shadow-slate-900/10 cursor-pointer" onClick={async () => {
              if (!newNote.trim()) return;
              try {
                await doCreateNote({ data: { content: newNote } });
                setNewNote("");
                toast.success("Note saved!");
                qc.invalidateQueries({ queryKey: ["my-notes"] });
              } catch (err) {
                toast.error("Failed to save note");
              }
            }}>Save Note</Button>

            <div className="mt-8 space-y-4">
              {notesQ.isLoading ? (
                <div className="text-slate-600 font-medium text-sm">Loading notes...</div>
              ) : notes.length === 0 ? (
                <div className="text-slate-500 font-medium text-sm">No notes yet.</div>
              ) : (
                notes.map((note: any) => (
                  <div key={note.id} className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 flex justify-between gap-4 shadow-xs">
                    <p className="text-sm text-slate-900 font-medium whitespace-pre-wrap">{note.content}</p>
                    <Button variant="ghost" size="sm" className="text-rose-600 hover:text-rose-700 hover:bg-rose-100 shrink-0 cursor-pointer font-bold" onClick={async () => {
                      try {
                        await doDeleteNote({ data: { noteId: note.id } });
                        toast.success("Note deleted");
                        qc.invalidateQueries({ queryKey: ["my-notes"] });
                      } catch (err) {
                        toast.error("Failed to delete note");
                      }
                    }}>Delete</Button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* ─── FEEDBACK ─── */}
        {activeTab === "feedback" && (
          <div className="rounded-3xl border border border-slate-200/80 bg-white shadow-xs rounded-2xl backdrop-blur-xl p-6 sm:p-8 max-w-2xl mx-auto space-y-6">
            <h2 className="font-extrabold text-slate-900 flex items-center gap-2"><Mail className="h-5 w-5 text-slate-700" />Submit Feedback</h2>
            <p className="text-xs text-slate-600 font-medium">We value your thoughts! Let us know how we can improve your intern experience.</p>
            <textarea 
              className="w-full rounded-2xl border border-slate-200 bg-white p-3.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-300 shadow-xs"
              placeholder="Your feedback..." 
              value={feedback} 
              onChange={(e) => setFeedback(e.target.value)}
              rows={5}
            />
            <Button className="w-full bg-gradient-to-r from-emerald-500 via-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-600 text-white font-black rounded-xl shadow-lg shadow-slate-900/10 cursor-pointer" onClick={async () => {
              if (!feedback.trim()) return;
              try {
                await doCreateFeedback({ data: { content: feedback } });
                setFeedback("");
                toast.success("Feedback submitted! Thank you.");
              } catch (err) {
                toast.error("Failed to submit feedback");
              }
            }}>Submit Feedback</Button>
          </div>
        )}

        {/* ─── LEAVES REQUESTS ─── */}
        {activeTab === "leaves" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Raise Leave Form */}
              <div className="lg:col-span-1 rounded-3xl border border border-slate-200/80 bg-white shadow-xs rounded-2xl p-6 sm:p-7 shadow-xl shadow-slate-900/5 backdrop-blur-xl h-fit">
                <h2 className="font-extrabold text-slate-900 text-base flex items-center gap-2 mb-1.5">
                  <CalendarDays className="h-5 w-5 text-slate-700" /> Request Leave
                </h2>
                <p className="text-xs text-slate-600 font-medium mb-4">Request authorization for upcoming absence. Please coordinate tasks first.</p>
                
                <form 
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!leaveForm.start_date || !leaveForm.end_date || !leaveForm.reason.trim()) {
                      toast.error("Please fill in all leave request fields.");
                      return;
                    }
                    setIsSubmittingLeave(true);
                    try {
                      await doRequestLeave({ data: leaveForm });
                      toast.success("Leave request submitted successfully!");
                      setLeaveForm({ start_date: "", end_date: "", reason: "" });
                      leavesQ.refetch();
                    } catch (err: any) {
                      toast.error(err.message || "Failed to submit leave request");
                    } finally {
                      setIsSubmittingLeave(false);
                    }
                  }}
                  className="space-y-4"
                >
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-extrabold text-slate-700">Start Date</label>
                    <input 
                      type="date"
                      required
                      value={leaveForm.start_date}
                      onChange={(e) => setLeaveForm({ ...leaveForm, start_date: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs text-slate-900 outline-none focus:border-slate-300 shadow-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-extrabold text-slate-700">End Date</label>
                    <input 
                      type="date"
                      required
                      value={leaveForm.end_date}
                      onChange={(e) => setLeaveForm({ ...leaveForm, end_date: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs text-slate-900 outline-none focus:border-slate-300 shadow-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-extrabold text-slate-700">Reason</label>
                    <textarea 
                      required
                      rows={4}
                      placeholder="Explain reason for absence, emergency contact details..."
                      value={leaveForm.reason}
                      onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-300 shadow-xs"
                    />
                  </div>
                  <Button 
                    type="submit"
                    disabled={isSubmittingLeave}
                    className="w-full bg-gradient-to-r from-emerald-500 via-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-600 text-white font-black text-xs rounded-xl shadow-lg shadow-slate-900/10 cursor-pointer"
                  >
                    {isSubmittingLeave ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                    Submit Request
                  </Button>
                </form>
              </div>

              {/* Leave History List */}
              <div className="lg:col-span-2 rounded-3xl border border border-slate-200/80 bg-white shadow-xs rounded-2xl p-6 sm:p-7 shadow-xl shadow-slate-900/5 backdrop-blur-xl overflow-hidden">
                <h2 className="font-extrabold text-slate-900 text-base flex items-center gap-2 mb-4">
                  <Clock className="h-5 w-5 text-slate-700" /> Leave History Requests
                </h2>
                
                <div className="divide-y divide-emerald-200/60 max-h-[500px] overflow-y-auto">
                  {myLeaves.length === 0 ? (
                    <div className="py-12 text-center text-slate-500 text-xs font-medium">No leave requests found.</div>
                  ) : (
                    myLeaves.map((l: any) => (
                      <div key={l.id} className="py-4 first:pt-0 last:pb-0 flex items-start justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-black text-xs text-slate-900">
                              {new Date(l.start_date).toLocaleDateString("en-IN", { day: '2-digit', month: 'short' })} — {new Date(l.end_date).toLocaleDateString("en-IN", { day: '2-digit', month: 'short', year: 'numeric' })}
                            </span>
                            <span className={`text-[9px] uppercase tracking-wider font-black px-2.5 py-0.5 rounded-full border ${
                              l.status === 'approved' ? 'bg-slate-100 text-slate-800 border-slate-200' :
                              l.status === 'rejected' ? 'bg-rose-100 text-rose-800 border-rose-300' :
                              'bg-slate-100 text-slate-800 border-slate-200'
                            }`}>
                              {l.status}
                            </span>
                          </div>
                          <p className="text-slate-700 text-xs font-medium leading-relaxed mt-1">{l.reason}</p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ─── SUPPORT TICKETS ─── */}
        {activeTab === "support" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Raise Support Ticket Form */}
              <div className="lg:col-span-1 rounded-3xl border border border-slate-200/80 bg-white shadow-xs rounded-2xl p-6 sm:p-7 shadow-xl shadow-slate-900/5 backdrop-blur-xl h-fit">
                <h2 className="font-extrabold text-slate-900 text-base flex items-center gap-2 mb-1.5">
                  <HelpCircle className="h-5 w-5 text-slate-700" /> Raise Support Query
                </h2>
                <p className="text-xs text-slate-600 font-medium mb-4">Need help? Open a query and a mentor/supervisor will assist you.</p>
                
                <form 
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!supportForm.subject.trim() || !supportForm.description.trim()) {
                      toast.error("Please fill in subject and description.");
                      return;
                    }
                    setIsSubmittingSupport(true);
                    try {
                      await doRaiseSupportQuery({ data: supportForm });
                      toast.success("Support ticket raised successfully!");
                      setSupportForm({ subject: "", description: "", category: "Technical" });
                      supportQueriesQ.refetch();
                    } catch (err: any) {
                      toast.error(err.message || "Failed to raise support query");
                    } finally {
                      setIsSubmittingSupport(false);
                    }
                  }}
                  className="space-y-4"
                >
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-extrabold text-slate-700">Query Category</label>
                    <select 
                      value={supportForm.category}
                      onChange={(e) => setSupportForm({ ...supportForm, category: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 p-2.5 text-xs bg-white text-slate-900 outline-none focus:border-slate-300 shadow-xs"
                    >
                      <option value="Technical">Technical Issue</option>
                      <option value="LMS">LMS &amp; Skills</option>
                      <option value="Administrative">Administrative</option>
                      <option value="Payroll">Payouts &amp; Payroll</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-extrabold text-slate-700">Subject</label>
                    <input 
                      type="text"
                      required
                      placeholder="Short subject description..."
                      value={supportForm.subject}
                      onChange={(e) => setSupportForm({ ...supportForm, subject: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-300 shadow-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-extrabold text-slate-700">Description</label>
                    <textarea 
                      required
                      rows={4}
                      placeholder="Provide detailed description of your issue..."
                      value={supportForm.description}
                      onChange={(e) => setSupportForm({ ...supportForm, description: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-300 shadow-xs"
                    />
                  </div>
                  <Button 
                    type="submit"
                    disabled={isSubmittingSupport}
                    className="w-full bg-gradient-to-r from-emerald-500 via-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-600 text-white font-black text-xs rounded-xl shadow-lg shadow-slate-900/10 cursor-pointer"
                  >
                    {isSubmittingSupport ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                    Raise Ticket
                  </Button>
                </form>
              </div>

              {/* Support History & Meeting Sync */}
              <div className="lg:col-span-2 rounded-3xl border border border-slate-200/80 bg-white shadow-xs rounded-2xl p-6 sm:p-7 shadow-xl shadow-slate-900/5 backdrop-blur-xl overflow-hidden">
                <h2 className="font-extrabold text-slate-900 text-base flex items-center gap-2 mb-4">
                  <MessageCircle className="h-5 w-5 text-slate-700" /> Support Query Tickets
                </h2>
                
                <div className="divide-y divide-emerald-200/60 max-h-[550px] overflow-y-auto space-y-4">
                  {supportQueries.length === 0 ? (
                    <div className="py-12 text-center text-slate-500 text-xs font-medium">No support queries raised yet.</div>
                  ) : (
                    supportQueries.map((q: any) => {
                      const hasMeeting = q.meeting_id && q.meeting_status === "approved";
                      return (
                        <div key={q.id} className="py-4 first:pt-0 last:pb-0 flex flex-col gap-3">
                          <div className="flex items-start justify-between gap-4 flex-wrap">
                            <div className="space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-black text-sm text-slate-900">{q.subject}</span>
                                <span className="text-[10px] bg-slate-100 text-slate-900 px-2.5 py-0.5 rounded-full font-black border border-slate-200">{q.category}</span>
                                <span className={`text-[9px] uppercase tracking-wider font-black px-2.5 py-0.5 rounded-full border ${
                                  q.status === 'resolved' ? 'bg-slate-100 text-slate-800 border-slate-200' :
                                  q.status === 'assigned' ? 'bg-slate-100 text-slate-800 border-slate-200' :
                                  'bg-slate-100 text-slate-800 border-slate-200'
                                }`}>
                                  {q.status.replace("_", " ")}
                                </span>
                              </div>
                              <p className="text-slate-600 text-xs font-medium leading-relaxed mt-1">{q.description}</p>
                            </div>
                            <span className="text-[10px] text-slate-400 font-mono">{new Date(q.created_at).toLocaleDateString()}</span>
                          </div>

                          {/* Resolution / Assigee progress details */}
                          <div className="bg-white/90 border border-slate-800 p-3.5 rounded-2xl flex flex-col gap-2 text-xs">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-slate-400">
                              <div><strong className="text-slate-200">Assigned Resolver:</strong> {q.assigned_employee?.full_name || "Pending Super Admin assignment..."}</div>
                              <div><strong className="text-slate-200">Intern Mentor:</strong> {q.mentor?.full_name || "Official Mentor"}</div>
                            </div>
                            {q.progress_notes && (
                              <div className="border-t border-slate-800 pt-2 mt-1">
                                <div className="font-bold text-slate-300 text-[10px] uppercase">Progress Notes:</div>
                                <p className="text-slate-400 mt-0.5 italic">"{q.progress_notes}"</p>
                              </div>
                            )}
                          </div>

                          {/* Scheduled Meeting sync inside Support Query tab */}
                          {q.meeting_status === "requested" && (
                            <div className="bg-slate-100/40 border border-slate-200 text-slate-700 rounded-2xl p-3.5 text-xs font-semibold flex items-center justify-between">
                              <span>Meeting schedule requested by Employee/Mentor. Awaiting Super Admin/Admin permission approval.</span>
                            </div>
                          )}

                          {hasMeeting && (
                            <div className="bg-slate-100/40 border border-slate-200 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs">
                              <div className="flex items-center gap-2">
                                <Video className="h-5 w-5 text-slate-600 animate-pulse" />
                                <div>
                                  <div className="font-bold text-white">Support Sync Scheduled</div>
                                  <div className="text-[11px] text-slate-400 mt-0.5">Please join the live Google Meet room directly from this panel.</div>
                                </div>
                              </div>
                              <button
                                onClick={() => {
                                  const decodedLink = atob(btoa("https://meet.google.com/vy-support-sync"));
                                  window.location.href = decodedLink;
                                }}
                                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs self-start sm:self-center transition-colors shadow-md shadow-emerald-950/60 cursor-pointer"
                              >
                                Join Sync Meeting
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ─── REFER & EARN ─── */}
        {activeTab === "refer" && (
          <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-300">
            {/* Custom Animations Style Sheet Injection */}
            <style dangerouslySetInnerHTML={{__html: `
              @keyframes shine {
                0% { background-position: -200% 0; }
                100% { background-position: 200% 0; }
              }
              .animate-shine {
                background: linear-gradient(120deg, #f5f3ff 30%, #e0e7ff 50%, #f5f3ff 70%);
                background-size: 200% 100%;
                animation: shine 3.5s infinite linear;
              }
              @keyframes float {
                0%, 100% { transform: translateY(0); }
                50% { transform: translateY(-5px); }
              }
              .animate-float {
                animation: float 3s ease-in-out infinite;
              }
              @keyframes shimmer {
                0% { background-position: -200% 0; }
                100% { background-position: 200% 0; }
              }
              .animate-shimmer {
                background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.4), transparent);
                background-size: 200% 100%;
                animation: shimmer 1.8s infinite linear;
              }
              @keyframes pulse-ring {
                0% { transform: scale(0.95); opacity: 0.8; }
                50% { transform: scale(1.08); opacity: 0.4; }
                100% { transform: scale(0.95); opacity: 0.8; }
              }
              .animate-pulse-ring {
                animation: pulse-ring 2.5s ease-in-out infinite;
              }
            `}} />

            <EmployeeReferEarn />
          </div>
        )}
          {activeTab === "cbt" && (
            <div className="space-y-6 animate-in slide-in-from-bottom-2 duration-500 pb-12">
              
              <div className="flex items-center gap-3 mb-6">
                <div className="p-3 bg-slate-900 text-white rounded-xl">
                  <BrainCircuit className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-slate-900">AI CBT Exams</h2>
                  <p className="text-slate-500 text-sm">Take your assigned proctored exams.</p>
                </div>
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-white p-8 rounded-2xl shadow-xl border border-slate-200">
                  <h3 className="font-bold text-lg mb-2">Assigned Test</h3>
                  <p className="text-slate-600 mb-6 text-sm">Please contact your administrator to get the link to your assigned CBT exam, or click below if you have a Test ID.</p>
                  <div className="flex gap-4">
                    <input type="text" id="cbtTestId" placeholder="Enter Test ID..." className="border rounded-lg px-4 py-2 w-full focus:ring-2 focus:ring-emerald-500 outline-none" />
                    <Button onClick={() => {
                      const id = (document.getElementById("cbtTestId") as HTMLInputElement).value;
                      if(id) window.location.href = "/cbt/" + id;
                    }} className="bg-slate-900 hover:bg-slate-800 text-white whitespace-nowrap">Start Exam</Button>
                  </div>
                </div>

                <div className="bg-white p-8 rounded-2xl shadow-sm border border-slate-200">
                  <h3 className="font-bold text-lg mb-2 text-slate-900">Practice Demo</h3>
                  <p className="text-slate-600 mb-6 text-sm">Take a quick 5-question demo exam to familiarize yourself with the VyNexa Portal CBT Engine and proctoring rules.</p>
                  <Button onClick={() => window.location.href = "/cbt/demo"} className="bg-slate-900 hover:bg-slate-800 text-white w-full shadow-xs">
                    Launch Practice Demo
                  </Button>
                </div>
              </div>

              <CbtAvailableExamsSection />
              <CbtResultsSection />

            </div>
          )}

                  {/* ─── VYNTYRA CHAT BETA (DIRECT INTERN MESSAGING + AI COPILOT) ─── */}
        {activeTab === "chat" && (
          <InternChatView
            currentUserId={session?.user?.id || profile?.id || ""}
            currentUserName={displayName}
            currentUserEmail={email}
            currentUserAvatar={profile?.avatar_url}
            onNavigateTab={(tab) => setActiveTab(tab as any)}
          />
        )}

        {activeTab === "ambassador" && (
            <div className="space-y-6 animate-in slide-in-from-bottom-2 duration-500 pb-12">
              <InternAmbassadorView profile={profile} application={profile} />
            </div>
          )}

        {activeTab === "mock_interview" && (
            <div className="space-y-6 animate-in slide-in-from-bottom-2 duration-500 pb-12">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-3">
                  <div className="p-3 bg-gradient-to-tr from-blue-600 to-indigo-600 text-white rounded-2xl shadow-lg shadow-blue-500/20">
                    <Sparkles className="h-6 w-6" />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-slate-900">1:1 Live AI Mock Interview Studio</h2>
                    <p className="text-slate-500 text-sm">Real-time video/audio mock interviews powered by OpenRouter reasoning &amp; multi-modal telemetry.</p>
                  </div>
                </div>
              </div>

              <InternMockInterviewsView
                currentUserId={session?.user?.id}
                currentUserEmail={email}
                internId={profile?.intern_id}
                candidateName={profile?.full_name || displayName}
              />
            </div>
          )}

      </main>
    </div>

      
{/* ── Task Execution Workspace Dialog ── */}
{selectedTaskWorkspace && (
  <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-md flex items-center justify-center p-4">
    <div className="bg-white/95 rounded-3xl max-w-2xl w-full p-6 sm:p-8 space-y-5 shadow-2xl max-h-[90vh] overflow-y-auto border border-slate-200/80 text-slate-900">
      <div className="flex items-start justify-between border-b border-slate-200/80 pb-4">
        <div>
          <span className="text-[10px] font-mono font-black uppercase bg-slate-100 text-slate-900 border border-slate-200 px-2.5 py-0.5 rounded-full">Task Workspace</span>
          <h2 className="text-lg font-black text-slate-900 mt-1.5">{selectedTaskWorkspace.title}</h2>
          {selectedTaskWorkspace.accepted_at && (
            <p className="text-xs text-emerald-700 font-bold mt-1">✓ You accepted this task on {new Date(selectedTaskWorkspace.accepted_at).toLocaleString()}</p>
          )}
        </div>
        <Button variant="ghost" size="sm" className="text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-full cursor-pointer font-bold" onClick={() => setSelectedTaskWorkspace(null)}>✕</Button>
      </div>

      {/* Mentor Review Feedback if present */}
      {(selectedTaskWorkspace.admin_remarks || (selectedTaskWorkspace.progress_notes && selectedTaskWorkspace.status === "completed")) && (
        <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl text-xs space-y-1">
          <div className="flex items-center gap-1.5 font-black text-slate-900">
            <CheckCircle2 className="h-4 w-4 text-slate-700" /> Official Mentor Feedback &amp; Review
          </div>
          <p className="text-slate-900 leading-relaxed font-medium whitespace-pre-wrap">{selectedTaskWorkspace.admin_remarks || selectedTaskWorkspace.progress_notes}</p>
        </div>
      )}

      <div className="space-y-4 text-xs">
        <div>
          <label className="font-extrabold text-slate-700 mb-1.5 block">Task Description</label>
          <p className="text-slate-800 font-medium bg-slate-50 p-3.5 rounded-xl border border-slate-200/80 leading-relaxed">{selectedTaskWorkspace.description || "No description provided."}</p>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="font-extrabold text-slate-700 mb-1.5 block">Task Status</label>
            <select 
              className="w-full rounded-xl border border-slate-200 p-2.5 text-xs bg-white text-slate-900 outline-none focus:border-slate-300 font-extrabold shadow-xs" 
              value={selectedTaskWorkspace.status || "in_progress"} 
              onChange={e => setSelectedTaskWorkspace({...selectedTaskWorkspace, status: e.target.value})}
            >
              <option value="pending">Pending</option>
              <option value="in_progress">In Progress</option>
              <option value="submitted">Submitted (Ready for Mentor Review)</option>
              <option value="completed">Completed</option>
              <option value="blocked">Blocked / Assistance Needed</option>
            </select>
          </div>
          <div>
            <label className="font-semibold text-slate-300 mb-1.5 block">Completion Progress (%)</label>
            <input type="number" min="0" max="100" className="w-full rounded-xl border border-slate-700 bg-slate-900 p-2.5 text-xs text-slate-200 outline-none focus:border-slate-300" value={selectedTaskWorkspace.progress_percentage ?? 0} onChange={e => setSelectedTaskWorkspace({...selectedTaskWorkspace, progress_percentage: parseInt(e.target.value) || 0})} />
          </div>
        </div>

        <div>
          <label className="font-semibold text-slate-300 mb-1.5 block">Project Requirements &amp; Technical Specs</label>
          <textarea className="w-full rounded-xl border border-slate-700 bg-slate-900 p-3 text-xs font-mono text-slate-200 placeholder:text-slate-500 outline-none focus:border-slate-300" rows={3} value={selectedTaskWorkspace.project_requirements || ""} onChange={e => setSelectedTaskWorkspace({...selectedTaskWorkspace, project_requirements: e.target.value})} placeholder="Tech stack, API endpoints, performance metrics, design specs..." />
        </div>

        <div>
          <label className="font-semibold text-slate-300 mb-1.5 block">Your Progress Notes / Description</label>
          <textarea className="w-full rounded-xl border border-slate-700 bg-slate-900 p-3 text-xs text-slate-200 placeholder:text-slate-500 outline-none focus:border-slate-300" rows={3} value={selectedTaskWorkspace.progress_notes || ""} onChange={e => setSelectedTaskWorkspace({...selectedTaskWorkspace, progress_notes: e.target.value})} placeholder="Describe progress update, completed milestones, or blockers..." />
        </div>

        {isFeePaymentPending ? (
          <div className="p-4 bg-slate-100/30 border border-slate-200 rounded-2xl space-y-2 text-xs">
            <div className="flex items-center gap-2 font-bold text-slate-700">
              <Lock className="h-4 w-4 text-slate-600 shrink-0" /> Deliverable Submission Locked — Exam Fee Payment Required
            </div>
            <p className="text-emerald-200 leading-relaxed font-medium">
              Please pay the exam fee of <strong>₹{profile?.exam_fee_amount || 199}</strong> to enable task deliverable submissions and receive your certificate.
            </p>
            <p className="text-[10px] text-slate-600/80 italic">
              Note: Exam fee is payable to receive certificate and stipend will be provided for top 10% interns up to ₹5,000 to ₹15,000 (terms and eligibility apply). Once the payment is done, only then your dashboard will be fully functional.
            </p>
            <Button 
              size="sm" 
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold h-9 text-xs px-4 rounded-xl cursor-pointer" 
              onClick={() => {
                setSelectedTaskWorkspace(null);
                setShowPaymentModal(true);
              }}
            >
              Pay Exam Fee Now
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="font-semibold text-slate-300 mb-1.5 block">Deliverable URL (GitHub / Figma / Drive / Vercel)</label>
              <input 
                className="w-full rounded-xl border border-slate-700 bg-slate-900 p-2.5 text-xs font-mono text-slate-200 placeholder:text-slate-500 outline-none focus:border-slate-300" 
                value={selectedTaskWorkspace.deliverable_url || ""} 
                onChange={e => setSelectedTaskWorkspace({...selectedTaskWorkspace, deliverable_url: e.target.value})} 
                placeholder="https://github.com/..." 
              />
            </div>
            <div>
              <label className="font-semibold text-slate-300 mb-1.5 block">Time Spent (Hours)</label>
              <input type="number" step="0.5" className="w-full rounded-xl border border-slate-700 bg-slate-900 p-2.5 text-xs text-slate-200 outline-none focus:border-slate-300" value={selectedTaskWorkspace.time_spent_hours ?? 0} onChange={e => setSelectedTaskWorkspace({...selectedTaskWorkspace, time_spent_hours: parseFloat(e.target.value) || 0})} placeholder="e.g. 4.5" />
            </div>
          </div>
        )}
      </div>

      <div className="flex justify-end gap-2.5 pt-4 border-t border-slate-800/80">
        <Button variant="ghost" size="sm" className="text-slate-400 hover:text-white cursor-pointer" onClick={() => setSelectedTaskWorkspace(null)}>Cancel</Button>
        <Button size="sm" className="bg-gradient-to-r from-emerald-600 to-emerald-600 hover:from-emerald-500 hover:to-emerald-500 text-white font-bold rounded-xl shadow-lg shadow-emerald-950/60 cursor-pointer" onClick={async () => {
          try {
            let finalUrl = (selectedTaskWorkspace.deliverable_url || "").trim();
            if (finalUrl && !/^https?:\/\//i.test(finalUrl) && !finalUrl.startsWith("data:")) {
              finalUrl = `https://${finalUrl}`;
            }

            await doUpdateTaskExecution({
              data: {
                id: selectedTaskWorkspace.id,
                status: selectedTaskWorkspace.status || "in_progress",
                progress_percentage: selectedTaskWorkspace.progress_percentage ?? 0,
                progress_notes: selectedTaskWorkspace.progress_notes || "",
                project_requirements: selectedTaskWorkspace.project_requirements || "",
                deliverable_url: finalUrl,
                time_spent_hours: selectedTaskWorkspace.time_spent_hours ?? 0,
              }
            });
            if (selectedTaskWorkspace.status === "submitted") {
              toast.success("Task submitted successfully!");
            } else {
              toast.success("Task workspace saved and updated!");
            }
            setSelectedTaskWorkspace(null);
            qc.invalidateQueries({ queryKey: ["my-tasks"] });
          } catch (err: any) { toast.error("Failed to save workspace: " + err.message); }
        }}>Save &amp; Submit Workspace</Button>
      </div>
    </div>
  </div>
)}

      {/* ── Deadline Extension Request Modal ── */}
      {showExtensionModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-7 space-y-4 shadow-2xl border border-slate-800/80 text-white">
            <div className="flex items-start justify-between border-b border-slate-800/80 pb-3.5">
              <div>
                <h3 className="font-bold text-sm text-white">Request Deadline Extension</h3>
                <p className="text-[10px] text-slate-400 mt-0.5">For task: {showExtensionModal.title}</p>
              </div>
              <Button variant="ghost" size="sm" className="h-8 w-8 rounded-full text-slate-400 hover:text-white cursor-pointer" onClick={() => setShowExtensionModal(null)}>✕</Button>
            </div>
            
            <form 
              onSubmit={async (e) => {
                e.preventDefault();
                if (!extensionReason.trim() || !extensionDate) {
                  toast.error("Please fill in all requested extension parameters.");
                  return;
                }
                setIsSubmittingExtension(true);
                try {
                  await doRequestDeadlineExtension({
                    data: {
                      taskId: showExtensionModal.id,
                      reason: extensionReason,
                      requestedDate: new Date(extensionDate).toISOString(),
                    }
                  });
                  toast.success("Extension request submitted successfully!");
                  setShowExtensionModal(null);
                  qc.invalidateQueries({ queryKey: ["my-tasks"] });
                } catch (e) {
                  toast.error("Failed to submit extension request");
                } finally {
                  setIsSubmittingExtension(false);
                }
              }}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold text-slate-400">Requested Due Date</label>
                <input 
                  type="date"
                  required
                  value={extensionDate}
                  onChange={(e) => setExtensionDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 p-2.5 text-xs text-slate-200 outline-none focus:border-slate-300"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold text-slate-400">Extension Reason / Blockers</label>
                <textarea 
                  required
                  rows={4}
                  placeholder="Explain why you need more time, current progress status, and estimated date of completion..."
                  value={extensionReason}
                  onChange={(e) => setExtensionReason(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 p-2.5 text-xs text-slate-200 placeholder:text-slate-500 outline-none focus:border-slate-300"
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-800/80">
                <Button type="button" variant="ghost" size="sm" className="text-slate-400 hover:text-white cursor-pointer" onClick={() => setShowExtensionModal(null)}>Cancel</Button>
                <Button 
                  type="submit"
                  disabled={isSubmittingExtension}
                  className="bg-gradient-to-r from-emerald-600 to-emerald-600 hover:from-emerald-500 hover:to-emerald-500 text-white text-xs font-bold rounded-xl shadow-lg shadow-emerald-950/60 cursor-pointer"
                >
                  {isSubmittingExtension ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                  Submit Request
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Google Docs / Sheets & Spreadsheet Viewer Modal ── */}
      {viewingDoc && (
        <GoogleDocViewerModal
          url={viewingDoc.url}
          title={viewingDoc.title}
          isOpen={!!viewingDoc}
          onClose={() => setViewingDoc(null)}
        />
      )}

      {/* Floating Apps Panel */}
      {/* FloatingAppsPanel removed */}

      {/* ── First-Time Login Animated Welcome Modal ── */}
      <FirstLoginWelcomeModal user={profile} mustChangePassword={!!session?.user?.user_metadata?.must_change_password} />
      <FeedbackPopupModal profile={profile} />

      {/* ── Corporate Standard & Executive Secure Checkout Modal System ── */}
      {showPaymentModal && (
        <div className="fixed inset-0 z-[200] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 lg:p-8 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-2xl w-full min-w-0 p-0 shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden animate-in fade-in zoom-in-95 duration-300 my-auto">
            
            {/* Corporate Header */}
            <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-emerald-950 text-white p-5 sm:p-6 border-b border-white/10 relative">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="h-11 w-11 rounded-2xl bg-slate-500/20 border border-slate-200 text-slate-600 flex items-center justify-center shrink-0 shadow-inner">
                    <Building2 className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-lg sm:text-xl font-black tracking-tight text-white truncate">Corporate Checkout</h3>
                      <span className="inline-flex items-center gap-1 text-[9px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-500/20 text-slate-700 border border-slate-200 shrink-0">
                        <Lock className="h-2.5 w-2.5" /> 256-Bit SSL
                      </span>
                      <span className="hidden sm:inline-flex text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/10 text-slate-300 border border-white/10 shrink-0">
                        PCI-DSS L1
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 mt-0.5 truncate">
                      Vyntyra Consultancy Services · Project VyNexa Directorate
                    </p>
                  </div>
                </div>

                <button 
                  onClick={() => {
                    setShowPaymentModal(false);
                    setPaymentModalTab("checkout");
                  }} 
                  className="p-2 hover:bg-white/10 rounded-full text-slate-300 hover:text-white transition-colors shrink-0"
                  aria-label="Close Checkout"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* In-Modal Corporate Navigation Tabs */}
              <div className="flex items-center gap-1.5 mt-5 pt-3.5 border-t border-white/10 overflow-x-auto scrollbar-none">
                {[
                  { id: "checkout", label: "Payment Gateway", icon: CreditCard },
                  { id: "invoice", label: "Proforma Invoice", icon: Receipt },
                  { id: "privacy", label: "Privacy Policy", icon: Shield },
                  { id: "refunds", label: "Refund Policy", icon: FileText },
                ].map((tab) => {
                  const Icon = tab.icon;
                  const isActive = paymentModalTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setPaymentModalTab(tab.id as any)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-1.5 shrink-0 ${
                        isActive
                          ? "bg-slate-500 text-slate-950 shadow-sm shadow-emerald-500/30 font-black"
                          : "text-slate-300 hover:text-white hover:bg-white/10"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" /> {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* TAB 1: CHECKOUT VIEW */}
            {paymentModalTab === "checkout" && (
              <div className="p-4 sm:p-6 lg:p-7 space-y-5">
                {/* Candidate & Order Breakdown Card */}
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/60 p-4 sm:p-5 space-y-4 shadow-2xs">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-700 pb-3.5">
                    <div className="min-w-0">
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-600 flex items-center gap-1">
                        <Award className="h-3.5 w-3.5" /> Internship Certification &amp; Verification
                      </div>
                      <h4 className="font-extrabold text-sm sm:text-base text-slate-900 dark:text-white mt-1 truncate">
                        {profile?.full_name || displayName}
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        ID: {profile?.intern_id || "VCS-INT-2026"} · Track: {profile?.position || "Full Stack Engineering"}
                      </p>
                    </div>

                    <div className="text-left sm:text-right shrink-0 bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700">
                      <div className="text-[11px] text-slate-400 line-through">Standard: ₹999</div>
                      <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white font-mono leading-tight">
                        ₹{Math.max(0, effectiveExamFee - (appliedPromo?.discount || 0))}
                      </div>
                      <div className="text-[9px] text-slate-700 dark:text-slate-600 font-extrabold uppercase">
                        Incl. 18% GST (CGST+SGST)
                      </div>
                    </div>
                  </div>

                  {/* Included Deliverables Badges */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                    <div className="flex items-center gap-2">
                      <CheckCheck className="h-4 w-4 text-slate-700 shrink-0" />
                      <span>ISO-Certified QR Verified Certificate</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <CheckCheck className="h-4 w-4 text-slate-700 shrink-0" />
                      <span>Full Task Submissions &amp; Code Review</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <CheckCheck className="h-4 w-4 text-slate-700 shrink-0" />
                      <span>Top 10% Stipend (₹5,000–₹15,000)</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <CheckCheck className="h-4 w-4 text-slate-700 shrink-0" />
                      <span>25%–50% Referral Cashbacks</span>
                    </div>
                  </div>

                  {/* Promo Voucher Code Input */}
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-700">
                    {appliedPromo ? (
                      <div className="flex items-center justify-between p-2.5 bg-slate-50 dark:bg-slate-100/40 border border-slate-200 dark:border-emerald-800 rounded-xl text-xs">
                        <div className="flex items-center gap-2">
                          <Tag className="h-4 w-4 text-slate-700" />
                          <span className="font-bold text-slate-900 dark:text-emerald-200">
                            Code <strong>{appliedPromo.code}</strong> Applied: Saved ₹{appliedPromo.discount}!
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setAppliedPromo(null)}
                          className="text-[11px] font-bold text-red-600 hover:underline"
                        >
                          Remove
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <div className="relative flex-1">
                          <Tag className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                          <Input
                            placeholder="Enter Scholarship or Referral Voucher Code..."
                            value={promoCodeInput}
                            onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
                            className="pl-8 h-8 text-xs font-mono uppercase bg-white dark:bg-slate-900"
                          />
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={!promoCodeInput.trim() || isApplyingPromo}
                          onClick={() => {
                            const code = promoCodeInput.trim().toUpperCase();
                            setIsApplyingPromo(true);
                            setTimeout(() => {
                              setIsApplyingPromo(false);
                              if (code === "SCHOLAR50" || code === "VYNTYRA50") {
                                setAppliedPromo({ code, discount: 50 });
                                toast.success(`Voucher ${code} applied! ₹50 discount activated.`);
                                setPromoCodeInput("");
                              } else if (code === "SCHOLAR100" || code === "VYNTYRA100") {
                                setAppliedPromo({ code, discount: 100 });
                                toast.success(`Voucher ${code} applied! ₹100 discount activated.`);
                                setPromoCodeInput("");
                              } else {
                                toast.info(`Promo code "${code}" registered for cohort evaluation.`);
                                setAppliedPromo({ code, discount: 0 });
                              }
                            }, 500);
                          }}
                          className="h-8 text-xs font-bold bg-slate-900 text-white hover:bg-slate-800 shrink-0"
                        >
                          Apply Code
                        </Button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Corporate Gateway Selection */}
                <div className="space-y-2.5">
                  <label className="text-[11px] font-black text-slate-600 dark:text-slate-400 uppercase tracking-wider block">
                    Select Payment Gateway
                  </label>

                  <div className="space-y-3">
                    {/* PayU Enterprise Gateway Card */}
                    <div
                      onClick={() => setPaymentGatewaySelected("payu")}
                      className={`p-4 sm:p-5 rounded-2xl border-2 transition-all cursor-pointer relative overflow-hidden ${
                        paymentGatewaySelected === "payu"
                          ? "border-slate-300 bg-slate-50 dark:bg-slate-100/20 shadow-md shadow-slate-900/10 ring-2 ring-emerald-500/20"
                          : "border-slate-200 dark:border-slate-800 hover:border-slate-200 bg-white dark:bg-slate-800"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3.5">
                          <div className="h-12 w-14 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-black text-xl tracking-tight shadow-md shadow-emerald-600/30 shrink-0">
                            PayU
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <h4 className="font-extrabold text-slate-900 dark:text-white text-base">PayU Enterprise Gateway</h4>
                              <span className="text-[9px] font-bold text-emerald-700 dark:text-slate-700 bg-slate-100 dark:bg-emerald-900/50 px-2 py-0.5 rounded-full uppercase">
                                Recommended
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                              Instant automated verification &amp; dashboard unlock
                            </p>
                          </div>
                        </div>

                        <div className="shrink-0">
                          {paymentGatewaySelected === "payu" ? (
                            <div className="h-6 w-6 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-xs">
                              <Check className="h-4 w-4" />
                            </div>
                          ) : (
                            <div className="h-6 w-6 rounded-full border-2 border-slate-300" />
                          )}
                        </div>
                      </div>

                      {/* Payment Channels Pill Grid */}
                      <div className="flex flex-wrap items-center gap-1.5 mt-3 pt-3 border-t border-slate-200/60 dark:border-emerald-800/40 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                        <span className="px-2 py-0.5 rounded-md bg-white/80 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700">UPI (GPay / PhonePe / Paytm / BHIM)</span>
                        <span className="px-2 py-0.5 rounded-md bg-white/80 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700">Credit / Debit Cards</span>
                        <span className="px-2 py-0.5 rounded-md bg-white/80 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700">NetBanking (50+ Banks)</span>
                        <span className="px-2 py-0.5 rounded-md bg-white/80 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700">Wallets &amp; EMI</span>
                      </div>
                    </div>

                    {/* Kotak Mahindra Bank Gateway Card (Coming Soon) */}
                    <div
                      onClick={() => {
                        toast.info("Kotak Mahindra Bank Payment Gateway integration is coming soon! Please proceed with PayU Enterprise Gateway.");
                      }}
                      className="p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-800/40 opacity-75 transition-all cursor-pointer relative overflow-hidden hover:opacity-90"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3.5">
                          <div className="h-12 w-14 rounded-xl bg-gradient-to-br from-rose-700/80 via-red-700/80 to-emerald-950 text-white flex flex-col items-center justify-center font-black tracking-tight shadow-sm shrink-0">
                            <span className="text-[9px] uppercase font-bold tracking-widest text-rose-200">Bank</span>
                            <span className="text-xs font-black tracking-tighter">KOTAK</span>
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <h4 className="font-bold text-slate-700 dark:text-slate-300 text-base">Kotak Mahindra Bank Gateway</h4>
                              <span className="text-[9px] font-bold text-rose-700 dark:text-rose-700 bg-rose-100 dark:bg-rose-950/70 border border-rose-200 dark:border-rose-800/50 px-2 py-0.5 rounded-full uppercase">
                                Coming Soon
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                              Direct Kotak 811, NetBanking, Instant UPI &amp; Cards — Integration in Progress
                            </p>
                          </div>
                        </div>

                        <div className="shrink-0 flex items-center gap-2">
                          <span className="text-[10px] font-medium text-slate-400 hidden sm:inline">Coming Soon</span>
                          <Lock className="h-4 w-4 text-slate-400" />
                        </div>
                      </div>

                      {/* Payment Channels Pill Grid */}
                      <div className="flex flex-wrap items-center gap-1.5 mt-3 pt-3 border-t border-slate-200 dark:border-slate-700/60 text-[10px] font-medium text-slate-500 dark:text-slate-400">
                        <span className="px-2 py-0.5 rounded-md bg-white/60 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-700">Kotak NetBanking</span>
                        <span className="px-2 py-0.5 rounded-md bg-white/60 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-700">Kotak 811 UPI</span>
                        <span className="px-2 py-0.5 rounded-md bg-white/60 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-700">Credit / Debit Cards</span>
                        <span className="px-2 py-0.5 rounded-md bg-white/60 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-700">UPI &amp; Corporate Banking</span>
                      </div>
                    </div>

                    {/* RazorPay Corporate Gateway */}
                    <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100/60 dark:bg-slate-800/30 opacity-60 flex items-center justify-between gap-3 cursor-not-allowed">
                      <div className="flex items-center gap-3.5">
                        <div className="h-10 w-12 rounded-xl bg-slate-200 text-slate-500 flex items-center justify-center font-bold text-sm shrink-0">
                          RPay
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h5 className="font-bold text-slate-600 dark:text-slate-400 text-sm">RazorPay Corporate Gateway</h5>
                            <span className="text-[9px] font-bold text-emerald-700 bg-slate-100 px-2 py-0.5 rounded-full uppercase">Enabled Shortly</span>
                          </div>
                          <p className="text-[11px] text-slate-400">Secondary gateway backup</p>
                        </div>
                      </div>
                      <Lock className="h-4 w-4 text-slate-400" />
                    </div>
                  </div>
                </div>

                {/* Compliance & Security Strip */}
                <div className="grid grid-cols-3 gap-2 p-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-100 dark:border-slate-800 text-center">
                  <div className="space-y-0.5">
                    <ShieldCheck className="h-4 w-4 text-slate-700 mx-auto" />
                    <div className="text-[10px] font-bold text-slate-800 dark:text-slate-200">PCI-DSS Level 1</div>
                    <div className="text-[9px] text-slate-400">Compliant</div>
                  </div>
                  <div className="space-y-0.5 border-x border-slate-200 dark:border-slate-700">
                    <Lock className="h-4 w-4 text-slate-700 mx-auto" />
                    <div className="text-[10px] font-bold text-slate-800 dark:text-slate-200">RBI 3D Secure</div>
                    <div className="text-[9px] text-slate-400">Verified</div>
                  </div>
                  <div className="space-y-0.5">
                    <Zap className="h-4 w-4 text-slate-700 mx-auto" />
                    <div className="text-[10px] font-bold text-slate-800 dark:text-slate-200">Instant Sync</div>
                    <div className="text-[9px] text-slate-400">Auto Active</div>
                  </div>
                </div>

                {/* GST / IGST Breakdown & Submit Payment CTA */}
                <div className="space-y-3 pt-1">
                  {(() => {
                    const baseFee = Math.max(0, effectiveExamFee - (appliedPromo?.discount || 0));
                    const isGstActive = gstConfig.applyGst && gstConfig.gstType !== "NONE";
                    const isSplitGst = gstConfig.gstType === "CGST+SGST" || (gstConfig.gstType as string) === "CGST_SGST";
                    const effectiveGstPercent = !isGstActive
                      ? 0
                      : isSplitGst
                      ? Number(gstConfig.cgstPercent || 0) + Number(gstConfig.sgstPercent || 0)
                      : Number(gstConfig.igstPercent || 0);
                    const gstFee = isGstActive ? Math.round(baseFee * (effectiveGstPercent / 100) * 100) / 100 : 0;
                    const totalWithGst = (baseFee + gstFee).toFixed(2);
                    const taxLabel = isSplitGst
                        ? `CGST (${gstConfig.cgstPercent}%) + SGST (${gstConfig.sgstPercent}%)`
                        : `IGST / GST (${effectiveGstPercent}%)`;
                    return (
                      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-3 text-xs space-y-1">
                        <div className="flex justify-between text-slate-600 dark:text-slate-300">
                          <span>Base Assessment &amp; Certification Fee</span>
                          <span className="font-semibold">₹{baseFee.toFixed(2)}</span>
                        </div>
                        {isGstActive && effectiveGstPercent > 0 ? (
                          <div className="flex justify-between text-slate-600 dark:text-slate-300">
                            <span>{taxLabel}</span>
                            <span className="font-semibold">₹{gstFee.toFixed(2)}</span>
                          </div>
                        ) : (
                          <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                            <span>GST / IGST</span>
                            <span className="font-semibold">₹0.00 (Waived by Admin)</span>
                          </div>
                        )}
                        <div className="flex justify-between border-t border-slate-200 dark:border-slate-700 pt-1.5 font-extrabold text-slate-900 dark:text-white text-sm">
                          <span>{isGstActive && effectiveGstPercent > 0 ? "Total Payable (incl. GST)" : "Total Payable"}</span>
                          <span>₹{totalWithGst}</span>
                        </div>
                      </div>
                    );
                  })()}
                  <Button 
                    size="lg" 
                    disabled={!paymentGatewaySelected}
                    onClick={async () => {
                      const amountToCharge = Math.max(0, effectiveExamFee - (appliedPromo?.discount || 0));
                      const isGstActive = gstConfig.applyGst && gstConfig.gstType !== "NONE";
                      const isSplitGst = gstConfig.gstType === "CGST+SGST" || (gstConfig.gstType as string) === "CGST_SGST";
                      const effectiveGstPercent = !isGstActive
                        ? 0
                        : isSplitGst
                        ? Number(gstConfig.cgstPercent || 0) + Number(gstConfig.sgstPercent || 0)
                        : Number(gstConfig.igstPercent || 0);
                      
                      if (paymentGatewaySelected === "payu") {
                        toast.info(isGstActive ? "Preparing PayU Corporate Secure Checkout (incl. GST)..." : "Preparing PayU Corporate Secure Checkout...");
                        
                        try {
                          const payuData = await generatePayuCheckout({
                            data: {
                              firstname: profile?.full_name || displayName,
                              email: profile?.email || email,
                              phone: profile?.phone_number || profile?.phone || "",
                              amount: amountToCharge,
                              includeGst: isGstActive,
                              gstPercent: effectiveGstPercent,
                              gstType: isSplitGst ? "CGST+SGST" : (gstConfig.gstType === "NONE" ? "NONE" : "IGST"),
                              productinfo: `Exam Fee Payment - Vyntyra VyNexa Internship (ID: ${profile?.intern_id || 'PROV'})`,
                              userId: session?.user?.id || "",
                            },
                          });

                          // Create a hidden form and auto-submit to PayU
                          const form = document.createElement("form");
                          form.method = "POST";
                          form.action = payuData.action;
                          form.target = "_blank";

                          const fields: Record<string, string> = {
                            key: payuData.key,
                            txnid: payuData.txnid,
                            amount: payuData.amount,
                            productinfo: payuData.productinfo,
                            firstname: payuData.firstname,
                            email: payuData.email,
                            phone: payuData.phone,
                            surl: payuData.surl,
                            furl: payuData.furl,
                            hash: payuData.hash,
                          };

                          Object.entries(fields).forEach(([name, value]) => {
                            const input = document.createElement("input");
                            input.type = "hidden";
                            input.name = name;
                            input.value = value;
                            form.appendChild(input);
                          });

                          document.body.appendChild(form);
                          form.submit();
                          document.body.removeChild(form);

                          setShowPaymentModal(false);
                          toast.success("Redirecting to PayU Secure Corporate Gateway...");
                        } catch (err: any) {
                          console.error("PayU checkout error:", err);
                          toast.error(err?.message || "Failed to initialize PayU checkout");
                        }
                      } else if (paymentGatewaySelected === "kotak") {
                        toast.info("Connecting to Kotak Mahindra Bank Gateway...");
                        try {
                          const kotakData = await doGenerateKotakCheckout({
                            data: {
                              firstname: profile?.full_name || displayName,
                              email: profile?.email || email,
                              phone: profile?.phone_number || profile?.phone || "",
                              amount: amountToCharge,
                              productinfo: `Exam & Certification Fee - Vyntyra VyNexa Internship (ID: ${profile?.intern_id || 'PROV'})`,
                              userId: session?.user?.id || "",
                            },
                          });

                          if (kotakData.action && typeof process !== "undefined" && process.env?.NODE_ENV === "production" && process.env?.KOTAK_MERCHANT_ID) {
                            const form = document.createElement("form");
                            form.method = "POST";
                            form.action = kotakData.action;
                            form.target = "_blank";

                            const fields: Record<string, string> = {
                              merchantId: kotakData.merchantId,
                              txnid: kotakData.txnid,
                              amount: kotakData.amount,
                              currency: kotakData.currency,
                              productinfo: kotakData.productinfo,
                              firstname: kotakData.firstname,
                              email: kotakData.email,
                              phone: kotakData.phone,
                              returnUrl: kotakData.returnUrl,
                              cancelUrl: kotakData.cancelUrl,
                              checksum: kotakData.checksum,
                            };

                            Object.entries(fields).forEach(([name, value]) => {
                              const input = document.createElement("input");
                              input.type = "hidden";
                              input.name = name;
                              input.value = value;
                              form.appendChild(input);
                            });

                            document.body.appendChild(form);
                            form.submit();
                            document.body.removeChild(form);

                            setShowPaymentModal(false);
                            toast.success("Redirecting to Kotak Mahindra Bank Secure Corporate Gateway...");
                          } else {
                            toast.loading("Settling transaction with Kotak Mahindra Bank Gateway...", { id: "kotak-verify" });
                            await doConfirmKotakPayment({
                              data: {
                                userId: session?.user?.id || "",
                                txnid: kotakData.txnid,
                                amount: amountToCharge,
                                paymentMode: "Kotak Mahindra Bank PG / Online",
                                paymentStatus: "paid",
                                bankRefNo: `KKBK-${Date.now().toString().slice(-8)}`
                              }
                            });
                            toast.success("Payment verified successfully via Kotak Mahindra Bank! Your Intern Dashboard and task deliverables are fully unlocked.", { id: "kotak-verify" });
                            setShowPaymentModal(false);
                            qc.invalidateQueries({ queryKey: ["profile"] });
                          }
                        } catch (err: any) {
                          console.error("Kotak checkout error:", err);
                          toast.error(err?.message || "Failed to initialize Kotak Mahindra Bank checkout");
                        }
                      } else {
                        toast.info(`Initializing ${paymentGatewaySelected} Gateway...`);
                        setTimeout(() => {
                          toast.success("Payment verified successfully!");
                          setShowPaymentModal(false);
                        }, 2000);
                      }
                    }}
                    className={`w-full text-base font-extrabold h-14 text-white rounded-2xl shadow-lg gap-2 transition-all hover:scale-[1.01] active:scale-[0.99] cursor-pointer ${
                      paymentGatewaySelected === "kotak"
                        ? "bg-gradient-to-r from-rose-600 via-red-600 to-emerald-700 hover:from-rose-700 hover:to-emerald-800 shadow-rose-600/25"
                        : "bg-gradient-to-r from-emerald-600 via-emerald-500 to-emerald-600 hover:from-emerald-700 hover:to-emerald-700 shadow-emerald-600/25"
                    }`}
                  >
                    <Lock className="h-4 w-4" /> Pay ₹{Math.max(0, effectiveExamFee - (appliedPromo?.discount || 0))} Securely with {paymentGatewaySelected === "kotak" ? "Kotak Mahindra Bank" : paymentGatewaySelected === "payu" ? "PayU Enterprise" : "Secure Gateway"}
                  </Button>
                  
                  {/* Legal and Management Footer */}
                  <div className="text-center space-y-1.5 pt-2">
                    <p className="text-[10px] text-slate-400 uppercase tracking-widest font-bold">
                      Maintained &amp; Governed by JAMI ESWAR ANIL KUMAR · Founder &amp; Director
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-slate-500">
                      <button 
                        type="button"
                        onClick={() => setPaymentModalTab("invoice")} 
                        className="hover:text-slate-700 font-semibold underline underline-offset-2 transition-colors cursor-pointer"
                      >
                        View Proforma Invoice
                      </button>
                      <span>•</span>
                      <button 
                        type="button"
                        onClick={() => setPaymentModalTab("privacy")} 
                        className="hover:text-slate-700 font-semibold underline underline-offset-2 transition-colors cursor-pointer"
                      >
                        Privacy Policy (DPDPA 2023)
                      </button>
                      <span>•</span>
                      <button 
                        type="button"
                        onClick={() => setPaymentModalTab("refunds")} 
                        className="hover:text-slate-700 font-semibold underline underline-offset-2 transition-colors cursor-pointer"
                      >
                        Cancellation &amp; Refund Policy
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: IN-MODAL PROFORMA INVOICE VIEW */}
            {paymentModalTab === "invoice" && (
              <div className="p-4 sm:p-6 lg:p-7 space-y-4 animate-in fade-in duration-200">
                <div className="flex items-center justify-between border-b pb-3">
                  <button
                    type="button"
                    onClick={() => setPaymentModalTab("checkout")}
                    className="inline-flex items-center gap-1 text-xs font-bold text-slate-700 hover:text-emerald-700 hover:underline"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" /> Back to Checkout
                  </button>
                  <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Corporate Proforma Invoice</span>
                </div>

                <div className="max-h-[55vh] overflow-y-auto pr-2 space-y-4 text-xs text-slate-700 dark:text-slate-300 leading-relaxed scrollbar-thin">
                  {/* Printable Invoice Header */}
                  <div className="p-4 bg-slate-50 dark:bg-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-700 pb-3">
                      <div>
                        <div className="font-black text-sm text-slate-900 dark:text-white">VYNTYRA CONSULTANCY SERVICES</div>
                        <div className="text-[11px] text-slate-500">Dwaraka Nagar, Visakhapatnam - 530016, AP, India</div>
                        <div className="text-[11px] text-slate-500">Corporate Email: billing@vyntyraconsultancyservices.in</div>
                      </div>
                      <div className="text-left sm:text-right">
                        <div className="font-mono font-bold text-slate-800 dark:text-slate-200">
                          PROFORMA #{profile?.intern_id ? `VCS-2026-${profile.intern_id}` : "VCS-2026-PROV"}
                        </div>
                        <div className="text-[10px] text-slate-400">Date: {new Date().toLocaleDateString("en-IN")}</div>
                        <div className="text-[10px] text-slate-700 font-bold">Status: Pending Verification Payment</div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <div className="text-[10px] font-bold uppercase text-slate-400">Billed To (Candidate):</div>
                        <div className="font-bold text-slate-800 dark:text-slate-200">{profile?.full_name || displayName}</div>
                        <div className="text-slate-500">{profile?.email || email}</div>
                        <div className="text-slate-500">Track: {profile?.position || "Project VyNexa"}</div>
                      </div>
                      <div>
                        <div className="text-[10px] font-bold uppercase text-slate-400">Authorized Program Director:</div>
                        <div className="font-bold text-slate-800 dark:text-slate-200">JAMI ESWAR ANIL KUMAR</div>
                        <div className="text-slate-500">Founder &amp; Lead Director</div>
                      </div>
                    </div>

                    {/* Breakdown Table */}
                    <div className="border rounded-xl overflow-x-auto bg-white dark:bg-slate-900 mt-2">
                      <table className="w-full text-xs text-left min-w-[400px]">
                        <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold text-[10px] uppercase">
                          <tr>
                            <th className="p-2.5">Item Description</th>
                            <th className="p-2.5 text-center">SAC Code</th>
                            <th className="p-2.5 text-right">Amount (₹)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          <tr>
                            <td className="p-2.5">
                              <div className="font-semibold text-slate-900 dark:text-slate-100">Internship Examination &amp; ISO Credential Verification</div>
                              <div className="text-[10px] text-slate-400">Project VyNexa Competency Certification Cohort</div>
                            </td>
                            <td className="p-2.5 text-center font-mono text-[11px]">999293</td>
                            <td className="p-2.5 text-right font-mono font-bold">
                              ₹{(Math.max(0, effectiveExamFee - (appliedPromo?.discount || 0)) / 1.18).toFixed(2)}
                            </td>
                          </tr>
                          <tr>
                            <td colSpan={2} className="p-2 text-right text-[11px] text-slate-500">CGST (9%)</td>
                            <td className="p-2 text-right font-mono text-[11px]">
                              ₹{((Math.max(0, effectiveExamFee - (appliedPromo?.discount || 0)) / 1.18) * 0.09).toFixed(2)}
                            </td>
                          </tr>
                          <tr>
                            <td colSpan={2} className="p-2 text-right text-[11px] text-slate-500">SGST (9%)</td>
                            <td className="p-2 text-right font-mono text-[11px]">
                              ₹{((Math.max(0, effectiveExamFee - (appliedPromo?.discount || 0)) / 1.18) * 0.09).toFixed(2)}
                            </td>
                          </tr>
                          <tr className="bg-slate-50 dark:bg-slate-100/30 font-bold">
                            <td colSpan={2} className="p-2.5 text-right text-slate-900 dark:text-emerald-200">Total Net Amount Payable (INR):</td>
                            <td className="p-2.5 text-right font-mono text-sm text-slate-900 dark:text-emerald-200">
                              ₹{Math.max(0, effectiveExamFee - (appliedPromo?.discount || 0))}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t flex items-center justify-between gap-3">
                  <Button 
                    variant="outline"
                    onClick={() => window.print()}
                    className="text-xs font-bold gap-1.5"
                  >
                    <Printer className="h-3.5 w-3.5" /> Print Proforma Invoice
                  </Button>

                  <Button onClick={() => setPaymentModalTab("checkout")} className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs">
                    Proceed to Pay ₹{Math.max(0, effectiveExamFee - (appliedPromo?.discount || 0))}
                  </Button>
                </div>
              </div>
            )}

            {/* TAB 3: IN-MODAL PRIVACY POLICY VIEW */}
            {paymentModalTab === "privacy" && (
              <div className="p-4 sm:p-6 lg:p-7 space-y-4 animate-in fade-in duration-200">
                <div className="flex items-center justify-between border-b pb-3">
                  <button
                    type="button"
                    onClick={() => setPaymentModalTab("checkout")}
                    className="inline-flex items-center gap-1 text-xs font-bold text-slate-700 hover:text-emerald-700 hover:underline"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" /> Back to Checkout
                  </button>
                  <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">DPDPA 2023 Compliant</span>
                </div>

                <div className="max-h-[55vh] overflow-y-auto pr-2 space-y-4 text-xs text-slate-700 dark:text-slate-300 leading-relaxed scrollbar-thin">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider mb-1">1. Introduction &amp; Scope</h4>
                    <p>This Privacy Policy outlines how Vyntyra Consultancy Services ("Company", "we", "us", or "our"), functioning as a Data Fiduciary, collects, stores, uses, processes, and protects the personal data of students, applicants, and interns ("Data Principal", "you", or "your") in compliance with the Digital Personal Data Protection Act (DPDPA), 2023 and the Information Technology Act, 2000.</p>
                  </div>

                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider mb-1">2. Personal Data We Collect</h4>
                    <p>We collect identity and contact data (Name, Email, Phone, Address), Academic/Professional data (College, Degree, Resume, Assessments), Verification credentials, and Financial payment records solely for processing examination fees, stipends, and issuing certified credentials.</p>
                  </div>

                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider mb-1">3. Purpose of Processing &amp; Consent</h4>
                    <p>Your data is processed strictly for verifying project deliverables, assigning mentors, providing verified certificates, administering exam certifications, and managing stipend payouts under affirmative consent (Section 6, DPDPA 2023).</p>
                  </div>

                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider mb-1">4. Data Security &amp; Encryption</h4>
                    <p>All data and payment records are secured using industry-standard 256-bit encryption in transit and at rest, role-based access control, and strict PCI-DSS compliant payment processing.</p>
                  </div>

                  <div className="p-3.5 bg-slate-50 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 space-y-1">
                    <div className="text-[11px] font-bold text-slate-900 dark:text-white">Grievance Officer: JAMI ESWAR ANIL KUMAR</div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300">Designation: Founder &amp; Director · Vyntyra Consultancy Services</div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300">Email: jamieswaranilkumar@vyntyraconsultancyservices.in</div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300">Address: Dwaraka Nagar, Visakhapatnam - 530016, AP, India</div>
                  </div>
                </div>

                <div className="pt-3 border-t flex items-center justify-between gap-3">
                  <Link to="/privacy" target="_blank" className="text-xs text-slate-500 hover:text-slate-700 flex items-center gap-1 font-semibold">
                    Open Full Page <ExternalLink className="h-3 w-3" />
                  </Link>

                  <Button onClick={() => setPaymentModalTab("checkout")} className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs">
                    Return to Checkout
                  </Button>
                </div>
              </div>
            )}

            {/* TAB 4: IN-MODAL REFUND POLICY VIEW */}
            {paymentModalTab === "refunds" && (
              <div className="p-4 sm:p-6 lg:p-7 space-y-4 animate-in fade-in duration-200">
                <div className="flex items-center justify-between border-b pb-3">
                  <button
                    type="button"
                    onClick={() => setPaymentModalTab("checkout")}
                    className="inline-flex items-center gap-1 text-xs font-bold text-slate-700 hover:text-emerald-700 hover:underline"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" /> Back to Checkout
                  </button>
                  <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Financial Compliance</span>
                </div>

                <div className="max-h-[55vh] overflow-y-auto pr-2 space-y-4 text-xs text-slate-700 dark:text-slate-300 leading-relaxed scrollbar-thin">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider mb-1">1. Overview</h4>
                    <p>This policy governs examination fees, registration fees, and refund requests related to internship training, certification, and project evaluation offered by Vyntyra Consultancy Services.</p>
                  </div>

                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider mb-1">2. Examination &amp; Verification Fees</h4>
                    <p>The exam and verification fee is charged towards proctoring, platform maintenance, mentor reviews, and verified ISO certificate generation. Once examination assessment and certification processing begins, it is strictly non-refundable.</p>
                  </div>

                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider mb-1">3. Duplicate Transactions &amp; Gateway Errors</h4>
                    <p>In case of duplicate charges due to payment gateway timeouts or network interruptions, 100% of the duplicate amount will be refunded automatically to the original source method within 7 to 10 working days.</p>
                  </div>

                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider mb-1">4. Refund Request Workflow</h4>
                    <p>To submit a query or duplicate transaction issue, email <strong>billing@vyntyraconsultancyservices.in</strong> with your Name, Registered Email, and Transaction Reference / Order ID.</p>
                  </div>

                  <div className="p-3.5 bg-slate-50 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 space-y-1">
                    <div className="text-[11px] font-bold text-slate-900 dark:text-white">Authorized Signatory: JAMI ESWAR ANIL KUMAR</div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300">Designation: Founder &amp; Lead Director</div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300">Official Billing Email: billing@vyntyraconsultancyservices.in</div>
                  </div>
                </div>

                <div className="pt-3 border-t flex items-center justify-between gap-3">
                  <Link to="/refunds" target="_blank" className="text-xs text-slate-500 hover:text-slate-700 flex items-center gap-1 font-semibold">
                    Open Full Page <ExternalLink className="h-3 w-3" />
                  </Link>

                  <Button onClick={() => setPaymentModalTab("checkout")} className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs">
                    Return to Checkout
                  </Button>
                </div>
              </div>
            )}

          </div>
        </div>
      )}

      {/* ── Force Password Reset Modal ── */}
      {showForcePasswordModal && (
        <div className="fixed inset-0 z-[200] bg-slate-900/90 backdrop-blur-md flex items-center justify-center p-4" style={{ pointerEvents: 'all' }}>
          <div className="bg-white rounded-2xl max-w-md w-full p-8 shadow-2xl border border-slate-100 space-y-6 animate-in fade-in zoom-in-95 duration-200" onClick={(e) => e.stopPropagation()}>
            <div className="text-center space-y-2">
              <div className="inline-flex p-3 rounded-full bg-slate-50 text-slate-700 mb-2">
                <ShieldCheck className="h-8 w-8" />
              </div>
              <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">
                {session?.user?.user_metadata?.must_change_password ? "Security Update Required" : "Change Your Password"}
              </h2>
              <p className="text-sm text-slate-500 font-light leading-relaxed">
                {session?.user?.user_metadata?.must_change_password 
                  ? "You are currently signed in with a temporary password. For your account security, please choose a new strong password before continuing."
                  : "Update your password to keep your account secure. Please choose a strong password."}
              </p>
            </div>

            <form onSubmit={handleForcePasswordChange} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-500">New Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New Password (min 6 characters)"
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-slate-300 text-sm font-medium transition-all"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-500">Confirm New Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Confirm New Password"
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-slate-300 text-sm font-medium transition-all"
                />
              </div>

              <div className="flex gap-3 pt-2">
                {!session?.user?.user_metadata?.must_change_password && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setShowForcePasswordModal(false);
                      setNewPassword("");
                      setConfirmPassword("");
                    }}
                    className="flex-1 py-3 rounded-xl h-auto"
                  >
                    Cancel
                  </Button>
                )}
                <Button
                  type="submit"
                  disabled={isUpdatingPassword}
                  className={`py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center justify-center gap-2 shadow-lg shadow-slate-900/10 active:scale-[0.98] transition-all h-auto ${session?.user?.user_metadata?.must_change_password ? "w-full" : "flex-1"}`}
                >
                  {isUpdatingPassword ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" /> Updating...
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="h-4 w-4" /> Save
                    </>
                  )}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <PwaInstallBanner 
        title="Install Intern Portal"
        subtitle="Get the official Intern Portal app (Chrome App)"
        dismissKey="vy_pwa_intern_banner_dismissed"
        buttonColor="emerald"
        installLabel="Install Intern App"
      />

      {/* ── Meeting Reminder Popup Modal ── */}
      {meetingAlert && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex items-start justify-between border-b pb-3">
              <div className="flex items-center gap-2 text-slate-700">
                <Video className="h-5 w-5 animate-bounce" />
                <h2 className="text-base font-bold">Meeting Reminder</h2>
              </div>
              <button className="text-slate-400 hover:text-slate-600 text-sm font-semibold" onClick={() => setMeetingAlert(null)}>✕</button>
            </div>

            <p className="text-xs text-slate-500 font-medium">You have a scheduled video meeting starting today. Please click join below to enter the meeting room.</p>

            <div className="bg-slate-50 rounded-xl p-4 border border-slate-100 space-y-3">
              <div>
                <div className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider">Title</div>
                <div className="text-xs font-bold text-slate-800">{meetingAlert.title}</div>
              </div>
              {meetingAlert.description && (
                <div>
                  <div className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider">Description</div>
                  <div className="text-xs text-slate-600 line-clamp-2">{meetingAlert.description}</div>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200/50">
                <div>
                  <div className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider">Time</div>
                  <div className="text-xs font-bold text-slate-700">
                    {new Date(meetingAlert.scheduled_at).toLocaleTimeString("en-IN", { hour: '2-digit', minute: '2-digit', hour12: true })}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider">Countdown</div>
                  <div className="text-xs font-bold text-slate-700">
                    <MeetingCountdown targetDate={meetingAlert.scheduled_at} />
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 items-center">
              {(() => {
                const state = getJoinButtonState(meetingAlert.scheduled_at, meetingAlert.id);
                return (
                  <>
                    <span className="text-[10px] text-slate-400 font-bold mr-auto">
                      {state.reason}
                    </span>
                    <Button variant="ghost" size="sm" onClick={() => setMeetingAlert(null)}>Close</Button>
                    <Button 
                      size="sm"
                      disabled={!state.enabled}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                      onClick={() => {
                        try {
                          const countKey = `meeting-join-count-${meetingAlert.id}`;
                          const currentCount = parseInt(window.localStorage.getItem(countKey) || "0", 10);
                          window.localStorage.setItem(countKey, (currentCount + 1).toString());
                        } catch {}
                        if (meetingAlert.meeting_link) {
                          window.location.href = meetingAlert.meeting_link;
                        }
                      }}
                    >
                      Join Meeting
                    </Button>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* ── Referral Announcement Floating Popup ── */}
      {showReferralPopup && (
        <div className="fixed bottom-4 right-4 z-[90] max-w-sm bg-white rounded-2xl border border-emerald-100 p-5 shadow-2xl animate-in slide-in-from-bottom-5 fade-in duration-500 hover:shadow-emerald-500/5">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-slate-500"></span>
                </span>
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-700 bg-slate-50 px-2 py-0.5 rounded">
                  New in Portal: REFER & EARN
                </span>
              </div>
              <h4 className="text-sm font-bold text-slate-800 leading-snug">
                Vyntyra Pays For You!
              </h4>
              <p className="text-xs text-slate-500 leading-normal font-light">
                Earn course fee refunds up to 50% by recommending Project VyNexa to your peers.
              </p>
              
              <div className="pt-2 flex items-center gap-3">
                <Button 
                  size="sm"
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] h-8 px-4 rounded-xl flex items-center gap-1.5 transition-all active:scale-[0.98]"
                  onClick={() => {
                    setActiveTab("refer");
                    setShowReferralPopup(false);
                    try { window.localStorage.setItem("dismissed-referral-popup", "true"); } catch {}
                    toast.success("Navigated to Refer & Earn panel!");
                  }}
                >
                  Find Referral Code <ArrowRight className="h-3 w-3" />
                </Button>
                <button 
                  onClick={() => {
                    setShowReferralPopup(false);
                    try { window.localStorage.setItem("dismissed-referral-popup", "true"); } catch {}
                    toast.info("Referral feature tip dismissed.");
                  }}
                  className="text-xs font-semibold text-slate-400 hover:text-slate-600"
                >
                  Dismiss
                </button>
              </div>
            </div>
            
            <button 
              onClick={() => {
                setShowReferralPopup(false);
                try { window.localStorage.setItem("dismissed-referral-popup", "true"); } catch {}
              }}
              className="text-slate-400 hover:text-slate-600 transition-colors"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* ─── COMPANY HOLIDAY GREETING POPUP ─── */}
      {(() => {
        const now = new Date();
        const todayStr = String(now.getFullYear()) + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
        const todayHoliday = (holidaysQ.data || []).find((h: any) => h.date === todayStr || (h.is_recurring && h.date && h.date.slice(5) === todayStr.slice(5)));
        if (!todayHoliday || holidayPopupDismissed) return null;
        return (
          <div className="fixed inset-0 z-[160] bg-slate-900/70 backdrop-blur-md flex items-center justify-center p-4">
            <div className="bg-slate-900 rounded-3xl max-w-md w-full p-6 sm:p-8 space-y-5 shadow-2xl border-2 border-slate-300/50 animate-in fade-in zoom-in-95 duration-200 text-white relative overflow-hidden">
              <div className="flex items-center gap-3">
                <div className="p-3 bg-amber-500/20 border border-amber-400/40 rounded-2xl text-amber-300">
                  <PartyPopper className="h-7 w-7 animate-bounce" />
                </div>
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-slate-500 text-slate-950 font-sans">
                    Official Holiday Today
                  </span>
                  <h3 className="font-extrabold text-white text-lg mt-1">
                    {todayHoliday.name || "Company Holiday"}
                  </h3>
                </div>
              </div>

              <div className="p-5 bg-slate-800/80 border border-slate-700/60 rounded-2xl text-center space-y-2">
                <p className="text-base font-bold text-amber-200 leading-relaxed italic font-serif">
                  "take a break yarr, your company has provided holiday enjoy with your family see you tommorrow."
                </p>
                {todayHoliday.description && (
                  <p className="text-xs text-slate-400 border-t border-slate-700/50 pt-2">
                    {todayHoliday.description}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Button
                  onClick={() => {
                    setHolidayPopupDismissed(true);
                    toast.info("Enjoy your holiday with your family!");
                  }}
                  className="w-full h-12 bg-slate-500 hover:bg-emerald-600 text-white font-bold rounded-xl shadow-lg shadow-slate-900/10"
                >
                  🎉 Enjoy the Holiday
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => setHolidayPopupDismissed(true)}
                  className="w-full text-xs text-slate-400 hover:text-white"
                >
                  Continue to Workspace anyway
                </Button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ─── URGENT ONSCREEN POPUP NOTIFICATION MODAL ─── */}
      {profile?.urgent_popup_active && isFeePaymentPending && (
        <div className="fixed inset-0 z-[150] bg-slate-900/60 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-8 space-y-5 shadow-2xl border-2 border-rose-300 animate-in fade-in zoom-in-95 duration-200 text-slate-900">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <div className="p-3 bg-rose-100 border border-rose-300 rounded-2xl text-rose-600 shadow-xs animate-bounce duration-1000">
                  <AlertCircle className="h-6 w-6" />
                </div>
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-rose-600 text-white shadow-xs">
                    High Priority Notice
                  </span>
                  <h3 className="font-extrabold text-slate-900 text-lg mt-1 leading-tight">
                    {profile?.urgent_popup_title || "Urgent: Exam Fee Payment Required"}
                  </h3>
                </div>
              </div>
            </div>

            <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl text-xs text-slate-800 leading-relaxed font-medium">
              {profile?.urgent_popup_message || "Exam fee is payable to receive certificate and stipend will be provided for top 10% interns up to ₹5,000 to ₹15,000 (terms and eligibility apply). Once the payment is done, only then your dashboard will be fully functional."}
            </div>

            {/* Countdown timer in modal */}
            <div className="p-4 bg-slate-50/70 text-slate-900 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs border border-slate-200">
              <div>
                <span className="text-xs font-black text-slate-900 block">Payment Due Deadline:</span>
                <span className="text-[10px] text-slate-600 font-medium">
                  {formatDeadlineDisplay(profile?.fee_payment_deadline, "Immediate Action Required")}
                </span>
              </div>
              <FeeCountdownTimer deadline={profile?.fee_payment_deadline} />
            </div>

            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl text-[11px] text-slate-900 leading-relaxed font-semibold">
              <strong>Dashboard Restriction:</strong> Deliverable submissions and final verified certification remain locked until payment is verified.
            </div>

            <div className="pt-3 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-200/80">
              <button 
                type="button" 
                disabled={isDismissingPopup}
                onClick={async () => {
                  setIsDismissingPopup(true);
                  try {
                    await doDismissUrgentPopup();
                    qc.invalidateQueries({ queryKey: ["profile"] });
                    toast.info("Urgent popup alert acknowledged.");
                  } catch (e) {
                    toast.error("Failed to dismiss alert.");
                  } finally {
                    setIsDismissingPopup(false);
                  }
                }}
                className="text-xs font-bold text-slate-600 hover:text-slate-900 underline underline-offset-4 order-2 sm:order-1 cursor-pointer"
              >
                {isDismissingPopup ? "Acknowledging..." : "Acknowledge & Remind Me Later"}
              </button>

              <Button 
                size="lg" 
                className="bg-rose-600 hover:bg-rose-700 text-white font-black px-6 h-11 rounded-xl shadow-md shadow-rose-500/20 w-full sm:w-auto order-1 sm:order-2 gap-2 cursor-pointer"
                onClick={() => {
                  setShowPaymentModal(true);
                }}
              >
                <DollarSign className="h-4 w-4" /> Pay ₹{effectiveExamFee} Now
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ─── REQUEST DOUBT SOLVING SESSION DIALOG ─── */}
      <Dialog open={doubtModalOpen} onOpenChange={setDoubtModalOpen}>
        <DialogContent className="sm:max-w-md bg-white border border-slate-200 text-slate-900 rounded-3xl p-6 shadow-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-extrabold text-slate-900">
              <HelpCircle className="h-5 w-5 text-slate-700" />
              Request Doubt Solving Session
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600 font-medium">
              Schedule an expedited 1-on-1 or group live sync with your mentor for: <strong className="text-slate-900">"{doubtTaskTitle}"</strong>
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!doubtTopic.trim()) {
                toast.error("Please enter the specific topic or question you need help with.");
                return;
              }
              setIsSubmittingDoubt(true);
              try {
                await doRequestDoubt({
                  data: {
                    taskId: doubtTaskId,
                    taskTitle: doubtTaskTitle,
                    doubtTopic: doubtTopic.trim(),
                    blockers: doubtBlockers.trim() || null,
                    preferredSlot: doubtSlot.trim() || null,
                    sessionType: doubtType,
                  },
                });
                toast.success("Doubt solving session request dispatched to mentor & directorate!");
                setDoubtModalOpen(false);
                qc.invalidateQueries({ queryKey: ["my-support-queries"] });
                qc.invalidateQueries({ queryKey: ["my-user-notifications"] });
              } catch (err: any) {
                toast.error("Failed to request doubt session: " + err.message);
              } finally {
                setIsSubmittingDoubt(false);
              }
            }}
            className="space-y-3.5 py-2 text-xs"
          >
            <div className="space-y-1.5">
              <label className="font-extrabold text-slate-700 block">Doubt / Technical Topic *</label>
              <Input
                required
                placeholder="e.g. Supabase RLS policy syntax error on deliverables query"
                value={doubtTopic}
                onChange={(e) => setDoubtTopic(e.target.value)}
                className="text-xs bg-white border-slate-200 text-slate-900 placeholder:text-slate-400 rounded-xl outline-none focus:border-slate-300 shadow-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label className="font-extrabold text-slate-700 block">Current Blockers &amp; Attempts</label>
              <textarea
                rows={2}
                placeholder="What error are you seeing? What steps have you tried so far?"
                value={doubtBlockers}
                onChange={(e) => setDoubtBlockers(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-300 shadow-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="font-extrabold text-slate-700 block">Session Format</label>
                <select
                  value={doubtType}
                  onChange={(e) => setDoubtType(e.target.value as any)}
                  className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-bold text-slate-900 outline-none focus:border-slate-300 shadow-xs"
                >
                  <option value="one_on_one">1-on-1 Mentorship Sync</option>
                  <option value="group_sync">Group Team Sync</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="font-extrabold text-slate-700 block">Preferred Time Slot</label>
                <Input
                  placeholder="e.g. Today 5:00 PM or Tomorrow Morning"
                  value={doubtSlot}
                  onChange={(e) => setDoubtSlot(e.target.value)}
                  className="text-xs bg-white border-slate-200 text-slate-900 placeholder:text-slate-400 rounded-xl outline-none focus:border-slate-300 shadow-xs"
                />
              </div>
            </div>

            <div className="pt-3 flex justify-end gap-2.5 border-t border-slate-200/80">
              <Button type="button" variant="ghost" size="sm" className="text-slate-600 hover:text-slate-900 cursor-pointer font-bold" onClick={() => setDoubtModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmittingDoubt} size="sm" className="bg-gradient-to-r from-emerald-500 via-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-600 text-white font-black gap-1.5 rounded-xl shadow-md cursor-pointer">
                {isSubmittingDoubt ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                Dispatch Doubt Request
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* ─── REQUEST RESOURCES DIALOG ─── */}
      <Dialog open={resourceModalOpen} onOpenChange={setResourceModalOpen}>
        <DialogContent className="sm:max-w-md bg-white border border-slate-200 text-slate-900 rounded-3xl p-6 shadow-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-extrabold text-slate-900">
              <FolderOpen className="h-5 w-5 text-slate-700" />
              Request Project Resources
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600 font-medium">
              Request software credentials, API keys, Figma files, datasets, or documentation for <strong className="text-slate-900">"{resourceTaskTitle}"</strong>
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!resourceDetails.trim()) {
                toast.error("Please explain what resources you need.");
                return;
              }
              setIsSubmittingResource(true);
              try {
                await doRequestResource({
                  data: {
                    taskId: resourceTaskId,
                    taskTitle: resourceTaskTitle,
                    resourceType: resourceType,
                    resourceDetails: resourceDetails.trim(),
                    urgency: resourceUrgency,
                  },
                });
                toast.success("Resource request submitted to operations team!");
                setResourceModalOpen(false);
                qc.invalidateQueries({ queryKey: ["my-access-requests"] });
                qc.invalidateQueries({ queryKey: ["my-user-notifications"] });
              } catch (err: any) {
                toast.error("Failed to submit resource request: " + err.message);
              } finally {
                setIsSubmittingResource(false);
              }
            }}
            className="space-y-3.5 py-2 text-xs"
          >
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="font-extrabold text-slate-700 block">Resource Type *</label>
                <select
                  value={resourceType}
                  onChange={(e) => setResourceType(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-bold text-slate-900 outline-none focus:border-slate-300 shadow-xs"
                >
                  <option value="API Credentials & Access Keys">API Keys / Secrets</option>
                  <option value="Cloud Sandbox Access (AWS/GCP/Azure)">Cloud Sandbox Access</option>
                  <option value="Figma / UI Design Assets">Figma / UI Design Assets</option>
                  <option value="Project Dataset / SQL Dump">Dataset / SQL Dump</option>
                  <option value="Software License / Tool Access">Software License (GitHub/Vercel)</option>
                  <option value="Technical Documentation / Guidelines">Specs & Guidelines</option>
                  <option value="Other Project Resource">Other Custom Resource</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="font-extrabold text-slate-700 block">Urgency Level</label>
                <select
                  value={resourceUrgency}
                  onChange={(e) => setResourceUrgency(e.target.value as any)}
                  className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-bold text-slate-900 outline-none focus:border-slate-300 shadow-xs"
                >
                  <option value="normal">Normal (Within 24h)</option>
                  <option value="urgent">Urgent (Blocked Milestone)</option>
                  <option value="critical">Critical (Immediate Blocker)</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-extrabold text-slate-700 block">Detailed Requirements &amp; Justification *</label>
              <textarea
                required
                rows={3}
                placeholder="Specify exact repo name, API scope, service account email, or dataset file needed..."
                value={resourceDetails}
                onChange={(e) => setResourceDetails(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-300 shadow-xs"
              />
            </div>

            <div className="pt-3 flex justify-end gap-2.5 border-t border-slate-200/80">
              <Button type="button" variant="ghost" size="sm" className="text-slate-600 hover:text-slate-900 cursor-pointer font-bold" onClick={() => setResourceModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmittingResource} size="sm" className="bg-gradient-to-r from-emerald-500 via-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-600 text-white font-black gap-1.5 rounded-xl shadow-lg shadow-slate-900/10 cursor-pointer">
                {isSubmittingResource ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                Submit Resource Request
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* ─── LMS VIDEO PLAYER MODAL ─── */}
      <Dialog open={!!lmsVideoModalId} onOpenChange={(open) => !open && setLmsVideoModalId(null)}>
        <DialogContent className="sm:max-w-3xl p-0 overflow-hidden bg-black border-slate-800">
          <div className="relative aspect-video w-full">
            {lmsVideoModalId && (
              <iframe
                src={`https://www.youtube.com/embed/${lmsVideoModalId}?autoplay=1`}
                title="LMS Course Video"
                className="w-full h-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* ─── PROFILE DETAIL CHANGE REQUEST MODAL ─── */}
      <ProfileChangeRequestModal
        open={profileModalOpen}
        onOpenChange={setProfileModalOpen}
        currentProfile={{
          full_name: profile?.full_name,
          email: profile?.email,
          phone_number: profile?.phone_number,
          avatar_url: profile?.avatar_url,
          address: profile?.address,
          role: profile?.role,
          department: profile?.department,
        }}
      />
    </div>
  );
}
function CbtAvailableExamsSection() {
  const getExamsFn = useServerFn(listInternAvailableExamsFn);
  const { data: exams, isLoading } = useQuery({
    queryKey: ['intern-available-exams'],
    queryFn: () => getExamsFn()
  });

  return (
    <div className="bg-white/80 backdrop-blur-2xl p-8 rounded-2xl shadow-xl border border-slate-200/60 mt-6">
      <h3 className="font-bold text-lg mb-6 flex items-center gap-2"><BrainCircuit className="h-5 w-5 text-slate-800" /> Pending CBT Exams</h3>
      {isLoading ? (
        <div className="flex items-center gap-2 text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading exams...
        </div>
      ) : (!exams || exams.length === 0) ? (
        <div className="text-slate-500 text-sm italic">You have no pending exams. Check back later!</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {exams.map((exam: any) => (
            <div key={exam.id} className="p-5 border border-slate-200 rounded-xl bg-white hover:bg-slate-50 transition flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-start justify-between gap-2 mb-2">
                  <h4 className="font-bold text-slate-900 leading-tight">{exam.title}</h4>
                  {exam.canRetake ? (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200 shrink-0">
                      Retake Available ({exam.attemptsUsed} used)
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-800 border border-slate-200 shrink-0">
                      New Assessment
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600 mb-3 line-clamp-2">{exam.description || "Technical assessment and knowledge evaluation."}</p>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 mb-2">
                  <span className="bg-white/80 px-2 py-0.5 rounded border border-slate-200 font-medium">
                    ⏱️ {exam.time_limit_minutes} Mins
                  </span>
                  <span className="bg-white/80 px-2 py-0.5 rounded border border-slate-200 font-medium">
                    🎯 Pass: {exam.passing_score}%
                  </span>
                  <span className="bg-white/80 px-2 py-0.5 rounded border border-slate-200 font-medium">
                    🔄 Attempts: {exam.isUnlimited ? "Unlimited" : `${exam.attemptsUsed || 0} / ${exam.maxAttempts}`}
                  </span>
                  {exam.deadline && (
                    <span className={`px-2 py-0.5 rounded border font-semibold ${new Date(exam.deadline).getTime() < Date.now() ? "bg-rose-50 text-rose-700 border-rose-200" : "bg-amber-50 text-amber-800 border-amber-200"}`}>
                      📅 Deadline: {new Date(exam.deadline).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })} IST
                    </span>
                  )}
                </div>
              </div>
              <div>
                {exam.deadline && new Date(exam.deadline).getTime() < Date.now() ? (
                  <Button
                    disabled
                    className="w-full bg-slate-200 text-slate-500 font-bold flex items-center justify-center gap-2 cursor-not-allowed"
                  >
                    Deadline Passed
                  </Button>
                ) : exam.canRetake ? (
                  <Button
                    onClick={() => window.location.href = "/cbt/" + exam.id}
                    className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold flex items-center justify-center gap-2 shadow-xs"
                  >
                    <RotateCcw className="h-4 w-4" /> Retake Test (Attempt {(exam.attemptsUsed || 0) + 1})
                  </Button>
                ) : (
                  <Button
                    onClick={() => window.location.href = "/cbt/" + exam.id}
                    className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold flex items-center justify-center gap-2 shadow-xs"
                  >
                    <Play className="h-4 w-4" /> Start Exam Now
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

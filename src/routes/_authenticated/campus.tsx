import { useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Building2,
  Users,
  GraduationCap,
  ShieldCheck,
  Mail,
  LogOut,
  Plus,
  Loader2,
  Layers,
  UserPlus,
  Send,
  Search,
  CheckCircle2,
  Award,
  CalendarCheck,
  MessageSquare,
  Share2,
  LayoutDashboard,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  PROFESSOR_FEATURE_OPTIONS,
  campusAddDepartmentFn,
  campusAssignInternToStaffFn,
  campusCreateReferralFn,
  campusMarkInternAttendanceFn,
  campusProvisionHodFn,
  campusProvisionStaffFn,
  campusSendAutomatedEmailFn,
  campusSendMentorMessageFn,
  getMyCampusPortalContextFn,
} from "@/lib/campus-admin.functions";

export const Route = createFileRoute("/_authenticated/campus")({
  head: () => ({ meta: [{ title: "Campus Governance Portal — Vyntyra Connect" }] }),
  component: CampusPortalPage,
});

function CampusPortalPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [userEmail, setUserEmail] = useState("");
  const [campusIdOverride, setCampusIdOverride] = useState<string | undefined>(undefined);
  const [activeTab, setActiveTab] = useState<string>("overview");
  const [internSearch, setInternSearch] = useState("");

  // Department form
  const [deptName, setDeptName] = useState("");
  const [deptPrograms, setDeptPrograms] = useState("BBA, MBA");
  const [addingDept, setAddingDept] = useState(false);

  // HOD / Assistant HOD form
  const [hodName, setHodName] = useState("");
  const [hodEmail, setHodEmail] = useState("");
  const [hodPassword, setHodPassword] = useState("");
  const [hodDept, setHodDept] = useState("");
  const [hodProgram, setHodProgram] = useState("");
  const [hodRoleType, setHodRoleType] = useState<"HOD" | "ASST_HOD">("HOD");
  const [addingHod, setAddingHod] = useState(false);

  // Staff / Professor form
  const [staffName, setStaffName] = useState("");
  const [staffEmail, setStaffEmail] = useState("");
  const [staffPassword, setStaffPassword] = useState("");
  const [staffDept, setStaffDept] = useState("");
  const [staffProgram, setStaffProgram] = useState("");
  const [staffDesignation, setStaffDesignation] = useState("Assistant Professor & Mentor");
  const [addingStaff, setAddingStaff] = useState(false);

  // Assign intern to staff
  const [assignStaffId, setAssignStaffId] = useState("");
  const [assignInternEmail, setAssignInternEmail] = useState("");

  // Email form
  const [mailTo, setMailTo] = useState("");
  const [mailSubject, setMailSubject] = useState("");
  const [mailMessage, setMailMessage] = useState("");
  const [sendingMail, setSendingMail] = useState(false);

  // Professor actions (Attendance, Referrals, Messaging)
  const [attDate, setAttDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [msgToEmail, setMsgToEmail] = useState("");
  const [msgToName, setMsgToName] = useState("");
  const [msgText, setMsgText] = useState("");
  const [refStudentName, setRefStudentName] = useState("");
  const [refStudentEmail, setRefStudentEmail] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const cid = params.get("campusId") || undefined;
    setCampusIdOverride(cid);
    supabase.auth.getSession().then(({ data }) => {
      if (data.session?.user?.email) {
        setUserEmail(data.session.user.email);
      }
    });
  }, []);

  const ctxQ = useQuery({
    queryKey: ["campus-portal-context", userEmail, campusIdOverride],
    queryFn: () =>
      getMyCampusPortalContextFn({
        data: { email: userEmail, campusIdOverride },
      }),
    enabled: Boolean(userEmail || campusIdOverride),
  });

  const data = ctxQ.data as any;
  const campus = data?.campus;
  const tier = data?.tier || "campus_super_admin";
  const hodRecord = data?.hodRecord;
  const staffRecord = data?.staffRecord;
  const interns = data?.interns || [];
  const studentScores = data?.studentScores || [];
  const attendanceList = data?.attendanceList || [];
  const messagesList = data?.messagesList || [];
  const referralsList = data?.referralsList || [];

  const enabled = new Set<string>(campus?.enabledFeatures || []);
  const profEnabled = new Set<string>(
    campus?.professorEnabledFeatures || PROFESSOR_FEATURE_OPTIONS.map((p) => p.id)
  );

  useEffect(() => {
    if (hodRecord) {
      setStaffDept(hodRecord.department);
      setStaffProgram(hodRecord.program);
    } else if (campus?.departments?.[0]) {
      setHodDept(campus.departments[0].name);
      setHodProgram(campus.departments[0].programs?.[0] || "");
      setStaffDept(campus.departments[0].name);
      setStaffProgram(campus.departments[0].programs?.[0] || "");
    }
  }, [campus?.id, hodRecord?.id]);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    navigate({ to: "/auth/campus" });
  };

  if (ctxQ.isLoading) {
    return (
      <div className="min-h-screen bg-[#f8fafc] text-slate-900 flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-slate-900" />
      </div>
    );
  }

  if (!data?.found || !campus) {
    return (
      <div className="min-h-screen bg-[#f8fafc] text-slate-900 flex flex-col items-center justify-center p-6 text-center space-y-4">
        <Building2 className="h-12 w-12 text-slate-400" />
        <h1 className="text-xl font-black">No Campus Governance Profile Found</h1>
        <p className="text-xs text-slate-500 max-w-md">
          Your account ({userEmail || "unknown"}) is not mapped to an active Campus Super Admin, HOD, Assistant HOD, or Faculty Professor role.
        </p>
        <button
          type="button"
          onClick={handleSignOut}
          className="h-10 px-5 rounded-xl bg-slate-900 text-white font-bold text-xs cursor-pointer"
        >
          Back to Campus Login
        </button>
      </div>
    );
  }

  if (!campus.isActive && tier !== "vyntyra_oversight") {
    return (
      <div className="min-h-screen bg-[#f8fafc] text-slate-900 flex flex-col items-center justify-center p-6 text-center space-y-3">
        <ShieldCheck className="h-12 w-12 text-amber-500" />
        <h1 className="text-xl font-black">{campus.campusName} — Access Paused</h1>
        <p className="text-xs text-slate-500">Campus portal access is currently paused by Vyntyra Super Admin.</p>
      </div>
    );
  }

  const refreshCtx = () => qc.invalidateQueries({ queryKey: ["campus-portal-context"] });

  const handleAddDept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deptName.trim()) return toast.error("Enter department name.");
    setAddingDept(true);
    try {
      await campusAddDepartmentFn({
        data: {
          campusId: campus.id,
          departmentName: deptName.trim(),
          programs: deptPrograms.split(",").map((s) => s.trim()).filter(Boolean),
        },
      });
      toast.success(`Department "${deptName}" saved!`);
      setDeptName("");
      await refreshCtx();
    } catch (err: any) {
      toast.error(err?.message || "Failed to add department");
    } finally {
      setAddingDept(false);
    }
  };

  const handleProvisionHod = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddingHod(true);
    try {
      await campusProvisionHodFn({
        data: {
          campusId: campus.id,
          name: hodName,
          email: hodEmail,
          password: hodPassword,
          department: hodDept || "Management",
          program: hodProgram || "BBA",
          roleType: hodRoleType,
        },
      });
      toast.success(`Provisioned ${hodRoleType === "ASST_HOD" ? "Assistant HOD" : "HOD"} (${hodEmail})!`);
      setHodName("");
      setHodEmail("");
      setHodPassword("");
      await refreshCtx();
    } catch (err: any) {
      toast.error(err?.message || "Failed to provision HOD");
    } finally {
      setAddingHod(false);
    }
  };

  const handleProvisionStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddingStaff(true);
    try {
      await campusProvisionStaffFn({
        data: {
          campusId: campus.id,
          name: staffName,
          email: staffEmail,
          password: staffPassword,
          department: staffDept || hodRecord?.department || "Management",
          program: staffProgram || hodRecord?.program || "BBA",
          designation: staffDesignation,
          hodId: hodRecord?.id,
        },
      });
      toast.success(`Provisioned Faculty Professor (${staffEmail})!`);
      setStaffName("");
      setStaffEmail("");
      setStaffPassword("");
      await refreshCtx();
    } catch (err: any) {
      toast.error(err?.message || "Failed to provision faculty");
    } finally {
      setAddingStaff(false);
    }
  };

  const handleAssignIntern = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignStaffId || !assignInternEmail) return toast.error("Select faculty and intern email.");
    try {
      await campusAssignInternToStaffFn({
        data: { campusId: campus.id, staffId: assignStaffId, internEmail: assignInternEmail },
      });
      toast.success("Intern assigned to Faculty Professor!");
      setAssignInternEmail("");
      await refreshCtx();
    } catch (err: any) {
      toast.error(err?.message || "Failed to assign intern");
    }
  };

  const handleSendMail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mailTo.includes("@") || !mailSubject.trim() || !mailMessage.trim()) {
      return toast.error("Enter recipient, subject, and message.");
    }
    setSendingMail(true);
    try {
      await campusSendAutomatedEmailFn({
        data: { campusId: campus.id, toEmail: mailTo, subject: mailSubject, message: mailMessage },
      });
      toast.success(`Email sent to ${mailTo}`);
      setMailTo("");
      setMailSubject("");
      setMailMessage("");
      await refreshCtx();
    } catch (err: any) {
      toast.error(err?.message || "Email failed");
    } finally {
      setSendingMail(false);
    }
  };

  const handleMarkAttendance = async (intern: any, status: "PRESENT" | "ABSENT" | "LATE") => {
    try {
      await campusMarkInternAttendanceFn({
        data: {
          campusId: campus.id,
          internEmail: intern.email,
          internName: intern.full_name,
          date: attDate,
          status,
          markedBy: staffRecord?.name || userEmail,
        },
      });
      toast.success(`Marked ${intern.full_name} ${status} for ${attDate}`);
      await refreshCtx();
    } catch (err: any) {
      toast.error(err?.message || "Failed to mark attendance");
    }
  };

  const handleSendMentorMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgToEmail || !msgText.trim()) return toast.error("Select an intern and type a message.");
    try {
      await campusSendMentorMessageFn({
        data: {
          campusId: campus.id,
          toEmail: msgToEmail,
          toName: msgToName || msgToEmail,
          fromName: staffRecord?.name || userEmail,
          fromEmail: userEmail,
          message: msgText,
        },
      });
      toast.success(`Message sent to ${msgToName || msgToEmail}`);
      setMsgText("");
      await refreshCtx();
    } catch (err: any) {
      toast.error(err?.message || "Failed to send message");
    }
  };

  const handleCreateReferral = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refStudentName.trim() || !refStudentEmail.includes("@")) {
      return toast.error("Enter student name and valid email.");
    }
    try {
      const res = await campusCreateReferralFn({
        data: {
          campusId: campus.id,
          facultyName: staffRecord?.name || userEmail,
          facultyEmail: userEmail,
          studentName: refStudentName,
          studentEmail: refStudentEmail,
          program: staffRecord?.program || "Campus",
        },
      });
      toast.success(`Generated Referral Code: ${res.referral.referralCode}`);
      setRefStudentName("");
      setRefStudentEmail("");
      await refreshCtx();
    } catch (err: any) {
      toast.error(err?.message || "Failed to create referral");
    }
  };

  const filteredInterns = interns.filter((i: any) => {
    if (!internSearch.trim()) return true;
    const hay = `${i.full_name} ${i.email} ${i.domain} ${i.sub_domain} ${i.role_applied}`.toLowerCase();
    return hay.includes(internSearch.toLowerCase());
  });

  // ══════════════════════════════════════════════════════════════════════════
  // TIER 3: PROFESSOR / FACULTY VIEW (Matches Intern Dashboard UI!)
  // ══════════════════════════════════════════════════════════════════════════
  if (tier === "campus_staff") {
    const profTabs = [
      ...(profEnabled.has("prof_overview") ? [{ id: "overview", label: "Overview", icon: LayoutDashboard }] : []),
      ...(profEnabled.has("prof_attendance") ? [{ id: "attendance", label: "Attendance", icon: CalendarCheck }] : []),
      ...(profEnabled.has("prof_intern_referrals") ? [{ id: "referrals", label: "Intern Referrals", icon: Share2 }] : []),
      ...(profEnabled.has("prof_task_emails") ? [{ id: "emails", label: "Task Emails", icon: Mail }] : []),
      ...(profEnabled.has("prof_messaging") ? [{ id: "messages", label: "Messages", icon: MessageSquare }] : []),
      ...(profEnabled.has("prof_scores_view") ? [{ id: "scores", label: "Student Scores", icon: Award }] : []),
    ];

    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-indigo-50/40 text-slate-900">
        {/* Intern-Dashboard Style Header */}
        <header className="sticky top-0 z-30 bg-white/90 backdrop-blur border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {campus.logoUrl ? (
                <img src={campus.logoUrl} alt={campus.campusName} className="h-10 w-10 rounded-xl border border-slate-200 bg-white p-1 object-contain" />
              ) : (
                <div className="h-10 w-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-black">
                  <GraduationCap className="h-5 w-5" />
                </div>
              )}
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-black text-sm text-slate-900">{campus.campusName}</span>
                  <span className="px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 text-[10px] font-bold">
                    Faculty Mentor · {staffRecord?.program}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500">
                  {staffRecord?.name} ({staffRecord?.designation}) · Limited Mentor Access
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="h-9 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign Out
            </button>
          </div>

          <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-3 flex flex-wrap gap-2">
            {profTabs.map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`h-8 px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                    activeTab === t.id
                      ? "bg-indigo-600 text-white shadow-xs"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" /> {t.label}
                </button>
              );
            })}
          </div>
        </header>

        <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
          {activeTab === "overview" && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                  <div className="text-xs text-slate-500">Assigned Interns</div>
                  <div className="text-2xl font-black text-indigo-600 mt-1">{interns.length}</div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                  <div className="text-xs text-slate-500">Attendance Logs</div>
                  <div className="text-2xl font-black text-emerald-600 mt-1">{attendanceList.length}</div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                  <div className="text-xs text-slate-500">Campus Referrals</div>
                  <div className="text-2xl font-black text-slate-900 mt-1">{referralsList.length}</div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                  <div className="text-xs text-slate-500">Messages Sent</div>
                  <div className="text-2xl font-black text-slate-900 mt-1">{messagesList.length}</div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
                <h2 className="text-sm font-black text-slate-900">Your Assigned Campus Interns</h2>
                {interns.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4">No interns assigned to you yet.</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {interns.map((i: any) => (
                      <div key={i.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1">
                        <div className="font-bold text-slate-900">{i.full_name}</div>
                        <div className="text-slate-500">{i.email}</div>
                        <div className="text-indigo-700 font-semibold">{i.role_applied || i.domain}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === "attendance" && profEnabled.has("prof_attendance") && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-sm font-black text-slate-900">Manage Assigned Intern Attendance</h2>
                <input
                  type="date"
                  value={attDate}
                  onChange={(e) => setAttDate(e.target.value)}
                  className="h-9 rounded-xl border border-slate-300 px-3 text-xs"
                />
              </div>
              <div className="space-y-2">
                {interns.map((intern: any) => {
                  const rec = attendanceList.find(
                    (a: any) => a.internEmail === String(intern.email).toLowerCase() && a.date === attDate
                  );
                  return (
                    <div key={intern.id} className="rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div>
                        <div className="font-bold text-slate-900">{intern.full_name}</div>
                        <div className="text-slate-500">{intern.email}</div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {rec && (
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold mr-2">
                            {rec.status}
                          </span>
                        )}
                        {(["PRESENT", "LATE", "ABSENT"] as const).map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => handleMarkAttendance(intern, st)}
                            className={`px-2.5 py-1 rounded-lg font-bold text-[11px] cursor-pointer ${
                              st === "PRESENT"
                                ? "bg-emerald-600 text-white"
                                : st === "LATE"
                                  ? "bg-amber-500 text-white"
                                  : "bg-rose-600 text-white"
                            }`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === "referrals" && profEnabled.has("prof_intern_referrals") && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <form onSubmit={handleCreateReferral} className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 shadow-2xs">
                <h2 className="text-sm font-black text-slate-900">Generate Campus Intern Referral</h2>
                <input
                  type="text"
                  value={refStudentName}
                  onChange={(e) => setRefStudentName(e.target.value)}
                  placeholder="Student Full Name"
                  className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs"
                />
                <input
                  type="email"
                  value={refStudentEmail}
                  onChange={(e) => setRefStudentEmail(e.target.value)}
                  placeholder="Student Email"
                  className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs"
                />
                <button type="submit" className="h-10 px-4 rounded-xl bg-indigo-600 text-white font-bold text-xs cursor-pointer">
                  Create Referral Code
                </button>
              </form>
              <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3 shadow-2xs">
                <h2 className="text-sm font-black text-slate-900">Issued Campus Referrals ({referralsList.length})</h2>
                <div className="space-y-2 max-h-72 overflow-y-auto">
                  {referralsList.map((r: any) => (
                    <div key={r.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs flex items-center justify-between">
                      <div>
                        <div className="font-bold text-slate-900">{r.studentName}</div>
                        <div className="text-slate-500">{r.studentEmail}</div>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-indigo-100 text-indigo-800 font-mono font-black">
                        {r.referralCode}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === "emails" && profEnabled.has("prof_task_emails") && (
            <form onSubmit={handleSendMail} className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 shadow-2xs max-w-2xl">
              <h2 className="text-sm font-black text-slate-900">Send Task Guidance Email to Intern</h2>
              <select
                value={mailTo}
                onChange={(e) => setMailTo(e.target.value)}
                className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs bg-white"
              >
                <option value="">-- Select Assigned Intern --</option>
                {interns.map((i: any) => (
                  <option key={i.id} value={i.email}>
                    {i.full_name} ({i.email})
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={mailSubject}
                onChange={(e) => setMailSubject(e.target.value)}
                placeholder="Task Subject"
                className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs"
              />
              <textarea
                rows={4}
                value={mailMessage}
                onChange={(e) => setMailMessage(e.target.value)}
                placeholder="Task instructions or reminder..."
                className="w-full rounded-xl border border-slate-300 p-3 text-xs"
              />
              <button type="submit" disabled={sendingMail} className="h-10 px-5 rounded-xl bg-indigo-600 text-white font-bold text-xs cursor-pointer">
                {sendingMail ? "Sending..." : "Send Task Email"}
              </button>
            </form>
          )}

          {activeTab === "messages" && profEnabled.has("prof_messaging") && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <form onSubmit={handleSendMentorMessage} className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 shadow-2xs">
                <h2 className="text-sm font-black text-slate-900">Direct Mentor Message</h2>
                <select
                  value={msgToEmail}
                  onChange={(e) => {
                    setMsgToEmail(e.target.value);
                    const found = interns.find((x: any) => x.email === e.target.value);
                    setMsgToName(found?.full_name || "");
                  }}
                  className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs bg-white"
                >
                  <option value="">-- Select Assigned Intern --</option>
                  {interns.map((i: any) => (
                    <option key={i.id} value={i.email}>
                      {i.full_name} ({i.email})
                    </option>
                  ))}
                </select>
                <textarea
                  rows={4}
                  value={msgText}
                  onChange={(e) => setMsgText(e.target.value)}
                  placeholder="Write your guidance message..."
                  className="w-full rounded-xl border border-slate-300 p-3 text-xs"
                />
                <button type="submit" className="h-10 px-5 rounded-xl bg-indigo-600 text-white font-bold text-xs cursor-pointer">
                  Send Message
                </button>
              </form>
              <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3 shadow-2xs">
                <h2 className="text-sm font-black text-slate-900">Recent Mentor Messages</h2>
                <div className="space-y-2 max-h-72 overflow-y-auto">
                  {messagesList.map((m: any) => (
                    <div key={m.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                      <div className="font-bold text-slate-900">To: {m.toName}</div>
                      <div className="text-slate-600 mt-1">{m.message}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === "scores" && profEnabled.has("prof_scores_view") && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 shadow-2xs">
              <h2 className="text-sm font-black text-slate-900">Assigned Student Scores (Read-Only)</h2>
              {studentScores.length === 0 ? (
                <p className="text-xs text-slate-500">No CBT or task evaluation scores recorded yet.</p>
              ) : (
                <div className="space-y-2">
                  {studentScores.map((s: any) => (
                    <div key={s.id} className="rounded-xl border border-slate-200 p-3 flex items-center justify-between text-xs">
                      <div>
                        <div className="font-bold text-slate-900">{s.studentName}</div>
                        <div className="text-slate-500">{s.source} · {s.title}</div>
                      </div>
                      <span className="px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 font-black">
                        {s.score}%
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // TIER 1 & 2: CAMPUS SUPER ADMIN & HOD / ASST HOD (Matches Super Admin UI!)
  // ══════════════════════════════════════════════════════════════════════════
  const canManageDepts = tier === "campus_super_admin" || tier === "vyntyra_oversight";
  const canManageStaff = tier === "campus_super_admin" || tier === "campus_hod" || tier === "vyntyra_oversight";

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900">
      {/* Super-Admin Style Sticky Top Header */}
      <header className="border-b border-slate-200 bg-white sticky top-0 z-30">
        <div className="max-w-[1500px] mx-auto px-4 sm:px-8 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {campus.logoUrl ? (
              <img
                src={campus.logoUrl}
                alt={campus.campusName}
                className="h-10 w-10 rounded-xl bg-white border border-slate-200 p-1 object-contain"
              />
            ) : (
              <div className="h-10 w-10 rounded-xl bg-slate-900 text-white flex items-center justify-center">
                <Building2 className="h-5 w-5" />
              </div>
            )}
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm sm:text-base font-black text-slate-900">{campus.campusName}</h1>
                <span className="px-2.5 py-0.5 rounded-full bg-slate-900 text-white text-[10px] font-black uppercase">
                  {tier === "campus_super_admin"
                    ? "Campus Super Admin"
                    : tier === "campus_hod"
                      ? `${hodRecord?.roleType === "ASST_HOD" ? "Assistant HOD" : "HOD"} · ${hodRecord?.department} (${hodRecord?.program})`
                      : "Vyntyra Oversight"}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                {campus.area}, {campus.state} · Governed by Vyntyra Super Admin
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-500 hidden sm:inline">{userEmail}</span>
            <button
              type="button"
              onClick={handleSignOut}
              className="h-9 px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign Out
            </button>
          </div>
        </div>

        {/* Navigation Pills */}
        <div className="max-w-[1500px] mx-auto px-4 sm:px-8 pb-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("overview")}
            className={`h-8 px-3.5 rounded-lg text-xs font-bold cursor-pointer ${
              activeTab === "overview" ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            Overview
          </button>
          {canManageDepts && (enabled.has("department_management") || enabled.has("hod_management")) && (
            <button
              type="button"
              onClick={() => setActiveTab("departments")}
              className={`h-8 px-3.5 rounded-lg text-xs font-bold cursor-pointer ${
                activeTab === "departments" ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              Departments &amp; HOD / Asst HOD
            </button>
          )}
          {canManageStaff && enabled.has("staff_management") && (
            <button
              type="button"
              onClick={() => setActiveTab("staff")}
              className={`h-8 px-3.5 rounded-lg text-xs font-bold cursor-pointer ${
                activeTab === "staff" ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              Faculty / Professors ({campus.staff.length})
            </button>
          )}
          {enabled.has("intern_monitoring") && (
            <button
              type="button"
              onClick={() => setActiveTab("interns")}
              className={`h-8 px-3.5 rounded-lg text-xs font-bold cursor-pointer ${
                activeTab === "interns" ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              Student Interns ({interns.length})
            </button>
          )}
          {(enabled.has("cbt_assessments") || enabled.has("task_reviews")) && (
            <button
              type="button"
              onClick={() => setActiveTab("scores")}
              className={`h-8 px-3.5 rounded-lg text-xs font-bold cursor-pointer ${
                activeTab === "scores" ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              Student Scores ({studentScores.length})
            </button>
          )}
          {enabled.has("automated_emails") && (
            <button
              type="button"
              onClick={() => setActiveTab("emails")}
              className={`h-8 px-3.5 rounded-lg text-xs font-bold cursor-pointer ${
                activeTab === "emails" ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              Automated Emails ({campus.emailLogs?.length || 0})
            </button>
          )}
        </div>
      </header>

      <main className="max-w-[1500px] mx-auto px-4 sm:px-8 py-6 space-y-6">
        {activeTab === "overview" && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                <div className="text-xs text-slate-500">Departments</div>
                <div className="text-2xl font-black text-slate-900 mt-1">{campus.departments.length}</div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                <div className="text-xs text-slate-500">HODs &amp; Assistant HODs</div>
                <div className="text-2xl font-black text-slate-900 mt-1">{campus.hods.length}</div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                <div className="text-xs text-slate-500">Faculty / Professors</div>
                <div className="text-2xl font-black text-slate-900 mt-1">{campus.staff.length}</div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                <div className="text-xs text-slate-500">Campus Interns</div>
                <div className="text-2xl font-black text-emerald-600 mt-1">{interns.length}</div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3 shadow-2xs">
              <h2 className="text-sm font-black text-slate-900">Campus Governance Hierarchy</h2>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="text-[10px] font-black uppercase text-indigo-700">Tier 1</div>
                  <div className="font-bold text-slate-900 mt-1">Campus Super Admin</div>
                  <div className="text-slate-600 mt-1">Manages Departments &amp; provisions HOD / Assistant HOD dashboards.</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="text-[10px] font-black uppercase text-emerald-700">Tier 2</div>
                  <div className="font-bold text-slate-900 mt-1">HODs &amp; Assistant HODs</div>
                  <div className="text-slate-600 mt-1">Checks student CBT/Task scores &amp; manages Faculty Professors.</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="text-[10px] font-black uppercase text-sky-700">Tier 3</div>
                  <div className="font-bold text-slate-900 mt-1">Faculty / Professors</div>
                  <div className="text-slate-600 mt-1">Limited access: attendance, referrals, task emails &amp; messaging.</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="text-[10px] font-black uppercase text-amber-700">Tier 4</div>
                  <div className="font-bold text-slate-900 mt-1">Vyntyra Super Admin</div>
                  <div className="text-slate-600 mt-1">Full monitoring &amp; feature control across all campuses and interns.</div>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === "departments" && canManageDepts && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form onSubmit={handleAddDept} className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 shadow-2xs">
              <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
                <Layers className="h-4 w-4 text-indigo-600" /> Add Department &amp; Programs
              </h2>
              <input
                type="text"
                value={deptName}
                onChange={(e) => setDeptName(e.target.value)}
                placeholder="Department Name (e.g., Management)"
                className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs"
              />
              <input
                type="text"
                value={deptPrograms}
                onChange={(e) => setDeptPrograms(e.target.value)}
                placeholder="Programs comma-separated (e.g., BBA, MBA)"
                className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs"
              />
              <button type="submit" disabled={addingDept} className="h-10 px-4 rounded-xl bg-slate-900 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer">
                {addingDept ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                Save Department &amp; Programs
              </button>
              <div className="space-y-2 pt-3 border-t border-slate-200">
                {campus.departments.map((d: any) => (
                  <div key={d.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">{d.name}</span>
                    <div className="flex flex-wrap gap-1">
                      {d.programs.map((p: string) => (
                        <span key={p} className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px] font-bold">
                          {p}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </form>

            <form onSubmit={handleProvisionHod} className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 shadow-2xs">
              <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-emerald-600" /> Provision HOD / Assistant HOD Dashboard
              </h2>
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={hodRoleType}
                  onChange={(e) => setHodRoleType(e.target.value as any)}
                  className="h-10 rounded-xl border border-slate-300 px-2.5 text-xs bg-white"
                >
                  <option value="HOD">HOD</option>
                  <option value="ASST_HOD">Assistant HOD</option>
                </select>
                <input
                  type="text"
                  value={hodDept}
                  onChange={(e) => setHodDept(e.target.value)}
                  placeholder="Department (e.g., Management)"
                  className="h-10 rounded-xl border border-slate-300 px-3 text-xs"
                />
                <input
                  type="text"
                  value={hodProgram}
                  onChange={(e) => setHodProgram(e.target.value)}
                  placeholder="Program (BBA/MBA)"
                  className="h-10 rounded-xl border border-slate-300 px-3 text-xs"
                />
              </div>
              <input
                type="text"
                value={hodName}
                onChange={(e) => setHodName(e.target.value)}
                placeholder="Full Name *"
                className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="email"
                  value={hodEmail}
                  onChange={(e) => setHodEmail(e.target.value)}
                  placeholder="Login Email *"
                  className="h-10 rounded-xl border border-slate-300 px-3 text-xs"
                />
                <input
                  type="password"
                  value={hodPassword}
                  onChange={(e) => setHodPassword(e.target.value)}
                  placeholder="Password (6+ chars) *"
                  className="h-10 rounded-xl border border-slate-300 px-3 text-xs"
                />
              </div>
              <button type="submit" disabled={addingHod} className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer">
                {addingHod ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                Create {hodRoleType === "ASST_HOD" ? "Assistant HOD" : "HOD"} &amp; Send Email
              </button>
              <div className="space-y-2 pt-3 border-t border-slate-200">
                {campus.hods.map((h: any) => (
                  <div key={h.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-bold text-slate-900">{h.name}</div>
                      <div className="text-[11px] text-slate-500">{h.email}</div>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                      {h.roleType === "ASST_HOD" ? "Asst HOD" : "HOD"} · {h.department} · {h.program}
                    </span>
                  </div>
                ))}
              </div>
            </form>
          </div>
        )}

        {activeTab === "staff" && canManageStaff && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form onSubmit={handleProvisionStaff} className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 shadow-2xs">
              <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
                <Users className="h-4 w-4 text-indigo-600" /> Add Faculty / Professor (Limited Mentor Access)
              </h2>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  value={staffDept}
                  onChange={(e) => setStaffDept(e.target.value)}
                  placeholder="Department (e.g., Management)"
                  className="h-10 rounded-xl border border-slate-300 px-3 text-xs"
                />
                <input
                  type="text"
                  value={staffProgram}
                  onChange={(e) => setStaffProgram(e.target.value)}
                  placeholder="Program (e.g., BBA / MBA)"
                  className="h-10 rounded-xl border border-slate-300 px-3 text-xs"
                />
              </div>
              <input
                type="text"
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                placeholder="Professor Full Name *"
                className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs"
              />
              <input
                type="text"
                value={staffDesignation}
                onChange={(e) => setStaffDesignation(e.target.value)}
                placeholder="Designation (e.g., Assistant Professor)"
                className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="email"
                  value={staffEmail}
                  onChange={(e) => setStaffEmail(e.target.value)}
                  placeholder="Professor Email *"
                  className="h-10 rounded-xl border border-slate-300 px-3 text-xs"
                />
                <input
                  type="password"
                  value={staffPassword}
                  onChange={(e) => setStaffPassword(e.target.value)}
                  placeholder="Password (6+ chars) *"
                  className="h-10 rounded-xl border border-slate-300 px-3 text-xs"
                />
              </div>
              <button type="submit" disabled={addingStaff} className="h-10 px-4 rounded-xl bg-slate-900 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer">
                {addingStaff ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                Provision Professor &amp; Send Email
              </button>
            </form>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 shadow-2xs">
              <h2 className="text-sm font-black text-slate-900">Assign Interns to Faculty Professor</h2>
              <form onSubmit={handleAssignIntern} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  value={assignStaffId}
                  onChange={(e) => setAssignStaffId(e.target.value)}
                  className="h-10 rounded-xl border border-slate-300 px-2.5 text-xs bg-white"
                >
                  <option value="">-- Select Professor --</option>
                  {campus.staff.map((s: any) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.program})
                    </option>
                  ))}
                </select>
                <select
                  value={assignInternEmail}
                  onChange={(e) => setAssignInternEmail(e.target.value)}
                  className="h-10 rounded-xl border border-slate-300 px-2.5 text-xs bg-white"
                >
                  <option value="">-- Select Intern --</option>
                  {interns.map((i: any) => (
                    <option key={i.id} value={i.email}>
                      {i.full_name} ({i.email})
                    </option>
                  ))}
                </select>
                <button type="submit" className="h-10 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs cursor-pointer">
                  Assign Intern
                </button>
              </form>

              <div className="space-y-2 pt-2 border-t border-slate-200 max-h-72 overflow-y-auto">
                {campus.staff.map((s: any) => (
                  <div key={s.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900">{s.name}</span>
                      <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px] font-bold">
                        {s.department} · {s.program}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500">{s.designation} · {s.email}</div>
                    <div className="text-[10px] text-emerald-700 font-semibold">
                      Assigned Interns: {s.assignedInternEmails?.length || 0}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === "interns" && (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
                <GraduationCap className="h-4 w-4 text-emerald-600" />
                Student Internship Journey ({filteredInterns.length})
              </h2>
              <div className="relative w-full sm:w-72">
                <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={internSearch}
                  onChange={(e) => setInternSearch(e.target.value)}
                  placeholder="Search intern name, email, domain..."
                  className="w-full h-9 rounded-xl border border-slate-300 pl-9 pr-3 text-xs"
                />
              </div>
            </div>

            {filteredInterns.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">No campus interns found for this scope yet.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredInterns.map((intern: any) => (
                  <div key={intern.id} className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-black text-slate-900">{intern.full_name}</div>
                        <div className="text-[11px] text-slate-500">{intern.email}</div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold uppercase">
                        {intern.status}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-700 font-medium">
                      {intern.role_applied || "Intern"} · {intern.domain || "General"}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      Grad: {intern.graduation_year || "—"} · Phone: {intern.phone || "—"}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === "scores" && (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 shadow-2xs">
            <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
              <Award className="h-4 w-4 text-indigo-600" />
              Student CBT &amp; Internship Task Scores ({studentScores.length})
            </h2>
            {studentScores.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">No CBT or task evaluation scores recorded for this campus yet.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {studentScores.map((s: any) => (
                  <div key={s.id} className="rounded-xl border border-slate-200 bg-slate-50 p-4 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-bold text-slate-900">{s.studentName} {s.internId ? `(${s.internId})` : ""}</div>
                      <div className="text-[11px] text-slate-500">{s.source} · {s.title}</div>
                    </div>
                    <span className="px-3 py-1 rounded-full bg-slate-900 text-white font-black">
                      {s.score}%
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === "emails" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form onSubmit={handleSendMail} className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 shadow-2xs">
              <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
                <Mail className="h-4 w-4 text-indigo-600" /> Send Branded Campus Email
              </h2>
              <input
                type="email"
                value={mailTo}
                onChange={(e) => setMailTo(e.target.value)}
                placeholder="Recipient email (intern / HOD / staff)"
                className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs"
              />
              <input
                type="text"
                value={mailSubject}
                onChange={(e) => setMailSubject(e.target.value)}
                placeholder="Email Subject"
                className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs"
              />
              <textarea
                rows={4}
                value={mailMessage}
                onChange={(e) => setMailMessage(e.target.value)}
                placeholder="Message body..."
                className="w-full rounded-xl border border-slate-300 p-3 text-xs"
              />
              <button type="submit" disabled={sendingMail} className="h-10 px-4 rounded-xl bg-slate-900 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer">
                {sendingMail ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                Send Email
              </button>
            </form>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3 shadow-2xs">
              <h2 className="text-sm font-black text-slate-900">Automated Email Delivery Logs</h2>
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {(campus.emailLogs || []).map((log: any) => (
                  <div key={log.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 truncate">{log.subject}</div>
                      <div className="text-[11px] text-slate-500 truncate">To: {log.to} · {log.type}</div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 inline-flex items-center gap-1 ${
                        log.status === "SENT" ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"
                      }`}
                    >
                      <CheckCircle2 className="h-3 w-3" /> {log.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

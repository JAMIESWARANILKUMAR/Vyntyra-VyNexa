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
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  campusAddDepartmentFn,
  campusAssignInternToStaffFn,
  campusProvisionHodFn,
  campusProvisionStaffFn,
  campusSendAutomatedEmailFn,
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
  const [activeTab, setActiveTab] = useState<"overview" | "departments" | "staff" | "interns" | "emails">("overview");
  const [internSearch, setInternSearch] = useState("");

  // Department form
  const [deptName, setDeptName] = useState("");
  const [deptPrograms, setDeptPrograms] = useState("BBA, MBA");
  const [addingDept, setAddingDept] = useState(false);

  // HOD form
  const [hodName, setHodName] = useState("");
  const [hodEmail, setHodEmail] = useState("");
  const [hodPassword, setHodPassword] = useState("");
  const [hodDept, setHodDept] = useState("");
  const [hodProgram, setHodProgram] = useState("");
  const [addingHod, setAddingHod] = useState(false);

  // Staff form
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

  const data = ctxQ.data;
  const campus = data?.campus;
  const tier = data?.tier || "campus_super_admin";
  const hodRecord = data?.hodRecord;
  const staffRecord = data?.staffRecord;
  const interns = data?.interns || [];
  const enabled = new Set(campus?.enabledFeatures || []);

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
      <div className="min-h-screen bg-[#05060a] text-white flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-indigo-400" />
      </div>
    );
  }

  if (!data?.found || !campus) {
    return (
      <div className="min-h-screen bg-[#05060a] text-white flex flex-col items-center justify-center p-6 text-center space-y-4">
        <Building2 className="h-12 w-12 text-zinc-500" />
        <h1 className="text-xl font-black">No Campus Governance Profile Found</h1>
        <p className="text-xs text-zinc-400 max-w-md">
          Your account ({userEmail || "unknown"}) is not mapped to an active Campus Super Admin, HOD, or Faculty Staff role. Contact Vyntyra Super Admin.
        </p>
        <button
          type="button"
          onClick={handleSignOut}
          className="h-10 px-5 rounded-xl bg-white text-black font-black text-xs cursor-pointer"
        >
          Back to Campus Login
        </button>
      </div>
    );
  }

  if (!campus.isActive && tier !== "vyntyra_oversight") {
    return (
      <div className="min-h-screen bg-[#05060a] text-white flex flex-col items-center justify-center p-6 text-center space-y-3">
        <ShieldCheck className="h-12 w-12 text-amber-400" />
        <h1 className="text-xl font-black">{campus.campusName} — Access Paused</h1>
        <p className="text-xs text-zinc-400">Campus portal access is currently paused by Vyntyra Super Admin.</p>
      </div>
    );
  }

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
      await qc.invalidateQueries({ queryKey: ["campus-portal-context"] });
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
        },
      });
      toast.success(`Provisioned ${hodProgram || "Department"} HOD (${hodEmail}) & sent welcome email!`);
      setHodName("");
      setHodEmail("");
      setHodPassword("");
      await qc.invalidateQueries({ queryKey: ["campus-portal-context"] });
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
      toast.success(`Provisioned Faculty Staff (${staffEmail}) & sent welcome email!`);
      setStaffName("");
      setStaffEmail("");
      setStaffPassword("");
      await qc.invalidateQueries({ queryKey: ["campus-portal-context"] });
    } catch (err: any) {
      toast.error(err?.message || "Failed to provision staff");
    } finally {
      setAddingStaff(false);
    }
  };

  const handleAssignIntern = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignStaffId || !assignInternEmail) return toast.error("Select staff and intern email.");
    try {
      await campusAssignInternToStaffFn({
        data: { campusId: campus.id, staffId: assignStaffId, internEmail: assignInternEmail },
      });
      toast.success("Intern assigned to Faculty Mentor!");
      setAssignInternEmail("");
      await qc.invalidateQueries({ queryKey: ["campus-portal-context"] });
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
      toast.success(`Automated email dispatched to ${mailTo}`);
      setMailTo("");
      setMailSubject("");
      setMailMessage("");
      await qc.invalidateQueries({ queryKey: ["campus-portal-context"] });
    } catch (err: any) {
      toast.error(err?.message || "Email failed");
    } finally {
      setSendingMail(false);
    }
  };

  const filteredInterns = interns.filter((i: any) => {
    if (!internSearch.trim()) return true;
    const hay = `${i.full_name} ${i.email} ${i.domain} ${i.sub_domain} ${i.role_applied}`.toLowerCase();
    return hay.includes(internSearch.toLowerCase());
  });

  const canManageDepts = tier === "campus_super_admin" || tier === "vyntyra_oversight";
  const canManageStaff = tier === "campus_super_admin" || tier === "campus_hod" || tier === "vyntyra_oversight";

  return (
    <div className="min-h-screen bg-[#05060a] text-white">
      {/* Top Branded Campus Header */}
      <header className="border-b border-zinc-800 bg-[#0b0d13]/95 backdrop-blur sticky top-0 z-30">
        <div className="max-w-[1500px] mx-auto px-4 sm:px-8 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {campus.logoUrl ? (
              <img
                src={campus.logoUrl}
                alt={campus.campusName}
                className="h-10 w-10 rounded-xl bg-white p-1 object-contain"
              />
            ) : (
              <div className="h-10 w-10 rounded-xl bg-white text-black flex items-center justify-center">
                <Building2 className="h-5 w-5" />
              </div>
            )}
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm sm:text-base font-black text-white">{campus.campusName}</h1>
                <span className="px-2 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-500/30 text-[10px] font-black uppercase text-indigo-300">
                  {tier === "campus_super_admin"
                    ? "Campus Super Admin"
                    : tier === "campus_hod"
                      ? `HOD · ${hodRecord?.department} (${hodRecord?.program})`
                      : tier === "campus_staff"
                        ? `Faculty · ${staffRecord?.program}`
                        : "Vyntyra Oversight"}
                </span>
              </div>
              <p className="text-[11px] text-zinc-400">
                {campus.area}, {campus.state} · Powered by Vyntyra Connect
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-zinc-400 hidden sm:inline">{userEmail}</span>
            <button
              type="button"
              onClick={handleSignOut}
              className="h-9 px-3 rounded-xl border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-xs font-bold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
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
              activeTab === "overview" ? "bg-white text-black" : "bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
            }`}
          >
            Overview
          </button>
          {canManageDepts && (enabled.has("department_management") || enabled.has("hod_management")) && (
            <button
              type="button"
              onClick={() => setActiveTab("departments")}
              className={`h-8 px-3.5 rounded-lg text-xs font-bold cursor-pointer ${
                activeTab === "departments" ? "bg-white text-black" : "bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
              }`}
            >
              Departments &amp; HOD Dashboards
            </button>
          )}
          {canManageStaff && enabled.has("staff_management") && (
            <button
              type="button"
              onClick={() => setActiveTab("staff")}
              className={`h-8 px-3.5 rounded-lg text-xs font-bold cursor-pointer ${
                activeTab === "staff" ? "bg-white text-black" : "bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
              }`}
            >
              Faculty &amp; Staff ({campus.staff.length})
            </button>
          )}
          {enabled.has("intern_monitoring") && (
            <button
              type="button"
              onClick={() => setActiveTab("interns")}
              className={`h-8 px-3.5 rounded-lg text-xs font-bold cursor-pointer ${
                activeTab === "interns" ? "bg-white text-black" : "bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
              }`}
            >
              Campus Interns ({interns.length})
            </button>
          )}
          {enabled.has("automated_emails") && (
            <button
              type="button"
              onClick={() => setActiveTab("emails")}
              className={`h-8 px-3.5 rounded-lg text-xs font-bold cursor-pointer ${
                activeTab === "emails" ? "bg-white text-black" : "bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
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
              <div className="rounded-2xl border border-zinc-800 bg-[#0c0e14] p-5">
                <div className="text-xs text-zinc-400">Departments</div>
                <div className="text-2xl font-black mt-1">{campus.departments.length}</div>
              </div>
              <div className="rounded-2xl border border-zinc-800 bg-[#0c0e14] p-5">
                <div className="text-xs text-zinc-400">Departmental HODs</div>
                <div className="text-2xl font-black mt-1">{campus.hods.length}</div>
              </div>
              <div className="rounded-2xl border border-zinc-800 bg-[#0c0e14] p-5">
                <div className="text-xs text-zinc-400">Faculty / Staff</div>
                <div className="text-2xl font-black mt-1">{campus.staff.length}</div>
              </div>
              <div className="rounded-2xl border border-zinc-800 bg-[#0c0e14] p-5">
                <div className="text-xs text-zinc-400">Active Campus Interns</div>
                <div className="text-2xl font-black text-emerald-400 mt-1">{interns.length}</div>
              </div>
            </div>

            <div className="rounded-2xl border border-zinc-800 bg-[#0c0e14] p-6 space-y-3">
              <h2 className="text-sm font-black text-white">Structured Campus Governance Hierarchy</h2>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
                <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-4">
                  <div className="text-[10px] font-black uppercase text-indigo-400">Tier 1</div>
                  <div className="font-bold text-white mt-1">Campus Super Admin</div>
                  <div className="text-zinc-400 mt-1">Creates Departments &amp; Programs (e.g., Management → BBA, MBA) and provisions HODs.</div>
                </div>
                <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-4">
                  <div className="text-[10px] font-black uppercase text-emerald-400">Tier 2</div>
                  <div className="font-bold text-white mt-1">Departmental HODs</div>
                  <div className="text-zinc-400 mt-1">Separate BBA / MBA / Tech dashboards to manage Faculty Staff &amp; department interns.</div>
                </div>
                <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-4">
                  <div className="text-[10px] font-black uppercase text-sky-400">Tier 3</div>
                  <div className="font-bold text-white mt-1">Faculty / Professors</div>
                  <div className="text-zinc-400 mt-1">Monitors assigned interns, task reports, attendance, and sends mentor guidance.</div>
                </div>
                <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-4">
                  <div className="text-[10px] font-black uppercase text-amber-400">Tier 4</div>
                  <div className="font-bold text-white mt-1">Vyntyra Oversight</div>
                  <div className="text-zinc-400 mt-1">Vyntyra Super Admin &amp; Employees monitor all campuses, HODs, staff, and interns.</div>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === "departments" && canManageDepts && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form onSubmit={handleAddDept} className="rounded-2xl border border-zinc-800 bg-[#0c0e14] p-6 space-y-4">
              <h2 className="text-sm font-black text-white flex items-center gap-2">
                <Layers className="h-4 w-4 text-indigo-400" /> Add Department &amp; Programs
              </h2>
              <input
                type="text"
                value={deptName}
                onChange={(e) => setDeptName(e.target.value)}
                placeholder="Department Name (e.g., Management)"
                className="w-full h-10 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-xs text-white"
              />
              <input
                type="text"
                value={deptPrograms}
                onChange={(e) => setDeptPrograms(e.target.value)}
                placeholder="Programs comma-separated (e.g., BBA, MBA)"
                className="w-full h-10 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-xs text-white"
              />
              <button
                type="submit"
                disabled={addingDept}
                className="h-10 px-4 rounded-xl bg-white text-black font-black text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                {addingDept ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                Save Department &amp; Programs
              </button>

              <div className="space-y-2 pt-3 border-t border-zinc-800">
                {campus.departments.map((d) => (
                  <div key={d.id} className="rounded-xl border border-zinc-800 bg-zinc-950 p-3 flex items-center justify-between">
                    <span className="text-xs font-bold text-white">{d.name}</span>
                    <div className="flex flex-wrap gap-1">
                      {d.programs.map((p) => (
                        <span key={p} className="px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 text-[10px] font-bold">
                          {p}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </form>

            <form onSubmit={handleProvisionHod} className="rounded-2xl border border-zinc-800 bg-[#0c0e14] p-6 space-y-4">
              <h2 className="text-sm font-black text-white flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-emerald-400" /> Provision Departmental HOD Dashboard
              </h2>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  value={hodDept}
                  onChange={(e) => setHodDept(e.target.value)}
                  placeholder="Department (e.g., Management)"
                  className="h-10 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-xs text-white"
                />
                <input
                  type="text"
                  value={hodProgram}
                  onChange={(e) => setHodProgram(e.target.value)}
                  placeholder="Program (e.g., BBA or MBA)"
                  className="h-10 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-xs text-white"
                />
              </div>
              <input
                type="text"
                value={hodName}
                onChange={(e) => setHodName(e.target.value)}
                placeholder="HOD Full Name *"
                className="w-full h-10 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-xs text-white"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="email"
                  value={hodEmail}
                  onChange={(e) => setHodEmail(e.target.value)}
                  placeholder="HOD Login Email *"
                  className="h-10 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-xs text-white"
                />
                <input
                  type="password"
                  value={hodPassword}
                  onChange={(e) => setHodPassword(e.target.value)}
                  placeholder="Password (6+ chars) *"
                  className="h-10 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-xs text-white"
                />
              </div>
              <button
                type="submit"
                disabled={addingHod}
                className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                {addingHod ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                Create HOD &amp; Send Welcome Email
              </button>

              <div className="space-y-2 pt-3 border-t border-zinc-800">
                {campus.hods.map((h) => (
                  <div key={h.id} className="rounded-xl border border-zinc-800 bg-zinc-950 p-3 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-bold text-white">{h.name}</div>
                      <div className="text-[11px] text-zinc-400">{h.email}</div>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                      {h.department} · {h.program}
                    </span>
                  </div>
                ))}
              </div>
            </form>
          </div>
        )}

        {activeTab === "staff" && canManageStaff && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form onSubmit={handleProvisionStaff} className="rounded-2xl border border-zinc-800 bg-[#0c0e14] p-6 space-y-4">
              <h2 className="text-sm font-black text-white flex items-center gap-2">
                <Users className="h-4 w-4 text-sky-400" /> Add Faculty / Staff Mentor
              </h2>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  value={staffDept}
                  onChange={(e) => setStaffDept(e.target.value)}
                  placeholder="Department (e.g., Management)"
                  className="h-10 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-xs text-white"
                />
                <input
                  type="text"
                  value={staffProgram}
                  onChange={(e) => setStaffProgram(e.target.value)}
                  placeholder="Program (e.g., BBA / MBA)"
                  className="h-10 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-xs text-white"
                />
              </div>
              <input
                type="text"
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                placeholder="Professor / Staff Name *"
                className="w-full h-10 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-xs text-white"
              />
              <input
                type="text"
                value={staffDesignation}
                onChange={(e) => setStaffDesignation(e.target.value)}
                placeholder="Designation (e.g., Assistant Professor)"
                className="w-full h-10 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-xs text-white"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="email"
                  value={staffEmail}
                  onChange={(e) => setStaffEmail(e.target.value)}
                  placeholder="Staff Email *"
                  className="h-10 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-xs text-white"
                />
                <input
                  type="password"
                  value={staffPassword}
                  onChange={(e) => setStaffPassword(e.target.value)}
                  placeholder="Password (6+ chars) *"
                  className="h-10 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-xs text-white"
                />
              </div>
              <button
                type="submit"
                disabled={addingStaff}
                className="h-10 px-4 rounded-xl bg-white text-black font-black text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                {addingStaff ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                Provision Staff &amp; Send Email
              </button>
            </form>

            <div className="rounded-2xl border border-zinc-800 bg-[#0c0e14] p-6 space-y-4">
              <h2 className="text-sm font-black text-white">Assign Interns to Faculty Mentor</h2>
              <form onSubmit={handleAssignIntern} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  value={assignStaffId}
                  onChange={(e) => setAssignStaffId(e.target.value)}
                  className="h-10 rounded-xl border border-zinc-700 bg-zinc-950 px-2.5 text-xs text-white"
                >
                  <option value="">-- Select Staff --</option>
                  {campus.staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.program})
                    </option>
                  ))}
                </select>
                <select
                  value={assignInternEmail}
                  onChange={(e) => setAssignInternEmail(e.target.value)}
                  className="h-10 rounded-xl border border-zinc-700 bg-zinc-950 px-2.5 text-xs text-white"
                >
                  <option value="">-- Select Intern --</option>
                  {interns.map((i: any) => (
                    <option key={i.id} value={i.email}>
                      {i.full_name} ({i.email})
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="h-10 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs cursor-pointer"
                >
                  Assign Intern
                </button>
              </form>

              <div className="space-y-2 pt-2 border-t border-zinc-800 max-h-72 overflow-y-auto">
                {campus.staff.map((s) => (
                  <div key={s.id} className="rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white">{s.name}</span>
                      <span className="px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 text-[10px] font-bold">
                        {s.department} · {s.program}
                      </span>
                    </div>
                    <div className="text-[11px] text-zinc-400">{s.designation} · {s.email}</div>
                    <div className="text-[10px] text-emerald-400">
                      Assigned Interns: {s.assignedInternEmails?.length || 0}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === "interns" && (
          <div className="rounded-2xl border border-zinc-800 bg-[#0c0e14] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-black text-white flex items-center gap-2">
                <GraduationCap className="h-4 w-4 text-emerald-400" />
                Campus Intern Monitoring ({filteredInterns.length})
              </h2>
              <div className="relative w-full sm:w-72">
                <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  value={internSearch}
                  onChange={(e) => setInternSearch(e.target.value)}
                  placeholder="Search intern name, email, domain..."
                  className="w-full h-9 rounded-xl border border-zinc-700 bg-zinc-950 pl-9 pr-3 text-xs text-white"
                />
              </div>
            </div>

            {filteredInterns.length === 0 ? (
              <p className="text-xs text-zinc-500 py-8 text-center">No campus interns found for this scope yet.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredInterns.map((intern: any) => (
                  <div key={intern.id} className="rounded-xl border border-zinc-800 bg-zinc-950 p-4 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-black text-white">{intern.full_name}</div>
                        <div className="text-[11px] text-zinc-400">{intern.email}</div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold uppercase">
                        {intern.status}
                      </span>
                    </div>
                    <div className="text-[11px] text-zinc-300">
                      {intern.role_applied || "Intern"} · {intern.domain || "General"}
                    </div>
                    <div className="text-[10px] text-zinc-500">
                      Grad: {intern.graduation_year || "—"} · Phone: {intern.phone || "—"}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === "emails" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form onSubmit={handleSendMail} className="rounded-2xl border border-zinc-800 bg-[#0c0e14] p-6 space-y-4">
              <h2 className="text-sm font-black text-white flex items-center gap-2">
                <Mail className="h-4 w-4 text-sky-400" /> Send Branded Campus Email
              </h2>
              <input
                type="email"
                value={mailTo}
                onChange={(e) => setMailTo(e.target.value)}
                placeholder="Recipient email (intern / HOD / staff)"
                className="w-full h-10 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-xs text-white"
              />
              <input
                type="text"
                value={mailSubject}
                onChange={(e) => setMailSubject(e.target.value)}
                placeholder="Email Subject"
                className="w-full h-10 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-xs text-white"
              />
              <textarea
                rows={4}
                value={mailMessage}
                onChange={(e) => setMailMessage(e.target.value)}
                placeholder="Message body..."
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 p-3 text-xs text-white"
              />
              <button
                type="submit"
                disabled={sendingMail}
                className="h-10 px-4 rounded-xl bg-white text-black font-black text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                {sendingMail ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                Send Email
              </button>
            </form>

            <div className="rounded-2xl border border-zinc-800 bg-[#0c0e14] p-6 space-y-3">
              <h2 className="text-sm font-black text-white">Automated Email Delivery Logs</h2>
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {(campus.emailLogs || []).map((log) => (
                  <div key={log.id} className="rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-xs flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">{log.subject}</div>
                      <div className="text-[11px] text-zinc-400 truncate">To: {log.to} · {log.type}</div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 inline-flex items-center gap-1 ${
                        log.status === "SENT" ? "bg-emerald-500/20 text-emerald-300" : "bg-rose-500/20 text-rose-300"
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

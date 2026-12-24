import { createServerFn } from "@tanstack/react-start";
import { Resend } from "resend";
import { getAdminClient } from "@/integrations/supabase/admin";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getEnv } from "@/lib/env";

export const CAMPUS_FEATURE_OPTIONS = [
  { id: "dashboard_overview", label: "Campus Overview & Analytics" },
  { id: "department_management", label: "Departments & Programs (BBA/MBA/Tech)" },
  { id: "hod_management", label: "HOD & Assistant HOD Dashboards" },
  { id: "staff_management", label: "Faculty / Professor Management" },
  { id: "intern_monitoring", label: "Intern Monitoring (Application → Completion)" },
  { id: "cbt_assessments", label: "Student CBT & Internship Scores" },
  { id: "task_reviews", label: "Task Reports & Reviews" },
  { id: "attendance_reports", label: "Attendance & Progress Logs" },
  { id: "automated_emails", label: "Automated Email Console & Logs" },
  { id: "certificates_marksheets", label: "Certificates & Marksheets" },
] as const;

export const PROFESSOR_FEATURE_OPTIONS = [
  { id: "prof_overview", label: "Faculty Overview & Assigned Interns" },
  { id: "prof_intern_referrals", label: "Intern Referrals & Access Invites" },
  { id: "prof_attendance", label: "Manage Intern Attendance" },
  { id: "prof_task_emails", label: "Send Task Emails to Interns" },
  { id: "prof_messaging", label: "Direct Mentor-Intern Messaging" },
  { id: "prof_scores_view", label: "View Assigned Intern Scores (Read-Only)" },
] as const;

export type CampusFeatureId = (typeof CAMPUS_FEATURE_OPTIONS)[number]["id"];
export type ProfessorFeatureId = (typeof PROFESSOR_FEATURE_OPTIONS)[number]["id"];

export interface CustomCampusItem {
  id: string;
  name: string;
  area: string;
  state: string;
  code?: string;
  createdAt: string;
}

export interface CampusDepartment {
  id: string;
  name: string;
  programs: string[];
  createdAt: string;
}

export interface CampusHod {
  id: string;
  authUserId?: string | null;
  name: string;
  email: string;
  department: string;
  program: string;
  roleType?: "HOD" | "ASST_HOD";
  isActive: boolean;
  createdAt: string;
}

export interface CampusStaff {
  id: string;
  authUserId?: string | null;
  name: string;
  email: string;
  department: string;
  program: string;
  designation: string;
  hodId?: string | null;
  assignedInternEmails: string[];
  isActive: boolean;
  createdAt: string;
}

export interface CampusEmailLog {
  id: string;
  to: string;
  subject: string;
  type: "CAMPUS_ADMIN_WELCOME" | "HOD_WELCOME" | "STAFF_WELCOME" | "CAMPUS_NOTIFICATION";
  status: "SENT" | "FAILED";
  sentAt: string;
  error?: string;
}

export interface CampusConfig {
  id: string;
  campusName: string;
  area: string;
  state: string;
  logoUrl: string;
  adminName: string;
  adminEmail: string;
  authUserId?: string | null;
  enabledFeatures: string[];
  professorEnabledFeatures?: string[];
  autoEmailEnabled: boolean;
  isActive: boolean;
  departments: CampusDepartment[];
  hods: CampusHod[];
  staff: CampusStaff[];
  emailLogs: CampusEmailLog[];
  createdAt: string;
  updatedAt: string;
}

const CUSTOM_CAMPUSES_KEY = "custom_campuses_registry";
const CAMPUS_CONFIGS_KEY = "campus_admin_configs";

async function readSettingJson<T>(key: string, fallback: T): Promise<T> {
  const admin = getAdminClient();
  const { data: row } = await admin
    .from("site_settings")
    .select("value")
    .eq("id", key)
    .maybeSingle();
  if (!row?.value) return fallback;
  try {
    return JSON.parse(String(row.value)) as T;
  } catch {
    return fallback;
  }
}

async function writeSettingJson(key: string, val: unknown): Promise<void> {
  const admin = getAdminClient();
  const { error } = await admin.from("site_settings").upsert(
    {
      id: key,
      enabled: true,
      value: JSON.stringify(val),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );
  if (error) throw new Error(error.message);
}

async function ensureSupabaseAuthAccount(params: {
  email: string;
  password: string;
  fullName: string;
  roleMeta: Record<string, any>;
}): Promise<string> {
  const admin = getAdminClient();
  const cleanEmail = params.email.trim().toLowerCase();

  // Check if user exists in profiles or auth list
  const { data: existingList } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const existingUser = existingList?.users?.find(
    (u) => (u.email || "").toLowerCase() === cleanEmail
  );

  let userId = existingUser?.id || "";
  if (existingUser) {
    const { data: updated, error: updErr } = await admin.auth.admin.updateUserById(existingUser.id, {
      password: params.password,
      email_confirm: true,
      user_metadata: {
        ...(existingUser.user_metadata || {}),
        full_name: params.fullName,
        ...params.roleMeta,
      },
    });
    if (updErr) throw new Error(updErr.message);
    userId = updated?.user?.id || existingUser.id;
  } else {
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: cleanEmail,
      password: params.password,
      email_confirm: true,
      user_metadata: {
        full_name: params.fullName,
        ...params.roleMeta,
      },
    });
    if (createErr) throw new Error(createErr.message);
    userId = created?.user?.id || "";
  }

  // Upsert profile row cleanly (role="employee" or "campus_admin" fallback)
  try {
    await admin.from("profiles").upsert(
      {
        id: userId,
        email: cleanEmail,
        full_name: params.fullName,
        role: "campus_admin",
        department: params.roleMeta.department || params.roleMeta.campus_name || null,
        position: params.roleMeta.campus_role || "Campus Admin",
      },
      { onConflict: "id" }
    );
  } catch {
    // If enum constraint rejects 'campus_admin', keep profile with 'employee' and rely on user_metadata + campus_admin_configs
    try {
      await admin.from("profiles").upsert(
        {
          id: userId,
          email: cleanEmail,
          full_name: params.fullName,
          role: "employee",
          department: params.roleMeta.department || params.roleMeta.campus_name || null,
          position: params.roleMeta.campus_role || "Campus Admin",
        },
        { onConflict: "id" }
      );
    } catch {}
  }

  return userId;
}

async function sendCampusEmail(params: {
  to: string;
  subject: string;
  campusName: string;
  logoUrl?: string;
  heading: string;
  bodyHtml: string;
  type: CampusEmailLog["type"];
}): Promise<CampusEmailLog> {
  const resendKey = getEnv("RESEND_API_KEY");
  const nowIso = new Date().toISOString();
  if (!resendKey || !params.to.includes("@")) {
    return {
      id: `log_${Date.now()}`,
      to: params.to,
      subject: params.subject,
      type: params.type,
      status: "FAILED",
      sentAt: nowIso,
      error: !resendKey ? "RESEND_API_KEY missing" : "Invalid email",
    };
  }

  const portalUrl = `${getEnv("VITE_APP_URL") || "https://vyntyra-vynexa.jamianil37.workers.dev"}/auth/campus`;
  const logoHtml = params.logoUrl
    ? `<img src="${params.logoUrl}" alt="${params.campusName}" style="height:44px;width:44px;object-fit:contain;border-radius:8px;background:#fff;padding:4px;margin-right:12px;" />`
    : "";

  const html = `
  <div style="font-family:'Segoe UI',Arial,sans-serif;max-width:640px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;color:#0f172a;">
    <div style="background:#0f172a;padding:22px 26px;color:#ffffff;display:flex;align-items:center;">
      ${logoHtml}
      <div>
        <div style="font-size:11px;letter-spacing:1.5px;text-transform:uppercase;color:#94a3b8;font-weight:700;">Vyntyra Connect · Campus Governance</div>
        <h1 style="margin:4px 0 0;font-size:18px;font-weight:800;color:#ffffff;">${params.heading}</h1>
      </div>
    </div>
    <div style="padding:24px 26px;font-size:14px;line-height:1.65;">
      ${params.bodyHtml}
      <div style="margin:22px 0;">
        <a href="${portalUrl}" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;padding:11px 20px;border-radius:8px;font-weight:700;font-size:13px;">Open Campus Portal</a>
      </div>
      <p style="font-size:12px;color:#64748b;margin-top:20px;">Powered by <strong>Vyntyra Consultancy Services · Project VyNexa</strong></p>
    </div>
  </div>`;

  try {
    const resend = new Resend(resendKey);
    const res = await resend.emails.send({
      from: "Vyntyra Campus Governance <noreply@vyntyraconsultancyservices.in>",
      to: [params.to],
      subject: params.subject,
      html,
    });
    if (res.error) {
      return {
        id: `log_${Date.now()}`,
        to: params.to,
        subject: params.subject,
        type: params.type,
        status: "FAILED",
        sentAt: nowIso,
        error: res.error.message,
      };
    }
    return {
      id: `log_${Date.now()}`,
      to: params.to,
      subject: params.subject,
      type: params.type,
      status: "SENT",
      sentAt: nowIso,
    };
  } catch (err: any) {
    return {
      id: `log_${Date.now()}`,
      to: params.to,
      subject: params.subject,
      type: params.type,
      status: "FAILED",
      sentAt: nowIso,
      error: err?.message || "Send failed",
    };
  }
}

export const listCustomCampusesFn = createServerFn({ method: "GET" }).handler(async () => {
  const campuses = await readSettingJson<CustomCampusItem[]>(CUSTOM_CAMPUSES_KEY, []);
  return { campuses };
});

export const addCustomCampusFn = createServerFn({ method: "POST" })
  .inputValidator((d: { name: string; area: string; state: string; code?: string }) => d)
  .handler(async ({ data }) => {
    const name = data.name.trim();
    const area = data.area.trim();
    const state = data.state.trim();
    if (!name || !state) throw new Error("Campus name and state are required.");

    const existing = await readSettingJson<CustomCampusItem[]>(CUSTOM_CAMPUSES_KEY, []);
    const item: CustomCampusItem = {
      id: `cc_${Date.now()}`,
      name,
      area: area || "Main Campus",
      state,
      code: data.code?.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    const updated = [item, ...existing.filter((c) => c.name.toLowerCase() !== name.toLowerCase())];
    await writeSettingJson(CUSTOM_CAMPUSES_KEY, updated);
    return { campus: item, campuses: updated };
  });

export const listCampusConfigsFn = createServerFn({ method: "GET" }).handler(async () => {
  const configs = await readSettingJson<CampusConfig[]>(CAMPUS_CONFIGS_KEY, []);
  return { configs };
});

export const provisionCampusAdminFn = createServerFn({ method: "POST" })
  .inputValidator(
    (d: {
      campusName: string;
      area: string;
      state: string;
      logoBase64?: string;
      logoFileName?: string;
      logoUrl?: string;
      adminName: string;
      adminEmail: string;
      adminPassword: string;
      enabledFeatures: string[];
      professorEnabledFeatures?: string[];
      autoEmailEnabled: boolean;
    }) => d
  )
  .handler(async ({ data }) => {
    if (!data.campusName.trim()) throw new Error("Select or enter a Campus Name.");
    if (!data.adminEmail.trim() || !data.adminEmail.includes("@")) throw new Error("Valid Campus Admin email is required.");
    if (!data.adminPassword || data.adminPassword.length < 6) throw new Error("Password must be at least 6 characters.");

    const admin = getAdminClient();
    const configs = await readSettingJson<CampusConfig[]>(CAMPUS_CONFIGS_KEY, []);
    const existingIdx = configs.findIndex(
      (c) => c.campusName.toLowerCase() === data.campusName.trim().toLowerCase()
    );
    const campusId =
      existingIdx >= 0
        ? configs[existingIdx].id
        : `camp_${data.campusName.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 24)}_${Date.now().toString(36)}`;

    let logoUrl = (data.logoUrl || (existingIdx >= 0 ? configs[existingIdx].logoUrl : "")).trim();
    if (data.logoBase64) {
      try {
        const cleanB64 = data.logoBase64.includes(",") ? data.logoBase64.split(",")[1] : data.logoBase64;
        const safeName = (data.logoFileName || "logo.png").replace(/[^a-zA-Z0-9._-]/g, "_");
        const path = `campus-logos/${campusId}-${safeName}`;
        const bytes = Buffer.from(cleanB64, "base64");
        const { error: upErr } = await admin.storage
          .from("resumes")
          .upload(path, bytes, { contentType: "image/png", upsert: true });
        if (!upErr) {
          const { data: pub } = admin.storage.from("resumes").getPublicUrl(path);
          if (pub?.publicUrl) logoUrl = pub.publicUrl;
        }
      } catch {}
    }

    const authUserId = await ensureSupabaseAuthAccount({
      email: data.adminEmail,
      password: data.adminPassword,
      fullName: data.adminName.trim() || `${data.campusName} Admin`,
      roleMeta: {
        campus_role: "campus_super_admin",
        campus_id: campusId,
        campus_name: data.campusName.trim(),
      },
    });

    const nowIso = new Date().toISOString();
    const prev = existingIdx >= 0 ? configs[existingIdx] : null;
    const emailLogs = prev?.emailLogs ? [...prev.emailLogs] : [];

    if (data.autoEmailEnabled) {
      const log = await sendCampusEmail({
        to: data.adminEmail.trim(),
        subject: `Campus Super Admin Access Provisioned — ${data.campusName}`,
        campusName: data.campusName,
        logoUrl,
        heading: `${data.campusName} — Campus Super Admin Portal`,
        bodyHtml: `
          <p>Dear <strong>${data.adminName || "Campus Administrator"}</strong>,</p>
          <p>Your institution <strong>${data.campusName}</strong> (${data.area}, ${data.state}) has been provisioned with a dedicated <strong>Campus Super Admin</strong> dashboard on Vyntyra Connect.</p>
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:14px 18px;margin:14px 0;">
            <div><strong>Login Email:</strong> ${data.adminEmail.trim()}</div>
            <div><strong>Temporary Password:</strong> ${data.adminPassword}</div>
            <div><strong>Enabled Modules:</strong> ${data.enabledFeatures.length} module(s)</div>
          </div>
          <p>You can now create Departments &amp; Programs (e.g., BBA, MBA), provision Departmental HOD dashboards, and monitor all campus interns.</p>
        `,
        type: "CAMPUS_ADMIN_WELCOME",
      });
      emailLogs.unshift(log);
    }

    const nextConfig: CampusConfig = {
      id: campusId,
      campusName: data.campusName.trim(),
      area: data.area.trim(),
      state: data.state.trim(),
      logoUrl,
      adminName: data.adminName.trim() || "Campus Super Admin",
      adminEmail: data.adminEmail.trim().toLowerCase(),
      authUserId,
      enabledFeatures: data.enabledFeatures,
      professorEnabledFeatures: data.professorEnabledFeatures ?? prev?.professorEnabledFeatures ?? PROFESSOR_FEATURE_OPTIONS.map((f) => f.id),
      autoEmailEnabled: data.autoEmailEnabled,
      isActive: true,
      departments: prev?.departments || [],
      hods: prev?.hods || [],
      staff: prev?.staff || [],
      emailLogs: emailLogs.slice(0, 60),
      createdAt: prev?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    const updatedConfigs =
      existingIdx >= 0
        ? configs.map((c, idx) => (idx === existingIdx ? nextConfig : c))
        : [nextConfig, ...configs];
    await writeSettingJson(CAMPUS_CONFIGS_KEY, updatedConfigs);

    return { config: nextConfig };
  });

export const updateCampusFeaturesFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      campusId: string;
      enabledFeatures?: string[];
      professorEnabledFeatures?: string[];
      isActive?: boolean;
      autoEmailEnabled?: boolean;
    }) => d
  )
  .handler(async ({ data }) => {
    const configs = await readSettingJson<CampusConfig[]>(CAMPUS_CONFIGS_KEY, []);
    const updated = configs.map((c) =>
      c.id === data.campusId
        ? {
            ...c,
            enabledFeatures: data.enabledFeatures ?? c.enabledFeatures,
            professorEnabledFeatures: data.professorEnabledFeatures ?? c.professorEnabledFeatures ?? PROFESSOR_FEATURE_OPTIONS.map((f) => f.id),
            isActive: data.isActive ?? c.isActive,
            autoEmailEnabled: data.autoEmailEnabled ?? c.autoEmailEnabled,
            updatedAt: new Date().toISOString(),
          }
        : c
    );
    await writeSettingJson(CAMPUS_CONFIGS_KEY, updated);
    return { success: true };
  });

export const campusAddDepartmentFn = createServerFn({ method: "POST" })
  .inputValidator((d: { campusId: string; departmentName: string; programs: string[] }) => d)
  .handler(async ({ data }) => {
    const deptName = data.departmentName.trim();
    if (!deptName) throw new Error("Department name is required.");
    const programs = data.programs.map((p) => p.trim()).filter(Boolean);

    const configs = await readSettingJson<CampusConfig[]>(CAMPUS_CONFIGS_KEY, []);
    const idx = configs.findIndex((c) => c.id === data.campusId);
    if (idx < 0) throw new Error("Campus configuration not found.");

    const existingDept = configs[idx].departments.find(
      (dp) => dp.name.toLowerCase() === deptName.toLowerCase()
    );
    const nextDepts = existingDept
      ? configs[idx].departments.map((dp) =>
          dp.id === existingDept.id
            ? { ...dp, programs: Array.from(new Set([...dp.programs, ...programs])) }
            : dp
        )
      : [
          ...configs[idx].departments,
          {
            id: `dept_${Date.now()}`,
            name: deptName,
            programs: programs.length ? programs : [deptName],
            createdAt: new Date().toISOString(),
          },
        ];

    configs[idx] = { ...configs[idx], departments: nextDepts, updatedAt: new Date().toISOString() };
    await writeSettingJson(CAMPUS_CONFIGS_KEY, configs);
    return { departments: nextDepts };
  });

export const campusProvisionHodFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      campusId: string;
      name: string;
      email: string;
      password: string;
      department: string;
      program: string;
      roleType?: "HOD" | "ASST_HOD";
    }) => d
  )
  .handler(async ({ data }) => {
    if (!data.name.trim() || !data.email.includes("@") || data.password.length < 6) {
      throw new Error("HOD Name, valid Email, and Password (6+ chars) are required.");
    }
    const configs = await readSettingJson<CampusConfig[]>(CAMPUS_CONFIGS_KEY, []);
    const idx = configs.findIndex((c) => c.id === data.campusId);
    if (idx < 0) throw new Error("Campus configuration not found.");
    const campus = configs[idx];

    const roleType = data.roleType || "HOD";
    const hodId = `hod_${Date.now()}`;
    const authUserId = await ensureSupabaseAuthAccount({
      email: data.email,
      password: data.password,
      fullName: data.name.trim(),
      roleMeta: {
        campus_role: roleType === "ASST_HOD" ? "campus_asst_hod" : "campus_hod",
        campus_id: campus.id,
        campus_name: campus.campusName,
        department: data.department.trim(),
        program: data.program.trim(),
      },
    });

    const hod: CampusHod = {
      id: hodId,
      authUserId,
      name: data.name.trim(),
      email: data.email.trim().toLowerCase(),
      department: data.department.trim(),
      program: data.program.trim(),
      roleType,
      isActive: true,
      createdAt: new Date().toISOString(),
    };

    const emailLogs = [...campus.emailLogs];
    if (campus.autoEmailEnabled) {
      const log = await sendCampusEmail({
        to: hod.email,
        subject: `Departmental HOD Dashboard Access — ${campus.campusName} (${hod.department} · ${hod.program})`,
        campusName: campus.campusName,
        logoUrl: campus.logoUrl,
        heading: `${hod.program} HOD Dashboard — ${campus.campusName}`,
        bodyHtml: `
          <p>Dear <strong>${hod.name}</strong>,</p>
          <p>You have been assigned as <strong>Head of Department (HOD)</strong> for <strong>${hod.department} (${hod.program})</strong> at ${campus.campusName}.</p>
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:14px 18px;margin:14px 0;">
            <div><strong>Login Email:</strong> ${hod.email}</div>
            <div><strong>Password:</strong> ${data.password}</div>
          </div>
          <p>Log in to manage your department Faculty/Staff and monitor your ${hod.program} interns.</p>
        `,
        type: "HOD_WELCOME",
      });
      emailLogs.unshift(log);
    }

    configs[idx] = {
      ...campus,
      hods: [hod, ...campus.hods.filter((h) => h.email !== hod.email)],
      emailLogs: emailLogs.slice(0, 60),
      updatedAt: new Date().toISOString(),
    };
    await writeSettingJson(CAMPUS_CONFIGS_KEY, configs);
    return { hod };
  });

export const campusProvisionStaffFn = createServerFn({ method: "POST" })
  .inputValidator(
    (d: {
      campusId: string;
      name: string;
      email: string;
      password: string;
      department: string;
      program: string;
      designation?: string;
      hodId?: string;
    }) => d
  )
  .handler(async ({ data }) => {
    if (!data.name.trim() || !data.email.includes("@") || data.password.length < 6) {
      throw new Error("Staff Name, valid Email, and Password (6+ chars) are required.");
    }
    const configs = await readSettingJson<CampusConfig[]>(CAMPUS_CONFIGS_KEY, []);
    const idx = configs.findIndex((c) => c.id === data.campusId);
    if (idx < 0) throw new Error("Campus configuration not found.");
    const campus = configs[idx];

    const staffId = `staff_${Date.now()}`;
    const authUserId = await ensureSupabaseAuthAccount({
      email: data.email,
      password: data.password,
      fullName: data.name.trim(),
      roleMeta: {
        campus_role: "campus_staff",
        campus_id: campus.id,
        campus_name: campus.campusName,
        department: data.department.trim(),
        program: data.program.trim(),
      },
    });

    const member: CampusStaff = {
      id: staffId,
      authUserId,
      name: data.name.trim(),
      email: data.email.trim().toLowerCase(),
      department: data.department.trim(),
      program: data.program.trim(),
      designation: data.designation?.trim() || "Faculty Mentor",
      hodId: data.hodId || null,
      assignedInternEmails: [],
      isActive: true,
      createdAt: new Date().toISOString(),
    };

    const emailLogs = [...campus.emailLogs];
    if (campus.autoEmailEnabled) {
      const log = await sendCampusEmail({
        to: member.email,
        subject: `Faculty Mentor Portal Access — ${campus.campusName} (${member.program})`,
        campusName: campus.campusName,
        logoUrl: campus.logoUrl,
        heading: `Faculty Mentor Portal — ${campus.campusName}`,
        bodyHtml: `
          <p>Dear <strong>${member.name}</strong>,</p>
          <p>Your <strong>${member.designation}</strong> account for <strong>${member.department} (${member.program})</strong> at ${campus.campusName} is active.</p>
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:14px 18px;margin:14px 0;">
            <div><strong>Login Email:</strong> ${member.email}</div>
            <div><strong>Password:</strong> ${data.password}</div>
          </div>
          <p>Log in to monitor and guide your assigned interns.</p>
        `,
        type: "STAFF_WELCOME",
      });
      emailLogs.unshift(log);
    }

    configs[idx] = {
      ...campus,
      staff: [member, ...campus.staff.filter((s) => s.email !== member.email)],
      emailLogs: emailLogs.slice(0, 60),
      updatedAt: new Date().toISOString(),
    };
    await writeSettingJson(CAMPUS_CONFIGS_KEY, configs);
    return { staff: member };
  });

export const campusAssignInternToStaffFn = createServerFn({ method: "POST" })
  .inputValidator((d: { campusId: string; staffId: string; internEmail: string }) => d)
  .handler(async ({ data }) => {
    const configs = await readSettingJson<CampusConfig[]>(CAMPUS_CONFIGS_KEY, []);
    const idx = configs.findIndex((c) => c.id === data.campusId);
    if (idx < 0) throw new Error("Campus not found.");
    const email = data.internEmail.trim().toLowerCase();
    configs[idx].staff = configs[idx].staff.map((s) =>
      s.id === data.staffId
        ? { ...s, assignedInternEmails: Array.from(new Set([...(s.assignedInternEmails || []), email])) }
        : s
    );
    configs[idx].updatedAt = new Date().toISOString();
    await writeSettingJson(CAMPUS_CONFIGS_KEY, configs);
    return { success: true };
  });

export const campusSendAutomatedEmailFn = createServerFn({ method: "POST" })
  .inputValidator((d: { campusId: string; toEmail: string; subject: string; message: string }) => d)
  .handler(async ({ data }) => {
    const configs = await readSettingJson<CampusConfig[]>(CAMPUS_CONFIGS_KEY, []);
    const idx = configs.findIndex((c) => c.id === data.campusId);
    if (idx < 0) throw new Error("Campus not found.");
    const campus = configs[idx];

    const log = await sendCampusEmail({
      to: data.toEmail.trim(),
      subject: data.subject.trim(),
      campusName: campus.campusName,
      logoUrl: campus.logoUrl,
      heading: data.subject.trim(),
      bodyHtml: `<p>${data.message.replace(/\n/g, "<br/>")}</p>`,
      type: "CAMPUS_NOTIFICATION",
    });

    configs[idx].emailLogs = [log, ...(campus.emailLogs || [])].slice(0, 60);
    configs[idx].updatedAt = new Date().toISOString();
    await writeSettingJson(CAMPUS_CONFIGS_KEY, configs);
    if (log.status === "FAILED") throw new Error(log.error || "Email failed");
    return { log };
  });

export const getMyCampusPortalContextFn = createServerFn({ method: "POST" })
  .inputValidator((d: { email: string; campusIdOverride?: string }) => d)
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    const email = data.email.trim().toLowerCase();
    const configs = await readSettingJson<CampusConfig[]>(CAMPUS_CONFIGS_KEY, []);

    let campus: CampusConfig | null = null;
    let tier: "campus_super_admin" | "campus_hod" | "campus_staff" | "vyntyra_oversight" = "vyntyra_oversight";
    let hodRecord: CampusHod | null = null;
    let staffRecord: CampusStaff | null = null;

    if (data.campusIdOverride) {
      campus = configs.find((c) => c.id === data.campusIdOverride) || null;
      tier = "vyntyra_oversight";
    } else {
      for (const c of configs) {
        if (c.adminEmail.toLowerCase() === email) {
          campus = c;
          tier = "campus_super_admin";
          break;
        }
        const h = c.hods.find((x) => x.email.toLowerCase() === email);
        if (h) {
          campus = c;
          tier = "campus_hod";
          hodRecord = h;
          break;
        }
        const s = c.staff.find((x) => x.email.toLowerCase() === email);
        if (s) {
          campus = c;
          tier = "campus_staff";
          staffRecord = s;
          break;
        }
      }
    }

    if (!campus) {
      return { found: false, allCampuses: configs };
    }

    // Fetch applications & intern profiles belonging to this campus
    const campusKeyword = campus.campusName.split(",")[0].trim();
    const [{ data: apps }, { data: cbtSubs }, draftsRow, attendanceList, messagesList, referralsList] = await Promise.all([
      admin
        .from("applications")
        .select("id, full_name, email, phone, status, college, state, domain, sub_domain, role_applied, graduation_year, created_at")
        .ilike("college", `%${campusKeyword}%`)
        .order("created_at", { ascending: false })
        .limit(300),
      admin
        .from("cbt_submissions")
        .select("id, exam_id, total_score, submitted_at, profiles(email, full_name, intern_id), cbt_exams(title, passing_score)")
        .order("submitted_at", { ascending: false })
        .limit(400),
      readSettingJson<any[]>("handbook_task_drafts", []),
      readSettingJson<any[]>(`campus_attendance_${campus.id}`, []),
      readSettingJson<any[]>(`campus_messages_${campus.id}`, []),
      readSettingJson<any[]>(`campus_referrals_${campus.id}`, []),
    ]);

    let interns = (apps || []) as any[];
    if (tier === "campus_hod" && hodRecord) {
      const progLower = hodRecord.program.toLowerCase();
      const deptLower = hodRecord.department.toLowerCase();
      const scoped = interns.filter((a) => {
        const hay = `${a.domain || ""} ${a.sub_domain || ""} ${a.role_applied || ""}`.toLowerCase();
        return hay.includes(progLower) || hay.includes(deptLower);
      });
      if (scoped.length > 0) interns = scoped;
    } else if (tier === "campus_staff" && staffRecord) {
      const assigned = new Set((staffRecord.assignedInternEmails || []).map((e) => e.toLowerCase()));
      if (assigned.size > 0) {
        interns = interns.filter((a) => assigned.has(String(a.email || "").toLowerCase()));
      } else {
        const progLower = staffRecord.program.toLowerCase();
        const scoped = interns.filter((a) =>
          `${a.domain || ""} ${a.sub_domain || ""} ${a.role_applied || ""}`.toLowerCase().includes(progLower)
        );
        if (scoped.length > 0) interns = scoped;
      }
    }

    const internEmailSet = new Set(interns.map((i) => String(i.email || "").toLowerCase()));
    const studentScores: any[] = [];
    for (const s of (cbtSubs || []) as any[]) {
      const em = String(s.profiles?.email || "").toLowerCase();
      if (internEmailSet.has(em)) {
        studentScores.push({
          id: s.id,
          source: "CBT Exam",
          studentName: s.profiles?.full_name || em,
          studentEmail: em,
          internId: s.profiles?.intern_id || "",
          title: s.cbt_exams?.title || "CBT Assessment",
          score: s.total_score ?? 0,
          date: s.submitted_at,
        });
      }
    }
    for (const d of draftsRow || []) {
      const em = String(d.internEmail || "").toLowerCase();
      if (internEmailSet.has(em)) {
        studentScores.push({
          id: d.id,
          source: "Task Audit",
          studentName: d.internName || em,
          studentEmail: em,
          internId: d.internId || "",
          title: d.taskTitle || d.handbookTitle || "Task Review",
          score: d.overallScore ?? 0,
          date: d.reviewedAt,
        });
      }
    }

    return {
      found: true,
      tier,
      campus,
      hodRecord,
      staffRecord,
      interns,
      studentScores,
      attendanceList,
      messagesList,
      referralsList,
      allCampuses: configs,
    };
  });

export const campusMarkInternAttendanceFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { campusId: string; internEmail: string; internName: string; date: string; status: "PRESENT" | "ABSENT" | "LATE"; markedBy: string }) => d)
  .handler(async ({ data }) => {
    const key = `campus_attendance_${data.campusId}`;
    const list = await readSettingJson<any[]>(key, []);
    const rec = {
      id: `att_${Date.now()}`,
      internEmail: data.internEmail.toLowerCase(),
      internName: data.internName,
      date: data.date,
      status: data.status,
      markedBy: data.markedBy,
      markedAt: new Date().toISOString(),
    };
    const next = [rec, ...list.filter((x) => !(x.internEmail === rec.internEmail && x.date === rec.date))].slice(0, 500);
    await writeSettingJson(key, next);
    return { record: rec };
  });

export const campusSendMentorMessageFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { campusId: string; toEmail: string; toName: string; fromName: string; fromEmail: string; message: string }) => d)
  .handler(async ({ data }) => {
    const key = `campus_messages_${data.campusId}`;
    const list = await readSettingJson<any[]>(key, []);
    const rec = {
      id: `msg_${Date.now()}`,
      toEmail: data.toEmail.toLowerCase(),
      toName: data.toName,
      fromName: data.fromName,
      fromEmail: data.fromEmail.toLowerCase(),
      message: data.message.trim(),
      sentAt: new Date().toISOString(),
    };
    await writeSettingJson(key, [rec, ...list].slice(0, 300));
    return { message: rec };
  });

export const campusCreateReferralFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { campusId: string; facultyName: string; facultyEmail: string; studentName: string; studentEmail: string; program: string }) => d)
  .handler(async ({ data }) => {
    const key = `campus_referrals_${data.campusId}`;
    const list = await readSettingJson<any[]>(key, []);
    const code = `VYNT-${data.program.replace(/[^A-Z0-9]/gi, "").toUpperCase().slice(0, 4) || "CAMP"}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
    const rec = {
      id: `ref_${Date.now()}`,
      referralCode: code,
      facultyName: data.facultyName,
      facultyEmail: data.facultyEmail.toLowerCase(),
      studentName: data.studentName.trim(),
      studentEmail: data.studentEmail.trim().toLowerCase(),
      program: data.program,
      createdAt: new Date().toISOString(),
    };
    await writeSettingJson(key, [rec, ...list].slice(0, 300));
    return { referral: rec };
  });

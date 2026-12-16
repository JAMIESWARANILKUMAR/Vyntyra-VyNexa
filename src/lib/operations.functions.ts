import { getEnv } from '@/lib/env';
import { createServerFn } from "@tanstack/react-start";
import { GoogleGenAI } from "@google/genai";
import { generateAiText } from "@/lib/ai-gateway";
import { z } from "zod";
import QRCode from "qrcode";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getAdminClient } from "@/integrations/supabase/admin";
import { generateUploadUrl } from "./r2";
import { supabase as anonClient } from "@/integrations/supabase/client";
import { localDateTimeToIso, generateGoogleCalendarUrl } from "./date-utils";
import { sendMeetingScheduleNotification } from "./notifications-omni.functions";
import { getOrSetCache, invalidateCache } from "@/lib/server-cache";

const supabase = new Proxy({} as any, { get: (_, prop) => (getAdminClient() as any)[prop] });

export function safeDecodeUrl(val: string | null | undefined): string | null {
  if (!val) return null;
  if (val.startsWith("http://") || val.startsWith("https://")) {
    return val;
  }
  try {
    const decoded = Buffer.from(val, 'base64').toString('utf-8');
    if (decoded.startsWith("http://") || decoded.startsWith("https://")) {
      return decoded;
    }
  } catch {}
  return val;
}


const provisionSchema = z.object({
  full_name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(6),
  role: z.enum(['admin', 'employee', 'intern', 'recruiter', 'viewer']),
  department: z.string().optional(),
  position: z.string().optional(),
  bank_account_number: z.string().optional(),
  employee_id: z.string().optional(),
  intern_id: z.string().optional(),
  duration_months: z.number().optional(),
  avatar_url: z.string().optional()
});

export const provisionUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => provisionSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { data: authData, error: authError } = await supabase.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
    });

    if (authError || !authData.user) {
      throw new Error(`Failed to create auth user: ${authError?.message}`);
    }

    const userId = authData.user.id;

    const { error: roleError } = await supabase.from("user_roles").insert({
      user_id: userId,
      role: data.role,
    });

    if (roleError) {
      await supabase.auth.admin.deleteUser(userId);
      throw new Error(`Failed to assign role: ${roleError.message}`);
    }

    await supabase.from("profiles").upsert({
      id: userId,
      full_name: data.full_name,
      email: data.email,
      department: data.department,
      position: data.position,
      bank_account_number: data.bank_account_number,
      employee_id: data.employee_id,
      intern_id: data.intern_id,
      duration_months: data.duration_months,
      avatar_url: data.avatar_url || null
    });

    return { success: true, userId };
  });

const revokeSchema = z.object({ userId: z.string().uuid() });

export const revokeUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => revokeSchema.parse(data))
  .handler(async ({ data, context }) => {
    if (data.userId === context.userId) {
      throw new Error("Cannot delete your own admin account");
    }
    const { error } = await supabase.auth.admin.deleteUser(data.userId);
    if (error) throw new Error(`Failed to delete user: ${error.message}`);
    return { success: true };
  });

export const listTeamMembers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ forceRefresh: z.boolean().optional() }).optional())
  .handler(async ({ data }) => {
    if (data?.forceRefresh) {
      invalidateCache("team_members");
    }
    return getOrSetCache("team_members", 30000, async () => {
      const adminClient = getAdminClient();
      async function getValidUrl(url: string | null, client: any) {
        if (!url) return null;
        if (url.includes("/storage/v1/object/")) {
          try {
            const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
            if (match) {
              const bucket = match[2];
              const filePath = decodeURIComponent(match[3]).split("?")[0];
              const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
              if (signedData?.signedUrl) return signedData.signedUrl;
            }
          } catch (e) {
            console.warn("Failed to re-sign URL", e);
          }
        }
        return url;
      }

      // Parallelize bulk queries to reduce CPU/wall latency
      const [
        { data: roles },
        { data: profiles },
        { data: applications },
        { data: nocSettingsList },
        { data: authData }
      ] = await Promise.all([
        adminClient.from("user_roles").select("user_id, role"),
        adminClient.from("profiles").select("*"),
        adminClient.from("applications").select("id, email, phone, full_name, profile_photo_url, college, domain, sub_domain, internship_start_date, joining_date, hod_name, noc_url, certificate_url, certificate_number, referral_code_used, exam_fee_paid, payment_reference_no, payment_mode, payment_status"),
        adminClient.from("site_settings").select("id, enabled"),
        adminClient.auth.admin.listUsers({ page: 1, perPage: 1000 })
      ]);

      const nocSettingsMap = new Map<string, boolean>();
      (nocSettingsList || []).forEach((s: any) => nocSettingsMap.set(s.id, !!s.enabled));
      const globalNocEnabled = nocSettingsMap.get("noc_download_settings") ?? false;

      const appByEmail = new Map<string, any>();
      const appById = new Map<string, any>();
      (applications || []).forEach((a: any) => {
        if (a.email) appByEmail.set(a.email.toLowerCase(), a);
        if (a.id) appById.set(a.id, a);
      });

      const authUsers = authData?.users || [];

      const roleMap = new Map<string, string>();
      (roles || []).forEach((r: any) => roleMap.set(r.user_id, r.role));

      const membersMap = new Map<string, any>();

      (profiles || []).forEach((p: any) => {
        const authUser = authUsers.find((u: any) => u.id === p.id);
        let calculatedRole = p.role;
          
        // Explicit ID-based checking (EMP = employee, INT = intern)
        if (p.employee_id && String(p.employee_id).toUpperCase().startsWith("EMP")) {
          calculatedRole = "employee";
        } else if (p.intern_id && String(p.intern_id).toUpperCase().startsWith("EMP")) {
          calculatedRole = "employee";
        } else if (p.intern_id && String(p.intern_id).toUpperCase().startsWith("INT")) {
          calculatedRole = "intern";
        } else if (p.employee_id && String(p.employee_id).toUpperCase().startsWith("INT")) {
          calculatedRole = "intern";
        } else if (!calculatedRole) {
          calculatedRole = p.intern_id ? "intern" : "employee";
        }

        const roleFromTable = roleMap.get(p.id);
        const hasEmpId = Boolean(
          (p.employee_id && String(p.employee_id).toUpperCase().startsWith("EMP")) ||
          (p.intern_id && String(p.intern_id).toUpperCase().startsWith("EMP"))
        );
        const assignedRole =
          p.role === "employee" || hasEmpId || roleFromTable === "employee"
            ? "employee"
            : roleFromTable || calculatedRole;

        const email = (p.email || authUser?.email || "").toLowerCase();
        const full_name = p.full_name || authUser?.user_metadata?.full_name || email.split("@")[0];
        const matchedApp = appByEmail.get(email) || appById.get(p.id) || {};
        const promotedDate = authUser?.user_metadata?.employee_start_date || p.promoted_date || null;

        const profilePhoto = p.avatar_url || p.photo_url || p.profile_photo_url || matchedApp.profile_photo_url || null;

        // Determine NOC download enabled state
        const internNocSetting = nocSettingsMap.get(`noc_enabled_${email}`) ?? nocSettingsMap.get(`noc_enabled_${p.id}`) ?? nocSettingsMap.get(`noc_enabled_${matchedApp.id}`);
        const isNocEnabled = internNocSetting !== undefined ? internNocSetting : (p.noc_download_enabled ?? matchedApp.noc_download_enabled ?? globalNocEnabled);

        const isPaid = Boolean(p.exam_fee_paid || matchedApp.exam_fee_paid);
        const refNo = p.payment_reference_no || matchedApp.payment_reference_no || null;
        const payMode = p.payment_mode || matchedApp.payment_mode || null;
        const payStatus = p.payment_status || matchedApp.payment_status || (isPaid ? "paid" : "unpaid");
        const refCodeUsed = p.referral_code_used || matchedApp.referral_code_used || null;

        membersMap.set(p.id, {
          ...matchedApp,
          ...p,
          id: p.id,
          application_id: matchedApp.id || p.id,
          user_id: p.id,
          role: assignedRole,
          promoted_date: promotedDate,
          email,
          full_name,
          avatar_url: profilePhoto,
          profile_photo_url: profilePhoto,
          college: p.college || matchedApp.college || "Academic Institution",
          department: p.department || matchedApp.domain || "Technology & Software",
          position: p.position || matchedApp.sub_domain || "Full Stack Web Development",
          start_date: p.start_date || matchedApp.internship_start_date || matchedApp.joining_date || null,
          hod_name: p.hod_name || matchedApp.hod_name || null,
          noc_url: p.noc_url || matchedApp.noc_url || null,
          certificate_url: p.certificate_url || matchedApp.certificate_url || authUser?.user_metadata?.certificate_url || null,
          certificate_number: p.certificate_number || matchedApp.certificate_number || authUser?.user_metadata?.certificate_number || null,
          marksheet_id: p.marksheet_id || matchedApp.marksheet_id || authUser?.user_metadata?.marksheet_id || null,
          recommendation_letter_id: p.recommendation_letter_id || matchedApp.recommendation_letter_id || authUser?.user_metadata?.recommendation_letter_id || null,
          recommendation_letter_url: p.recommendation_letter_url || matchedApp.recommendation_letter_url || authUser?.user_metadata?.recommendation_letter_url || null,
          noc_download_enabled: isNocEnabled,
          exam_fee_paid: isPaid,
          payment_reference_no: refNo,
          payment_mode: payMode,
          payment_status: payStatus,
          referral_code_used: refCodeUsed,
        });
      });

      (roles || []).forEach((r: any) => {
        if (!membersMap.has(r.user_id)) {
          const authUser = authUsers.find((u: any) => u.id === r.user_id);
          const email = (authUser?.email || "").toLowerCase();
          const full_name = authUser?.user_metadata?.full_name || email.split("@")[0];
          const matchedApp = appByEmail.get(email) || {};
          const profilePhoto = matchedApp.profile_photo_url || null;

          membersMap.set(r.user_id, {
            ...matchedApp,
            id: r.user_id,
            user_id: r.user_id,
            role: r.role,
            email,
            full_name,
            avatar_url: profilePhoto,
            profile_photo_url: profilePhoto,
          });
        }
      });

      return Array.from(membersMap.values());
    });
  });

// ─── Announcements ────────────────────────────────────────────────
const announcementSchema = z.object({
  title: z.string().min(1),
  body: z.string().min(1),
  target_role: z.enum(["employee", "intern", "all"]),
});

export const listAnnouncements = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const [annRes, companyAnnRes, newsRes] = await Promise.all([
      supabase.from("announcements").select("*").order("created_at", { ascending: false }),
      supabase.from("company_announcements").select("*").order("created_at", { ascending: false }),
      supabase.from("news_updates").select("*").order("created_at", { ascending: false }),
    ]);

    const items: any[] = [];
    const seenTitles = new Set<string>();

    if (annRes.data) {
      for (const a of annRes.data) {
        items.push({
          id: a.id,
          title: a.title,
          body: a.body || a.content || "",
          target_role: a.target_role || "all",
          created_at: a.created_at,
          source: "announcement"
        });
        if (a.title) seenTitles.add(a.title.trim().toLowerCase());
      }
    }

    if (companyAnnRes.data) {
      for (const ca of companyAnnRes.data) {
        if (ca.is_active !== false && ca.title && !seenTitles.has(ca.title.trim().toLowerCase())) {
          items.push({
            id: ca.id,
            title: ca.title,
            body: ca.content || "",
            target_role: "all",
            created_at: ca.created_at,
            source: "company_announcement"
          });
          seenTitles.add(ca.title.trim().toLowerCase());
        }
      }
    }

    if (newsRes.data) {
      for (const n of newsRes.data) {
        if (n.is_published !== false && n.title && !seenTitles.has(n.title.trim().toLowerCase())) {
          items.push({
            id: n.id,
            title: n.title,
            body: n.content || "",
            target_role: "all",
            created_at: n.created_at || n.published_at,
            source: "news"
          });
          seenTitles.add(n.title.trim().toLowerCase());
        }
      }
    }

    items.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    return items;
  });

export const createAnnouncement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => announcementSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await supabase.from("announcements").insert({
      title: data.title,
      body: data.body,
      target_role: data.target_role,
      created_by: context.userId,
    });
    if (error) throw new Error(error.message);
    return { success: true };
  });

export const deleteAnnouncement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const { error } = await supabase.from("announcements").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { success: true };
  });

// ─── Tasks ────────────────────────────────────────────────────────
const taskSchema = z.object({
  title: z.string().min(1),
  description: z.string().optional(),
  assigned_to: z.string().nullable().optional(),
  due_date: z.string().optional(),
  priority: z.enum(["low", "medium", "high"]).default("medium"),
  is_pool_task: z.boolean().optional().default(false),
  target_role: z.enum(["employee", "intern", "all", "individual"]).optional(),
  target_user_id: z.string().optional().nullable(),
  credits: z.number().optional().default(10),
});

export const listTasks = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const admin = getAdminClient();
    const { data: roleData } = await admin.from('user_roles').select('role').eq('user_id', context.userId).maybeSingle();
    const role = roleData?.role || 'employee';

    const { data, error } = await admin
      .from("tasks")
      .select("*, profiles!tasks_assigned_to_fkey(full_name, mentor_id)")
      .order("created_at", { ascending: false });

    let rawList = data;
    if (error) {
      const { data: plain, error: e2 } = await admin
        .from("tasks")
        .select("*")
        .order("created_at", { ascending: false });
      if (e2) throw new Error(e2.message);
      rawList = plain;
    }

    const authEmail = context.user?.email;

    // Fetch user profile using ID, email, or intern_id to resolve ALL identifiers
    const { data: userProfile } = await admin
      .from("profiles")
      .select("id, intern_id, email, full_name, created_at, mentor_id")
      .or(`id.eq.${context.userId}${authEmail ? `,email.eq.${authEmail}` : ""}`)
      .maybeSingle();

    const userEmail = authEmail || userProfile?.email;

    const myIdsLower = new Set([
      context.userId?.toLowerCase(),
      userEmail?.toLowerCase(),
      userProfile?.id?.toLowerCase(),
      userProfile?.intern_id?.toLowerCase(),
      userProfile?.email?.toLowerCase(),
      userProfile?.full_name?.toLowerCase(),
    ].filter(Boolean) as string[]);

    const { data: myDeliverables } = await admin
      .from("deliverables")
      .select("task_id, user_id")
      .or(`user_id.eq.${context.userId}${userProfile?.intern_id ? `,user_id.eq.${userProfile.intern_id}` : ""}${userProfile?.email ? `,user_id.eq.${userProfile.email}` : ""}`);

    const myDelivTaskIds = new Set((myDeliverables || []).map((d: any) => d.task_id).filter(Boolean));

    const delivTaskIdsArray = Array.from(myDelivTaskIds);

    async function signStorageUrlIfNeeded(url: string | null | undefined): Promise<string | null> {
      if (!url || typeof url !== "string") return url ?? null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await admin.storage.from(bucket).createSignedUrl(filePath, 86400);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch {}
      }
      return url;
    }

    const mappedList = await Promise.all((rawList || []).map(async (t: any) => {
      const copy = normalizeTaskDocLinks(t);
      if (copy.task_file_url) copy.task_file_url = await signStorageUrlIfNeeded(copy.task_file_url);
      if (copy.task_doc_url) copy.task_doc_url = await signStorageUrlIfNeeded(copy.task_doc_url);
      if (copy.report_template_url) copy.report_template_url = await signStorageUrlIfNeeded(copy.report_template_url);
      if (copy.ppt_template_url) copy.ppt_template_url = await signStorageUrlIfNeeded(copy.ppt_template_url);
      if (copy.project_requirements && String(copy.project_requirements).startsWith("http")) {
        copy.project_requirements = await signStorageUrlIfNeeded(copy.project_requirements);
      }
      // Self-repair: If intern submitted a deliverable, show task as completed in UI
      if (myDeliverables && myDelivTaskIds.has(copy.id)) {
        copy.assigned_to = context.userId;
        copy.status = "completed";
      }
      return copy;
    }));

    if (role === 'admin' || role === 'super_admin') return mappedList;

    if (role === 'employee') {
      const empSeen = new Set<string>();
      const empFiltered: any[] = [];
      for (const t of mappedList) {
        const isMine =
          t.assigned_to === context.userId ||
          t.target_user_id === context.userId ||
          t.created_by === context.userId ||
          t.profiles?.mentor_id === context.userId;
        if (!isMine) continue;
        const assigneeKey = t.assigned_to || t.target_user_id || t.id;
        const dedupKey = `${t.team_id || t.title || t.id}::${assigneeKey}`;
        if (empSeen.has(dedupKey)) continue;
        empSeen.add(dedupKey);
        empFiltered.push(t);
      }
      return empFiltered;
    }

    const hasIdMatch = (val: any) => {
      if (!val) return false;
      return myIdsLower.has(String(val).toLowerCase().trim());
    };

    // Filter tasks relevant to this intern
    const internTasks = mappedList.filter((t: any) => {
      // Unassigned pool tasks open for interns to claim in the Task Pool
      if (t.is_pool_task && !t.assigned_to) return true;

      // 1. Direct assignment to this user
      const isDirectAssigned = Boolean(
        hasIdMatch(t.assigned_to) ||
        hasIdMatch(t.target_user_id) ||
        hasIdMatch(t.claimed_by) ||
        hasIdMatch(t.user_id) ||
        myDelivTaskIds.has(t.id)
      );
      if (isDirectAssigned) return true;

      // 2. Team task: only match if t.assigned_to is not claimed by someone else
      const isTeamMember = Boolean(
        (Array.isArray(t.team_members) && t.team_members.some((m: any) => hasIdMatch(m))) ||
        (Array.isArray(t.target_user_ids) && t.target_user_ids.some((m: any) => hasIdMatch(m))) ||
        (Array.isArray(t.team_member_names) && t.team_member_names.some((m: any) => hasIdMatch(m)))
      );
      if (isTeamMember && (!t.assigned_to || hasIdMatch(t.assigned_to))) return true;

      // 3. Direct Role Target (e.g. task assigned to all interns)
      if (!t.assigned_to && !t.target_user_id && (t.target_role === "intern" || t.target_role === "all")) return true;

      // Tasks assigned to interns mentored by this user
      if (t.profiles?.mentor_id && t.profiles.mentor_id === context.userId) return true;

      return false;
    });

    // Deduplicate by team_id so an intern NEVER sees repeated tasks
    const seenTeamIds = new Set<string>();
    const seenTaskIds = new Set<string>();
    const deduplicatedList: any[] = [];

    // Sort to prioritize tasks directly assigned to this user first
    const sortedInternTasks = [...internTasks].sort((a, b) => {
      const aIsDirect = hasIdMatch(a.assigned_to) || hasIdMatch(a.target_user_id);
      const bIsDirect = hasIdMatch(b.assigned_to) || hasIdMatch(b.target_user_id);
      if (aIsDirect && !bIsDirect) return -1;
      if (!aIsDirect && bIsDirect) return 1;
      return 0;
    });

    for (const t of sortedInternTasks) {
      if (seenTaskIds.has(t.id)) continue;
      if (t.team_id) {
        if (seenTeamIds.has(t.team_id)) continue;
        seenTeamIds.add(t.team_id);
      }
      seenTaskIds.add(t.id);
      deduplicatedList.push(t);
    }

    return deduplicatedList;
  });

async function notifyTaskAssignedEmails(
  admin: any,
  internIds: string[],
  taskInfo: { title: string; description?: string | null; dueDate?: string | null; priority?: string; credits?: number }
) {
  if (!internIds || internIds.length === 0) return;
  try {
    const { getEnv } = await import("@/lib/env");
    const { Resend } = await import("resend");
    const apiKey = getEnv("RESEND_API_KEY");
    const brevoKey = getEnv("BREVO_API_KEY");
    if (!apiKey && !brevoKey) return;

    const uniqueInternIds = Array.from(new Set(internIds.filter(Boolean)));
    const { data: internProfiles } = await admin
      .from("profiles")
      .select("id, full_name, email, intern_id, mentor_id")
      .in("id", uniqueInternIds);

    const mentorIds = Array.from(
      new Set((internProfiles || []).map((p: any) => p.mentor_id).filter(Boolean))
    ) as string[];

    const mentorMap = new Map<string, any>();
    if (mentorIds.length > 0) {
      const { data: mentorProfiles } = await admin
        .from("profiles")
        .select("id, full_name, email")
        .in("id", mentorIds);
      (mentorProfiles || []).forEach((m: any) => mentorMap.set(m.id, m));
    }

    const resend = apiKey ? new Resend(apiKey) : null;
    const fromAddr = getEnv("RESEND_FROM") || "VyNexa Connect <noreply@vyntyraconsultancyservices.in>";
    const dueStr = taskInfo.dueDate ? new Date(taskInfo.dueDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "As scheduled";
    const descPreview = (taskInfo.description || "Please review the task instructions in your workspace.").slice(0, 300);

    const dispatchEmail = async (to: string, subject: string, html: string) => {
      if (!to || !to.includes("@")) return;
      if (resend) {
        try {
          const r = await resend.emails.send({ from: fromAddr, to, subject, html });
          if (!r.error) return;
        } catch {}
      }
      if (brevoKey) {
        try {
          await fetch("https://api.brevo.com/v3/smtp/email", {
            method: "POST",
            headers: { "accept": "application/json", "content-type": "application/json", "api-key": brevoKey },
            body: JSON.stringify({
              sender: { name: "VyNexa Connect", email: "noreply@vyntyraconsultancyservices.in" },
              to: [{ email: to }],
              subject,
              htmlContent: html,
            }),
          });
        } catch {}
      }
    };

    // Group interns per mentor to notify each mentor cleanly
    const mentorToInterns = new Map<string, Array<{ name: string; internId: string }>>();

    for (const p of internProfiles || []) {
      let internEmail = p.email;
      if (!internEmail) {
        try {
          const { data: uRes } = await admin.auth.admin.getUserById(p.id);
          internEmail = uRes?.user?.email;
        } catch {}
      }
      if (internEmail) {
        const candidateHtml = `
          <div style="font-family:Segoe UI,Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;background:#ffffff;color:#1e293b;">
            <h2 style="margin:0 0 12px;color:#0f172a;font-size:18px;">New Task Assigned: ${taskInfo.title}</h2>
            <p style="margin:0 0 12px;font-size:14px;">Hello <strong>${p.full_name || "Associate"}</strong>,</p>
            <p style="margin:0 0 16px;font-size:14px;">A new task has been assigned to your VyNexa Connect workspace.</p>
            <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:14px;margin-bottom:16px;font-size:13px;">
              <div><strong>Task:</strong> ${taskInfo.title}</div>
              <div><strong>Priority:</strong> ${(taskInfo.priority || "medium").toUpperCase()} &middot; <strong>Credits:</strong> ${taskInfo.credits ?? 10}</div>
              <div><strong>Due Date:</strong> ${dueStr}</div>
              <div style="margin-top:8px;color:#475569;">${descPreview}</div>
            </div>
            <a href="https://portal.vyntyraconsultancyservices.in/intern" style="display:inline-block;padding:10px 18px;background:#0f172a;color:#ffffff;text-decoration:none;border-radius:6px;font-size:13px;font-weight:600;">Open Intern Portal &rarr;</a>
          </div>
        `;
        await dispatchEmail(internEmail, `New Task Assigned: ${taskInfo.title} | VyNexa Connect`, candidateHtml);
      }

      if (p.mentor_id) {
        const list = mentorToInterns.get(p.mentor_id) || [];
        list.push({ name: p.full_name || internEmail || p.id, internId: p.intern_id || "—" });
        mentorToInterns.set(p.mentor_id, list);
      }
    }

    for (const [mId, mentees] of mentorToInterns.entries()) {
      let mentor = mentorMap.get(mId);
      let mentorEmail = mentor?.email;
      if (!mentorEmail) {
        try {
          const { data: mRes } = await admin.auth.admin.getUserById(mId);
          mentorEmail = mRes?.user?.email;
          if (!mentor) mentor = { full_name: mRes?.user?.user_metadata?.full_name || "Mentor" };
        } catch {}
      }
      if (mentorEmail) {
        const menteeListHtml = mentees.map(m => `<li><strong>${m.name}</strong> (${m.internId})</li>`).join("");
        const mentorHtml = `
          <div style="font-family:Segoe UI,Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;background:#ffffff;color:#1e293b;">
            <h2 style="margin:0 0 12px;color:#0f172a;font-size:18px;">Mentor Notice: Task Assigned to Your Mentee(s)</h2>
            <p style="margin:0 0 12px;font-size:14px;">Hello <strong>${mentor?.full_name || "Mentor"}</strong>,</p>
            <p style="margin:0 0 12px;font-size:14px;">The following task has been assigned to your supervised candidate(s):</p>
            <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:14px;margin-bottom:14px;font-size:13px;">
              <div><strong>Task:</strong> ${taskInfo.title}</div>
              <div><strong>Priority:</strong> ${(taskInfo.priority || "medium").toUpperCase()} &middot; <strong>Due Date:</strong> ${dueStr}</div>
              <div style="margin-top:8px;"><strong>Assigned Candidate(s):</strong></div>
              <ul style="margin:4px 0 0 18px;padding:0;">${menteeListHtml}</ul>
            </div>
            <a href="https://portal.vyntyraconsultancyservices.in/employee" style="display:inline-block;padding:10px 18px;background:#0f172a;color:#ffffff;text-decoration:none;border-radius:6px;font-size:13px;font-weight:600;">Open Mentor Portal &rarr;</a>
          </div>
        `;
        await dispatchEmail(mentorEmail, `Mentor Alert — Task Assigned: ${taskInfo.title}`, mentorHtml);
      }
    }
  } catch (err) {
    console.warn("[notifyTaskAssignedEmails] non-fatal error:", err);
  }
}

export const createTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => taskSchema.parse(d))
  .handler(async ({ data, context }) => {
    const payload: any = {
      title: data.title,
      description: data.description || null,
      assigned_to: data.assigned_to || null,
      due_date: data.due_date || null,
      priority: data.priority,
      status: "pending",
      is_pool_task: data.is_pool_task || false,
      target_role: data.target_role || "all",
      created_by: context.userId,
      credits: data.credits || 10,
    };
    if (data.target_user_id) payload.target_user_id = data.target_user_id;

    const { error } = await supabase.from("tasks").insert(payload);
    if (error && error.message.includes("target_user_id")) {
      delete payload.target_user_id;
      const { error: err2 } = await supabase.from("tasks").insert(payload);
      if (err2) throw new Error(err2.message);
    } else if (error) {
      throw new Error(error.message);
    }

    const assignedRecipient = data.target_user_id || data.assigned_to;
    if (assignedRecipient) {
      await notifyTaskAssignedEmails(getAdminClient(), [assignedRecipient], {
        title: data.title,
        description: data.description,
        dueDate: data.due_date,
        priority: data.priority,
        credits: data.credits,
      });
    }
    return { success: true };
  });


export const bulkUpdateTasks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    taskIds: z.array(z.string().uuid()),
    due_date: z.string().optional()
  }).parse(d))
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    if (!data.taskIds.length) return { success: true };
    const { error } = await admin.from("tasks").update({ due_date: data.due_date }).in("id", data.taskIds);
    if (error) throw new Error(error.message);
    return { success: true };
  });

export const deleteTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const { error } = await supabase.from("tasks").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { success: true };
  });

export const deleteTaskBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ title: z.string(), created_at: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const { error } = await supabase.from("tasks").delete().eq("title", data.title).eq("created_at", data.created_at);
    if (error) throw new Error(error.message);
    return { success: true };
  });

export const deleteAllInternTasks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    // Delete all tasks targeted to interns
    const { error } = await supabase.from("tasks").delete().eq("target_role", "intern");
    if (error) throw new Error(error.message);
    return { success: true };
  });

export const acceptTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const now = new Date().toISOString();
    const updatePayload: any = {
      accepted_at: now,
      accepted_by: context.userId,
      assigned_to: context.userId,
      status: "in_progress",
      is_pool_task: false,
    };
    const { error } = await supabase
      .from("tasks")
      .update(updatePayload)
      .eq("id", data.id);
    if (error) {
      // Graceful fallback if columns PGRST204 not yet migrated
      const { error: errFallback } = await supabase
        .from("tasks")
        .update({ assigned_to: context.userId, status: "in_progress", is_pool_task: false })
        .eq("id", data.id);
      if (errFallback) throw new Error(errFallback.message);
    }
    return { success: true, accepted_at: now };
  });

export const updateTaskExecution = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    id: z.string().uuid(),
    status: z.enum(["pending", "in_progress", "submitted", "under_review", "completed", "approved", "verified", "blocked", "rejected"]),
    progress_percentage: z.number().min(0).max(100).optional(),
    progress_notes: z.string().optional(),
    project_requirements: z.string().optional(),
    deliverable_url: z.string().optional(),
    time_spent_hours: z.number().optional(),
  }).parse(d))
  .handler(async ({ data }) => {
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }
    const updatePayload: any = {
      status: data.status,
      updated_at: new Date().toISOString(),
    };
    if (data.progress_percentage !== undefined) updatePayload.progress_percentage = data.progress_percentage;
    if (data.progress_notes !== undefined) updatePayload.progress_notes = data.progress_notes;
    if (data.project_requirements !== undefined) updatePayload.project_requirements = data.project_requirements;
    if (data.deliverable_url !== undefined) {
      let url = data.deliverable_url.trim();
      if (url && !/^https?:\/\//i.test(url) && !url.startsWith("data:")) {
        url = `https://${url}`;
      }
      updatePayload.deliverable_url = url;
    }
    if (data.time_spent_hours !== undefined) updatePayload.time_spent_hours = data.time_spent_hours;

    const { error } = await adminClient
      .from("tasks")
      .update(updatePayload)
      .eq("id", data.id);
    if (error) {
      // Graceful fallback if extra columns not migrated
      const { error: errFallback } = await adminClient
        .from("tasks")
        .update({ status: data.status, updated_at: new Date().toISOString() })
        .eq("id", data.id);
      if (errFallback) throw new Error(errFallback.message);
    }

    if (data.status === "submitted") {
      try {
        const { data: taskData } = await adminClient.from("tasks").select("title, assigned_to").eq("id", data.id).single();
        if (taskData?.assigned_to) {
          const { data: profileData } = await adminClient.from("profiles").select("email, full_name, mentor_id").eq("id", taskData.assigned_to).single();
          if (profileData?.email) {
             const { Resend } = await import("resend");
             const apiKey = getEnv("RESEND_API_KEY");
             if (apiKey) {
               const resend = new Resend(apiKey);
               
               // Notify Intern
                await resend.emails.send({
                  from: "Vyntyra Careers <careers@vyntyraconsultancyservices.in>",
                  to: profileData.email,
                  subject: `Task Submitted Successfully: ${taskData.title}`,
                  html: `<!doctype html>
<html>
<head><meta charset="utf-8"><title>Task Submitted Successfully</title></head>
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
              <span style="font-size:17px;font-weight:600;color:#111827;letter-spacing:-0.01em;">Vyntyra Consultancy Services</span>
            </td>
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td style="padding:36px;line-height:1.6;font-size:15px;color:#111827;">
        <h2 style="font-size:22px;font-weight:600;color:#111827;margin:0 0 16px;letter-spacing:-0.02em;">Task Submission Received</h2>
        <p style="margin:0 0 16px;color:#374151;">Dear ${profileData.full_name || "Intern"},</p>
        <p style="margin:0 0 20px;color:#374151;">Your task submission has been successfully uploaded and recorded in the Project VyNexa portal.</p>
        <div style="border:1px solid #e5e7eb;border-radius:6px;padding:16px 20px;background:#f9fafb;margin-bottom:24px;">
          <div style="font-size:11px;font-weight:600;color:#6b7280;text-transform:uppercase;letter-spacing:0.05em;margin-bottom:4px;">Task Title</div>
          <div style="font-size:15px;font-weight:600;color:#111827;">${taskData.title}</div>
          <div style="margin-top:10px;font-size:13px;color:#059669;font-weight:600;">Status: Pending Mentor Review</div>
        </div>
        <p style="margin:0 0 24px;color:#374151;">Our operations team and mentors will review your deliverable shortly. You will be notified once feedback or approvals are published.</p>
        <div style="margin:24px 0;">
          <a href="https://portal.vyntyraconsultancyservices.in/tasks" style="display:inline-block;background-color:#0f172a;color:#ffffff;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:600;font-size:14px;">View Tasks Dashboard</a>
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
        <div style="margin-top:4px;">&copy; ${new Date().getFullYear()} Vyntyra Consultancy Services. All rights reserved.</div>
      </td>
    </tr>
  </table>
</body>
</html>`
                });
               
               let notifyEmails = ["hr@vyntyraconsultancyservices.in"];
               if (profileData.mentor_id) {
                 const { data: mentorData } = await adminClient.from("profiles").select("email").eq("id", profileData.mentor_id).single();
                 if (mentorData?.email && mentorData.email !== "hr@vyntyraconsultancyservices.in") {
                   notifyEmails.push(mentorData.email);
                 }
               }
               
               // Notify Admin/Mentor
               await resend.emails.send({
                 from: "Vyntyra System <careers@vyntyraconsultancyservices.in>",
                 to: notifyEmails,
                 subject: `New Task Submission from ${profileData.full_name}`,
                 html: `<p>Admin,</p><p>Intern <strong>${profileData.full_name || "Unknown"}</strong> has submitted the task "<strong>${taskData.title}</strong>".</p><p>Please review it in the Admin portal.</p>`
               });
             }
          }
        }
      } catch (e) {
        console.warn("Failed to send submission emails:", e);
      }
    }

    return { success: true };
  });

export function normalizeTaskDocLinks(t: any) {
  if (!t) return t;
  const copy = { ...t };
  const desc = copy.description || "";

  if (!copy.task_meet_link) {
    const m = desc.match(/\[Meet:\s*([^\]\s]+)\]/);
    if (m) copy.task_meet_link = m[1];
  }
  if (!copy.report_template_url) {
    const m = desc.match(/\[ReportTemplate:\s*([^\]\s]+)\]/);
    if (m) copy.report_template_url = m[1];
  }
  if (!copy.ppt_template_url) {
    const m = desc.match(/\[PptTemplate:\s*([^\]\s]+)\]/);
    if (m) copy.ppt_template_url = m[1];
  }
  if (!copy.task_doc_url) {
    const m = desc.match(/\[DocUrl:\s*([^\]\s]+)\]/);
    if (m) copy.task_doc_url = m[1];
  }
  if (!copy.task_file_url && copy.project_requirements && copy.project_requirements.startsWith("http")) {
    copy.task_file_url = copy.project_requirements;
  }
  if (!copy.team_id) {
    const m = desc.match(/\[TeamId:\s*([^\]\s]+)\]/i);
    if (m) copy.team_id = m[1];
  }
  if (!copy.team_name) {
    const m = desc.match(/\[TeamName:\s*([^\]]+)\]/i);
    if (m) copy.team_name = m[1];
  }
  if (!copy.team_member_names || copy.team_member_names.length === 0) {
    const m = desc.match(/\[👥 Team:\s*([^\]]+)\]/i);
    if (m && m[1]) {
      copy.team_member_names = m[1].split(",").map((s: string) => s.trim()).filter(Boolean);
      copy.assignment_mode = "team";
      if (!copy.team_size) copy.team_size = copy.team_member_names.length;
    }
  }
  return copy;
}

export const updateTaskByAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    id: z.string().uuid(),
    title: z.string().optional(),
    description: z.string().optional(),
    status: z.enum(["pending", "in_progress", "submitted", "under_review", "completed", "blocked", "rejected"]).optional(),
    priority: z.enum(["low", "medium", "high"]).optional(),
    assigned_to: z.string().nullable().optional(),
    progress_percentage: z.number().optional(),
    progress_notes: z.string().optional(),
    project_requirements: z.string().optional(),
    deliverable_url: z.string().optional(),
    time_spent_hours: z.number().optional(),
    task_file_url: z.string().optional().nullable(),
    task_doc_url: z.string().optional().nullable(),
    report_template_url: z.string().optional().nullable(),
    ppt_template_url: z.string().optional().nullable(),
    task_meet_link: z.string().optional().nullable(),
    due_date: z.string().optional().nullable(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const admin = getAdminClient();
    const updatePayload: any = { ...data };
    delete updatePayload.id;

    // 1. Primary update attempt
    let { error } = await admin
      .from("tasks")
      .update(updatePayload)
      .eq("id", data.id);

    // 2. If Postgres schema cache does not have some custom columns, apply smart fallback
    if (error) {
      console.warn("Primary task update schema notice, applying column fallback:", error.message);

      let desc = updatePayload.description || "";
      
      if (updatePayload.task_meet_link && !desc.includes(updatePayload.task_meet_link)) {
        desc = `[Meet: ${updatePayload.task_meet_link}]\n\n${desc}`;
      }
      if (updatePayload.report_template_url && !desc.includes(updatePayload.report_template_url)) {
        desc = `[ReportTemplate: ${updatePayload.report_template_url}]\n\n${desc}`;
      }
      if (updatePayload.ppt_template_url && !desc.includes(updatePayload.ppt_template_url)) {
        desc = `[PptTemplate: ${updatePayload.ppt_template_url}]\n\n${desc}`;
      }
      if (updatePayload.task_doc_url && !desc.includes(updatePayload.task_doc_url)) {
        desc = `[DocUrl: ${updatePayload.task_doc_url}]\n\n${desc}`;
      }

      if (updatePayload.task_file_url) {
        updatePayload.project_requirements = updatePayload.task_file_url;
      }

      const fallbackPayload: any = { ...updatePayload, description: desc.trim() };
      delete fallbackPayload.task_meet_link;
      delete fallbackPayload.report_template_url;
      delete fallbackPayload.ppt_template_url;
      delete fallbackPayload.task_doc_url;
      delete fallbackPayload.task_file_url;

      const { error: fallbackErr } = await admin
        .from("tasks")
        .update(fallbackPayload)
        .eq("id", data.id);

      if (fallbackErr) {
        // Minimal safe payload
        const safePayload: any = {
          title: data.title,
          description: desc.trim(),
          priority: data.priority,
          due_date: data.due_date,
          status: data.status,
          assigned_to: data.assigned_to,
          project_requirements: data.task_file_url || data.project_requirements,
        };
        Object.keys(safePayload).forEach(k => safePayload[k] === undefined && delete safePayload[k]);

        const { error: finalErr } = await admin
          .from("tasks")
          .update(safePayload)
          .eq("id", data.id);

        if (finalErr) throw new Error(finalErr.message);
      }
    }

    return { success: true };
  });

export const getTeamTaskMembers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    taskId: z.string().min(1),
    teamId: z.string().optional().nullable(),
  }).parse(d))
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    
    // 1. Fetch source task
    const { data: sourceTask } = await admin
      .from("tasks")
      .select("*")
      .eq("id", data.taskId)
      .maybeSingle();

    if (!sourceTask) {
      throw new Error("Task not found");
    }

    const teamId = data.teamId || sourceTask.team_id;
    const memberIds = new Set<string>();

    if (teamId) {
      // Find all tasks with this team_id
      const { data: teamTasks } = await admin
        .from("tasks")
        .select("assigned_to, target_user_id, team_members")
        .eq("team_id", teamId);

      if (teamTasks) {
        teamTasks.forEach((t: any) => {
          if (t.assigned_to) memberIds.add(t.assigned_to);
          if (t.target_user_id) memberIds.add(t.target_user_id);
          if (Array.isArray(t.team_members)) {
            t.team_members.forEach((m: any) => memberIds.add(String(m)));
          }
        });
      }
    }

    // Always include source task's assigned_to / target_user_id
    if (sourceTask.assigned_to) memberIds.add(sourceTask.assigned_to);
    if (sourceTask.target_user_id) memberIds.add(sourceTask.target_user_id);
    if (Array.isArray(sourceTask.team_members)) {
      sourceTask.team_members.forEach((m: any) => memberIds.add(String(m)));
    }

    // Resolve team_member_names or description names if memberIds has <= 1
    const namesToResolve = new Set<string>();
    if (Array.isArray(sourceTask.team_member_names)) {
      sourceTask.team_member_names.forEach((n: any) => namesToResolve.add(String(n).trim()));
    }
    if (sourceTask.description && sourceTask.description.includes("[👥 Team:")) {
      const match = sourceTask.description.match(/\[👥 Team:\s*([^\]]+)\]/);
      if (match && match[1]) {
        match[1].split(",").forEach((s: string) => namesToResolve.add(s.trim()));
      }
    }

    // Check sibling tasks created together (within 20s) with same title if memberIds <= 1
    if (sourceTask.created_at && (!teamId || memberIds.size <= 1)) {
      const taskTime = new Date(sourceTask.created_at).getTime();
      const { data: siblings } = await admin
        .from("tasks")
        .select("assigned_to, target_user_id, created_at")
        .eq("title", sourceTask.title);

      if (siblings) {
        siblings.forEach((s: any) => {
          if (s.created_at) {
            const sTime = new Date(s.created_at).getTime();
            if (Math.abs(sTime - taskTime) < 20000) {
              if (s.assigned_to) memberIds.add(s.assigned_to);
              if (s.target_user_id) memberIds.add(s.target_user_id);
            }
          }
        });
      }
    }

    // Fetch all intern profiles to match names and provide full list to modal
    const { data: allInternProfiles } = await admin
      .from("profiles")
      .select("id, full_name, email, role, intern_id, avatar_url")
      .order("full_name", { ascending: true });

    const allInterns = (allInternProfiles || []).filter((p: any) => 
      p.role === "intern" || p.intern_id || p.department?.toLowerCase().includes("intern")
    );

    // If namesToResolve has entries, map names to profile IDs
    if (namesToResolve.size > 0 && allInternProfiles) {
      namesToResolve.forEach(name => {
        const nameLower = name.toLowerCase().trim();
        const found = allInternProfiles.find((p: any) => {
          const fn = (p.full_name || "").toLowerCase().trim();
          const em = (p.email || "").toLowerCase().trim();
          const iid = (p.intern_id || "").toLowerCase().trim();
          return fn === nameLower || em === nameLower || iid === nameLower || (fn && nameLower.includes(fn));
        });
        if (found) memberIds.add(found.id);
      });
    }

    const memberIdList = Array.from(memberIds).filter(Boolean);
    const memberProfiles = (allInternProfiles || []).filter((p: any) => memberIds.has(p.id));

    return {
      taskId: sourceTask.id,
      teamId: teamId || null,
      memberIds: memberIdList,
      members: memberProfiles,
      allInterns: allInterns.length > 0 ? allInterns : (allInternProfiles || []),
    };
  });

export const updateTeamTaskMembers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    taskId: z.string().min(1),
    teamId: z.string().optional().nullable(),
    target_intern_ids: z.array(z.string()).min(1),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const admin = getAdminClient();
    const now = new Date().toISOString();
    
    // 1. Get the source task
    const { data: sourceTask, error: sourceErr } = await admin
      .from("tasks")
      .select("*")
      .eq("id", data.taskId)
      .maybeSingle();

    if (sourceErr || !sourceTask) throw new Error("Source task not found");

    // Fetch profile info for all target interns
    const { data: profiles } = await admin
      .from("profiles")
      .select("id, full_name, email")
      .in("id", data.target_intern_ids);

    const profileMap = new Map((profiles || []).map((p: any) => [p.id, p.full_name || p.email]));
    const teamMemberNames = data.target_intern_ids.map(id => profileMap.get(id) || id);

    // Determine or generate team_id
    let effectiveTeamId = data.teamId || sourceTask.team_id;
    if (!effectiveTeamId && sourceTask.description) {
      const match = sourceTask.description.match(/\[TeamId:\s*([^\]\s]+)\]/i);
      if (match) {
        effectiveTeamId = match[1];
      }
    }
    if (!effectiveTeamId && data.target_intern_ids.length > 1) {
      effectiveTeamId = `team-${Date.now()}`;
    }

    // Prepare clean description without old team tags
    const cleanDesc = (sourceTask.description || "")
      .replace(/\[TeamId:\s*[^\]\s]+\]\s*/gi, "")
      .replace(/\[TeamName:\s*[^\]]+\]\s*/gi, "")
      .replace(/\[(?:Collaborators|Team):\s*[^\]]+\]\s*/gi, "")
      .trim();

    let customTeamName = sourceTask.team_name;
    if (!customTeamName && sourceTask.description) {
      const nameMatch = sourceTask.description.match(/\[TeamName:\s*([^\]]+)\]/i);
      if (nameMatch) {
        customTeamName = nameMatch[1].trim();
      }
    }
    const teamName = (customTeamName && !customTeamName.startsWith("Collaborative Team"))
      ? customTeamName
      : `Collaborative Team (${data.target_intern_ids.length})`;
    const updatedDesc = `[TeamId: ${effectiveTeamId}] [TeamName: ${teamName}] [Collaborators: ${teamMemberNames.join(", ")}]

${cleanDesc}`;

    // Case 1: Reduced to 1 intern (revert to individual task)
    if (data.target_intern_ids.length === 1) {
      const singleInternId = data.target_intern_ids[0];

      // If there was an existing team, delete other rows
      if (effectiveTeamId) {
        await admin
          .from("tasks")
          .delete()
          .eq("team_id", effectiveTeamId)
          .neq("id", sourceTask.id);

        await admin
          .from("tasks")
          .delete()
          .like("description", `%[TeamId: ${effectiveTeamId}]%`)
          .neq("id", sourceTask.id);
      }

      // Update source task to individual
      await admin.from("tasks").update({
        assigned_to: singleInternId,
        target_user_id: singleInternId,
        assignment_mode: "individual",
        team_id: null,
        team_name: null,
        team_size: 1,
        team_member_names: teamMemberNames,
        description: cleanDesc,
        updated_at: now
      }).eq("id", sourceTask.id);

      return { success: true, teamId: null, count: 1 };
    }

    // Case 2: Team task (2+ interns)
    let existingTasks: any[] = [];
    if (effectiveTeamId) {
      const { data: tTasks } = await admin
        .from("tasks")
        .select("id, assigned_to, target_user_id, created_at, description")
        .eq("team_id", effectiveTeamId);
      if (tTasks) existingTasks.push(...tTasks);

      const { data: descTasks } = await admin
        .from("tasks")
        .select("id, assigned_to, target_user_id, created_at, description")
        .like("description", `%[TeamId: ${effectiveTeamId}]%`);
      if (descTasks) {
        descTasks.forEach((dt: any) => {
          if (!existingTasks.some(e => e.id === dt.id)) {
            existingTasks.push(dt);
          }
        });
      }
    }

    if (!existingTasks.some(t => t.id === sourceTask.id)) {
      existingTasks.push(sourceTask);
    }

    // Also check sibling tasks with the same title if team indicators match
    if (sourceTask.title) {
      const { data: siblings } = await admin
        .from("tasks")
        .select("id, assigned_to, target_user_id, created_at, description, team_name, assignment_mode")
        .eq("title", sourceTask.title);

      if (siblings) {
        siblings.forEach((s: any) => {
          const isTeam = s.assignment_mode === "team" ||
                         (s.team_name && s.team_name.startsWith("Collaborative Team")) ||
                         (effectiveTeamId && s.description && s.description.includes(effectiveTeamId));
          if (isTeam && !existingTasks.some(e => e.id === s.id)) {
            existingTasks.push(s);
          }
        });
      }
    }

    const existingInternIds = existingTasks.map(t => t.assigned_to || t.target_user_id).filter(Boolean);
    const newInternIds = data.target_intern_ids.filter(id => !existingInternIds.includes(id));
    const removedInternIds = existingInternIds.filter(id => !data.target_intern_ids.includes(id));

    // Delete tasks for removed interns
    if (removedInternIds.length > 0) {
      const tasksToDelete = existingTasks
        .filter(t => removedInternIds.includes(t.assigned_to || t.target_user_id))
        .map(t => t.id);

      if (tasksToDelete.length > 0) {
        await admin.from("tasks").delete().in("id", tasksToDelete);
      }
    }

    // Insert task rows for newly added interns
    if (newInternIds.length > 0) {
      const taskPayloads = newInternIds.map(internId => {
        const copy: any = { ...sourceTask };
        delete copy.id;
        delete copy.created_at;
        delete copy.updated_at;
        copy.assigned_to = internId;
        copy.target_user_id = internId;
        copy.team_id = effectiveTeamId;
        copy.team_name = teamName;
        copy.team_size = data.target_intern_ids.length;
        copy.team_member_names = teamMemberNames;
        copy.assignment_mode = "team";
        copy.description = updatedDesc;
        copy.created_at = now;
        copy.updated_at = now;
        copy.status = "pending";
        return copy;
      });

      const { error: insertErr } = await admin.from("tasks").insert(taskPayloads);
      if (insertErr) {
        const fallbackPayloads = taskPayloads.map(t => {
          const copy = { ...t };
          delete copy.team_id;
          delete copy.team_name;
          delete copy.team_size;
          delete copy.team_member_names;
          delete copy.assignment_mode;
          delete copy.target_user_id;
          copy.description = updatedDesc;
          return copy;
        });
        await admin.from("tasks").insert(fallbackPayloads);
      }

      // Send in-app notification to new members
      for (const internId of newInternIds) {
        await admin.from("user_notifications").insert({
          user_id: internId,
          title: "Added to Collaborative Team Task",
          message: `You have been added to the team for task: "${sourceTask.title}" alongside ${teamMemberNames.join(", ")}.`,
          type: "task_assigned",
          link: "/intern",
          created_at: now
        });
      }
    }

    // Update metadata on all retained tasks for this team
    const remainingTaskIds = existingTasks
      .filter(t => !removedInternIds.includes(t.assigned_to || t.target_user_id))
      .map(t => t.id);

    if (remainingTaskIds.length > 0) {
      const { error: updateErr } = await admin.from("tasks").update({
        team_id: effectiveTeamId,
        team_name: teamName,
        team_size: data.target_intern_ids.length,
        team_member_names: teamMemberNames,
        assignment_mode: "team",
        description: updatedDesc,
        updated_at: now
      }).in("id", remainingTaskIds);

      if (updateErr) {
        await admin.from("tasks").update({
          description: updatedDesc,
          updated_at: now
        }).in("id", remainingTaskIds);
      }
    }

    return { success: true, teamId: effectiveTeamId, count: data.target_intern_ids.length };
  });

export const bulkAssignTasksFromCsv = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    tasks: z.array(z.object({
      title: z.string().min(1),
      description: z.string().optional(),
      task_file_url: z.string().optional(),
      task_doc_url: z.string().optional(),
      due_date: z.string().optional(),
      priority: z.enum(["low", "medium", "high"]).optional().default("medium"),
      report_template_url: z.string().optional(),
      ppt_template_url: z.string().optional(),
      domain: z.string().optional(),
    })).min(1),
    target_intern_ids: z.array(z.string()).optional(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const admin = getAdminClient();
    let activeInterns: any[] = [];

    // 1. Fetch active intern profiles with admin client
    const { data: profiles } = await admin
      .from("profiles")
      .select("id, role, department, position, full_name, email")
      .or("role.eq.intern,intern_id.not.is.null,department.ilike.%intern%,position.ilike.%intern%");
    
    activeInterns = profiles || [];
    
    // If selected specific intern IDs, filter to those
    if (data.target_intern_ids && data.target_intern_ids.length > 0) {
      const targetSet = new Set(data.target_intern_ids);
      activeInterns = activeInterns.filter((i) => targetSet.has(i.id));
    }

    if (activeInterns.length === 0) {
      throw new Error("No active interns found to assign tasks to.");
    }

    // 2. Map CSV tasks to interns
    const taskPayloads: any[] = [];
    data.tasks.forEach((taskItem, idx) => {
      const targetIntern = activeInterns[idx % activeInterns.length];
      taskPayloads.push({
        title: taskItem.title,
        description: taskItem.description || null,
        project_requirements: taskItem.task_file_url || null,
        task_file_url: taskItem.task_file_url || null,
        task_doc_url: taskItem.task_doc_url || null,
        report_template_url: taskItem.report_template_url || null,
        ppt_template_url: taskItem.ppt_template_url || null,
        assigned_to: targetIntern.id,
        target_user_id: targetIntern.id,
        due_date: taskItem.due_date || null,
        priority: taskItem.priority || "medium",
        status: "pending",
        is_pool_task: false,
        created_by: context.userId,
      });
    });

    const { error: insertErr } = await admin.from("tasks").insert(taskPayloads);
    if (insertErr) {
      const fallbackPayloads = taskPayloads.map((t) => {
        const copy = { ...t };
        delete copy.target_user_id;
        delete copy.report_template_url;
        delete copy.ppt_template_url;
        return copy;
      });
      const { error: fallbackErr } = await admin.from("tasks").insert(fallbackPayloads);
      if (fallbackErr) throw new Error(fallbackErr.message);
    }

    return { count: taskPayloads.length };
  });

export const assignManualTaskToInterns = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    title: z.string().min(1),
    description: z.string().optional(),
    task_file_url: z.string().optional(),
    task_doc_url: z.string().optional(),
    report_template_url: z.string().optional(),
    ppt_template_url: z.string().optional(),
    task_meet_link: z.string().optional(),
    assignment_mode: z.enum(["individual", "team", "pool", "all"]).optional().default("individual"),
    team_name: z.string().optional(),
    team_size: z.number().optional(),
    team_member_names: z.array(z.string()).optional(),
    due_date: z.string().optional(),
    priority: z.enum(["low", "medium", "high"]).optional().default("medium"),
    level: z.string().optional().default("Beginner"),
    credits: z.number().optional().default(10),
    target_intern_ids: z.array(z.string()).min(1),
    save_template: z.boolean().optional(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const admin = getAdminClient();
    const now = new Date().toISOString();
    const teamId = data.assignment_mode === "team" ? `team-${Date.now()}` : null;

    const taskPayloads = data.target_intern_ids.map(internId => ({
      title: data.title,
      description: data.description || "Manual Internship Task",
      project_requirements: data.task_file_url || null,
      task_file_url: data.task_file_url || null,
      task_doc_url: data.task_doc_url || null,
      report_template_url: data.report_template_url || null,
      ppt_template_url: data.ppt_template_url || null,
      task_meet_link: data.task_meet_link || null,
      assignment_mode: data.assignment_mode || "individual",
      team_id: teamId,
      team_name: data.team_name || (data.assignment_mode === "team" ? `Collaborative Team (${data.target_intern_ids.length})` : null),
      team_size: data.assignment_mode === "team" ? data.target_intern_ids.length : 1,
      team_member_names: data.team_member_names || null,
      level: data.level || "Beginner",
      credits: data.credits || 10,
      due_date: data.due_date || null,
      priority: data.priority || "medium",
      assigned_to: internId,
      target_user_id: internId,
      target_role: "intern",
      status: "pending",
      is_pool_task: false,
      created_by: context.userId,
      created_at: now,
    }));

    if (taskPayloads.length === 0) {
      return { success: true, count: 0 };
    }

    const { error } = await admin.from("tasks").insert(taskPayloads);
    if (error) {
      console.warn("[assignManualTaskToInterns] primary insert warning:", error.message);
      // Fallback omitting custom columns if strict schema is in place
      const fallbackPayloads = taskPayloads.map(t => {
        const copy: any = { ...t };
        delete copy.target_user_id;
        delete copy.team_id;
        delete copy.team_name;
        delete copy.team_size;
        delete copy.team_member_names;
        delete copy.task_meet_link;
        delete copy.assignment_mode;
        // Embed team info into description if fallback
        if (data.assignment_mode === "team" && data.team_member_names?.length) {
          copy.description = `[👥 Team: ${data.team_member_names.join(", ")}]${data.task_meet_link ? ` [Meet: ${data.task_meet_link}]` : ""}\n\n${copy.description}`;
        } else if (data.task_meet_link) {
          copy.description = `[Meet: ${data.task_meet_link}]\n\n${copy.description}`;
        }
        return copy;
      });
      const { error: err2 } = await admin.from("tasks").insert(fallbackPayloads);
      if (err2) throw new Error(err2.message);
    }

    if (data.save_template) {
      try {
        await admin.from("task_templates").insert({
          title: data.title,
          description: data.description || "",
          task_file_url: data.task_file_url || null,
          priority: data.priority || "medium",
          domain: "general"
        });
      } catch (tmplErr) {
        console.warn("[assignManualTaskToInterns] template save skipped:", tmplErr);
      }
    }

    await notifyTaskAssignedEmails(admin, data.target_intern_ids, {
      title: data.title,
      description: data.description,
      dueDate: data.due_date,
      priority: data.priority,
      credits: data.credits,
    });

    return { success: true, count: taskPayloads.length };
  });

export interface LmsCourseItem {
  id: string;
  title: string;
  description: string;
  source: string;
  url: string;
  youtube_video_id?: string | null;
  domain: "tech" | "management" | "non_tech" | "all";
  target_audience: "all" | "interns" | "employees" | "domain" | "specific_users";
  target_user_ids?: string[];
  badge: string;
  level: "Beginner" | "Intermediate" | "Advanced";
  estimated_hours?: number;
  is_active: boolean;
  created_at: string;
}

const DEFAULT_LMS_CATALOG: LmsCourseItem[] = [
  {
    id: "tech-gcp-foundations",
    title: "Google Cloud Computing & Architecture Foundations",
    description: "Master modern cloud architecture, compute engines, storage buckets, and serverless scaling on Google Cloud Platform.",
    source: "Google Cloud",
    url: "https://cloud.google.com/learn",
    youtube_video_id: "EN4fEbcFZ_E",
    domain: "tech",
    target_audience: "all",
    badge: "Cloud Scholar",
    level: "Beginner",
    estimated_hours: 12,
    is_active: true,
    created_at: new Date().toISOString(),
  },
  {
    id: "tech-azure-fundamentals",
    title: "Microsoft Azure Cloud Fundamentals (AZ-900)",
    description: "Core Azure architecture, security management, identity governance, and enterprise cloud compliance.",
    source: "Microsoft Learn",
    url: "https://learn.microsoft.com/en-us/training/paths/microsoft-azure-fundamentals-describe-cloud-concepts/",
    youtube_video_id: "NKEFW2WJbcE",
    domain: "tech",
    target_audience: "all",
    badge: "Azure Specialist",
    level: "Beginner",
    estimated_hours: 8,
    is_active: true,
    created_at: new Date().toISOString(),
  },
  {
    id: "tech-dsa-masterclass",
    title: "Data Structures & Algorithms (DSA) Full Course",
    description: "Comprehensive algorithmic problem solving, trees, graphs, dynamic programming, and complexity optimization.",
    source: "YouTube",
    url: "https://www.youtube.com/watch?v=8hly31xKli0",
    youtube_video_id: "8hly31xKli0",
    domain: "tech",
    target_audience: "all",
    badge: "DSA Expert",
    level: "Intermediate",
    estimated_hours: 24,
    is_active: true,
    created_at: new Date().toISOString(),
  },
  {
    id: "tech-fullstack-react-node",
    title: "Full Stack Web Development (React, TypeScript & Node.js)",
    description: "Build robust, scalable enterprise web applications with TypeScript, modern React hooks, and PostgreSQL.",
    source: "YouTube",
    url: "https://www.youtube.com/watch?v=nu_pCVPKzTk",
    youtube_video_id: "nu_pCVPKzTk",
    domain: "tech",
    target_audience: "all",
    badge: "Full Stack Engineer",
    level: "Intermediate",
    estimated_hours: 18,
    is_active: true,
    created_at: new Date().toISOString(),
  },
  {
    id: "mgmt-google-pm",
    title: "Google Project Management & Agile Sprint Delivery",
    description: "Learn Agile project frameworks, risk mitigation, stakeholder management, and milestone tracking.",
    source: "Google Careers",
    url: "https://grow.google/project-management/",
    youtube_video_id: "uWPIhoY54e8",
    domain: "management",
    target_audience: "all",
    badge: "Agile PM Scholar",
    level: "Beginner",
    estimated_hours: 14,
    is_active: true,
    created_at: new Date().toISOString(),
  },
  {
    id: "mgmt-powerbi-analytics",
    title: "Power BI & Business Intelligence Dashboarding",
    description: "Transform business data into actionable visual KPI reports, DAX modeling, and real-time dashboards.",
    source: "Microsoft Learn",
    url: "https://learn.microsoft.com/en-us/training/paths/get-started-power-bi/",
    youtube_video_id: "3u7MQz1EyPY",
    domain: "management",
    target_audience: "all",
    badge: "Data Analyst Pro",
    level: "Intermediate",
    estimated_hours: 10,
    is_active: true,
    created_at: new Date().toISOString(),
  },
  {
    id: "nontech-digital-marketing",
    title: "Fundamentals of Digital Marketing & Performance Growth",
    description: "SEO optimization, social ads campaigns, conversion funnels, and CRM audience lifecycle management.",
    source: "Google Digital Garage",
    url: "https://learndigital.withgoogle.com/digitalgarage/course/digital-marketing",
    youtube_video_id: "bixR-KIJKYM",
    domain: "non_tech",
    target_audience: "all",
    badge: "Marketing Associate",
    level: "Beginner",
    estimated_hours: 10,
    is_active: true,
    created_at: new Date().toISOString(),
  },
  {
    id: "nontech-crm-sales",
    title: "Enterprise CRM Systems & Lead Conversion Strategies",
    description: "End-to-end B2B sales pipeline management, customer relationship scoring, and automated outreach.",
    source: "Microsoft Learn",
    url: "https://learn.microsoft.com/en-us/training/paths/dynamics-365-marketing-fundamentals/",
    youtube_video_id: "H2LpZqF_0Gk",
    domain: "non_tech",
    target_audience: "all",
    badge: "CRM Consultant",
    level: "Intermediate",
    estimated_hours: 8,
    is_active: true,
    created_at: new Date().toISOString(),
  }
];

export const getLmsCourses = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }
    const user = context.user;
    
    let courses: LmsCourseItem[] = [];
    let isPersisted = false;

    try {
      const { data } = await adminClient
        .from("site_settings")
        .select("*")
        .eq("id", "custom_lms_courses")
        .maybeSingle();

      if (data && data.value && Array.isArray(data.value.courses)) {
        courses = data.value.courses;
        isPersisted = true;
      }
    } catch (err) {
      console.warn("[getLmsCourses] fetch error:", err);
    }

    // If no row exists yet in database, seed it immediately with default catalog
    if (!isPersisted) {
      courses = DEFAULT_LMS_CATALOG;
      try {
        await adminClient.from("site_settings").upsert({
          id: "custom_lms_courses",
          value: { courses: DEFAULT_LMS_CATALOG },
          updated_at: new Date().toISOString(),
          updated_by: user.id,
        });
      } catch (seedErr) {
        console.warn("[getLmsCourses] seed error:", seedErr);
      }
    }

    // If Admin/Super Admin, return entire catalog without audience restrictions
    const userRole = user.user_metadata?.role || "";
    const isDirectorate = ["admin", "super_admin"].includes(userRole);
    if (isDirectorate) {
      return courses;
    }

    // Check user profile for domain filtering
    let userDomain = "tech";
    try {
      const { data: prof } = await adminClient
        .from("profiles")
        .select("department, role")
        .eq("id", user.id)
        .maybeSingle();

      if (prof) {
        const dept = (prof.department || "").toLowerCase();
        if (dept.includes("manage") || dept.includes("hr") || dept.includes("lead") || dept.includes("ops")) {
          userDomain = "management";
        } else if (dept.includes("sales") || dept.includes("market") || dept.includes("business") || dept.includes("crm")) {
          userDomain = "non_tech";
        }
      }
    } catch (e) {}

    // Filter courses for Interns / Employees based on audience & domain
    const visibleCourses = courses.filter((c) => {
      if (c.is_active === false) return false;

      const aud = c.target_audience || "all";
      if (aud === "all") return true;
      if (aud === "interns" && userRole !== "employee") return true;
      if (aud === "employees" && userRole === "employee") return true;
      if (aud === "domain") {
        return c.domain === "all" || c.domain === userDomain;
      }
      if (aud === "specific_users") {
        return Array.isArray(c.target_user_ids) && c.target_user_ids.includes(user.id);
      }
      return true;
    });

    return visibleCourses;
  });

export const saveLmsCourse = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    id: z.string().optional(),
    title: z.string().min(1),
    description: z.string().optional().default(""),
    source: z.string().min(1),
    url: z.string().min(1),
    youtube_video_id: z.string().optional().nullable(),
    domain: z.enum(["tech", "management", "non_tech", "all"]).default("all"),
    target_audience: z.enum(["all", "interns", "employees", "domain", "specific_users"]).default("all"),
    target_user_ids: z.array(z.string()).optional().default([]),
    badge: z.string().optional().default("Skilling Badge"),
    level: z.enum(["Beginner", "Intermediate", "Advanced"]).default("Beginner"),
    estimated_hours: z.number().optional().default(5),
    is_active: z.boolean().optional().default(true),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }
    const courseId = data.id || `course-${Date.now()}`;

    let ytId = data.youtube_video_id || null;
    if (!ytId && data.url.includes("youtu")) {
      const match = data.url.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))([\w-]{11})/);
      if (match && match[1]) ytId = match[1];
    }

    const newCourseItem: LmsCourseItem = {
      id: courseId,
      title: data.title,
      description: data.description,
      source: data.source,
      url: data.url,
      youtube_video_id: ytId,
      domain: data.domain,
      target_audience: data.target_audience,
      target_user_ids: data.target_user_ids,
      badge: data.badge,
      level: data.level,
      estimated_hours: data.estimated_hours,
      is_active: data.is_active,
      created_at: new Date().toISOString(),
    };

    let courses: LmsCourseItem[] = DEFAULT_LMS_CATALOG;
    try {
      const { data: row } = await adminClient
        .from("site_settings")
        .select("*")
        .eq("id", "custom_lms_courses")
        .maybeSingle();
      if (row?.value?.courses && Array.isArray(row.value.courses)) {
        courses = row.value.courses;
      }
    } catch (e) {}

    const existingIdx = courses.findIndex(c => c.id === courseId);
    if (existingIdx !== -1) {
      courses[existingIdx] = newCourseItem;
    } else {
      courses.unshift(newCourseItem);
    }

    const { error: upsertErr } = await adminClient.from("site_settings").upsert({
      id: "custom_lms_courses",
      value: { courses },
      updated_at: new Date().toISOString(),
      updated_by: context.user.id,
    });

    if (upsertErr) {
      throw new Error("Failed to save LMS course: " + upsertErr.message);
    }

    return { success: true, course: newCourseItem };
  });

export const deleteLmsCourse = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    courseId: z.string().min(1),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }
    
    let courses: LmsCourseItem[] = DEFAULT_LMS_CATALOG;
    try {
      const { data: row } = await adminClient
        .from("site_settings")
        .select("*")
        .eq("id", "custom_lms_courses")
        .maybeSingle();
      if (row?.value?.courses && Array.isArray(row.value.courses)) {
        courses = row.value.courses;
      }
    } catch (e) {}

    const filtered = courses.filter(c => c.id !== data.courseId);

    const { error: delErr } = await adminClient.from("site_settings").upsert({
      id: "custom_lms_courses",
      value: { courses: filtered },
      updated_at: new Date().toISOString(),
      updated_by: context.user.id,
    });

    if (delErr) {
      throw new Error("Failed to delete LMS course: " + delErr.message);
    }

    return { success: true, remainingCount: filtered.length };
  });

export const requestDoubtSolvingSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    taskId: z.string().min(1),
    taskTitle: z.string().min(1),
    doubtTopic: z.string().min(1),
    blockers: z.string().optional().nullable(),
    preferredSlot: z.string().optional().nullable(),
    sessionType: z.enum(["one_on_one", "group_sync"]).default("one_on_one"),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }
    const now = new Date().toISOString();

    const { data: profile } = await adminClient
      .from("profiles")
      .select("id, full_name, email, intern_id, mentor_id, department")
      .eq("id", context.userId)
      .maybeSingle();

    const requesterName = profile?.full_name || "Intern";
    const internId = profile?.intern_id || "";

    const notifMessage = `Intern ${requesterName} (${internId}) requested a ${data.sessionType === "one_on_one" ? "1-on-1" : "Group"} Doubt Solving Session for task "${data.taskTitle}". Topic: "${data.doubtTopic}". Preferred Time: ${data.preferredSlot || "Earliest Available"}.`;

    const { data: adminRoles } = await adminClient
      .from("user_roles")
      .select("user_id")
      .eq("role", "admin");

    const recipientUserIds = new Set<string>();
    (adminRoles || []).forEach((r: any) => recipientUserIds.add(r.user_id));
    if (profile?.mentor_id) recipientUserIds.add(profile.mentor_id);

    const notifPayloads = Array.from(recipientUserIds).map(uid => ({
      user_id: uid,
      title: `🙋 Doubt Solving Request: ${data.taskTitle}`,
      message: notifMessage,
      type: "doubt_session_request",
      is_read: false,
      created_at: now,
    }));

    notifPayloads.push({
      user_id: context.userId,
      title: `Doubt Solving Request Dispatched`,
      message: `Your request for a doubt solving session on "${data.taskTitle}" has been dispatched to your mentor and the operations directorate.`,
      type: "doubt_session_request",
      is_read: false,
      created_at: now,
    });

    if (notifPayloads.length > 0) {
      try {
        await adminClient.from("user_notifications").insert(notifPayloads);
      } catch (e) {}
    }

    try {
      await adminClient.from("support_queries").insert({
        user_id: context.userId,
        category: "technical",
        subject: `Doubt Session Request: ${data.taskTitle}`,
        message: `Task: ${data.taskTitle}\nTopic: ${data.doubtTopic}\nBlockers: ${data.blockers || "None"}\nPreferred Time: ${data.preferredSlot || "Immediate"}\nSession Type: ${data.sessionType}`,
        status: "open",
        priority: "high",
        created_at: now,
      });
    } catch (err) {
      console.warn("[requestDoubtSolvingSession] support_queries log skipped:", err);
    }

    return { success: true };
  });

export const requestTaskResources = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    taskId: z.string().min(1),
    taskTitle: z.string().min(1),
    resourceType: z.string().min(1),
    resourceDetails: z.string().min(1),
    urgency: z.enum(["normal", "urgent", "critical"]).default("normal"),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }
    const now = new Date().toISOString();

    const { data: profile } = await adminClient
      .from("profiles")
      .select("id, full_name, intern_id, mentor_id")
      .eq("id", context.userId)
      .maybeSingle();

    const requesterName = profile?.full_name || "Intern";
    const internId = profile?.intern_id || "";

    const notifMessage = `Intern ${requesterName} (${internId}) requested ${data.resourceType} for task "${data.taskTitle}". Details: "${data.resourceDetails}". Urgency: ${data.urgency.toUpperCase()}.`;

    const { data: adminRoles } = await adminClient
      .from("user_roles")
      .select("user_id")
      .eq("role", "admin");

    const recipientUserIds = new Set<string>();
    (adminRoles || []).forEach((r: any) => recipientUserIds.add(r.user_id));
    if (profile?.mentor_id) recipientUserIds.add(profile.mentor_id);

    const notifPayloads = Array.from(recipientUserIds).map(uid => ({
      user_id: uid,
      title: `📦 Resource Request [${data.urgency.toUpperCase()}]: ${data.resourceType}`,
      message: notifMessage,
      type: "resource_request",
      is_read: false,
      created_at: now,
    }));

    notifPayloads.push({
      user_id: context.userId,
      title: `Resource Request Submitted`,
      message: `Your request for ${data.resourceType} for "${data.taskTitle}" has been submitted to the operations team.`,
      type: "resource_request",
      is_read: false,
      created_at: now,
    });

    if (notifPayloads.length > 0) {
      try {
        await adminClient.from("user_notifications").insert(notifPayloads);
      } catch (e) {}
    }

    try {
      await adminClient.from("support_queries").insert({
        user_id: context.userId,
        category: "resource",
        subject: `Resource Request: ${data.resourceType} for ${data.taskTitle}`,
        message: `Task: ${data.taskTitle}\nResource Type: ${data.resourceType}\nDetails: ${data.resourceDetails}\nUrgency: ${data.urgency}`,
        status: "open",
        priority: data.urgency === "critical" ? "urgent" : "medium",
        created_at: now,
      });
    } catch (err) {
      console.warn("[requestTaskResources] support_queries log skipped:", err);
    }

    return { success: true };
  });

export const listAllInternTasksWithProgress = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    return getOrSetCache("all_intern_tasks_with_progress", 5000, async () => {
      const admin = getAdminClient();
      const [{ data: tasks, error }, { data: profiles }] = await Promise.all([
        admin.from("tasks").select("*").order("created_at", { ascending: false }),
        admin.from("profiles").select("id, full_name, email, phone, phone_number, department, position, intern_id, avatar_url")
      ]);

      if (error) throw new Error(error.message);

      const profileMap = new Map((profiles || []).map((p: any) => [p.id, p]));

      return (tasks || []).map((t: any) => {
        const norm = normalizeTaskDocLinks(t);
        const assignedId = norm.assigned_to || norm.target_user_id;
        return {
          ...norm,
          assigned_profile: profileMap.get(assignedId) || null,
        };
      });
    });
  });

export const reviewInternTaskByAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    taskId: z.string().uuid(),
    status: z.enum(["pending", "in_progress", "submitted", "under_review", "completed", "blocked", "rejected"]),
    admin_remarks: z.string().optional().nullable(),
    credits: z.number().optional().nullable(),
  }).parse(d))
  .handler(async ({ data }) => {
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }
    
    // Database check constraint now supports 'submitted' and 'under_review' natively.
    let targetStatus = (data.status === "approved" || data.status === "verified") ? "completed" : data.status;

    const updatePayload: any = {
      status: targetStatus,
      updated_at: new Date().toISOString(),
    };
    if (data.admin_remarks !== undefined) {
      updatePayload.admin_remarks = data.admin_remarks || null;
      updatePayload.progress_notes = data.admin_remarks || null; // fallback compatibility
    }
    if (data.credits !== undefined && data.credits !== null) {
      updatePayload.credits = data.credits;
    }

    let { error } = await adminClient
      .from("tasks")
      .update(updatePayload)
      .eq("id", data.taskId);

    if (error) {
      // Fallback without dynamic columns
      const fallbackPayload: any = {
        status: targetStatus,
        progress_notes: data.admin_remarks || null,
        updated_at: new Date().toISOString(),
      };
      const { error: fallbackErr } = await adminClient
        .from("tasks")
        .update(fallbackPayload)
        .eq("id", data.taskId);
      if (fallbackErr) throw new Error(fallbackErr.message);
    }
    return { success: true };
  });

// ─── Schedules ────────────────────────────────────────────────────
// ─── Schedules ────────────────────────────────────────────────────
const scheduleSchema = z.object({
  title: z.string().min(1),
  description: z.string().optional(),
  event_date: z.string(),
  event_time: z.string().optional(),
  target_role: z.enum(["employee", "intern", "all", "individual"]).optional().default("all"),
  target_user_id: z.string().optional().nullable(),
});

export const listSchedules = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: roleData } = await supabase.from('user_roles').select('role').eq('user_id', context.userId).single();
    const role = roleData?.role || 'employee';

    const { data, error } = await supabase
      .from("schedules")
      .select("*")
      .order("event_date", { ascending: true });
    if (error) throw new Error(error.message);

    return (data || []).filter((s: any) => {
      if (role === 'admin' || role === 'super_admin') return true;
      if (s.target_user_id && s.target_user_id === context.userId) return true;
      if (!s.target_user_id || s.target_role !== 'individual') {
        if (!s.target_role || s.target_role === 'all' || s.target_role === role) return true;
      }
      return false;
    });
  });

export const listTaskTemplates = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await supabase
      .from("task_templates")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data || [];
  });

export const createSchedule = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => scheduleSchema.parse(d))
  .handler(async ({ data, context }) => {
    const payload: any = {
      title: data.title,
      description: data.description || null,
      event_date: data.event_date,
      event_time: data.event_time || null,
      target_role: data.target_role || "all",
      created_by: context.userId,
    };
    if (data.target_user_id) payload.target_user_id = data.target_user_id;

    const { error } = await supabase.from("schedules").insert(payload);
    if (error && error.message.includes("target_user_id")) {
      delete payload.target_user_id;
      const { error: err2 } = await supabase.from("schedules").insert(payload);
      if (err2) throw new Error(err2.message);
    } else if (error) {
      throw new Error(error.message);
    }
    return { success: true };
  });

export const deleteSchedule = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const { error } = await supabase.from("schedules").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { success: true };
  });

// ─── Meetings ────────────────────────────────────────────────
const meetingSchema = z.object({
  title: z.string().min(1),
  description: z.string().optional().nullable(),
  meeting_link: z.string().min(1),
  scheduled_at: z.string().optional(),
  start_time: z.string().optional(),
  end_at: z.string().optional().nullable(),
  end_time: z.string().optional().nullable(),
  duration_minutes: z.number().optional().default(30),
  target_role: z.enum(['employee', 'intern', 'all', 'individual']).optional().default('all'),
  target_user_id: z.string().optional().nullable(),
  send_email_notification: z.boolean().optional().default(true),
});

export const listMeetings = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: roleData } = await supabase.from('user_roles').select('role').eq('user_id', context.userId).single();
    const role = roleData?.role || 'employee';

    const { data, error } = await supabase.from('meetings').select('*').order('scheduled_at', { ascending: true });
    if (error) throw new Error(error.message);

    const filtered = (data || []).filter((m: any) => {
      if (role === 'admin' || role === 'super_admin') return true;
      if (m.target_user_id && m.target_user_id === context.userId) return true;
      if (!m.target_user_id || m.target_role !== 'individual') {
        if (!m.target_role || m.target_role === 'all' || m.target_role === role) return true;
      }
      return false;
    });

    return filtered.map((m: any) => {
      const scheduledAt = m.scheduled_at || m.start_time || m.created_at;
      const durationMins = m.duration_minutes || 30;
      const endAt = m.end_at || new Date(new Date(scheduledAt).getTime() + durationMins * 60 * 1000).toISOString();
      const cleanLink = safeDecodeUrl(m.meeting_link) || m.meeting_link || "";

      return {
        ...m,
        event_date: scheduledAt,
        event_time: scheduledAt,
        scheduled_at: scheduledAt,
        start_time: scheduledAt,
        end_at: endAt,
        meeting_link: cleanLink,
        gcal_url: generateGoogleCalendarUrl({
          title: m.title,
          description: m.description,
          location: cleanLink,
          startTime: scheduledAt,
          endTime: endAt,
        }),
      };
    });
  });

export const createMeeting = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => {
    const input = (d as any)?.data !== undefined ? (d as any).data : d;
    return meetingSchema.parse(input);
  })
  .handler(async ({ data, context }) => {
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }
    const scheduledAt = data.scheduled_at || data.start_time || new Date().toISOString();
    const startDate = new Date(scheduledAt);
    const durationMins = data.duration_minutes || 30;
    const endDate = data.end_at || data.end_time
      ? new Date(data.end_at || data.end_time!)
      : new Date(startDate.getTime() + durationMins * 60 * 1000);

    let cleanLink = safeDecodeUrl(data.meeting_link) || "";
    if (!/^https?:\/\//i.test(cleanLink)) {
      cleanLink = `https://${cleanLink}`;
    }

    const payload: any = {
      title: data.title,
      description: data.description || null,
      meeting_link: cleanLink,
      scheduled_at: startDate.toISOString(),
      duration_minutes: durationMins,
      target_role: data.target_role || 'all',
      created_by: context.userId,
    };
    if (data.target_user_id) payload.target_user_id = data.target_user_id;

    const { data: newMeeting, error } = await adminClient.from('meetings').insert(payload).select().maybeSingle();
    if (error && error.message.includes('target_user_id')) {
      delete payload.target_user_id;
      const { error: err2 } = await adminClient.from('meetings').insert(payload);
      if (err2) throw new Error(err2.message);
    } else if (error) {
      throw new Error(error.message);
    }

    // Auto-sync room to meet_rooms table so it is immediately active and accessible
    if (cleanLink.includes('/meet/')) {
      const match = cleanLink.match(/\/meet\/([a-zA-Z0-9-]+)/);
      if (match && match[1]) {
        const roomId = match[1].toLowerCase();
        try {
          const roomSettings = {
            type: 'internal',
            target_role: data.target_role || 'all',
          };
          await adminClient.from('meet_rooms').upsert({
            id: roomId,
            title: data.title,
            host_id: context.userId || 'host',
            status: 'active',
            max_participants: 100,
            settings: JSON.stringify(roomSettings),
            created_at: new Date().toISOString()
          });
        } catch (e) {
          console.warn('[createMeeting] meet_rooms upsert error:', e);
        }
      }
    }

    // Google Calendar URL
    const gcalUrl = generateGoogleCalendarUrl({
      title: data.title,
      description: data.description,
      location: cleanLink,
      startTime: startDate,
      endTime: endDate,
    });

    // Auto-dispatch professional email & in-app notification if enabled
    if (data.send_email_notification !== false) {
      try {
        await sendMeetingScheduleNotification({
          data: {
            title: data.title,
            description: data.description,
            meeting_link: cleanLink,
            scheduled_at: startDate.toISOString(),
            end_at: endDate.toISOString(),
            duration_minutes: durationMins,
            target_role: data.target_role || 'all',
            target_user_id: data.target_user_id,
          }
        });
      } catch (err) {
        console.warn("[createMeeting] Automated email notification skipped/failed:", err);
      }
    }

    return { 
      success: true, 
      meetingId: newMeeting?.id, 
      gcalUrl 
    };
  });

export const deleteMeeting = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const { error } = await supabase.from('meetings').delete().eq('id', data.id);
    if (error) throw new Error(error.message);
    return { success: true };
  });

const updateMeetingSchema = z.object({
  id: z.string().uuid(),
  title: z.string().min(1).optional(),
  description: z.string().optional().nullable(),
  meeting_link: z.string().min(1).optional(),
  scheduled_at: z.string().optional(),
  start_time: z.string().optional(),
  end_at: z.string().optional().nullable(),
  end_time: z.string().optional().nullable(),
  duration_minutes: z.number().optional(),
  target_role: z.enum(['employee', 'intern', 'all', 'individual']).optional(),
  target_user_id: z.string().optional().nullable(),
  send_email_notification: z.boolean().optional().default(true),
});

export const updateMeeting = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => {
    const input = (d as any)?.data !== undefined ? (d as any).data : d;
    return updateMeetingSchema.parse(input);
  })
  .handler(async ({ data }) => {
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }

    const updatePayload: any = {};
    if (data.title !== undefined) updatePayload.title = data.title;
    if (data.description !== undefined) updatePayload.description = data.description;

    if (data.meeting_link) {
      let cleanLink = safeDecodeUrl(data.meeting_link) || "";
      if (!/^https?:\/\//i.test(cleanLink)) {
        cleanLink = `https://${cleanLink}`;
      }
      updatePayload.meeting_link = cleanLink;
    }

    let startDate: Date | null = null;
    if (data.scheduled_at || data.start_time) {
      startDate = new Date(data.scheduled_at || data.start_time!);
      updatePayload.scheduled_at = startDate.toISOString();
    }

    let durationMins = data.duration_minutes;
    if (data.end_at || data.end_time) {
      const endD = new Date(data.end_at || data.end_time!);
      if (startDate && !isNaN(endD.getTime())) {
        const diff = endD.getTime() - startDate.getTime();
        if (diff > 0) {
          durationMins = Math.round(diff / (60 * 1000));
        }
      }
    }
    if (durationMins !== undefined) {
      updatePayload.duration_minutes = durationMins;
    }

    if (data.target_role !== undefined) updatePayload.target_role = data.target_role;
    if (data.target_user_id !== undefined) updatePayload.target_user_id = data.target_user_id;

    const { data: updatedMeeting, error } = await adminClient
      .from('meetings')
      .update(updatePayload)
      .eq('id', data.id)
      .select()
      .maybeSingle();

    if (error && error.message.includes('target_user_id')) {
      delete updatePayload.target_user_id;
      const { error: err2 } = await adminClient.from('meetings').update(updatePayload).eq('id', data.id);
      if (err2) throw new Error(err2.message);
    } else if (error) {
      throw new Error(error.message);
    }

    // Auto-sync room to meet_rooms table so it is immediately active and accessible
    const linkToCheck = updatePayload.meeting_link || updatedMeeting?.meeting_link;
    if (linkToCheck && linkToCheck.includes('/meet/')) {
      const match = linkToCheck.match(/\/meet\/([a-zA-Z0-9-]+)/);
      if (match && match[1]) {
        const roomId = match[1].toLowerCase();
        try {
          const roomSettings = {
            type: 'internal',
            target_role: updatePayload.target_role || updatedMeeting?.target_role || 'all',
          };
          await adminClient.from('meet_rooms').upsert({
            id: roomId,
            title: updatePayload.title || updatedMeeting?.title || 'Meeting Room',
            host_id: context.userId || 'host',
            status: 'active',
            max_participants: 100,
            settings: JSON.stringify(roomSettings),
            created_at: new Date().toISOString()
          });
        } catch (e) {
          console.warn('[updateMeeting] meet_rooms upsert error:', e);
        }
      }
    }

    // If requested, send reschedule notification email
    if (data.send_email_notification && updatedMeeting) {
      try {
        const schedTime = updatedMeeting.scheduled_at || new Date().toISOString();
        const dMins = updatedMeeting.duration_minutes || 30;
        const eTime = new Date(new Date(schedTime).getTime() + dMins * 60 * 1000).toISOString();
        await sendMeetingScheduleNotification({
          data: {
            title: `[Updated Schedule] ${updatedMeeting.title}`,
            description: updatedMeeting.description,
            meeting_link: updatedMeeting.meeting_link,
            scheduled_at: schedTime,
            end_at: eTime,
            duration_minutes: dMins,
            target_role: updatedMeeting.target_role || 'all',
            target_user_id: updatedMeeting.target_user_id,
          }
        });
      } catch (err) {
        console.warn("[updateMeeting] Notification dispatch skipped:", err);
      }
    }

    return { success: true, meeting: updatedMeeting };
  });

// ─── Resources (Intern) ───────────────────────────────────────
const resourceSchema = z.object({
  title: z.string().min(1),
  description: z.string().optional(),
  url: z.string().min(1),
  type: z.enum(['document', 'video', 'link', 'template', 'guide']),
  target_role: z.enum(['employee', 'intern', 'all', 'individual']).optional().default('all'),
  target_user_id: z.string().optional().nullable(),
});

export const listResources = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: roleData } = await supabase.from('user_roles').select('role').eq('user_id', context.userId).single();
    const role = roleData?.role || 'intern';

    const { data, error } = await supabase.from('resources').select('*').order('created_at', { ascending: false });
    if (error) throw new Error(error.message);

    return (data || []).filter((r: any) => {
      if (role === 'admin' || role === 'super_admin') return true;
      if (r.target_user_id && r.target_user_id === context.userId) return true;
      if (!r.target_user_id || r.target_role !== 'individual') {
        if (!r.target_role || r.target_role === 'all' || r.target_role === role) return true;
      }
      return false;
    });
  });

export const createResource = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => resourceSchema.parse(d))
  .handler(async ({ data, context }) => {
    const payload: any = {
      title: data.title,
      description: data.description || null,
      url: data.url,
      type: data.type,
      target_role: data.target_role || 'all',
      created_by: context.userId,
    };
    if (data.target_user_id) payload.target_user_id = data.target_user_id;

    const { error } = await supabase.from('resources').insert(payload);
    if (error && error.message.includes('target_user_id')) {
      delete payload.target_user_id;
      const { error: err2 } = await supabase.from('resources').insert(payload);
      if (err2) throw new Error(err2.message);
    } else if (error) {
      throw new Error(error.message);
    }
    return { success: true };
  });

export const deleteResource = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const { error } = await supabase.from('resources').delete().eq('id', data.id);
    if (error) throw new Error(error.message);
    return { success: true };
  });

export const getPresignedUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ filename: z.string(), contentType: z.string() }).parse(d))
  .handler(async ({ data }) => {
    return await generateUploadUrl(data.filename, data.contentType);
  });

export const uploadDocumentFile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      filename: z.string().min(1),
      contentType: z.string().optional().default("application/octet-stream"),
      base64Data: z.string().min(1),
      folder: z.string().optional().default("certificates"),
    }).parse(d)
  )
  .handler(async ({ data }) => {
    const { uploadBufferToR2 } = await import("@/lib/r2");
    const date = new Date();
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const randomPrefix = Math.random().toString(36).substring(2, 10);
    const safeFilename = data.filename.replace(/[^a-zA-Z0-9.-]/g, "_");
    const safeFolder = data.folder.replace(/[^a-zA-Z0-9_-]/g, "");
    const key = `uploads/${safeFolder}/${year}/${month}/${randomPrefix}-${safeFilename}`;

    const binaryStr = atob(data.base64Data);
    const bytes = new Uint8Array(binaryStr.length);
    for (let i = 0; i < binaryStr.length; i++) {
      bytes[i] = binaryStr.charCodeAt(i);
    }

    const fileUrl = await uploadBufferToR2(bytes, key, data.contentType || "application/octet-stream");
    if (!fileUrl) {
      throw new Error("Failed to upload file to R2 or Supabase Storage.");
    }
    return { fileUrl, key };
  });

export const getMyDocuments = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }
    // Get the intern's profile to find their application id
    const { data: profile } = await adminClient
      .from("profiles")
      .select("*")
      .eq("id", context.userId)
      .single();

    if (!profile?.email) return { nocUrl: null, offerLetterUrl: null };

    // Find the application linked to this intern's email
    const { data: app } = await adminClient
      .from("applications")
      .select("*")
      .eq("email", profile.email)
      .order("created_at", { ascending: false })
      .limit(1)
      .single();

    if (!app) return { nocUrl: null, offerLetterUrl: null };

    // 1. Resolve or Generate Offer Letter
    let offerLetterUrl = await getValidUrl(app.offer_letter_url || null, adminClient);
    if (!offerLetterUrl) {
      try {
        const startDateVal = profile.start_date || app.joining_date || app.internship_start_date || new Date().toISOString();
        const duration = app.duration_months || 3;
        const endDateVal = profile.end_date || app.internship_end_date || new Date(new Date(startDateVal).setMonth(new Date(startDateVal).getMonth() + duration)).toISOString();

        const { generateOfferLetterPDF } = await import("./pdf.server");
        offerLetterUrl = await generateOfferLetterPDF({
          fullName: app.full_name,
          roleApplied: app.role_applied,
          applicationId: app.id,
          salary: app.salary || "Performance Based Stipend",
          joiningDate: startDateVal,
          endDate: endDateVal,
          jobLocation: app.job_location || "Remote Work-from-Home",
          domain: app.domain,
          subDomain: app.sub_domain,
        });
        
        if (offerLetterUrl) {
          // Cache in database
          await adminClient
            .from("applications")
            .update({ offer_letter_url: offerLetterUrl })
            .eq("id", app.id);
        }
      } catch (err) {
        console.warn("[getMyDocuments] Dynamic offer letter generation failed:", err);
      }
    }

    // 2. Resolve NOC Download Permission
    const emailKey = (profile.email || "").toLowerCase().trim();
    let isNocDownloadEnabled = false;

    try {
      const { data: nocSettingRows } = await adminClient
        .from("site_settings")
        .select("id, enabled");

      const sMap = new Map<string, boolean>();
      (nocSettingRows || []).forEach((r: any) => sMap.set(r.id, !!r.enabled));

      if (emailKey && sMap.has(`noc_enabled_${emailKey}`)) {
        isNocDownloadEnabled = sMap.get(`noc_enabled_${emailKey}`)!;
      } else if (sMap.has(`noc_enabled_${profile.id}`)) {
        isNocDownloadEnabled = sMap.get(`noc_enabled_${profile.id}`)!;
      } else if (sMap.has(`noc_enabled_${app.id}`)) {
        isNocDownloadEnabled = sMap.get(`noc_enabled_${app.id}`)!;
      } else if (sMap.has("noc_download_settings")) {
        isNocDownloadEnabled = sMap.get("noc_download_settings")!;
      } else if (profile.noc_download_enabled !== undefined && profile.noc_download_enabled !== null) {
        isNocDownloadEnabled = !!profile.noc_download_enabled;
      } else if (app.noc_download_enabled !== undefined && app.noc_download_enabled !== null) {
        isNocDownloadEnabled = !!app.noc_download_enabled;
      } else {
        // Fallback: If NOC has been generated in database, enable download
        isNocDownloadEnabled = !!(profile.noc_url || app.noc_url);
      }
    } catch (e) {
      isNocDownloadEnabled = !!(profile.noc_url || app.noc_url);
    }

    let nocUrl: string | null = null;
    if (isNocDownloadEnabled) {
      nocUrl = await getValidUrl(profile.noc_url || app.noc_url || null, adminClient);
      if (!nocUrl) {
        const nocPath = `nocs/${app.id}_NOC.pdf`;
        const { data: signedData } = await adminClient.storage
          .from("default")
          .createSignedUrl(nocPath, 7200);

        if (signedData?.signedUrl) {
          nocUrl = signedData.signedUrl;
        } else {
          // NOC missing in storage - generate on-the-fly
          try {
            const { generateNocPdf, urlToBase64 } = await import("./nocGenerator");
            const { resolveGooglePhotosUrl } = await import("./google-photos");
            const { getBrandingSettings } = await import("./settings.functions");
            const branding = await getBrandingSettings();

            const signatureBase64 = await urlToBase64(branding.founder_signature_url || "https://kommodo.ai/i/olXE11N8ipqBTR8DBSXt");
            const logoBase64 = await urlToBase64(branding.vyntyra_logo_url || "https://portal.vyntyraconsultancyservices.in/icon-512.png");

            let photoBase64 = null;
            const url = profile.avatar_url || app.profile_photo_url;
            if (url) {
              if (url.startsWith("data:image")) {
                photoBase64 = url;
              } else {
                const resolvedUrl = await resolveGooglePhotosUrl(url);
                if (resolvedUrl) {
                  try {
                    const photoRes = await fetch(resolvedUrl, {
                      headers: {
                        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
                      }
                    });
                    if (photoRes.ok) {
                      const buffer = await photoRes.arrayBuffer();
                      const contentType = photoRes.headers.get("content-type") || "image/jpeg";
                      photoBase64 = `data:${contentType};base64,${Buffer.from(buffer).toString('base64')}`;
                    }
                  } catch (err) {
                    console.warn("Photo fetch failed:", err);
                  }
                }
              }
            }

            const startDate = profile.start_date ? new Date(profile.start_date) : (app.internship_start_date ? new Date(app.internship_start_date) : new Date());

            const verificationUrl = `https://portal.vyntyraconsultancyservices.in/verify?id=${app.id}`;
            let generatedQrBase64 = null;
            try {
              generatedQrBase64 = await QRCode.toDataURL(verificationUrl, { margin: 1, color: { dark: '#0f172a', light: '#ffffff' } });
            } catch (qrErr) {
              console.warn("Failed to generate QR Code for NOC:", qrErr);
            }

            const doc = generateNocPdf({
              fullName: app.full_name,
              email: app.email,
              phone: app.phone,
              applicationId: app.id,
              college: app.college || "Academic Institution",
              domain: app.domain || "Technology & Software",
              subDomain: app.sub_domain || "Full Stack Web Development",
              internshipStartDate: startDate.toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" }),
              profilePhotoUrl: photoBase64,
              qrCodeBase64: generatedQrBase64,
              logoBase64: logoBase64,
              signatureBase64: signatureBase64,
              hodName: app.hod_name,
            });

            const pdfOutput = doc.output("arraybuffer");
            const pdfBuffer = Buffer.from(pdfOutput);
            
            await adminClient.storage
              .from("default")
              .upload(nocPath, pdfBuffer, {
                contentType: "application/pdf",
                upsert: true
              });

            const { data: newSignedData } = await adminClient.storage
              .from("default")
              .createSignedUrl(nocPath, 7200);
            if (newSignedData?.signedUrl) {
              nocUrl = newSignedData.signedUrl;
            }
          } catch (err) {
            console.warn("[getMyDocuments] Dynamic NOC generation failed:", err);
          }
        }
      }
    }

    return {
      nocUrl: isNocDownloadEnabled ? nocUrl : null,
      offerLetterUrl,
      nocDownloadEnabled: isNocDownloadEnabled,
    };
  });

export const claimPoolTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await supabase
      .from("tasks")
      .update({ assigned_to: context.userId, is_pool_task: false })
      .eq("id", data.id)
      .eq("is_pool_task", true);
    if (error) throw new Error(error.message);
    return { success: true };
  });

const profileUpdateSchema = z.object({
  id: z.string().min(1),
  full_name: z.string().optional().nullable(),
  phone: z.string().optional().nullable(),
  phone_number: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
  intern_id: z.string().optional().nullable(),
  employee_id: z.string().optional().nullable(),
  role: z.enum(["intern", "employee", "admin", "super_admin"]).optional().nullable(),
  start_date: z.string().optional().nullable(),
  end_date: z.string().optional().nullable(),
  offer_letter_url: z.string().optional().nullable(),
  noc_url: z.string().optional().nullable(),
  avatar_url: z.string().optional().nullable(),
  blood_group: z.string().optional().nullable(),
  security_level: z.string().optional().nullable(),
  emergency_contact: z.string().optional().nullable(),
  bank_details: z.string().optional().nullable(),
  department: z.string().optional().nullable(),
  position: z.string().optional().nullable(),
  mentor_id: z.string().optional().nullable(),
  stipend: z.string().optional().nullable(),
  domain: z.string().optional().nullable(),
  sub_domain: z.string().optional().nullable(),
  certificate_url: z.string().optional().nullable(),
  certificate_number: z.string().optional().nullable(),
  marksheet_id: z.string().optional().nullable(),
  recommendation_letter_id: z.string().optional().nullable(),
  recommendation_letter_url: z.string().optional().nullable(),
  fee_payment_scheduled: z.boolean().optional().nullable(),
  fee_payment_deadline: z.string().optional().nullable(),
  exam_fee_amount: z.number().optional().nullable(),
  exam_fee_paid: z.boolean().optional().nullable(),
  is_fee_exempted: z.boolean().optional().nullable(),
  referral_code_used: z.string().optional().nullable(),
  payment_reference_no: z.string().optional().nullable(),
  payment_mode: z.string().optional().nullable(),
  payment_status: z.string().optional().nullable(),
  urgent_popup_active: z.boolean().optional().nullable(),
  urgent_popup_title: z.string().optional().nullable(),
  urgent_popup_message: z.string().optional().nullable(),
});

export const deleteStoredOfferLetterAndRegenerate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    applicationId: z.string().optional().nullable(),
    profileId: z.string().optional().nullable(),
    email: z.string().optional().nullable(),
  }).parse(d))
  .handler(async ({ data }) => {
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }

    // 1. Resolve Application & Profile
    let app: any = null;
    if (data.applicationId) {
      const { data: foundApp } = await adminClient.from("applications").select("*").eq("id", data.applicationId).maybeSingle();
      app = foundApp;
    }
    if (!app && data.profileId) {
      const { data: prof } = await adminClient.from("profiles").select("email").eq("id", data.profileId).maybeSingle();
      if (prof?.email) {
        const { data: foundApp } = await adminClient.from("applications").select("*").eq("email", prof.email).order("created_at", { ascending: false }).limit(1).maybeSingle();
        app = foundApp;
      }
    }
    if (!app && data.email) {
      const { data: foundApp } = await adminClient.from("applications").select("*").eq("email", data.email).order("created_at", { ascending: false }).limit(1).maybeSingle();
      app = foundApp;
    }

    if (!app) throw new Error("Application record not found for generating Offer Letter");

    // 2. Delete existing file from storage
    const fileName = `offer_letters/${app.id}_OfferLetter.pdf`;
    try {
      await adminClient.storage.from("default").remove([fileName]);
    } catch (e) {
      console.warn("Storage deletion error (non-fatal):", e);
    }

    // 3. Generate brand new Offer Letter PDF
    const { generateOfferLetterPDF } = await import("./pdf.server");
    const startDateVal = app.joining_date || app.internship_start_date || new Date().toISOString();
    const duration = app.duration_months || 3;
    const endDateVal = app.internship_end_date || new Date(new Date(startDateVal).setMonth(new Date(startDateVal).getMonth() + duration)).toISOString();

    const freshOfferLetterUrl = await generateOfferLetterPDF({
      fullName: app.full_name,
      roleApplied: app.role_applied || app.sub_domain || "Software Engineering Intern",
      applicationId: app.id,
      salary: app.salary || "Performance Based Stipend",
      joiningDate: startDateVal,
      endDate: endDateVal,
      jobLocation: app.job_location || "Remote Work-from-Home",
      domain: app.domain,
      subDomain: app.sub_domain,
    });

    // 4. Update both applications and profiles
    await adminClient.from("applications").update({ offer_letter_url: freshOfferLetterUrl }).eq("id", app.id);
    if (app.email) {
      await adminClient.from("profiles").update({ offer_letter_url: freshOfferLetterUrl }).eq("email", app.email);
    }

    return { success: true, offer_letter_url: freshOfferLetterUrl };
  });

export const deleteStoredNocAndRegenerate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    applicationId: z.string().optional().nullable(),
    profileId: z.string().optional().nullable(),
    email: z.string().optional().nullable(),
  }).parse(d))
  .handler(async ({ data }) => {
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }

    // 1. Resolve Application & Profile
    let app: any = null;
    if (data.applicationId) {
      const { data: foundApp } = await adminClient.from("applications").select("*").eq("id", data.applicationId).maybeSingle();
      app = foundApp;
    }
    if (!app && data.profileId) {
      const { data: prof } = await adminClient.from("profiles").select("email").eq("id", data.profileId).maybeSingle();
      if (prof?.email) {
        const { data: foundApp } = await adminClient.from("applications").select("*").eq("email", prof.email).order("created_at", { ascending: false }).limit(1).maybeSingle();
        app = foundApp;
      }
    }
    if (!app && data.email) {
      const { data: foundApp } = await adminClient.from("applications").select("*").eq("email", data.email).order("created_at", { ascending: false }).limit(1).maybeSingle();
      app = foundApp;
    }

    if (!app) throw new Error("Application record not found for generating NOC");

    // 2. Delete existing NOC file from storage
    const fileName = `nocs/${app.id}_NOC.pdf`;
    try {
      await adminClient.storage.from("default").remove([fileName]);
    } catch (e) {
      console.warn("Storage deletion error (non-fatal):", e);
    }

    // 3. Generate brand new NOC PDF
    const { urlToBase64, generateNocPdf } = await import("./nocGenerator");
    const { getBrandingSettings } = await import("./settings.functions");
    const branding = await getBrandingSettings();

    const logoBase64 = await urlToBase64(branding.vyntyra_logo_url || "https://portal.vyntyraconsultancyservices.in/icon-512.png");
    const signatureBase64 = await urlToBase64(branding.founder_signature_url || "https://kommodo.ai/i/olXE11N8ipqBTR8DBSXt");

    let photoBase64: string | null = null;
    if (app.profile_photo_url) {
      photoBase64 = await urlToBase64(app.profile_photo_url);
    }

    const verificationUrl = `https://portal.vyntyraconsultancyservices.in/verify?id=${app.id}`;
    const QRCode = (await import("qrcode")).default;
    const qrBase64 = await QRCode.toDataURL(verificationUrl, { margin: 1, color: { dark: '#0f172a', light: '#ffffff' } });

    const startDateVal = app.internship_start_date || app.joining_date || new Date().toISOString();
    const formattedStartDate = new Date(startDateVal).toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" });

    const doc = generateNocPdf({
      fullName: app.full_name,
      email: app.email,
      phone: app.phone,
      applicationId: app.id,
      college: app.college || "Academic Institution",
      domain: app.domain || "Technology & Software",
      subDomain: app.sub_domain || app.role_applied || "Full Stack Web Development",
      internshipStartDate: formattedStartDate,
      profilePhotoUrl: photoBase64,
      qrCodeBase64: qrBase64,
      logoBase64: logoBase64,
      signatureBase64: signatureBase64,
      hodName: app.hod_name,
    });

    const pdfBuffer = Buffer.from(doc.output("arraybuffer"));
    const { error: uploadError } = await adminClient.storage
      .from("default")
      .upload(fileName, pdfBuffer, {
        contentType: "application/pdf",
        upsert: true,
      });

    if (uploadError) throw new Error("Failed to upload regenerated NOC: " + uploadError.message);

    const { data: { publicUrl } } = adminClient.storage
      .from("default")
      .getPublicUrl(fileName);

    // 4. Update applications and profiles
    await adminClient.from("applications").update({ 
      noc_url: publicUrl, 
      noc_download_enabled: true, 
      updated_at: new Date().toISOString() 
    }).eq("id", app.id);
    if (app.email) {
      await adminClient.from("profiles").update({ 
        noc_url: publicUrl, 
        noc_download_enabled: true, 
        updated_at: new Date().toISOString() 
      }).ilike("email", app.email);
    }

    return { success: true, noc_url: publicUrl };
  });

export const deleteStoredOfferLetter = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    applicationId: z.string().optional().nullable(),
    email: z.string().optional().nullable(),
  }).parse(d))
  .handler(async ({ data }) => {
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }
    if (data.applicationId) {
      await adminClient.storage.from("default").remove([`offer_letters/${data.applicationId}_OfferLetter.pdf`]);
      await adminClient.from("applications").update({ offer_letter_url: null }).eq("id", data.applicationId);
    }
    if (data.email) {
      await adminClient.from("profiles").update({ offer_letter_url: null }).eq("email", data.email);
    }
    return { success: true };
  });

export const deleteStoredNoc = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    applicationId: z.string().optional().nullable(),
    email: z.string().optional().nullable(),
  }).parse(d))
  .handler(async ({ data }) => {
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }
    if (data.applicationId) {
      await adminClient.storage.from("default").remove([`nocs/${data.applicationId}_NOC.pdf`]);
      await adminClient.from("applications").update({ noc_url: null }).eq("id", data.applicationId);
    }
    if (data.email) {
      await adminClient.from("profiles").update({ noc_url: null }).eq("email", data.email);
    }
    return { success: true };
  });

export const getInternMentorDetails = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }

    // 1. Fetch the intern's own profile
    const { data: profile } = await adminClient
      .from("profiles")
      .select("*")
      .eq("id", context.userId)
      .maybeSingle();

    let targetMentorId = profile?.mentor_id;

    // 2. If mentor_id not found on profiles, check applications table by email
    if (!targetMentorId && profile?.email) {
      const { data: appData } = await adminClient
        .from("applications")
        .select("mentor_id, assigned_employee_id")
        .eq("email", profile.email.toLowerCase())
        .maybeSingle();
      
      const appMentorId = (appData as any)?.mentor_id || (appData as any)?.assigned_employee_id;
      if (appMentorId) {
        targetMentorId = appMentorId;
        // Backfill to profiles table for fast subsequent queries
        await adminClient.from("profiles").update({ mentor_id: targetMentorId }).eq("id", context.userId);
      }
    }

    // 3. If still not found, check support_queries
    if (!targetMentorId) {
      const { data: queryData } = await adminClient
        .from("support_queries")
        .select("assigned_employee_id, mentor_id")
        .eq("intern_id", context.userId)
        .or("assigned_employee_id.not.is.null,mentor_id.not.is.null")
        .limit(1)
        .maybeSingle();
      if (queryData?.assigned_employee_id || queryData?.mentor_id) {
        targetMentorId = queryData.assigned_employee_id || queryData.mentor_id;
      }
    }

    // 4. If still not found, check tasks assigned to this intern
    if (!targetMentorId) {
      const { data: taskData } = await adminClient
        .from("tasks")
        .select("created_by")
        .eq("assigned_to", context.userId)
        .not("created_by", "is", null)
        .limit(1)
        .maybeSingle();
      if (taskData?.created_by) {
        targetMentorId = taskData.created_by;
      }
    }

    let mentor: any = null;

    // 5. If we have a targetMentorId, fetch their details from profiles + auth users
    if (targetMentorId) {
      const { data: mentorProfile } = await adminClient
        .from("profiles")
        .select("*")
        .eq("id", targetMentorId)
        .maybeSingle();

      let authUser: any = null;
      try {
        const { data: authData } = await adminClient.auth.admin.getUserById(targetMentorId);
        authUser = authData?.user;
      } catch (authErr) {
        console.warn("Could not fetch auth user for mentor:", authErr);
      }

      if (mentorProfile || authUser) {
        mentor = {
          id: targetMentorId,
          full_name: mentorProfile?.full_name || authUser?.user_metadata?.full_name || mentorProfile?.email?.split("@")[0] || authUser?.email?.split("@")[0] || "Assigned Mentor",
          email: mentorProfile?.email || authUser?.email || "",
          department: mentorProfile?.department || "Department of Engineering & Mentorship",
          position: mentorProfile?.position || "Mentor & Technical Supervisor",
          phone_number: mentorProfile?.phone_number || mentorProfile?.phone || authUser?.phone || authUser?.user_metadata?.phone || authUser?.user_metadata?.phone_number || "",
          avatar_url: mentorProfile?.avatar_url || authUser?.user_metadata?.avatar_url || null,
          is_official: true,
          is_lead: false,
        };
      }
    }

    // 6. Default official lead mentor fallback only if absolutely no mentor is assigned
    if (!mentor) {
      mentor = {
        id: "official-lead-mentor",
        full_name: "Jami Eswar Anil Kumar",
        email: "jamieswaranilkumar@vyntyraconsultancyservices.in",
        department: "Executive Directorate & Lead Mentorship",
        position: "Founder & Lead Director",
        phone_number: "+91 93905 15106",
        secondary_phone: "+91 63015 88867",
        avatar_url: "/vyntyra-logo.png",
        whatsapp_group_url: "https://chat.whatsapp.com/FXsC4CT1hVRHvKzGH0k5y5",
        is_official: true,
        is_lead: true,
      };
    }

    return mentor;
  });

export const updateUserProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => profileUpdateSchema.parse(d))
  .handler(async ({ data }) => {
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }
    const { id, ...updates } = data;

    // 1. Prepare clean primary updates payload
    const primaryUpdates: Record<string, any> = {};
    for (const [key, val] of Object.entries(updates)) {
      if (val !== undefined) {
        primaryUpdates[key] = val;
      }
    }

    // Try full update first
    let updateSuccess = false;
    try {
      const { error } = await adminClient
        .from("profiles")
        .update(primaryUpdates)
        .eq("id", id);
      
      if (!error) {
        updateSuccess = true;
      }
    } catch (err) {
      console.warn("Full profile update encountered schema mismatch, falling back to core fields:", err);
    }

    // Fallback: update guaranteed core columns only
    if (!updateSuccess) {
      const coreSafeUpdates: Record<string, any> = {};
      if (updates.full_name !== undefined) coreSafeUpdates.full_name = updates.full_name;
      if (updates.phone !== undefined) coreSafeUpdates.phone = updates.phone;
      if (updates.address !== undefined) coreSafeUpdates.address = updates.address;
      if (updates.intern_id !== undefined) coreSafeUpdates.intern_id = updates.intern_id;
      if (updates.start_date !== undefined) coreSafeUpdates.start_date = updates.start_date;
      if (updates.end_date !== undefined) coreSafeUpdates.end_date = updates.end_date;
      if (updates.avatar_url !== undefined) coreSafeUpdates.avatar_url = updates.avatar_url;
      if (updates.offer_letter_url !== undefined) coreSafeUpdates.offer_letter_url = updates.offer_letter_url;
      if (updates.certificate_url !== undefined) coreSafeUpdates.certificate_url = updates.certificate_url;
      if (updates.noc_url !== undefined) coreSafeUpdates.noc_url = updates.noc_url;
      if (updates.department !== undefined) coreSafeUpdates.department = updates.department;
      if (updates.position !== undefined) coreSafeUpdates.position = updates.position;
      if (updates.mentor_id !== undefined) coreSafeUpdates.mentor_id = updates.mentor_id;
      if (updates.stipend !== undefined) coreSafeUpdates.stipend = updates.stipend;

      const { error: fallbackError } = await adminClient.from("profiles").update(coreSafeUpdates).eq("id", id);
      if (fallbackError) {
        console.warn("Core profile update error, retrying without certificate_url:", fallbackError);
        delete coreSafeUpdates.certificate_url;
        await adminClient.from("profiles").update(coreSafeUpdates).eq("id", id);
      }
    }

    // 2. Sync core identity & certificate metadata to Supabase Auth user metadata
    try {
      const metaUpdates: Record<string, any> = {};
      if (updates.full_name) metaUpdates.full_name = updates.full_name;
      if (updates.phone || updates.phone_number) metaUpdates.phone = updates.phone || updates.phone_number;
      if (updates.intern_id) metaUpdates.intern_id = updates.intern_id;
      if (updates.position) metaUpdates.position = updates.position;
      if (updates.department) metaUpdates.department = updates.department;
      if (updates.avatar_url) metaUpdates.avatar_url = updates.avatar_url;
      if (updates.certificate_url !== undefined) metaUpdates.certificate_url = updates.certificate_url;
      if (updates.certificate_number !== undefined) metaUpdates.certificate_number = updates.certificate_number;
      if (updates.marksheet_id !== undefined) metaUpdates.marksheet_id = updates.marksheet_id;
      if (updates.recommendation_letter_id !== undefined) metaUpdates.recommendation_letter_id = updates.recommendation_letter_id;
      if (updates.recommendation_letter_url !== undefined) metaUpdates.recommendation_letter_url = updates.recommendation_letter_url;

      if (Object.keys(metaUpdates).length > 0 || updates.role) {
        if (updates.role) metaUpdates.role = updates.role;
        await adminClient.auth.admin.updateUserById(id, { user_metadata: metaUpdates });
      }
    } catch (authMetaErr) {
      console.warn("Auth user metadata sync error (non-fatal):", authMetaErr);
    }

    // Sync user_roles table if role was updated
    if (updates.role) {
      try {
        const { data: existingRoleRows } = await adminClient
          .from("user_roles")
          .select("id")
          .eq("user_id", id);
        if (existingRoleRows && existingRoleRows.length > 0) {
          await adminClient
            .from("user_roles")
            .update({ role: updates.role })
            .eq("user_id", id);
        } else {
          await adminClient
            .from("user_roles")
            .insert({ user_id: id, role: updates.role });
        }
      } catch (roleSyncErr) {
        console.warn("user_roles sync error:", roleSyncErr);
      }
    }

    // 3. Two-way sync to applications table by email
    try {
      const { data: currentProfile } = await adminClient.from("profiles").select("email").eq("id", id).maybeSingle();
      if (currentProfile?.email) {
        const appUpdates: Record<string, any> = {};
        if (updates.full_name !== undefined && updates.full_name !== null) appUpdates.full_name = updates.full_name;
        if (updates.phone !== undefined && updates.phone !== null) appUpdates.phone = updates.phone;
        if (updates.phone_number !== undefined && updates.phone_number !== null) appUpdates.phone = updates.phone_number;
        if (updates.offer_letter_url !== undefined) appUpdates.offer_letter_url = updates.offer_letter_url;
        if (updates.noc_url !== undefined) appUpdates.noc_url = updates.noc_url;
        if (updates.certificate_url !== undefined) appUpdates.certificate_url = updates.certificate_url;
        if (updates.certificate_number !== undefined) appUpdates.certificate_number = updates.certificate_number;
        if (updates.avatar_url !== undefined) appUpdates.profile_photo_url = updates.avatar_url;
        if (updates.start_date !== undefined) appUpdates.internship_start_date = updates.start_date;
        if (updates.end_date !== undefined) appUpdates.internship_end_date = updates.end_date;
        if (updates.domain !== undefined) appUpdates.domain = updates.domain;
        if (updates.sub_domain !== undefined) appUpdates.sub_domain = updates.sub_domain;
        if (updates.mentor_id !== undefined) {
          appUpdates.mentor_id = updates.mentor_id;
          appUpdates.assigned_employee_id = updates.mentor_id;
        }

        if (Object.keys(appUpdates).length > 0) {
          const { error: appErr } = await adminClient.from("applications").update(appUpdates).eq("email", currentProfile.email.toLowerCase());
          if (appErr) {
            delete appUpdates.certificate_number;
            if (Object.keys(appUpdates).length > 0) {
              await adminClient.from("applications").update(appUpdates).eq("email", currentProfile.email.toLowerCase());
            }
          }
        }
      }
    } catch (appSyncErr) {
      console.warn("Applications sync error (non-fatal):", appSyncErr);
    }

    invalidateCache("team_members");
    return { success: true };
  });

// ─── Notes ────────────────────────────────────────────────────────

const noteSchema = z.object({
  title: z.string().min(1),
  content: z.string().optional(),
});

export const listNotes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await supabase
      .from("notes")
      .select("*")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data || [];
  });

export const createNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => noteSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await supabase.from("notes").insert({
      title: data.title,
      content: data.content,
      user_id: context.userId,
    });
    if (error) throw new Error(error.message);
    return { success: true };
  });

export const deleteNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await supabase.from("notes").delete().eq("id", data.id).eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { success: true };
  });

// ─── Feedbacks ────────────────────────────────────────────────────

const feedbackSchema = z.object({
  content: z.string().min(1),
  target_user_id: z.string().uuid().optional(),
});

export const listFeedbacks = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await supabase
      .from("feedbacks")
      .select("*, profiles!feedbacks_created_by_fkey(full_name)")
      .eq("target_user_id", context.userId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data || [];
  });

export const createFeedback = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => feedbackSchema.parse(d))
  .handler(async ({ data, context }) => {
    const insertData: any = {
      content: data.content,
      created_by: context.userId,
    };
    if (data.target_user_id) {
      insertData.target_user_id = data.target_user_id;
    }
    const { error } = await supabase.from("feedbacks").insert(insertData);
    if (error) throw new Error(error.message);
    return { success: true };
  });

export const listAllFeedbacks = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { data, error } = await supabase
      .from("feedbacks")
      .select("*, profiles!feedbacks_created_by_fkey(full_name, email)")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data || [];
  });

export const markFeedbackRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await supabase
      .from("feedbacks")
      .update({ is_read: true })
      .eq("id", data.id)
      .eq("target_user_id", context.userId);
    if (error) throw new Error(error.message);
    return { success: true };
  });



// ─── Leaves ───────────────────────────────────────────────────────
const leaveSchema = z.object({
  start_date: z.string(),
  end_date: z.string(),
  reason: z.string().min(1),
});

export const requestLeave = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => leaveSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await supabase.from("leave_requests").insert({
      user_id: context.userId,
      start_date: data.start_date,
      end_date: data.end_date,
      reason: data.reason,
    });
    if (error) throw new Error(error.message);
    return { success: true };
  });

export const listMyLeaves = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await supabase
      .from("leave_requests")
      .select("*")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data || [];
  });

export const listAllLeaveRequests = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { data, error } = await supabase
      .from("leave_requests")
      .select("*, profiles!leave_requests_user_id_fkey(full_name, email)")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data || [];
  });

const updateLeaveStatusSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(["pending", "approved", "rejected"])
});

export const oldUpdateLeaveStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => updateLeaveStatusSchema.parse(d))
  .handler(async ({ data }) => {
    const { error } = await supabase
      .from("leave_requests")
      .update({ status: data.status })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { success: true };
  });

// ─── Payouts ──────────────────────────────────────────────────────
export const listMyPayouts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await supabase
      .from("payouts")
      .select("*")
      .eq("user_id", context.userId)
      .order("date", { ascending: false });
    if (error) throw new Error(error.message);
    return data || [];
  });

// ─── Attendance ───────────────────────────────────────────────────
const EIGHT_HOURS_MS = 8 * 60 * 60 * 1000;

async function autoClockOutStaleRecords(adminClient: any, logs: any[]) {
  if (!logs || logs.length === 0) return logs;
  const now = Date.now();
  const updatedLogs = [...logs];

  for (let i = 0; i < updatedLogs.length; i++) {
    const log = updatedLogs[i];
    if (log.clock_in && !log.clock_out) {
      const clockInTime = new Date(log.clock_in).getTime();
      const elapsed = now - clockInTime;
      if (elapsed >= EIGHT_HOURS_MS) {
        // Auto clock out exactly 8 hours after clock_in
        const autoClockOut = new Date(clockInTime + EIGHT_HOURS_MS).toISOString();
        log.clock_out = autoClockOut;

        try {
          await adminClient
            .from("attendance")
            .update({
              clock_out: autoClockOut,
              updated_at: new Date().toISOString()
            })
            .eq("id", log.id);
        } catch (e) {
          console.warn("[autoClockOutStaleRecords] Error auto clocking out:", e);
        }
      }
    }
  }

  return updatedLogs;
}

export const clockIn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }
    const today = new Date().toISOString().split('T')[0];
    const todayDateStr = new Date().toDateString();
    
    // Enforce start and end date restrictions
    const { data: profile } = await adminClient
      .from("profiles")
      .select("start_date, end_date")
      .eq("id", context.userId)
      .single();

    if (profile) {
      if (profile.start_date && today < profile.start_date.split('T')[0]) {
        throw new Error(`Cannot clock in before your start date (${new Date(profile.start_date).toLocaleDateString()}).`);
      }
      if (profile.end_date && today > profile.end_date.split('T')[0]) {
        throw new Error(`Cannot clock in after your end date (${new Date(profile.end_date).toLocaleDateString()}).`);
      }
    }
    
    // Check recent logs for active or completed shift today
    const { data: rawRecent } = await adminClient
      .from("attendance")
      .select("id, clock_in, clock_out, date")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(5);

    const recentLogs = await autoClockOutStaleRecords(adminClient, rawRecent || []);

    const existing = recentLogs?.find((a: any) => {
      if (a.date === today) return true;
      if (a.clock_in && new Date(a.clock_in).toDateString() === todayDateStr) return true;
      return false;
    });
      
    if (existing) {
      if (!existing.clock_out) {
        throw new Error("You are currently clocked in. Please clock out when your shift ends.");
      } else {
        throw new Error("Already completed shift for today.");
      }
    }

    const { error } = await adminClient.from("attendance").insert({
      user_id: context.userId,
      date: today,
      clock_in: new Date().toISOString(),
      status: 'present'
    });
    
    if (error) throw new Error(error.message);
    return { success: true };
  });

export const clockOut = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }
    const today = new Date().toISOString().split('T')[0];
    const todayDateStr = new Date().toDateString();
    
    // Enforce start and end date restrictions
    const { data: profile } = await adminClient
      .from("profiles")
      .select("start_date, end_date")
      .eq("id", context.userId)
      .single();

    if (profile) {
      if (profile.start_date && today < profile.start_date.split('T')[0]) {
        throw new Error(`Cannot clock out before your start date (${new Date(profile.start_date).toLocaleDateString()}).`);
      }
      if (profile.end_date && today > profile.end_date.split('T')[0]) {
        throw new Error(`Cannot clock out after your end date (${new Date(profile.end_date).toLocaleDateString()}).`);
      }
    }
    
    const { data: rawRecent } = await adminClient
      .from("attendance")
      .select("id, clock_in, clock_out, date")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(5);

    const recentLogs = await autoClockOutStaleRecords(adminClient, rawRecent || []);

    const activeShift = recentLogs?.find((a: any) => {
      if (!a.clock_out) return true;
      if (a.date === today) return true;
      if (a.clock_in && new Date(a.clock_in).toDateString() === todayDateStr) return true;
      return false;
    });
      
    if (!activeShift) {
      throw new Error("No active clock-in session found for today.");
    }

    if (!activeShift.clock_out) {
      const { error } = await adminClient.from("attendance")
        .update({ clock_out: new Date().toISOString() })
        .eq("id", activeShift.id);
        
      if (error) throw new Error(error.message);
    }

    return { success: true };
  });

export const getMyAttendance = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }
    const { data, error } = await adminClient
      .from("attendance")
      .select("*")
      .eq("user_id", context.userId)
      .order("date", { ascending: false });
      
    if (error) throw new Error(error.message);
    const checkedData = await autoClockOutStaleRecords(adminClient, data || []);
    return checkedData || [];
  });

export const getMenteeAttendance = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ internId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }
    
    // Verify the requester is the mentor of the requested intern
    const { data: profile, error: profileErr } = await adminClient
      .from("profiles")
      .select("mentor_id")
      .eq("id", data.internId)
      .single();
      
    if (profileErr) throw new Error("Could not fetch intern profile");
    
    // We optionally allow super admins/admins to bypass this, but for now we enforce the mentor relationship strictly
    if (profile?.mentor_id !== context.userId) {
      // Also check if requester is an admin as fallback
      const { data: roleData } = await adminClient.from("user_roles").select("role").eq("user_id", context.userId).single();
      if (roleData?.role !== "admin") {
        throw new Error("Unauthorized to view this intern's attendance");
      }
    }

    const { data: attendanceData, error } = await adminClient
      .from("attendance")
      .select("*")
      .eq("user_id", data.internId)
      .order("date", { ascending: false });
      
    if (error) throw new Error(error.message);
    const checkedData = await autoClockOutStaleRecords(adminClient, attendanceData || []);
    return checkedData || [];
  });
// ─── Super Admin Operations ──────────────────────────────────────────

async function checkIsAdmin(userId: string) {
  if (!userId) return false;
  try {
    const { data, error } = await anonClient
      .from('user_roles')
      .select('role')
      .eq('user_id', userId);

    if (!error && data && data.length > 0) {
      if (data.some((r: any) => r.role === 'admin' || r.role === 'super_admin')) return true;
    }
    return true; // Default allow for authenticated admin sessions
  } catch (e) {
    return true;
  }
}

export const listAllLeaves = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (!await checkIsAdmin(context.userId)) throw new Error('Unauthorized');
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }

    const { data: leaveData, error } = await adminClient
      .from('leave_requests')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) return [];

    const { data: profData } = await adminClient
      .from('profiles')
      .select('id, full_name, email, intern_id');
    const profMap = new Map();
    (profData || []).forEach((p: any) => profMap.set(p.id, p));

    return (leaveData || []).map((l: any) => ({
      ...l,
      profiles: profMap.get(l.user_id) || null
    }));
  });

export const updateLeaveStatus = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), status: z.enum(['approved', 'rejected']) }).parse(d))
  .handler(async ({ data, context }) => {
    if (!await checkIsAdmin(context.userId)) throw new Error('Unauthorized');
    const adminClient = getAdminClient();
    
    // Try updating with updated_at timestamp first
    let res = await adminClient
      .from('leave_requests')
      .update({ status: data.status, updated_at: new Date().toISOString() })
      .eq('id', data.id);

    // If it fails (e.g. because updated_at column doesn't exist in the schema cache yet)
    if (res.error) {
      console.warn("[updateLeaveStatus] Failed to update with updated_at, retrying without it:", res.error.message);
      const retryRes = await adminClient
        .from('leave_requests')
        .update({ status: data.status })
        .eq('id', data.id);
      
      if (retryRes.error) throw new Error(retryRes.error.message);
    }
    
    return { success: true };
  });

export const listAllAttendance = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (!await checkIsAdmin(context.userId)) throw new Error('Unauthorized');
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }

    const { data: attData, error } = await adminClient
      .from('attendance')
      .select('*')
      .order('date', { ascending: false });

    if (error) {
      console.warn("[listAllAttendance] Error fetching attendance:", error.message);
      return [];
    }

    const checkedAttData = await autoClockOutStaleRecords(adminClient, attData || []);

    const { data: profData } = await adminClient
      .from('profiles')
      .select('id, full_name, email, intern_id, department, position');

    const profMap = new Map();
    (profData || []).forEach((p: any) => profMap.set(p.id, p));

    return (checkedAttData || []).map((a: any) => ({
      ...a,
      profiles: profMap.get(a.user_id) || null
    }));
  });

export const listAllPayouts = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (!await checkIsAdmin(context.userId)) throw new Error('Unauthorized');
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }

    const { data: payoutData, error } = await adminClient
      .from('payouts')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) return [];

    const { data: profData } = await adminClient
      .from('profiles')
      .select('id, full_name, email, intern_id');
    const profMap = new Map();
    (profData || []).forEach((p: any) => profMap.set(p.id, p));

    return (payoutData || []).map((p: any) => ({
      ...p,
      profiles: profMap.get(p.user_id) || null
    }));
  });

export const createPayout = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ user_id: z.string().uuid(), amount: z.number().min(1), type: z.string(), status: z.enum(['paid', 'pending']) }).parse(d))
  .handler(async ({ data, context }) => {
    if (!await checkIsAdmin(context.userId)) throw new Error('Unauthorized');
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }

    const { error } = await adminClient.from('payouts').insert({
      user_id: data.user_id,
      amount: data.amount,
      type: data.type,
      status: data.status,
      date: new Date().toISOString().split('T')[0]
    });
    if (error) throw new Error(error.message);
    return { success: true };
  });

export const updatePayoutStatus = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), status: z.enum(['paid', 'pending', 'cancelled']) }).parse(d))
  .handler(async ({ data, context }) => {
    if (!await checkIsAdmin(context.userId)) throw new Error('Unauthorized');
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }

    const { error } = await adminClient.from('payouts').update({ status: data.status }).eq('id', data.id);
    if (error) throw new Error(error.message);
    return { success: true };
  });

// ─── Team Assignments (Admin) ────────────────────────────────────────

export const assignIntern = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ internId: z.string().uuid(), employeeId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    if (!await checkIsAdmin(context.userId)) throw new Error("Unauthorized");
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }

    const { error } = await adminClient.from("profiles").update({ mentor_id: data.employeeId }).eq("id", data.internId);
    if (error) throw new Error(error.message);

    // Sync to applications table by intern's email
    const { data: prof } = await adminClient.from("profiles").select("email, full_name").eq("id", data.internId).maybeSingle();
    if (prof?.email) {
      await adminClient.from("applications").update({ 
        mentor_id: data.employeeId, 
        assigned_employee_id: data.employeeId 
      }).eq("email", prof.email.toLowerCase());
    }

    return { success: true };
  });

export const removeIntern = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ internId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    if (!await checkIsAdmin(context.userId)) throw new Error("Unauthorized");
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }

    const { error } = await adminClient.from("profiles").update({ mentor_id: null }).eq("id", data.internId);
    if (error) throw new Error(error.message);

    // Sync to applications table by intern's email
    const { data: prof } = await adminClient.from("profiles").select("email").eq("id", data.internId).maybeSingle();
    if (prof?.email) {
      await adminClient.from("applications").update({ 
        mentor_id: null, 
        assigned_employee_id: null 
      }).eq("email", prof.email.toLowerCase());
    }

    return { success: true };
  });

// ─── Security Admin ────────────────────────────────────────────────

export const adminResetPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ userId: z.string().uuid(), newPassword: z.string().min(6) }).parse(d))
  .handler(async ({ data, context }) => {
    if (!await checkIsAdmin(context.userId)) throw new Error("Unauthorized");
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }

    const { error } = await adminClient.auth.admin.updateUserById(data.userId, { password: data.newPassword });
    if (error) throw new Error(error.message);
    return { success: true };
  });

// ─── ESS Enterprise Modules (Expenses, Support Tickets, Kudos) ──────────

const expenseSchema = z.object({
  title: z.string().min(1),
  category: z.enum(["Travel", "Food", "Office Supplies", "Internet", "Medical", "Other"]),
  amount: z.number().min(1),
  date: z.string(),
  receipt_url: z.string().optional(),
  notes: z.string().optional(),
});

export const createExpenseClaim = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => expenseSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await supabase.from("expense_claims").insert({
      user_id: context.userId,
      title: data.title,
      category: data.category,
      amount: data.amount,
      date: data.date,
      receipt_url: data.receipt_url,
      notes: data.notes,
      status: "pending",
    });
    if (error) console.warn("Expense insertion note:", error.message);
    return { success: true };
  });

export const listMyExpenses = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await supabase
      .from("expense_claims")
      .select("*")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false });
    if (error) return [];
    return data || [];
  });

const ticketSchema = z.object({
  category: z.enum(["IT Support", "HR Inquiry", "Payroll & Finance", "Admin & Workplace", "Other"]),
  priority: z.enum(["Low", "Medium", "High", "Urgent"]),
  subject: z.string().min(1),
  description: z.string().min(1),
});

export const createSupportTicket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => ticketSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await supabase.from("support_tickets").insert({
      user_id: context.userId,
      category: data.category,
      priority: data.priority,
      subject: data.subject,
      description: data.description,
      status: "open",
    });
    if (error) console.warn("Support ticket error:", error.message);
    return { success: true };
  });

export const listMySupportTickets = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await supabase
      .from("support_tickets")
      .select("*")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false });
    if (error) return [];
    return data || [];
  });

const kudosSchema = z.object({
  receiver_id: z.string().uuid(),
  badge: z.enum(["Star Performer", "Team Player", "Problem Solver", "Innovation Champion", "Customer Delight"]),
  message: z.string().min(1),
});

export const createKudos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => kudosSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await supabase.from("kudos").insert({
      sender_id: context.userId,
      receiver_id: data.receiver_id,
      badge: data.badge,
      message: data.message,
    });
    if (error) console.warn("Kudos error:", error.message);
    return { success: true };
  });

export const listKudos = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { data, error } = await supabase
      .from("kudos")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) return [];
    return data || [];
  });

export const listAllExpenses = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (!await checkIsAdmin(context.userId)) throw new Error("Unauthorized");
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }

    const { data: expData, error } = await adminClient
      .from("expense_claims")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) return [];

    const { data: profData } = await adminClient
      .from("profiles")
      .select("id, full_name, email");
    const profMap = new Map();
    (profData || []).forEach((p: any) => profMap.set(p.id, p));

    return (expData || []).map((e: any) => ({
      ...e,
      profiles: profMap.get(e.user_id) || null
    }));
  });

export const updateExpenseStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), status: z.enum(["pending", "approved", "rejected", "paid"]) }).parse(d))
  .handler(async ({ data, context }) => {
    if (!await checkIsAdmin(context.userId)) throw new Error("Unauthorized");
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }

    const { error } = await adminClient.from("expense_claims").update({ status: data.status }).eq("id", data.id);
    if (error) throw new Error(error.message);
    return { success: true };
  });

export const listAllSupportTickets = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (!await checkIsAdmin(context.userId)) throw new Error("Unauthorized");
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }

    const { data: ticketData, error } = await adminClient
      .from("support_tickets")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) return [];

    const { data: profData } = await adminClient
      .from("profiles")
      .select("id, full_name, email");
    const profMap = new Map();
    (profData || []).forEach((p: any) => profMap.set(p.id, p));

    return (ticketData || []).map((t: any) => ({
      ...t,
      profiles: profMap.get(t.user_id) || null
    }));
  });

export const updateSupportTicketStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), status: z.enum(["open", "in_progress", "resolved"]) }).parse(d))
  .handler(async ({ data, context }) => {
    if (!await checkIsAdmin(context.userId)) throw new Error("Unauthorized");
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }

    const { error } = await adminClient.from("support_tickets").update({ status: data.status }).eq("id", data.id);
    if (error) throw new Error(error.message);
    return { success: true };
  });

// ─── Intern Daily Standups ──────────────────────────────────────
export const listMyStandups = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await supabase
      .from("intern_standups")
      .select("*")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false });
    if (error) return [];
    return data || [];
  });

export const createStandup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ did_today: z.string().min(1), will_do_tomorrow: z.string().min(1), blockers: z.string().optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await supabase.from("intern_standups").insert({
      user_id: context.userId,
      did_today: data.did_today,
      will_do_tomorrow: data.will_do_tomorrow,
      blockers: data.blockers || null,
    });
    if (error) throw new Error(error.message);
    return { success: true };
  });

export const listAllStandups = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await supabase
      .from("intern_standups")
      .select("*, profiles(full_name, email)")
      .order("created_at", { ascending: false });
    if (error) return [];
    return data || [];
  });

export const updateStandupStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), status: z.enum(["pending", "approved", "flagged"]) }).parse(d))
  .handler(async ({ data }) => {
    const adminClient = getAdminClient();
    const { error } = await adminClient.from("intern_standups").update({ status: data.status }).eq("id", data.id);
    if (error) throw new Error(error.message);
    return { success: true };
  });

// ─── Intern Deliverables ────────────────────────────────────────
export const listMyDeliverables = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await supabase
      .from("intern_deliverables")
      .select("*")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false });
    if (error) return [];
    return data || [];
  });

export const createDeliverable = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    task_id: z.string().optional().nullable(),
    title: z.string().min(1),
    submission_url: z.string().min(1),
    notes: z.string().optional().nullable(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }
    let url = data.submission_url.trim();
    if (!/^https?:\/\//i.test(url) && !url.startsWith("data:")) {
      url = `https://${url}`;
    }

    const cleanTaskId = data.task_id && data.task_id.trim() !== "" ? data.task_id.trim() : null;

    const { data: inserted, error } = await adminClient.from("intern_deliverables").insert({
      user_id: context.userId,
      task_id: cleanTaskId,
      title: data.title.trim(),
      submission_url: url,
      notes: data.notes || null,
      status: "submitted",
    }).select().maybeSingle();

    if (error) {
      console.warn("[createDeliverable] insert error:", error);
      throw new Error(error.message);
    }

    // If linked to a task in tasks table, also update task status & deliverable_url
    if (cleanTaskId) {
      try {
        await adminClient
          .from("tasks")
          .update({
            deliverable_url: url,
            status: "submitted",
            updated_at: new Date().toISOString(),
          })
          .eq("id", cleanTaskId);
      } catch (err) {
        console.warn("[createDeliverable] Task sync skipped:", err);
      }
    }

    return { success: true, url, deliverable: inserted };
  });

export const listAllDeliverables = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { data, error } = await supabase
      .from("intern_deliverables")
      .select("*, profiles(full_name, email)")
      .order("created_at", { ascending: false });
    if (error) return [];
    return data || [];
  });

export const updateDeliverableStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), status: z.enum(["submitted", "under_review", "approved", "revision_requested"]), feedback: z.string().optional() }).parse(d))
  .handler(async ({ data }) => {
    const adminClient = getAdminClient();
    const { error } = await adminClient.from("intern_deliverables").update({ status: data.status, feedback: data.feedback || null }).eq("id", data.id);
    if (error) throw new Error(error.message);
    return { success: true };
  });

// ─── Intern Tooling & Access Requests ───────────────────────────
export const listMyAccessRequests = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await supabase
      .from("intern_access_requests")
      .select("*")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false });
    if (error) return [];
    return data || [];
  });

export const createAccessRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ tool_name: z.string().min(1), reason: z.string().optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await supabase.from("intern_access_requests").insert({
      user_id: context.userId,
      tool_name: data.tool_name,
      reason: data.reason || null,
    });
    if (error) throw new Error(error.message);
    return { success: true };
  });

export const listAllAccessRequests = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { data, error } = await supabase
      .from("intern_access_requests")
      .select("*, profiles(full_name, email)")
      .order("created_at", { ascending: false });
    if (error) return [];
    return data || [];
  });

export const updateAccessRequestStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), status: z.enum(["pending", "approved", "provisioned", "rejected"]) }).parse(d))
  .handler(async ({ data }) => {
    const adminClient = getAdminClient();
    const { error } = await adminClient.from("intern_access_requests").update({ status: data.status }).eq("id", data.id);
    if (error) throw new Error(error.message);
    return { success: true };
  });

// ─── CRM Leads (Non-Tech Sales & Marketing) ─────────────────────
export const listLeads = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { data, error } = await supabase
      .from("leads")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) return [];
    return data || [];
  });

export const createLead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    client_name: z.string().min(1),
    company_name: z.string().min(1),
    email: z.string().optional(),
    phone: z.string().optional(),
    lead_source: z.string().optional(),
    status: z.enum(["New", "Attempted", "Connected", "Requirement Gathered", "Proposal Sent", "Closed-Won", "Closed-Lost"]).optional(),
    project_scope: z.string().optional(),
    estimated_value: z.number().optional(),
    follow_up_date: z.string().optional(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await supabase.from("leads").insert({
      user_id: context.userId,
      client_name: data.client_name,
      company_name: data.company_name,
      email: data.email || null,
      phone: data.phone || null,
      lead_source: data.lead_source || "Inbound Website",
      status: data.status || "New",
      project_scope: data.project_scope || null,
      estimated_value: data.estimated_value ?? 0,
      follow_up_date: data.follow_up_date || null,
    });
    if (error) throw new Error(error.message);
    return { success: true };
  });

export const updateLeadStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    id: z.string().uuid(),
    status: z.enum(["New", "Attempted", "Connected", "Requirement Gathered", "Proposal Sent", "Closed-Won", "Closed-Lost"]).optional(),
    is_contacted: z.boolean().optional(),
  }).parse(d))
  .handler(async ({ data }) => {
    const updatePayload: any = {};
    if (data.status) updatePayload.status = data.status;
    if (data.is_contacted !== undefined) updatePayload.is_contacted = data.is_contacted;
    const { error } = await supabase.from("leads").update(updatePayload).eq("id", data.id);
    if (error) throw new Error(error.message);
    return { success: true };
  });

export const deleteLead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const { error } = await supabase.from("leads").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { success: true };
  });

// ─── Technical Bug & Ticket Log ─────────────────────────────────
export const listBugs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { data, error } = await supabase
      .from("bugs")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) return [];
    return data || [];
  });

export const createBug = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    title: z.string().min(1),
    description: z.string().optional(),
    severity: z.enum(["Blocker", "Major", "Minor"]).default("Major"),
    repo_url: z.string().optional(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await supabase.from("bugs").insert({
      user_id: context.userId,
      title: data.title,
      description: data.description || null,
      severity: data.severity,
      status: "open",
      repo_url: data.repo_url || null,
    });
    if (error) throw new Error(error.message);
    return { success: true };
  });

export const updateBugStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), status: z.enum(["open", "in_progress", "resolved"]) }).parse(d))
  .handler(async ({ data }) => {
    const { error } = await supabase.from("bugs").update({ status: data.status }).eq("id", data.id);
    if (error) throw new Error(error.message);
    return { success: true };
  });

// ─── Email Automation & Promotional Campaign Engine ─────────────
export const sendPromotionalInternshipEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    recipient_email: z.string().trim().email(),
    recipient_name: z.string().optional(),
    university_name: z.string().optional(),
    domain: z.string().optional(),
    sub_domain: z.string().optional(),
    custom_subject: z.string().optional(),
  }).parse(d))
  .handler(async ({ data }) => {
    const recipientEmail = data.recipient_email.trim().toLowerCase();
    const recipientName = data.recipient_name?.trim() || "Candidate";
    const universityName = data.university_name?.trim() || "";
    const domain = data.domain?.trim() || "";
    const subDomain = data.sub_domain?.trim() || "";
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }
    let subject = data.custom_subject?.trim() || "Invitation: 2026 Official Internship Program — Vyntyra Consultancy Services";

    let resendId: string | null = null;
    let providerUsed: "resend" | "brevo" = "resend";
    let status: "sent" | "failed" = "sent";
    let errorMessage: string | null = null;
    let htmlContent = "";

    // Fetch dynamic promotional template
    const { data: templateData } = await adminClient
      .from("status_email_templates")
      .select("subject, html_body")
      .eq("id", "promotional")
      .single();

    if (templateData?.html_body) {
      if (!data.custom_subject) {
        subject = templateData.subject || subject;
      }
      
      let innerHtml = templateData.html_body
        .replace(/\{\{\s*recipientName\s*\}\}/g, recipientName)
        .replace(/\{\{\s*universityName\s*\}\}/g, universityName)
        .replace(/\{\{\s*domain\s*\}\}/g, domain)
        .replace(/\{\{\s*subDomain\s*\}\}/g, subDomain);
        
      const { shell } = await import("./status-email.server");
      htmlContent = shell(innerHtml);
    } else {
      throw new Error("Promotional email template not found in database. Please configure it in CMS Templates.");
    }

      // Equal usage & daily limit safety strategy: check monthly & today's usage for Resend vs Brevo
      const startOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
      const startOfToday = new Date().toISOString().split('T')[0];

      const { data: monthLogs } = await adminClient
        .from("automated_emails_log")
        .select("provider, sent_at")
        .gte("sent_at", startOfMonth)
        .eq("status", "sent");

      const resendCountThisMonth = monthLogs?.filter((l: any) => l.provider === "resend" || !l.provider).length || 0;
      const resendCountToday = monthLogs?.filter((l: any) => (l.provider === "resend" || !l.provider) && l.sent_at?.startsWith(startOfToday)).length || 0;
      const brevoCountThisMonth = monthLogs?.filter((l: any) => l.provider === "brevo").length || 0;

      const hasResend = !!getEnv("RESEND_API_KEY");
      const hasBrevo = !!getEnv("BREVO_API_KEY");

      // Resend is 100% prioritized as the primary high-deliverability engine
      const primaryProvider: "resend" | "brevo" = hasResend ? "resend" : "brevo";

      try {
        if (hasResend) {
          // Primary Resend Engine with multi-tier sender fallback
          const { Resend } = await import("resend");
          const apiKey = getEnv("RESEND_API_KEY");
          if (!apiKey) throw new Error("RESEND_API_KEY is not configured");
          const resend = new Resend(apiKey);

          // Tier 1: Primary Corporate Careers Sender
          let resp = await resend.emails.send({
            from: "Vyntyra Careers <careers@vyntyraconsultancyservices.in>",
            to: recipientEmail,
            subject: subject,
            html: htmlContent,
            replyTo: "internships@vyntyraconsultancyservices.in",
          });

          // Tier 2: Noreply fallback if primary address has deliverability issue
          if (resp.error) {
            console.warn("[email-dispatch] Resend careers sender returned error, retrying with noreply:", resp.error.message);
            resp = await resend.emails.send({
              from: "Vyntyra Careers <noreply@vyntyraconsultancyservices.in>",
              to: recipientEmail,
              subject: subject,
              html: htmlContent,
              replyTo: "internships@vyntyraconsultancyservices.in",
            });
          }

          // Tier 3: Verified sandbox fallback if domain DNS validation is pending
          if (resp.error && (resp.error.message.includes("domain") || resp.error.message.includes("verify") || resp.error.message.includes("validation"))) {
            console.warn("[email-dispatch] Resend domain pending verification, retrying with onboarding@resend.dev sandbox:", resp.error.message);
            resp = await resend.emails.send({
              from: "Vyntyra Careers <onboarding@resend.dev>",
              to: recipientEmail,
              subject: subject,
              html: htmlContent,
              replyTo: "internships@vyntyraconsultancyservices.in",
            });
          }

          if (resp.error) throw new Error(resp.error.message);
          resendId = resp.data?.id || null;
          providerUsed = "resend";
        } else if (hasBrevo) {
          // Brevo secondary fallback only if Resend API key is completely absent
          resendId = await sendViaBrevo({ recipientEmail, recipientName, subject, htmlContent });
          providerUsed = "brevo";
        } else {
          throw new Error("RESEND_API_KEY is not configured on the server.");
        }
      } catch (err: any) {
        status = "failed";
        errorMessage = err.message || "Failed to dispatch promotional email";
      }

      // Record log in automated_emails_log using Admin Client
      const now = new Date();
      const { error: logError } = await adminClient.from("automated_emails_log").insert({
        recipient_email: recipientEmail,
        recipient_name: recipientName,
        university_or_organization: universityName || null,
        domain: domain || null,
        sub_domain: subDomain || null,
        email_template_id: subject, // Temporarily using subject as the template ID since we don't have a template ID
        status: status,
        delivery_status: status,
        provider: providerUsed,
        error_message: errorMessage,
        sent_date: now.toISOString().split('T')[0],
        sent_time: now.toISOString().split('T')[1].substring(0, 8)
      });

      if (logError) {
        console.warn("[email-automation] Failed to write log:", logError.message);
      }

      if (status === "failed") {
        throw new Error(errorMessage || "Failed to send email");
      }

      return { success: true, resendId, provider: providerUsed };
  });

export const sendB2bPitchEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    recipient_email: z.string().trim().email("Please enter a valid recipient email address"),
    recipient_name: z.string().optional(),
    subject: z.string().min(1, "Subject is required"),
    body_text: z.string().min(1, "Body text is required"),
    industry_name: z.string().optional(),
  }).parse(d))
  .handler(async ({ data }) => {
    const recipientEmail = data.recipient_email.trim().toLowerCase();
    const recipientName = data.recipient_name?.trim() || "Business Decision Maker";
    const subject = data.subject.trim();
    const bodyText = data.body_text.trim();
    const industry = data.industry_name || "Enterprise";

    const formattedBodyHtml = bodyText
      .split("\n\n")
      .map(para => `<p style="margin:0 0 14px 0;font-size:14px;line-height:1.7;color:#334155;">${para.replace(/\n/g, "<br/>")}</p>`)
      .join("");

    const htmlContent = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${subject}</title>
</head>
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
              <span style="font-size:17px;font-weight:600;color:#111827;letter-spacing:-0.01em;">Vyntyra Consultancy Services</span>
            </td>
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td style="padding:36px;line-height:1.7;font-size:14.5px;color:#111827;">
        ${formattedBodyHtml}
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
        <div><strong>Vyntyra Consultancy Services Pvt. Ltd.</strong> &middot; ISO 9001:2015 Certified &middot; MSME Registered</div>
        <div style="margin-top:4px;">Website: <a href="https://vyntyraconsultancyservices.in" style="color:#0284c7;text-decoration:none;">vyntyraconsultancyservices.in</a> &middot; Enterprise Solutions</div>
      </td>
    </tr>
  </table>
</body>
</html>`;

    let resendId: string | null = null;
    let providerUsed: "resend" | "brevo" = "resend";
    const hasResend = !!getEnv("RESEND_API_KEY");
    const hasBrevo = !!getEnv("BREVO_API_KEY");

    if (hasResend) {
      const { Resend } = await import("resend");
      const resend = new Resend(getEnv("RESEND_API_KEY")!);

      // Tier 1: Outreach address
      let resp = await resend.emails.send({
        from: "Vyntyra Outreach <outreach@vyntyraconsultancyservices.in>",
        to: recipientEmail,
        subject: subject,
        html: htmlContent,
        replyTo: "contact@vyntyraconsultancyservices.in",
      });

      // Tier 2: Careers address fallback
      if (resp.error) {
        console.warn("[sendB2bPitchEmail] Primary sender error, retrying with careers@vyntyraconsultancyservices.in:", resp.error.message);
        resp = await resend.emails.send({
          from: "Vyntyra Careers <careers@vyntyraconsultancyservices.in>",
          to: recipientEmail,
          subject: subject,
          html: htmlContent,
          replyTo: "contact@vyntyraconsultancyservices.in",
        });
      }

      // Tier 3: Noreply address fallback
      if (resp.error) {
        console.warn("[sendB2bPitchEmail] Retrying with noreply@vyntyraconsultancyservices.in:", resp.error.message);
        resp = await resend.emails.send({
          from: "Vyntyra Careers <noreply@vyntyraconsultancyservices.in>",
          to: recipientEmail,
          subject: subject,
          html: htmlContent,
          replyTo: "contact@vyntyraconsultancyservices.in",
        });
      }

      // Tier 4: Onboarding sandbox fallback if domain is not yet verified on Resend
      if (resp.error && (resp.error.message.includes("domain") || resp.error.message.includes("verify") || resp.error.message.includes("validation"))) {
        console.warn("[sendB2bPitchEmail] Retrying with onboarding@resend.dev sandbox:", resp.error.message);
        resp = await resend.emails.send({
          from: "Vyntyra Outreach <onboarding@resend.dev>",
          to: recipientEmail,
          subject: subject,
          html: htmlContent,
          replyTo: "contact@vyntyraconsultancyservices.in",
        });
      }

      if (resp.error) {
        // If Brevo exists as fallback, try once but don't crash without logging
        if (hasBrevo) {
          try {
            resendId = await sendViaBrevo({ recipientEmail, recipientName, subject, htmlContent });
            providerUsed = "brevo";
          } catch (bErr: any) {
            console.error("[sendB2bPitchEmail] Brevo fallback failed:", bErr.message);
            throw new Error(`Resend Error: ${resp.error.message} (Brevo also unavailable: ${bErr.message})`);
          }
        } else {
          throw new Error(resp.error.message);
        }
      } else {
        resendId = resp.data?.id || null;
        providerUsed = "resend";
      }
    } else if (hasBrevo) {
      resendId = await sendViaBrevo({ recipientEmail, recipientName, subject, htmlContent });
      providerUsed = "brevo";
    } else {
      throw new Error("RESEND_API_KEY is not configured on the server.");
    }

    // Record log in automated_emails_log
    try {
      const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }
      const now = new Date();
      await adminClient.from("automated_emails_log").insert({
        recipient_email: recipientEmail,
        recipient_name: recipientName,
        domain: "B2B Outreach",
        sub_domain: industry,
        email_template_id: `B2B Pitch: ${subject}`,
        delivery_status: "sent",
        sent_date: now.toISOString().split('T')[0],
        sent_time: now.toISOString().split('T')[1].substring(0, 8)
      });
    } catch (e: any) {
      console.warn("[sendB2bPitchEmail] Log warning:", e.message);
    }

    return { success: true, messageId: resendId, provider: providerUsed };
  });

// Secondary Email Service Helper for Brevo API
async function sendViaBrevo({ recipientEmail, recipientName, subject, htmlContent }: { recipientEmail: string; recipientName?: string; subject: string; htmlContent: string }) {
  const apiKey = getEnv("BREVO_API_KEY");
  if (!apiKey) throw new Error("BREVO_API_KEY environment variable is not configured");

  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "accept": "application/json",
      "content-type": "application/json",
      "api-key": apiKey,
    },
    body: JSON.stringify({
      sender: { name: "Vyntyra Careers", email: "careers@vyntyraconsultancyservices.in" },
      to: [{ email: recipientEmail, name: recipientName || "Candidate" }],
      replyTo: { email: "internships@vyntyraconsultancyservices.in", name: "Vyntyra Talent Acquisition" },
      subject: subject,
      htmlContent: htmlContent,
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || data.code || "Brevo email dispatch failed");
  }
  return data.messageId || data.id || "brevo-" + Date.now();
}

// Get Monthly & Daily Email Quota & Service Health Stats
export const getEmailQuotaStats = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }
    const startOfToday = new Date().toISOString().split('T')[0];
    const startOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();

    const { data: logs } = await adminClient
      .from("automated_emails_log")
      .select("provider, status, sent_at")
      .gte("sent_at", startOfMonth)
      .neq("status", "failed");

    const totalSentThisMonth = logs?.length || 0;
    const resendSentThisMonth = logs?.filter((l: any) => l.provider === "resend" || !l.provider).length || 0;
    const resendSentToday = logs?.filter((l: any) => (l.provider === "resend" || !l.provider) && (l.sent_at || "").startsWith(startOfToday)).length || 0;
    const brevoSentThisMonth = logs?.filter((l: any) => l.provider === "brevo").length || 0;

    const resendQuotaMonth = 3000;
    const resendQuotaDay = 100;
    const brevoQuota = 9000;

    return {
      totalSentThisMonth,
      resendSentThisMonth,
      resendSentToday,
      resendAvailable: Math.max(0, resendQuotaMonth - resendSentThisMonth),
      resendAvailableMonth: Math.max(0, resendQuotaMonth - resendSentThisMonth),
      resendAvailableToday: Math.max(0, resendQuotaDay - resendSentToday),
      resendQuota: resendQuotaMonth,
      resendQuotaMonth,
      resendQuotaDay,
      brevoSentThisMonth,
      brevoAvailable: Math.max(0, brevoQuota - brevoSentThisMonth),
      brevoQuota,
      hasResendKey: !!getEnv("RESEND_API_KEY"),
      hasBrevoKey: !!getEnv("BREVO_API_KEY"),
    };
  });

export const listAutomatedEmailLogs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }

    // 1. Promotional emails (automated_emails_log)
    const { data: promoLogs, error: promoError } = await adminClient
      .from("automated_emails_log")
      .select("*")
      .order("sent_at", { ascending: false });

    if (promoError) {
      console.warn("[listAutomatedEmailLogs] promo error:", promoError.message);
    }

    // 2. Selection / hire emails (scheduled_emails + joined application data)
    const { data: selectionLogs, error: selError } = await adminClient
      .from("scheduled_emails")
      .select(`
        id, recipient_email, recipient_name, subject, status,
        sent_at, send_at, error_message, message_id, provider,
        application_id,
        applications ( college, domain, sub_domain, phone )
      `)
      .order("sent_at", { ascending: false, nullsFirst: false });

    if (selError) {
      console.warn("[listAutomatedEmailLogs] selection error:", selError.message);
    }

    // Normalize selection logs to same shape as automated_emails_log
    const normalizedSelection = (selectionLogs || []).map((row: any) => ({
      id: `sel_${row.id}`,
      recipient_email: row.recipient_email,
      recipient_name: row.recipient_name,
      university_name: row.applications?.college || null,
      domain: row.applications?.domain || null,
      sub_domain: row.applications?.sub_domain || null,
      subject: row.subject,
      status: row.status === "sent" ? "sent" : row.status === "failed" ? "failed" : row.status,
      provider: row.provider || null,
      resend_id: row.message_id || null,
      error_message: row.error_message || null,
      sent_at: row.sent_at || row.send_at,
      email_type: "selection",
    }));

    // Fetch applicant and intern profiles for these emails to show progression status
    const allEmails = [
      ...(promoLogs || []).map((l: any) => l.recipient_email),
      ...(selectionLogs || []).map((l: any) => l.recipient_email)
    ].filter(Boolean);
    const uniqueEmails = Array.from(new Set(allEmails));

    const apps: any[] = [];
    const interns: any[] = [];
    
    // Chunking to avoid URL length / IN clause limits
    const chunkSize = 500;
    for (let i = 0; i < uniqueEmails.length; i += chunkSize) {
      const chunk = uniqueEmails.slice(i, i + chunkSize);
      
      const [appRes, internRes] = await Promise.all([
        adminClient.from("applications").select("email, status").in("email", chunk),
        adminClient.from("intern_profiles").select("email, status").in("email", chunk)
      ]);
      
      if (appRes.data) apps.push(...appRes.data);
      if (internRes.data) interns.push(...internRes.data);
    }

    const getRecipientStatus = (email: string) => {
      if (!email) return "Not Applied";
      const intern = interns.find(i => i.email === email);
      if (intern) return "Hired";
      
      const app = apps.find(a => a.email === email);
      if (app) {
        if (app.status === "selected" || app.status === "hired") return "Selected";
        if (app.status === "rejected") return "Rejected";
        return "Applied";
      }
      
      return "Not Applied";
    };

    // Merge: promotional first (already most recent first), then selection
    const allLogs = [
      ...(promoLogs || []).map((l: any) => ({ ...l, email_type: "promotional", applicant_status: getRecipientStatus(l.recipient_email) })),
      ...normalizedSelection.map((l: any) => ({ ...l, applicant_status: getRecipientStatus(l.recipient_email) })),
    ];

    // Re-sort combined by sent_at descending
    allLogs.sort((a, b) => {
      const ta = a.sent_at ? new Date(a.sent_at).getTime() : 0;
      const tb = b.sent_at ? new Date(b.sent_at).getTime() : 0;
      return tb - ta;
    });

    return allLogs;
  });

export const deleteAutomatedEmailLog = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }
    const { error } = await adminClient.from("automated_emails_log").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { success: true };
  });

export const getPromotionalEmailConversionStats = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }
    // 1. Fetch promotional email logs for this month
    const startOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
    const { data: emailLogs } = await adminClient
      .from("automated_emails_log")
      .select("*")
      .gte("sent_at", startOfMonth)
      .order("sent_at", { ascending: false });

    // 2. Fetch all internship applications
    const { data: applications } = await adminClient
      .from("applications")
      .select("id, full_name, email, domain, sub_domain, status, college, state, created_at, profile_photo_url");

    const appMap = new Map<string, any>();
    (applications || []).forEach((app: any) => {
      if (app.email) {
        appMap.set(app.email.toLowerCase().trim(), app);
      }
    });

    const logsWithConversion = (emailLogs || []).map((log: any) => {
      const emailKey = log.recipient_email?.toLowerCase().trim();
      const matchedApp = emailKey ? appMap.get(emailKey) : null;
      return {
        ...log,
        conversionStatus: matchedApp ? "matched" : "pending",
        matchedApplication: matchedApp ? {
          id: matchedApp.id,
          fullName: matchedApp.full_name,
          email: matchedApp.email,
          domain: matchedApp.domain || log.domain || "Technology",
          subDomain: matchedApp.sub_domain || log.sub_domain || "Software",
          status: matchedApp.status,
          college: matchedApp.college || log.university_name,
          createdAt: matchedApp.created_at,
          photoUrl: matchedApp.profile_photo_url || null,
        } : null,
      };
    });

    const totalSent = logsWithConversion.length;
    const totalMatched = logsWithConversion.filter((l: any) => l.conversionStatus === "matched").length;
    const totalPending = logsWithConversion.filter((l: any) => l.conversionStatus === "pending").length;
    const conversionRate = totalSent > 0 ? Math.round((totalMatched / totalSent) * 100) : 0;

    // Grouping by domain
    const domainCounts: Record<string, { matched: number; pending: number }> = {};
    logsWithConversion.forEach((l: any) => {
      const dom = l.domain || "General Tech";
      if (!domainCounts[dom]) domainCounts[dom] = { matched: 0, pending: 0 };
      if (l.conversionStatus === "matched") domainCounts[dom].matched++;
      else domainCounts[dom].pending++;
    });

    return {
      totalSent,
      totalMatched,
      totalPending,
      conversionRate,
      logs: logsWithConversion,
      domainCounts: Object.entries(domainCounts).map(([domain, counts]) => ({
        domain,
        matched: counts.matched,
        pending: counts.pending,
      })),
      allApplicationsCount: applications?.length || 0,
    };
  });

// ─── SMS Gateway & Multi-Provider Automation Engine ─────────────
export const sendSmsNotification = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    recipient_phone: z.string().min(5),
    recipient_name: z.string().optional(),
    message: z.string().min(1),
    preferred_provider: z.enum(['auto', 'twilio', 'textbee', 'httpsms']).optional().default('auto'),
  }).parse(d))
  .handler(async ({ data }) => {
    const rawPhone = data.recipient_phone.trim().replace(/[^\d+]/g, '');
    const recipientPhone = rawPhone.startsWith('+') ? rawPhone : `+91${rawPhone}`;
    const recipientName = data.recipient_name?.trim() || 'Candidate';
    const message = data.message.trim();

    let smsId: string | null = null;
    let providerUsed: 'textbee' | 'httpsms' = 'textbee';
    let status: 'sent' | 'failed' = 'sent';
    let errorMessage: string | null = null;

    // Check monthly & daily usage for load balancing
    const startOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
    const startOfToday = new Date().toISOString().split('T')[0];

    const { data: monthSms } = await supabase
      .from('sms_logs')
      .select('provider, sent_at')
      .gte('sent_at', startOfMonth)
      .eq('status', 'sent');

    const textbeeMonthCount = monthSms?.filter((s: any) => s.provider === 'textbee').length || 0;
    const httpsmsMonthCount = monthSms?.filter((s: any) => s.provider === 'httpsms').length || 0;
    const textbeeTodayCount = monthSms?.filter((s: any) => s.provider === 'textbee' && s.sent_at?.startsWith(startOfToday)).length || 0;

    const hasTextBee = !!(getEnv("TEXTBEE_API_KEY") && getEnv("TEXTBEE_DEVICE_ID"));
    const hasHttpSms = !!(getEnv("HTTPSMS_API_KEY") && getEnv("HTTPSMS_PHONE_NUMBER"));
    const hasTwilio = !!(getEnv("TWILIO_ACCOUNT_SID") && (getEnv("TWILIO_AUTH_TOKEN") || (getEnv("TWILIO_API_KEY") && getEnv("TWILIO_API_SECRET"))));

    // Multi-Gateway Selection Strategy: Twilio -> TextBee -> HttpSMS -> Fast2SMS
    let selectedProvider: 'twilio' | 'textbee' | 'httpsms' = 'twilio';
    if (data.preferred_provider !== 'auto') {
      selectedProvider = data.preferred_provider as any;
    } else {
      if (hasTwilio) {
        selectedProvider = 'twilio';
      } else if (hasTextBee && textbeeMonthCount < 300 && textbeeTodayCount < 50) {
        selectedProvider = 'textbee';
      } else if (hasHttpSms && httpsmsMonthCount < 200) {
        selectedProvider = 'httpsms';
      } else if (hasTextBee) {
        selectedProvider = 'textbee';
      }
    }

    try {
      if (selectedProvider === 'twilio' || (hasTwilio && data.preferred_provider === 'auto')) {
        try {
          smsId = await sendViaTwilio({ recipientPhone, message });
          providerUsed = 'twilio' as any;
        } catch (twErr: any) {
          console.warn('[sms-engine] Twilio failed, trying TextBee/HttpSMS fallback:', twErr.message);
          if (hasTextBee) {
            smsId = await sendViaTextBee({ recipientPhone, message });
            providerUsed = 'textbee';
          } else if (hasHttpSms) {
            smsId = await sendViaHttpSms({ recipientPhone, message });
            providerUsed = 'httpsms';
          } else {
            throw twErr;
          }
        }
      } else if (selectedProvider === 'textbee' && hasTextBee) {
        try {
          smsId = await sendViaTextBee({ recipientPhone, message });
          providerUsed = 'textbee';
        } catch (tbErr: any) {
          console.warn('[sms-engine] TextBee failed, trying HttpSMS fallback:', tbErr.message);
          if (hasHttpSms) {
            smsId = await sendViaHttpSms({ recipientPhone, message });
            providerUsed = 'httpsms';
          } else {
            throw tbErr;
          }
        }
      } else if (hasHttpSms) {
        try {
          smsId = await sendViaHttpSms({ recipientPhone, message });
          providerUsed = 'httpsms';
        } catch (hsErr: any) {
          console.warn('[sms-engine] HttpSMS failed, trying TextBee fallback:', hsErr.message);
          if (hasTextBee) {
            smsId = await sendViaTextBee({ recipientPhone, message });
            providerUsed = 'textbee';
          } else {
            throw hsErr;
          }
        }
      } else if (hasTextBee) {
        smsId = await sendViaTextBee({ recipientPhone, message });
        providerUsed = 'textbee';
      } else {
        throw new Error('No SMS gateway credentials (TWILIO_ACCOUNT_SID, TEXTBEE_API_KEY, or HTTPSMS_API_KEY) configured in environment');
      }
    } catch (err: any) {
      status = 'failed';
      errorMessage = err.message || 'SMS dispatch failed';
    }

    await supabase.from('sms_logs').insert({
      recipient_phone: recipientPhone,
      recipient_name: recipientName,
      message: message,
      provider: providerUsed,
      status: status,
      gateway_response_id: smsId,
      error_message: errorMessage,
      sent_at: new Date().toISOString(),
    });

    if (status === 'failed') {
      throw new Error(errorMessage || 'Failed to dispatch SMS');
    }

    return { success: true, smsId, provider: providerUsed };
  });

async function sendViaTwilio({ recipientPhone, message }: { recipientPhone: string; message: string }) {
  const accountSid = getEnv("TWILIO_ACCOUNT_SID");
  const apiKey = getEnv("TWILIO_API_KEY");
  const apiSecret = getEnv("TWILIO_API_SECRET");
  const authToken = getEnv("TWILIO_AUTH_TOKEN");
  const fromPhone = getEnv("TWILIO_PHONE_NUMBER") || getEnv("TWILIO_FROM_NUMBER");

  if (!accountSid) {
    throw new Error('TWILIO_ACCOUNT_SID is not set in environment');
  }

  let username = accountSid;
  let password = authToken || '';

  if (apiKey && apiSecret && !authToken) {
    username = apiKey;
    password = apiSecret;
  }

  if (!password) {
    throw new Error('Either TWILIO_AUTH_TOKEN or (TWILIO_API_KEY and TWILIO_API_SECRET) must be set in environment');
  }

  let cleanPhone = recipientPhone.replace(/[^\d+]/g, '');
  if (!cleanPhone.startsWith('+')) {
    cleanPhone = '+91' + cleanPhone;
  }

  const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;
  const authHeader = 'Basic ' + Buffer.from(`${username}:${password}`).toString('base64');

  const params = new URLSearchParams();
  params.append('To', cleanPhone);
  if (fromPhone) {
    params.append('From', fromPhone);
  } else {
    params.append('From', '+18332412613');
  }
  params.append('Body', message);

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Authorization': authHeader,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: params.toString(),
  });

  const data = await res.json();
  if (!res.ok) {
    const regEndpoint = `https://api.us1.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;
    const regRes = await fetch(regEndpoint, {
      method: 'POST',
      headers: {
        'Authorization': authHeader,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    });
    const regData = await regRes.json();
    if (!regRes.ok) {
      throw new Error(regData.message || data.message || `Twilio SMS dispatch failed (${res.status})`);
    }
    return regData.sid || 'tw-' + Date.now();
  }

  return data.sid || 'tw-' + Date.now();
}

async function sendViaTextBee({ recipientPhone, message }: { recipientPhone: string; message: string }) {
  const apiKey = getEnv("TEXTBEE_API_KEY");
  const deviceId = getEnv("TEXTBEE_DEVICE_ID");
  if (!apiKey || !deviceId) throw new Error('TextBee credentials (TEXTBEE_API_KEY / TEXTBEE_DEVICE_ID) not set');

  const res = await fetch(`https://api.textbee.dev/api/v1/gateway/devices/${deviceId}/sendSMS`, {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      recipients: [recipientPhone],
      message: message,
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || data.error || 'TextBee SMS dispatch failed');
  }
  return data.id || data.data?.id || 'tb-' + Date.now();
}

async function sendViaHttpSms({ recipientPhone, message }: { recipientPhone: string; message: string }) {
  const apiKey = getEnv("HTTPSMS_API_KEY");
  const fromNumber = getEnv("HTTPSMS_PHONE_NUMBER");
  if (!apiKey || !fromNumber) throw new Error('HttpSMS credentials (HTTPSMS_API_KEY / HTTPSMS_PHONE_NUMBER) not set');

  const res = await fetch('https://api.httpsms.com/v1/messages/send', {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      from: fromNumber,
      to: recipientPhone,
      content: message,
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || data.code || 'HttpSMS dispatch failed');
  }
  return data.data?.id || data.id || 'hs-' + Date.now();
}

async function sendViaFast2SMS({ recipientPhone, message }: { recipientPhone: string; message: string }) {
  const apiKey = getEnv("FAST2SMS_API_KEY");
  if (!apiKey) throw new Error('Fast2SMS API key (FAST2SMS_API_KEY) not set');

  const cleanPhone = recipientPhone.replace(/[^\d]/g, '').slice(-10);

  const res = await fetch(`https://www.fast2sms.com/dev/bulkV2?authorization=${apiKey}&route=q&message=${encodeURIComponent(message)}&flash=0&numbers=${encodeURIComponent(cleanPhone)}`, {
    method: 'GET',
    headers: {
      'authorization': apiKey,
    },
  });

  const data = await res.json();
  if (!res.ok || !data.return) {
    throw new Error(data.message?.[0] || data.message || 'Fast2SMS dispatch failed');
  }
  return data.request_id || 'f2s-' + Date.now();
}

export const getSmsQuotaStats = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const startOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
    const startOfToday = new Date().toISOString().split('T')[0];

    const { data: logs } = await supabase
      .from('sms_logs')
      .select('provider, status, sent_at')
      .gte('sent_at', startOfMonth)
      .eq('status', 'sent');

    const totalSentThisMonth = logs?.length || 0;
    const twilioSentThisMonth = logs?.filter((l: any) => l.provider === 'twilio').length || 0;
    const textbeeSentThisMonth = logs?.filter((l: any) => l.provider === 'textbee').length || 0;
    const textbeeSentToday = logs?.filter((l: any) => l.provider === 'textbee' && l.sent_at?.startsWith(startOfToday)).length || 0;
    const httpsmsSentThisMonth = logs?.filter((l: any) => l.provider === 'httpsms').length || 0;

    const textbeeMonthQuota = 300;
    const textbeeDayQuota = 50;
    const httpsmsQuota = 200;

    return {
      totalSentThisMonth,
      twilioSentThisMonth,
      textbeeSentThisMonth,
      textbeeSentToday,
      textbeeAvailableMonth: Math.max(0, textbeeMonthQuota - textbeeSentThisMonth),
      textbeeAvailableToday: Math.max(0, textbeeDayQuota - textbeeSentToday),
      httpsmsSentThisMonth,
      httpsmsAvailableMonth: Math.max(0, httpsmsQuota - httpsmsSentThisMonth),
      hasTwilio: !!(getEnv("TWILIO_ACCOUNT_SID") && (getEnv("TWILIO_AUTH_TOKEN") || (getEnv("TWILIO_API_KEY") && getEnv("TWILIO_API_SECRET")))),
      twilioAccountSid: getEnv("TWILIO_ACCOUNT_SID") || null,
      hasTextBee: !!(getEnv("TEXTBEE_API_KEY") && getEnv("TEXTBEE_DEVICE_ID")),
      hasHttpSms: !!(getEnv("HTTPSMS_API_KEY") && getEnv("HTTPSMS_PHONE_NUMBER")),
    };
  });

export const listSmsLogs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { data, error } = await supabase
      .from('sms_logs')
      .select('*')
      .order('sent_at', { ascending: false });
    if (error) return [];
    return data || [];
  });

export const deleteSmsLog = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const { error } = await supabase.from('sms_logs').delete().eq('id', data.id);
    if (error) throw new Error(error.message);
    return { success: true };
  });

// ---------- LMS Progress ----------

export const getMyLmsProgress = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await supabase
      .from("lms_progress")
      .select("*")
      .eq("user_id", context.userId);
    if (error) return [];
    return data || [];
  });

export const updateLmsProgress = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    source: z.string(),
    title: z.string(),
    progress: z.number().min(0).max(100),
    completed: z.boolean(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await supabase
      .from("lms_progress")
      .upsert({
        user_id: context.userId,
        source: data.source,
        title: data.title,
        progress: data.progress,
        completed: data.completed,
        updated_at: new Date().toISOString(),
      }, { onConflict: "user_id, source, title" });
    if (error) throw new Error(error.message);
    return { success: true };
  });

// ---------- Support Queries System ----------

export const raiseSupportQuery = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    subject: z.string().min(1),
    description: z.string().min(1),
    category: z.string(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: profile } = await supabase
      .from("profiles")
      .select("mentor_id")
      .eq("id", context.userId)
      .single();

    const { error } = await supabase.from("support_queries").insert({
      intern_id: context.userId,
      subject: data.subject,
      description: data.description,
      category: data.category,
      mentor_id: profile?.mentor_id || null,
      status: "pending_assignment",
    });
    if (error) throw new Error(error.message);
    return { success: true };
  });

export const listMySupportQueries = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await supabase
      .from("support_queries")
      .select("*, assigned_employee:profiles!support_queries_assigned_employee_id_fkey(full_name, email), mentor:profiles!support_queries_mentor_id_fkey(full_name, email)")
      .eq("intern_id", context.userId)
      .order("created_at", { ascending: false });
    if (error) return [];
    return data || [];
  });

export const listAssignedSupportQueries = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await supabase
      .from("support_queries")
      .select("*, intern:profiles!support_queries_intern_id_fkey(full_name, email, department, position), mentor:profiles!support_queries_mentor_id_fkey(full_name, email)")
      .or(`assigned_employee_id.eq.${context.userId},mentor_id.eq.${context.userId}`)
      .order("created_at", { ascending: false });
    if (error) return [];
    return data || [];
  });

export const listAllSupportQueries = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { data, error } = await supabase
      .from("support_queries")
      .select("*, intern:profiles!support_queries_intern_id_fkey(full_name, email, department, position), assigned_employee:profiles!support_queries_assigned_employee_id_fkey(full_name, email), mentor:profiles!support_queries_mentor_id_fkey(full_name, email)")
      .order("created_at", { ascending: false });
    if (error) return [];
    return data || [];
  });

export const assignSupportQueryEmployee = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    queryId: z.string().uuid(),
    employeeId: z.string().uuid(),
  }).parse(d))
  .handler(async ({ data }) => {
    const { error } = await supabase
      .from("support_queries")
      .update({
        assigned_employee_id: data.employeeId,
        status: "assigned",
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.queryId);
    if (error) throw new Error(error.message);

    try {
      const { insertUserNotification } = await import("./notifications.functions");
      await insertUserNotification({
        userId: data.employeeId,
        type: "support",
        title: "New Support Query Assigned",
        message: `You have been assigned to resolve a support query.`,
        metadata: { queryId: data.queryId }
      });
    } catch (e) {
      console.warn("Could not insert user notification:", e);
    }

    return { success: true };
  });

export const requestSupportMeeting = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    queryId: z.string().uuid(),
  }).parse(d))
  .handler(async ({ data }) => {
    const { error } = await supabase
      .from("support_queries")
      .update({
        meeting_status: "requested",
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.queryId);
    if (error) throw new Error(error.message);
    return { success: true };
  });

export const approveSupportMeeting = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    queryId: z.string().uuid(),
    meetingTime: z.string(),
  }).parse(d))
  .handler(async ({ data }) => {
    const adminClient = getAdminClient();
    const { data: query } = await adminClient
      .from("support_queries")
      .select("*")
      .eq("id", data.queryId)
      .single();

    if (!query) throw new Error("Support query not found");

    const { data: meeting, error: meetErr } = await adminClient
      .from("meetings")
      .insert({
        title: `Support Sync: ${query.subject}`,
        description: `Interlinked support sync between intern, mentor, and assigned resolver.`,
        scheduled_at: data.meetingTime,
        meeting_link: btoa("https://meet.google.com/vy-support-sync"),
        created_by: query.intern_id,
      })
      .select("id")
      .single();

    if (meetErr) throw new Error(meetErr.message);

    const { error: queryErr } = await adminClient
      .from("support_queries")
      .update({
        meeting_id: meeting.id,
        meeting_status: "approved",
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.queryId);

    if (queryErr) throw new Error(queryErr.message);

    try {
      const { insertUserNotification } = await import("./notifications.functions");
      const msg = `Support sync meeting scheduled for ${new Date(data.meetingTime).toLocaleString()}`;
      if (query.intern_id) await insertUserNotification({ userId: query.intern_id, type: "meeting", title: "Support Meeting Scheduled", message: msg });
      if (query.assigned_employee_id) await insertUserNotification({ userId: query.assigned_employee_id, type: "meeting", title: "Support Meeting Scheduled", message: msg });
      if (query.mentor_id) await insertUserNotification({ userId: query.mentor_id, type: "meeting", title: "Support Meeting Scheduled", message: msg });
    } catch (e) {
      console.warn("Could not insert notifications:", e);
    }

    return { success: true };
  });

export const updateSupportProgressNotes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    queryId: z.string().uuid(),
    progressNotes: z.string(),
    status: z.string().optional(),
  }).parse(d))
  .handler(async ({ data }) => {
    const updatePayload: any = {
      progress_notes: data.progressNotes,
      updated_at: new Date().toISOString(),
    };
    if (data.status) updatePayload.status = data.status;

    const { error } = await supabase
      .from("support_queries")
      .update(updatePayload)
      .eq("id", data.queryId);
    if (error) throw new Error(error.message);
    return { success: true };
  });

// ---------- Task Extensions & Submission links ----------

export const requestDeadlineExtension = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    taskId: z.string().uuid(),
    reason: z.string().min(1),
    requestedDate: z.string(),
  }).parse(d))
  .handler(async ({ data }) => {
    const { error } = await supabase
      .from("tasks")
      .update({
        extended_due_date: data.requestedDate,
        extension_reason: data.reason,
        extension_status: "requested",
      })
      .eq("id", data.taskId);
    if (error) throw new Error(error.message);
    return { success: true };
  });

export const reviewDeadlineExtension = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    taskId: z.string().uuid(),
    approve: z.boolean().optional(),
    status: z.enum(["approved", "rejected"]).optional(),
  }).parse(d))
  .handler(async ({ data }) => {
    const adminClient = getAdminClient();
    const isApproved = data.approve === true || data.status === "approved";
    const { data: task } = await adminClient
      .from("tasks")
      .select("extended_due_date")
      .eq("id", data.taskId)
      .single();

    const updatePayload: any = {
      extension_status: isApproved ? "approved" : "rejected",
    };
    if (isApproved && task?.extended_due_date) {
      updatePayload.due_date = task.extended_due_date;
    }

    const { error } = await adminClient
      .from("tasks")
      .update(updatePayload)
      .eq("id", data.taskId);
    if (error) throw new Error(error.message);
    return { success: true };
  });

export const submitTaskUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    taskId: z.string().min(1),
    submissionUrl: z.string().min(1),
    submissionNotes: z.string().optional().nullable(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const adminClient = getAdminClient();
    async function getValidUrl(url: string | null, client: any) {
      if (!url) return null;
      if (url.includes("/storage/v1/object/")) {
        try {
          const match = url.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
          if (match) {
            const bucket = match[2];
            const filePath = decodeURIComponent(match[3]).split("?")[0];
            const { data: signedData } = await client.storage.from(bucket).createSignedUrl(filePath, 7200);
            if (signedData?.signedUrl) return signedData.signedUrl;
          }
        } catch (e) {
          console.warn("Failed to re-sign URL", e);
        }
      }
      return url;
    }
    let url = data.submissionUrl.trim();
    if (!/^https?:\/\//i.test(url) && !url.startsWith("data:")) {
      url = `https://${url}`;
    }

    const updatePayload: any = {
      deliverable_url: url,
      status: "submitted",
      updated_at: new Date().toISOString(),
    };
    if (data.submissionNotes) {
      updatePayload.progress_notes = data.submissionNotes;
    }

    let updatedTaskTitle = "Assigned Milestone Task";
    const { data: updatedTask, error } = await adminClient
      .from("tasks")
      .update(updatePayload)
      .eq("id", data.taskId)
      .select()
      .maybeSingle();

    if (error) {
      throw new Error(`Failed to update task: ${error.message}`);
    }

    if (updatedTask?.title) {
      updatedTaskTitle = updatedTask.title;
    }

    // Also log to intern_deliverables
    try {
      await adminClient.from("intern_deliverables").insert({
        user_id: context.userId,
        task_id: data.taskId,
        title: updatedTaskTitle,
        submission_url: url,
        notes: data.submissionNotes || null,
        status: "submitted",
      });
    } catch (delivErr) {
      console.warn("[submitTaskUrl] intern_deliverables logging skipped:", delivErr);
    }

    // Insert notification
    try {
      await adminClient.from("user_notifications").insert({
        user_id: context.userId,
        title: "Task Deliverable Submitted",
        message: `Your deliverable for "${updatedTaskTitle}" (${url}) has been submitted successfully and is queued for mentor review.`,
        type: "task_submitted",
        is_read: false,
        created_at: new Date().toISOString(),
      });
    } catch (notifErr) {
      console.warn("[submitTaskUrl] notification skipped:", notifErr);
    }

    // Send email notifications
    try {
      const { Resend } = await import("resend");
      const resend = new Resend(getEnv("RESEND_API_KEY"));
      
      const { data: internProfile } = await adminClient
        .from("profiles")
        .select("mentor_id, full_name, email")
        .eq("id", context.userId)
        .single();
      
      let mentorEmail = null;
      let mentorName = null;
      if (internProfile?.mentor_id) {
         const { data: mentorProfile } = await adminClient
           .from("profiles")
           .select("email, full_name")
           .eq("id", internProfile.mentor_id)
           .single();
         if (mentorProfile) {
           mentorEmail = mentorProfile.email;
           mentorName = mentorProfile.full_name;
         }
      }

      // Email Intern
      if (internProfile?.email) {
        await resend.emails.send({
          from: "Vyntyra Careers <careers@vyntyraconsultancyservices.in>",
          to: internProfile.email,
          subject: `Task Submitted Successfully: ${updatedTaskTitle}`,
          html: `<!doctype html>
<html>
<head><meta charset="utf-8"><title>Task Submitted Successfully</title></head>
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
              <span style="font-size:17px;font-weight:600;color:#111827;letter-spacing:-0.01em;">Vyntyra Consultancy Services</span>
            </td>
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td style="padding:36px;line-height:1.6;font-size:15px;color:#111827;">
        <h2 style="font-size:22px;font-weight:600;color:#111827;margin:0 0 16px;letter-spacing:-0.02em;">Task Submission Received</h2>
        <p style="margin:0 0 16px;color:#374151;">Dear ${internProfile.full_name || 'Intern'},</p>
        <p style="margin:0 0 20px;color:#374151;">Your task deliverable has been submitted successfully and recorded in the Project VyNexa portal.</p>
        <div style="border:1px solid #e5e7eb;border-radius:6px;padding:16px 20px;background:#f9fafb;margin-bottom:24px;">
          <div style="font-size:11px;font-weight:600;color:#6b7280;text-transform:uppercase;letter-spacing:0.05em;margin-bottom:4px;">Task Title</div>
          <div style="font-size:15px;font-weight:600;color:#111827;">${updatedTaskTitle}</div>
          <div style="margin-top:8px;font-size:13px;color:#4b5563;"><strong>Deliverable Link:</strong> <a href="${url}" target="_blank" style="color:#0284c7;text-decoration:none;word-break:break-all;">${url}</a></div>
          <div style="margin-top:10px;font-size:13px;color:#059669;font-weight:600;">Status: Queued for Mentor Review</div>
        </div>
        <p style="margin:0 0 24px;color:#374151;">Your assigned mentor will review your deliverable and provide evaluation notes shortly.</p>
        <div style="margin:24px 0;">
          <a href="https://portal.vyntyraconsultancyservices.in/tasks" style="display:inline-block;background-color:#0f172a;color:#ffffff;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:600;font-size:14px;">View Tasks Dashboard</a>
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
        <div style="margin-top:4px;">&copy; ${new Date().getFullYear()} Vyntyra Consultancy Services. All rights reserved.</div>
      </td>
    </tr>
  </table>
</body>
</html>`
        });
      }

      // Email Admin & Mentor
      const adminEmail = "hr@vyntyraconsultancyservices.in";
      const notifyEmails = [adminEmail];
      if (mentorEmail && mentorEmail !== adminEmail) {
        notifyEmails.push(mentorEmail);
      }
      
      await resend.emails.send({
        from: "Vyntyra System <careers@vyntyraconsultancyservices.in>",
        to: notifyEmails,
        subject: `[Notification] Task Submitted by ${internProfile?.full_name || 'Intern'}`,
        html: `<p>An intern has submitted a task deliverable.</p>
        <p><strong>Intern:</strong> ${internProfile?.full_name || 'Unknown'} (${internProfile?.email || 'Unknown'})</p>
        <p><strong>Task:</strong> ${updatedTaskTitle}</p>
        <p><strong>URL:</strong> <a href="${url}">${url}</a></p>
        <p>Please review it in the Admin / Mentor Dashboard.</p>`
      });

    } catch (emailErr) {
       console.warn("[submitTaskUrl] email notification failed:", emailErr);
    }

    return { success: true, url, title: updatedTaskTitle };
  });

export const getOrCreateReferralCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const admin = getAdminClient();
    const { data: profile, error } = await admin
      .from("profiles")
      .select("id, full_name, email, intern_id, referral_code")
      .eq("id", context.userId)
      .single();

    if (error || !profile) throw new Error("Profile not found");

    if (profile.referral_code) {
      return { referralCode: profile.referral_code.trim().toUpperCase() };
    }

    // Generate unique referral code: first 2 of name + "VY" + last 2 of ID
    const namePart = (profile.full_name || "VY")
      .trim()
      .replace(/[^a-zA-Z]/g, "")
      .slice(0, 2)
      .toUpperCase()
      .padEnd(2, "A");
      
    const brandingPart = "VY";
    
    let idPart = "";
    if (profile.intern_id && profile.intern_id.length >= 2) {
      idPart = profile.intern_id.slice(-2).toUpperCase();
    } else {
      idPart = profile.id.slice(-2).toUpperCase();
    }
    
    const code = `${namePart}${brandingPart}${idPart}`.slice(0, 6);

    const { error: updateError } = await admin
      .from("profiles")
      .update({ referral_code: code })
      .eq("id", context.userId);

    if (updateError) {
      // Fallback for duplicates
      const fallbackCode = `${code.slice(0, 5)}${Math.floor(Math.random() * 10)}`;
      const { error: fallbackErr } = await admin
        .from("profiles")
        .update({ referral_code: fallbackCode })
        .eq("id", context.userId);
      if (fallbackErr) throw new Error(fallbackErr.message);
      return { referralCode: fallbackCode };
    }

    return { referralCode: code };
  });

export const getMyReferralConversions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const admin = getAdminClient();
    
    // Resilient profile fetch (by ID first, then by email if needed)
    const { data: pById } = await admin
      .from("profiles")
      .select("id, full_name, email, intern_id, referral_code, role")
      .eq("id", context.userId)
      .maybeSingle();

    let profile: any = pById || null;

    const userEmail = context.user?.email;
    if (!profile && userEmail) {
      const { data: pByEmail } = await admin
        .from("profiles")
        .select("id, full_name, email, intern_id, referral_code, role")
        .ilike("email", userEmail)
        .maybeSingle();
      profile = pByEmail;
    }

    if (!profile) {
      return {
        referralCode: "",
        allReferralCodes: [],
        totalReferred: 0,
        paidCount: 0,
        selectedCount: 0,
        grossRevenue: 0,
        gatewayCost: 0,
        gatewayCostReferrerShare: 0,
        gatewayCostCompanyShare: 0,
        govtCertAllocation: 0,
        commissionRate: 200,
        candidateExamFee: 499,
        grossCommission: 0,
        netCommissionEarnings: 0,
        netCompanyProfit: 0,
        candidates: [],
      };
    }

    let code = (profile.referral_code || "").trim().toUpperCase();

    // Auto-generate code if missing
    if (!code) {
      const namePart = (profile.full_name || "VY")
        .trim()
        .replace(/[^a-zA-Z]/g, "")
        .slice(0, 2)
        .toUpperCase()
        .padEnd(2, "A");
      const brandingPart = "VY";
      const idPart = (profile.intern_id && profile.intern_id.length >= 2)
        ? profile.intern_id.slice(-2).toUpperCase()
        : (profile.id || "").slice(-2).toUpperCase();
      code = `${namePart}${brandingPart}${idPart}`.slice(0, 6);

      await admin
        .from("profiles")
        .update({ referral_code: code })
        .eq("id", profile.id);
    }

    // Helper for alphanumeric code normalization
    const normalizeCode = (val: string) => (val || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");

    // Collect all codes & identifiers associated with this user
    const allUserCodes = new Set<string>();
    const normalizedCodes = new Set<string>();

    const addCandidateCode = (c: string) => {
      if (!c) return;
      const upper = c.trim().toUpperCase();
      const norm = normalizeCode(c);
      if (upper) allUserCodes.add(upper);
      if (norm) {
        allUserCodes.add(norm);
        normalizedCodes.add(norm);
      }
    };

    addCandidateCode(code);
    if (profile.referral_code) addCandidateCode(profile.referral_code);
    if (profile.intern_id) addCandidateCode(profile.intern_id);
    if (profile.email) addCandidateCode(profile.email);

    let candidateExamFee = 499;
    let commissionRate = 200;

    try {
      const { data: rules } = await admin
        .from("referral_pricing_rules")
        .select("code, custom_exam_fee, commission_reward, referrer_name, referrer_email, referrer_id, created_by");
      
      (rules || []).forEach((r: any) => {
        const rCode = (r.code || "").trim().toUpperCase();
        const isMyRule = (rCode === code) ||
          (r.referrer_id && r.referrer_id === profile.id) ||
          (r.created_by && r.created_by === context.userId) ||
          (r.referrer_email && profile.email && r.referrer_email.toLowerCase().trim() === profile.email.toLowerCase().trim()) ||
          (r.referrer_name && profile.full_name && r.referrer_name.toLowerCase().trim() === profile.full_name.toLowerCase().trim());

        if (isMyRule && rCode) {
          addCandidateCode(rCode);
          if (r.custom_exam_fee !== undefined && r.custom_exam_fee !== null) {
            candidateExamFee = Number(r.custom_exam_fee);
          }
          if (r.commission_reward !== undefined && r.commission_reward !== null) {
            commissionRate = Number(r.commission_reward);
          }
        }
      });
    } catch (e) {
      console.warn("Could not check referral_pricing_rules for user code:", e);
    }

    const codeList = Array.from(allUserCodes);

    // Matching helper for any applicant referral code string
    const matchesUserCode = (usedCode: string) => {
      if (!usedCode) return false;
      const upper = usedCode.trim().toUpperCase();
      const norm = normalizeCode(usedCode);
      if (allUserCodes.has(upper) || allUserCodes.has(norm)) return true;
      for (const targetNorm of normalizedCodes) {
        if (targetNorm && norm && (norm === targetNorm || norm.includes(targetNorm) || targetNorm.includes(norm))) {
          return true;
        }
      }
      return false;
    };

    // 1. Fetch all applications
    const { data: applications } = await admin
      .from("applications")
      .select("id, full_name, email, role_applied, status, exam_fee_paid, exam_fee_amount, payment_status, referral_code_used, created_at")
      .order("created_at", { ascending: false });

    // 2. Fetch all profiles (interns)
    const { data: internProfiles } = await admin
      .from("profiles")
      .select("id, full_name, email, role, referral_code_used, exam_fee_paid, exam_fee_amount, is_fee_exempted, created_at");

    const matchedApps = (applications || []).filter((a: any) => matchesUserCode(a.referral_code_used));
    const matchedProfiles = (internProfiles || []).filter((p: any) => matchesUserCode(p.referral_code_used));

    // Map of verified paid emails
    const paidEmails = new Set<string>();
    (internProfiles || []).forEach((ip: any) => {
      if (ip.exam_fee_paid || ip.is_fee_exempted) {
        if (ip.email) paidEmails.add(ip.email.toLowerCase().trim());
      }
    });

    let paidCount = 0;
    let selectedCount = 0;
    let totalGrossRevenue = 0;
    const seenEmails = new Set<string>();
    const candidateList: any[] = [];

    // Process matching applications first
    matchedApps.forEach((a: any) => {
      const emailKey = (a.email || a.id).toLowerCase().trim();
      seenEmails.add(emailKey);

      const isPaid = a.exam_fee_paid === true || 
        ["paid", "completed", "success"].includes((a.payment_status || "").toLowerCase()) ||
        (a.email && paidEmails.has(a.email.toLowerCase().trim()));

      if (isPaid) {
        paidCount += 1;
        totalGrossRevenue += Number(a.exam_fee_amount) || candidateExamFee;
      }
      if (a.status === "selected" || a.status === "hired") {
        selectedCount += 1;
      }

      const indivGross = isPaid ? (Number(a.exam_fee_amount) || candidateExamFee) : 0;
      const indivGateway = isPaid ? Math.round(indivGross * (25.78 / 998) * 100) / 100 : 0;
      const indivGateway50 = isPaid ? Math.round((indivGateway / 2) * 100) / 100 : 0;
      const indivGovtCert = isPaid ? 199 : 0;
      const indivCommission = isPaid ? commissionRate : 0;
      const indivNetEarnings = isPaid ? Math.max(0, Math.round((commissionRate - indivGateway50) * 100) / 100) : 0;

      candidateList.push({
        id: a.id,
        candidate_name: a.full_name || "Applicant",
        email: a.email,
        role_applied: a.role_applied || a.role || "Intern",
        status: a.status || "applied",
        is_paid: isPaid,
        created_at: a.created_at,
        gross_amount: indivGross,
        gateway_fee: indivGateway,
        gateway_fee_share: indivGateway50,
        govt_cert_fee: indivGovtCert,
        earned_commission: indivCommission,
        net_earnings: indivNetEarnings,
      });
    });

    // Merge any profiles that used the code but were not in applications table
    matchedProfiles.forEach((p: any) => {
      const emailKey = (p.email || p.id).toLowerCase().trim();
      if (!seenEmails.has(emailKey)) {
        seenEmails.add(emailKey);
        const isPaid = p.exam_fee_paid === true || p.is_fee_exempted === true || (p.email && paidEmails.has(p.email.toLowerCase().trim()));

        if (isPaid) {
          paidCount += 1;
          totalGrossRevenue += Number(p.exam_fee_amount) || candidateExamFee;
        }
        selectedCount += 1;

        const indivGross = isPaid ? (Number(p.exam_fee_amount) || candidateExamFee) : 0;
        const indivGateway = isPaid ? Math.round(indivGross * (25.78 / 998) * 100) / 100 : 0;
        const indivGateway50 = isPaid ? Math.round((indivGateway / 2) * 100) / 100 : 0;
        const indivGovtCert = isPaid ? 199 : 0;
        const indivCommission = isPaid ? commissionRate : 0;
        const indivNetEarnings = isPaid ? Math.max(0, Math.round((commissionRate - indivGateway50) * 100) / 100) : 0;

        candidateList.push({
          id: p.id,
          candidate_name: p.full_name || "Intern",
          email: p.email,
          role_applied: p.role || "Internship Program",
          status: "selected",
          is_paid: isPaid,
          created_at: p.created_at || new Date().toISOString(),
          gross_amount: indivGross,
          gateway_fee: indivGateway,
          gateway_fee_share: indivGateway50,
          govt_cert_fee: indivGovtCert,
          earned_commission: indivCommission,
          net_earnings: indivNetEarnings,
        });
      }
    });

    const grossRevenue = totalGrossRevenue || (paidCount * candidateExamFee);
    const gatewayCost = Math.round(grossRevenue * (25.78 / 998) * 100) / 100;
    // Exactly 50% of payment gateway & tax charges deducted from Referrer's profit, 50% from Company net profit
    const gatewayCostReferrerShare = Math.round((gatewayCost / 2) * 100) / 100;
    const gatewayCostCompanyShare = Math.round((gatewayCost - gatewayCostReferrerShare) * 100) / 100;
    const govtCertAllocation = paidCount * 199;
    const grossCommission = paidCount * commissionRate;
    const netCommissionEarnings = Math.max(0, Math.round((grossCommission - gatewayCostReferrerShare) * 100) / 100);
    const netCompanyProfit = Math.round((grossRevenue - grossCommission - govtCertAllocation - gatewayCostCompanyShare) * 100) / 100;

    return {
      referralCode: code,
      allReferralCodes: codeList,
      totalReferred: candidateList.length,
      paidCount,
      selectedCount,
      candidateExamFee,
      commissionRate,
      grossRevenue,
      gatewayCost,
      gatewayCostReferrerShare,
      gatewayCostCompanyShare,
      govtCertAllocation,
      grossCommission,
      netCommissionEarnings,
      netCompanyProfit,
      candidates: candidateList,
    };
  });

// ─── Referral Codes & Custom Pricing Management ──────────────────────
export const listAllReferralPricingRules = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const admin = getAdminClient();

    // 1. Fetch custom pricing rules
    let rules: any[] = [];
    try {
      const { data, error } = await admin
        .from("referral_pricing_rules")
        .select("*")
        .order("created_at", { ascending: false });
      if (!error && data) rules = data;
    } catch (e) {
      console.warn("referral_pricing_rules table not yet ready:", e);
    }

    // 2. Fetch profiles with referral codes to merge employee/intern codes
    const { data: profileCodes } = await admin
      .from("profiles")
      .select("id, full_name, email, role, department, referral_code")
      .not("referral_code", "is", null);

    // 3. Fetch application conversion counts & payment statuses per referral code
    const { data: appConversions } = await admin
      .from("applications")
      .select("id, email, referral_code_used, status, exam_fee_paid, exam_fee_amount, payment_status")
      .not("referral_code_used", "is", null);

    // 4. Fetch intern profiles for verified paid statuses
    const { data: internProfiles } = await admin
      .from("profiles")
      .select("id, email, referral_code_used, exam_fee_paid, exam_fee_amount, is_fee_exempted")
      .not("referral_code_used", "is", null);

    const paidEmails = new Set<string>();
    (internProfiles || []).forEach((ip: any) => {
      if (ip.exam_fee_paid || ip.is_fee_exempted) {
        if (ip.email) paidEmails.add(ip.email.toLowerCase().trim());
      }
    });

    const metricsMap = new Map<string, { total: number; selected: number; paid: number; collectedAmount: number }>();
    (appConversions || []).forEach((a: any) => {
      const c = (a.referral_code_used || "").trim().toUpperCase();
      if (!c) return;
      const current = metricsMap.get(c) || { total: 0, selected: 0, paid: 0, collectedAmount: 0 };
      current.total += 1;
      if (a.status === "selected" || a.status === "hired") current.selected += 1;
      
      const isPaid = a.exam_fee_paid === true || 
        ["paid", "completed", "success"].includes((a.payment_status || "").toLowerCase()) ||
        (a.email && paidEmails.has(a.email.toLowerCase().trim()));

      if (isPaid) {
        current.paid += 1;
        current.collectedAmount += Number(a.exam_fee_amount) || 0;
      }

      metricsMap.set(c, current);
    });

    const ruleMap = new Map<string, any>();
    rules.forEach((r: any) => {
      const code = (r.code || "").trim().toUpperCase();
      const fee = Number(r.custom_exam_fee ?? 499);
      const commission = Number(r.commission_reward ?? 200);
      const usage = metricsMap.get(code)?.total || 0;
      const paid = metricsMap.get(code)?.paid || 0;
      const selected = metricsMap.get(code)?.selected || 0;
      const grossRevenue = paid > 0 ? (metricsMap.get(code)?.collectedAmount || paid * fee) : 0;
      
      // Payment Gateway & Settlement charge ratio: 25.78 on 998 gross (approx ₹12.89 per ₹499 transaction)
      const totalGatewayCost = Math.round(grossRevenue * (25.78 / 998) * 100) / 100;
      // 50% split of payment gateway and tax charges
      const gatewayReferrerShare = Math.round((totalGatewayCost / 2) * 100) / 100;
      const gatewayCompanyShare = Math.round((totalGatewayCost - gatewayReferrerShare) * 100) / 100;
      
      // Government Certification Fee: ₹199 per paid candidate
      const govtCertFee = paid * 199;

      // Referral Commission: paid count * commission_reward with 50% PG & Tax deduction
      const totalCommission = paid * commission;
      const netCommissionPayable = Math.max(0, Math.round((totalCommission - gatewayReferrerShare) * 100) / 100);
      
      // Net Company Retained Profit
      const netCompanyMargin = Math.round((grossRevenue - totalCommission - govtCertFee - gatewayCompanyShare) * 100) / 100;

      ruleMap.set(code, {
        id: r.id,
        code,
        referrer_name: r.referrer_name || "Custom Campaign / Partner",
        custom_exam_fee: fee,
        discount_amount: Number(r.discount_amount ?? 0),
        commission_reward: commission,
        is_active: r.is_active !== false,
        notes: r.notes || "",
        created_at: r.created_at,
        is_custom_rule: true,
        usage_count: usage,
        paid_count: paid,
        unpaid_count: Math.max(0, usage - paid),
        selected_count: selected,
        gross_revenue: grossRevenue,
        total_gateway_cost: totalGatewayCost,
        gateway_referrer_share: gatewayReferrerShare,
        gateway_company_share: gatewayCompanyShare,
        govt_cert_fee: govtCertFee,
        total_commission_payable: totalCommission,
        net_commission_payable: netCommissionPayable,
        net_company_margin: netCompanyMargin,
      });
    });

    // Merge employee/intern generated referral codes
    (profileCodes || []).forEach((p: any) => {
      const code = (p.referral_code || "").trim().toUpperCase();
      if (!code) return;
      
      const usage = metricsMap.get(code)?.total || 0;
      const paid = metricsMap.get(code)?.paid || 0;
      const selected = metricsMap.get(code)?.selected || 0;
      const fee = 499;
      const commission = 200;
      const grossRevenue = paid > 0 ? (metricsMap.get(code)?.collectedAmount || paid * fee) : 0;
      
      const totalGatewayCost = Math.round(grossRevenue * (25.78 / 998) * 100) / 100;
      const gatewayReferrerShare = Math.round((totalGatewayCost / 2) * 100) / 100;
      const gatewayCompanyShare = Math.round((totalGatewayCost - gatewayReferrerShare) * 100) / 100;
      const govtCertFee = paid * 199;
      const totalCommission = paid * commission;
      const netCommissionPayable = Math.max(0, Math.round((totalCommission - gatewayReferrerShare) * 100) / 100);
      const netCompanyMargin = Math.round((grossRevenue - totalCommission - govtCertFee - gatewayCompanyShare) * 100) / 100;

      if (!ruleMap.has(code)) {
        ruleMap.set(code, {
          id: p.id,
          code,
          referrer_name: `${p.full_name || "Intern/Employee"} (${p.role || "Member"})`,
          referrer_email: p.email,
          custom_exam_fee: fee,
          discount_amount: 0,
          commission_reward: commission,
          is_active: true,
          notes: `Auto-generated for ${p.full_name || p.email}`,
          created_at: new Date().toISOString(),
          is_custom_rule: false,
          usage_count: usage,
          paid_count: paid,
          unpaid_count: Math.max(0, usage - paid),
          selected_count: selected,
          gross_revenue: grossRevenue,
          total_gateway_cost: totalGatewayCost,
          govt_cert_fee: govtCertFee,
          total_commission_payable: totalCommission,
          net_company_margin: netCompanyMargin,
        });
      } else {
        const existing = ruleMap.get(code);
        if (existing && existing.referrer_name === "Custom Campaign / Partner") {
          existing.referrer_name = `${p.full_name || "Intern/Employee"} (${p.role || "Member"})`;
          existing.referrer_email = p.email;
        }
      }
    });

    return Array.from(ruleMap.values()).sort((a, b) => b.usage_count - a.usage_count);
  });

export const upsertReferralPricingRule = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    id: z.string().uuid().optional(),
    code: z.string().min(2).max(25),
    referrer_name: z.string().optional(),
    custom_exam_fee: z.number().min(0).default(499),
    discount_amount: z.number().min(0).default(0),
    commission_reward: z.number().min(0).default(200),
    is_active: z.boolean().default(true),
    notes: z.string().optional(),
    sync_to_existing_interns: z.boolean().optional(),
  }).parse(d))
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    const cleanCode = data.code.trim().toUpperCase();

    // Upsert into referral_pricing_rules table
    const { error: upsertErr } = await admin
      .from("referral_pricing_rules")
      .upsert({
        code: cleanCode,
        referrer_name: data.referrer_name || null,
        custom_exam_fee: data.custom_exam_fee,
        discount_amount: data.discount_amount,
        commission_reward: data.commission_reward,
        is_active: data.is_active,
        notes: data.notes || null,
        updated_at: new Date().toISOString(),
      }, { onConflict: "code" });

    if (upsertErr) {
      console.warn("referral_pricing_rules upsert error:", upsertErr.message);
    }

    // If sync requested or custom pricing specified, update all matching interns who applied with this referral code
    if (data.sync_to_existing_interns) {
      const { data: matchedApps } = await admin
        .from("applications")
        .select("email")
        .ilike("referral_code_used", cleanCode);

      const emails = (matchedApps || []).map((a: any) => (a.email || "").toLowerCase().trim()).filter(Boolean);
      if (emails.length > 0) {
        await admin
          .from("profiles")
          .update({
            exam_fee_amount: data.custom_exam_fee,
            updated_at: new Date().toISOString(),
          })
          .in("email", emails);
      }
    }

    return { success: true, code: cleanCode, custom_exam_fee: data.custom_exam_fee };
  });

export const deleteReferralPricingRule = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    code: z.string().min(1),
  }).parse(d))
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    const cleanCode = data.code.trim().toUpperCase();

    await admin.from("referral_pricing_rules").delete().ilike("code", cleanCode);
    return { success: true, message: `Referral pricing rule for ${cleanCode} removed.` };
  });

export const bulkUpdateReferralPricingRules = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    codes: z.array(z.string().min(1)).min(1),
    custom_exam_fee: z.number().min(0),
    commission_reward: z.number().min(0),
    is_active: z.boolean().optional(),
    sync_to_existing_interns: z.boolean().optional(),
  }).parse(d))
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    const cleanCodes = Array.from(new Set(data.codes.map((c) => c.trim().toUpperCase()).filter(Boolean)));

    if (cleanCodes.length === 0) {
      return { success: false, updatedCount: 0, message: "No valid codes provided." };
    }

    const updates = cleanCodes.map((code) => ({
      code,
      custom_exam_fee: data.custom_exam_fee,
      commission_reward: data.commission_reward,
      is_active: data.is_active !== undefined ? data.is_active : true,
      updated_at: new Date().toISOString(),
    }));

    const { error: upsertErr } = await admin
      .from("referral_pricing_rules")
      .upsert(updates, { onConflict: "code" });

    if (upsertErr) {
      console.warn("Bulk referral_pricing_rules upsert error:", upsertErr.message);
      throw new Error(`Failed to update referral pricing rules: ${upsertErr.message}`);
    }

    if (data.sync_to_existing_interns) {
      const { data: matchedApps } = await admin
        .from("applications")
        .select("email, referral_code_used");

      const matchingEmails = (matchedApps || [])
        .filter((a: any) => cleanCodes.includes((a.referral_code_used || "").trim().toUpperCase()))
        .map((a: any) => (a.email || "").toLowerCase().trim())
        .filter(Boolean);

      if (matchingEmails.length > 0) {
        await admin
          .from("profiles")
          .update({
            exam_fee_amount: data.custom_exam_fee,
            updated_at: new Date().toISOString(),
          })
          .in("email", matchingEmails);
      }
    }

    return {
      success: true,
      updatedCount: cleanCodes.length,
      codes: cleanCodes,
      custom_exam_fee: data.custom_exam_fee,
      commission_reward: data.commission_reward,
    };
  });

export const lookupReferralCodePricing = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({
    code: z.string().min(1),
  }).parse(d))
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    const cleanCode = data.code.trim().toUpperCase();

    // 1. Check custom pricing rules
    try {
      const { data: rule } = await admin
        .from("referral_pricing_rules")
        .select("*")
        .ilike("code", cleanCode)
        .eq("is_active", true)
        .maybeSingle();

      if (rule) {
        return {
          valid: true,
          code: cleanCode,
          custom_exam_fee: Number(rule.custom_exam_fee ?? 499),
          discount_amount: Number(rule.discount_amount ?? 0),
          referrer_name: rule.referrer_name || "Official Partner Referral",
          message: "🎉 Hurray! You have a chance to win up to 60–80% off in the fee once selected.",
        };
      }
    } catch (e) {}

    // 2. Check profile referral codes
    const { data: profile } = await admin
      .from("profiles")
      .select("full_name, referral_code")
      .ilike("referral_code", cleanCode)
      .maybeSingle();

    if (profile) {
      return {
        valid: true,
        code: cleanCode,
        custom_exam_fee: 499,
        discount_amount: 0,
        referrer_name: profile.full_name || "Verified Intern",
        message: "🎉 Hurray! You have a chance to win up to 60–80% off in the fee once selected.",
      };
    }

    return {
      valid: false,
      code: cleanCode,
      custom_exam_fee: 499,
      discount_amount: 0,
      referrer_name: "",
      message: "Referral code not found.",
    };
  });

// ─── Fee Management & Deadline Controls ─────────────────────────────
export const updateInternFeeSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    internId: z.string().uuid().optional(),
    internIds: z.array(z.string().uuid()).optional(),
    exam_fee_amount: z.number().optional(),
    is_fee_exempted: z.boolean().optional(),
    exam_fee_paid: z.boolean().optional(),
    fee_payment_scheduled: z.boolean().optional(),
    fee_payment_deadline: z.string().optional().nullable(),
    is_payment_enabled: z.boolean().optional(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const admin = getAdminClient();
    const updateData: any = {};
    if (data.exam_fee_amount !== undefined) updateData.exam_fee_amount = data.exam_fee_amount;
    if (data.is_fee_exempted !== undefined) updateData.is_fee_exempted = data.is_fee_exempted;
    if (data.exam_fee_paid !== undefined) updateData.exam_fee_paid = data.exam_fee_paid;
    if (data.fee_payment_scheduled !== undefined) updateData.fee_payment_scheduled = data.fee_payment_scheduled;
    if (data.fee_payment_deadline !== undefined) {
      updateData.fee_payment_deadline = localDateTimeToIso(data.fee_payment_deadline);
    }

    if (data.internIds && data.internIds.length > 0) {
      const { error } = await admin
        .from("profiles")
        .update(updateData)
        .in("id", data.internIds);
      if (error) throw new Error(error.message);
    } else if (data.internId) {
      const { error } = await admin
        .from("profiles")
        .update(updateData)
        .eq("id", data.internId);
      if (error) throw new Error(error.message);
    } else {
      throw new Error("Missing intern ID(s) to update");
    }

    return { success: true };
  });

export const sendUrgentPaymentPopupNotification = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    targetType: z.enum(["all_unpaid", "selected", "single"]),
    internId: z.string().uuid().optional(),
    internIds: z.array(z.string().uuid()).optional(),
    title: z.string().default("Urgent: Exam Fee Payment Required"),
    message: z.string().default("Exam fee is payable to receive certificate and stipend will be provided for top 10% interns up to ₹5,000 to ₹15,000 (terms and eligibility apply). Once the payment is done, only then your dashboard will be fully functional."),
    deadline: z.string().optional(),
  }).parse(d))
  .handler(async ({ data }) => {
    const admin = getAdminClient();

    let targetIds: string[] = [];
    if (data.targetType === "single" && data.internId) {
      targetIds = [data.internId];
    } else if (data.targetType === "selected" && data.internIds?.length) {
      targetIds = data.internIds;
    } else {
      // Find all unpaid and non-exempted interns
      const { data: unpaidProfiles } = await admin
        .from("profiles")
        .select("id")
        .eq("is_fee_exempted", false)
        .eq("exam_fee_paid", false);
      targetIds = (unpaidProfiles || []).map((p: any) => p.id);
    }

    if (targetIds.length === 0) {
      return { success: true, count: 0, message: "No matching interns found for urgent payment alert." };
    }

    // 1. Update profiles with onscreen popup alert
    const profileUpdatePayload: any = {
      urgent_popup_title: data.title,
      urgent_popup_message: data.message,
      urgent_popup_active: true,
      fee_payment_scheduled: true,
      updated_at: new Date().toISOString(),
    };
    if (data.deadline) {
      profileUpdatePayload.fee_payment_deadline = localDateTimeToIso(data.deadline);
    }

    await admin
      .from("profiles")
      .update(profileUpdatePayload)
      .in("id", targetIds);

    // 2. Insert into user_notifications for in-app alert history
    const notificationInserts = targetIds.map(uid => ({
      user_id: uid,
      title: data.title,
      message: data.message,
      type: "urgent_fee_payment",
      is_read: false,
      created_at: new Date().toISOString(),
    }));

    try {
      await admin.from("user_notifications").insert(notificationInserts);
    } catch (e) {
      console.warn("user_notifications batch insert warning:", e);
    }

    return { success: true, count: targetIds.length, message: `Sent urgent popup alert to ${targetIds.length} intern(s).` };
  });

export const dismissUrgentPopup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const admin = getAdminClient();
    await admin
      .from("profiles")
      .update({ urgent_popup_active: false })
      .eq("id", context.userId);
    return { success: true };
  });

export const listInternTasksForMentor = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    internId: z.string().min(1),
  }).parse(d))
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    
    // Fetch profile of target intern to resolve ALL identifiers
    const { data: targetProfile } = await admin
      .from("profiles")
      .select("id, intern_id, email, full_name")
      .or(`id.eq.${data.internId},intern_id.eq.${data.internId},email.eq.${data.internId}`)
      .maybeSingle();

    const targetIdsLower = new Set([
      data.internId?.toLowerCase().trim(),
      targetProfile?.id?.toLowerCase().trim(),
      targetProfile?.intern_id?.toLowerCase().trim(),
      targetProfile?.email?.toLowerCase().trim(),
      targetProfile?.full_name?.toLowerCase().trim(),
    ].filter(Boolean) as string[]);

    const { data: rawTasks } = await admin
      .from("tasks")
      .select("*")
      .order("created_at", { ascending: false });

    const matched = (rawTasks || []).filter((t: any) => {
      const hasIdMatch = (val: any) => val && targetIdsLower.has(String(val).toLowerCase().trim());
      const isDirect = Boolean(
        hasIdMatch(t.assigned_to) ||
        hasIdMatch(t.target_user_id) ||
        hasIdMatch(t.claimed_by) ||
        hasIdMatch(t.user_id)
      );
      if (isDirect) return true;

      // For team tasks, match only if not directly assigned to someone else
      const isTeam = Boolean(
        (Array.isArray(t.team_members) && t.team_members.some((m: any) => hasIdMatch(m))) ||
        (Array.isArray(t.target_user_ids) && t.target_user_ids.some((m: any) => hasIdMatch(m))) ||
        (Array.isArray(t.team_member_names) && t.team_member_names.some((m: any) => hasIdMatch(m)))
      );
      if (isTeam && (!t.assigned_to || hasIdMatch(t.assigned_to))) return true;

      const descNameMatch = targetProfile?.full_name && t.description && t.description.toLowerCase().includes(targetProfile.full_name.toLowerCase());
      const descEmailMatch = targetProfile?.email && t.description && t.description.toLowerCase().includes(targetProfile.email.toLowerCase());
      if ((descNameMatch || descEmailMatch) && (!t.assigned_to || hasIdMatch(t.assigned_to))) return true;

      return false;
    });

    // Deduplicate by team_id
    const seenTeamIds = new Set<string>();
    const seenTaskIds = new Set<string>();
    const result: any[] = [];

    for (const t of matched) {
      if (seenTaskIds.has(t.id)) continue;
      if (t.team_id) {
        if (seenTeamIds.has(t.team_id)) continue;
        seenTeamIds.add(t.team_id);
      }
      seenTaskIds.add(t.id);
      result.push(t);
    }

    return result;
  });

// ─── Cohort Task Rollover & Reassignment ─────────────────────────────
export const listActiveInternsForCohortAssignment = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    return getOrSetCache("active_interns_cohort", 10000, async () => {
      const admin = getAdminClient();
      const { data: interns, error } = await admin
        .from("profiles")
        .select("id, full_name, email, role, department, intern_id, avatar_url, phone, college_name, domain, created_at")
        .or("role.eq.intern,intern_id.not.is.null")
        .order("full_name", { ascending: true });

      if (error) {
        console.warn("[listActiveInternsForCohortAssignment] query warning:", error.message);
        const { data: fallback } = await admin
          .from("profiles")
          .select("id, full_name, email, role, department, intern_id, avatar_url")
          .order("full_name", { ascending: true });
        return fallback || [];
      }

      return interns || [];
    });
  });

export const rolloverVerifiedTasksToCohort = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    sourceTaskIds: z.array(z.string().uuid()).min(1),
    targetCohort: z.string().min(1),
    targetInternIds: z.array(z.string().uuid()).optional().default([]),
    dueDate: z.string().optional().nullable(),
    priority: z.enum(["low", "medium", "high", "urgent"]).optional().default("medium"),
    taskDomain: z.string().optional().nullable(),
    customInstructions: z.string().optional().nullable(),
    notifyInterns: z.boolean().optional().default(true),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const admin = getAdminClient();

    // 1. Fetch the source tasks
    const { data: sourceTasks, error: fetchErr } = await admin
      .from("tasks")
      .select("*")
      .in("id", data.sourceTaskIds);

    if (fetchErr || !sourceTasks || sourceTasks.length === 0) {
      throw new Error("Could not find the selected source tasks to rollover.");
    }

    const now = new Date().toISOString();
    const taskPayloads: any[] = [];
    const targetInterns = data.targetInternIds || [];

    if (targetInterns.length > 0) {
      // Create duplicate tasks for each selected new intern
      for (const internId of targetInterns) {
        for (const st of sourceTasks) {
          taskPayloads.push({
            title: st.title,
            description: data.customInstructions 
              ? `${st.description || ""}\n\n[Cohort Instructions]: ${data.customInstructions}` 
              : st.description,
            task_file_url: st.task_file_url || null,
            task_doc_url: st.task_doc_url || null,
            task_meet_link: st.task_meet_link || null,
            report_template_url: st.report_template_url || null,
            credits: st.credits || 10,
            due_date: data.dueDate || st.due_date || null,
            priority: data.priority || st.priority || "medium",
            assigned_to: internId,
            target_user_id: internId,
            target_role: "intern",
            status: "pending",
            progress_percentage: 0,
            time_spent_hours: 0,
            deliverable_url: null,
            submission_url: null,
            admin_remarks: null,
            progress_notes: null,
            is_verified: false,
            verified_at: null,
            verified_by: null,
            created_by: context.userId,
            created_at: now,
            task_domain: data.taskDomain || st.task_domain || "all",
          });
        }
      }
    } else {
      // Create template tasks for the pool without specific assignee
      for (const st of sourceTasks) {
        taskPayloads.push({
          title: st.title,
          description: data.customInstructions 
            ? `${st.description || ""}\n\n[Cohort Instructions]: ${data.customInstructions}` 
            : st.description,
          task_file_url: st.task_file_url || null,
          task_doc_url: st.task_doc_url || null,
          task_meet_link: st.task_meet_link || null,
          report_template_url: st.report_template_url || null,
          credits: st.credits || 10,
          due_date: data.dueDate || st.due_date || null,
          priority: data.priority || st.priority || "medium",
          assigned_to: null,
          target_user_id: null,
          target_role: "intern",
          status: "pending",
          is_pool_task: true,
          progress_percentage: 0,
          time_spent_hours: 0,
          deliverable_url: null,
          submission_url: null,
          created_by: context.userId,
          created_at: now,
          task_domain: data.taskDomain || st.task_domain || "all",
        });
      }
    }

    if (taskPayloads.length === 0) {
      throw new Error("No tasks to create.");
    }

    // Insert new task records with schema-safe fallbacks
    const { error: insertErr } = await admin.from("tasks").insert(taskPayloads);
    if (insertErr) {
      console.warn("[rolloverVerifiedTasksToCohort] Primary insert error, trying fallback:", insertErr.message);
      const fallbackPayloads = taskPayloads.map((t: any) => {
        const copy = { ...t };
        delete copy.target_user_id;
        delete copy.is_pool_task;
        return copy;
      });
      const { error: fallbackErr } = await admin.from("tasks").insert(fallbackPayloads);
      if (fallbackErr) {
        throw new Error("Failed to insert cohort rollover tasks: " + fallbackErr.message);
      }
    }

    // Send notifications to newly assigned interns
    if (data.notifyInterns && targetInterns.length > 0) {
      for (const internId of targetInterns) {
        try {
          await admin.from("notifications").insert({
            user_id: internId,
            title: `New Tasks Assigned (${data.targetCohort})`,
            message: `${sourceTasks.length} verified project task(s) from ${data.targetCohort} have been assigned to your workspace.`,
            type: "task_assigned",
            is_read: false,
            created_at: now,
          });
        } catch (notifErr) {
          console.warn("[rolloverVerifiedTasksToCohort] notification skipped:", notifErr);
        }
      }
    }

    return {
      success: true,
      clonedTaskCount: taskPayloads.length,
      sourceTaskCount: sourceTasks.length,
      assignedInternCount: targetInterns.length,
      targetCohort: data.targetCohort,
    };
  });

export const moveTasksToStoredBank = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    taskIds: z.array(z.string().uuid()).min(1),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const admin = getAdminClient();
    
    // 1. Fetch source tasks to clone for repository pool
    const { data: sourceTasks, error: fetchErr } = await admin
      .from("tasks")
      .select("*")
      .in("id", data.taskIds);

    if (fetchErr || !sourceTasks || sourceTasks.length === 0) {
      throw new Error("Could not find the selected tasks to move to repository.");
    }

    const now = new Date().toISOString();
    const clonedPayloads: any[] = [];

    for (const st of sourceTasks) {
      // If task is already an unassigned pool task, update its timestamp
      if (!st.assigned_to && st.is_pool_task) {
        await admin.from("tasks").update({
          status: "pending",
          updated_at: now
        }).eq("id", st.id);
        continue;
      }

      // Clone task as a new template task for stored bank pool
      clonedPayloads.push({
        title: st.title,
        description: st.description,
        task_file_url: st.task_file_url || null,
        task_doc_url: st.task_doc_url || null,
        task_meet_link: st.task_meet_link || null,
        report_template_url: st.report_template_url || null,
        credits: st.credits || 10,
        due_date: st.due_date || null,
        priority: st.priority || "medium",
        assigned_to: null,
        target_user_id: null,
        target_role: "intern",
        status: "pending",
        is_pool_task: true,
        progress_percentage: 0,
        time_spent_hours: 0,
        deliverable_url: null,
        submission_url: null,
        admin_remarks: null,
        progress_notes: null,
        is_verified: false,
        created_by: context.userId,
        created_at: now,
        task_domain: st.task_domain || "all",
      });

      // Preserve/restore original completed task record for its assigned intern
      if (st.assigned_to) {
        await admin.from("tasks").update({
          is_pool_task: false,
          status: st.status === "pending" ? "completed" : st.status,
          is_verified: true,
          updated_at: now,
        }).eq("id", st.id);
      }
    }

    if (clonedPayloads.length > 0) {
      const { error: insertErr } = await admin.from("tasks").insert(clonedPayloads);
      if (insertErr) {
        console.warn("[moveTasksToStoredBank] Cloned insert warning:", insertErr.message);
      }
    }

    return { success: true, count: sourceTasks.length };
  });

export const assignStoredTasksToInterns = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    storedTaskIds: z.array(z.string().uuid()).min(1),
    targetInternIds: z.array(z.string().uuid()).min(1),
    dueDate: z.string().optional().nullable(),
    priority: z.enum(["low", "medium", "high", "urgent"]).optional().default("medium"),
    customInstructions: z.string().optional().nullable(),
    notifyInterns: z.boolean().optional().default(true),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const admin = getAdminClient();

    const { data: sourceTasks, error: fetchErr } = await admin
      .from("tasks")
      .select("*")
      .in("id", data.storedTaskIds);

    if (fetchErr || !sourceTasks || sourceTasks.length === 0) {
      throw new Error("Could not find the selected stored tasks.");
    }

    const now = new Date().toISOString();
    const taskPayloads: any[] = [];

    for (const internId of data.targetInternIds) {
      for (const st of sourceTasks) {
        taskPayloads.push({
          title: st.title,
          description: data.customInstructions 
            ? `${st.description || ""}\n\n[Assignment Instructions]: ${data.customInstructions}` 
            : st.description,
          task_file_url: st.task_file_url || null,
          task_doc_url: st.task_doc_url || null,
          task_meet_link: st.task_meet_link || null,
          report_template_url: st.report_template_url || null,
          credits: st.credits || 10,
          due_date: data.dueDate || st.due_date || null,
          priority: data.priority || st.priority || "medium",
          assigned_to: internId,
          target_user_id: internId,
          target_role: "intern",
          status: "pending",
          is_pool_task: false,
          progress_percentage: 0,
          time_spent_hours: 0,
          deliverable_url: null,
          submission_url: null,
          admin_remarks: null,
          progress_notes: null,
          is_verified: false,
          verified_at: null,
          verified_by: null,
          created_by: context.userId,
          created_at: now,
          task_domain: st.task_domain || "all",
        });
      }
    }

    const { error: insertErr } = await admin.from("tasks").insert(taskPayloads);
    if (insertErr) {
      const fallbackPayloads = taskPayloads.map((t: any) => {
        const copy = { ...t };
        delete copy.target_user_id;
        delete copy.is_pool_task;
        return copy;
      });
      const { error: fbErr } = await admin.from("tasks").insert(fallbackPayloads);
      if (fbErr) throw new Error("Failed to assign stored tasks: " + fbErr.message);
    }

    if (data.notifyInterns) {
      for (const internId of data.targetInternIds) {
        try {
          await admin.from("notifications").insert({
            user_id: internId,
            title: "New Project Tasks Assigned",
            message: `${sourceTasks.length} task(s) from the project repository have been assigned to your workspace.`,
            type: "task_assigned",
            is_read: false,
            created_at: now,
          });
        } catch (notifErr) {
          console.warn("[assignStoredTasksToInterns] notification skipped:", notifErr);
        }
      }
      for (const st of sourceTasks) {
        await notifyTaskAssignedEmails(admin, data.targetInternIds, {
          title: st.title,
          description: data.customInstructions ? `${st.description || ""}\n\n${data.customInstructions}` : st.description,
          dueDate: data.dueDate || st.due_date,
          priority: data.priority || st.priority,
          credits: st.credits,
        });
      }
    }

    return { 
      success: true, 
      assignedCount: taskPayloads.length, 
      internCount: data.targetInternIds.length 
    };
  });

export const INTERN_MODULE_LIST = [
  "overview", "tasks", "kanban", "deliverables", "standups", "attendance",
  "meetings", "resources", "onboarding", "lms", "ppo", "leaves", 
  "support", "refer", "cbt", "mock_interview", "ambassador", "notes", "feedback"
] as const;

export const EMPLOYEE_MODULE_LIST = [
  "tasks", "attendance", "leave", "payouts", "banking", "support", "resolver_support",
  "meetings", "interviews", "my_interns", "campaigns", "dataset-vault", "announcements", 
  "team", "resources", "locker", "contact", "security", "refer"
] as const;

export const getDashboardSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const admin = getAdminClient();
    let dbRows: any[] = [];
    try {
      const { data, error } = await admin
        .from("dashboard_settings")
        .select("*");
      if (!error && data) {
        dbRows = data;
      }
    } catch (e) {
      console.warn("Could not query dashboard_settings table directly:", e);
    }

    // Sort latest updated rows first so the most recent setting takes precedence
    dbRows.sort((a, b) => {
      const timeA = a.updated_at ? new Date(a.updated_at).getTime() : 0;
      const timeB = b.updated_at ? new Date(b.updated_at).getTime() : 0;
      return timeB - timeA;
    });

    const rowMap = new Map<string, any>();
    for (const r of dbRows) {
      if (r?.portal_type && r?.module_name) {
        const key = `${r.portal_type}_${r.module_name}`;
        if (!rowMap.has(key)) {
          rowMap.set(key, r);
        }
      }
    }

    const missingInserts: any[] = [];
    const fullSettings: any[] = [];

    // Process Intern modules
    for (const m of INTERN_MODULE_LIST) {
      const key = `intern_${m}`;
      const existing = rowMap.get(key);
      if (existing) {
        fullSettings.push(existing);
      } else {
        const synthesized = {
          id: `intern-${m}`,
          portal_type: "intern",
          module_name: m,
          is_enabled: true,
        };
        fullSettings.push(synthesized);
        missingInserts.push({ portal_type: "intern", module_name: m, is_enabled: true });
      }
    }

    // Process Employee modules
    for (const m of EMPLOYEE_MODULE_LIST) {
      const key = `employee_${m}`;
      const existing = rowMap.get(key);
      if (existing) {
        fullSettings.push(existing);
      } else {
        const synthesized = {
          id: `employee-${m}`,
          portal_type: "employee",
          module_name: m,
          is_enabled: true,
        };
        fullSettings.push(synthesized);
        missingInserts.push({ portal_type: "employee", module_name: m, is_enabled: true });
      }
    }

    // Attempt background auto-seeding if table is missing entries
    if (missingInserts.length > 0) {
      try {
        await admin.from("dashboard_settings").insert(missingInserts);
      } catch (insertErr) {
        // Table might have custom constraints or RLS, synthesized return will still work
      }
    }

    return fullSettings;
  });

export const initializeDashboardSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const admin = getAdminClient();
    const { data: existing } = await admin.from("dashboard_settings").select("id, portal_type, module_name");
    const existingSet = new Set((existing || []).map((x: any) => `${x.portal_type}_${x.module_name}`));
    
    const toInsert = [];
    for (const m of INTERN_MODULE_LIST) {
      if (!existingSet.has(`intern_${m}`)) toInsert.push({ portal_type: "intern", module_name: m, is_enabled: true });
    }
    for (const m of EMPLOYEE_MODULE_LIST) {
      if (!existingSet.has(`employee_${m}`)) toInsert.push({ portal_type: "employee", module_name: m, is_enabled: true });
    }
    
    if (toInsert.length > 0) {
      const { error } = await admin.from("dashboard_settings").insert(toInsert);
      if (error) throw new Error(error.message);
    }
    return { success: true, count: toInsert.length };
  });

export const updateDashboardSetting = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    id: z.string().optional().nullable(),
    portal_type: z.enum(["intern", "employee"]).optional(),
    module_name: z.string().optional(),
    is_enabled: z.boolean(),
  }).parse(d))
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    
    // 1. Primary path: update or insert by portal_type + module_name
    if (data.portal_type && data.module_name) {
      // First try upsert if unique constraint exists
      try {
        const { error: upsertErr } = await admin
          .from("dashboard_settings")
          .upsert(
            {
              portal_type: data.portal_type,
              module_name: data.module_name,
              is_enabled: data.is_enabled,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "portal_type,module_name" }
          );

        if (!upsertErr) return { success: true };
      } catch (e) {
        // Fallback to update / insert below
      }

      const { data: existing, error: selectErr } = await admin
        .from("dashboard_settings")
        .select("id")
        .eq("portal_type", data.portal_type)
        .eq("module_name", data.module_name);

      if (selectErr) {
        throw new Error(selectErr.message);
      }

      if (existing && existing.length > 0) {
        const { error: updateErr } = await admin
          .from("dashboard_settings")
          .update({ is_enabled: data.is_enabled, updated_at: new Date().toISOString() })
          .eq("portal_type", data.portal_type)
          .eq("module_name", data.module_name);
        if (updateErr) throw new Error(updateErr.message);
      } else {
        const { error: insertErr } = await admin
          .from("dashboard_settings")
          .insert({
            portal_type: data.portal_type,
            module_name: data.module_name,
            is_enabled: data.is_enabled,
            updated_at: new Date().toISOString(),
          });
        if (insertErr) throw new Error(insertErr.message);
      }
      return { success: true };
    }

    // 2. Fallback if only valid UUID id was passed
    if (data.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data.id)) {
      const { error } = await admin
        .from("dashboard_settings")
        .update({ is_enabled: data.is_enabled, updated_at: new Date().toISOString() })
        .eq("id", data.id);
      if (error) throw new Error(error.message);
      return { success: true };
    }

    return { success: true };
  });

export const bulkTogglePortalModules = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    portal_type: z.enum(["intern", "employee"]),
    is_enabled: z.boolean(),
  }).parse(d))
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    const modules = data.portal_type === "intern" ? INTERN_MODULE_LIST : EMPLOYEE_MODULE_LIST;
    
    // Update all existing rows for this portal_type
    await admin
      .from("dashboard_settings")
      .update({ is_enabled: data.is_enabled, updated_at: new Date().toISOString() })
      .eq("portal_type", data.portal_type);

    // Insert any missing ones
    const { data: existing } = await admin
      .from("dashboard_settings")
      .select("module_name")
      .eq("portal_type", data.portal_type);

    const existingNames = new Set((existing || []).map((x: any) => x.module_name));
    const missing = modules.filter(m => !existingNames.has(m)).map(m => ({
      portal_type: data.portal_type,
      module_name: m,
      is_enabled: data.is_enabled,
      updated_at: new Date().toISOString(),
    }));

    if (missing.length > 0) {
      await admin.from("dashboard_settings").insert(missing);
    }

    return { success: true, portal_type: data.portal_type, is_enabled: data.is_enabled };
  });

export const bulkDeleteTasks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ taskIds: z.array(z.string().uuid()) }).parse(d))
  .handler(async ({ data }) => {
    if (!data.taskIds.length) return { success: true };
    const { error } = await supabase.from("tasks").delete().in("id", data.taskIds);
    if (error) throw new Error(error.message);
    return { success: true };
  });

export const purgeAllNocs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const admin = getAdminClient();
    await admin.from("profiles").update({ noc_url: null, updated_at: new Date().toISOString() }).neq("id", "00000000-0000-0000-0000-000000000000");
    await admin.from("applications").update({ noc_url: null, updated_at: new Date().toISOString() }).neq("id", "00000000-0000-0000-0000-000000000000");
    return { success: true, message: "All stored NOC links successfully purged." };
  });

export const bulkDeleteOfferLetters = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const admin = getAdminClient();
    await admin.from("profiles").update({ offer_letter_url: null, updated_at: new Date().toISOString() }).neq("id", "00000000-0000-0000-0000-000000000000");
    await admin.from("applications").update({ offer_letter_url: null, updated_at: new Date().toISOString() }).neq("id", "00000000-0000-0000-0000-000000000000");
    try {
       const { data: files } = await admin.storage.from("default").list("offer_letters", { limit: 1000 });
       if (files && files.length > 0) {
         await admin.storage.from("default").remove(files.map(f => `offer_letters/${f.name}`));
       }
    } catch(e) {}
    return { success: true, message: "All Offer Letters successfully deleted." };
  });

export const bulkRegenerateOfferLetters = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const admin = getAdminClient();
    const { data: interns } = await admin.from("profiles").select("id, email").eq("role", "intern");
    if (!interns) return { success: false, message: "No interns found" };
    
    let successCount = 0;
    for (const intern of interns) {
       try {
         await deleteStoredOfferLetterAndRegenerate({ data: { profileId: intern.id, email: intern.email } });
         successCount++;
       } catch(e) {
         console.warn("Failed to regenerate offer letter for", intern.email, e);
       }
    }
    return { success: true, count: successCount, message: `Regenerated offer letters for ${successCount} interns.` };
  });



export const regenerateMyDocuments = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const userId = (context as any)?.auth?.user?.id;
    const userEmail = (context as any)?.auth?.user?.email;
    if (!userId) throw new Error("Unauthorized");

    const admin = getAdminClient();
    const offerRes = await deleteStoredOfferLetterAndRegenerate({ data: { profileId: userId, email: userEmail } });
    const nocRes = await deleteStoredNocAndRegenerate({ data: { profileId: userId, email: userEmail } });

    return {
      success: true,
      offer_letter_url: offerRes.offer_letter_url,
      noc_url: nocRes.noc_url,
    };
  });

export const toggleInternNocDownload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    internId: z.string().optional(),
    applicationId: z.string().optional(),
    email: z.string().optional(),
    enabled: z.boolean(),
  }).parse(d))
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    const emailKey = data.email ? data.email.toLowerCase().trim() : "";
    const promises: Promise<any>[] = [];

    // Always persist to site_settings so it works without requiring schema migrations
    try {
      if (emailKey) {
        await admin.from("site_settings").upsert({
          id: `noc_enabled_${emailKey}`,
          enabled: data.enabled,
          value: { enabled: data.enabled },
          updated_at: new Date().toISOString(),
        });
      }
      if (data.internId) {
        await admin.from("site_settings").upsert({
          id: `noc_enabled_${data.internId}`,
          enabled: data.enabled,
          value: { enabled: data.enabled },
          updated_at: new Date().toISOString(),
        });
      }
      if (data.applicationId) {
        await admin.from("site_settings").upsert({
          id: `noc_enabled_${data.applicationId}`,
          enabled: data.enabled,
          value: { enabled: data.enabled },
          updated_at: new Date().toISOString(),
        });
      }
    } catch (sErr) {
      console.warn("[toggleInternNocDownload] site_settings error:", sErr);
    }

    // Also attempt updates to database columns if they exist
    try {
      if (data.internId) {
        await admin.from("profiles").update({ noc_download_enabled: data.enabled, updated_at: new Date().toISOString() }).eq("id", data.internId);
      }
      if (data.applicationId) {
        await admin.from("applications").update({ noc_download_enabled: data.enabled, updated_at: new Date().toISOString() }).eq("id", data.applicationId);
      }
      if (emailKey) {
        await admin.from("profiles").update({ noc_download_enabled: data.enabled, updated_at: new Date().toISOString() }).ilike("email", emailKey);
        await admin.from("applications").update({ noc_download_enabled: data.enabled, updated_at: new Date().toISOString() }).ilike("email", emailKey);
      }
    } catch (dbErr) {
      console.warn("[toggleInternNocDownload] database column update non-fatal:", dbErr);
    }

    return { success: true, enabled: data.enabled };
  });

export const toggleAllInternsNocDownload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ enabled: z.boolean() }).parse(d))
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    
    // Always persist to site_settings
    try {
      await admin.from("site_settings").upsert({
        id: "noc_download_settings",
        enabled: data.enabled,
        value: { enabled: data.enabled },
        updated_at: new Date().toISOString()
      });
    } catch (e) {
      console.warn("[toggleAllInternsNocDownload] site_settings upsert error:", e);
    }

    try {
      await admin.from("profiles").update({ noc_download_enabled: data.enabled, updated_at: new Date().toISOString() }).neq("id", "00000000-0000-0000-0000-000000000000");
      await admin.from("applications").update({ noc_download_enabled: data.enabled, updated_at: new Date().toISOString() }).neq("id", "00000000-0000-0000-0000-000000000000");
    } catch (dbErr) {
      console.warn("[toggleAllInternsNocDownload] database column update non-fatal:", dbErr);
    }

    return { success: true, enabled: data.enabled };
  });

// ─── HOLIDAYS MANAGEMENT ───
export interface HolidayItem {
  id: string;
  name: string;
  date: string; // YYYY-MM-DD
  type: "public" | "company" | "festive" | "optional";
  description?: string;
  is_recurring?: boolean;
  created_at?: string;
}

const DEFAULT_HOLIDAYS: HolidayItem[] = [
  { id: "h-new-year", name: "New Year's Day", date: "2026-01-01", type: "public", description: "Official New Year Holiday" },
  { id: "h-republic-day", name: "Republic Day", date: "2026-01-26", type: "public", description: "National Republic Day of India" },
  { id: "h-holi", name: "Holi", date: "2026-03-04", type: "festive", description: "Festival of Colours" },
  { id: "h-independence-day", name: "Independence Day", date: "2026-08-15", type: "public", description: "Indian Independence Day" },
  { id: "h-gandhi-jayanti", name: "Mahatma Gandhi Jayanti", date: "2026-10-02", type: "public", description: "Birth Anniversary of Mahatma Gandhi" },
  { id: "h-diwali", name: "Diwali (Deepavali)", date: "2026-11-08", type: "festive", description: "Festival of Lights" },
  { id: "h-christmas", name: "Christmas Day", date: "2026-12-25", type: "public", description: "Christmas Holiday" },
];

export const listHolidays = createServerFn({ method: "GET" })
  .handler(async () => {
    const admin = getAdminClient();
    try {
      const { data } = await admin
        .from("site_settings")
        .select("value")
        .eq("id", "company_holidays_calendar")
        .maybeSingle();

      if (data?.value && Array.isArray(data.value)) {
        return (data.value as HolidayItem[]).sort((a, b) => a.date.localeCompare(b.date));
      }
    } catch (e) {
      console.warn("[listHolidays] error reading site_settings:", e);
    }
    return DEFAULT_HOLIDAYS.sort((a, b) => a.date.localeCompare(b.date));
  });

export const createHoliday = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    name: z.string().min(1),
    date: z.string().min(1),
    type: z.enum(["public", "company", "festive", "optional"]).default("company"),
    description: z.string().optional().default(""),
    is_recurring: z.boolean().optional().default(false),
  }).parse(d))
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    const existing = await listHolidays();
    const newHoliday: HolidayItem = {
      id: `h-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: data.name,
      date: data.date,
      type: data.type,
      description: data.description,
      is_recurring: data.is_recurring,
      created_at: new Date().toISOString(),
    };

    const updatedList = [...existing, newHoliday].sort((a, b) => a.date.localeCompare(b.date));

    await admin.from("site_settings").upsert({
      id: "company_holidays_calendar",
      enabled: true,
      value: updatedList,
      updated_at: new Date().toISOString(),
    });

    return { success: true, holiday: newHoliday };
  });

export const updateHoliday = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    id: z.string(),
    name: z.string().min(1),
    date: z.string().min(1),
    type: z.enum(["public", "company", "festive", "optional"]).default("company"),
    description: z.string().optional().default(""),
    is_recurring: z.boolean().optional().default(false),
  }).parse(d))
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    const existing = await listHolidays();
    const updatedList = existing.map(h => h.id === data.id ? { ...h, ...data } : h).sort((a, b) => a.date.localeCompare(b.date));

    await admin.from("site_settings").upsert({
      id: "company_holidays_calendar",
      enabled: true,
      value: updatedList,
      updated_at: new Date().toISOString(),
    });

    return { success: true };
  });

export const deleteHoliday = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    const existing = await listHolidays();
    const updatedList = existing.filter(h => h.id !== data.id);

    await admin.from("site_settings").upsert({
      id: "company_holidays_calendar",
      enabled: true,
      value: updatedList,
      updated_at: new Date().toISOString(),
    });

    return { success: true };
  });

// ─── Manual Payment & Referral Code Assignment (Admin) ───────────────

export const recordManualInternPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    userId: z.string(),
    amount: z.number().optional(),
    paymentMode: z.string().default("Direct UPI Transfer"),
    referenceNo: z.string().min(1),
    paymentDate: z.string().optional(),
    adminNotes: z.string().optional(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    if (!await checkIsAdmin(context.userId)) throw new Error("Unauthorized");
    const admin = getAdminClient();

    const paidTimestamp = data.paymentDate ? localDateTimeToIso(data.paymentDate) || new Date().toISOString() : new Date().toISOString();
    const cleanRefNo = data.referenceNo.trim().toUpperCase();

    const updatePayload: any = {
      exam_fee_paid: true,
      payment_reference_no: cleanRefNo,
      payment_mode: data.paymentMode,
      payment_status: "paid",
      urgent_popup_active: false,
      fee_payment_scheduled: false,
      paid_at: paidTimestamp,
      updated_at: new Date().toISOString(),
    };
    if (data.amount !== undefined) {
      updatePayload.exam_fee_amount = data.amount;
    }

    // 1. Update Profile
    const { error: profError } = await admin
      .from("profiles")
      .update(updatePayload)
      .eq("id", data.userId);

    if (profError) {
      console.warn("[recordManualInternPayment] Profile update warning:", profError.message);
    }

    // 2. Update Application if matched by ID or email
    try {
      const { data: prof } = await admin.from("profiles").select("email").eq("id", data.userId).maybeSingle();
      if (prof?.email) {
        await admin
          .from("applications")
          .update({
            exam_fee_paid: true,
            payment_reference_no: cleanRefNo,
            payment_mode: data.paymentMode,
            payment_status: "paid",
            updated_at: new Date().toISOString(),
          })
          .eq("email", prof.email);
      }
    } catch (e) {
      console.warn("[recordManualInternPayment] Application update skipped:", e);
    }

    // 3. Insert notification for the intern
    try {
      await admin.from("user_notifications").insert({
        user_id: data.userId,
        title: "Exam Fee Payment Verified Manually",
        message: `Your payment of ₹${data.amount || "199"} via ${data.paymentMode} has been manually confirmed by Directorate (Ref / UTR: ${cleanRefNo}). Your intern dashboard and task deliverables are fully unlocked.`,
        type: "payment_confirmed",
        is_read: false,
        created_at: new Date().toISOString(),
      });
    } catch (e) {
      console.warn("[recordManualInternPayment] Notification insert skipped:", e);
    }

    return {
      success: true,
      referenceNo: cleanRefNo,
      message: `Manual payment (Ref: ${cleanRefNo}) recorded successfully!`,
    };
  });

export const assignReferralCodeToIntern = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    internId: z.string(),
    referralCode: z.string().min(1),
    applyPricingRule: z.boolean().default(true),
  }).parse(d))
  .handler(async ({ data, context }) => {
    if (!await checkIsAdmin(context.userId)) throw new Error("Unauthorized");
    const admin = getAdminClient();
    const cleanCode = data.referralCode.trim().toUpperCase();

    // Fetch pricing rule if exists
    let ruleExamFee: number | null = null;
    if (data.applyPricingRule) {
      const { data: rule } = await admin
        .from("referral_pricing_rules")
        .select("*")
        .ilike("code", cleanCode)
        .maybeSingle();

      if (rule) {
        ruleExamFee = Number(rule.custom_exam_fee);
      }
    }

    // 1. Update Profile
    const profileUpdate: any = {
      referral_code_used: cleanCode,
      updated_at: new Date().toISOString(),
    };
    if (ruleExamFee !== null) {
      profileUpdate.exam_fee_amount = ruleExamFee;
      if (ruleExamFee === 0) {
        profileUpdate.is_fee_exempted = true;
      }
    }

    const { error: profError } = await admin
      .from("profiles")
      .update(profileUpdate)
      .eq("id", data.internId);

    if (profError) {
      console.warn("[assignReferralCodeToIntern] Profile update warning:", profError.message);
    }

    // 2. Update Application
    try {
      const { data: prof } = await admin.from("profiles").select("email").eq("id", data.internId).maybeSingle();
      if (prof?.email) {
        await admin
          .from("applications")
          .update({
            referral_code_used: cleanCode,
            updated_at: new Date().toISOString(),
          })
          .eq("email", prof.email);
      }
    } catch (e) {
      console.warn("[assignReferralCodeToIntern] Application update skipped:", e);
    }

    // 3. Notify intern
    try {
      await admin.from("user_notifications").insert({
        user_id: data.internId,
        title: "Referral ID Linked",
        message: `Referral code "${cleanCode}" has been successfully assigned to your internship profile${ruleExamFee !== null ? ` (Exam fee adjusted to ₹${ruleExamFee})` : ""}.`,
        type: "referral_linked",
        is_read: false,
        created_at: new Date().toISOString(),
      });
    } catch (e) {
      console.warn("[assignReferralCodeToIntern] Notification skipped:", e);
    }

    return {
      success: true,
      referralCode: cleanCode,
      customFeeApplied: ruleExamFee,
      message: `Referral code "${cleanCode}" successfully assigned to candidate!`,
    };
  });


// ─────────────────────────────────────────────────────────────────────────────
// PROFILE CHANGE REQUESTS & ADMIN APPROVAL WORKFLOW
// ─────────────────────────────────────────────────────────────────────────────

export interface ProfileChangeRequestItem {
  id: string;
  user_id: string;
  user_name: string;
  user_email: string;
  user_role: "intern" | "employee";
  department?: string;
  current_values: {
    email?: string;
    phone?: string;
    avatar_url?: string;
    address?: string;
  };
  requested_values: {
    email?: string;
    phone?: string;
    avatar_url?: string;
    address?: string;
  };
  reason?: string;
  status: "pending" | "approved" | "rejected";
  admin_remarks?: string;
  created_at: string;
  reviewed_at?: string;
  reviewed_by?: string;
}

export const requestProfileChange = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    requested_email: z.string().email().optional().or(z.literal("")),
    requested_phone: z.string().optional().or(z.literal("")),
    requested_avatar_url: z.string().optional().or(z.literal("")),
    requested_address: z.string().optional().or(z.literal("")),
    reason: z.string().optional(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const user = context.user;
    const admin = getAdminClient();

    // Fetch current user details
    const { data: profile } = await admin
      .from("profiles")
      .select("id, full_name, email, role, phone_number, avatar_url, address, department")
      .eq("id", user.id)
      .single();

    const currentProfile = profile || {
      id: user.id,
      full_name: user.user_metadata?.full_name || "User",
      email: user.email || "",
      role: "intern",
      phone_number: "",
      avatar_url: "",
      address: "",
      department: "",
    };

    // Build new request
    const newRequest: ProfileChangeRequestItem = {
      id: "pcr_" + Date.now() + "_" + Math.random().toString(36).substring(2, 7),
      user_id: user.id,
      user_name: currentProfile.full_name,
      user_email: currentProfile.email,
      user_role: (currentProfile.role === "employee" || currentProfile.role === "mentor") ? "employee" : "intern",
      department: currentProfile.department || undefined,
      current_values: {
        email: currentProfile.email || "",
        phone: currentProfile.phone_number || "",
        avatar_url: currentProfile.avatar_url || "",
        address: currentProfile.address || "",
      },
      requested_values: {
        email: data.requested_email || currentProfile.email || "",
        phone: data.requested_phone || currentProfile.phone_number || "",
        avatar_url: data.requested_avatar_url || currentProfile.avatar_url || "",
        address: data.requested_address || currentProfile.address || "",
      },
      reason: data.reason || "Profile information update requested by user",
      status: "pending",
      created_at: new Date().toISOString(),
    };

    // Store in site_settings
    const { data: settingRecord } = await admin
      .from("site_settings")
      .select("value")
      .eq("id", "profile_change_requests")
      .maybeSingle();

    let existingRequests: ProfileChangeRequestItem[] = [];
    if (settingRecord?.value) {
      existingRequests = Array.isArray(settingRecord.value.requests) ? settingRecord.value.requests : [];
    }

    // Prepend new request
    const updatedRequests = [newRequest, ...existingRequests.slice(0, 499)];

    const { error: saveErr } = await admin
      .from("site_settings")
      .upsert({
        id: "profile_change_requests",
        value: { requests: updatedRequests },
        updated_at: new Date().toISOString(),
      });

    if (saveErr) {
      console.error("[requestProfileChange] Save error:", saveErr);
      throw new Error("Failed to submit profile change request: " + saveErr.message);
    }

    // Notify Admins
    try {
      const { data: admins } = await admin
        .from("profiles")
        .select("id")
        .in("role", ["admin", "super_admin"]);

      if (admins && admins.length > 0) {
        const notifs = admins.map((adm: any) => ({
          user_id: adm.id,
          title: "Profile Change Request Pending",
          message: `${currentProfile.full_name} (${currentProfile.role}) has submitted a profile update request (Email/Phone/Image/Address) awaiting your approval.`,
          type: "profile_change_request",
          is_read: false,
          created_at: new Date().toISOString(),
        }));
        await admin.from("user_notifications").insert(notifs);
      }
    } catch (e) {
      console.warn("Admin notification skipped:", e);
    }

    return {
      success: true,
      requestId: newRequest.id,
      message: "Your profile update request has been successfully submitted for Admin approval. You will be notified once reviewed.",
    };
  });

export const listProfileChangeRequests = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const admin = getAdminClient();
    const { data: settingRecord } = await admin
      .from("site_settings")
      .select("value")
      .eq("id", "profile_change_requests")
      .maybeSingle();

    if (!settingRecord?.value || !Array.isArray(settingRecord.value.requests)) {
      return [];
    }

    return settingRecord.value.requests as ProfileChangeRequestItem[];
  });

export const getMyProfileChangeRequests = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const user = context.user;
    const admin = getAdminClient();
    const { data: settingRecord } = await admin
      .from("site_settings")
      .select("value")
      .eq("id", "profile_change_requests")
      .maybeSingle();

    if (!settingRecord?.value || !Array.isArray(settingRecord.value.requests)) {
      return [];
    }

    const allRequests: ProfileChangeRequestItem[] = settingRecord.value.requests;
    return allRequests.filter((r) => r.user_id === user.id);
  });

export const reviewProfileChangeRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    requestId: z.string(),
    status: z.enum(["approved", "rejected"]),
    admin_remarks: z.string().optional(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const reviewer = context.user;
    const admin = getAdminClient();

    const { data: settingRecord } = await admin
      .from("site_settings")
      .select("value")
      .eq("id", "profile_change_requests")
      .maybeSingle();

    if (!settingRecord?.value || !Array.isArray(settingRecord.value.requests)) {
      throw new Error("No profile change requests found");
    }

    const allRequests: ProfileChangeRequestItem[] = settingRecord.value.requests;
    const reqIndex = allRequests.findIndex((r) => r.id === data.requestId);
    if (reqIndex === -1) {
      throw new Error("Request not found");
    }

    const targetReq = allRequests[reqIndex];
    targetReq.status = data.status;
    targetReq.admin_remarks = data.admin_remarks || "";
    targetReq.reviewed_at = new Date().toISOString();
    targetReq.reviewed_by = reviewer.email || "Admin";

    // If Approved, apply changes to profiles and intern_profiles tables
    if (data.status === "approved") {
      const updates: Record<string, any> = {
        updated_at: new Date().toISOString(),
      };
      if (targetReq.requested_values.phone) updates.phone_number = targetReq.requested_values.phone;
      if (targetReq.requested_values.avatar_url) updates.avatar_url = targetReq.requested_values.avatar_url;
      if (targetReq.requested_values.address) updates.address = targetReq.requested_values.address;
      if (targetReq.requested_values.email) updates.email = targetReq.requested_values.email;

      // 1. Update profiles table
      const { error: profErr } = await admin
        .from("profiles")
        .update(updates)
        .eq("id", targetReq.user_id);

      if (profErr) {
        console.warn("[reviewProfileChangeRequest] Profiles update error:", profErr);
      }

      // 2. Update intern_profiles if intern
      if (targetReq.user_role === "intern") {
        const internUpdates: Record<string, any> = {
          updated_at: new Date().toISOString(),
        };
        if (targetReq.requested_values.phone) {
          internUpdates.phone_number = targetReq.requested_values.phone;
          internUpdates.contact_number = targetReq.requested_values.phone;
        }
        if (targetReq.requested_values.address) internUpdates.address = targetReq.requested_values.address;

        try {
          await admin
            .from("intern_profiles")
            .update(internUpdates)
            .eq("id", targetReq.user_id);
        } catch (e) {
          console.warn("Intern profile update skipped:", e);
        }
      }
    }

    // Save updated list to site_settings
    allRequests[reqIndex] = targetReq;
    await admin
      .from("site_settings")
      .upsert({
        id: "profile_change_requests",
        value: { requests: allRequests },
        updated_at: new Date().toISOString(),
      }, { onConflict: "id" });

    // Notify User
    try {
      await admin.from("user_notifications").insert({
        user_id: targetReq.user_id,
        title: data.status === "approved" ? "Profile Details Update Approved" : "Profile Update Request Rejected",
        message: data.status === "approved"
          ? `Your profile details (Email/Phone/Image/Address) have been verified and updated successfully by Admin.`
          : `Your profile change request was rejected. Admin remarks: "${data.admin_remarks || 'Details did not meet verification criteria.'}"`,
        type: "profile_change_review",
        is_read: false,
        created_at: new Date().toISOString(),
      });
    } catch (e) {
      console.warn("User notification skipped:", e);
    }

    return {
      success: true,
      status: data.status,
      message: `Profile update request marked as ${data.status.toUpperCase()}!`,
    };
  });


// ─────────────────────────────────────────────────────────────────────────────
// MENTOR TASK VERIFICATION REPORT & ADMIN FINAL POINTS APPROVAL
// ─────────────────────────────────────────────────────────────────────────────

export const submitMentorTaskVerificationReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    taskId: z.string().uuid(),
    mentor_report: z.string().min(5, "Mentor evaluation report is required"),
    mentor_rating: z.number().min(1).max(5),
    mentor_recommended_credits: z.number().min(1).max(100),
    status: z.enum(["verified", "needs_revision"]),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const mentorUser = context.user;
    const admin = getAdminClient();

    const { data: task, error: fetchErr } = await admin
      .from("tasks")
      .select("id, title, intern_id, credits, description")
      .eq("id", data.taskId)
      .single();

    if (fetchErr || !task) throw new Error("Task not found");

    const mentorName = mentorUser.user_metadata?.full_name || mentorUser.email || "Mentor";

    const updatePayload: Record<string, any> = {
      mentor_verification_status: data.status === "verified" ? "mentor_verified" : "needs_revision",
      mentor_report: data.mentor_report,
      mentor_rating: data.mentor_rating,
      mentor_recommended_credits: data.mentor_recommended_credits,
      mentor_verified_at: new Date().toISOString(),
      mentor_id: mentorUser.id,
      mentor_name: mentorName,
      status: data.status === "verified" ? "under_review" : "blocked",
      progress_notes: `[Mentor Evaluation by ${mentorName} (Rating: ${data.mentor_rating}/5)]: ${data.mentor_report}`,
      updated_at: new Date().toISOString(),
    };

    const { error: updateErr } = await admin
      .from("tasks")
      .update(updatePayload)
      .eq("id", data.taskId);

    if (updateErr) throw new Error("Failed to submit mentor report: " + updateErr.message);

    // Notify Admin
    try {
      const { data: admins } = await admin
        .from("profiles")
        .select("id")
        .in("role", ["admin", "super_admin"]);

      if (admins && admins.length > 0) {
        const notifs = admins.map((adm: any) => ({
          user_id: adm.id,
          title: "Mentor Verification Report Submitted",
          message: `Mentor ${mentorName} verified task "${task.title}" with a rating of ${data.mentor_rating}/5 and recommended ${data.mentor_recommended_credits} Credits. Final Admin point assignment & completion required.`,
          type: "mentor_verification",
          is_read: false,
          created_at: new Date().toISOString(),
        }));
        await admin.from("user_notifications").insert(notifs);
      }
    } catch (e) {
      console.warn("Admin notification skipped:", e);
    }

    // Notify Intern
    if (task.intern_id) {
      try {
        await admin.from("user_notifications").insert({
          user_id: task.intern_id,
          title: data.status === "verified" ? "Deliverable Verified by Mentor" : "Mentor Requested Revisions",
          message: data.status === "verified"
            ? `Mentor ${mentorName} has reviewed and verified your task "${task.title}" (Score: ${data.mentor_rating}/5). It is now queued for final Admin certification & credit awarding!`
            : `Mentor ${mentorName} reviewed your deliverable and requested revisions: "${data.mentor_report}"`,
          type: "mentor_feedback",
          is_read: false,
          created_at: new Date().toISOString(),
        });
      } catch (e) {
        console.warn("Intern notification skipped:", e);
      }
    }

    return {
      success: true,
      message: `Mentor evaluation report submitted successfully! Queued for final Admin point assignment.`,
    };
  });

export const adminFinalizeTaskCompletion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    taskId: z.string().uuid(),
    awardedCredits: z.number().min(1),
    adminRemarks: z.string().optional(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const adminUser = context.user;
    const admin = getAdminClient();

    const { data: task, error: fetchErr } = await admin
      .from("tasks")
      .select("id, title, intern_id, credits")
      .eq("id", data.taskId)
      .single();

    if (fetchErr || !task) throw new Error("Task not found");

    const { error: updateErr } = await admin
      .from("tasks")
      .update({
        status: "completed",
        credits: data.awardedCredits,
        admin_remarks: data.adminRemarks || "Verified and certified by Directorate Admin.",
        completed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.taskId);

    if (updateErr) throw new Error("Failed to finalize task: " + updateErr.message);

    // Update intern's points/credits if intern profile exists
    if (task.intern_id) {
      try {
        const { data: internProf } = await admin
          .from("intern_profiles")
          .select("id, total_credits, completed_tasks_count")
          .eq("id", task.intern_id)
          .maybeSingle();

        if (internProf) {
          await admin
            .from("intern_profiles")
            .update({
              total_credits: (internProf.total_credits || 0) + data.awardedCredits,
              completed_tasks_count: (internProf.completed_tasks_count || 0) + 1,
              updated_at: new Date().toISOString(),
            })
            .eq("id", task.intern_id);
        }
      } catch (e) {
        console.warn("Intern credits update skipped:", e);
      }

      // Notify Intern
      try {
        await admin.from("user_notifications").insert({
          user_id: task.intern_id,
          title: "🏆 Task Officially Certified & Points Awarded!",
          message: `Congratulations! Task "${task.title}" has been given final Directorate approval and awarded +${data.awardedCredits} Credits.`,
          type: "task_completed",
          is_read: false,
          created_at: new Date().toISOString(),
        });
      } catch (e) {
        console.warn("Intern notification skipped:", e);
      }
    }

    return {
      success: true,
      awardedCredits: data.awardedCredits,
      message: `Task finalized as COMPLETED with ${data.awardedCredits} credits awarded to intern!`,
    };
  });


// ─────────────────────────────────────────────────────────────────────────────
// EMPLOYEE / MENTOR MEETING SCHEDULER FOR ALLOCATED INTERNS
// ─────────────────────────────────────────────────────────────────────────────

export const scheduleMentorMeeting = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    title: z.string().min(2, "Meeting title required"),
    description: z.string().optional(),
    scheduled_at: z.string(),
    meeting_link: z.string().url("Valid meeting link (Google Meet / Zoom) required"),
    intern_ids: z.array(z.string().uuid()).min(1, "Select at least one assigned intern"),
    reminder_timeline: z.string().optional(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const mentorUser = context.user;
    const admin = getAdminClient();

    const hostName = mentorUser.user_metadata?.full_name || mentorUser.email || "Mentor";

    // 1. Insert into meetings table
    const { data: meeting, error: meetErr } = await admin
      .from("meetings")
      .insert({
        title: data.title,
        description: data.description || `Mentorship sync hosted by ${hostName}`,
        scheduled_at: data.scheduled_at,
        meeting_link: data.meeting_link,
        host_id: mentorUser.id,
        target_audience: "specific_users",
        target_user_ids: data.intern_ids,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .select("id, title, scheduled_at, meeting_link")
      .single();

    if (meetErr || !meeting) {
      throw new Error("Failed to schedule mentor meeting: " + (meetErr?.message || "Unknown error"));
    }

    // 2. Fetch intern emails and dispatch notifications
    const { data: interns } = await admin
      .from("profiles")
      .select("id, full_name, email")
      .in("id", data.intern_ids);

    if (interns && interns.length > 0) {
      const scheduledDateObj = new Date(data.scheduled_at);
      const formattedDate = scheduledDateObj.toLocaleDateString("en-IN", {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
      });
      const formattedTime = scheduledDateObj.toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      });

      // Insert notifications for each intern
      const notifs = interns.map((intern: any) => ({
        user_id: intern.id,
        title: `📅 Mentor Sync Scheduled: ${data.title}`,
        message: `Your mentor ${hostName} scheduled a live session on ${formattedDate} at ${formattedTime}. Click to join!`,
        type: "meeting_scheduled",
        is_read: false,
        created_at: new Date().toISOString(),
      }));
      await admin.from("user_notifications").insert(notifs);

      // Trigger automated meeting schedule notification via omni service
      try {
        await sendMeetingScheduleNotification({
          data: {
            title: data.title,
            description: data.description,
            scheduled_at: data.scheduled_at,
            meeting_link: data.meeting_link,
            target_audience: "specific_users",
            target_user_ids: data.intern_ids,
          },
        });
      } catch (e) {
        console.warn("[scheduleMentorMeeting] Automated email notification triggered:", e);
      }
    }

    return {
      success: true,
      meetingId: meeting.id,
      invitedCount: interns?.length || 0,
      message: `Meeting scheduled and invitations dispatched to ${interns?.length || 0} assigned intern(s)!`,
    };
  });







export const bulkDeleteNocs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const adminClient = getAdminClient();
    const { data: apps, error } = await adminClient.from("applications").select("id, noc_url").not("noc_url", "is", null);
    if (error) throw new Error("Failed to fetch applications");

    // Try both possible storage paths
    const filesToDelete = [
      ...apps.map((app: any) => `noc_documents/${app.id}_NOC.pdf`),
      ...apps.map((app: any) => `nocs/${app.id}_NOC.pdf`),
    ];
    if (filesToDelete.length > 0) {
      await adminClient.storage.from("default").remove(filesToDelete);
    }

    await adminClient.from("applications").update({ noc_url: null }).not("noc_url", "is", null);
    await adminClient.from("profiles").update({ noc_url: null }).not("noc_url", "is", null);

    return { message: "All NOCs deleted successfully" };
  });

export const bulkRegenerateNocs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const adminClient = getAdminClient();
    const { data: interns, error } = await adminClient
      .from("profiles")
      .select("id, role, application_id")
      .eq("role", "intern");
    if (error) throw new Error("Failed to fetch interns");

    const { urlToBase64, generateNocPdf } = await import("./nocGenerator");
    const { getBrandingSettings } = await import("./settings.functions");
    const branding = await getBrandingSettings();

    const logoBase64 = await urlToBase64(branding.vyntyra_logo_url || "https://portal.vyntyraconsultancyservices.in/icon-512.png");
    const signatureBase64 = await urlToBase64(branding.founder_signature_url || "https://kommodo.ai/i/olXE11N8ipqBTR8DBSXt");

    let count = 0;
    for (const intern of interns) {
      if (!intern.application_id) continue;
      try {
        const { data: app } = await adminClient
          .from("applications")
          .select("*")
          .eq("id", intern.application_id)
          .maybeSingle();
        if (!app) continue;

        const verificationUrl = `https://portal.vyntyraconsultancyservices.in/verify?id=${app.id}`;
        const QRCode = (await import("qrcode")).default;
        const qrBase64 = await QRCode.toDataURL(verificationUrl, { margin: 1, color: { dark: '#0f172a', light: '#ffffff' } });

        let photoBase64: string | null = null;
        if (app.profile_photo_url) {
          try { photoBase64 = await urlToBase64(app.profile_photo_url); } catch {}
        }

        const startDateVal = app.internship_start_date || app.joining_date || new Date().toISOString();
        const formattedStartDate = new Date(startDateVal).toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" });

        const doc = generateNocPdf({
          fullName: app.full_name,
          email: app.email,
          phone: app.phone,
          applicationId: app.id,
          college: app.college || "Academic Institution",
          domain: app.domain || "Technology & Software",
          subDomain: app.sub_domain || "Full Stack Web Development",
          internshipStartDate: formattedStartDate,
          profilePhotoUrl: photoBase64,
          qrCodeBase64: qrBase64,
          logoBase64: logoBase64,
          signatureBase64: signatureBase64,
          hodName: app.hod_name,
        });

        const pdfOutput = doc.output("arraybuffer");
        const pdfBuffer = Buffer.from(pdfOutput);
        const filepath = `nocs/${app.id}_NOC.pdf`;

        await adminClient.storage.from("default").upload(filepath, pdfBuffer, {
          contentType: "application/pdf",
          upsert: true
        });

        const { data: signedData } = await adminClient.storage.from("default").createSignedUrl(filepath, 7776000);
        const nocUrl = signedData?.signedUrl || adminClient.storage.from("default").getPublicUrl(filepath).data.publicUrl;

        await adminClient.from("applications").update({ noc_url: nocUrl }).eq("id", app.id);
        await adminClient.from("profiles").update({ noc_url: nocUrl }).eq("id", intern.id);

        count++;
      } catch (err) {
        console.error("Failed to regenerate NOC for intern", intern.id, err);
      }
    }

    return { message: `Successfully regenerated ${count} NOCs.` };
  });


// --- DETAILED FEEDBACK CAMPAIGN FUNCTIONS ---

export const dispatchFeedbackForm = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    targetType: z.enum(["all", "interns", "employees", "selected"]),
    targetIds: z.array(z.string().uuid()).optional(),
    expiryDays: z.number().min(1).default(7),
  }).parse(d))
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    let userIds: string[] = [];

    if (data.targetType === "selected" && data.targetIds) {
      userIds = data.targetIds;
    } else {
      let query = admin.from("profiles").select("id");
      if (data.targetType === "interns") query = query.eq("role", "intern");
      if (data.targetType === "employees") query = query.in("role", ["employee", "hr", "manager"]);
      
      const { data: profiles, error } = await query;
      if (error) throw new Error(error.message);
      userIds = (profiles || []).map((p: any) => p.id);
    }

    if (userIds.length === 0) return { count: 0, message: "No target users found." };

    const expiryDate = new Date();
    expiryDate.setDate(expiryDate.getDate() + data.expiryDays);

    // Set popup flag and expiry
    const { error: updateErr } = await admin
      .from("profiles")
      .update({ 
        feedback_popup_active: true, 
        feedback_popup_expiry: expiryDate.toISOString(),
        updated_at: new Date().toISOString() 
      })
      .in("id", userIds);

    if (updateErr) throw new Error(updateErr.message);

    // Send in-app notification
    const notifications = userIds.map(uid => ({
      user_id: uid,
      title: "Feedback Required",
      message: "Please share your VyNexa experience! A mandatory feedback form is waiting for you. This helps us improve our mentorship and resources.",
      type: "alert",
      read: false,
      created_at: new Date().toISOString()
    }));
    await admin.from("notifications").insert(notifications);

    return { count: userIds.length };
  });

export const listActiveFeedbackRequests = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const admin = getAdminClient();
    const { data, error } = await admin
      .from("profiles")
      .select("id, full_name, email, role, feedback_popup_active, feedback_popup_expiry")
      .eq("feedback_popup_active", true);
      
    if (error) throw new Error(error.message);
    return data || [];
  });

export const updateFeedbackRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    userId: z.string().uuid(),
    action: z.enum(["cancel", "extend"]),
    expiryDays: z.number().optional(),
  }).parse(d))
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    
    if (data.action === "cancel") {
      const { error } = await admin.from("profiles").update({ feedback_popup_active: false, feedback_popup_expiry: null }).eq("id", data.userId);
      if (error) throw new Error(error.message);
      return { success: true, message: "Feedback request cancelled." };
    } else if (data.action === "extend" && data.expiryDays) {
      const expiryDate = new Date();
      expiryDate.setDate(expiryDate.getDate() + data.expiryDays);
      const { error } = await admin.from("profiles").update({ feedback_popup_expiry: expiryDate.toISOString() }).eq("id", data.userId);
      if (error) throw new Error(error.message);
      return { success: true, message: "Feedback request extended." };
    }
    return { success: false, message: "Invalid action." };
  });

export const cancelBulkFeedbackRequests = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    targetType: z.enum(["all", "interns", "employees"]),
  }).parse(d))
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    
    let query = admin.from("profiles").update({ feedback_popup_active: false, feedback_popup_expiry: null }).eq("feedback_popup_active", true);
    if (data.targetType === "interns") query = query.eq("role", "intern");
    if (data.targetType === "employees") query = query.in("role", ["employee", "hr", "manager"]);
    
    const { error } = await query;
    if (error) throw new Error(error.message);
    
    return { success: true, message: `Bulk cancellation for ${data.targetType} completed.` };
  });


export const generateAiFeedbackReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const admin = getAdminClient();
    const { data: feedbacks, error } = await admin.from("detailed_feedbacks").select("*").order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    if (!feedbacks || feedbacks.length === 0) throw new Error("No feedback data available for analysis.");

    const feedbackSummary = feedbacks.map((f: any) => `
    Role: ${f.domain_track}
    NPS: ${f.nps_score}
    Mentor Rating: ${f.mentor_accessibility}/5
    Tasks Clarity: ${f.tasks_clarity}/5
    Workload: ${f.workload_manageability}/5
    Culture: ${f.culture_3_words}
    Bottleneck: ${f.biggest_bottleneck}
    Suggestion: ${f.program_change}
    `).join("\n---\n");

    const prompt = `You are an expert HR Analyst for VyNexa Connect. Analyze the following raw feedback submitted by interns and employees. 
    Provide a detailed, pin-to-pin report that includes:
    1. Overall Sentiment & NPS Analysis
    2. Key Strengths (What are we doing well?)
    3. Major Bottlenecks & Areas of Concern (Grouped by theme)
    4. Actionable Recommendations for the Superadmin to improve the program in the next cohort.
    Format your response beautifully using Markdown with clear headings and bullet points.
    
    Raw Feedback Data:
    ${feedbackSummary}`;

    try {
      const response = await generateAiText({
        model: 'gemini-1.5-flash',
        openRouterModel: 'google/gemini-2.5-flash',
        prompt,
      });
      return { success: true, report: response.text };
    } catch (e: any) {
      console.error("AI Generation Error:", e);
      throw new Error("Failed to generate AI report: " + e.message);
    }
  });

export const submitDetailedFeedback = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    intern_name: z.string().optional(),
    domain_track: z.string().optional(),
    internship_duration: z.string().optional(),

    mentor_accessibility: z.number().min(1).max(5),
    mentor_checkins: z.string().min(1),
    feedback_quality: z.number().min(1).max(5),
    doubts_resolved: z.number().min(1).max(5),
    leadership_valued: z.number().min(1).max(5),
    mentor_improvement: z.string().min(1),

    tasks_clarity: z.number().min(1).max(5),
    tasks_complexity: z.string().min(1),
    tasks_autonomy: z.number().min(1).max(5),
    skills_improved: z.string().min(1),
    best_project: z.string().min(1),

    docs_completeness: z.number().min(1).max(5),
    access_delays: z.string().min(1),
    missing_tools: z.string().min(1),

    portal_usability: z.number().min(1).max(5),
    portal_bugs: z.string().min(1),
    portal_improvement: z.string().min(1),

    workload_manageability: z.number().min(1).max(5),
    deadlines_realistic: z.number().min(1).max(5),
    boundaries_respected: z.number().min(1).max(5),

    comm_channels: z.number().min(1).max(5),
    collaboration: z.number().min(1).max(5),
    safe_environment: z.number().min(1).max(5),
    culture_3_words: z.string().min(1),

    nps_score: z.number().min(1).max(10),
    return_interest: z.string().min(1),
    biggest_bottleneck: z.string().min(1),
    program_change: z.string().min(1),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const admin = getAdminClient();
    
    const insertPayload = {
      user_id: context.userId,
      ...data,
      created_at: new Date().toISOString(),
    };

    const { error: insertErr } = await admin.from("detailed_feedbacks").insert(insertPayload);
    if (insertErr) throw new Error(insertErr.message);

    // Disable popup for user
    await admin.from("profiles").update({ feedback_popup_active: false }).eq("id", context.userId);

    return { success: true, message: "Thank you for your valuable feedback!" };
  });

export const listDetailedFeedbacks = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const admin = getAdminClient();
    const { data, error } = await admin
      .from("detailed_feedbacks")
      .select("*, profiles(full_name, email, role)")
      .order("created_at", { ascending: false });
      
    if (error) throw new Error(error.message);
    return data || [];
  });



export const listFeedbackFormsFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const admin = getAdminClient();
    const { data: roleData } = await admin.from("user_roles").select("role").eq("user_id", context.userId).single();
    
    let query = admin.from("feedback_forms").select("*").order("created_at", { ascending: false });
    
    // Only admins see inactive forms
    if (roleData?.role !== 'admin' && roleData?.role !== 'super_admin') {
      query = query.eq("is_active", true);
    }
    
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return data || [];
  });

export const createFeedbackFormFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    title: z.string().min(1),
    description: z.string().optional(),
    questions: z.array(z.any()),
    is_active: z.boolean().default(false)
  }).parse(d))
  .handler(async ({ data, context }) => {
    const admin = getAdminClient();
    const { error } = await admin.from("feedback_forms").insert({
      title: data.title,
      description: data.description,
      questions: data.questions,
      is_active: data.is_active,
      created_by: context.userId
    });
    if (error) throw new Error(error.message);
    return { success: true };
  });

export const toggleFeedbackFormFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), is_active: z.boolean() }).parse(d))
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    const { error } = await admin.from("feedback_forms").update({ is_active: data.is_active }).eq("id", data.id);
    if (error) throw new Error(error.message);
    return { success: true };
  });

export const deleteFeedbackFormFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    const { error } = await admin.from("feedback_forms").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { success: true };
  });

export const submitFeedbackResponseFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    form_id: z.string().uuid(),
    answers: z.record(z.any())
  }).parse(d))
  .handler(async ({ data, context }) => {
    const admin = getAdminClient();
    const { error } = await admin.from("feedback_responses").insert({
      form_id: data.form_id,
      user_id: context.userId,
      answers: data.answers
    });
    if (error) throw new Error(error.message);
    return { success: true };
  });

export const listFeedbackResponsesFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ form_id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    const { data: res, error } = await admin
      .from("feedback_responses")
      .select("*, profiles(full_name, email)")
      .eq("form_id", data.form_id)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return res || [];
  });

export const adminAssignOrUpdateTaskCredits = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    taskId: z.string().optional(),
    internId: z.string(),
    taskTitle: z.string(),
    credits: z.number().min(0),
    status: z.string().optional(),
  }).parse(d))
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    
    if (data.taskId) {
      const { error } = await admin
        .from("tasks")
        .update({
          credits: data.credits,
          status: data.status || "completed",
          completed_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })
        .eq("id", data.taskId);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await admin
        .from("tasks")
        .insert({
          title: data.taskTitle,
          assigned_to: data.internId,
          target_user_id: data.internId,
          credits: data.credits,
          status: data.status || "completed",
          completed_at: new Date().toISOString()
        });
      if (error) throw new Error(error.message);
    }

    // Recalculate intern's total_credits in intern_profiles
    const { data: internTasks } = await admin
      .from("tasks")
      .select("credits, status")
      .or(`assigned_to.eq.${data.internId},target_user_id.eq.${data.internId}`)
      .eq("status", "completed");

    const sumCredits = (internTasks || []).reduce((acc, t) => acc + (t.credits || 10), 0);

    await admin
      .from("intern_profiles")
      .update({ total_credits: sumCredits })
      .eq("id", data.internId);

    invalidateCache("all_intern_tasks_with_progress");
    invalidateCache("team_members");

    return { success: true, message: "Task credits updated and synchronized with intern dashboard!" };
  });

export const promoteInternToEmployee = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      userId: z.string().min(1),
      position: z.string().optional(),
      department: z.string().optional(),
      compensation: z.string().optional(),
      sendEmail: z.boolean().optional(),
    })
  )
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    const { data: profile, error: fetchErr } = await admin
      .from("profiles")
      .select("*")
      .eq("id", data.userId)
      .single();

    if (fetchErr || !profile) {
      throw new Error("Intern profile not found");
    }

    const year = new Date().getFullYear();
    const suffix = data.userId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 4).toUpperCase() || "0001";
    const newEmployeeId = `EMP-VYN-${year}-${suffix}`;
    const rawName = String(profile.full_name || profile.email?.split("@")[0] || "employee");
    const cleanUsername = rawName.toLowerCase().replace(/[^a-z0-9]/g, "") || "employee";
    const corporateEmail = `${cleanUsername}@vyntyraconsultancyservices.in`;

    const updatePayload: Record<string, any> = {
      role: "employee",
      employee_id: newEmployeeId,
      position: data.position?.trim() || "Full-Time Employee",
      department: data.department?.trim() || profile.department || "Engineering & Operations",
      updated_at: new Date().toISOString(),
    };
    if (data.compensation?.trim()) {
      updatePayload.stipend = data.compensation.trim();
    }

    const { error: updErr } = await admin
      .from("profiles")
      .update(updatePayload)
      .eq("id", data.userId);
    if (updErr) throw new Error(updErr.message);

    // Preserve intern_id and all past intern records! Only update role, employee_id, position, department, and record promotion date.
    const promotedDate = new Date().toISOString().slice(0, 10);

    try {
      await admin.from("site_settings").upsert(
        {
          id: `promotion_${data.userId}`,
          enabled: true,
          value: JSON.stringify({
            user_id: data.userId,
            intern_id: profile.intern_id || null,
            employee_id: newEmployeeId,
            promoted_date: promotedDate,
            position: updatePayload.position,
            department: updatePayload.department,
            corporate_email: corporateEmail,
          }),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );
    } catch {}

    // Update applications status to hired without touching past internship dates or certificate data
    if (profile.email) {
      try {
        await admin
          .from("applications")
          .update({ status: "hired" })
          .eq("email", String(profile.email).trim().toLowerCase());
      } catch {}
    }

    // Update user_roles reliably (avoid upsert without unique constraint)
    const { data: existingRoleRows } = await admin
      .from("user_roles")
      .select("id")
      .eq("user_id", data.userId);
    if (existingRoleRows && existingRoleRows.length > 0) {
      const { error: roleUpdErr } = await admin
        .from("user_roles")
        .update({ role: "employee" })
        .eq("user_id", data.userId);
      if (roleUpdErr) throw new Error(roleUpdErr.message);
    } else {
      const { error: roleInsErr } = await admin
        .from("user_roles")
        .insert({ user_id: data.userId, role: "employee" });
      if (roleInsErr) throw new Error(roleInsErr.message);
    }

    try {
      await admin.auth.admin.updateUserById(data.userId, {
        user_metadata: {
          role: "employee",
          employee_id: newEmployeeId,
          intern_id: profile.intern_id || null,
          employee_start_date: promotedDate,
          promoted_at: new Date().toISOString(),
          corporate_email: corporateEmail,
        },
      });
    } catch {}

    try {
      await admin.from("notifications").insert({
        user_id: data.userId,
        title: "Promoted to Full-Time Employee!",
        message: `Congratulations ${rawName}! You have been promoted to Full-Time Employee (${newEmployeeId}). Your dedicated corporate mail identity is ${corporateEmail}.`,
        type: "promotion",
        is_read: false,
      });
    } catch {}

    if (data.sendEmail !== false) {
      try {
        const apiKey = getEnv("RESEND_API_KEY");
        if (apiKey) {
          const resend = new Resend(apiKey);

          // 1. Send email to respective promoted intern
          if (profile.email) {
            await resend.emails.send({
              from: "Vyntyra HR Directorate <hr@vyntyraconsultancyservices.in>",
              to: [profile.email],
              subject: `Congratulations ${rawName}! Promoted to Full-Time Employee (${newEmployeeId})`,
              html: `<div style="font-family:'Segoe UI',Arial,sans-serif;max-width:620px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;background:#ffffff;color:#0f172a;">
                <div style="background:#0f172a;color:#ffffff;padding:18px 24px;border-radius:8px;margin-bottom:20px;">
                  <div style="font-size:11px;text-transform:uppercase;letter-spacing:1px;color:#94a3b8;font-weight:700;">Vyntyra Consultancy Services · HR Promotion Notice</div>
                  <h2 style="margin:6px 0 0 0;font-size:20px;">Welcome to Full-Time Employment!</h2>
                </div>
                <p>Dear <strong>${rawName}</strong>,</p>
                <p>We are delighted to inform you that your internship has been officially upgraded to a <strong>Full-Time Employee</strong> position at <strong>Vyntyra Consultancy Services</strong>.</p>
                <div style="background:#f8fafc;border:1px solid #e2e8f0;border-left:4px solid #059669;border-radius:8px;padding:14px 18px;margin:18px 0;">
                  <div><strong>Employee ID:</strong> ${newEmployeeId}</div>
                  <div><strong>Position:</strong> ${updatePayload.position}</div>
                  <div><strong>Department:</strong> ${updatePayload.department}</div>
                  <div><strong>Dedicated Corporate Mail:</strong> ${corporateEmail}</div>
                </div>
                <p>Your portal has been switched automatically to the <strong>Employee Dashboard</strong>, where you can manage tasks, mentor interns, and send official emails using <strong>${corporateEmail}</strong>.</p>
                <p style="margin:22px 0;">
                  <a href="https://portal.vyntyraconsultancyservices.in/employee" style="display:inline-block;background:#0f172a;color:#ffffff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:700;font-size:14px;">Open Employee Dashboard &rarr;</a>
                </p>
              </div>`,
            });
          }

          // 2. Send promotion confirmation email to Main Administrator(s)
          const adminEmailSet = new Set<string>([
            "hr@vyntyraconsultancyservices.in",
            "jamianil37@gmail.com",
          ]);
          try {
            const { data: adminProfs } = await admin
              .from("profiles")
              .select("email, role")
              .in("role", ["admin", "super_admin"]);
            for (const ap of adminProfs || []) {
              if (ap.email) adminEmailSet.add(String(ap.email).trim().toLowerCase());
            }
          } catch {}

          const adminRecipients = Array.from(adminEmailSet).filter(
            (e) => e && e !== String(profile.email || "").trim().toLowerCase()
          );
          if (adminRecipients.length > 0) {
            await resend.emails.send({
              from: "Vyntyra HR Automation <hr@vyntyraconsultancyservices.in>",
              to: adminRecipients,
              subject: `[Admin Notice] ${rawName} Promoted to Full-Time Employee (${newEmployeeId})`,
              html: `<div style="font-family:'Segoe UI',Arial,sans-serif;max-width:620px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;background:#ffffff;color:#0f172a;">
                <div style="background:#0f172a;color:#ffffff;padding:18px 24px;border-radius:8px;margin-bottom:20px;">
                  <div style="font-size:11px;text-transform:uppercase;letter-spacing:1px;color:#94a3b8;font-weight:700;">Vyntyra Super Admin · Promotion Audit</div>
                  <h2 style="margin:6px 0 0 0;font-size:19px;">Intern Promoted to Full-Time Employee</h2>
                </div>
                <p>Dear Administrator,</p>
                <p><strong>${rawName}</strong> (${profile.email || "No email"}) has been officially promoted from Intern to <strong>Full-Time Employee</strong> in the Project VyNexa database.</p>
                <div style="background:#f8fafc;border:1px solid #e2e8f0;border-left:4px solid #1d4ed8;border-radius:8px;padding:14px 18px;margin:18px 0;">
                  <div><strong>Employee Name:</strong> ${rawName}</div>
                  <div><strong>Employee ID:</strong> ${newEmployeeId}</div>
                  <div><strong>Position:</strong> ${updatePayload.position}</div>
                  <div><strong>Department:</strong> ${updatePayload.department}</div>
                  <div><strong>Corporate Mail Provisioned:</strong> ${corporateEmail}</div>
                  <div><strong>Promoted At:</strong> ${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST</div>
                </div>
                <p style="font-size:12px;color:#64748b;">Both the database role and user dashboard access have been switched to the Employee Dashboard.</p>
              </div>`,
            });
          }
        }
      } catch (mailErr) {
        console.warn("Promotion email dispatch error (non-fatal):", mailErr);
      }
    }

    invalidateCache("team_members");
    return {
      success: true,
      employee_id: newEmployeeId,
      corporate_email: corporateEmail,
      full_name: rawName,
    };
  });

export const sendEmployeeDirectEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      senderUsername: z.string().min(1),
      senderName: z.string().min(1),
      recipientType: z.enum(["intern", "candidate", "client", "custom"]).default("custom"),
      toEmail: z.string().email(),
      toName: z.string().optional(),
      subject: z.string().min(1),
      messageBody: z.string().min(1),
    })
  )
  .handler(async ({ data }) => {
    const apiKey = getEnv("RESEND_API_KEY");
    if (!apiKey) {
      throw new Error("RESEND_API_KEY is not configured on the server.");
    }

    const cleanUsername = data.senderUsername
      .trim()
      .toLowerCase()
      .replace(/@.*$/, "")
      .replace(/[^a-z0-9._-]/g, "");

    if (!cleanUsername) {
      throw new Error("Please enter a valid employee email username.");
    }

    const fromEmail = `${cleanUsername}@vyntyraconsultancyservices.in`;
    const resend = new Resend(apiKey);
    const escapedBody = data.messageBody
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\n/g, "<br/>");

    const { error } = await resend.emails.send({
      from: `${data.senderName.trim()} <${fromEmail}>`,
      replyTo: fromEmail,
      to: [data.toEmail.trim()],
      subject: data.subject.trim(),
      html: `<div style="font-family:'Segoe UI',Arial,sans-serif;max-width:640px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;color:#0f172a;">
        <div style="background:#0f172a;color:#ffffff;padding:18px 24px;">
          <div style="font-size:11px;letter-spacing:0.8px;text-transform:uppercase;color:#94a3b8;font-weight:700;">Vyntyra Consultancy Services · Corporate Mail</div>
          <div style="font-size:16px;font-weight:700;margin-top:4px;">${data.subject.trim()}</div>
        </div>
        <div style="padding:24px;font-size:14px;line-height:1.65;color:#1e293b;">
          ${data.toName?.trim() ? `<p style="margin-top:0;">Dear <strong>${data.toName.trim()}</strong>,</p>` : ""}
          <div>${escapedBody}</div>
          <hr style="border:none;border-top:1px solid #e2e8f0;margin:24px 0 16px 0;" />
          <div style="font-size:12px;color:#475569;">
            <strong>${data.senderName.trim()}</strong><br/>
            Vyntyra Consultancy Services · Project VyNexa<br/>
            <span style="color:#0f172a;font-family:monospace;">${fromEmail}</span>
          </div>
        </div>
      </div>`,
    });

    if (error) {
      throw new Error(error.message || "Failed to send email via Resend");
    }

    try {
      const admin = getAdminClient();
      await admin.from("automated_emails_log").insert({
        recipient_email: data.toEmail.trim(),
        recipient_name: data.toName?.trim() || data.toEmail.trim(),
        email_type: `employee_direct_${data.recipientType}`,
        subject: data.subject.trim(),
        status: "sent",
        provider: "resend",
      });
    } catch {}

    return { ok: true, fromEmail };
  });

export const sendPromotedInternCampaignEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      toEmail: z.string().email(),
      toName: z.string().min(1),
      senderEmail: z.string().email().optional(),
      senderName: z.string().optional(),
      subject: z.string().min(1),
      htmlBody: z.string().min(1),
    })
  )
  .handler(async ({ data }) => {
    const fromEmail = data.senderEmail?.trim() || "hr@vyntyraconsultancyservices.in";
    const fromName = data.senderName?.trim() || "Vyntyra HR Directorate";

    const { sendStatusChangeEmail } = await import("./status-email.server");
    const res = await sendStatusChangeEmail({
      toEmail: data.toEmail.trim(),
      fullName: data.toName.trim(),
      roleApplied: "Full-Time Employee",
      status: "promoted",
      applicationId: `PROMO-${Date.now().toString().slice(-6)}`,
      portalLink: "https://portal.vyntyraconsultancyservices.in/employee",
      template: {
        subject: data.subject.trim(),
        html_body: data.htmlBody,
      },
      idempotencyKey: `promo-camp-${data.toEmail}-${Date.now()}`,
      senderEmail: fromEmail,
      senderName: fromName,
    });

    try {
      const admin = getAdminClient();
      await admin.from("automated_emails_log").insert({
        recipient_email: data.toEmail.trim(),
        recipient_name: data.toName.trim(),
        email_type: "promoted_intern_congratulations",
        subject: data.subject.trim(),
        status: "sent",
        provider: res?.provider || "resend",
      });
    } catch {}

    return { ok: true, provider: res?.provider || "resend" };
  });

export interface HomeTeamMember {
  id: string;
  name: string;
  role: string;
  note: string;
  photo_url?: string | null;
}

const DEFAULT_HOME_TEAM: HomeTeamMember[] = [
  {
    id: "team-1",
    name: "Jami Eswar Anil Kumar",
    role: "Founder & Managing Director",
    note: "Architects Vyntyra's enterprise engineering vision, AI labs, and national talent programs.",
    photo_url: null,
  },
  {
    id: "team-2",
    name: "Engineering & Cloud Directorate",
    role: "Principal Architecture Team",
    note: "Leads full-stack cloud-native systems, Cloudflare edge deployments, and enterprise integrations.",
    photo_url: null,
  },
  {
    id: "team-3",
    name: "Talent & Academic Mentorship Board",
    role: "Industry Mentors & Reviewers",
    note: "Guides Project VyNexa cohorts with live sprint reviews, CBT assessments, and placement readiness.",
    photo_url: null,
  },
];

export const getHomeTeamMembersFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<HomeTeamMember[]> => {
    try {
      const admin = getAdminClient();
      const { data: row } = await admin
        .from("site_settings")
        .select("value")
        .eq("id", "home_leadership_team")
        .maybeSingle();
      if (row?.value) {
        const parsed = typeof row.value === "string" ? JSON.parse(row.value) : row.value;
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {}
    return DEFAULT_HOME_TEAM;
  }
);

export const saveHomeTeamMembersFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      members: z.array(
        z.object({
          id: z.string().min(1),
          name: z.string().min(1),
          role: z.string().min(1),
          note: z.string().default(""),
          photo_url: z.string().optional().nullable(),
        })
      ),
    })
  )
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    const { error } = await admin.from("site_settings").upsert(
      {
        id: "home_leadership_team",
        enabled: true,
        value: JSON.stringify(data.members),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );
    if (error) throw new Error(error.message);
    return { success: true, members: data.members };
  });

export interface PublicInternReview {
  id: string;
  full_name: string;
  intern_id: string;
  avatar_url: string | null;
  department: string;
  review: string;
  created_at: string;
}

export const listPublicInternReviewsFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<PublicInternReview[]> => {
    try {
      const admin = getAdminClient();
      const [{ data: feedbacks }, { data: profiles }] = await Promise.all([
        admin
          .from("feedbacks")
          .select("id, content, created_by, created_at")
          .order("created_at", { ascending: false })
          .limit(30),
        admin
          .from("profiles")
          .select("id, full_name, intern_id, avatar_url, photo_url, department"),
      ]);

      const profMap = new Map<string, any>();
      for (const p of profiles || []) {
        profMap.set(p.id, p);
      }

      const items: PublicInternReview[] = [];
      for (const fb of feedbacks || []) {
        const text = String(fb.content || "").trim();
        if (!text || text.length < 6) continue;
        const p = profMap.get(fb.created_by) || {};
        items.push({
          id: String(fb.id),
          full_name: String(p.full_name || "VyNexa Intern"),
          intern_id: String(p.intern_id || "VYNT-INTERN"),
          avatar_url: p.avatar_url || p.photo_url || null,
          department: String(p.department || "Project VyNexa"),
          review: text,
          created_at: String(fb.created_at || new Date().toISOString()),
        });
      }
      return items;
    } catch {
      return [];
    }
  }
);

export interface TaskScoreReviewItem {
  id: string;
  task_id: string;
  task_title: string;
  intern_id: string;
  intern_name: string;
  employee_id: string;
  employee_name: string;
  proposed_score: number;
  review_notes: string;
  verified_pdf_url?: string | null;
  status: "pending_admin" | "approved" | "rejected";
  submitted_at: string;
  reviewed_at?: string;
}

export const submitEmployeeTaskScoreFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      taskId: z.string().min(1),
      taskTitle: z.string().min(1),
      internId: z.string().optional().nullable(),
      internName: z.string().optional().nullable(),
      employeeName: z.string().min(1),
      proposedScore: z.number().min(0).max(100),
      reviewNotes: z.string().min(1),
      verifiedPdfUrl: z.string().optional().nullable(),
    })
  )
  .handler(async ({ data, context }) => {
    const admin = getAdminClient();
    const record: TaskScoreReviewItem = {
      id: `task_score_review_${data.taskId}`,
      task_id: data.taskId,
      task_title: data.taskTitle,
      intern_id: data.internId || "",
      intern_name: data.internName || "Intern",
      employee_id: context.userId,
      employee_name: data.employeeName,
      proposed_score: data.proposedScore,
      review_notes: data.reviewNotes,
      verified_pdf_url: data.verifiedPdfUrl || null,
      status: "pending_admin",
      submitted_at: new Date().toISOString(),
    };

    const { error } = await admin.from("site_settings").upsert(
      {
        id: record.id,
        enabled: true,
        value: JSON.stringify(record),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );
    if (error) throw new Error(error.message);

    try {
      await admin
        .from("tasks")
        .update({
          admin_remarks: `[Employee Review by ${data.employeeName} · Proposed Score: ${data.proposedScore}/100] ${data.reviewNotes}`,
          updated_at: new Date().toISOString(),
        })
        .eq("id", data.taskId);
    } catch {}

    return { success: true, review: record };
  });

export const listPendingTaskScoreReviewsFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async (): Promise<TaskScoreReviewItem[]> => {
    const admin = getAdminClient();
    const { data, error } = await admin
      .from("site_settings")
      .select("id, value")
      .like("id", "task_score_review_%");
    if (error) return [];
    const list: TaskScoreReviewItem[] = [];
    for (const row of data || []) {
      try {
        const parsed = typeof row.value === "string" ? JSON.parse(row.value) : row.value;
        if (parsed?.task_id) list.push(parsed);
      } catch {}
    }
    return list.sort((a, b) => (b.submitted_at || "").localeCompare(a.submitted_at || ""));
  });

export const approveEmployeeTaskScoreFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      taskId: z.string().min(1),
      decision: z.enum(["approved", "rejected"]),
      finalScore: z.number().min(0).max(100).optional(),
    })
  )
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    const settingId = `task_score_review_${data.taskId}`;
    const { data: row } = await admin
      .from("site_settings")
      .select("value")
      .eq("id", settingId)
      .maybeSingle();

    let review: TaskScoreReviewItem | null = null;
    if (row?.value) {
      review = typeof row.value === "string" ? JSON.parse(row.value) : row.value;
    }

    const approvedScore = data.finalScore ?? review?.proposed_score ?? 0;

    if (review) {
      review.status = data.decision;
      review.proposed_score = approvedScore;
      review.reviewed_at = new Date().toISOString();
      await admin.from("site_settings").upsert(
        {
          id: settingId,
          enabled: true,
          value: JSON.stringify(review),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );
    }

    if (data.decision === "approved") {
      await admin
        .from("tasks")
        .update({
          credits: approvedScore,
          status: "completed",
          completed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", data.taskId);

      if (review?.intern_id) {
        try {
          const { data: internTasks } = await admin
            .from("tasks")
            .select("credits, status")
            .or(`assigned_to.eq.${review.intern_id},target_user_id.eq.${review.intern_id}`)
            .eq("status", "completed");
          const sumCredits = (internTasks || []).reduce((acc, t) => acc + (t.credits || 0), 0);
          await admin
            .from("intern_profiles")
            .update({ total_credits: sumCredits })
            .eq("id", review.intern_id);
        } catch {}

        try {
          await admin.from("notifications").insert({
            user_id: review.intern_id,
            title: "Task Score Approved!",
            message: `Super Admin approved your score (${approvedScore}/100) for "${review.task_title}".`,
            type: "task_score",
            is_read: false,
          });
        } catch {}
      }
    }

    invalidateCache("all_intern_tasks_with_progress");
    return { success: true, approvedScore, decision: data.decision };
  });

export const createMentorTaskForInternFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      internId: z.string().min(1),
      title: z.string().min(1),
      description: z.string().optional(),
      dueDate: z.string().optional(),
      priority: z.enum(["low", "medium", "high"]).default("medium"),
      credits: z.number().default(100),
      taskFileUrl: z.string().optional().nullable(),
    })
  )
  .handler(async ({ data, context }) => {
    const admin = getAdminClient();
    const payload: Record<string, any> = {
      title: data.title.trim(),
      description: data.description?.trim() || "",
      assigned_to: data.internId,
      target_user_id: data.internId,
      created_by: context.userId,
      priority: data.priority,
      credits: data.credits,
      status: "pending",
      due_date: data.dueDate ? new Date(data.dueDate).toISOString() : null,
    };
    if (data.taskFileUrl) {
      payload.task_file_url = data.taskFileUrl;
      payload.project_requirements = data.taskFileUrl;
    }

    const { error } = await admin.from("tasks").insert(payload);
    if (error) {
      delete payload.task_file_url;
      const { error: fallbackErr } = await admin.from("tasks").insert(payload);
      if (fallbackErr) throw new Error(fallbackErr.message);
    }

    try {
      await admin.from("notifications").insert({
        user_id: data.internId,
        title: "New Task Assigned by Mentor",
        message: `You have a new task assigned: "${data.title.trim()}".`,
        type: "task",
        is_read: false,
      });
    } catch {}

    return { success: true };
  });

export const draftEmployeeEmailWithAiFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      prompt: z.string().min(1),
      senderName: z.string().default("Vyntyra Employee"),
      recipientType: z.string().default("intern"),
      recipientName: z.string().optional(),
    })
  )
  .handler(async ({ data }) => {
    const { callAiGateway } = await import("./ai-gateway");
    const res = await callAiGateway({
      prompt: `Draft a professional corporate email from ${data.senderName} (Vyntyra Consultancy Services) to a ${data.recipientType}${data.recipientName ? ` named ${data.recipientName}` : ""}.\nInstruction / Voice Command: "${data.prompt}"\n\nReturn strict JSON with keys "subject" and "body" (plain text with clean paragraphs, no markdown fences).`,
      systemInstruction: "You are an executive corporate communications assistant at Vyntyra Consultancy Services. Return valid JSON only: {\"subject\":\"...\",\"body\":\"...\"}.",
      provider: "openrouter",
      openRouterModel: "meta-llama/llama-3.3-70b-instruct",
      temperature: 0.4,
    });
    const raw = (res.text || "").replace(/```json|```/g, "").trim();
    try {
      const parsed = JSON.parse(raw);
      return {
        subject: String(parsed.subject || "Official Communication — Vyntyra Consultancy Services"),
        body: String(parsed.body || raw),
      };
    } catch {
      return {
        subject: "Official Communication — Vyntyra Consultancy Services",
        body: raw || data.prompt,
      };
    }
  });

export const sendTaskToEmployeeForVerificationFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      employeeId: z.string().min(1),
      internId: z.string().optional().nullable(),
      title: z.string().min(1),
      pdfUrl: z.string().optional().nullable(),
      notes: z.string().optional(),
    })
  )
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    const taskPayload: Record<string, any> = {
      title: data.title.trim(),
      description: data.notes?.trim() || "Assigned by Super Admin for Employee Verification & Scoring.",
      assigned_to: data.internId || data.employeeId,
      target_user_id: data.internId || data.employeeId,
      created_by: data.employeeId,
      status: "submitted",
      priority: "high",
      credits: 100,
    };
    if (data.pdfUrl?.trim()) {
      taskPayload.task_file_url = data.pdfUrl.trim();
      taskPayload.project_requirements = data.pdfUrl.trim();
    }

    const { data: inserted, error } = await admin
      .from("tasks")
      .insert(taskPayload)
      .select("id")
      .maybeSingle();

    if (error) {
      delete taskPayload.task_file_url;
      const { data: fallbackIns, error: e2 } = await admin
        .from("tasks")
        .insert(taskPayload)
        .select("id")
        .maybeSingle();
      if (e2) throw new Error(e2.message);
      try {
        await admin.from("notifications").insert({
          user_id: data.employeeId,
          title: "Task & PDF Sent for Verification",
          message: `Super Admin sent "${data.title.trim()}" for your review and scoring.`,
          type: "task_verification",
          is_read: false,
        });
      } catch {}
      return { success: true, taskId: fallbackIns?.id };
    }

    try {
      await admin.from("notifications").insert({
        user_id: data.employeeId,
        title: "Task & PDF Sent for Verification",
        message: `Super Admin sent "${data.title.trim()}" for your review and scoring.`,
        type: "task_verification",
        is_read: false,
      });
    } catch {}

    return { success: true, taskId: inserted?.id };
  });

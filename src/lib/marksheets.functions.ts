import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getAdminClient } from "@/integrations/supabase/admin";

export interface MarksheetTaskScore {
  taskId?: string;
  title: string;
  maxMarks: number;
  obtainedMarks: number;
  grade: string;
  remarks?: string;
}

export interface MarksheetRecord {
  id?: string;
  user_id: string;
  marksheet_id: string;
  intern_id?: string | null;
  full_name: string;
  email?: string | null;
  college?: string | null;
  department?: string | null;
  position?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  task_scores: MarksheetTaskScore[];
  total_max_marks: number;
  total_obtained_marks: number;
  percentage: number;
  overall_grade: string;
  director_remarks?: string | null;
  is_published: boolean;
  updated_at?: string;
}

export function generateMarksheetId(baseId?: string | null, fallbackId?: string): string {
  const cleanBase =
    (baseId || "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9/-]/g, "") ||
    `VYN-${(fallbackId || "").slice(0, 6).toUpperCase() || "USR"}`;
  const year = new Date().getFullYear();
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let suffix = "";
  for (let i = 0; i < 4; i++) {
    suffix += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `MKS-${cleanBase}-${year}-${suffix}`;
}

export const getInternTasksForMarksheet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ userId: z.string().min(1) }).parse(d))
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    const { data: tasks } = await admin
      .from("tasks")
      .select("id, title, status, credits, progress_percentage, is_verified, admin_remarks")
      .or(`assigned_to.eq.${data.userId},target_user_id.eq.${data.userId}`)
      .order("created_at", { ascending: true });

    return (tasks || []).map((t: any) => {
      const maxM = Number(t.credits || 10) * 10 || 100;
      const pct = t.is_verified ? 92 : t.status === "completed" ? 88 : Number(t.progress_percentage || 0);
      const obtained = Math.round((maxM * Math.min(100, Math.max(0, pct))) / 100);
      const grade =
        pct >= 90 ? "A+" : pct >= 80 ? "A" : pct >= 70 ? "B+" : pct >= 60 ? "B" : pct >= 50 ? "C" : "P";
      return {
        taskId: t.id,
        title: t.title,
        maxMarks: maxM,
        obtainedMarks: obtained,
        grade,
        remarks: t.admin_remarks || (t.is_verified ? "Verified & Approved" : t.status || "Assigned"),
      };
    });
  });

export const listAllMarksheets = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const admin = getAdminClient();
    try {
      const { data, error } = await admin
        .from("intern_marksheets")
        .select("*")
        .order("updated_at", { ascending: false });
      if (!error && data) return data;
    } catch {}
    // Fallback to site_settings if table not migrated yet
    try {
      const { data: settings } = await admin
        .from("site_settings")
        .select("id, value")
        .like("id", "marksheet_%");
      return (settings || [])
        .map((s: any) => {
          try { return JSON.parse(s.value); } catch { return null; }
        })
        .filter(Boolean);
    } catch {}
    return [];
  });

export const getMyMarksheet = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const admin = getAdminClient();
    try {
      const { data, error } = await admin
        .from("intern_marksheets")
        .select("*")
        .eq("user_id", context.userId)
        .maybeSingle();
      if (!error && data) return data;
    } catch {}
    try {
      const { data: s } = await admin
        .from("site_settings")
        .select("value")
        .eq("id", `marksheet_${context.userId}`)
        .maybeSingle();
      if (s?.value) return JSON.parse(s.value);
    } catch {}
    return null;
  });

const taskScoreSchema = z.object({
  taskId: z.string().optional(),
  title: z.string().min(1),
  maxMarks: z.number().min(1),
  obtainedMarks: z.number().min(0),
  grade: z.string().min(1),
  remarks: z.string().optional().nullable(),
});

export const saveInternMarksheet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      user_id: z.string().min(1),
      marksheet_id: z.string().optional().nullable(),
      intern_id: z.string().optional().nullable(),
      full_name: z.string().min(1),
      email: z.string().optional().nullable(),
      college: z.string().optional().nullable(),
      department: z.string().optional().nullable(),
      position: z.string().optional().nullable(),
      start_date: z.string().optional().nullable(),
      end_date: z.string().optional().nullable(),
      task_scores: z.array(taskScoreSchema),
      director_remarks: z.string().optional().nullable(),
      is_published: z.boolean().optional().default(true),
    }).parse(d)
  )
  .handler(async ({ data }) => {
    const admin = getAdminClient();
    const mksId = (data.marksheet_id || "").trim() || generateMarksheetId(data.intern_id, data.user_id);

    const totalMax = data.task_scores.reduce((sum, t) => sum + Number(t.maxMarks || 0), 0) || 100;
    const totalObtained = data.task_scores.reduce((sum, t) => sum + Number(t.obtainedMarks || 0), 0);
    const percentage = totalMax > 0 ? Math.round((totalObtained / totalMax) * 1000) / 10 : 0;
    const overallGrade =
      percentage >= 90 ? "A+ (Distinction)" :
      percentage >= 80 ? "A (Excellent)" :
      percentage >= 70 ? "B+ (Very Good)" :
      percentage >= 60 ? "B (Good)" :
      percentage >= 50 ? "C (Satisfactory)" : "P (Pass)";

    const payload = {
      user_id: data.user_id,
      marksheet_id: mksId,
      intern_id: data.intern_id || null,
      full_name: data.full_name,
      email: data.email || null,
      college: data.college || null,
      department: data.department || null,
      position: data.position || null,
      start_date: data.start_date || null,
      end_date: data.end_date || null,
      task_scores: data.task_scores,
      total_max_marks: totalMax,
      total_obtained_marks: totalObtained,
      percentage,
      overall_grade: overallGrade,
      director_remarks: data.director_remarks || "Demonstrated strong technical execution and professionalism during the internship tenure.",
      is_published: data.is_published ?? true,
      updated_at: new Date().toISOString(),
    };

    // 1. Upsert into intern_marksheets table
    try {
      const { error } = await admin
        .from("intern_marksheets")
        .upsert(payload, { onConflict: "user_id" });
      if (error) {
        // Retry insert/update if no unique constraint on user_id
        const { data: existing } = await admin.from("intern_marksheets").select("id").eq("user_id", data.user_id).maybeSingle();
        if (existing?.id) {
          await admin.from("intern_marksheets").update(payload).eq("id", existing.id);
        } else {
          await admin.from("intern_marksheets").insert(payload);
        }
      }
    } catch {}

    // 2. Resilient fallback in site_settings + auth user_metadata + profiles + applications
    try {
      await admin.from("site_settings").upsert({
        id: `marksheet_${data.user_id}`,
        key: `marksheet_${data.user_id}`,
        value: JSON.stringify(payload),
        enabled: true,
      });
    } catch {}

    try {
      await admin.from("profiles").update({ marksheet_id: mksId }).eq("id", data.user_id);
    } catch {}

    if (data.email) {
      try {
        await admin.from("applications").update({ marksheet_id: mksId }).eq("email", data.email.toLowerCase());
      } catch {}
    }

    try {
      await admin.auth.admin.updateUserById(data.user_id, {
        user_metadata: { marksheet_id: mksId },
      });
    } catch {}

    return { ok: true, marksheet: payload };
  });

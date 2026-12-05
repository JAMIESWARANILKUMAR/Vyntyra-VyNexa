import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getAdminClient } from "@/integrations/supabase/admin";
const supabase = new Proxy({} as any, { get: (_, prop) => (getAdminClient() as any)[prop] });

async function checkIsAdmin(userId: string) {
    if (!userId) return false;
    try {
      const adminClient = getAdminClient();
      const { data, error } = await adminClient
          .from('user_roles')
          .select('role')
          .eq('user_id', userId);
      if (!error && data && data.some((r: any) => r.role === 'admin' || r.role === 'super_admin')) {
        return true;
      }
      const { data: prof } = await adminClient
          .from('profiles')
          .select('role, email')
          .eq('id', userId)
          .maybeSingle();
      if (prof?.role === 'admin' || prof?.role === 'super_admin') return true;
      if (prof?.email?.toLowerCase() === 'hr@vyntyraconsultancyservices.in') return true;
      const { data: authRes } = await adminClient.auth.admin.getUserById(userId);
      const metaRole = authRes?.user?.user_metadata?.role;
      if (metaRole === 'admin' || metaRole === 'super_admin') return true;
      if (authRes?.user?.email?.toLowerCase() === 'hr@vyntyraconsultancyservices.in') return true;
    } catch {}
    return false;
}

// ---------- Admin ----------

export const listAdminNotifications = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (!await checkIsAdmin(context.userId)) throw new Error("Forbidden");

    const { data, error } = await supabase
        .from("admin_notifications")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50);
        
    if (error) throw new Error("Failed to fetch notifications");
    return data;
  });

const markReadSchema = z.object({ id: z.string() });

export const markNotificationRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => markReadSchema.parse(d))
  .handler(async ({ data, context }) => {
    if (!await checkIsAdmin(context.userId)) throw new Error("Forbidden");

    await supabase
        .from("admin_notifications")
        .update({ is_read: true })
        .eq("id", data.id);
        
    return { ok: true };
  });

export const markAllNotificationsRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (!await checkIsAdmin(context.userId)) throw new Error("Forbidden");

    const { error } = await supabase
        .from("admin_notifications")
        .update({ is_read: true })
        .eq("is_read", false);
    if (error) throw new Error(error.message);
        
    return { ok: true };
  });

export const deleteAdminNotification = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => markReadSchema.parse(d))
  .handler(async ({ data, context }) => {
    if (!await checkIsAdmin(context.userId)) throw new Error("Forbidden");

    const { error } = await supabase
        .from("admin_notifications")
        .delete()
        .eq("id", data.id);
    if (error) throw new Error(error.message);

    return { ok: true };
  });

export const deleteAllAdminNotifications = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (!await checkIsAdmin(context.userId)) throw new Error("Forbidden");

    const { error } = await supabase
        .from("admin_notifications")
        .delete()
        .neq("id", "00000000-0000-0000-0000-000000000000");
    if (error) throw new Error(error.message);

    return { ok: true };
  });

// ---------- Internal helper (not a server fn) ----------

export async function insertNotification(params: {
  type: string;
  title: string;
  message: string;
  metadata?: Record<string, any>;
}) {
  try {
      await supabase.from("admin_notifications").insert([{
        type: params.type,
        title: params.title,
        message: params.message,
        metadata: params.metadata ?? null,
        is_read: false,
      }]);
  } catch (error: any) {
    console.warn("[notifications] insert failed:", error.message);
    throw new Error(error.message);
  }
}

// ---------- User targeted notifications ----------

export const listMyNotifications = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await supabase
      .from("user_notifications")
      .select("*")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) return [];
    return data || [];
  });

export const markUserNotificationRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().min(1) }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await supabase
      .from("user_notifications")
      .update({ is_read: true })
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { success: true };
  });

export const markAllUserNotificationsRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { error } = await supabase
      .from("user_notifications")
      .update({ is_read: true })
      .eq("user_id", context.userId)
      .eq("is_read", false);
    if (error) throw new Error(error.message);
    return { success: true };
  });

export const deleteUserNotification = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().min(1) }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await supabase
      .from("user_notifications")
      .delete()
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { success: true };
  });

export const deleteAllUserNotifications = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { error } = await supabase
      .from("user_notifications")
      .delete()
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { success: true };
  });

export async function insertUserNotification(params: {
  userId: string;
  type: string;
  title: string;
  message: string;
  metadata?: Record<string, any>;
}) {
  try {
    await supabase.from("user_notifications").insert([{
      user_id: params.userId,
      type: params.type,
      title: params.title,
      message: params.message,
      metadata: params.metadata ?? {},
      is_read: false,
    }]);
  } catch (error: any) {
    console.warn("[user_notifications] insert failed:", error.message);
  }
}

export const sendTaskNotification = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    taskId: z.string().uuid(),
  }).parse(d))
  .handler(async ({ data }) => {
    const { data: task, error } = await supabase
      .from("tasks")
      .select("id, title, due_date, assigned_to")
      .eq("id", data.taskId)
      .single();

    if (error || !task) throw new Error("Task not found");
    if (!task.assigned_to) throw new Error("Task is not assigned to any intern");

    await insertUserNotification({
      userId: task.assigned_to,
      type: "task",
      title: "New Task Alert",
      message: `You have been assigned a new task: "${task.title}". Please check your tasks dashboard and start working. Due: ${task.due_date ? new Date(task.due_date).toLocaleDateString() : "No deadline"}.`,
      metadata: { taskId: task.id },
    });

    return { success: true };
  });

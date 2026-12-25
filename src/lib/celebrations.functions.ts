import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getAdminClient } from "@/integrations/supabase/admin";
import { applyDynamicYear, extractYouTubeId } from "@/lib/indian-festivals";

export interface CelebrationEventItem {
  id: string;
  title: string;
  event_type: "festival" | "celebration" | "event" | "congratulations";
  greeting_headline: string;
  subject: string;
  message_body: string;
  custom_animation_html: string;
  youtube_url?: string;
  theme_gradient?: string;
  is_published_for_all: boolean;
  sender_email: string;
  sender_name: string;
  updated_at: string;
  sent_count?: number;
}

const CELEBRATIONS_SETTING_ID = "celebration_events_hub";
const BASE_APP_URL = "https://portal.vyntyraconsultancyservices.in";

async function loadCelebrationsList(): Promise<CelebrationEventItem[]> {
  const admin = getAdminClient();
  try {
    const { data } = await admin
      .from("site_settings")
      .select("value")
      .eq("id", CELEBRATIONS_SETTING_ID)
      .maybeSingle();

    if (data?.value) {
      const parsed = typeof data.value === "string" ? JSON.parse(data.value) : data.value;
      if (Array.isArray(parsed)) return parsed as CelebrationEventItem[];
    }
  } catch (e) {
    console.warn("[celebrations] load error:", e);
  }
  return [];
}

async function saveCelebrationsList(list: CelebrationEventItem[], userId?: string) {
  const admin = getAdminClient();
  await admin.from("site_settings").upsert({
    id: CELEBRATIONS_SETTING_ID,
    value: list,
    enabled: true,
    updated_at: new Date().toISOString(),
    ...(userId ? { updated_by: userId } : {}),
  });
}

export const listCelebrationEventsFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    return loadCelebrationsList();
  });

export const getPublicCelebrationByIdFn = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ id: z.string().min(1) }).parse(d))
  .handler(async ({ data }) => {
    const list = await loadCelebrationsList();
    return list.find((c) => c.id === data.id) || null;
  });

export const getActiveCelebrationBannerFn = createServerFn({ method: "GET" }).handler(async () => {
  const list = await loadCelebrationsList();
  return list.find((c) => c.is_published_for_all) || null;
});

export const listCelebrationRecipientsFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const admin = getAdminClient();
    const { data } = await admin
      .from("profiles")
      .select("id, full_name, email, role, intern_id, employee_id, department, position")
      .in("role", ["intern", "employee"])
      .order("full_name", { ascending: true });
    return (data || []).filter((p: any) => Boolean(p.email));
  });

export const saveCelebrationEventFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      id: z.string().optional(),
      title: z.string().min(1),
      event_type: z.enum(["festival", "celebration", "event", "congratulations"]).default("festival"),
      greeting_headline: z.string().min(1),
      subject: z.string().min(1),
      message_body: z.string().min(1),
      custom_animation_html: z.string().default(""),
      youtube_url: z.string().optional(),
      theme_gradient: z.string().optional(),
      is_published_for_all: z.boolean().default(false),
      sender_email: z.string().email().default("noreply@vyntyraconsultancyservices.in"),
      sender_name: z.string().min(1).default("Vyntyra Consultancy Services"),
    }).parse(d)
  )
  .handler(async ({ data, context }) => {
    const list = await loadCelebrationsList();
    const id = data.id || `cel_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const existing = list.find((c) => c.id === id);
    const yr = new Date().getFullYear();

    const item: CelebrationEventItem = {
      id,
      title: applyDynamicYear(data.title.trim(), yr),
      event_type: data.event_type,
      greeting_headline: applyDynamicYear(data.greeting_headline.trim(), yr),
      subject: applyDynamicYear(data.subject.trim(), yr),
      message_body: applyDynamicYear(data.message_body, yr),
      custom_animation_html: applyDynamicYear(data.custom_animation_html || "", yr),
      youtube_url: data.youtube_url?.trim() || "",
      theme_gradient: data.theme_gradient || "linear-gradient(135deg, #0f172a 0%, #312e81 55%, #b45309 100%)",
      is_published_for_all: data.is_published_for_all,
      sender_email: data.sender_email,
      sender_name: data.sender_name,
      updated_at: new Date().toISOString(),
      sent_count: existing?.sent_count || 0,
    };

    // If this event is published for everyone, unpublish others so one active banner shows cleanly
    const updatedList = list
      .filter((c) => c.id !== id)
      .map((c) => (data.is_published_for_all ? { ...c, is_published_for_all: false } : c));
    updatedList.unshift(item);

    await saveCelebrationsList(updatedList, context.userId);
    return { success: true, event: item, list: updatedList };
  });

export const deleteCelebrationEventFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().min(1) }).parse(d))
  .handler(async ({ data, context }) => {
    const list = await loadCelebrationsList();
    const filtered = list.filter((c) => c.id !== data.id);
    await saveCelebrationsList(filtered, context.userId);
    return { success: true, list: filtered };
  });

function stripScriptsForEmail(html: string): string {
  return String(html || "")
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .trim();
}

export const sendCelebrationEmailFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      celebration_id: z.string().optional(),
      title: z.string().min(1),
      event_type: z.enum(["festival", "celebration", "event", "congratulations"]).default("festival"),
      greeting_headline: z.string().min(1),
      subject: z.string().min(1),
      message_body: z.string().min(1),
      custom_animation_html: z.string().default(""),
      youtube_url: z.string().optional(),
      theme_gradient: z.string().optional(),
      recipient_mode: z.enum(["test", "interns", "employees", "everyone", "manual"]),
      test_email: z.string().optional(),
      selected_user_ids: z.array(z.string()).optional(),
      sender_email: z.string().email().default("noreply@vyntyraconsultancyservices.in"),
      sender_name: z.string().min(1).default("Vyntyra Consultancy Services"),
    }).parse(d)
  )
  .handler(async ({ data, context }) => {
    const admin = getAdminClient();
    const { sendStatusChangeEmail } = await import("./status-email.server");

    const yr = new Date().getFullYear();
    const resolvedTitle = applyDynamicYear(data.title, yr);
    const resolvedHeadline = applyDynamicYear(data.greeting_headline, yr);
    const resolvedSubject = applyDynamicYear(data.subject, yr);
    const resolvedBody = applyDynamicYear(data.message_body, yr);
    const resolvedCustomHtml = applyDynamicYear(data.custom_animation_html || "", yr);
    const resolvedYoutubeUrl = (data.youtube_url || "").trim();
    const heroGradient = data.theme_gradient || "linear-gradient(135deg, #0f172a 0%, #312e81 55%, #b45309 100%)";

    // Ensure celebration is saved so the live animated link /celebration/<id> always works
    let celebrationId = data.celebration_id;
    const list = await loadCelebrationsList();
    if (!celebrationId || !list.some((c) => c.id === celebrationId)) {
      celebrationId = celebrationId || `cel_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const newItem: CelebrationEventItem = {
        id: celebrationId,
        title: resolvedTitle,
        event_type: data.event_type,
        greeting_headline: resolvedHeadline,
        subject: resolvedSubject,
        message_body: resolvedBody,
        custom_animation_html: resolvedCustomHtml,
        youtube_url: resolvedYoutubeUrl,
        theme_gradient: heroGradient,
        is_published_for_all: false,
        sender_email: data.sender_email,
        sender_name: data.sender_name,
        updated_at: new Date().toISOString(),
        sent_count: 0,
      };
      list.unshift(newItem);
      await saveCelebrationsList(list, context.userId);
    }

    // Resolve recipients
    let recipients: Array<{ email: string; full_name: string; role?: string }> = [];
    if (data.recipient_mode === "test") {
      const target = (data.test_email || "").trim();
      if (!target || !target.includes("@")) {
        throw new Error("Please enter a valid Test Email address.");
      }
      recipients = [{ email: target, full_name: "Valued Team Member", role: "test" }];
    } else {
      let query = admin
        .from("profiles")
        .select("id, full_name, email, role")
        .not("email", "is", null);

      if (data.recipient_mode === "interns") {
        query = query.eq("role", "intern");
      } else if (data.recipient_mode === "employees") {
        query = query.eq("role", "employee");
      } else if (data.recipient_mode === "everyone") {
        query = query.in("role", ["intern", "employee"]);
      } else if (data.recipient_mode === "manual") {
        const ids = (data.selected_user_ids || []).filter(Boolean);
        if (ids.length === 0) {
          throw new Error("Please select at least one intern or employee.");
        }
        query = query.in("id", ids);
      }

      const { data: rows, error } = await query;
      if (error) throw new Error("Failed to load recipients: " + error.message);

      const seen = new Set<string>();
      for (const r of rows || []) {
        const em = String(r.email || "").trim().toLowerCase();
        if (!em || seen.has(em)) continue;
        seen.add(em);
        recipients.push({
          email: em,
          full_name: String(r.full_name || "Team Member"),
          role: String(r.role || "member"),
        });
      }
    }

    if (recipients.length === 0) {
      throw new Error("No valid recipients found for the selected audience.");
    }

    const badgeMap: Record<string, { label: string; bg: string; color: string; border: string }> = {
      festival: { label: "FESTIVAL GREETINGS • VYNTYRA", bg: "#fffbeb", color: "#b45309", border: "#fde68a" },
      celebration: { label: "CELEBRATION & WISHES • VYNTYRA", bg: "#fdf2f8", color: "#be185d", border: "#fbcfe8" },
      event: { label: "SPECIAL EVENT • VYNTYRA", bg: "#eff6ff", color: "#1d4ed8", border: "#bfdbfe" },
      congratulations: { label: "CONGRATULATIONS • VYNTYRA", bg: "#ecfdf5", color: "#047857", border: "#a7f3d0" },
    };
    const badge = badgeMap[data.event_type] || badgeMap.festival;
    const liveGreetingUrl = `${BASE_APP_URL}/celebration/${celebrationId}`;
    const ytId = extractYouTubeId(resolvedYoutubeUrl);
    const ytThumbUrl = ytId ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg` : null;

    let sent = 0;
    let failed = 0;

    for (const rec of recipients) {
      const innerHtml = `
        <div style="font-family:'Segoe UI',Arial,sans-serif;color:#0f172a;line-height:1.65;">
          <!-- Luxury Gradient Hero Card -->
          <div style="background:${heroGradient};border-radius:16px;padding:28px 24px;text-align:center;color:#ffffff;margin-bottom:20px;box-shadow:0 10px 25px rgba(15,23,42,0.18);">
            <div style="display:inline-block;background:rgba(255,255,255,0.18);border:1px solid rgba(255,255,255,0.35);border-radius:999px;padding:4px 14px;font-size:10.5px;font-weight:800;letter-spacing:1px;text-transform:uppercase;color:#ffffff;margin-bottom:12px;">
              ${badge.label} &bull; ${yr}
            </div>
            <h1 style="margin:0 0 8px 0;font-size:24px;font-weight:900;color:#ffffff;line-height:1.25;">
              ${resolvedHeadline}
            </h1>
            <div style="font-size:12.5px;color:rgba(255,255,255,0.9);font-weight:600;">
              Warm Festive &amp; Corporate Wishes from Vyntyra Consultancy Services
            </div>
          </div>

          <!-- Personal Greeting Body -->
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;padding:20px 22px;margin-bottom:18px;">
            <p style="margin:0 0 10px 0;font-size:15px;color:#0f172a;">Dear <strong>${rec.full_name}</strong>,</p>
            <div style="font-size:14.5px;color:#334155;white-space:pre-line;line-height:1.7;">
              ${resolvedBody}
            </div>
          </div>

          ${
            ytThumbUrl
              ? `<div style="margin:18px 0;border:2px solid #e2e8f0;border-radius:14px;overflow:hidden;background:#0f172a;text-align:center;">
                   <a href="${liveGreetingUrl}" style="display:block;text-decoration:none;">
                     <img src="${ytThumbUrl}" alt="Celebration Video Preview" style="width:100%;max-height:280px;object-fit:cover;display:block;" />
                     <div style="padding:12px 16px;background:#0f172a;color:#ffffff;font-size:13px;font-weight:800;letter-spacing:0.4px;">
                       &#9654; Watch Auto-Playing Festival Video &amp; Live Animation &rarr;
                     </div>
                   </a>
                 </div>`
              : ""
          }

          <div style="text-align:center;margin:24px 0 8px;">
            <a href="${liveGreetingUrl}" style="display:inline-block;background:${heroGradient};color:#ffffff;padding:14px 30px;border-radius:12px;text-decoration:none;font-weight:800;font-size:14px;letter-spacing:0.3px;box-shadow:0 8px 20px rgba(15,23,42,0.16);">
              &#10024; Open Interactive Animated Greeting &rarr;
            </a>
          </div>
        </div>
      `;

      try {
        await sendStatusChangeEmail({
          toEmail: rec.email,
          fullName: rec.full_name,
          roleApplied: "Project VyNexa",
          status: `celebration_${data.event_type}`,
          applicationId: celebrationId,
          portalLink: liveGreetingUrl,
          template: {
            subject: resolvedSubject,
            html_body: innerHtml,
          },
          idempotencyKey: `cel-${celebrationId}-${rec.email}-${Date.now()}`,
          senderEmail: data.sender_email,
          senderName: data.sender_name,
        });
        sent++;
      } catch (e) {
        console.warn("[sendCelebrationEmailFn] failed for", rec.email, e);
        failed++;
      }
    }

    // Update sent count
    if (data.recipient_mode !== "test") {
      const updated = (await loadCelebrationsList()).map((c) =>
        c.id === celebrationId ? { ...c, sent_count: (c.sent_count || 0) + sent } : c
      );
      await saveCelebrationsList(updated, context.userId);
    }

    return {
      success: true,
      sent,
      failed,
      total: recipients.length,
      celebrationId,
      liveGreetingUrl,
      message: `Dispatched ${sent} celebration email(s)${failed > 0 ? ` (${failed} failed)` : ""}.`,
    };
  });

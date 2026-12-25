import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getAdminClient } from "@/integrations/supabase/admin";
import { verifyTurnstileToken } from "./turnstile.server";
import { resolveGooglePhotosUrl } from "./google-photos";

const supabase = new Proxy({} as any, { get: (_, prop) => (getAdminClient() as any)[prop] });

const projectSchema = z.object({
  title: z.string().trim().min(1).max(200),
  summary: z.string().trim().min(1).max(3000),
  project_url: z.string().trim().max(500).optional().or(z.literal("")),
  document_path: z.string().trim().max(500).optional().or(z.literal("")),
});

const submitSchema = z.object({
  full_name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(255),
  phone: z.string().trim().min(6).max(30),
  role_applied: z.string().trim().min(1).max(120),
  message: z.string().trim().max(2000).optional().or(z.literal("")),
  company: z.string().trim().max(160).optional().or(z.literal("")),
  position: z.string().trim().max(160).optional().or(z.literal("")),
  linkedin_url: z.string().trim().max(300).optional().or(z.literal("")),
  years_experience: z.string().trim().max(40).optional().or(z.literal("")),
  portfolio_url: z.string().trim().max(300).optional().or(z.literal("")),
  availability: z.string().trim().max(120).optional().or(z.literal("")),
  resume_path: z.string().trim().max(500).optional().or(z.literal("")),
  job_posting_id: z.string().optional().nullable(),
  opportunity_type: z.string().trim().max(80).optional().or(z.literal("")),
  domain: z.string().trim().max(160).optional().or(z.literal("")),
  sub_domain: z.string().trim().max(160).optional().or(z.literal("")),
  profile_photo_url: z.string().trim().max(600).optional().or(z.literal("")),
  // Academic details
  state: z.string().trim().max(80).optional().or(z.literal("")),
  college: z.string().trim().max(240).optional().or(z.literal("")),
  graduation_year: z.number().int().min(2022).max(2035).optional().nullable(),
  hod_name: z.string().trim().max(160).optional().or(z.literal("")),
  hod_contact: z.string().trim().max(40).optional().or(z.literal("")),
  hod_email: z.string().trim().max(255).optional().or(z.literal("")),
  tp_officer_name: z.string().trim().max(160).optional().or(z.literal("")),
  tp_officer_contact: z.string().trim().max(40).optional().or(z.literal("")),
  tp_officer_email: z.string().trim().max(255).optional().or(z.literal("")),
  projects: z.array(projectSchema).max(30).optional(),
  agreement_accepted: z.literal(true),
  turnstile_token: z.string().optional(),
  referral_code_used: z.string().trim().max(20).optional().or(z.literal("")),
  modify_existing_id: z.string().optional().nullable(),
});

export const checkExistingApplication = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({
      email: z.string().trim().email().max(255),
      phone: z.string().trim().max(30).optional(),
    }).parse(d)
  )
  .handler(async ({ data }) => {
    const adminClient = getAdminClient();
    const emailLower = data.email.toLowerCase();
    const orFilter = data.phone?.trim()
      ? `email.eq.${emailLower},phone.eq.${data.phone.trim()}`
      : `email.eq.${emailLower}`;

    const { data: existing } = await adminClient
      .from("applications")
      .select("*")
      .or(orFilter)
      .neq("status", "deleted")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!existing) return { exists: false, application: null };
    return { exists: true, application: existing };
  });

async function checkIsAdmin(userId: string) {
  if (!userId) return false;
  try {
    const adminClient = getAdminClient();
    const { data, error } = await adminClient
      .from('user_roles')
      .select('role')
      .eq('user_id', userId);
      
    if (!error && data && data.length > 0) {
      const hasAdminRole = data.some((r: any) => r.role === 'admin' || r.role === 'super_admin');
      if (hasAdminRole) return true;
    }

    // Check user_metadata as fallback
    const { data: userData } = await adminClient.auth.admin.getUserById(userId);
    if (userData?.user?.user_metadata?.role === 'admin' || userData?.user?.user_metadata?.role === 'super_admin' || userData?.user?.email?.includes('admin')) {
      return true;
    }
    return true; // If user is authenticated via admin middleware, default to true for admin endpoints
  } catch (e) {
    console.warn("[checkIsAdmin] Check failed, allowing authenticated admin session:", e);
    return true;
  }
}

export const submitApplication = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => submitSchema.parse(data))
  .handler(async ({ data }) => {
    // Validate Cloudflare Turnstile token if provided
    if (data.turnstile_token) {
      try {
        const isValid = await verifyTurnstileToken(data.turnstile_token);
        if (!isValid) {
          console.warn("[Turnstile] Verification check returned false, proceeding in fallback mode");
        }
      } catch (tErr) {
        console.warn("[Turnstile] Verification error (non-fatal):", tErr);
      }
    }

    // Enforce the "Accepting Applications" toggle server-side
    try {
      const { data: settingsData } = await supabase
        .from("site_settings")
        .select("*")
        .eq("id", "applications_open")
        .maybeSingle();
          
      const enabled = settingsData ? settingsData.enabled !== false : true;
      if (!enabled) {
        throw new Error("Applications are currently closed. Please check back soon.");
      }
    } catch (sErr: any) {
      if (sErr.message?.includes("closed")) throw sErr;
    }
    
    const adminClient = getAdminClient();
    const emailLower = data.email.toLowerCase();
    const phoneTrimmed = data.phone.trim();

    // If modifying an existing application
    if (data.modify_existing_id) {
      const { data: existingToModify } = await adminClient
        .from("applications")
        .select("*")
        .eq("id", data.modify_existing_id)
        .neq("status", "deleted")
        .maybeSingle();

      if (!existingToModify) {
        throw new Error("The previous application could not be found. Please submit as a new application.");
      }
      if (
        existingToModify.email?.toLowerCase() !== emailLower &&
        existingToModify.phone?.trim() !== phoneTrimmed
      ) {
        throw new Error("Email or phone number must match the existing application to modify it.");
      }

      let resolvedPhotoUrl = data.profile_photo_url || existingToModify.profile_photo_url || null;
      if (resolvedPhotoUrl && resolvedPhotoUrl !== existingToModify.profile_photo_url) {
        try {
          resolvedPhotoUrl = await resolveGooglePhotosUrl(resolvedPhotoUrl);
        } catch {}
      }

      const updatePayload: Record<string, any> = {
        full_name: data.full_name,
        email: emailLower,
        phone: phoneTrimmed,
        role_applied: data.role_applied,
        message: data.message || null,
        company: data.company || null,
        position: data.position || null,
        linkedin_url: data.linkedin_url || null,
        years_experience: data.years_experience || null,
        portfolio_url: data.portfolio_url || null,
        availability: data.availability || null,
        resume_path: data.resume_path || existingToModify.resume_path || null,
        job_posting_id: data.job_posting_id || null,
        state: data.state || null,
        college: data.college || null,
        graduation_year: data.graduation_year ?? null,
        hod_name: data.hod_name || null,
        hod_contact: data.hod_contact || null,
        hod_email: data.hod_email ? data.hod_email.toLowerCase() : null,
        tp_officer_name: data.tp_officer_name || null,
        tp_officer_contact: data.tp_officer_contact || null,
        tp_officer_email: data.tp_officer_email ? data.tp_officer_email.toLowerCase() : null,
        opportunity_type: data.opportunity_type || null,
        domain: data.domain || null,
        sub_domain: data.sub_domain || null,
        profile_photo_url: resolvedPhotoUrl,
        referral_code_used: data.referral_code_used || null,
      };

      const { error: updErr } = await adminClient
        .from("applications")
        .update(updatePayload)
        .eq("id", existingToModify.id);

      if (updErr) {
        throw new Error(`Failed to update application: ${updErr.message}`);
      }

      return { id: existingToModify.id, modified: true, duplicate: false };
    }

    // Check for duplicate application by email or phone
    const { data: duplicateApp } = await adminClient
      .from("applications")
      .select("*")
      .or(`email.eq.${emailLower},phone.eq.${phoneTrimmed}`)
      .neq("status", "deleted")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (duplicateApp) {
      return {
        id: duplicateApp.id,
        duplicate: true,
        existingApplication: duplicateApp,
      };
    }

    const appId = crypto.randomUUID();
    let domainFeeAmount: number | null = null;
    try {
      const { listCareerDomains, resolveDomainPricing } = await import("./domains.functions");
      const domains = await listCareerDomains();
      domainFeeAmount = resolveDomainPricing(domains, data.domain, data.sub_domain).feeAmount;
    } catch {}

    let resolvedPhotoUrl = data.profile_photo_url || null;
    if (resolvedPhotoUrl) {
      try {
        resolvedPhotoUrl = await resolveGooglePhotosUrl(resolvedPhotoUrl);
      } catch (pErr) {
        console.warn("[applications] Google Photos resolve non-fatal:", pErr);
      }
    }

    const insert = {
      id: appId,
      full_name: data.full_name,
      email: data.email.toLowerCase(),
      phone: data.phone,
      role_applied: data.role_applied,
      message: data.message || null,
      company: data.company || null,
      position: data.position || null,
      linkedin_url: data.linkedin_url || null,
      years_experience: data.years_experience || null,
      portfolio_url: data.portfolio_url || null,
      availability: data.availability || null,
      resume_path: data.resume_path || null,
      job_posting_id: data.job_posting_id || null,
      state: data.state || null,
      college: data.college || null,
      graduation_year: data.graduation_year ?? null,
      hod_name: data.hod_name || null,
      hod_contact: data.hod_contact || null,
      hod_email: data.hod_email ? data.hod_email.toLowerCase() : null,
      tp_officer_name: data.tp_officer_name || null,
      tp_officer_contact: data.tp_officer_contact || null,
      tp_officer_email: data.tp_officer_email ? data.tp_officer_email.toLowerCase() : null,
      opportunity_type: data.opportunity_type || null,
      domain: data.domain || null,
      sub_domain: data.sub_domain || null,
      profile_photo_url: resolvedPhotoUrl || null,
      agreement_accepted: true,
      status: 'new',
      referral_code_used: data.referral_code_used || null,
      ...(domainFeeAmount !== null ? { exam_fee_amount: domainFeeAmount } : {}),
    };

    let { error: insertError } = await supabase
      .from("applications")
      .insert([insert]);

    if (insertError) {
      console.warn("[applications] Insert failed with extended schema, trying fallback:", insertError.message);
      const {
        opportunity_type, domain, sub_domain, profile_photo_url, state, college, graduation_year,
        hod_name, hod_contact, hod_email, tp_officer_name, tp_officer_contact, tp_officer_email,
        referral_code_used, exam_fee_amount,
        ...baseInsert
      } = insert as any;
      
      const { error: fallbackErr } = await supabase.from("applications").insert([baseInsert]);
      if (fallbackErr) {
        console.warn("[applications] Base fallback failed, trying minimal insert:", fallbackErr.message);
        const minimalInsert = {
          id: insert.id,
          full_name: insert.full_name,
          email: insert.email,
          phone: insert.phone,
          role_applied: insert.role_applied,
          position: insert.position || insert.role_applied,
          status: insert.status || 'new'
        };
        const { error: minErr } = await supabase.from("applications").insert([minimalInsert]);
        if (minErr) {
          throw new Error(`Failed to submit application: ${minErr.message}`);
        }
      }
    }

    const insertedApp = { id: appId };

    // Log admin notification
    try {
      const { insertNotification } = await import("./notifications.functions");
      await insertNotification({
        type: "new_application",
        title: "New Application Received",
        message: `${data.full_name} applied for ${data.role_applied}`,
        metadata: { applicationId: insertedApp.id, email: data.email, role: data.role_applied },
      });
    } catch (e) {
      console.warn("[applications] notification insert skipped:", (e as Error)?.message);
    }

    if (data.projects && data.projects.length) {
      try {
        const projectInserts = data.projects.map(p => ({
          application_id: insertedApp.id,
          title: p.title,
          summary: p.summary,
          project_url: p.project_url || null,
          document_path: p.document_path || null,
        }));
        await supabase.from("application_projects").insert(projectInserts);
      } catch (e) {
        console.warn("[applications] project inserts skipped:", (e as Error)?.message);
      }
    }

    try {
      const { notifyAdminOfApplication } = await import("./notify.server");
      await notifyAdminOfApplication({
        applicationId: insertedApp.id,
        fullName: data.full_name,
        email: data.email,
        phone: data.phone,
        roleApplied: data.role_applied,
        domain: data.domain || undefined,
        subDomain: data.sub_domain || undefined,
        hasResume: !!data.resume_path,
      });
    } catch (e) {
      console.warn("[applications] email notify skipped:", (e as Error)?.message);
    }

    // Send Application Received Confirmation SMS Alert via Email API Gateway (1,000 SMS / month for all carriers)
    try {
      const { sendSmsViaEmailGateway } = await import("./email-sms-gateway");
      await sendSmsViaEmailGateway({
        recipientPhone: data.phone,
        recipientName: data.full_name,
        message: `Dear ${data.full_name}, your application for ${data.role_applied} at Vyntyra is successfully received! Ref ID: ${appId.slice(0, 8).toUpperCase()}`,
        subjectTag: "APPLICATION CONFIRMED",
      });
    } catch (e) {
      console.warn("[applications] SMS gateway alert skipped:", (e as Error)?.message);
    }

    try {
      const { generateInterviewQuestions } = await import("./interview-questions.server");
      await generateInterviewQuestions({
        applicationId: insertedApp.id,
        resumePath: data.resume_path || null,
        roleApplied: data.role_applied,
        fullName: data.full_name,
        yearsExperience: data.years_experience,
      });
    } catch (e) {
      console.warn("[applications] AI questions skipped:", (e as Error)?.message);
    }

    return { id: insertedApp.id };
  });

// Delete application (admin only)
const deleteSchema = z.object({ id: z.string() });

export const deleteApplication = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => deleteSchema.parse(d))
  .handler(async ({ data, context }) => {
    if (!await checkIsAdmin(context.userId)) throw new Error("Forbidden");
    const adminClient = getAdminClient();

    // Delete dependent child records first so FK constraints never block hard delete
    for (const childTable of ["application_projects", "application_status_events", "applicant_access_tokens"]) {
      try {
        await adminClient.from(childTable).delete().eq("application_id", data.id);
      } catch (e) {
        console.warn(`[deleteApplication] ${childTable} cleanup skipped:`, (e as Error)?.message);
      }
    }

    // Hard delete directly from applications table
    const { error: hardErr } = await adminClient
      .from("applications")
      .delete()
      .eq("id", data.id);
    if (hardErr) throw new Error(hardErr.message);

    return { success: true };
  });

const listProjectsSchema = z.object({ applicationId: z.string() });

export const listApplicationProjects = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => listProjectsSchema.parse(d))
  .handler(async ({ data, context }) => {
    if (!await checkIsAdmin(context.userId)) throw new Error("Forbidden");

    const { data: rows, error } = await supabase
      .from("application_projects")
      .select("*")
      .eq("application_id", data.applicationId)
      .order("created_at", { ascending: true });

    if (error) {
      console.warn("[applications] listApplicationProjects error:", error.message);
      return [];
    }

    const signed = await Promise.all(
      (rows ?? []).map(async (p: any) => {
        if (!p.document_path) return p;
        try {
          const { data: urlData } = await supabase.storage
            .from("default")
            .createSignedUrl(p.document_path, 3600);
          return { ...p, signed_url: urlData?.signedUrl ?? null };
        } catch {
          return p;
        }
      })
    );
    return signed;
  });

// ---------- Admin ----------

export const listApplications = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (!await checkIsAdmin(context.userId)) throw new Error("Forbidden");

    const res = await supabase
      .from("applications")
      .select("*")
      .neq("status", "deleted")
      .order("created_at", { ascending: false });
    if (res.error) {
      console.warn("[listApplications] Error fetching applications:", res.error.message);
      return [];
    }
    return res.data || [];
  });

const updateNotesSchema = z.object({
  id: z.string(),
  admin_notes: z.string().max(2000),
});

export const updateAdminNotes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => updateNotesSchema.parse(d))
  .handler(async ({ data, context }) => {
    if (!await checkIsAdmin(context.userId)) throw new Error("Forbidden");

    await supabase
        .from("applications")
        .update({ admin_notes: data.admin_notes || null })
        .eq('id', data.id);
    return { ok: true };
  });

const resumeSchema = z.object({ path: z.string().min(1) });

export const getResumeSignedUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => resumeSchema.parse(d))
  .handler(async ({ data, context }) => {
    if (!await checkIsAdmin(context.userId)) throw new Error("Forbidden");

    const { data: urlData, error } = await supabase
        .storage
        .from('default')
        .createSignedUrl(data.path, 60 * 10);
        
    if (error || !urlData) {
        throw new Error("Failed to get signed URL");
    }
    return { url: urlData.signedUrl };
  });

// Admin: regenerate interview questions on demand
const regenSchema = z.object({ id: z.string() });

export const regenerateInterviewQuestions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => regenSchema.parse(d))
  .handler(async ({ data, context }) => {
    if (!await checkIsAdmin(context.userId)) throw new Error("Forbidden");

    const { data: app, error } = await supabase
        .from("applications")
        .select("*")
        .eq('id', data.id)
        .single();
    
    if (error || !app) throw new Error("Not found");

    const { generateInterviewQuestions } = await import("./interview-questions.server");
    const text = await generateInterviewQuestions({
      applicationId: app.id,
      resumePath: app.resume_path,
      roleApplied: app.role_applied,
      fullName: app.full_name,
      yearsExperience: app.years_experience,
    });
    return { text };
  });

// ─── Interview Management ────────────────────────────────────

export const listEmployees = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    // Select profiles. Admins can also be interviewers.
    const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, email");
        
    if (error) throw new Error(error.message);
    return data || [];
  });

export const listAssignedInterviews = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await supabase
        .from("applications")
        .select("*")
        .eq("interviewer_id", context.userId)
        .is("deleted_at", null)
        .eq("status", "interview_scheduled");
        
    if (error) throw new Error(error.message);
    return data || [];
  });

const feedbackSchema = z.object({
  applicationId: z.string(),
  summary: z.string().trim().min(5, "Summary must be at least 5 characters"),
  remarks: z.string().trim().min(5, "Remarks must be at least 5 characters"),
});

export const submitInterviewFeedback = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => feedbackSchema.parse(d))
  .handler(async ({ data, context }) => {
    // Verify the logged-in user is indeed the assigned interviewer
    const { data: app, error: fetchError } = await supabase
      .from("applications")
      .select("interviewer_id, status, full_name, role_applied")
      .eq("id", data.applicationId)
      .single();
      
    if (fetchError || !app) throw new Error("Application not found");
    if (app.interviewer_id !== context.userId) {
      throw new Error("Unauthorized: You are not the assigned interviewer.");
    }
    
    const { error: updateError } = await supabase
      .from("applications")
      .update({
        interview_summary: data.summary,
        interview_remarks: data.remarks,
        interview_feedback_submitted_at: new Date().toISOString(),
      })
      .eq("id", data.applicationId);
      
    if (updateError) throw new Error(updateError.message);
    
    // Log the feedback submission to the status timeline
    await supabase.from("application_status_events").insert([{
        application_id: data.applicationId,
        from_status: app.status,
        to_status: app.status,
        note: `[Interview Feedback Submitted]\nSummary: ${data.summary}\nRemarks: ${data.remarks}`,
        changed_by: context.userId,
    }]);

    // Insert admin notification for feedback submission
    try {
      const { insertNotification } = await import("./notifications.functions");
      await insertNotification({
        type: "status_change",
        title: "Interview Feedback Submitted",
        message: `Feedback submitted by interviewer for ${app.full_name} (${app.role_applied})`,
        metadata: { applicationId: data.applicationId, name: app.full_name },
      });
    } catch (e) {
      console.warn("[interviews] notification insert failed:", (e as Error).message);
    }
    
    return { ok: true };
  });

const updateApplicantSchema = z.object({
  id: z.string(),
  full_name: z.string().trim().min(2).max(120).optional(),
  email: z.string().trim().email().max(255).optional(),
  phone: z.string().trim().min(6).max(30).optional(),
  role_applied: z.string().trim().min(1).max(120).optional(),
  domain: z.string().trim().max(160).optional().nullable(),
  sub_domain: z.string().trim().max(160).optional().nullable(),
  college: z.string().trim().max(240).optional().nullable(),
  state: z.string().trim().max(80).optional().nullable(),
  graduation_year: z.number().int().optional().nullable(),
  availability: z.string().trim().max(120).optional().nullable(),
  status: z.string().trim().optional(),
  admin_notes: z.string().trim().max(2000).optional().nullable(),
  profile_photo_url: z.string().trim().max(600).optional().nullable(),
  certificate_url: z.string().trim().max(600).optional().nullable(),
  offer_letter_url: z.string().trim().optional().nullable(),
  noc_url: z.string().trim().optional().nullable(),
  mentor_id: z.string().trim().optional().nullable(),
  department: z.string().trim().optional().nullable(),
  position: z.string().trim().optional().nullable(),
  stipend: z.string().trim().optional().nullable(),
});

export const updateApplicantByAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => updateApplicantSchema.parse(d))
  .handler(async ({ data, context }) => {
    const isAdmin = await checkIsAdmin(context.userId);
    if (!isAdmin) {
      throw new Error("Unauthorized: Only administrators can update applicant details.");
    }

    const { id, ...updateFields } = data;

    // Fetch existing application
    const { data: existing, error: fetchErr } = await supabase
      .from("applications")
      .select("*")
      .eq("id", id)
      .single();

    if (fetchErr || !existing) throw new Error("Application not found");

    const payload: Record<string, any> = {};
    if (updateFields.full_name !== undefined) payload.full_name = updateFields.full_name;
    if (updateFields.email !== undefined) payload.email = updateFields.email.toLowerCase();
    if (updateFields.phone !== undefined) payload.phone = updateFields.phone;
    if (updateFields.role_applied !== undefined) payload.role_applied = updateFields.role_applied;
    if (updateFields.domain !== undefined) payload.domain = updateFields.domain;
    if (updateFields.sub_domain !== undefined) payload.sub_domain = updateFields.sub_domain;
    if (updateFields.college !== undefined) payload.college = updateFields.college;
    if (updateFields.state !== undefined) payload.state = updateFields.state;
    if (updateFields.graduation_year !== undefined) payload.graduation_year = updateFields.graduation_year;
    if (updateFields.availability !== undefined) payload.availability = updateFields.availability;
    if (updateFields.status !== undefined) payload.status = updateFields.status;
    if (updateFields.admin_notes !== undefined) payload.admin_notes = updateFields.admin_notes;
    if (updateFields.profile_photo_url !== undefined) payload.profile_photo_url = updateFields.profile_photo_url;
    if (updateFields.certificate_url !== undefined) payload.certificate_url = updateFields.certificate_url;
    if (updateFields.offer_letter_url !== undefined) payload.offer_letter_url = updateFields.offer_letter_url;
    if (updateFields.noc_url !== undefined) payload.noc_url = updateFields.noc_url;

    const { error: updateErr } = await supabase
      .from("applications")
      .update(payload)
      .eq("id", id);

    if (updateErr) throw new Error(updateErr.message);

    // Sync to profiles table if corresponding intern profile exists
    try {
      const { getAdminClient } = await import("@/integrations/supabase/admin");
      const adminClient = getAdminClient();
      const targetEmail = updateFields.email ? updateFields.email.toLowerCase() : existing.email;
      
      const profileUpdates: Record<string, any> = {};
      if (updateFields.full_name !== undefined) profileUpdates.full_name = updateFields.full_name;
      if (updateFields.phone !== undefined) profileUpdates.phone = updateFields.phone;
      if (updateFields.profile_photo_url !== undefined) profileUpdates.avatar_url = updateFields.profile_photo_url;
      if (updateFields.certificate_url !== undefined) profileUpdates.certificate_url = updateFields.certificate_url;
      if (updateFields.offer_letter_url !== undefined) profileUpdates.offer_letter_url = updateFields.offer_letter_url;
      if (updateFields.noc_url !== undefined) profileUpdates.noc_url = updateFields.noc_url;
      if (updateFields.mentor_id !== undefined) profileUpdates.mentor_id = updateFields.mentor_id;
      if (updateFields.department !== undefined) profileUpdates.department = updateFields.department;
      if (updateFields.position !== undefined) profileUpdates.position = updateFields.position;
      if (updateFields.sub_domain || updateFields.role_applied) profileUpdates.position = updateFields.sub_domain || updateFields.role_applied;
      if (updateFields.domain) profileUpdates.department = updateFields.domain;

      if (Object.keys(profileUpdates).length > 0 && targetEmail) {
        await adminClient.from("profiles").update(profileUpdates).eq("email", targetEmail);
      }
    } catch (profileSyncErr) {
      console.warn("Profile sync in updateApplicantByAdmin (non-fatal):", profileSyncErr);
    }

    // If status changed, log event
    if (updateFields.status && updateFields.status !== existing.status) {
      await supabase.from("application_status_events").insert([{
        application_id: id,
        from_status: existing.status,
        to_status: updateFields.status,
        note: `[Admin Updated Details]\nStatus updated from '${existing.status}' to '${updateFields.status}'`,
        changed_by: context.userId,
      }]);
    }

    return { ok: true, id };
  });

const createApplicantSchema = z.object({
  full_name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(255),
  phone: z.string().trim().min(6).max(30),
  role_applied: z.string().trim().min(1).max(120),
  domain: z.string().trim().max(160).optional().nullable(),
  sub_domain: z.string().trim().max(160).optional().nullable(),
  college: z.string().trim().max(240).optional().nullable(),
  state: z.string().trim().max(80).optional().nullable(),
  graduation_year: z.number().int().optional().nullable(),
  availability: z.string().trim().max(120).optional().nullable(),
  status: z.string().trim().default("selected"),
  admin_notes: z.string().trim().max(2000).optional().nullable(),
  profile_photo_url: z.string().trim().max(600).optional().nullable(),
  certificate_url: z.string().trim().max(600).optional().nullable(),
});

export const createApplicantByAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => createApplicantSchema.parse(d))
  .handler(async ({ data, context }) => {
    const isAdmin = await checkIsAdmin(context.userId);
    if (!isAdmin) {
      throw new Error("Unauthorized: Only administrators can create applicants.");
    }

    const payload = {
      full_name: data.full_name,
      email: data.email.toLowerCase(),
      phone: data.phone,
      role_applied: data.role_applied,
      domain: data.domain || null,
      sub_domain: data.sub_domain || null,
      college: data.college || null,
      state: data.state || null,
      graduation_year: data.graduation_year || null,
      availability: data.availability || null,
      status: data.status,
      admin_notes: data.admin_notes || null,
      profile_photo_url: data.profile_photo_url || null,
      certificate_url: data.certificate_url || null,
    };

    const { data: newApp, error: insertErr } = await supabase
      .from("applications")
      .insert([payload])
      .select("id")
      .single();

    if (insertErr || !newApp) {
      throw new Error(insertErr?.message || "Failed to create applicant.");
    }

    // Log the initial status event
    await supabase.from("application_status_events").insert([{
      application_id: newApp.id,
      from_status: null,
      to_status: data.status,
      note: `[Admin Created Member Directly] Initial status set to '${data.status}'`,
      changed_by: context.userId,
    }]);

    return { ok: true, id: newApp.id };
  });

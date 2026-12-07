import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getAdminClient } from "@/integrations/supabase/admin";

const verifySchema = z.object({
  query: z.string().trim().min(1).max(200),
});

export const verifyNocCertificate = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => verifySchema.parse(d))
  .handler(async ({ data }) => {
    const adminClient = getAdminClient();
    const q = data.query.trim();
    const qLower = q.toLowerCase();

    let appRecord: any = null;

    // Determine if query looks like an email or a UUID
    const isEmail = q.includes("@");
    const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(q);
    
    // Extract a possible short ID (8 hex chars) or base Intern/Employee ID from CERT-/MKS-/REC-<BASE>-YYYY-XXXX
    const shortIdMatch = q.match(/[0-9a-fA-F]{8}/);
    const shortId = shortIdMatch ? shortIdMatch[0] : null;
    const certBaseMatch = q.match(/^(?:CERT|MKS|REC)-(.+?)-\d{4}-[A-Z0-9]{4}$/i);
    const certBaseId = certBaseMatch ? certBaseMatch[1] : null;

    if (isUUID) {
      const { data: byId } = await adminClient
        .from("applications")
        .select("*")
        .eq("id", q)
        .maybeSingle();
      if (byId) appRecord = byId;
    } else if (isEmail) {
      const { data: byEmail } = await adminClient
        .from("applications")
        .select("*")
        .eq("email", qLower)
        .order("created_at", { ascending: false })
        .limit(1);
      if (byEmail && byEmail.length > 0) appRecord = byEmail[0];
    } else {
      // Check by certificate_number or phone number in applications (with fallback if certificate_number col missing)
      const { data: byCertOrPhone, error: certOrPhoneErr } = await adminClient
        .from("applications")
        .select("*")
        .or(`certificate_number.ilike.${q},phone.eq.${q}`)
        .order("created_at", { ascending: false })
        .limit(1);
      if (!certOrPhoneErr && byCertOrPhone && byCertOrPhone.length > 0) {
        appRecord = byCertOrPhone[0];
      } else if (certOrPhoneErr) {
        const { data: byPhone } = await adminClient
          .from("applications")
          .select("*")
          .eq("phone", q)
          .order("created_at", { ascending: false })
          .limit(1);
        if (byPhone && byPhone.length > 0) appRecord = byPhone[0];
      }
    }

    // 1.5 Check intern_marksheets table if searching by Marksheet ID (MKS-...) or Intern ID
    let marksheetRecord: any = null;
    try {
      const { data: mks } = await adminClient
        .from("intern_marksheets")
        .select("*")
        .or(`marksheet_id.ilike.${q},intern_id.ilike.${q},email.eq.${qLower}`)
        .eq("is_published", true)
        .limit(1)
        .maybeSingle();
      if (mks) marksheetRecord = mks;
    } catch {}

    // 2. If not found by application table directly, try matching profiles certificate_number, marksheet_id, recommendation_letter_id, intern_id, employee_id, or email
    let profileRecord: any = null;
    if (!appRecord) {
      const searchConditions = [
        `email.eq.${qLower}`,
        `certificate_number.ilike.${q}`,
        `marksheet_id.ilike.${q}`,
        `recommendation_letter_id.ilike.${q}`,
        `intern_id.ilike.${q}`,
        `employee_id.ilike.${q}`,
      ];
      if (marksheetRecord?.user_id) {
        searchConditions.push(`id.eq.${marksheetRecord.user_id}`);
      }
      if (certBaseId) {
        searchConditions.push(`intern_id.ilike.${certBaseId}`);
        searchConditions.push(`employee_id.ilike.${certBaseId}`);
      }
      if (shortId) searchConditions.push(`intern_id.ilike.%${shortId}%`);
      else searchConditions.push(`intern_id.ilike.%${q}%`);

      let { data: prof, error: profErr } = await adminClient
        .from("profiles")
        .select("*, applications(*)")
        .or(searchConditions.join(","))
        .limit(1)
        .maybeSingle();

      if (profErr) {
        const fallbackConditions = [`email.eq.${qLower}`, `intern_id.ilike.${q}`, `employee_id.ilike.${q}`];
        if (marksheetRecord?.user_id) fallbackConditions.push(`id.eq.${marksheetRecord.user_id}`);
        if (certBaseId) {
          fallbackConditions.push(`intern_id.ilike.${certBaseId}`);
          fallbackConditions.push(`employee_id.ilike.${certBaseId}`);
        }
        if (shortId) fallbackConditions.push(`intern_id.ilike.%${shortId}%`);
        else fallbackConditions.push(`intern_id.ilike.%${q}%`);
        const retry = await adminClient
          .from("profiles")
          .select("*, applications(*)")
          .or(fallbackConditions.join(","))
          .limit(1)
          .maybeSingle();
        prof = retry.data;
      }

      if (prof) {
        profileRecord = prof;
        if (prof.applications) {
          appRecord = Array.isArray(prof.applications) ? prof.applications[0] : prof.applications;
        }
      }
    }

    if (!appRecord && profileRecord) {
      // Synthesize appRecord from profile details
      appRecord = {
        id: profileRecord.id,
        full_name: profileRecord.full_name,
        email: profileRecord.email,
        phone: profileRecord.emergency_contact || "",
        college: "Academic Institution",
        state: "Andhra Pradesh",
        domain: profileRecord.department || "Technology & Software",
        sub_domain: profileRecord.position || "Full Stack Web Development",
        status: "hired",
        created_at: profileRecord.created_at || new Date().toISOString(),
        profile_photo_url: profileRecord.avatar_url || null,
        certificate_url: profileRecord.certificate_url || null,
        certificate_number: profileRecord.certificate_number || null,
      };
    }

    if (!appRecord || !appRecord.id) {
      return {
        found: false,
        message: "No official NOC or selection record found matching the provided Registration ID or Email address.",
      };
    }

    // Fetch corresponding profile for intern_id, certificate_number & dates if present
    let profile: any = profileRecord;
    if (!profile && appRecord.email) {
      const { data: profData, error: profSelectErr } = await adminClient
        .from("profiles")
        .select("id, role, intern_id, employee_id, start_date, end_date, department, position, avatar_url, certificate_number, certificate_url")
        .eq("email", appRecord.email)
        .maybeSingle();
      if (!profSelectErr && profData) {
        profile = profData;
      } else if (profSelectErr) {
        const { data: fallbackProf } = await adminClient
          .from("profiles")
          .select("*")
          .eq("email", appRecord.email)
          .maybeSingle();
        profile = fallbackProf;
      }
    }

    // Fallback to auth user_metadata for certificate / marksheet / recommendation letter if DB columns aren't migrated yet
    let authMetaCertNumber: string | null = null;
    let authMetaCertUrl: string | null = null;
    let authMetaMarksheetId: string | null = null;
    let authMetaRecId: string | null = null;
    let authMetaRecUrl: string | null = null;
    let authMetaEmployeeId: string | null = null;
    let authMetaEmployeeStartDate: string | null = null;
    let promoMeta: any = null;
    const targetUserId = profile?.id || (profileRecord?.id) || marksheetRecord?.user_id || null;
    if (targetUserId) {
      try {
        const { data: authUserRes } = await adminClient.auth.admin.getUserById(targetUserId);
        const um = authUserRes?.user?.user_metadata || {};
        authMetaCertNumber = um.certificate_number || null;
        authMetaCertUrl = um.certificate_url || null;
        authMetaMarksheetId = um.marksheet_id || null;
        authMetaRecId = um.recommendation_letter_id || null;
        authMetaRecUrl = um.recommendation_letter_url || null;
        authMetaEmployeeId = um.employee_id || null;
        authMetaEmployeeStartDate = um.employee_start_date || null;
      } catch (e) {
        // non-fatal
      }
      try {
        const { data: sPromo } = await adminClient
          .from("site_settings")
          .select("value")
          .eq("id", `promotion_${targetUserId}`)
          .maybeSingle();
        if (sPromo?.value) promoMeta = JSON.parse(sPromo.value);
      } catch {}
      if (!marksheetRecord) {
        try {
          const { data: mks2 } = await adminClient
            .from("intern_marksheets")
            .select("*")
            .eq("user_id", targetUserId)
            .eq("is_published", true)
            .maybeSingle();
          if (mks2) marksheetRecord = mks2;
        } catch {}
      }
      if (!marksheetRecord) {
        try {
          const { data: sMks } = await adminClient
            .from("site_settings")
            .select("value")
            .eq("id", `marksheet_${targetUserId}`)
            .maybeSingle();
          if (sMks?.value) {
            const parsed = JSON.parse(sMks.value);
            if (parsed?.is_published !== false) marksheetRecord = parsed;
          }
        } catch {}
      }
    }

    // Sign NOC PDF URL from storage bucket
    let nocPdfUrl: string | null = null;
    try {
      const filepath = `nocs/${appRecord.id}_NOC.pdf`;
      const { data: signedData } = await adminClient.storage
        .from("default")
        .createSignedUrl(filepath, 60 * 60 * 24); // 24 hours validity

      if (signedData?.signedUrl) {
        nocPdfUrl = signedData.signedUrl;
      } else {
        const { data: pubData } = adminClient.storage
          .from("default")
          .getPublicUrl(filepath);
        nocPdfUrl = pubData?.publicUrl || null;
      }
    } catch (e) {
      console.warn("[verifyNocCertificate] NOC PDF fetch error:", e);
    }

    // Resolve & re-sign certificateUrl if it points to Supabase Storage
    let resolvedCertUrl: string | null =
      profile?.certificate_url || appRecord.certificate_url || authMetaCertUrl || null;
    if (resolvedCertUrl && resolvedCertUrl.includes("/storage/v1/object/")) {
      try {
        const match = resolvedCertUrl.match(/\/storage\/v1\/object\/(sign|public)\/([^\/]+)\/(.+)/);
        if (match) {
          const bucket = match[2];
          const filePath = decodeURIComponent(match[3]).split("?")[0];
          const { data: signedCert } = await adminClient.storage.from(bucket).createSignedUrl(filePath, 60 * 60 * 24);
          if (signedCert?.signedUrl) resolvedCertUrl = signedCert.signedUrl;
        }
      } catch (e) {
        console.warn("[verifyNocCertificate] Certificate URL re-sign error:", e);
      }
    }

    const refId = appRecord.id.slice(0, 8).toUpperCase();
    const formattedDate = new Date(appRecord.created_at).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    });

    return {
      found: true,
      certificate: {
        id: appRecord.id,
        referenceId: `NOC/VYN/2026/${refId}`,
        fullName: appRecord.full_name,
        email: appRecord.email,
        phone: appRecord.phone,
        college: appRecord.college || "Academic Institution",
        state: appRecord.state || "Andhra Pradesh",
        domain: appRecord.domain || appRecord.role_applied || "Technology & Software",
        subDomain: appRecord.sub_domain || "Full Stack Web Development",
        status: appRecord.status || "selected",
        issueDate: formattedDate,
        profilePhotoUrl: profile?.avatar_url || appRecord.profile_photo_url || null,
        internId: profile?.intern_id || promoMeta?.intern_id || `VYNT-08/26-${refId}`,
        employeeId: profile?.employee_id || promoMeta?.employee_id || authMetaEmployeeId || null,
        isPromotedToEmployee: Boolean(profile?.role === "employee" || profile?.employee_id || promoMeta?.employee_id || authMetaEmployeeId),
        promotedDate: promoMeta?.promoted_date || authMetaEmployeeStartDate || null,
        employeePosition: promoMeta?.position || (profile?.role === "employee" ? profile?.position : null) || null,
        startDate: profile?.start_date || formattedDate,
        endDate: profile?.end_date || "3 Months Duration",
        pdfUrl: nocPdfUrl,
        certificateNumber: profile?.certificate_number || appRecord.certificate_number || authMetaCertNumber || null,
        certificateUrl: resolvedCertUrl,
        marksheetId: marksheetRecord?.marksheet_id || profile?.marksheet_id || appRecord.marksheet_id || authMetaMarksheetId || null,
        marksheetData: marksheetRecord || null,
        recommendationLetterId: profile?.recommendation_letter_id || appRecord.recommendation_letter_id || authMetaRecId || null,
        recommendationLetterUrl: profile?.recommendation_letter_url || appRecord.recommendation_letter_url || authMetaRecUrl || null,
        udyamReg: "UDYAM-AP-10-0143100",
        corporateAddress: "Dwaraka Nagar, Visakhapatnam - 530016, AP, India",
        isoStatus: "ISO 9001:2015 Certified & Digitally Signed",
      },
    };
  });

const savePdfSchema = z.object({
  applicationId: z.string().min(1),
  pdfBase64: z.string().min(1),
});

export const proxyImageFetch = createServerFn({ method: "POST" })
  .validator((d: any) => {
    if (typeof d === "string") return d;
    if (typeof d === "object" && d !== null) {
      if (typeof d.data === "string") return d.data;
      if (typeof d.url === "string") return d.url;
      if (typeof d.data?.data === "string") return d.data.data;
    }
    return String(d || "");
  })
  .handler(async ({ data: rawUrl }) => {
    try {
      if (!rawUrl || typeof rawUrl !== "string" || !rawUrl.trim()) return null;
      const targetStr = rawUrl.trim();
      if (targetStr.startsWith("data:image")) return targetStr;

      // Handle relative paths directly on server filesystem
      if (targetStr.startsWith("/")) {
        try {
          const fs = await import("fs");
          const path = await import("path");
          const filePath = path.join(process.cwd(), "public", targetStr.replace(/^\//, ""));
          if (fs.existsSync(filePath)) {
            const buffer = fs.readFileSync(filePath);
            const ext = targetStr.split(".").pop()?.toLowerCase() || "png";
            const mime = ext === "jpg" || ext === "jpeg" ? "image/jpeg" : ext === "svg" ? "image/svg+xml" : "image/png";
            return `data:${mime};base64,${buffer.toString("base64")}`;
          }
        } catch (localErr) {
          console.warn("[proxyImageFetch] Local file read failed:", localErr);
        }
      }

      const { resolveGooglePhotosUrl } = await import("./google-photos");
      const url = (await resolveGooglePhotosUrl(targetStr)) || targetStr;
      
      let res = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
        },
        redirect: "follow"
      });

      // If initial fetch failed or returned HTML and it was a Google Drive link, try alternative direct CDN
      if ((!res.ok || (res.headers.get("content-type") || "").includes("text/html")) && targetStr.includes("drive.google.com")) {
        const driveMatch = targetStr.match(/\/file\/d\/([a-zA-Z0-9_-]+)/) || targetStr.match(/[?&]id=([a-zA-Z0-9_-]+)/);
        if (driveMatch && driveMatch[1]) {
          const fallbackUrls = [
            `https://drive.google.com/thumbnail?id=${driveMatch[1]}&sz=w1000`,
            `https://lh3.googleusercontent.com/d/${driveMatch[1]}=w1000`,
            `https://lh3.googleusercontent.com/d/${driveMatch[1]}`,
            `https://drive.google.com/uc?export=download&id=${driveMatch[1]}`
          ];

          for (const fbUrl of fallbackUrls) {
            try {
              const fallbackRes = await fetch(fbUrl, { redirect: "follow" });
              if (fallbackRes.ok && !(fallbackRes.headers.get("content-type") || "").includes("text/html")) {
                res = fallbackRes;
                break;
              }
            } catch (e) {
              // Try next
            }
          }
        }
      }

      if (!res.ok) {
        console.warn("[proxyImageFetch] Fetch failed with status:", res.status, "for URL:", url);
        return null;
      }
      const contentType = res.headers.get("content-type") || "image/png";
      if (contentType.includes("text/html") || contentType.includes("application/json")) {
        console.warn("[proxyImageFetch] Non-image content type returned:", contentType);
        return null;
      }

      const buffer = await res.arrayBuffer();
      const b64 = Buffer.from(buffer).toString("base64");
      return `data:${contentType};base64,${b64}`;
    } catch (err) {
      console.error("[proxyImageFetch] error:", err);
      return null;
    }
  });

export const updateNocUrl = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ 
    applicationId: z.string(), 
    publicUrl: z.string(),
    enableDownload: z.boolean().optional().default(true)
  }).parse(d))
  .handler(async ({ data }) => {
    const adminClient = getAdminClient();
    const isDownloadEnabled = data.enableDownload ?? true;

    // Persist to site_settings (works immediately and reliably)
    try {
      await adminClient.from("site_settings").upsert({
        id: `noc_enabled_${data.applicationId}`,
        enabled: isDownloadEnabled,
        value: { url: data.publicUrl, enabled: isDownloadEnabled },
        updated_at: new Date().toISOString()
      });
    } catch (e) {
      console.warn("[updateNocUrl] site_settings upsert error:", e);
    }

    try {
      const { data: appData } = await adminClient.from("applications").select("email").eq("id", data.applicationId).maybeSingle();
      if (appData?.email) {
        const emailKey = appData.email.toLowerCase().trim();
        await adminClient.from("site_settings").upsert({
          id: `noc_enabled_${emailKey}`,
          enabled: isDownloadEnabled,
          value: { url: data.publicUrl, enabled: isDownloadEnabled },
          updated_at: new Date().toISOString()
        });

        await adminClient.from("profiles").update({ 
          noc_url: data.publicUrl, 
          updated_at: new Date().toISOString() 
        }).ilike("email", emailKey);
      }
    } catch (e) {
      console.warn("[updateNocUrl] email profile update non-fatal:", e);
    }

    try {
      await adminClient.from("applications").update({ 
        noc_url: data.publicUrl, 
        updated_at: new Date().toISOString() 
      }).eq("id", data.applicationId);

      await adminClient.from("profiles").update({ 
        noc_url: data.publicUrl, 
        updated_at: new Date().toISOString() 
      }).eq("id", data.applicationId);
    } catch (e) {
      console.warn("[updateNocUrl] table noc_url update non-fatal:", e);
    }

    return { success: true, url: data.publicUrl, enabled: isDownloadEnabled };
  });

export const saveNocPdf = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => savePdfSchema.parse(d))
  .handler(async ({ data }) => {
    const adminClient = getAdminClient();
    const base64Data = data.pdfBase64.replace(/^data:application\/pdf;base64,/, "");
    const pdfBuffer = Buffer.from(base64Data, "base64");
    const filepath = `nocs/${data.applicationId}_NOC.pdf`;

    const { error: uploadError } = await adminClient.storage
      .from("default")
      .upload(filepath, pdfBuffer, {
        contentType: "application/pdf",
        upsert: true,
      });

    if (uploadError) {
      throw new Error(`Failed to upload NOC PDF: ${uploadError.message}`);
    }

    const { data: publicUrlData } = adminClient.storage
      .from("default")
      .getPublicUrl(filepath);

    const publicUrl = publicUrlData.publicUrl;

    // Persist to site_settings
    try {
      await adminClient.from("site_settings").upsert({
        id: `noc_enabled_${data.applicationId}`,
        enabled: true,
        value: { url: publicUrl, enabled: true },
        updated_at: new Date().toISOString()
      });
    } catch (e) {
      console.warn("[saveNocPdf] site_settings upsert error:", e);
    }

    try {
      const { data: appData } = await adminClient.from("applications").select("email").eq("id", data.applicationId).maybeSingle();
      if (appData?.email) {
        const emailKey = appData.email.toLowerCase().trim();
        await adminClient.from("site_settings").upsert({
          id: `noc_enabled_${emailKey}`,
          enabled: true,
          value: { url: publicUrl, enabled: true },
          updated_at: new Date().toISOString()
        });

        await adminClient.from("profiles").update({ 
          noc_url: publicUrl, 
          updated_at: new Date().toISOString() 
        }).ilike("email", emailKey);
      }
    } catch (e) {
      console.warn("[saveNocPdf] email profile update non-fatal:", e);
    }

    try {
      await adminClient.from("applications").update({ 
        noc_url: publicUrl, 
        updated_at: new Date().toISOString() 
      }).eq("id", data.applicationId);

      await adminClient.from("profiles").update({ 
        noc_url: publicUrl, 
        updated_at: new Date().toISOString() 
      }).eq("id", data.applicationId);
    } catch (e) {
      console.warn("[saveNocPdf] table noc_url update non-fatal:", e);
    }

    return { success: true, url: publicUrl, filepath };
  });

export const saveInternshipCertificatePdf = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => savePdfSchema.parse(d))
  .handler(async ({ data }) => {
    const adminClient = getAdminClient();
    const base64Data = data.pdfBase64.replace(/^data:application\/pdf;base64,/, "");
    const pdfBuffer = Buffer.from(base64Data, "base64");
    const filepath = `certificates/${data.applicationId}_Certificate.pdf`;

    const { error: uploadError } = await adminClient.storage
      .from("default")
      .upload(filepath, pdfBuffer, {
        contentType: "application/pdf",
        upsert: true,
      });

    if (uploadError) throw new Error(uploadError.message);

    const { data: { publicUrl } } = adminClient.storage
      .from("default")
      .getPublicUrl(filepath);

    await adminClient.from("applications").update({ certificate_url: publicUrl }).eq("id", data.applicationId);

    return { success: true, url: publicUrl };
  });

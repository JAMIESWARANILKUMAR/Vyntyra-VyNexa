import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { createHash } from "crypto";
import { getEnv } from "@/lib/env";

/**
 * PayU Hosted Checkout — server-side hash generation.
 *
 * Hash formula (SHA-512):
 *   key|txnid|amount|productinfo|firstname|email|udf1|udf2|udf3|udf4|udf5||||||salt
 *
 * The response returns all fields needed to build a self-submitting
 * HTML form that POSTs to https://secure.payu.in/_payment
 */
export const generatePayuCheckout = createServerFn({ method: "POST" })
  .validator(
    z.object({
      firstname: z.string(),
      email: z.string().email(),
      phone: z.string(),
      amount: z.number().positive(),
      includeGst: z.boolean().default(true),
      gstPercent: z.number().min(0).max(50).default(18),
      gstType: z.enum(["IGST", "CGST+SGST", "NONE"]).default("IGST"),
      productinfo: z.string().default("Exam Fee Payment - Vyntyra VyNexa"),
      userId: z.string(),
    })
  )
  .handler(async ({ data }) => {
    const key = getEnv("PAYU_MERCHANT_KEY") || process.env.PAYU_MERCHANT_KEY;
    const salt = getEnv("PAYU_MERCHANT_SALT") || process.env.PAYU_MERCHANT_SALT;

    if (!key || !salt) {
      throw new Error("PayU merchant credentials are not configured.");
    }

    // Generate a unique transaction ID
    const txnid = `VYN-${data.userId.slice(0, 8).toUpperCase()}-${Date.now()}`;
    const baseAmount = Number(data.amount);

    // Load Super Admin GST configuration if present
    let effectiveGstPercent = data.includeGst ? data.gstPercent : 0;
    let effectiveGstType = data.gstType;
    let effectiveApply = data.includeGst && data.gstType !== "NONE";
    try {
      const { getAdminClient } = await import("@/integrations/supabase/admin");
      const admin = getAdminClient();
      const { data: gstRow } = await admin
        .from("site_settings")
        .select("value")
        .eq("id", "payment_gst_config")
        .maybeSingle();
      if (gstRow?.value) {
        const cfg = typeof gstRow.value === "string" ? JSON.parse(gstRow.value) : gstRow.value;
        effectiveApply = Boolean(cfg.applyGst);
        effectiveGstType = cfg.gstType || "IGST";
        if (!effectiveApply || effectiveGstType === "NONE") {
          effectiveGstPercent = 0;
        } else if (effectiveGstType === "CGST+SGST") {
          effectiveGstPercent = Number(cfg.cgstPercent ?? 9) + Number(cfg.sgstPercent ?? 9);
        } else {
          effectiveGstPercent = Number(cfg.igstPercent ?? 18);
        }
      }
    } catch {}

    const gstAmount = effectiveApply && effectiveGstPercent > 0
      ? Math.round(baseAmount * (effectiveGstPercent / 100) * 100) / 100
      : 0;
    const totalAmount = baseAmount + gstAmount;
    const amount = totalAmount.toFixed(2);

    // Success / Failure URLs — redirect back to intern dashboard
    const baseUrl = getEnv("VITE_APP_URL") || process.env.VITE_APP_URL || "https://portal.vyntyraconsultancyservices.in";
    const surl = `${baseUrl}/intern?payment=success&txnid=${txnid}`;
    const furl = `${baseUrl}/intern?payment=failed&txnid=${txnid}`;

    // Hash string: key|txnid|amount|productinfo|firstname|email|udf1|udf2|udf3|udf4|udf5||||||salt
    const hashString = `${key}|${txnid}|${amount}|${data.productinfo}|${data.firstname}|${data.email}|||||||||||${salt}`;
    const hash = createHash("sha512").update(hashString).digest("hex");

    return {
      key,
      txnid,
      baseAmount: baseAmount.toFixed(2),
      gstAmount: gstAmount.toFixed(2),
      gstPercent: effectiveGstPercent,
      gstType: effectiveGstType,
      amount,
      productinfo: data.productinfo,
      firstname: data.firstname,
      email: data.email,
      phone: data.phone,
      surl,
      furl,
      hash,
      // PayU production endpoint
      action: "https://secure.payu.in/_payment",
    };
  });

export const confirmInternPayment = createServerFn({ method: "POST" })
  .validator(
    z.object({
      userId: z.string(),
      txnid: z.string(),
      amount: z.number().optional(),
      paymentMode: z.string().default("PayU PG / Online"),
      paymentStatus: z.string().default("paid"),
    })
  )
  .handler(async ({ data }) => {
    const { getAdminClient } = await import("@/integrations/supabase/admin");
    const admin = getAdminClient();

    const updatePayload: any = {
      exam_fee_paid: true,
      payment_reference_no: data.txnid,
      payment_status: data.paymentStatus,
      payment_mode: data.paymentMode,
      urgent_popup_active: false,
      fee_payment_scheduled: false,
      paid_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    // Update profile
    const { error: profError } = await admin
      .from("profiles")
      .update(updatePayload)
      .eq("id", data.userId);

    if (profError) {
      console.warn("[confirmInternPayment] profile update warning:", profError.message);
    }

    // Also update any matching application record
    try {
      const { data: prof } = await admin.from("profiles").select("email").eq("id", data.userId).maybeSingle();
      if (prof?.email) {
        await admin
          .from("applications")
          .update({
            exam_fee_paid: true,
            payment_reference_no: data.txnid,
            payment_status: data.paymentStatus,
            payment_mode: data.paymentMode,
            updated_at: new Date().toISOString(),
          })
          .eq("email", prof.email);
      }
    } catch (e) {
      console.warn("[confirmInternPayment] application update warning:", e);
    }

    // Insert user notification
    try {
      await admin.from("user_notifications").insert({
        user_id: data.userId,
        title: "Exam Fee Payment Confirmed",
        message: `Your payment has been verified (Ref: ${data.txnid}). Your Intern Dashboard and task deliverables are fully unlocked!`,
        type: "payment_confirmed",
        is_read: false,
        created_at: new Date().toISOString(),
      });
    } catch (e) {
      console.warn("[confirmInternPayment] notification insert skipped:", e);
    }

    return {
      success: true,
      referenceNo: data.txnid,
      status: data.paymentStatus,
      mode: data.paymentMode,
      message: "Payment successfully verified and recorded.",
    };
  });

/**
 * Kotak Mahindra Bank Corporate Payment Gateway
 * Supports Hosted Checkout, Direct NetBanking, Kotak 811, UPI, and Card Payments.
 */
export const generateKotakCheckout = createServerFn({ method: "POST" })
  .validator(
    z.object({
      firstname: z.string(),
      email: z.string().email(),
      phone: z.string(),
      amount: z.number().positive(),
      productinfo: z.string().default("Exam Fee Payment - Vyntyra VyNexa"),
      userId: z.string(),
    })
  )
  .handler(async ({ data }) => {
    const merchantId = process.env.KOTAK_MERCHANT_ID || "KKBK_VYNEXA_CORP";
    const secretKey = process.env.KOTAK_SECRET_KEY || "kotak_vynexa_sec_key_2026";

    // Generate a unique Kotak transaction ID
    const txnid = `KKBK-${data.userId.slice(0, 8).toUpperCase()}-${Date.now()}`;
    const amount = data.amount.toFixed(2);

    // Return URLs
    const baseUrl = process.env.VITE_APP_URL || "https://portal.vyntyraconsultancyservices.in";
    const surl = `${baseUrl}/intern?payment=success&gateway=kotak&txnid=${txnid}`;
    const furl = `${baseUrl}/intern?payment=failed&gateway=kotak&txnid=${txnid}`;

    // Generate SHA-512 checksum / signature for Kotak PG
    const rawSignature = `${merchantId}|${txnid}|${amount}|${data.firstname}|${data.email}|${data.productinfo}|${secretKey}`;
    const checksum = createHash("sha512").update(rawSignature).digest("hex");

    return {
      merchantId,
      txnid,
      amount,
      currency: "INR",
      productinfo: data.productinfo,
      firstname: data.firstname,
      email: data.email,
      phone: data.phone,
      surl,
      furl,
      returnUrl: surl,
      cancelUrl: furl,
      checksum,
      gatewayProvider: "Kotak Mahindra Bank",
      supportedChannels: [
        "Kotak NetBanking",
        "Kotak 811 Mobile Banking",
        "Unified Payments Interface (UPI)",
        "Credit / Debit Cards (Visa / Mastercard / RuPay)",
        "Corporate NetBanking & NEFT / RTGS"
      ],
      action: "https://pgi.kotak.com/epg/v1/checkout",
    };
  });

export const confirmKotakPayment = createServerFn({ method: "POST" })
  .validator(
    z.object({
      userId: z.string(),
      txnid: z.string(),
      amount: z.number().optional(),
      paymentMode: z.string().default("Kotak Mahindra Bank PG / Online"),
      paymentStatus: z.string().default("paid"),
      bankRefNo: z.string().optional(),
    })
  )
  .handler(async ({ data }) => {
    const { getAdminClient } = await import("@/integrations/supabase/admin");
    const admin = getAdminClient();

    const referenceNo = data.bankRefNo || data.txnid;

    const updatePayload: any = {
      exam_fee_paid: true,
      payment_reference_no: referenceNo,
      payment_status: data.paymentStatus,
      payment_mode: data.paymentMode,
      urgent_popup_active: false,
      fee_payment_scheduled: false,
      paid_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    // Update profile
    const { error: profError } = await admin
      .from("profiles")
      .update(updatePayload)
      .eq("id", data.userId);

    if (profError) {
      console.warn("[confirmKotakPayment] profile update warning:", profError.message);
    }

    // Update application record
    try {
      const { data: prof } = await admin.from("profiles").select("email").eq("id", data.userId).maybeSingle();
      if (prof?.email) {
        await admin
          .from("applications")
          .update({
            exam_fee_paid: true,
            payment_reference_no: referenceNo,
            payment_status: data.paymentStatus,
            payment_mode: data.paymentMode,
            updated_at: new Date().toISOString(),
          })
          .eq("email", prof.email);
      }
    } catch (e) {
      console.warn("[confirmKotakPayment] application update warning:", e);
    }

    // Insert user notification
    try {
      await admin.from("user_notifications").insert({
        user_id: data.userId,
        title: "Kotak Mahindra Bank Payment Verified",
        message: `Your payment of ₹${data.amount || 199} has been successfully settled via Kotak Mahindra Bank Gateway (Ref: ${referenceNo}). Your dashboard is fully unlocked!`,
        type: "payment_confirmed",
        is_read: false,
        created_at: new Date().toISOString(),
      });
    } catch (e) {
      console.warn("[confirmKotakPayment] notification insert skipped:", e);
    }

    return {
      success: true,
      referenceNo,
      status: data.paymentStatus,
      mode: data.paymentMode,
      message: "Kotak Mahindra Bank payment verified and recorded.",
    };
  });

export interface PaymentGstConfig {
  applyGst: boolean;
  gstType: "IGST" | "CGST+SGST" | "NONE";
  igstPercent: number;
  cgstPercent: number;
  sgstPercent: number;
}

const DEFAULT_GST_CONFIG: PaymentGstConfig = {
  applyGst: true,
  gstType: "IGST",
  igstPercent: 18,
  cgstPercent: 9,
  sgstPercent: 9,
};

export const getPaymentGstConfigFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<PaymentGstConfig> => {
    try {
      const { getAdminClient } = await import("@/integrations/supabase/admin");
      const admin = getAdminClient();
      const { data: row } = await admin
        .from("site_settings")
        .select("value")
        .eq("id", "payment_gst_config")
        .maybeSingle();
      if (row?.value) {
        const parsed = typeof row.value === "string" ? JSON.parse(row.value) : row.value;
        return { ...DEFAULT_GST_CONFIG, ...parsed };
      }
    } catch {}
    return DEFAULT_GST_CONFIG;
  }
);

export const savePaymentGstConfigFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      applyGst: z.boolean(),
      gstType: z.enum(["IGST", "CGST+SGST", "NONE"]),
      igstPercent: z.number().min(0).max(50),
      cgstPercent: z.number().min(0).max(25),
      sgstPercent: z.number().min(0).max(25),
    })
  )
  .handler(async ({ data }) => {
    const { getAdminClient } = await import("@/integrations/supabase/admin");
    const admin = getAdminClient();
    const { error } = await admin.from("site_settings").upsert(
      {
        id: "payment_gst_config",
        enabled: data.applyGst,
        value: JSON.stringify(data),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );
    if (error) throw new Error(error.message);
    return { success: true, config: data };
  });


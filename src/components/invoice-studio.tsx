import { useState, useEffect, useMemo } from "react";
import { toast } from "sonner";
import {
  Download,
  Mail,
  Plus,
  Trash2,
  Upload,
  RefreshCw,
  Palette,
  Sparkles,
  FileText,
  CheckCircle2,
  Building2,
  PenTool,
  Image as ImageIcon,
  CreditCard,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { loadImageAsDataUrl } from "@/lib/pdf-image-helper";
import {
  listPaymentGatewayTransactions,
  sendPaymentTransactionEmail,
  type PaymentGatewayTransaction,
} from "@/lib/payment-emails.functions";

interface InvoiceLineItem {
  id: string;
  description: string;
  qty: number;
  unitPrice: number;
  taxPercent: number;
}

const ACCENT_PRESETS = [
  { label: "Executive Slate", hex: "#0f172a" },
  { label: "Royal Blue", hex: "#1d4ed8" },
  { label: "Emerald", hex: "#059669" },
  { label: "Indigo", hex: "#4f46e5" },
  { label: "Amber Gold", hex: "#b45309" },
];

const LOGO_PRESETS = [
  { label: "VyNexa Emblem", url: "/icon-512.png" },
  { label: "Vyntyra Wordmark", url: "/vyntyra-logo.png" },
];

const STATUS_BADGES = [
  "PAID & VERIFIED",
  "TAX INVOICE",
  "PENDING PAYMENT",
  "SCHOLARSHIP / EXEMPTED",
] as const;

export function InvoiceStudio() {
  const [transactions, setTransactions] = useState<PaymentGatewayTransaction[]>([]);
  const [loadingTx, setLoadingTx] = useState(false);
  const [selectedTxId, setSelectedTxId] = useState<string>("");

  // Canva-style Branding & Design State
  const [accentHex, setAccentHex] = useState("#0f172a");
  const [logoSrc, setLogoSrc] = useState("/icon-512.png");
  const [sigSrc, setSigSrc] = useState("/signature.png");
  const [statusBadge, setStatusBadge] = useState<(typeof STATUS_BADGES)[number]>("PAID & VERIFIED");

  // Issuer / Company Details
  const [companyName, setCompanyName] = useState("Vyntyra Consultancy Services");
  const [companyTagline, setCompanyTagline] = useState("Project VyNexa · ISO-Aligned Talent & Assessment Portal");
  const [companyAddress, setCompanyAddress] = useState("Dwaraka Nagar, Visakhapatnam - 530016, Andhra Pradesh, India");
  const [companyReg, setCompanyReg] = useState("MSME Reg: UDYAM-AP-10-0143100");
  const [companyEmail, setCompanyEmail] = useState("payments@vyntyraconsultancyservices.in");

  // Signatory
  const [signatoryName, setSignatoryName] = useState("Jami Eswar Anil Kumar");
  const [signatoryTitle, setSignatoryTitle] = useState("Founder & Managing Director");

  // Invoice & Recipient Details
  const [invoiceNumber, setInvoiceNumber] = useState(`INV-VYN-${new Date().getFullYear()}-0001`);
  const [invoiceDate, setInvoiceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [paymentRef, setPaymentRef] = useState("PAYU-TXN-VERIFIED");
  const [paymentMode, setPaymentMode] = useState("PayU Online");
  const [gatewayName, setGatewayName] = useState("PayU / UPI Gateway");

  const [clientName, setClientName] = useState("Candidate Name");
  const [clientEmail, setClientEmail] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [clientInternId, setClientInternId] = useState("VYNT-08/26-0001");
  const [clientAddress, setClientAddress] = useState("");

  const [lineItems, setLineItems] = useState<InvoiceLineItem[]>([
    {
      id: "item-1",
      description: "Project VyNexa Assessment, Task Evaluation & Official Certification Fee",
      qty: 1,
      unitPrice: 499,
      taxPercent: 0,
    },
  ]);

  const [invoiceNotes, setInvoiceNotes] = useState(
    "Thank you for choosing Vyntyra Consultancy Services. This invoice is electronically verified against our payment gateway ledger. For billing queries, contact payments@vyntyraconsultancyservices.in."
  );

  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);

  const fetchTransactions = async () => {
    setLoadingTx(true);
    try {
      const data = await listPaymentGatewayTransactions();
      setTransactions(data || []);
    } catch (err: any) {
      toast.error(err?.message || "Failed to load payment gateway records");
    } finally {
      setLoadingTx(false);
    }
  };

  useEffect(() => {
    fetchTransactions();
  }, []);

  const exportPaymentsCsv = () => {
    const rows = transactions.length > 0 ? transactions : [];
    if (rows.length === 0) {
      toast.error("No payment gateway transactions available to export.");
      return;
    }
    const headers = [
      "Invoice Number",
      "Candidate Name",
      "Email",
      "Phone",
      "Intern ID",
      "Base Amount (INR)",
      "GST / IGST 18% (INR)",
      "Total Amount (INR)",
      "Payment Mode",
      "Gateway",
      "Reference / UTR",
      "Status",
      "Paid At",
    ];
    const esc = (v: any) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csvLines = [
      headers.join(","),
      ...rows.map((t) => {
        const base = Number(t.amount || 0);
        const gst = Math.round(base * 0.18 * 100) / 100;
        const total = base + gst;
        return [
          esc(t.invoice_number),
          esc(t.full_name),
          esc(t.email),
          esc(t.phone),
          esc(t.intern_id),
          base.toFixed(2),
          gst.toFixed(2),
          total.toFixed(2),
          esc(t.payment_mode),
          esc(t.gateway_name),
          esc(t.payment_reference_no),
          esc(t.payment_status),
          esc(t.paid_at),
        ].join(",");
      }),
    ];
    const blob = new Blob([csvLines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Vyntyra_Payments_Ledger_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${rows.length} payment record(s) to CSV!`);
  };

  const applyTransaction = (txId: string) => {
    setSelectedTxId(txId);
    const tx = transactions.find((t) => t.id === txId);
    if (!tx) return;
    setInvoiceNumber(tx.invoice_number);
    setInvoiceDate(tx.paid_at ? tx.paid_at.slice(0, 10) : new Date().toISOString().slice(0, 10));
    setPaymentRef(tx.payment_reference_no || "GATEWAY-VERIFIED");
    setPaymentMode(tx.payment_mode || "PayU Online");
    setGatewayName(tx.gateway_name || "PayU / UPI Gateway");
    setClientName(tx.full_name);
    setClientEmail(tx.email);
    setClientPhone(tx.phone);
    setClientInternId(tx.intern_id);
    setClientAddress(tx.address);
    setStatusBadge(tx.payment_status === "PAID" ? "PAID & VERIFIED" : "PENDING PAYMENT");
    setLineItems([
      {
        id: "item-1",
        description: `Project VyNexa Assessment & Certification Fee (${tx.intern_id})`,
        qty: 1,
        unitPrice: tx.amount > 0 ? tx.amount : 499,
        taxPercent: 0,
      },
    ]);
    toast.success(`Loaded gateway record for ${tx.full_name} (${tx.invoice_number})`);
  };

  const handleImageUpload = (file: File | undefined, target: "logo" | "sig") => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        if (target === "logo") {
          setLogoSrc(reader.result);
          toast.success("Custom logo applied to canvas");
        } else {
          setSigSrc(reader.result);
          toast.success("Custom signature applied to canvas");
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const addLineItem = () => {
    setLineItems((prev) => [
      ...prev,
      {
        id: `item-${Date.now()}`,
        description: "Additional Service / Processing Fee",
        qty: 1,
        unitPrice: 0,
        taxPercent: 0,
      },
    ]);
  };

  const updateLineItem = (id: string, patch: Partial<InvoiceLineItem>) => {
    setLineItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const removeLineItem = (id: string) => {
    if (lineItems.length <= 1) return;
    setLineItems((prev) => prev.filter((it) => it.id !== id));
  };

  const totals = useMemo(() => {
    let subtotal = 0;
    let taxTotal = 0;
    for (const item of lineItems) {
      const lineSub = Number(item.qty || 0) * Number(item.unitPrice || 0);
      const lineTax = (lineSub * Number(item.taxPercent || 0)) / 100;
      subtotal += lineSub;
      taxTotal += lineTax;
    }
    return {
      subtotal,
      taxTotal,
      grandTotal: subtotal + taxTotal,
    };
  }, [lineItems]);

  const hexToRgb = (hex: string): [number, number, number] => {
    const clean = hex.replace("#", "");
    const num = parseInt(clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean, 16);
    if (Number.isNaN(num)) return [15, 23, 42];
    return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
  };

  const buildInvoicePdfDoc = async () => {
    const { jsPDF } = await import("jspdf");
    const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    const pageW = doc.internal.pageSize.getWidth();
    const [r, g, b] = hexToRgb(accentHex);

    // Load Logo & Signature asynchronously so they ALWAYS appear in downloaded/emailed PDF
    const [logoDataUrl, sigDataUrl] = await Promise.all([
      loadImageAsDataUrl(logoSrc),
      loadImageAsDataUrl(sigSrc),
    ]);

    // Top Accent Header Bar
    doc.setFillColor(r, g, b);
    doc.rect(0, 0, pageW, 38, "F");

    // Logo inside white rounded badge on top-left
    let textStartX = 16;
    if (logoDataUrl) {
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(14, 7, 24, 24, 3, 3, "F");
      doc.addImage(logoDataUrl, "PNG", 16, 9, 20, 20);
      textStartX = 44;
    }

    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.text(companyName, textStartX, 16);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.text(companyTagline, textStartX, 22);
    doc.text(`${companyReg} · ${companyEmail}`, textStartX, 27.5);

      // Right Side INVOICE title & badge
      doc.setFont("helvetica", "bold");
      doc.setFontSize(20);
      doc.text("INVOICE", pageW - 14, 17, { align: "right" });
      doc.setFontSize(9);
      doc.setFont("helvetica", "normal");
      doc.text(`#${invoiceNumber}`, pageW - 14, 23, { align: "right" });
      doc.setFont("helvetica", "bold");
      doc.text(statusBadge, pageW - 14, 29, { align: "right" });

      // Two-Column Billed To & Payment Metadata
      let y = 48;
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(14, y, 88, 38, 2, 2, "FD");
      doc.roundedRect(108, y, 88, 38, 2, 2, "FD");

      doc.setTextColor(100, 116, 139);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.text("BILLED TO", 18, y + 6);
      doc.text("PAYMENT GATEWAY & INVOICE DETAILS", 112, y + 6);

      doc.setTextColor(15, 23, 42);
      doc.setFontSize(11);
      doc.text(clientName || "Candidate", 18, y + 13);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(51, 65, 85);
      doc.text(`ID: ${clientInternId || "—"}`, 18, y + 18.5);
      if (clientEmail) doc.text(`Email: ${clientEmail}`, 18, y + 23.5);
      if (clientPhone) doc.text(`Phone: ${clientPhone}`, 18, y + 28.5);
      if (clientAddress) {
        const addrLines = doc.splitTextToSize(clientAddress, 80);
        doc.text(addrLines[0] || "", 18, y + 33.5);
      }

      doc.setTextColor(15, 23, 42);
      doc.setFontSize(8.5);
      doc.text(`Invoice Date: ${invoiceDate}`, 112, y + 13);
      doc.text(`Gateway: ${gatewayName}`, 112, y + 18.5);
      doc.text(`Payment Mode: ${paymentMode}`, 112, y + 23.5);
      doc.setFont("helvetica", "bold");
      doc.text(`Ref / UTR: ${paymentRef || "—"}`, 112, y + 28.5);
      doc.setFont("helvetica", "normal");
      doc.text(`Issuer: ${companyAddress.slice(0, 42)}`, 112, y + 33.5);

      // Line Items Table
      y += 46;
      doc.setFillColor(r, g, b);
      doc.rect(14, y, pageW - 28, 9, "F");
      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.text("#", 17, y + 6);
      doc.text("DESCRIPTION", 26, y + 6);
      doc.text("QTY", 128, y + 6, { align: "right" });
      doc.text("UNIT (INR)", 152, y + 6, { align: "right" });
      doc.text("TAX %", 170, y + 6, { align: "right" });
      doc.text("AMOUNT", pageW - 17, y + 6, { align: "right" });

      y += 9;
      doc.setFont("helvetica", "normal");
      doc.setTextColor(15, 23, 42);

      lineItems.forEach((item, idx) => {
        const lineSub = Number(item.qty || 0) * Number(item.unitPrice || 0);
        const lineTotal = lineSub + (lineSub * Number(item.taxPercent || 0)) / 100;
        const descLines = doc.splitTextToSize(item.description || "Item", 94);
        const rowH = Math.max(10, descLines.length * 4.5 + 5);

        if (idx % 2 === 1) {
          doc.setFillColor(248, 250, 252);
          doc.rect(14, y, pageW - 28, rowH, "F");
        }
        doc.setDrawColor(226, 232, 240);
        doc.line(14, y + rowH, pageW - 14, y + rowH);

        doc.text(String(idx + 1), 17, y + 6);
        doc.text(descLines, 26, y + 6);
        doc.text(String(item.qty), 128, y + 6, { align: "right" });
        doc.text(Number(item.unitPrice).toFixed(2), 152, y + 6, { align: "right" });
        doc.text(`${Number(item.taxPercent)}%`, 170, y + 6, { align: "right" });
        doc.setFont("helvetica", "bold");
        doc.text(`INR ${lineTotal.toFixed(2)}`, pageW - 17, y + 6, { align: "right" });
        doc.setFont("helvetica", "normal");

        y += rowH;
      });

      // Totals Summary Box
      y += 6;
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(122, y, pageW - 136, 28, 2, 2, "FD");
      doc.setFontSize(9);
      doc.setTextColor(71, 85, 105);
      doc.text("Subtotal:", 126, y + 7);
      doc.text(`INR ${totals.subtotal.toFixed(2)}`, pageW - 17, y + 7, { align: "right" });
      doc.text("Tax:", 126, y + 13.5);
      doc.text(`INR ${totals.taxTotal.toFixed(2)}`, pageW - 17, y + 13.5, { align: "right" });

      doc.setDrawColor(r, g, b);
      doc.line(126, y + 17, pageW - 17, y + 17);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.setTextColor(r, g, b);
      doc.text("TOTAL:", 126, y + 24);
      doc.text(`INR ${totals.grandTotal.toFixed(2)}`, pageW - 17, y + 24, { align: "right" });

      // Notes & Terms
      const notesY = Math.max(y + 38, 200);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      doc.text("NOTES & VERIFICATION", 14, notesY);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(71, 85, 105);
      const noteLines = doc.splitTextToSize(invoiceNotes, 105);
      doc.text(noteLines, 14, notesY + 5);

      // Authorized Signature Block (Right Bottom)
      const sigY = Math.max(notesY + 20, 244);
      if (sigDataUrl) {
        doc.addImage(sigDataUrl, "PNG", pageW - 58, sigY - 22, 38, 18);
      }
      doc.setDrawColor(148, 163, 184);
      doc.line(pageW - 64, sigY, pageW - 14, sigY);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.setTextColor(15, 23, 42);
      doc.text(signatoryName, pageW - 39, sigY + 5, { align: "center" });
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(signatoryTitle, pageW - 39, sigY + 9.5, { align: "center" });

      // Footer
      doc.setFontSize(7.5);
      doc.setTextColor(148, 163, 184);
      doc.text(
        `${companyName} · ${companyAddress} · ${companyReg}`,
        pageW / 2,
        286,
        { align: "center" }
      );

      return doc;
  };

  const handleDownloadPdf = async () => {
    setGeneratingPdf(true);
    try {
      const doc = await buildInvoicePdfDoc();
      doc.save(`${invoiceNumber}_${(clientName || "Invoice").replace(/\s+/g, "_")}.pdf`);
      toast.success("Invoice PDF downloaded with logo & signature!");
    } catch (err: any) {
      toast.error(err?.message || "Failed to generate Invoice PDF");
    } finally {
      setGeneratingPdf(false);
    }
  };

  const handleEmailInvoice = async () => {
    if (!clientEmail.trim()) {
      toast.error("Please enter a Recipient Email address first");
      return;
    }
    setSendingEmail(true);
    try {
      const doc = await buildInvoicePdfDoc();
      const pdfDataUri = doc.output("datauristring");
      const pdfBase64 = pdfDataUri.includes(",") ? pdfDataUri.split(",")[1] : pdfDataUri;
      const pdfFilename = `${invoiceNumber}_${(clientName || "Invoice").replace(/\s+/g, "_")}.pdf`;

      const lineSummaryHtml = lineItems
        .map(
          (item) =>
            `<tr>
              <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;color:#0f172a;">${item.description}</td>
              <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:center;color:#475569;">${item.qty}</td>
              <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;color:#0f172a;font-weight:600;">₹${(Number(item.qty || 0) * Number(item.unitPrice || 0) * (1 + Number(item.taxPercent || 0) / 100)).toFixed(2)}</td>
            </tr>`
        )
        .join("");

      const subject = `Official Invoice #${invoiceNumber} — ${companyName} (₹${totals.grandTotal.toFixed(2)})`;
      const htmlBody = `
        <p>Dear <strong>${clientName.trim() || "Candidate"}</strong>,</p>
        <p>Please find attached your official PDF invoice <strong>#${invoiceNumber}</strong> from <strong>${companyName}</strong>.</p>
        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:16px;margin:16px 0;">
          <p style="margin:0 0 8px;font-size:13px;color:#0f172a;"><strong>Invoice Summary</strong></p>
          <p style="margin:4px 0;font-size:12px;color:#334155;"><strong>Invoice No:</strong> ${invoiceNumber} · <strong>Status:</strong> ${statusBadge}</p>
          <p style="margin:4px 0;font-size:12px;color:#334155;"><strong>Gateway:</strong> ${gatewayName} · <strong>Mode:</strong> ${paymentMode}</p>
          <p style="margin:4px 0;font-size:12px;color:#334155;"><strong>Reference / UTR:</strong> ${paymentRef} · <strong>Date:</strong> ${invoiceDate}</p>
          <table style="width:100%;border-collapse:collapse;font-size:12px;margin-top:10px;">
            <thead>
              <tr style="background:#0f172a;color:#ffffff;">
                <th style="padding:7px 10px;text-align:left;">Description</th>
                <th style="padding:7px 10px;text-align:center;">Qty</th>
                <th style="padding:7px 10px;text-align:right;">Total</th>
              </tr>
            </thead>
            <tbody>${lineSummaryHtml}</tbody>
          </table>
          <p style="margin:12px 0 0;font-size:14px;font-weight:700;color:#0f172a;text-align:right;">Grand Total: ₹${totals.grandTotal.toFixed(2)}</p>
        </div>
        <p style="font-size:12px;color:#475569;">The signed PDF invoice is attached to this email for your official records.</p>
      `;

      const res = await sendPaymentTransactionEmail({
        data: {
          transaction_type: "payment_invoice",
          to_email: clientEmail.trim(),
          full_name: clientName.trim() || "Candidate",
          intern_id: clientInternId.trim() || "VYNT-INTERN",
          amount: totals.grandTotal.toFixed(2),
          gateway_name: gatewayName,
          payment_reference: paymentRef,
          payment_mode: paymentMode,
          invoice_number: invoiceNumber,
          subject,
          html_body: htmlBody,
          sender_email: companyEmail,
          sender_name: companyName,
          attachment_filename: pdfFilename,
          attachment_base64: pdfBase64,
        },
      });
      toast.success(`Official invoice + PDF attached emailed to ${clientEmail} (${res.invoiceNumber})`);
    } catch (err: any) {
      toast.error(err?.message || "Failed to email invoice");
    } finally {
      setSendingEmail(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Action Bar & Gateway Auto-Fetch */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-bold text-slate-900 text-base">Canva-Style Invoice Studio &amp; Converter</h3>
            <p className="text-xs text-slate-500">
              Auto-fetch PayU/Gateway transactions, customize logos, signatures &amp; colors, and export print-ready PDFs.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select value={selectedTxId} onValueChange={applyTransaction}>
            <SelectTrigger className="w-[260px] h-9 text-xs bg-slate-50">
              <SelectValue placeholder="Fetch from Payment Gateway..." />
            </SelectTrigger>
            <SelectContent>
              {transactions.length === 0 ? (
                <SelectItem value="none" disabled>
                  No gateway transactions found
                </SelectItem>
              ) : (
                transactions.map((tx) => (
                  <SelectItem key={tx.id} value={tx.id}>
                    {tx.full_name} · ₹{tx.amount || 0} ({tx.invoice_number})
                  </SelectItem>
                ))
              )}
            </SelectContent>
          </Select>

          <Button variant="outline" size="sm" onClick={fetchTransactions} disabled={loadingTx}>
            <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${loadingTx ? "animate-spin" : ""}`} />
            Sync Gateway
          </Button>

          <Button variant="outline" size="sm" onClick={exportPaymentsCsv}>
            <Download className="h-3.5 w-3.5 mr-1.5" />
            Export CSV
          </Button>

          <Button variant="outline" size="sm" onClick={handleEmailInvoice} disabled={sendingEmail}>
            <Mail className="h-3.5 w-3.5 mr-1.5" />
            {sendingEmail ? "Sending..." : "Email Invoice"}
          </Button>

          <Button size="sm" onClick={handleDownloadPdf} disabled={generatingPdf} className="bg-slate-900 hover:bg-slate-800">
            <Download className="h-3.5 w-3.5 mr-1.5" />
            {generatingPdf ? "Rendering PDF..." : "Download PDF"}
          </Button>
        </div>
      </div>

      {/* Main Split Studio: Left Controls (Canva Sidebar) + Right Live Canvas */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT SIDEBAR: Canva-Style Design & Data Controls */}
        <div className="xl:col-span-5 space-y-4">
          {/* Branding, Logo, Signature & Theme */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-4">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
              <Palette className="h-4 w-4 text-slate-700" />
              Design, Logos &amp; Signatures
            </div>

            <div>
              <Label className="text-xs font-semibold text-slate-700 mb-2 block">Theme Accent Color</Label>
              <div className="flex flex-wrap items-center gap-2">
                {ACCENT_PRESETS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    onClick={() => setAccentHex(c.hex)}
                    title={c.label}
                    className={`h-7 w-7 rounded-full border-2 transition-transform ${
                      accentHex === c.hex ? "scale-110 border-slate-900 ring-2 ring-slate-300" : "border-white shadow"
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                ))}
                <Input
                  type="color"
                  value={accentHex}
                  onChange={(e) => setAccentHex(e.target.value)}
                  className="h-7 w-12 p-0.5 cursor-pointer"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Logo Picker + Upload */}
              <div className="rounded-lg border border-slate-200 p-3 bg-slate-50/70 space-y-2">
                <Label className="text-xs font-semibold flex items-center gap-1.5">
                  <ImageIcon className="h-3.5 w-3.5" /> Brand Logo
                </Label>
                <div className="flex items-center gap-2">
                  <img src={logoSrc} alt="Logo" className="h-9 w-9 rounded border bg-white object-contain p-0.5" />
                  <Select value={LOGO_PRESETS.some((l) => l.url === logoSrc) ? logoSrc : "custom"} onValueChange={(v) => v !== "custom" && setLogoSrc(v)}>
                    <SelectTrigger className="h-8 text-xs bg-white">
                      <SelectValue placeholder="Preset" />
                    </SelectTrigger>
                    <SelectContent>
                      {LOGO_PRESETS.map((l) => (
                        <SelectItem key={l.url} value={l.url}>{l.label}</SelectItem>
                      ))}
                      <SelectItem value="custom">Custom Uploaded</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <label className="inline-flex items-center justify-center w-full h-8 px-2 text-xs font-medium rounded border border-dashed border-slate-300 bg-white hover:bg-slate-50 cursor-pointer">
                  <Upload className="h-3 w-3 mr-1.5" /> Upload Custom Logo
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => handleImageUpload(e.target.files?.[0], "logo")} />
                </label>
              </div>

              {/* Signature Picker + Upload */}
              <div className="rounded-lg border border-slate-200 p-3 bg-slate-50/70 space-y-2">
                <Label className="text-xs font-semibold flex items-center gap-1.5">
                  <PenTool className="h-3.5 w-3.5" /> Authorized Signature
                </Label>
                <div className="flex items-center gap-2">
                  <img src={sigSrc} alt="Signature" className="h-9 w-16 rounded border bg-white object-contain p-0.5" />
                  <Button type="button" variant="outline" size="sm" className="h-8 text-xs flex-1" onClick={() => setSigSrc("/signature.png")}>
                    Default Founder
                  </Button>
                </div>
                <label className="inline-flex items-center justify-center w-full h-8 px-2 text-xs font-medium rounded border border-dashed border-slate-300 bg-white hover:bg-slate-50 cursor-pointer">
                  <Upload className="h-3 w-3 mr-1.5" /> Upload Signature PNG
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => handleImageUpload(e.target.files?.[0], "sig")} />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Status Stamp</Label>
                <Select value={statusBadge} onValueChange={(v) => setStatusBadge(v as (typeof STATUS_BADGES)[number])}>
                  <SelectTrigger className="h-8 text-xs mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {STATUS_BADGES.map((b) => (
                      <SelectItem key={b} value={b}>{b}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Invoice Number</Label>
                <Input value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} className="h-8 text-xs mt-1 font-mono" />
              </div>
            </div>
          </div>

          {/* Gateway & Client Details */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
              <CreditCard className="h-4 w-4 text-slate-700" />
              Recipient &amp; Gateway Transaction
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <Label className="text-xs">Candidate / Client Name</Label>
                <Input value={clientName} onChange={(e) => setClientName(e.target.value)} className="h-8 text-xs mt-1" />
              </div>
              <div>
                <Label className="text-xs">Intern / Ref ID</Label>
                <Input value={clientInternId} onChange={(e) => setClientInternId(e.target.value)} className="h-8 text-xs mt-1 font-mono" />
              </div>
              <div>
                <Label className="text-xs">Email</Label>
                <Input value={clientEmail} onChange={(e) => setClientEmail(e.target.value)} placeholder="candidate@example.com" className="h-8 text-xs mt-1" />
              </div>
              <div>
                <Label className="text-xs">Phone</Label>
                <Input value={clientPhone} onChange={(e) => setClientPhone(e.target.value)} className="h-8 text-xs mt-1" />
              </div>
              <div>
                <Label className="text-xs">Payment Ref / UTR</Label>
                <Input value={paymentRef} onChange={(e) => setPaymentRef(e.target.value)} className="h-8 text-xs mt-1 font-mono" />
              </div>
              <div>
                <Label className="text-xs">Mode &amp; Date</Label>
                <div className="flex gap-1.5 mt-1">
                  <Input value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)} className="h-8 text-xs" />
                  <Input type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} className="h-8 text-xs w-32" />
                </div>
              </div>
            </div>
          </div>

          {/* Editable Line Items */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                <FileText className="h-4 w-4 text-slate-700" />
                Line Items
              </div>
              <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={addLineItem}>
                <Plus className="h-3 w-3 mr-1" /> Add Item
              </Button>
            </div>
            <div className="space-y-2.5">
              {lineItems.map((item) => (
                <div key={item.id} className="rounded-lg border border-slate-200 p-2.5 bg-slate-50/50 space-y-2">
                  <div className="flex items-center gap-2">
                    <Input
                      value={item.description}
                      onChange={(e) => updateLineItem(item.id, { description: e.target.value })}
                      placeholder="Item description"
                      className="h-8 text-xs bg-white"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-rose-500 shrink-0"
                      onClick={() => removeLineItem(item.id)}
                      disabled={lineItems.length <= 1}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <Label className="text-[10px] text-slate-500">Qty</Label>
                      <Input
                        type="number"
                        min={1}
                        value={item.qty}
                        onChange={(e) => updateLineItem(item.id, { qty: Number(e.target.value) || 1 })}
                        className="h-7 text-xs bg-white"
                      />
                    </div>
                    <div>
                      <Label className="text-[10px] text-slate-500">Unit Price (₹)</Label>
                      <Input
                        type="number"
                        min={0}
                        value={item.unitPrice}
                        onChange={(e) => updateLineItem(item.id, { unitPrice: Number(e.target.value) || 0 })}
                        className="h-7 text-xs bg-white"
                      />
                    </div>
                    <div>
                      <Label className="text-[10px] text-slate-500">Tax %</Label>
                      <Input
                        type="number"
                        min={0}
                        max={100}
                        value={item.taxPercent}
                        onChange={(e) => updateLineItem(item.id, { taxPercent: Number(e.target.value) || 0 })}
                        className="h-7 text-xs bg-white"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Company & Signatory Details */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
              <Building2 className="h-4 w-4 text-slate-700" />
              Issuer &amp; Signatory
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <Label className="text-xs">Company Name</Label>
                <Input value={companyName} onChange={(e) => setCompanyName(e.target.value)} className="h-8 text-xs mt-1" />
              </div>
              <div>
                <Label className="text-xs">MSME / GSTIN Reg</Label>
                <Input value={companyReg} onChange={(e) => setCompanyReg(e.target.value)} className="h-8 text-xs mt-1" />
              </div>
              <div>
                <Label className="text-xs">Signatory Name</Label>
                <Input value={signatoryName} onChange={(e) => setSignatoryName(e.target.value)} className="h-8 text-xs mt-1" />
              </div>
              <div>
                <Label className="text-xs">Signatory Title</Label>
                <Input value={signatoryTitle} onChange={(e) => setSignatoryTitle(e.target.value)} className="h-8 text-xs mt-1" />
              </div>
            </div>
            <div>
              <Label className="text-xs">Invoice Notes / Terms</Label>
              <Textarea value={invoiceNotes} onChange={(e) => setInvoiceNotes(e.target.value)} rows={2} className="text-xs mt-1" />
            </div>
          </div>
        </div>

        {/* RIGHT CANVAS: Live WYSIWYG Canva-Style Invoice Preview */}
        <div className="xl:col-span-7">
          <div className="rounded-2xl border border-slate-200 bg-slate-100 p-4 sm:p-6 shadow-inner">
            <div className="mx-auto max-w-[740px] rounded-xl bg-white shadow-xl overflow-hidden border border-slate-200">
              {/* Header Banner */}
              <div className="p-6 sm:p-8 text-white flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4" style={{ backgroundColor: accentHex }}>
                <div className="flex items-center gap-4">
                  <div className="h-14 w-14 rounded-xl bg-white p-1.5 shadow flex items-center justify-center shrink-0">
                    <img src={logoSrc} alt="Company Logo" className="h-full w-full object-contain" />
                  </div>
                  <div>
                    <h2 className="text-lg sm:text-xl font-extrabold tracking-tight">{companyName}</h2>
                    <p className="text-xs text-white/80">{companyTagline}</p>
                    <p className="text-[11px] text-white/75 mt-0.5">{companyReg}</p>
                  </div>
                </div>
                <div className="sm:text-right">
                  <div className="text-2xl font-black tracking-wider">INVOICE</div>
                  <div className="text-xs font-mono text-white/90 mt-0.5">#{invoiceNumber}</div>
                  <Badge className="mt-2 bg-white/20 hover:bg-white/25 text-white border-white/30 text-[10px]">
                    <CheckCircle2 className="h-3 w-3 mr-1" />
                    {statusBadge}
                  </Badge>
                </div>
              </div>

              {/* Body */}
              <div className="p-6 sm:p-8 space-y-6">
                {/* 2-Column Metadata */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Billed To</div>
                    <div className="font-bold text-slate-900 text-sm">{clientName || "Candidate"}</div>
                    <div className="text-xs text-slate-600 font-mono mt-0.5">ID: {clientInternId || "—"}</div>
                    {clientEmail && <div className="text-xs text-slate-600 mt-0.5">{clientEmail}</div>}
                    {clientPhone && <div className="text-xs text-slate-600">{clientPhone}</div>}
                    {clientAddress && <div className="text-xs text-slate-500 mt-1">{clientAddress}</div>}
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-1 text-xs">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Gateway &amp; Payment Details</div>
                    <div className="flex justify-between"><span className="text-slate-500">Invoice Date:</span><span className="font-semibold text-slate-900">{invoiceDate}</span></div>
                    <div className="flex justify-between"><span className="text-slate-500">Gateway:</span><span className="font-semibold text-slate-900">{gatewayName}</span></div>
                    <div className="flex justify-between"><span className="text-slate-500">Payment Mode:</span><span className="font-semibold text-slate-900">{paymentMode}</span></div>
                    <div className="flex justify-between"><span className="text-slate-500">Ref / UTR:</span><span className="font-mono font-bold text-slate-900">{paymentRef || "—"}</span></div>
                  </div>
                </div>

                {/* Items Table */}
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-white" style={{ backgroundColor: accentHex }}>
                        <th className="py-2.5 px-3 text-left font-bold">#</th>
                        <th className="py-2.5 px-3 text-left font-bold">Description</th>
                        <th className="py-2.5 px-3 text-right font-bold">Qty</th>
                        <th className="py-2.5 px-3 text-right font-bold">Unit</th>
                        <th className="py-2.5 px-3 text-right font-bold">Tax</th>
                        <th className="py-2.5 px-3 text-right font-bold">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lineItems.map((item, idx) => {
                        const lineSub = Number(item.qty || 0) * Number(item.unitPrice || 0);
                        const lineTotal = lineSub + (lineSub * Number(item.taxPercent || 0)) / 100;
                        return (
                          <tr key={item.id} className="border-t border-slate-200 even:bg-slate-50/50">
                            <td className="py-3 px-3 text-slate-500">{idx + 1}</td>
                            <td className="py-3 px-3 font-medium text-slate-800">{item.description}</td>
                            <td className="py-3 px-3 text-right text-slate-600">{item.qty}</td>
                            <td className="py-3 px-3 text-right text-slate-600">₹{Number(item.unitPrice).toFixed(2)}</td>
                            <td className="py-3 px-3 text-right text-slate-600">{item.taxPercent}%</td>
                            <td className="py-3 px-3 text-right font-bold text-slate-900">₹{lineTotal.toFixed(2)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Totals + Signature Row */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 items-end pt-2">
                  <div className="text-[11px] text-slate-500 leading-relaxed">
                    <div className="font-bold text-slate-700 uppercase tracking-wider text-[10px] mb-1">Notes &amp; Verification</div>
                    {invoiceNotes}
                  </div>

                  <div className="space-y-4">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-1.5 text-xs">
                      <div className="flex justify-between text-slate-600">
                        <span>Subtotal</span>
                        <span>₹{totals.subtotal.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <span>Tax</span>
                        <span>₹{totals.taxTotal.toFixed(2)}</span>
                      </div>
                      <div className="border-t border-slate-200 pt-2 flex justify-between font-extrabold text-sm" style={{ color: accentHex }}>
                        <span>Total Amount</span>
                        <span>₹{totals.grandTotal.toFixed(2)}</span>
                      </div>
                    </div>

                    <div className="pt-2 text-center sm:text-right flex flex-col items-center sm:items-end">
                      <img src={sigSrc} alt="Authorized Signature" className="h-12 object-contain mb-1" />
                      <div className="w-44 border-t border-slate-300 pt-1 text-center">
                        <div className="text-xs font-bold text-slate-900">{signatoryName}</div>
                        <div className="text-[10px] text-slate-500">{signatoryTitle}</div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="border-t border-slate-200 bg-slate-50 px-6 py-3 text-center text-[10px] text-slate-400">
                {companyName} · {companyAddress} · {companyReg}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

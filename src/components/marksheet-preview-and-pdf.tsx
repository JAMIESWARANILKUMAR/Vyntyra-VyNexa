import React from "react";
import { Download, ShieldCheck, Award } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { MarksheetRecord } from "@/lib/marksheets.functions";
import { loadImageAsDataUrl } from "@/lib/pdf-image-helper";

export async function downloadMarksheetPdf(marksheet: MarksheetRecord) {
  const [{ default: jsPDF }, logoDataUrl, sigDataUrl] = await Promise.all([
    import("jspdf"),
    loadImageAsDataUrl("/icon-512.png").then((d) => d || loadImageAsDataUrl("/vyntyra-logo.png")),
    loadImageAsDataUrl("/signature.png"),
  ]);

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();

  // Header border & branding
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.8);
  doc.rect(10, 10, pageW - 20, 277);
  doc.setLineWidth(0.3);
  doc.rect(12, 12, pageW - 24, 273);

  doc.setFillColor(15, 23, 42);
  doc.rect(12, 12, pageW - 24, 28, "F");

  if (logoDataUrl) {
    try {
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(17, 16, 20, 20, 2, 2, "F");
      doc.addImage(logoDataUrl, "PNG", 18, 17, 18, 18);
    } catch {}
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text("VYNTYRA CONSULTANCY SERVICES", pageW / 2 + 6, 23, { align: "center" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text("PROJECT VYNEXA · OFFICIAL INTERNSHIP PERFORMANCE MARKSHEET & TRANSCRIPT", pageW / 2 + 6, 30, { align: "center" });
  doc.setFontSize(7.5);
  doc.text("ISO 9001:2015 Certified · MSME Reg: UDYAM-AP-10-0143100 · Visakhapatnam, India", pageW / 2 + 6, 36, { align: "center" });

    // Marksheet ID & Verification row
    doc.setTextColor(15, 23, 42);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text(`Marksheet ID: ${marksheet.marksheet_id}`, 18, 50);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text(`Intern ID: ${marksheet.intern_id || "—"}`, pageW - 18, 50, { align: "right" });

    // Candidate details box
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.rect(18, 55, pageW - 36, 30, "FD");

    doc.setFontSize(9.5);
    doc.setFont("helvetica", "bold");
    doc.text("Candidate Name:", 22, 63);
    doc.setFont("helvetica", "normal");
    doc.text(marksheet.full_name || "—", 55, 63);

    doc.setFont("helvetica", "bold");
    doc.text("Email:", 115, 63);
    doc.setFont("helvetica", "normal");
    doc.text(marksheet.email || "—", 128, 63);

    doc.setFont("helvetica", "bold");
    doc.text("Department:", 22, 71);
    doc.setFont("helvetica", "normal");
    doc.text(marksheet.department || "Engineering & Technology", 55, 71);

    doc.setFont("helvetica", "bold");
    doc.text("Track:", 115, 71);
    doc.setFont("helvetica", "normal");
    doc.text((marksheet.position || "Intern").slice(0, 34), 128, 71);

    doc.setFont("helvetica", "bold");
    doc.text("Institution:", 22, 79);
    doc.setFont("helvetica", "normal");
    doc.text((marksheet.college || "Academic Institution").slice(0, 40), 55, 79);

    doc.setFont("helvetica", "bold");
    doc.text("Tenure:", 115, 79);
    doc.setFont("helvetica", "normal");
    doc.text(`${marksheet.start_date || "—"} to ${marksheet.end_date || "—"}`, 128, 79);

    // Table Header
    let y = 94;
    doc.setFillColor(15, 23, 42);
    doc.rect(18, y, pageW - 36, 8, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.text("#", 21, y + 5.5);
    doc.text("Task / Assessment Component", 29, y + 5.5);
    doc.text("Max", 125, y + 5.5, { align: "right" });
    doc.text("Obtained", 147, y + 5.5, { align: "right" });
    doc.text("Grade", 163, y + 5.5, { align: "center" });
    doc.text("Remarks", 172, y + 5.5);
    y += 8;

    doc.setTextColor(30, 41, 59);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);

    (marksheet.task_scores || []).forEach((row, idx) => {
      if (y > 225) {
        doc.addPage();
        y = 20;
      }
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(18, y, pageW - 36, 8, "F");
      }
      doc.setDrawColor(226, 232, 240);
      doc.line(18, y + 8, pageW - 18, y + 8);

      doc.text(String(idx + 1), 21, y + 5.5);
      doc.text(String(row.title || "").slice(0, 48), 29, y + 5.5);
      doc.text(String(row.maxMarks), 125, y + 5.5, { align: "right" });
      doc.text(String(row.obtainedMarks), 147, y + 5.5, { align: "right" });
      doc.text(String(row.grade || "A"), 163, y + 5.5, { align: "center" });
      doc.text(String(row.remarks || "Completed").slice(0, 14), 172, y + 5.5);
      y += 8;
    });

    // Summary Box
    y += 6;
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(15, 23, 42);
    doc.rect(18, y, pageW - 36, 18, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text(`Total Marks: ${marksheet.total_obtained_marks} / ${marksheet.total_max_marks}`, 23, y + 7);
    doc.text(`Percentage: ${marksheet.percentage}%`, 95, y + 7);
    doc.text(`Overall Grade: ${marksheet.overall_grade}`, 23, y + 14);

    // Remarks
    y += 26;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.text("Directorate Assessment Remarks:", 18, y);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    const splitRemarks = doc.splitTextToSize(
      marksheet.director_remarks || "Demonstrated strong technical execution and professionalism.",
      pageW - 36
    );
    doc.text(splitRemarks, 18, y + 5);

    // Signature & Verification Footer
    const sigY = 252;
    if (sigDataUrl) {
      try {
        doc.addImage(sigDataUrl, "PNG", pageW - 58, sigY - 22, 36, 18);
      } catch {}
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.text("Jami Eswar Anil Kumar", pageW - 22, sigY, { align: "right" });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.text("Founder & Managing Director", pageW - 22, sigY + 5, { align: "right" });
    doc.text("Vyntyra Consultancy Services", pageW - 22, sigY + 10, { align: "right" });

    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `Verify online: https://portal.vyntyraconsultancyservices.in/verify?tab=certificate&id=${encodeURIComponent(marksheet.marksheet_id)}`,
      18,
      275
    );

    doc.save(`${marksheet.marksheet_id || "Marksheet"}.pdf`);
}

export function MarksheetPreviewCard({
  marksheet,
  showDownload = true,
}: {
  marksheet: MarksheetRecord;
  showDownload?: boolean;
}) {
  const verifyUrl = `${typeof window !== "undefined" ? window.location.origin : "https://portal.vyntyraconsultancyservices.in"}/verify?tab=certificate&id=${encodeURIComponent(marksheet.marksheet_id)}`;

  return (
    <div className="bg-white border-2 border-slate-900 rounded-2xl overflow-hidden shadow-lg text-slate-900">
      {/* Corporate Header */}
      <div className="bg-slate-900 text-white px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <img src="/icon-512.png" alt="Vyntyra Logo" className="h-10 w-10 rounded-lg bg-white p-1 object-contain" />
          <div>
            <div className="text-base font-black tracking-tight">VYNTYRA CONSULTANCY SERVICES</div>
            <div className="text-[11px] text-slate-300 uppercase tracking-wider">
              Official Internship Performance Marksheet &amp; Transcript
            </div>
          </div>
        </div>
        <div className="text-left sm:text-right">
          <div className="text-[11px] font-mono text-emerald-300 font-bold">{marksheet.marksheet_id}</div>
          <div className="text-[10px] text-slate-400">ISO 9001:2015 · UDYAM-AP-10-0143100</div>
        </div>
      </div>

      {/* Candidate Metadata */}
      <div className="p-6 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs">
          <div>
            <span className="text-slate-500 block text-[10px] uppercase font-bold">Candidate Name</span>
            <span className="font-bold text-slate-900">{marksheet.full_name}</span>
          </div>
          <div>
            <span className="text-slate-500 block text-[10px] uppercase font-bold">Intern ID</span>
            <span className="font-mono font-bold text-slate-900">{marksheet.intern_id || "—"}</span>
          </div>
          <div>
            <span className="text-slate-500 block text-[10px] uppercase font-bold">Department / Track</span>
            <span className="font-semibold text-slate-800">{marksheet.department || "Engineering"} · {marksheet.position || "Intern"}</span>
          </div>
          <div>
            <span className="text-slate-500 block text-[10px] uppercase font-bold">Email</span>
            <span className="font-medium text-slate-700">{marksheet.email || "—"}</span>
          </div>
          <div>
            <span className="text-slate-500 block text-[10px] uppercase font-bold">Institution</span>
            <span className="font-medium text-slate-700">{marksheet.college || "Academic Institution"}</span>
          </div>
          <div>
            <span className="text-slate-500 block text-[10px] uppercase font-bold">Tenure</span>
            <span className="font-medium text-slate-700">{marksheet.start_date || "—"} to {marksheet.end_date || "—"}</span>
          </div>
        </div>

        {/* Task Marks Table */}
        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-900 text-white">
              <tr>
                <th className="px-3 py-2.5 font-semibold">#</th>
                <th className="px-3 py-2.5 font-semibold">Task / Evaluation Component</th>
                <th className="px-3 py-2.5 font-semibold text-right">Max Marks</th>
                <th className="px-3 py-2.5 font-semibold text-right">Obtained</th>
                <th className="px-3 py-2.5 font-semibold text-center">Grade</th>
                <th className="px-3 py-2.5 font-semibold">Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {(marksheet.task_scores || []).map((row, idx) => (
                <tr key={idx} className={idx % 2 === 1 ? "bg-slate-50/70" : "bg-white"}>
                  <td className="px-3 py-2 text-slate-500 font-mono">{idx + 1}</td>
                  <td className="px-3 py-2 font-semibold text-slate-900">{row.title}</td>
                  <td className="px-3 py-2 text-right font-mono">{row.maxMarks}</td>
                  <td className="px-3 py-2 text-right font-mono font-bold text-slate-900">{row.obtainedMarks}</td>
                  <td className="px-3 py-2 text-center">
                    <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-bold text-[11px]">
                      {row.grade}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-slate-600">{row.remarks || "—"}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-bold">
              <tr>
                <td colSpan={2} className="px-3 py-2.5 text-slate-900">Total Aggregate Score</td>
                <td className="px-3 py-2.5 text-right font-mono">{marksheet.total_max_marks}</td>
                <td className="px-3 py-2.5 text-right font-mono text-emerald-700">{marksheet.total_obtained_marks}</td>
                <td colSpan={2} className="px-3 py-2.5 text-right text-slate-900">
                  {marksheet.percentage}% &middot; {marksheet.overall_grade}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Remarks & Founder Signature */}
        <div className="flex flex-col sm:flex-row items-start sm:items-end justify-between gap-6 pt-3 border-t border-slate-200">
          <div className="space-y-2 max-w-md">
            <div className="text-[11px] font-bold uppercase text-slate-500">Directorate Remarks</div>
            <p className="text-xs text-slate-700 leading-relaxed">
              {marksheet.director_remarks || "Demonstrated strong technical execution and professionalism."}
            </p>
            <a
              href={verifyUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-[11px] font-mono text-blue-700 hover:underline"
            >
              <ShieldCheck className="h-3.5 w-3.5" /> Verify: {marksheet.marksheet_id}
            </a>
          </div>

          <div className="text-left sm:text-right shrink-0">
            <img
              src="/signature.png"
              alt="Founder Signature"
              className="h-12 object-contain sm:ml-auto mb-1"
              onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }}
            />
            <div className="text-xs font-extrabold text-slate-900">Jami Eswar Anil Kumar</div>
            <div className="text-[11px] text-slate-600 font-semibold">Founder &amp; Managing Director</div>
            <div className="text-[10px] text-slate-400">Vyntyra Consultancy Services</div>
          </div>
        </div>

        {showDownload && (
          <div className="flex justify-end pt-2">
            <Button
              type="button"
              onClick={() => downloadMarksheetPdf(marksheet)}
              className="bg-slate-900 hover:bg-black text-white text-xs font-bold gap-1.5"
            >
              <Download className="h-3.5 w-3.5" /> Download Official Marksheet PDF
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

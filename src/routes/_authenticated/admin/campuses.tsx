import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Building2, ShieldCheck } from "lucide-react";
import { AdminCampusManagement } from "@/components/admin-campus-management";

export const Route = createFileRoute("/_authenticated/admin/campuses")({
  head: () => ({ meta: [{ title: "Campus Administration — Vyntyra Super Admin" }] }),
  component: SuperAdminCampusesPage,
});

function SuperAdminCampusesPage() {
  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900">
      <div className="max-w-[1600px] mx-auto px-4 sm:px-8 py-6 space-y-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Link
                to="/admin"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 hover:text-slate-900 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-lg"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back to Super Admin
              </Link>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-900 text-white text-[10px] font-black uppercase tracking-wider">
                <ShieldCheck className="h-3 w-3" /> Campus Governance
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 pt-1 flex items-center gap-2">
              <Building2 className="h-6 w-6 text-indigo-600" />
              Campus Super Admin, HOD &amp; Professor Feature Control
            </h1>
            <p className="text-xs text-slate-500">
              Provision campus-level Super Admins with custom logos, control enabled screens for Campuses, HODs, and Professors, and monitor all institutions from Vyntyra.
            </p>
          </div>
        </div>

        <AdminCampusManagement />
      </div>
    </div>
  );
}

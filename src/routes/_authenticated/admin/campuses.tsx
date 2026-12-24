import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Building2, ShieldCheck } from "lucide-react";
import { AdminCampusManagement } from "@/components/admin-campus-management";

export const Route = createFileRoute("/_authenticated/admin/campuses")({
  head: () => ({ meta: [{ title: "Campus Administration — Vyntyra Super Admin" }] }),
  component: SuperAdminCampusesPage,
});

function SuperAdminCampusesPage() {
  return (
    <div className="min-h-screen bg-[#050505] text-white">
      <div className="max-w-[1600px] mx-auto px-4 sm:px-8 py-6 space-y-6">
        <div className="rounded-2xl border border-zinc-800 bg-[#0f0f12] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Link
                to="/admin"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-300 hover:text-white bg-zinc-900 border border-zinc-700 px-2.5 py-1 rounded-lg"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back to Super Admin
              </Link>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white text-black text-[10px] font-black uppercase tracking-wider">
                <ShieldCheck className="h-3 w-3 text-black" /> Campus Governance
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-white pt-1 flex items-center gap-2">
              <Building2 className="h-6 w-6 text-indigo-400" />
              Campus Super Admin &amp; Departmental Hierarchy Control
            </h1>
            <p className="text-xs text-zinc-400">
              Provision campus-level Super Admins with custom logos, feature toggles, departmental HOD dashboards (e.g., BBA / MBA), faculty staff access, and full Vyntyra oversight.
            </p>
          </div>
        </div>

        <AdminCampusManagement />
      </div>
    </div>
  );
}

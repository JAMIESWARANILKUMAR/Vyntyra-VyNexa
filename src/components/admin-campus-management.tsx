import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Building2,
  Plus,
  ShieldCheck,
  Mail,
  Users,
  Upload,
  CheckCircle2,
  Loader2,
  ExternalLink,
  ToggleLeft,
  ToggleRight,
  Sliders,
} from "lucide-react";
import { STATES } from "@/lib/colleges";
import { SearchableCampusPicker } from "@/components/searchable-campus-picker";
import {
  CAMPUS_FEATURE_OPTIONS,
  PROFESSOR_FEATURE_OPTIONS,
  addCustomCampusFn,
  listCampusConfigsFn,
  provisionCampusAdminFn,
  updateCampusFeaturesFn,
  type CampusConfig,
} from "@/lib/campus-admin.functions";

export function AdminCampusManagement() {
  const qc = useQueryClient();
  const configsQ = useQuery({
    queryKey: ["campus-admin-configs"],
    queryFn: () => listCampusConfigsFn(),
  });

  // Selected Campus for Provisioning
  const [campusName, setCampusName] = useState("");
  const [area, setArea] = useState("");
  const [stateName, setStateName] = useState<string>("Andhra Pradesh");
  const [logoBase64, setLogoBase64] = useState("");
  const [logoFileName, setLogoFileName] = useState("");
  const [adminName, setAdminName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [enabledFeatures, setEnabledFeatures] = useState<string[]>(
    CAMPUS_FEATURE_OPTIONS.map((f) => f.id)
  );
  const [professorEnabledFeatures, setProfessorEnabledFeatures] = useState<string[]>(
    PROFESSOR_FEATURE_OPTIONS.map((f) => f.id)
  );
  const [autoEmailEnabled, setAutoEmailEnabled] = useState(true);
  const [saving, setSaving] = useState(false);

  // Edit existing campus permissions modal/panel
  const [editingCampus, setEditingCampus] = useState<CampusConfig | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Add Custom Campus form
  const [newCampusName, setNewCampusName] = useState("");
  const [newCampusArea, setNewCampusArea] = useState("");
  const [newCampusState, setNewCampusState] = useState<string>("Andhra Pradesh");
  const [addingCampus, setAddingCampus] = useState(false);

  const configs = configsQ.data?.configs || [];

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => setLogoBase64(String(reader.result || ""));
    reader.readAsDataURL(file);
  };

  const toggleFeature = (id: string) => {
    setEnabledFeatures((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleProfFeature = (id: string) => {
    setProfessorEnabledFeatures((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleAddCustomCampus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCampusName.trim()) return toast.error("Enter campus name.");
    setAddingCampus(true);
    try {
      const res = await addCustomCampusFn({
        data: {
          name: newCampusName.trim(),
          area: newCampusArea.trim() || "Main Campus",
          state: newCampusState,
        },
      });
      toast.success(`Added "${res.campus.name}" to Campus & Registration Directory!`);
      setCampusName(res.campus.name);
      setArea(res.campus.area);
      setStateName(res.campus.state);
      setNewCampusName("");
      setNewCampusArea("");
      await qc.invalidateQueries({ queryKey: ["custom-campuses-registry"] });
    } catch (err: any) {
      toast.error(err?.message || "Failed to add campus");
    } finally {
      setAddingCampus(false);
    }
  };

  const handleProvision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!campusName.trim()) return toast.error("Search and select a campus first.");
    if (!adminEmail.trim() || !adminPassword.trim()) {
      return toast.error("Enter Campus Super Admin email and password.");
    }
    setSaving(true);
    try {
      const res = await provisionCampusAdminFn({
        data: {
          campusName: campusName.trim(),
          area: area.trim() || "Main Campus",
          state: stateName,
          logoBase64: logoBase64 || undefined,
          logoFileName: logoFileName || undefined,
          adminName: adminName.trim() || `${campusName} Super Admin`,
          adminEmail: adminEmail.trim(),
          adminPassword,
          enabledFeatures,
          professorEnabledFeatures,
          autoEmailEnabled,
        },
      });
      toast.success(
        `Provisioned Campus Super Admin for ${res.config.campusName}! Login at /auth/campus`
      );
      setAdminPassword("");
      await qc.invalidateQueries({ queryKey: ["campus-admin-configs"] });
    } catch (err: any) {
      toast.error(err?.message || "Failed to provision campus admin");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleCampusActive = async (cfg: CampusConfig) => {
    try {
      await updateCampusFeaturesFn({
        data: { campusId: cfg.id, isActive: !cfg.isActive },
      });
      toast.success(`${cfg.campusName} ${!cfg.isActive ? "Activated" : "Paused"}`);
      await qc.invalidateQueries({ queryKey: ["campus-admin-configs"] });
    } catch (err: any) {
      toast.error(err?.message || "Update failed");
    }
  };

  const handleSaveEditingCampus = async () => {
    if (!editingCampus) return;
    setSavingEdit(true);
    try {
      await updateCampusFeaturesFn({
        data: {
          campusId: editingCampus.id,
          enabledFeatures: editingCampus.enabledFeatures,
          professorEnabledFeatures: editingCampus.professorEnabledFeatures || [],
          autoEmailEnabled: editingCampus.autoEmailEnabled,
        },
      });
      toast.success(`Updated feature permissions for ${editingCampus.campusName}`);
      setEditingCampus(null);
      await qc.invalidateQueries({ queryKey: ["campus-admin-configs"] });
    } catch (err: any) {
      toast.error(err?.message || "Failed to save feature controls");
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="space-y-6 text-slate-900">
      {/* 1. Provision Campus Super Admin */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <form
          onSubmit={handleProvision}
          className="xl:col-span-2 rounded-2xl border border-slate-200 bg-white p-6 space-y-5 shadow-xs"
        >
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 border border-indigo-200 text-[10px] font-black uppercase tracking-wider text-indigo-700 mb-2">
              <Building2 className="h-3 w-3" /> Vyntyra Super Admin → Campus Governance
            </div>
            <h2 className="text-lg font-black text-slate-900">
              Provision Campus Super Admin &amp; Role Feature Controls
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Search any college across India by location, area, state, or name, upload its logo, assign Campus Super Admin credentials, and control both Campus/HOD features and Professor/Faculty limited features.
            </p>
          </div>

          <div className="space-y-2">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
              1. Search &amp; Select College / Campus (All-India Directory) *
            </label>
            <SearchableCampusPicker
              value={campusName}
              onSelect={(c) => {
                setCampusName(c.name);
                setArea(c.area);
                setStateName(c.state);
              }}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                Campus Logo (PNG / JPG)
              </label>
              <label className="h-10 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 flex items-center gap-2 text-xs text-slate-700 cursor-pointer hover:bg-slate-100">
                <Upload className="h-3.5 w-3.5 text-indigo-600" />
                <span className="truncate">{logoFileName || "Upload Campus Logo..."}</span>
                <input type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
              </label>
            </div>
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                Campus Super Admin Name
              </label>
              <input
                type="text"
                value={adminName}
                onChange={(e) => setAdminName(e.target.value)}
                placeholder="e.g., Dr. Ramesh Babu (Dean / Principal)"
                className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                Campus Super Admin Email *
              </label>
              <input
                type="email"
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
                placeholder="campus.admin@college.edu"
                className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                Admin Login Password *
              </label>
              <input
                type="password"
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900"
              />
            </div>
          </div>

          {/* Campus / HOD Feature Access Controls */}
          <div className="space-y-2">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block">
              2. Campus Admin &amp; HOD Enabled Screens ({enabledFeatures.length}/{CAMPUS_FEATURE_OPTIONS.length})
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {CAMPUS_FEATURE_OPTIONS.map((f) => {
                const checked = enabledFeatures.includes(f.id);
                return (
                  <label
                    key={f.id}
                    className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                      checked
                        ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                        : "border-slate-200 bg-slate-50 text-slate-600"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleFeature(f.id)}
                      className="h-3.5 w-3.5 rounded"
                    />
                    <span className="font-semibold">{f.label}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Professor / Faculty Limited Feature Controls */}
          <div className="space-y-2">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block">
              3. Professor / Faculty Limited Dashboard Features ({professorEnabledFeatures.length}/{PROFESSOR_FEATURE_OPTIONS.length})
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {PROFESSOR_FEATURE_OPTIONS.map((f) => {
                const checked = professorEnabledFeatures.includes(f.id);
                return (
                  <label
                    key={f.id}
                    className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                      checked
                        ? "border-indigo-300 bg-indigo-50 text-indigo-950"
                        : "border-slate-200 bg-slate-50 text-slate-600"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleProfFeature(f.id)}
                      className="h-3.5 w-3.5 rounded"
                    />
                    <span className="font-semibold">{f.label}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer font-medium">
              <input
                type="checkbox"
                checked={autoEmailEnabled}
                onChange={(e) => setAutoEmailEnabled(e.target.checked)}
                className="h-4 w-4 rounded"
              />
              Enable Automated Welcome &amp; Hierarchy Emails (Campus Admin, HODs, Staff)
            </label>
            <button
              type="submit"
              disabled={saving}
              className="h-10 px-5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs inline-flex items-center gap-2 cursor-pointer"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
              Provision Campus Super Admin
            </button>
          </div>
        </form>

        {/* Add Custom Campus to Directory */}
        <form
          onSubmit={handleAddCustomCampus}
          className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 h-fit shadow-xs"
        >
          <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
            <Plus className="h-4 w-4 text-emerald-600" /> Add New Campus to Directory
          </h3>
          <p className="text-xs text-slate-500">
            New campuses added here immediately appear in both the Super Admin selector and the public Intern Registration form.
          </p>
          <div className="space-y-3">
            <input
              type="text"
              value={newCampusName}
              onChange={(e) => setNewCampusName(e.target.value)}
              placeholder="Full Campus / College Name *"
              className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900"
            />
            <input
              type="text"
              value={newCampusArea}
              onChange={(e) => setNewCampusArea(e.target.value)}
              placeholder="Area / City (e.g., Visakhapatnam)"
              className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900"
            />
            <select
              value={newCampusState}
              onChange={(e) => setNewCampusState(e.target.value)}
              className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900"
            >
              {STATES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={addingCampus}
              className="w-full h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {addingCampus ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              Add Campus to Registry
            </button>
          </div>
        </form>
      </div>

      {/* 2. Provisioned Campuses & Global Vyntyra Oversight */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 shadow-xs">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-black text-slate-900">
              Provisioned Campuses &amp; Vyntyra Oversight ({configs.length})
            </h3>
            <p className="text-xs text-slate-500">
              Control enabled screens for Campus Super Admins, HODs, and Professors, or jump straight into any campus dashboard.
            </p>
          </div>
          <a
            href="/campus"
            target="_blank"
            rel="noreferrer"
            className="h-9 px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-xs font-bold text-white inline-flex items-center gap-1.5"
          >
            Open Campus Portal <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>

        {configs.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">
            No campuses provisioned yet. Search and select a campus above to grant Campus Super Admin access.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {configs.map((cfg) => (
              <div
                key={cfg.id}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {cfg.logoUrl ? (
                      <img
                        src={cfg.logoUrl}
                        alt={cfg.campusName}
                        className="h-11 w-11 rounded-lg object-contain bg-white border border-slate-200 p-1 shrink-0"
                      />
                    ) : (
                      <div className="h-11 w-11 rounded-lg bg-slate-200 flex items-center justify-center shrink-0">
                        <Building2 className="h-5 w-5 text-slate-600" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-black text-slate-900 truncate">{cfg.campusName}</div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {cfg.area}, {cfg.state}
                      </div>
                      <div className="text-[11px] text-indigo-700 font-mono truncate">
                        Admin: {cfg.adminEmail}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleCampusActive(cfg)}
                    className={`px-2.5 py-1 rounded-full text-[10px] font-black inline-flex items-center gap-1 cursor-pointer ${
                      cfg.isActive
                        ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                        : "bg-slate-200 text-slate-600 border border-slate-300"
                    }`}
                  >
                    {cfg.isActive ? <ToggleRight className="h-3.5 w-3.5" /> : <ToggleLeft className="h-3.5 w-3.5" />}
                    {cfg.isActive ? "Active" : "Paused"}
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
                  <div className="rounded-lg bg-white border border-slate-200 p-2">
                    <div className="text-slate-500">Departments</div>
                    <div className="font-black text-slate-900">{cfg.departments.length}</div>
                  </div>
                  <div className="rounded-lg bg-white border border-slate-200 p-2">
                    <div className="text-slate-500">HODs / Asst</div>
                    <div className="font-black text-slate-900">{cfg.hods.length}</div>
                  </div>
                  <div className="rounded-lg bg-white border border-slate-200 p-2">
                    <div className="text-slate-500">Professors</div>
                    <div className="font-black text-slate-900">{cfg.staff.length}</div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 text-[11px] text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    {cfg.enabledFeatures.length} campus · {(cfg.professorEnabledFeatures || PROFESSOR_FEATURE_OPTIONS.map((p) => p.id)).length} prof features
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        setEditingCampus({
                          ...cfg,
                          professorEnabledFeatures:
                            cfg.professorEnabledFeatures || PROFESSOR_FEATURE_OPTIONS.map((p) => p.id),
                        })
                      }
                      className="text-indigo-700 font-bold hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Sliders className="h-3 w-3" /> Edit Features
                    </button>
                    <a
                      href={`/campus?campusId=${encodeURIComponent(cfg.id)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-slate-900 font-bold hover:underline inline-flex items-center gap-1"
                    >
                      <Users className="h-3 w-3" /> Monitor
                    </a>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Edit Feature Controls Drawer / Modal */}
      {editingCampus && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-slate-900">
                Manage Features — {editingCampus.campusName}
              </h3>
              <button
                type="button"
                onClick={() => setEditingCampus(null)}
                className="text-xs font-bold text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold uppercase text-slate-600">Campus &amp; HOD Features</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {CAMPUS_FEATURE_OPTIONS.map((f) => {
                  const checked = editingCampus.enabledFeatures.includes(f.id);
                  return (
                    <label key={f.id} className="flex items-center gap-2 p-2 rounded-lg border border-slate-200 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setEditingCampus({
                            ...editingCampus,
                            enabledFeatures: checked
                              ? editingCampus.enabledFeatures.filter((x) => x !== f.id)
                              : [...editingCampus.enabledFeatures, f.id],
                          })
                        }
                      />
                      <span>{f.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold uppercase text-slate-600">Professor / Faculty Features</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {PROFESSOR_FEATURE_OPTIONS.map((f) => {
                  const list = editingCampus.professorEnabledFeatures || [];
                  const checked = list.includes(f.id);
                  return (
                    <label key={f.id} className="flex items-center gap-2 p-2 rounded-lg border border-slate-200 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setEditingCampus({
                            ...editingCampus,
                            professorEnabledFeatures: checked
                              ? list.filter((x) => x !== f.id)
                              : [...list, f.id],
                          })
                        }
                      />
                      <span>{f.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingCampus(null)}
                className="h-9 px-4 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingEdit}
                onClick={handleSaveEditingCampus}
                className="h-9 px-5 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
              >
                {savingEdit && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save Feature Controls
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

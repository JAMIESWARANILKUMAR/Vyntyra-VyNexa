import { useState, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Save, Trash2, Users, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import {
  getHomeTeamMembersFn,
  saveHomeTeamMembersFn,
  type HomeTeamMember,
} from "@/lib/operations.functions";

export function AdminHomeTeamManager() {
  const qc = useQueryClient();
  const teamQ = useQuery({
    queryKey: ["home-leadership-team"],
    queryFn: () => getHomeTeamMembersFn(),
  });

  const [members, setMembers] = useState<HomeTeamMember[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (teamQ.data) setMembers(teamQ.data);
  }, [teamQ.data]);

  const addMember = () => {
    setMembers((prev) => [
      ...prev,
      {
        id: `team-${Date.now()}`,
        name: "New Team Member",
        role: "Leadership / Mentor",
        note: "Describe their role and contribution at Vyntyra.",
        photo_url: "",
      },
    ]);
  };

  const updateMember = (id: string, patch: Partial<HomeTeamMember>) => {
    setMembers((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  };

  const deleteMember = (id: string) => {
    setMembers((prev) => prev.filter((m) => m.id !== id));
  };

  const handlePhotoUpload = (id: string, file?: File) => {
    if (!file) return;
    if (file.size > 1024 * 1024) {
      toast.error("Please choose an image under 1MB");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        updateMember(id, { photo_url: reader.result });
        toast.success("Photo attached! Click Save Team to publish.");
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await saveHomeTeamMembersFn({ data: { members } });
      qc.invalidateQueries({ queryKey: ["home-leadership-team"] });
      toast.success("Home Page Leadership Team updated in database!");
    } catch (err: any) {
      toast.error(err?.message || "Failed to save Home Page Team");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-bold text-slate-900 text-base">
              Home Page Team &amp; Leadership Editor
            </h3>
            <p className="text-xs text-slate-500">
              Add, edit, upload photos, or delete team members displayed on the public Home Page. Changes sync immediately via Supabase.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => teamQ.refetch()} disabled={teamQ.isFetching}>
            <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${teamQ.isFetching ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button variant="outline" size="sm" onClick={addMember}>
            <Plus className="h-3.5 w-3.5 mr-1.5" /> Add Member
          </Button>
          <Button size="sm" onClick={handleSave} disabled={saving} className="bg-slate-900 hover:bg-black text-white">
            {saving ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Save className="h-3.5 w-3.5 mr-1.5" />}
            Save &amp; Publish Team
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {members.map((m) => (
          <div key={m.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                {m.photo_url ? (
                  <img src={m.photo_url} alt={m.name} className="h-10 w-10 rounded-full object-cover border" />
                ) : (
                  <div className="h-10 w-10 rounded-full bg-slate-100 text-slate-700 font-bold text-xs flex items-center justify-center">
                    {m.name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <label className="text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer">
                  Upload Photo
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handlePhotoUpload(m.id, e.target.files?.[0])}
                  />
                </label>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-rose-600 hover:bg-rose-50"
                onClick={() => deleteMember(m.id)}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>

            <div>
              <Label className="text-xs">Full Name</Label>
              <Input value={m.name} onChange={(e) => updateMember(m.id, { name: e.target.value })} className="h-8 text-xs mt-1" />
            </div>
            <div>
              <Label className="text-xs">Title / Role</Label>
              <Input value={m.role} onChange={(e) => updateMember(m.id, { role: e.target.value })} className="h-8 text-xs mt-1" />
            </div>
            <div>
              <Label className="text-xs">Photo URL (optional)</Label>
              <Input
                value={m.photo_url || ""}
                onChange={(e) => updateMember(m.id, { photo_url: e.target.value })}
                placeholder="https://..."
                className="h-8 text-xs mt-1"
              />
            </div>
            <div>
              <Label className="text-xs">Bio / Note</Label>
              <Textarea rows={2} value={m.note} onChange={(e) => updateMember(m.id, { note: e.target.value })} className="text-xs mt-1" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

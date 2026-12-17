import { useState, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Percent, Save, Loader2, ShieldCheck, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import {
  getPaymentGstConfigFn,
  savePaymentGstConfigFn,
  type PaymentGstConfig,
} from "@/lib/payu.functions";

export function AdminGstTaxControlCard() {
  const qc = useQueryClient();
  const gstQ = useQuery({
    queryKey: ["payment-gst-config"],
    queryFn: () => getPaymentGstConfigFn(),
  });

  const [cfg, setCfg] = useState<PaymentGstConfig>({
    applyGst: true,
    gstType: "IGST",
    igstPercent: 18,
    cgstPercent: 9,
    sgstPercent: 9,
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (gstQ.data) setCfg(gstQ.data);
  }, [gstQ.data]);

  const handleSave = async (nextCfg: PaymentGstConfig = cfg) => {
    setSaving(true);
    try {
      await savePaymentGstConfigFn({ data: nextCfg });
      setCfg(nextCfg);
      qc.invalidateQueries({ queryKey: ["payment-gst-config"] });
      toast.success(
        nextCfg.applyGst && nextCfg.gstType !== "NONE"
          ? `GST Settings saved (${nextCfg.gstType})`
          : "GST / Tax removed from PayU checkouts!"
      );
    } catch (err: any) {
      toast.error(err?.message || "Failed to update GST settings");
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveGst = () => {
    const removed: PaymentGstConfig = {
      ...cfg,
      applyGst: false,
      gstType: "NONE",
    };
    handleSave(removed);
  };

  return (
    <div className="bg-card border rounded-2xl shadow-sm overflow-hidden">
      <div className="p-5 border-b bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Percent className="h-5 w-5 text-slate-900" />
          <div>
            <h2 className="text-base font-bold text-slate-900">
              GST / CGST / SGST / IGST Tax Control (PayU Gateway)
            </h2>
            <p className="text-xs text-slate-500">
              Apply or completely remove GST/CGST/IGST on intern PayU fee checkouts.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs font-bold text-slate-700">
            {cfg.applyGst && cfg.gstType !== "NONE" ? "GST Enabled" : "GST Removed (0%)"}
          </span>
          <Switch
            checked={cfg.applyGst && cfg.gstType !== "NONE"}
            onCheckedChange={(checked) =>
              setCfg((prev) => ({
                ...prev,
                applyGst: checked,
                gstType: checked ? (prev.gstType === "NONE" ? "IGST" : prev.gstType) : "NONE",
              }))
            }
          />
        </div>
      </div>

      <div className="p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div>
            <label className="text-xs font-bold text-slate-700 uppercase block mb-1">
              Tax Mode
            </label>
            <select
              value={cfg.gstType}
              onChange={(e) => {
                const v = e.target.value as PaymentGstConfig["gstType"];
                setCfg((prev) => ({
                  ...prev,
                  gstType: v,
                  applyGst: v !== "NONE",
                }));
              }}
              className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-xs text-slate-900 font-semibold"
            >
              <option value="IGST">IGST (Integrated GST)</option>
              <option value="CGST+SGST">CGST + SGST (Split)</option>
              <option value="NONE">NONE (Remove All GST)</option>
            </select>
          </div>

          <div>
            <label className="text-xs font-bold text-slate-700 uppercase block mb-1">
              IGST %
            </label>
            <Input
              type="number"
              min={0}
              max={50}
              step="0.5"
              disabled={cfg.gstType !== "IGST" || !cfg.applyGst}
              value={cfg.igstPercent}
              onChange={(e) => setCfg({ ...cfg, igstPercent: Number(e.target.value) || 0 })}
              className="h-9 text-xs bg-white text-slate-900"
            />
          </div>

          <div>
            <label className="text-xs font-bold text-slate-700 uppercase block mb-1">
              CGST %
            </label>
            <Input
              type="number"
              min={0}
              max={25}
              step="0.5"
              disabled={cfg.gstType !== "CGST+SGST" || !cfg.applyGst}
              value={cfg.cgstPercent}
              onChange={(e) => setCfg({ ...cfg, cgstPercent: Number(e.target.value) || 0 })}
              className="h-9 text-xs bg-white text-slate-900"
            />
          </div>

          <div>
            <label className="text-xs font-bold text-slate-700 uppercase block mb-1">
              SGST %
            </label>
            <Input
              type="number"
              min={0}
              max={25}
              step="0.5"
              disabled={cfg.gstType !== "CGST+SGST" || !cfg.applyGst}
              value={cfg.sgstPercent}
              onChange={(e) => setCfg({ ...cfg, sgstPercent: Number(e.target.value) || 0 })}
              className="h-9 text-xs bg-white text-slate-900"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Button
            type="button"
            disabled={saving}
            onClick={() => handleSave()}
            className="bg-slate-900 hover:bg-black text-white font-bold text-xs gap-1.5"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Apply &amp; Save Tax Config
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={handleRemoveGst}
            className="border-rose-200 text-rose-700 hover:bg-rose-50 font-bold text-xs gap-1.5"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Remove GST Completely
          </Button>
          <span className="text-[11px] text-slate-500 flex items-center gap-1">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            Applies live to all Intern PayU checkouts
          </span>
        </div>
      </div>
    </div>
  );
}

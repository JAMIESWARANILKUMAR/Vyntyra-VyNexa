import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Building2, MapPin, Search, Check } from "lucide-react";
import { COLLEGES, STATES, type StateName } from "@/lib/colleges";
import { listCustomCampusesFn } from "@/lib/campus-admin.functions";

export interface SelectedCampusInfo {
  name: string;
  area: string;
  state: string;
}

interface SearchableCampusPickerProps {
  value: string;
  selectedState?: string;
  onSelect: (campus: SelectedCampusInfo) => void;
  placeholder?: string;
  dark?: boolean;
}

export function SearchableCampusPicker({
  value,
  selectedState,
  onSelect,
  placeholder = "Search campus by name, area/city, or state...",
  dark = false,
}: SearchableCampusPickerProps) {
  const [query, setQuery] = useState("");
  const [stateFilter, setStateFilter] = useState<string>(selectedState || "ALL");
  const [open, setOpen] = useState(false);

  const customQ = useQuery({
    queryKey: ["custom-campuses-registry"],
    queryFn: () => listCustomCampusesFn(),
  });

  const allCampuses = useMemo<SelectedCampusInfo[]>(() => {
    const items: SelectedCampusInfo[] = [];
    for (const c of customQ.data?.campuses || []) {
      items.push({ name: c.name, area: c.area || "Main Campus", state: c.state });
    }
    for (const st of STATES) {
      for (const rawName of COLLEGES[st as StateName] || []) {
        const parts = rawName.split(",");
        const area = parts.length > 1 ? parts[parts.length - 1].trim() : st;
        items.push({ name: rawName, area, state: st });
      }
    }
    return items;
  }, [customQ.data?.campuses]);

  const effectiveState = selectedState && selectedState !== "ALL" ? selectedState : stateFilter;

  const { filtered, totalMatches } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const res: SelectedCampusInfo[] = [];
    let count = 0;
    for (const item of allCampuses) {
      if (effectiveState !== "ALL" && item.state !== effectiveState) continue;
      if (q) {
        const hay = `${item.name} ${item.area} ${item.state}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      count++;
      if (res.length < 120) res.push(item);
    }
    return { filtered: res, totalMatches: count };
  }, [allCampuses, effectiveState, query]);

  const boxCls = dark
    ? "border-zinc-700 bg-zinc-950 text-white"
    : "border-border bg-background text-foreground";

  return (
    <div className="space-y-2 relative">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div className="sm:col-span-2 relative">
          <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
          <input
            type="text"
            value={query}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            placeholder={placeholder}
            className={`w-full h-10 rounded-lg border pl-9 pr-3 text-xs outline-none ${boxCls}`}
          />
        </div>
        {!selectedState && (
          <select
            value={stateFilter}
            onChange={(e) => {
              setStateFilter(e.target.value);
              setOpen(true);
            }}
            className={`h-10 rounded-lg border px-2.5 text-xs outline-none ${boxCls}`}
          >
            <option value="ALL">All 28 States</option>
            {STATES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        )}
      </div>

      {value && (
        <div
          className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs ${
            dark
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
              : "border-emerald-200 bg-emerald-50 text-emerald-900"
          }`}
        >
          <span className="font-semibold truncate flex items-center gap-1.5">
            <Building2 className="h-3.5 w-3.5 shrink-0" /> {value}
          </span>
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="text-[11px] font-bold underline shrink-0 cursor-pointer"
          >
            {open ? "Hide List" : "Change"}
          </button>
        </div>
      )}

      {(open || !value) && (
        <div
          className={`max-h-56 overflow-y-auto rounded-xl border divide-y ${
            dark
              ? "border-zinc-800 bg-zinc-950 divide-zinc-800/80"
              : "border-border bg-card divide-border"
          }`}
        >
          <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground bg-muted/30">
            Showing {filtered.length} of {totalMatches.toLocaleString()} colleges across India ({allCampuses.length.toLocaleString()} total)
          </div>
          {filtered.length === 0 ? (
            <div className="p-3 text-xs text-muted-foreground text-center">
              No matching campuses found for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const isSelected = value === item.name;
              return (
                <button
                  key={`${item.state}-${item.name}-${idx}`}
                  type="button"
                  onClick={() => {
                    onSelect(item);
                    setOpen(false);
                  }}
                  className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    dark
                      ? isSelected
                        ? "bg-zinc-800 text-white"
                        : "hover:bg-zinc-900 text-zinc-200"
                      : isSelected
                        ? "bg-secondary/10 text-foreground font-semibold"
                        : "hover:bg-muted/60 text-foreground"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{item.name}</div>
                    <div className="text-[10px] text-muted-foreground flex items-center gap-1">
                      <MapPin className="h-2.5 w-2.5" /> {item.area} · {item.state}
                    </div>
                  </div>
                  {isSelected && <Check className="h-3.5 w-3.5 text-emerald-500 shrink-0" />}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

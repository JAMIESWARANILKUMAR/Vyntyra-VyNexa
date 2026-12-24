import { useState } from "react";
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Building2, Lock, Mail, Loader2, ArrowLeft, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/auth/campus")({
  head: () => ({ meta: [{ title: "Campus Administration Login — Vyntyra Connect" }] }),
  component: CampusLoginPage,
});

function CampusLoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      toast.error("Please enter your campus email and password.");
      return;
    }
    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (error) throw error;
      toast.success("Authenticated! Loading Campus Governance Portal...");
      navigate({ to: "/campus" });
    } catch (err: any) {
      toast.error(err?.message || "Invalid campus credentials.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#05060a] text-white flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-[#0c0e14] p-7 space-y-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-400 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Home
          </Link>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-500/15 border border-indigo-500/30 text-[10px] font-black uppercase text-indigo-300">
            <ShieldCheck className="h-3 w-3" /> Campus Governance
          </span>
        </div>

        <div className="space-y-1.5">
          <div className="h-11 w-11 rounded-xl bg-white text-black flex items-center justify-center mb-3">
            <Building2 className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-black text-white">Campus Portal Sign In</h1>
          <p className="text-xs text-zinc-400">
            Sign in as a <strong className="text-zinc-200">Campus Super Admin</strong>,{" "}
            <strong className="text-zinc-200">Departmental HOD (BBA / MBA / Tech)</strong>, or{" "}
            <strong className="text-zinc-200">Faculty Mentor</strong>.
          </p>
        </div>

        <form onSubmit={handleLogin} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
              <Mail className="h-3.5 w-3.5" /> Campus Email
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="hod.bba@college.edu"
              className="w-full h-11 rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 text-sm text-white outline-none focus:border-indigo-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5" /> Password
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full h-11 rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 text-sm text-white outline-none focus:border-indigo-500"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full h-11 rounded-xl bg-white hover:bg-zinc-200 text-black font-black text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Sign In to Campus Portal
          </button>
        </form>
      </div>
    </div>
  );
}

import {
  Mail,
  MapPin,
  ExternalLink,
  ShieldCheck,
  Linkedin,
  Twitter,
  Instagram,
  Facebook,
  Globe,
  MessageSquare,
  Briefcase,
  Chrome,
  Users,
  Award,
  Sparkles,
  ArrowUpRight,
  CheckCircle2,
  Compass,
} from "lucide-react";
import { Link } from "@tanstack/react-router";

function VisitorPulse() {
  const count = 12459;

  return (
    <div className="inline-flex items-center gap-2.5 text-xs bg-white/[0.05] hover:bg-white/[0.09] transition-colors px-3.5 py-1.5 rounded-full border border-white/10 backdrop-blur-md">
      <span className="relative flex h-2 w-2">
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
      </span>
      <Users className="h-3.5 w-3.5 text-gold" />
      <span className="text-white/70 font-medium">Visitors</span>
      <span className="text-white font-mono font-bold tabular-nums">
        {count.toLocaleString()}
      </span>
    </div>
  );
}

export function Footer() {
  return (
    <footer className="relative bg-[#040711] text-white overflow-hidden border-t border-white/10">
      {/* Creative Mesh Gradient & Architectural Grid Backdrop */}
      <div
        className="absolute inset-0 opacity-[0.07] pointer-events-none"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(255,255,255,0.18) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.18) 1px, transparent 1px)",
          backgroundSize: "48px 48px",
        }}
      />
      <div className="absolute -top-40 -left-32 w-[520px] h-[520px] bg-blue-600/15 blur-[140px] rounded-full pointer-events-none" />
      <div className="absolute -bottom-40 -right-32 w-[560px] h-[560px] bg-amber-500/10 blur-[150px] rounded-full pointer-events-none" />
      <div className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-blue-500/60 via-gold to-emerald-400/60" />

      <div className="relative mx-auto w-full max-w-[1600px] px-4 sm:px-8 lg:px-12 pt-12 pb-8 space-y-10">
        {/* 1. Creative Heroic Top CTA Banner */}
        <div className="relative rounded-3xl border border-white/15 bg-gradient-to-r from-white/[0.06] via-white/[0.03] to-gold/[0.08] p-6 sm:p-8 backdrop-blur-xl shadow-2xl overflow-hidden flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.25em] text-gold">
              <Sparkles className="h-3.5 w-3.5" /> Project VyNexa · Talent &amp; Engineering Ecosystem
            </div>
            <h2 className="text-xl sm:text-2xl lg:text-3xl font-extrabold tracking-tight text-white">
              Ready to build, ship, and verify your next career milestone?
            </h2>
            <p className="text-xs sm:text-sm text-white/65">
              Join certified industrial cohorts, collaborate with engineering mentors, or verify official Vyntyra credentials anytime.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link
              to="/apply"
              className="inline-flex items-center gap-2 rounded-full bg-gold hover:bg-amber-400 text-[#040711] font-extrabold text-xs sm:text-sm px-6 py-3 shadow-lg shadow-amber-500/20 transition-all hover:-translate-y-0.5"
            >
              Apply Now <ArrowUpRight className="h-4 w-4" />
            </Link>
            <Link
              to="/verify"
              className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/[0.06] hover:bg-white/[0.12] text-white font-semibold text-xs sm:text-sm px-5 py-3 transition-all"
            >
              <ShieldCheck className="h-4 w-4 text-emerald-400" /> Verify Credentials
            </Link>
          </div>
        </div>

        {/* 2. Asymmetric Architectural Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-8 items-start">
          {/* Brand Signature Card (5 cols) */}
          <div className="lg:col-span-5 rounded-3xl border border-white/10 bg-white/[0.025] p-6 space-y-5 relative overflow-hidden">
            <div className="flex items-center justify-between gap-4">
              <Link to="/" className="inline-flex items-center gap-3 group">
                <div className="p-2 rounded-2xl bg-white shadow-lg group-hover:rotate-3 transition-transform">
                  <img src="/icon-512.png" alt="Vyntyra" className="h-9 w-9 object-contain" />
                </div>
                <div>
                  <div className="font-extrabold text-lg tracking-tight text-white">Vyntyra</div>
                  <div className="text-[10px] uppercase tracking-[0.25em] text-gold font-semibold">
                    Consultancy Services
                  </div>
                </div>
              </Link>
              <VisitorPulse />
            </div>

            <p className="text-xs text-white/65 leading-relaxed">
              Enterprise software engineering, custom AI labs, cloud infrastructure, and verified industrial internships powering Project VyNexa across India and global remote teams.
            </p>

            {/* Accreditation Badges */}
            <div className="flex flex-wrap gap-2 text-[10px]">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.05] border border-white/10 text-white/85">
                <Award className="h-3 w-3 text-gold" /> Great Place to Work® 2026–27
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.05] border border-white/10 text-white/85">
                <CheckCircle2 className="h-3 w-3 text-sky-400" /> NASSCOM FutureSkills Prime
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.05] border border-white/10 font-mono text-white/80">
                UDYAM-AP-10-0143100
              </span>
            </div>

            {/* Social Dock */}
            <div className="flex flex-wrap gap-2 pt-1">
              {[
                { Icon: Linkedin, label: "LinkedIn" },
                { Icon: Instagram, label: "Instagram" },
                { Icon: Twitter, label: "Twitter" },
                { Icon: Facebook, label: "Facebook" },
                { Icon: Globe, label: "Website" },
                { Icon: MessageSquare, label: "Community" },
                { Icon: Briefcase, label: "Careers" },
                { Icon: Chrome, label: "Portal" },
              ].map(({ Icon, label }, i) => (
                <a
                  key={i}
                  href="#"
                  title={label}
                  className="w-8 h-8 rounded-xl border border-white/10 bg-white/[0.04] flex items-center justify-center text-white/70 hover:bg-gold hover:border-gold hover:text-[#040711] hover:-translate-y-0.5 transition-all"
                >
                  <Icon className="h-3.5 w-3.5" />
                </a>
              ))}
            </div>
          </div>

          {/* Explore Column (2 cols) */}
          <div className="lg:col-span-2 space-y-4 pt-2">
            <h3 className="text-[11px] uppercase tracking-[0.2em] text-gold font-bold flex items-center gap-1.5">
              <Compass className="h-3.5 w-3.5" /> Navigation
            </h3>
            <ul className="space-y-2.5 text-xs text-white/70 font-medium">
              <li>
                <Link to="/about" className="hover:text-gold transition-colors block">
                  About Vyntyra
                </Link>
              </li>
              <li>
                <Link to="/careers" className="hover:text-gold transition-colors block">
                  Careers &amp; Internships
                </Link>
              </li>
              <li>
                <Link to="/campus-ambassador" className="hover:text-gold transition-colors block">
                  Campus Ambassador
                </Link>
              </li>
              <li>
                <Link to="/status" className="hover:text-gold transition-colors block">
                  Track Application
                </Link>
              </li>
              <li>
                <Link to="/verify" className="hover:text-gold transition-colors block">
                  Verify Certificate
                </Link>
              </li>
            </ul>
          </div>

          {/* Portal Command Dock (3 cols) */}
          <div className="lg:col-span-3 space-y-3 pt-2">
            <h3 className="text-[11px] uppercase tracking-[0.2em] text-gold font-bold">
              Portal Command Dock
            </h3>
            <div className="space-y-2 text-xs">
              <Link
                to="/auth/intern"
                className="group flex items-center justify-between p-3 rounded-2xl bg-white/[0.03] hover:bg-emerald-500/10 border border-white/10 hover:border-emerald-400/40 transition-all"
              >
                <div className="flex items-center gap-2.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  <span className="font-semibold text-white/90 group-hover:text-white">
                    Intern Dashboard
                  </span>
                </div>
                <ArrowUpRight className="h-3.5 w-3.5 text-white/40 group-hover:text-emerald-300 transition-colors" />
              </Link>
              <Link
                to="/auth/employee"
                className="group flex items-center justify-between p-3 rounded-2xl bg-white/[0.03] hover:bg-indigo-500/10 border border-white/10 hover:border-indigo-400/40 transition-all"
              >
                <div className="flex items-center gap-2.5">
                  <span className="h-2 w-2 rounded-full bg-indigo-400" />
                  <span className="font-semibold text-white/90 group-hover:text-white">
                    Employee Dashboard
                  </span>
                </div>
                <ArrowUpRight className="h-3.5 w-3.5 text-white/40 group-hover:text-indigo-300 transition-colors" />
              </Link>
              <Link
                to="/auth/admin"
                className="group flex items-center justify-between p-3 rounded-2xl bg-gold/10 hover:bg-gold/20 border border-gold/30 transition-all"
              >
                <div className="flex items-center gap-2.5">
                  <span className="h-2 w-2 rounded-full bg-gold" />
                  <span className="font-bold text-gold">Super Admin Control</span>
                </div>
                <ShieldCheck className="h-4 w-4 text-gold" />
              </Link>
            </div>
          </div>

          {/* HQ & Contact (2 cols) */}
          <div className="lg:col-span-2 space-y-3 pt-2">
            <h3 className="text-[11px] uppercase tracking-[0.2em] text-gold font-bold">
              Global HQ
            </h3>
            <a
              href="mailto:hr@vyntyraconsultancyservices.in"
              className="flex items-start gap-2.5 p-3 rounded-2xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/10 transition-all group"
            >
              <Mail className="h-4 w-4 text-gold shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-[10px] uppercase text-white/45 font-semibold">HR Desk</div>
                <div className="text-[11px] text-white/90 group-hover:text-white truncate font-mono">
                  hr@vyntyra...
                </div>
              </div>
            </a>
            <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-white/[0.03] border border-white/10">
              <MapPin className="h-4 w-4 text-sky-400 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-[10px] uppercase text-white/45 font-semibold">Visakhapatnam</div>
                <div className="text-[11px] text-white/85 leading-snug">
                  Dwaraka Nagar, AP - 530016, India
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Oversized Subtle Ghost Wordmark */}
        <div className="select-none pointer-events-none text-center font-black text-5xl sm:text-7xl lg:text-8xl tracking-[0.28em] text-white/[0.03] leading-none pt-2">
          VYNTYRA
        </div>

        {/* Bottom Legal Bar */}
        <div className="pt-5 border-t border-white/10 flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-white/50">
          <div className="text-center md:text-left space-y-1">
            <div className="text-white/80 font-medium">
              © {new Date().getFullYear()} Vyntyra Consultancy Services Pvt. Ltd. All rights reserved.
            </div>
            <div className="text-[11px] text-white/45">
              Authorized Signatory:{" "}
              <span className="text-white/75 font-semibold">JAMI ESWAR ANIL KUMAR</span> (Founder &amp; Managing Director) ·{" "}
              <a
                href="mailto:jamieswaranilkumar@vyntyraconsultancyservices.in"
                className="hover:text-gold transition-colors font-mono"
              >
                jamieswaranilkumar@vyntyraconsultancyservices.in
              </a>
            </div>
          </div>

          <div className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-[11px]">
            <Link to="/privacy" className="hover:text-gold transition-colors">
              Privacy Policy
            </Link>
            <Link to="/terms" className="hover:text-gold transition-colors">
              Terms &amp; Conditions
            </Link>
            <Link to="/agreement" className="hover:text-gold transition-colors">
              User Agreement
            </Link>
            <Link to="/refunds" className="hover:text-gold transition-colors">
              Refund Policy
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}

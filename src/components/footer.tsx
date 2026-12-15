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
  CheckCircle2,
} from "lucide-react";
import { Link } from "@tanstack/react-router";

function VisitorCounter() {
  const count = 12459;

  return (
    <div className="flex items-center gap-3 text-xs text-primary-foreground/75 bg-white/[0.04] hover:bg-white/[0.07] transition-colors px-4 py-2 rounded-full border border-white/10 shadow-[inset_0_1px_1px_rgba(255,255,255,0.06)] backdrop-blur-md cursor-default">
      <Users className="h-3.5 w-3.5 text-gold" />
      <span className="font-medium tracking-wide">Visitors</span>
      <div className="w-px h-3 bg-white/20" />
      <span className="text-white font-mono tracking-tight tabular-nums font-bold">
        {count.toLocaleString()}
      </span>
    </div>
  );
}

export function Footer() {
  return (
    <footer className="relative bg-[#060B19] text-primary-foreground overflow-hidden border-t border-white/10">
      {/* Ambient Radial Glows */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_rgba(212,175,55,0.09),_transparent_55%)] pointer-events-none" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_bottom_left,_rgba(37,99,235,0.10),_transparent_60%)] pointer-events-none" />
      <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-gold/70 to-transparent" />

      <div className="relative mx-auto w-full max-w-[1800px] px-4 sm:px-8 lg:px-12 py-10 sm:py-12 space-y-8">
        {/* Top Executive Accreditations & Status Ribbon */}
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] backdrop-blur-md px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2.5 text-[11px]">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              All Portals Operational · Cloudflare Edge
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.05] text-white/80 border border-white/10">
              <Award className="h-3.5 w-3.5 text-gold" /> Great Place to Work® 2026–27
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.05] text-white/80 border border-white/10">
              <CheckCircle2 className="h-3.5 w-3.5 text-sky-400" /> NASSCOM FutureSkills Prime
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.05] text-white/80 border border-white/10 font-mono">
              UDYAM-AP-10-0143100
            </span>
          </div>
          <div className="flex items-center gap-3 self-start lg:self-auto">
            <VisitorCounter />
          </div>
        </div>

        {/* Main 4-Column Bento Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 lg:gap-10">
          {/* Brand & Logo */}
          <div className="flex flex-col gap-4">
            <Link to="/" className="inline-flex items-center gap-3 w-fit group">
              <div className="p-1.5 rounded-xl bg-white/95 shadow-lg group-hover:scale-105 transition-transform">
                <img
                  src="/icon-512.png"
                  alt="Vyntyra"
                  className="h-9 w-9 object-contain rounded-lg"
                />
              </div>
              <div>
                <h2 className="font-bold text-lg tracking-tight text-white">Vyntyra</h2>
                <div className="text-[10px] uppercase tracking-[0.22em] text-gold font-semibold">
                  Consultancy Services
                </div>
              </div>
            </Link>
            <p className="text-xs text-primary-foreground/65 leading-relaxed">
              Enterprise software engineering, custom AI labs, cloud infrastructure, and verified industrial internships powering Project VyNexa.
            </p>

            <div className="flex flex-wrap gap-2 mt-1">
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
                  className="w-8 h-8 rounded-xl border border-white/10 bg-white/[0.04] flex items-center justify-center hover:bg-gold hover:border-gold hover:text-[#060B19] hover:-translate-y-0.5 transition-all duration-200"
                >
                  <Icon className="h-3.5 w-3.5" />
                </a>
              ))}
            </div>
          </div>

          {/* Quick Links */}
          <div>
            <h3 className="text-[11px] uppercase tracking-[0.2em] text-gold font-bold mb-4 flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5" /> Explore Vyntyra
            </h3>
            <ul className="space-y-2.5 text-xs text-primary-foreground/70 font-medium">
              <li>
                <a
                  href="https://vyntyraconsultancyservices.in"
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1.5 hover:text-white transition-colors group"
                >
                  About Vyntyra
                  <ExternalLink className="h-3 w-3 opacity-0 group-hover:opacity-100 transition-opacity text-gold" />
                </a>
              </li>
              <li>
                <Link to="/careers" className="hover:text-white transition-colors block">
                  Careers &amp; Internships
                </Link>
              </li>
              <li>
                <Link to="/verify" className="hover:text-white transition-colors block">
                  Credential Verification Portal
                </Link>
              </li>
              <li>
                <Link to="/status" className="hover:text-white transition-colors block">
                  Track Application Status
                </Link>
              </li>
            </ul>
          </div>

          {/* Secure Portals */}
          <div>
            <h3 className="text-[11px] uppercase tracking-[0.2em] text-gold font-bold mb-4">
              Secure Portals
            </h3>
            <div className="flex flex-col gap-2 text-xs">
              <Link
                to="/auth/employee"
                className="group flex items-center justify-between p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/10 transition-all"
              >
                <span className="font-semibold text-white/85 group-hover:text-white">
                  Employee Dashboard
                </span>
                <ExternalLink className="h-3.5 w-3.5 text-white/40 group-hover:text-gold transition-colors" />
              </Link>
              <Link
                to="/auth/intern"
                className="group flex items-center justify-between p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/10 transition-all"
              >
                <span className="font-semibold text-white/85 group-hover:text-white">
                  Intern Dashboard
                </span>
                <ExternalLink className="h-3.5 w-3.5 text-white/40 group-hover:text-gold transition-colors" />
              </Link>
              <Link
                to="/auth/admin"
                className="group flex items-center justify-between p-2.5 rounded-xl bg-gold/10 hover:bg-gold/20 border border-gold/30 transition-all"
              >
                <span className="font-bold text-gold">Super Admin Control</span>
                <ShieldCheck className="h-3.5 w-3.5 text-gold" />
              </Link>
            </div>
          </div>

          {/* Global HQ */}
          <div>
            <h3 className="text-[11px] uppercase tracking-[0.2em] text-gold font-bold mb-4">
              Global HQ &amp; Support
            </h3>
            <div className="space-y-2.5">
              <a
                href="mailto:hr@vyntyraconsultancyservices.in"
                className="flex items-center gap-3 p-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/10 hover:border-gold/40 transition-all group"
              >
                <div className="bg-gold/15 p-2 rounded-lg">
                  <Mail className="h-3.5 w-3.5 text-gold" />
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="text-[9px] uppercase tracking-wider text-primary-foreground/50">
                    HR &amp; Support Desk
                  </span>
                  <span className="text-xs text-white/90 group-hover:text-white truncate font-mono">
                    hr@vyntyraconsultancyservices.in
                  </span>
                </div>
              </a>
              <div className="flex items-center gap-3 p-3 rounded-xl bg-white/[0.03] border border-white/10">
                <div className="bg-blue-500/15 p-2 rounded-lg">
                  <MapPin className="h-3.5 w-3.5 text-sky-400" />
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="text-[9px] uppercase tracking-wider text-primary-foreground/50">
                    Visakhapatnam · India
                  </span>
                  <span className="text-xs text-white/90 truncate">
                    Dwaraka Nagar, AP - 530016
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Legal Bar */}
        <div className="pt-6 border-t border-white/10 flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-primary-foreground/50 font-medium">
          <div className="flex flex-col gap-1 text-center md:text-left">
            <div className="flex items-center justify-center md:justify-start gap-2 text-white/80">
              <ShieldCheck className="h-4 w-4 text-gold" />
              © {new Date().getFullYear()} Vyntyra Consultancy Services Pvt. Ltd. All rights reserved.
            </div>
            <div className="text-[11px] text-white/45">
              Authorized Signatory: <span className="text-white/75 font-semibold">JAMI ESWAR ANIL KUMAR</span> (Founder &amp; Managing Director) ·{" "}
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

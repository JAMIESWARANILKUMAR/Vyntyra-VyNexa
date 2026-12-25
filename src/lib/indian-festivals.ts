export interface FestivalPreset {
  id: string;
  name: string;
  emoji: string;
  event_type: "festival" | "celebration" | "event" | "congratulations";
  gradient: string;
  accentColor: string;
  badgeText: string;
  subject: string;
  greeting_headline: string;
  message_body: string;
  youtube_url?: string;
  animation_html: string;
}

export function extractYouTubeId(url?: string | null): string | null {
  if (!url) return null;
  const raw = url.trim();
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([A-Za-z0-9_-]{11})/,
  ];
  for (const p of patterns) {
    const m = raw.match(p);
    if (m?.[1]) return m[1];
  }
  return null;
}

export function applyDynamicYear(text: string, year: number = new Date().getFullYear()): string {
  return String(text || "").replace(/\{\{\s*year\s*\}\}/gi, String(year));
}

function buildAnimatedCardHtml(opts: {
  bgGradient: string;
  borderColor: string;
  titleGradient: string;
  badgeBg: string;
  iconSvg: string;
  headline: string;
  subline: string;
  badge: string;
  particleChars: string[];
}): string {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 28px 16px;
    min-height: 100vh;
    background: ${opts.bgGradient};
    font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    position: relative;
  }
  .glow-orb {
    position: fixed;
    width: 320px;
    height: 320px;
    border-radius: 50%;
    background: radial-gradient(circle, rgba(255,255,255,0.45) 0%, transparent 70%);
    filter: blur(24px);
    animation: pulseGlow 5s ease-in-out infinite;
    pointer-events: none;
  }
  @keyframes pulseGlow {
    0%, 100% { transform: scale(1); opacity: 0.6; }
    50% { transform: scale(1.25); opacity: 0.95; }
  }
  .card {
    position: relative;
    z-index: 2;
    max-width: 560px;
    width: 100%;
    background: rgba(255, 255, 255, 0.93);
    backdrop-filter: blur(16px);
    border: 2px solid ${opts.borderColor};
    border-radius: 26px;
    padding: 34px 26px;
    text-align: center;
    box-shadow: 0 24px 60px rgba(15, 23, 42, 0.18);
    animation: cardFloat 4s ease-in-out infinite;
  }
  @keyframes cardFloat {
    0%, 100% { transform: translateY(0px); }
    50% { transform: translateY(-6px); }
  }
  .icon-wrap {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    margin-bottom: 12px;
    animation: iconBounce 3s ease-in-out infinite;
  }
  @keyframes iconBounce {
    0%, 100% { transform: scale(1) rotate(-3deg); }
    50% { transform: scale(1.08) rotate(3deg); }
  }
  h1 {
    margin: 8px 0 10px;
    font-size: 30px;
    font-weight: 900;
    line-height: 1.2;
    background: ${opts.titleGradient};
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
  }
  p {
    margin: 0 auto;
    max-width: 460px;
    color: #334155;
    font-size: 14.5px;
    line-height: 1.65;
    font-weight: 500;
  }
  .badge {
    display: inline-block;
    margin-top: 18px;
    padding: 7px 18px;
    border-radius: 999px;
    background: ${opts.badgeBg};
    color: #ffffff;
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.9px;
    text-transform: uppercase;
    box-shadow: 0 6px 18px rgba(15, 23, 42, 0.2);
  }
  .particle {
    position: fixed;
    pointer-events: none;
    z-index: 1;
    animation: drift linear infinite;
  }
  @keyframes drift {
    0% { transform: translateY(105vh) rotate(0deg) scale(0.8); opacity: 0; }
    15% { opacity: 0.9; }
    85% { opacity: 0.9; }
    100% { transform: translateY(-15vh) rotate(360deg) scale(1.15); opacity: 0; }
  }
</style>
</head>
<body>
  <div class="glow-orb"></div>
  <div class="card">
    <div class="icon-wrap">${opts.iconSvg}</div>
    <h1>${opts.headline}</h1>
    <p>${opts.subline}</p>
    <div class="badge">${opts.badge}</div>
  </div>
  <script>
    (function() {
      var chars = ${JSON.stringify(opts.particleChars)};
      for (var i = 0; i < 24; i++) {
        var el = document.createElement('div');
        el.className = 'particle';
        el.textContent = chars[i % chars.length];
        el.style.left = (Math.random() * 96) + '%';
        el.style.fontSize = (14 + Math.random() * 18) + 'px';
        el.style.animationDuration = (5 + Math.random() * 6) + 's';
        el.style.animationDelay = (-Math.random() * 8) + 's';
        document.body.appendChild(el);
      }
    })();
  </script>
</body>
</html>`;
}

export const INDIAN_FESTIVAL_PRESETS: FestivalPreset[] = [
  {
    id: "sankranti",
    name: "Makar Sankranti / Pongal",
    emoji: "🪁",
    event_type: "festival",
    gradient: "linear-gradient(135deg, #f59e0b 0%, #ea580c 100%)",
    accentColor: "#d97706",
    badgeText: "MAKAR SANKRANTI & PONGAL {{year}}",
    subject: "Happy Makar Sankranti {{year}} Wishes from Vyntyra Consultancy Services",
    greeting_headline: "Happy Sankranti {{year}} Wishes from Vyntyra Consultancy Services!",
    message_body:
      "On this auspicious harvest festival of Makar Sankranti & Pongal {{year}}, may your career and life soar as high as vibrant kites in the sky. Wishing you and your family abundant joy, prosperity, and bright new beginnings!",
    animation_html: buildAnimatedCardHtml({
      bgGradient: "linear-gradient(135deg, #fff7ed 0%, #fde68a 50%, #fed7aa 100%)",
      borderColor: "#f59e0b",
      titleGradient: "linear-gradient(90deg, #b45309, #ea580c, #d97706)",
      badgeBg: "#0f172a",
      iconSvg: `<svg width="68" height="68" viewBox="0 0 64 64" fill="none"><polygon points="32,4 58,28 32,56 6,28" fill="#f97316" stroke="#b45309" stroke-width="2.5"/><polygon points="32,4 58,28 32,28" fill="#facc15"/><line x1="32" y1="4" x2="32" y2="56" stroke="#7c2d12" stroke-width="2"/><line x1="6" y1="28" x2="58" y2="28" stroke="#7c2d12" stroke-width="2"/><path d="M32 56 Q28 60 36 63" stroke="#b45309" stroke-width="2.5" fill="none"/></svg>`,
      headline: "Happy Sankranti {{year}}!",
      subline: "May the harvest sun bring warmth, prosperity, and soaring success to you and your loved ones from Vyntyra Consultancy Services.",
      badge: "VYNTYRA CONSULTANCY SERVICES • {{year}}",
      particleChars: ["🪁", "☀️", "✨", "🌾", "🎉"],
    }),
  },
  {
    id: "republic-day",
    name: "Republic Day (26 Jan)",
    emoji: "🇮🇳",
    event_type: "festival",
    gradient: "linear-gradient(135deg, #ea580c 0%, #1d4ed8 50%, #15803d 100%)",
    accentColor: "#1d4ed8",
    badgeText: "HAPPY REPUBLIC DAY {{year}}",
    subject: "Happy Republic Day {{year}} — Vyntyra Consultancy Services",
    greeting_headline: "Happy 26th January Republic Day {{year}}!",
    message_body:
      "Celebrating the spirit of unity, innovation, and constitutional pride on Republic Day {{year}}. Let us continue building a stronger, technology-driven India together at Vyntyra Consultancy Services.",
    animation_html: buildAnimatedCardHtml({
      bgGradient: "linear-gradient(180deg, #ffedd5 0%, #ffffff 50%, #dcfce7 100%)",
      borderColor: "#1d4ed8",
      titleGradient: "linear-gradient(90deg, #ea580c, #1e3a8a, #15803d)",
      badgeBg: "#1e3a8a",
      iconSvg: `<svg width="64" height="64" viewBox="0 0 64 64" fill="none"><circle cx="32" cy="32" r="24" stroke="#1e3a8a" stroke-width="3" fill="#eff6ff"/><circle cx="32" cy="32" r="4" fill="#1e3a8a"/><g stroke="#1e3a8a" stroke-width="1.8"><line x1="32" y1="8" x2="32" y2="56"/><line x1="8" y1="32" x2="56" y2="32"/><line x1="15" y1="15" x2="49" y2="49"/><line x1="49" y1="15" x2="15" y2="49"/></g></svg>`,
      headline: "Happy Republic Day {{year}}",
      subline: "Saluting the spirit of India with pride, integrity, and excellence. Warm wishes from Vyntyra Consultancy Services.",
      badge: "JAI HIND • PROJECT VYNEXA {{year}}",
      particleChars: ["🇮🇳", "✨", "🕊️", "🧡", "💚"],
    }),
  },
  {
    id: "holi",
    name: "Holi — Festival of Colors",
    emoji: "🎨",
    event_type: "festival",
    gradient: "linear-gradient(135deg, #ec4899 0%, #8b5cf6 50%, #06b6d4 100%)",
    accentColor: "#db2777",
    badgeText: "HAPPY HOLI {{year}}",
    subject: "Happy Holi {{year}}! Vibrant Wishes from Vyntyra Consultancy Services",
    greeting_headline: "Happy Holi {{year}} — Splash of Joy & Success!",
    message_body:
      "May the vibrant colors of Holi {{year}} fill your workspace and home with creativity, positivity, and lasting happiness. Warm festive wishes from the entire Vyntyra Consultancy Services family!",
    animation_html: buildAnimatedCardHtml({
      bgGradient: "linear-gradient(135deg, #fdf2f8 0%, #ede9fe 50%, #cffafe 100%)",
      borderColor: "#ec4899",
      titleGradient: "linear-gradient(90deg, #db2777, #7c3aed, #0891b2)",
      badgeBg: "#db2777",
      iconSvg: `<svg width="64" height="64" viewBox="0 0 64 64" fill="none"><circle cx="24" cy="24" r="14" fill="#ec4899" opacity="0.85"/><circle cx="42" cy="26" r="13" fill="#8b5cf6" opacity="0.85"/><circle cx="32" cy="40" r="14" fill="#06b6d4" opacity="0.85"/><circle cx="32" cy="30" r="7" fill="#facc15"/></svg>`,
      headline: "Happy Holi {{year}}!",
      subline: "Wishing you a colorful, joyful, and prosperous Holi filled with energy and bright milestones.",
      badge: "FESTIVAL OF COLORS • VYNTYRA {{year}}",
      particleChars: ["🎨", "🌈", "💜", "💖", "💛", "🩵"],
    }),
  },
  {
    id: "ugadi",
    name: "Ugadi / Gudi Padwa / Vishu",
    emoji: "🌿",
    event_type: "festival",
    gradient: "linear-gradient(135deg, #16a34a 0%, #eab308 100%)",
    accentColor: "#15803d",
    badgeText: "HAPPY UGADI & NEW YEAR {{year}}",
    subject: "Happy Ugadi / Gudi Padwa {{year}} — Vyntyra Consultancy Services",
    greeting_headline: "Happy Ugadi & Auspicious New Beginnings {{year}}!",
    message_body:
      "Wishing you a joyful Ugadi / Gudi Padwa {{year}} filled with fresh opportunities, good health, and sweet success in every endeavor.",
    animation_html: buildAnimatedCardHtml({
      bgGradient: "linear-gradient(135deg, #f0fdf4 0%, #fef9c3 100%)",
      borderColor: "#16a34a",
      titleGradient: "linear-gradient(90deg, #15803d, #ca8a04)",
      badgeBg: "#15803d",
      iconSvg: `<svg width="64" height="64" viewBox="0 0 64 64" fill="none"><path d="M20 42 C20 26 44 26 44 42 L40 54 L24 54 Z" fill="#f59e0b" stroke="#b45309" stroke-width="2"/><ellipse cx="32" cy="24" rx="14" ry="8" fill="#16a34a"/><circle cx="32" cy="18" r="6" fill="#fef08a"/></svg>`,
      headline: "Happy Ugadi {{year}}!",
      subline: "May this auspicious New Year bring health, wealth, and milestone achievements.",
      badge: "VYNTYRA CONSULTANCY SERVICES • {{year}}",
      particleChars: ["🌿", "🌼", "✨", "🥭", "💛"],
    }),
  },
  {
    id: "eid",
    name: "Eid Mubarak",
    emoji: "🌙",
    event_type: "festival",
    gradient: "linear-gradient(135deg, #065f46 0%, #0f172a 100%)",
    accentColor: "#047857",
    badgeText: "EID MUBARAK {{year}}",
    subject: "Eid Mubarak {{year}} — Warm Wishes from Vyntyra Consultancy Services",
    greeting_headline: "Eid Mubarak {{year}} from Vyntyra Consultancy Services!",
    message_body:
      "May this blessed Eid {{year}} bring peace, harmony, abundant blessings, and continued success to you and your family.",
    animation_html: buildAnimatedCardHtml({
      bgGradient: "linear-gradient(135deg, #064e3b 0%, #0f172a 100%)",
      borderColor: "#fbbf24",
      titleGradient: "linear-gradient(90deg, #059669, #d97706)",
      badgeBg: "#065f46",
      iconSvg: `<svg width="64" height="64" viewBox="0 0 64 64" fill="none"><path d="M38 12 A20 20 0 1 0 52 42 A15 15 0 1 1 38 12 Z" fill="#fbbf24"/><polygon points="48,16 50,21 55,21 51,24 53,29 48,26 43,29 45,24 41,21 46,21" fill="#fde68a"/></svg>`,
      headline: "Eid Mubarak {{year}}!",
      subline: "Wishing you peace, joy, and boundless prosperity from all of us at Vyntyra Consultancy Services.",
      badge: "EID MUBARAK • VYNTYRA {{year}}",
      particleChars: ["🌙", "✨", "⭐", "🏮", "💚"],
    }),
  },
  {
    id: "independence-day",
    name: "Independence Day (15 Aug)",
    emoji: "🇮🇳",
    event_type: "festival",
    gradient: "linear-gradient(135deg, #f97316 0%, #0f172a 50%, #16a34a 100%)",
    accentColor: "#ea580c",
    badgeText: "HAPPY INDEPENDENCE DAY {{year}}",
    subject: "Happy Independence Day {{year}} — Vyntyra Consultancy Services",
    greeting_headline: "Happy Independence Day {{year}}!",
    message_body:
      "Celebrating India's Independence Day {{year}} with gratitude, pride, and a shared commitment to building world-class innovation.",
    animation_html: buildAnimatedCardHtml({
      bgGradient: "linear-gradient(135deg, #fff7ed 0%, #ffffff 50%, #f0fdf4 100%)",
      borderColor: "#16a34a",
      titleGradient: "linear-gradient(90deg, #ea580c, #1e3a8a, #16a34a)",
      badgeBg: "#0f172a",
      iconSvg: `<svg width="64" height="64" viewBox="0 0 64 64" fill="none"><rect x="10" y="14" width="44" height="10" rx="2" fill="#f97316"/><rect x="10" y="24" width="44" height="10" fill="#ffffff" stroke="#e2e8f0"/><rect x="10" y="34" width="44" height="10" rx="2" fill="#16a34a"/><circle cx="32" cy="29" r="4" stroke="#1e3a8a" stroke-width="1.8"/></svg>`,
      headline: "Happy Independence Day {{year}}!",
      subline: "Proudly celebrating freedom, progress, and excellence at Vyntyra Consultancy Services.",
      badge: "15TH AUGUST • VYNTYRA {{year}}",
      particleChars: ["🇮🇳", "🎆", "✨", "🕊️"],
    }),
  },
  {
    id: "ganesh-chaturthi",
    name: "Ganesh Chaturthi",
    emoji: "🪔",
    event_type: "festival",
    gradient: "linear-gradient(135deg, #e11d48 0%, #f59e0b 100%)",
    accentColor: "#e11d48",
    badgeText: "HAPPY GANESH CHATURTHI {{year}}",
    subject: "Happy Ganesh Chaturthi {{year}} — Vyntyra Consultancy Services",
    greeting_headline: "Happy Ganesh Chaturthi {{year}}!",
    message_body:
      "May Lord Ganesha bless you with wisdom, new opportunities, and obstacle-free success throughout {{year}}. Ganpati Bappa Morya!",
    animation_html: buildAnimatedCardHtml({
      bgGradient: "linear-gradient(135deg, #fff1f2 0%, #fef3c7 100%)",
      borderColor: "#e11d48",
      titleGradient: "linear-gradient(90deg, #be123c, #d97706)",
      badgeBg: "#be123c",
      iconSvg: `<svg width="64" height="64" viewBox="0 0 64 64" fill="none"><path d="M12 40 Q32 56 52 40 Z" fill="#b45309"/><path d="M32 16 C38 24 38 34 32 38 C26 34 26 24 32 16 Z" fill="#f59e0b"/><circle cx="32" cy="28" r="3" fill="#fef08a"/></svg>`,
      headline: "Ganpati Bappa Morya! {{year}}",
      subline: "Wishing you wisdom, auspicious beginnings, and prosperity on Ganesh Chaturthi {{year}}.",
      badge: "VYNTYRA CONSULTANCY SERVICES • {{year}}",
      particleChars: ["🌺", "🪔", "✨", "🙏"],
    }),
  },
  {
    id: "dussehra",
    name: "Navratri & Dussehra",
    emoji: "🏹",
    event_type: "festival",
    gradient: "linear-gradient(135deg, #dc2626 0%, #f59e0b 100%)",
    accentColor: "#dc2626",
    badgeText: "HAPPY DUSSEHRA & NAVRATRI {{year}}",
    subject: "Happy Dussehra {{year}} — Vyntyra Consultancy Services",
    greeting_headline: "Happy Dussehra & Vijayadashami {{year}}!",
    message_body:
      "Celebrating the triumph of truth, skill, and perseverance on Vijayadashami {{year}}. Wishing you victorious milestones ahead!",
    animation_html: buildAnimatedCardHtml({
      bgGradient: "linear-gradient(135deg, #fef2f2 0%, #ffedd5 100%)",
      borderColor: "#dc2626",
      titleGradient: "linear-gradient(90deg, #b91c1c, #ea580c)",
      badgeBg: "#b91c1c",
      iconSvg: `<svg width="64" height="64" viewBox="0 0 64 64" fill="none"><path d="M22 10 Q48 32 22 54" stroke="#b45309" stroke-width="3.5" fill="none"/><line x1="22" y1="10" x2="22" y2="54" stroke="#64748b" stroke-width="1.5"/><line x1="12" y1="32" x2="52" y2="32" stroke="#dc2626" stroke-width="3"/><polygon points="54,32 46,27 46,37" fill="#dc2626"/></svg>`,
      headline: "Happy Vijayadashami {{year}}!",
      subline: "May every challenge turn into victory and growth this festive season.",
      badge: "VICTORY & EXCELLENCE • VYNTYRA {{year}}",
      particleChars: ["🏹", "🔥", "✨", "🌺", "🎉"],
    }),
  },
  {
    id: "diwali",
    name: "Diwali — Festival of Lights",
    emoji: "🪔",
    event_type: "festival",
    gradient: "linear-gradient(135deg, #1e1b4b 0%, #b45309 100%)",
    accentColor: "#d97706",
    badgeText: "HAPPY DIWALI {{year}}",
    subject: "Happy Diwali {{year}}! Sparkling Wishes from Vyntyra Consultancy Services",
    greeting_headline: "Happy Deepavali {{year}} — May Your Future Shine Bright!",
    message_body:
      "Wishing you and your family a luminous Diwali {{year}} filled with joy, prosperity, good health, and sparkling achievements at Vyntyra Consultancy Services.",
    animation_html: buildAnimatedCardHtml({
      bgGradient: "linear-gradient(135deg, #0f172a 0%, #312e81 55%, #78350f 100%)",
      borderColor: "#fbbf24",
      titleGradient: "linear-gradient(90deg, #b45309, #ea580c, #d97706)",
      badgeBg: "#b45309",
      iconSvg: `<svg width="68" height="68" viewBox="0 0 64 64" fill="none"><path d="M10 38 Q32 58 54 38 Z" fill="#d97706" stroke="#fbbf24" stroke-width="2"/><path d="M32 12 C40 22 40 32 32 37 C24 32 24 22 32 12 Z" fill="#f97316"/><path d="M32 18 C36 24 36 30 32 34 C28 30 28 24 32 18 Z" fill="#fde047"/></svg>`,
      headline: "Happy Diwali {{year}}!",
      subline: "May the festival of lights illuminate your path with endless success and happiness.",
      badge: "FESTIVAL OF LIGHTS • VYNTYRA {{year}}",
      particleChars: ["🪔", "🎆", "✨", "🌟", "🎇"],
    }),
  },
  {
    id: "christmas",
    name: "Christmas",
    emoji: "🎄",
    event_type: "festival",
    gradient: "linear-gradient(135deg, #dc2626 0%, #15803d 100%)",
    accentColor: "#15803d",
    badgeText: "MERRY CHRISTMAS {{year}}",
    subject: "Merry Christmas {{year}} — Vyntyra Consultancy Services",
    greeting_headline: "Merry Christmas {{year}} from Vyntyra Consultancy Services!",
    message_body:
      "Wishing you warmth, peace, and joyful moments with your loved ones this Christmas {{year}}. Thank you for your dedication and spirit!",
    animation_html: buildAnimatedCardHtml({
      bgGradient: "linear-gradient(135deg, #064e3b 0%, #1e293b 100%)",
      borderColor: "#ef4444",
      titleGradient: "linear-gradient(90deg, #dc2626, #16a34a)",
      badgeBg: "#dc2626",
      iconSvg: `<svg width="64" height="64" viewBox="0 0 64 64" fill="none"><polygon points="32,8 48,28 16,28" fill="#16a34a"/><polygon points="32,20 52,44 12,44" fill="#15803d"/><rect x="28" y="44" width="8" height="10" fill="#92400e"/><circle cx="32" cy="8" r="4" fill="#facc15"/></svg>`,
      headline: "Merry Christmas {{year}}!",
      subline: "Season's greetings and warm wishes for a joyful holiday season from Vyntyra Consultancy Services.",
      badge: "MERRY CHRISTMAS • VYNTYRA {{year}}",
      particleChars: ["❄️", "🎄", "⭐", "🎁", "✨"],
    }),
  },
  {
    id: "new-year",
    name: "Happy New Year",
    emoji: "🎆",
    event_type: "celebration",
    gradient: "linear-gradient(135deg, #0f172a 0%, #4f46e5 100%)",
    accentColor: "#4f46e5",
    badgeText: "HAPPY NEW YEAR {{year}}",
    subject: "Happy New Year {{year}} — Vyntyra Consultancy Services",
    greeting_headline: "Happy New Year {{year}} from Vyntyra Consultancy Services!",
    message_body:
      "Welcome to {{year}}! May this new year bring breakthrough innovation, career growth, and extraordinary achievements across Project VyNexa.",
    animation_html: buildAnimatedCardHtml({
      bgGradient: "linear-gradient(135deg, #020617 0%, #312e81 100%)",
      borderColor: "#818cf8",
      titleGradient: "linear-gradient(90deg, #4338ca, #db2777, #d97706)",
      badgeBg: "#0f172a",
      iconSvg: `<svg width="64" height="64" viewBox="0 0 64 64" fill="none"><circle cx="32" cy="32" r="24" fill="#eef2ff" stroke="#4f46e5" stroke-width="2.5"/><text x="32" y="38" text-anchor="middle" font-size="16" font-weight="900" fill="#312e81">{{year}}</text></svg>`,
      headline: "Happy New Year {{year}}!",
      subline: "Cheers to new goals, bold milestones, and shared success in {{year}}!",
      badge: "PROJECT VYNEXA • {{year}}",
      particleChars: ["🎆", "🥂", "✨", "🎊", "🌟"],
    }),
  },
  {
    id: "congratulations",
    name: "Congratulations / Milestone",
    emoji: "🏆",
    event_type: "congratulations",
    gradient: "linear-gradient(135deg, #059669 0%, #0f172a 100%)",
    accentColor: "#059669",
    badgeText: "CONGRATULATIONS {{year}}",
    subject: "Congratulations on Your Achievement ({{year}}) — Vyntyra Consultancy Services",
    greeting_headline: "Heartiest Congratulations from Vyntyra Consultancy Services!",
    message_body:
      "Congratulations on your remarkable achievement in {{year}}! Your dedication, professionalism, and excellence inspire the entire Project VyNexa community.",
    animation_html: buildAnimatedCardHtml({
      bgGradient: "linear-gradient(135deg, #ecfdf5 0%, #fef3c7 100%)",
      borderColor: "#059669",
      titleGradient: "linear-gradient(90deg, #047857, #b45309)",
      badgeBg: "#047857",
      iconSvg: `<svg width="64" height="64" viewBox="0 0 64 64" fill="none"><path d="M20 14 H44 V28 C44 36 38 42 32 42 C26 42 20 36 20 28 Z" fill="#f59e0b" stroke="#b45309" stroke-width="2"/><rect x="29" y="42" width="6" height="8" fill="#b45309"/><rect x="22" y="50" width="20" height="5" rx="2" fill="#0f172a"/></svg>`,
      headline: "Congratulations! {{year}}",
      subline: "We are proud to celebrate your milestone and excellence with Vyntyra Consultancy Services.",
      badge: "VYNTYRA EXCELLENCE AWARD • {{year}}",
      particleChars: ["🏆", "🎉", "⭐", "✨", "👏"],
    }),
  },
];

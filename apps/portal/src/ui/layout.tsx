import type { ComponentChildren } from "preact";
import { renderToString } from "preact-render-to-string";

export interface PortalLayoutProps {
  title: string;
  badgeText?: string;
  statusTone?: "neutral" | "success" | "danger";
  children: ComponentChildren;
}

function PortalLayout({
  title,
  badgeText = "Sentinel Gatekeeper",
  statusTone = "neutral",
  children,
}: PortalLayoutProps) {
  const accentBorder = statusTone === "success"
    ? "border-emerald-500/50"
    : statusTone === "danger"
    ? "border-rose-500/50"
    : "border-indigo-500/40";

  const badgeColors = statusTone === "success"
    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
    : statusTone === "danger"
    ? "bg-rose-500/15 text-rose-300 border-rose-500/30"
    : "bg-indigo-500/15 text-indigo-300 border-indigo-500/30";

  return (
    <html lang="fr" class="dark">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{title} — Sentinel</title>
        <script src="https://cdn.tailwindcss.com"></script>
      </head>
      <body class="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6 antialiased">
        <main
          class={`w-full max-w-md rounded-2xl bg-slate-900/90 border ${accentBorder} shadow-2xl p-8 space-y-6`}
        >
          <div class="space-y-2">
            <span
              class={`inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold border ${badgeColors}`}
            >
              {badgeText}
            </span>
            <h1 class="text-2xl font-bold tracking-tight text-white">{title}</h1>
          </div>
          <div class="text-sm text-slate-300 leading-relaxed space-y-4">
            {children}
          </div>
          <footer class="pt-4 border-t border-slate-800 text-xs text-slate-500">
            Confidentialité garantie : aucun jeton d'accès tiers n'est stocké par ce serveur. Seule
            une empreinte cryptographique irréversible anti-multicompte est vérifiée.
          </footer>
        </main>
      </body>
    </html>
  );
}

export function renderHtmlPage(props: PortalLayoutProps, status = 200): Response {
  const html = "<!DOCTYPE html>" + renderToString(<PortalLayout {...props} />);
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Frame-Options": "DENY",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

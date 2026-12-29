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
  const badgeClass = statusTone === "success"
    ? "nox-badge nox-badge-sage"
    : statusTone === "danger"
    ? "nox-badge nox-badge-red"
    : "nox-badge nox-badge-amber";

  const borderAccent = statusTone === "success"
    ? "border-color: var(--nox-accent-sage-border);"
    : statusTone === "danger"
    ? "border-color: var(--nox-accent-red-border);"
    : "border-color: var(--nox-border-strong);";

  return (
    <html lang="fr">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{title} — Sentinel | Nox Corp</title>
        <link rel="icon" type="image/svg+xml" href="/static/brand/favicon.svg" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,400,0,0"
        />
        <link rel="stylesheet" href="/static/nox-portal.css" />
      </head>
      <body style="display:flex;align-items:center;justify-content:center;padding:1.5rem;">
        <main class="nox-card" style={`width:100%;max-width:460px;${borderAccent}`}>
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:1.25rem;">
            <a href="/" class="nox-brand">
              <img src="/static/brand/nox-logo-mark.svg" alt="Nox Corp" width="28" height="28" />
              <span>NOX CORP</span>
            </a>
            <span class={badgeClass}>{badgeText}</span>
          </div>
          <h1 style="font-size:1.5rem;font-weight:700;margin:0 0 1rem 0;">{title}</h1>
          <div style="font-size:0.92rem;color:var(--nox-text-secondary);line-height:1.6;">
            {children}
          </div>
          <footer style="margin-top:1.5rem;padding-top:1rem;border-top:1px solid var(--nox-border);font-size:0.75rem;color:var(--nox-text-muted);">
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

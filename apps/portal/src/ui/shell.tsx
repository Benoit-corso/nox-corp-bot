import type { ComponentChildren } from "preact";
import { renderToString } from "preact-render-to-string";
import type { DashboardSession } from "@sentinel/shared";

export type ActiveNavTab = "home" | "polls" | "dashboard";

export const PORTAL_ASSET_VERSION = "20261229-islands6";

export function NoxShell(props: {
  title: string;
  activeNav: ActiveNavTab;
  session?: DashboardSession;
  hideFooter?: boolean;
  fullViewport?: boolean;
  children: ComponentChildren;
}) {
  return (
    <html lang="fr">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content="#0B0B0C" />
        <title>{props.title} — Sentinel | Nox Corp</title>
        <link rel="icon" type="image/svg+xml" href="/static/brand/favicon.svg" />
        <link rel="manifest" href="/manifest.webmanifest" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,400,0,0"
        />
        <link rel="stylesheet" href={`/static/nox-portal.css?v=${PORTAL_ASSET_VERSION}`} />
      </head>
      <body class={props.fullViewport ? "nox-app-body" : "nox-page-body"}>
        <header class="nox-topbar">
          <div class="nox-topbar-inner">
            <a href="/" class="nox-brand">
              <img src="/static/brand/nox-logo-mark.svg" alt="Nox Corp" width="30" height="30" />
              <div>
                <div>NOX CORP</div>
                <div class="nox-brand-sub">0x00 // SENTINEL</div>
              </div>
            </a>

            <nav class="nox-nav">
              <a
                href="/"
                class={`nox-nav-link ${props.activeNav === "home" ? "active" : ""}`}
              >
                Accueil
              </a>
              <a
                href="/polls"
                class={`nox-nav-link ${props.activeNav === "polls" ? "active" : ""}`}
              >
                Sondages
              </a>
              <a
                href="/dashboard"
                class={`nox-nav-link ${props.activeNav === "dashboard" ? "active" : ""}`}
              >
                Serveurs
              </a>

              {props.session
                ? (
                  <div style="display:flex;align-items:center;gap:0.65rem;margin-left:0.5rem;padding-left:0.75rem;border-left:1px solid var(--nox-border);">
                    <span class="nox-badge nox-badge-sage">
                      {props.session.username}
                    </span>
                    <form method="POST" action="/auth/logout" style="margin:0;">
                      <button
                        type="submit"
                        class="nox-btn"
                        style="padding:0.35rem 0.7rem;font-size:0.78rem;"
                      >
                        Déconnexion
                      </button>
                    </form>
                  </div>
                )
                : (
                  <a
                    href="/auth/discord/login"
                    class="nox-btn nox-btn-primary"
                    style="margin-left:0.5rem;"
                  >
                    Connexion Discord
                  </a>
                )}
            </nav>
          </div>
        </header>

        {props.fullViewport
          ? <main class="nox-app-main">{props.children}</main>
          : <main class="nox-container">{props.children}</main>}

        {!props.hideFooter && !props.fullViewport && (
          <footer class="nox-footer">
            <div class="nox-footer-inner">
              <div style="display:flex;align-items:center;gap:0.6rem;flex-wrap:wrap;">
                <span class="nox-mono" style="font-weight:700;color:var(--nox-text-primary);">
                  NOX CORP // SENTINEL
                </span>
              </div>
              <div class="nox-footer-links">
                <a href="/privacy-policy.html">Politique de Confidentialité</a>
                <a href="/terms-of-service.html">Conditions d'Utilisation</a>
                <a href="/data-deletion.html">Suppression des Données</a>
                <a href="/linked-roles">Rôles Liés Discord</a>
              </div>
            </div>
          </footer>
        )}

        <div id="nox-toast-container" aria-live="polite"></div>

        <script
          dangerouslySetInnerHTML={{
            __html: `
window.noxToast = function(message, tone) {
  var container = document.getElementById('nox-toast-container');
  if (!container) return;
  var el = document.createElement('div');
  el.className = 'nox-toast' + (tone === 'error' ? ' is-error' : tone === 'warning' ? ' is-warning' : '');
  el.textContent = message;
  container.appendChild(el);
  setTimeout(function() {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s ease';
    setTimeout(function() { el.remove(); }, 260);
  }, 4000);
};
`,
          }}
        />
      </body>
    </html>
  );
}

export function renderNoxPage(node: preact.VNode, status = 200): Response {
  return new Response("<!DOCTYPE html>" + renderToString(node), {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Frame-Options": "DENY",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

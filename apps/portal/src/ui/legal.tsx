import type { DashboardSession } from "@sentinel/shared";
import { NoxShell, renderNoxPage } from "./shell.tsx";

export function renderPrivacyPolicyPage(params: {
  session?: DashboardSession;
  portalBaseUrl: string;
}): Response {
  return renderNoxPage(
    <NoxShell title="Politique de Confidentialité" activeNav="home" session={params.session}>
      <article
        class="nox-card"
        style="max-width:860px;margin:0 auto;padding:2.25rem;display:flex;flex-direction:column;gap:1.25rem;"
      >
        <div>
          <span class="nox-badge nox-badge-sage" style="margin-bottom:0.75rem;">
            CONFORMITÉ &amp; CONFIDENTIALITÉ · RGPD
          </span>
          <h1 style="margin:0;font-size:1.85rem;font-weight:700;">
            Politique de Confidentialité — Sentinel (Nox Corp)
          </h1>
          <p
            class="nox-mono"
            style="margin:0.4rem 0 0;font-size:0.78rem;color:var(--nox-text-muted);"
          >
            Dernière mise à jour : 28 décembre 2026 · Service : {params.portalBaseUrl}
          </p>
        </div>

        <section style="display:flex;flex-direction:column;gap:0.5rem;">
          <h2 style="margin:0;font-size:1.1rem;">1. Responsable du traitement</h2>
          <p style="margin:0;font-size:0.9rem;color:var(--nox-text-secondary);line-height:1.6;">
            Le bot Discord <strong>Sentinel</strong> et son portail web associé{" "}
            <span class="nox-mono">{params.portalBaseUrl}</span> sont édités par le collectif{" "}
            <strong>Nox Corp</strong>. Nous appliquons le principe de minimisation stricte des
            données.
          </p>
        </section>

        <section style="display:flex;flex-direction:column;gap:0.5rem;">
          <h2 style="margin:0;font-size:1.1rem;">2. Données collectées et finalités</h2>
          <ul style="margin:0;padding-left:1.25rem;font-size:0.9rem;color:var(--nox-text-secondary);line-height:1.65;">
            <li>
              <strong>Configuration de serveur</strong>{" "}
              : identifiants Discord du serveur, des salons et des rôles configurés par les
              administrateurs (modération, tickets, salons vocaux dynamiques, sondages).
            </li>
            <li>
              <strong>Vérification OAuth &amp; Anti-Multicompte</strong>{" "}
              : lors d'une vérification externe (X, Discord Linked Roles), seul l'identifiant
              technique externe transformé via empreinte cryptographique irréversible{" "}
              <span class="nox-mono">HMAC-SHA256</span> est conservé.{" "}
              <strong>Aucun jeton OAuth tiers n'est stocké en base de données</strong>.
            </li>
            <li>
              <strong>Modération &amp; Anti-Raid</strong>{" "}
              : compteurs temporaires en mémoire vive (Redis, expiration automatique en quelques
              secondes/minutes) pour détecter le spam ou les vagues de raids.
            </li>
            <li>
              <strong>Sondages distribués</strong>{" "}
              : identifiant de vote unique par serveur et par utilisateur pour garantir un vote par
              compte.
            </li>
          </ul>
        </section>

        <section style="display:flex;flex-direction:column;gap:0.5rem;">
          <h2 style="margin:0;font-size:1.1rem;">3. Durée de conservation et purge</h2>
          <p style="margin:0;font-size:0.9rem;color:var(--nox-text-secondary);line-height:1.6;">
            Lorsque Sentinel est retiré d'un serveur Discord, l'ensemble de sa configuration, de ses
            règles, de ses empreintes de vérification et de ses caches Redis associés sont
            immédiatement purgés. Les sessions OAuth/Dashboard expirent automatiquement (600
            secondes pour les états PKCE, 24 heures pour la session console).
          </p>
        </section>

        <section style="display:flex;flex-direction:column;gap:0.5rem;">
          <h2 style="margin:0;font-size:1.1rem;">4. Sécurité et hébergement</h2>
          <p style="margin:0;font-size:0.9rem;color:var(--nox-text-secondary);line-height:1.6;">
            Les bases de données PostgreSQL et le bus Redis sont strictement privés, isolés sur un
            réseau interne chiffré (TLS) sans exposition publique. Aucune donnée n'est vendue, louée
            ou transmise à des courtiers tiers.
          </p>
        </section>

        <section style="display:flex;flex-direction:column;gap:0.5rem;">
          <h2 style="margin:0;font-size:1.1rem;">5. Vos droits</h2>
          <p style="margin:0;font-size:0.9rem;color:var(--nox-text-secondary);line-height:1.6;">
            Conformément au RGPD, vous pouvez demander l'accès ou la suppression de vos données
            associées à votre identifiant Discord auprès de l'administration de votre serveur ou de
            l'équipe Nox Corp.
          </p>
        </section>

        <div style="display:flex;gap:0.75rem;flex-wrap:wrap;padding-top:0.5rem;border-top:1px solid var(--nox-border);">
          <a href="/" class="nox-btn">← Retour à l'accueil</a>
          <a href="/terms" class="nox-btn">Conditions d'Utilisation</a>
          <a href="/linked-roles" class="nox-btn nox-btn-sage">Rôles Liés Discord</a>
        </div>
      </article>
    </NoxShell>,
  );
}

export function renderTermsOfServicePage(params: {
  session?: DashboardSession;
  portalBaseUrl: string;
}): Response {
  return renderNoxPage(
    <NoxShell title="Conditions d'Utilisation" activeNav="home" session={params.session}>
      <article
        class="nox-card"
        style="max-width:860px;margin:0 auto;padding:2.25rem;display:flex;flex-direction:column;gap:1.25rem;"
      >
        <div>
          <span class="nox-badge nox-badge-amber" style="margin-bottom:0.75rem;">
            CONDITIONS GÉNÉRALES D'UTILISATION
          </span>
          <h1 style="margin:0;font-size:1.85rem;font-weight:700;">
            Conditions d'Utilisation — Sentinel (Nox Corp)
          </h1>
          <p
            class="nox-mono"
            style="margin:0.4rem 0 0;font-size:0.78rem;color:var(--nox-text-muted);"
          >
            Dernière mise à jour : 28 décembre 2026 · Portail : {params.portalBaseUrl}
          </p>
        </div>

        <section style="display:flex;flex-direction:column;gap:0.5rem;">
          <h2 style="margin:0;font-size:1.1rem;">1. Acceptation des conditions</h2>
          <p style="margin:0;font-size:0.9rem;color:var(--nox-text-secondary);line-height:1.6;">
            En invitant le bot <strong>Sentinel</strong>{" "}
            sur un serveur Discord ou en utilisant le portail{" "}
            <span class="nox-mono">{params.portalBaseUrl}</span>, vous acceptez les présentes
            Conditions d'Utilisation ainsi que les Conditions d'Utilisation et la Charte de la
            Communauté de Discord.
          </p>
        </section>

        <section style="display:flex;flex-direction:column;gap:0.5rem;">
          <h2 style="margin:0;font-size:1.1rem;">2. Usage autorisé</h2>
          <p style="margin:0;font-size:0.9rem;color:var(--nox-text-secondary);line-height:1.6;">
            Sentinel est destiné à la sécurisation communautaire (anti-raid, anti-spam, vérification
            OAuth, gestion de tickets, salons vocaux dynamiques, intégration de médias sociaux
            publics et sondages). Toute tentative de contournement des protections, d'abus d'API, de
            spam automatisé ou d'extraction de contenu privé est strictement interdite.
          </p>
        </section>

        <section style="display:flex;flex-direction:column;gap:0.5rem;">
          <h2 style="margin:0;font-size:1.1rem;">3. Responsabilité des administrateurs</h2>
          <p style="margin:0;font-size:0.9rem;color:var(--nox-text-secondary);line-height:1.6;">
            Les administrateurs de chaque serveur restent seuls responsables des règles de
            modération, des sanctions configurées et des contenus publiés via les commandes du bot
            sur leurs salons.
          </p>
        </section>

        <section style="display:flex;flex-direction:column;gap:0.5rem;">
          <h2 style="margin:0;font-size:1.1rem;">4. Disponibilité &amp; évolution du service</h2>
          <p style="margin:0;font-size:0.9rem;color:var(--nox-text-secondary);line-height:1.6;">
            Le service est fourni « en l'état » avec une architecture haute disponibilité. Nox Corp
            se réserve le droit de suspendre l'accès à un serveur ou à un utilisateur en cas d'abus
            avéré menaçant la stabilité de l'infrastructure.
          </p>
        </section>

        <div style="display:flex;gap:0.75rem;flex-wrap:wrap;padding-top:0.5rem;border-top:1px solid var(--nox-border);">
          <a href="/" class="nox-btn">← Retour à l'accueil</a>
          <a href="/privacy" class="nox-btn">Politique de Confidentialité</a>
          <a href="/linked-roles" class="nox-btn nox-btn-sage">Rôles Liés Discord</a>
        </div>
      </article>
    </NoxShell>,
  );
}

export function renderLinkedRolesPage(params: {
  session?: DashboardSession;
  portalBaseUrl: string;
  linkedUsername?: string;
  errorMessage?: string;
  oauthConfigured: boolean;
}): Response {
  return renderNoxPage(
    <NoxShell title="Vérification des Rôles Liés" activeNav="home" session={params.session}>
      <section
        class="nox-card"
        style="max-width:720px;margin:0 auto;padding:2.25rem;display:flex;flex-direction:column;gap:1.25rem;"
      >
        <div>
          <span class="nox-badge nox-badge-sage" style="margin-bottom:0.75rem;">
            DISCORD LINKED ROLES · ROLE CONNECTIONS
          </span>
          <h1 style="margin:0;font-size:1.75rem;font-weight:700;">
            Vérification des Rôles Liés Sentinel
          </h1>
          <p style="margin:0.5rem 0 0;font-size:0.92rem;color:var(--nox-text-secondary);line-height:1.6;">
            Reliez votre identité Discord à Sentinel pour synchroniser vos métadonnées de
            vérification (Linked Roles) et débloquer automatiquement les rôles associés sur les
            serveurs partenaires.
          </p>
        </div>

        {params.linkedUsername && (
          <div class="nox-card-elevated" style="border-color:var(--nox-accent-sage-border);">
            <span class="nox-badge nox-badge-sage" style="margin-bottom:0.5rem;">
              ✓ SYNCHRONISATION RÉUSSIE
            </span>
            <p style="margin:0;font-size:0.92rem;">
              Votre compte Discord <strong>{params.linkedUsername}</strong>{" "}
              a été vérifié et vos métadonnées de rôles liés ont été mises à jour. Vous pouvez
              retourner sur Discord.
            </p>
          </div>
        )}

        {params.errorMessage && (
          <div class="nox-card-elevated" style="border-color:var(--nox-accent-red-border);">
            <span class="nox-badge nox-badge-red" style="margin-bottom:0.5rem;">
              ERREUR DE VÉRIFICATION
            </span>
            <p style="margin:0;font-size:0.9rem;color:var(--nox-text-secondary);">
              {params.errorMessage}
            </p>
          </div>
        )}

        <div class="nox-card-elevated" style="display:flex;flex-direction:column;gap:0.65rem;">
          <div style="font-size:0.85rem;font-weight:600;">Protocole sécurisé</div>
          <div style="font-size:0.84rem;color:var(--nox-text-secondary);line-height:1.55;">
            Scopes demandés :{" "}
            <span class="nox-mono">identify role_connections.write</span>. Aucun mot de passe n'est
            transmis ; seul le statut de vérification est inscrit sur votre connexion de rôle
            Discord.
          </div>
        </div>

        <div style="display:flex;gap:0.75rem;flex-wrap:wrap;align-items:center;">
          {params.oauthConfigured
            ? (
              <a href="/linked-roles/start" class="nox-btn nox-btn-primary">
                🔗 Vérifier et lier mon compte Discord
              </a>
            )
            : (
              <span class="nox-badge nox-badge-amber">
                OAuth Discord non configuré sur cette instance
              </span>
            )}
          <a href="/" class="nox-btn">← Retour à l'accueil</a>
        </div>
      </section>
    </NoxShell>,
  );
}

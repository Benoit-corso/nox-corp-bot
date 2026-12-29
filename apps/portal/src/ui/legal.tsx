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
        style="max-width:880px;margin:0 auto;padding:2.25rem;display:flex;flex-direction:column;gap:1.35rem;"
      >
        <div>
          <span class="nox-badge nox-badge-sage" style="margin-bottom:0.75rem;">
            POLITIQUE DE CONFIDENTIALITÉ · RGPD
          </span>
          <h1 style="margin:0;font-size:1.85rem;font-weight:700;">
            Politique de confidentialité — Nox Connect / Sentinel
          </h1>
          <p
            class="nox-mono"
            style="margin:0.45rem 0 0;font-size:0.78rem;color:var(--nox-text-muted);"
          >
            Date d'entrée en vigueur : 2026-12-28 · Dernière mise à jour : 2026-12-28 · Service :
            {" "}
            {params.portalBaseUrl}
          </p>
        </div>

        <p style="margin:0;font-size:0.92rem;color:var(--nox-text-secondary);line-height:1.65;">
          Cet avis de confidentialité décrit comment <strong>Nox Connect</strong>{" "}
          (service opérant le bot Discord <strong>Sentinel</strong> et le portail web{" "}
          <span class="nox-mono">{params.portalBaseUrl}</span>, édités par{" "}
          <strong>Nox Corp</strong>, ci-après « nous ») traite les informations dans le cadre de
          notre service, dans le respect strict du principe de minimisation des données.
        </p>

        <section class="nox-card-elevated" style="display:flex;flex-direction:column;gap:0.75rem;">
          <h2 style="margin:0;font-size:1.05rem;">En bref</h2>
          <div class="nox-grid-2">
            <div>
              <div class="nox-label">Ce que nous collectons</div>
              <div style="font-size:0.88rem;color:var(--nox-text-primary);">
                Compte / contact (e-mail, identifiant Discord), configuration serveur, empreintes
                OAuth irréversibles
              </div>
            </div>
            <div>
              <div class="nox-label">Pourquoi</div>
              <div style="font-size:0.88rem;color:var(--nox-text-secondary);">
                Fonctionnement et sécurité du service, gestion de votre compte, messages qui vous
                sont adressés
              </div>
            </div>
            <div>
              <div class="nox-label">Services tiers recevant des données</div>
              <div style="font-size:0.88rem;color:var(--nox-text-secondary);">
                Aucun courtier ni annonceur (hébergement technique strictement privé)
              </div>
            </div>
            <div>
              <div class="nox-label">Publicité / Revente</div>
              <div style="font-size:0.88rem;color:var(--nox-accent-sage);font-weight:600;">
                Non — aucune publicité ni monétisation de données
              </div>
            </div>
          </div>
        </section>

        <section style="display:flex;flex-direction:column;gap:0.55rem;">
          <h2 style="margin:0;font-size:1.1rem;">1. Ce que nous collectons et pourquoi</h2>
          <p style="margin:0;font-size:0.9rem;color:var(--nox-text-secondary);line-height:1.6;">
            Selon la façon dont vous utilisez notre service (console web, bot Discord ou portail de
            vérification), nous collectons uniquement :
          </p>
          <ul style="margin:0;padding-left:1.25rem;font-size:0.9rem;color:var(--nox-text-secondary);line-height:1.65;">
            <li>
              <strong>Compte / contact</strong>{" "}
              : adresse e-mail (lorsque fournie pour le contact ou le support) et identifiant
              technique Discord (<span class="nox-mono">user_id</span>, nom d'utilisateur).
            </li>
            <li>
              <strong>Configuration de serveur</strong>{" "}
              : identifiants Discord du serveur, des salons, des catégories et des rôles paramétrés
              par les administrateurs (modération, tickets, salons vocaux dynamiques, sondages).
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
              : compteurs temporaires en mémoire vive (Redis) pour détecter les rafales de spam ou
              les vagues de raids.
            </li>
            <li>
              <strong>Sondages distribués</strong>{" "}
              : identifiant de vote unique par serveur et par utilisateur pour garantir un vote
              unique par compte.
            </li>
          </ul>
        </section>

        <section style="display:flex;flex-direction:column;gap:0.55rem;">
          <h2 style="margin:0;font-size:1.1rem;">2. Comment nous utilisons les informations</h2>
          <ul style="margin:0;padding-left:1.25rem;font-size:0.9rem;color:var(--nox-text-secondary);line-height:1.65;">
            <li>
              Faire fonctionner, maintenir et sécuriser notre service, et prévenir la fraude, le
              multicompte et les abus.
            </li>
            <li>Créer et gérer votre compte, vos sessions console et vos rôles liés Discord.</li>
            <li>
              Vous envoyer des messages concernant votre compte et notre service et, si vous
              l'acceptez, des nouvelles dont vous pouvez vous désabonner à tout moment.
            </li>
          </ul>
        </section>

        <section style="display:flex;flex-direction:column;gap:0.55rem;">
          <h2 style="margin:0;font-size:1.1rem;">3. Services tiers &amp; Hébergement</h2>
          <p style="margin:0;font-size:0.9rem;color:var(--nox-text-secondary);line-height:1.6;">
            Nous pouvons faire appel à des prestataires de services tiers de confiance pour nous
            aider à exploiter le service, par exemple pour l'hébergement ou le suivi technique des
            erreurs. Ces prestataires ne traitent les données que pour fournir le service en notre
            nom et dans le cadre de garanties appropriées. Nos bases de données PostgreSQL et notre
            bus Redis sont strictement privés, isolés sans exposition publique et chiffrés en
            transit (TLS).
          </p>
        </section>

        <section style="display:flex;flex-direction:column;gap:0.55rem;">
          <h2 style="margin:0;font-size:1.1rem;">4. Conservation des données &amp; Purge</h2>
          <p style="margin:0;font-size:0.9rem;color:var(--nox-text-secondary);line-height:1.6;">
            Nous conservons les informations uniquement pendant la durée nécessaire pour atteindre
            les objectifs décrits dans cette politique, sauf si une période de conservation plus
            longue est requise ou autorisée par la loi :
          </p>
          <ul style="margin:0;padding-left:1.25rem;font-size:0.9rem;color:var(--nox-text-secondary);line-height:1.65;">
            <li>
              <strong>Compte / contact</strong>{" "}
              : tant que votre compte existe. Lorsque vous demandez sa suppression, nous supprimons
              ou anonymisons ces données, sauf obligation légale contraire.
            </li>
            <li>
              <strong>Serveurs Discord</strong>{" "}
              : lorsque Sentinel est retiré d'un serveur, l'ensemble de sa configuration, de ses
              règles, de ses tickets, de ses empreintes de vérification et de ses caches Redis
              associés sont immédiatement purgés.
            </li>
            <li>
              <strong>Sessions &amp; états éphémères</strong>{" "}
              : expiration automatique (600 secondes pour les états OAuth/PKCE, 24 heures pour les
              sessions console).
            </li>
          </ul>
        </section>

        <section style="display:flex;flex-direction:column;gap:0.65rem;">
          <h2 style="margin:0;font-size:1.1rem;">
            5. Vos droits &amp; Informations complémentaires UE/EEE/UK (RGPD Art. 6(1))
          </h2>
          <p style="margin:0;font-size:0.9rem;color:var(--nox-text-secondary);line-height:1.6;">
            Selon votre lieu de résidence (notamment dans l'Espace économique européen, au
            Royaume-Uni ou en Californie), vous disposez du droit d'accéder à vos données
            personnelles, de les rectifier, de les effacer, d'en limiter le traitement, de vous y
            opposer et d'obtenir une copie dans un format portable. Vous pouvez également retirer
            votre consentement à tout moment ou introduire une réclamation auprès de votre autorité
            de protection des données (par exemple la CNIL en France).
          </p>

          <div class="nox-card-elevated" style="overflow-x:auto;">
            <table style="width:100%;border-collapse:collapse;font-size:0.85rem;text-align:left;">
              <thead>
                <tr style="border-bottom:1px solid var(--nox-border-strong);color:var(--nox-text-primary);">
                  <th style="padding:0.5rem 0.65rem;">Finalité</th>
                  <th style="padding:0.5rem 0.65rem;">Base juridique (RGPD Art. 6(1))</th>
                </tr>
              </thead>
              <tbody style="color:var(--nox-text-secondary);">
                <tr style="border-bottom:1px solid var(--nox-border);">
                  <td style="padding:0.55rem 0.65rem;">Fonctionnement et sécurité du service</td>
                  <td style="padding:0.55rem 0.65rem;">
                    Intérêt légitime (f) : faire fonctionner, maintenir et sécuriser le service
                  </td>
                </tr>
                <tr style="border-bottom:1px solid var(--nox-border);">
                  <td style="padding:0.55rem 0.65rem;">Votre compte &amp; liaison de rôles</td>
                  <td style="padding:0.55rem 0.65rem;">Contrat (b)</td>
                </tr>
                <tr>
                  <td style="padding:0.55rem 0.65rem;">Messages qui vous sont adressés</td>
                  <td style="padding:0.55rem 0.65rem;">
                    Contrat (b) pour les messages de service ; consentement (a) pour les nouvelles
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section style="display:flex;flex-direction:column;gap:0.5rem;">
          <h2 style="margin:0;font-size:1.1rem;">6. Contact</h2>
          <p style="margin:0;font-size:0.9rem;color:var(--nox-text-secondary);line-height:1.6;">
            Si vous avez des questions concernant cette politique, vos droits RGPD ou la manière
            dont nous traitons vos informations, vous pouvez nous contacter à l'adresse{" "}
            <a
              href="mailto:discord@nox-corp.net"
              class="nox-mono"
              style="color:var(--nox-accent-amber);text-decoration:underline;"
            >
              discord@nox-corp.net
            </a>.
          </p>
        </section>

        <div style="display:flex;gap:0.75rem;flex-wrap:wrap;padding-top:0.5rem;border-top:1px solid var(--nox-border);">
          <a href="/" class="nox-btn">← Retour à l'accueil</a>
          <a href="/terms-of-service.html" class="nox-btn">Conditions d'Utilisation</a>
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
        style="max-width:880px;margin:0 auto;padding:2.25rem;display:flex;flex-direction:column;gap:1.35rem;"
      >
        <div>
          <span class="nox-badge nox-badge-amber" style="margin-bottom:0.75rem;">
            CONDITIONS GÉNÉRALES D'UTILISATION
          </span>
          <h1 style="margin:0;font-size:1.85rem;font-weight:700;">
            Conditions d'Utilisation — Nox Connect / Sentinel
          </h1>
          <p
            class="nox-mono"
            style="margin:0.45rem 0 0;font-size:0.78rem;color:var(--nox-text-muted);"
          >
            Date d'entrée en vigueur : 2026-12-28 · Dernière mise à jour : 2026-12-28 · Portail :
            {" "}
            {params.portalBaseUrl}
          </p>
        </div>

        <section style="display:flex;flex-direction:column;gap:0.5rem;">
          <h2 style="margin:0;font-size:1.1rem;">1. Objet &amp; Acceptation des conditions</h2>
          <p style="margin:0;font-size:0.9rem;color:var(--nox-text-secondary);line-height:1.6;">
            Les présentes Conditions Générales d'Utilisation régissent l'accès et l'utilisation du
            bot Discord <strong>Sentinel</strong> ainsi que de l'interface web{" "}
            <strong>Nox Connect</strong>{" "}
            (<span class="nox-mono">{params.portalBaseUrl}</span>), édités par le collectif{" "}
            <strong>Nox Corp</strong>. En invitant le bot sur un serveur Discord ou en utilisant le
            portail, vous acceptez sans réserve ces conditions ainsi que les Conditions
            d'Utilisation et la Charte de la Communauté de Discord.
          </p>
        </section>

        <section style="display:flex;flex-direction:column;gap:0.5rem;">
          <h2 style="margin:0;font-size:1.1rem;">2. Description du service</h2>
          <p style="margin:0;font-size:0.9rem;color:var(--nox-text-secondary);line-height:1.6;">
            Sentinel fournit aux communautés Discord des outils de sécurisation et d'administration
            : filtrage anti-raid, vérification externe OAuth &amp; Discord Linked Roles, moteur de
            règles anti-spam chaînables, intégration autonome de liens sociaux publics, gestion de
            tickets en fils privés, salons vocaux dynamiques, publication de news/RSS et sondages
            distribués.
          </p>
        </section>

        <section style="display:flex;flex-direction:column;gap:0.5rem;">
          <h2 style="margin:0;font-size:1.1rem;">
            3. Usage autorisé &amp; Comportements interdits
          </h2>
          <p style="margin:0;font-size:0.9rem;color:var(--nox-text-secondary);line-height:1.6;">
            L'utilisation du service est strictement réservée à des fins légitimes de modération et
            d'animation communautaire. Il est notamment interdit :
          </p>
          <ul style="margin:0;padding-left:1.25rem;font-size:0.9rem;color:var(--nox-text-secondary);line-height:1.65;">
            <li>
              De tenter de contourner les mécanismes anti-raid, anti-multicompte ou les contrôles
              d'accès du portail.
            </li>
            <li>
              D'automatiser des requêtes abusives, de saturer l'infrastructure ou d'extraire des
              contenus privés sans autorisation.
            </li>
            <li>
              D'utiliser le service pour diffuser des contenus illicites, diffamatoires, haineux ou
              contraires aux règles de Discord.
            </li>
          </ul>
        </section>

        <section style="display:flex;flex-direction:column;gap:0.5rem;">
          <h2 style="margin:0;font-size:1.1rem;">4. Responsabilité des administrateurs</h2>
          <p style="margin:0;font-size:0.9rem;color:var(--nox-text-secondary);line-height:1.6;">
            Les propriétaires et administrateurs de chaque serveur Discord sont seuls responsables
            des paramètres de modération, des sanctions configurées, des rôles attribués et des
            contenus publiés via les commandes ou webhooks sur leurs salons.
          </p>
        </section>

        <section style="display:flex;flex-direction:column;gap:0.5rem;">
          <h2 style="margin:0;font-size:1.1rem;">5. Données personnelles</h2>
          <p style="margin:0;font-size:0.9rem;color:var(--nox-text-secondary);line-height:1.6;">
            Le traitement de vos données personnelles est détaillé dans notre{" "}
            <a
              href="/privacy-policy.html"
              style="color:var(--nox-accent-amber);text-decoration:underline;"
            >
              Politique de confidentialité
            </a>
            . Le retrait du bot d'un serveur entraîne la suppression immédiate des configurations et
            données associées.
          </p>
        </section>

        <section style="display:flex;flex-direction:column;gap:0.5rem;">
          <h2 style="margin:0;font-size:1.1rem;">6. Propriété intellectuelle</h2>
          <p style="margin:0;font-size:0.9rem;color:var(--nox-text-secondary);line-height:1.6;">
            La marque{" "}
            <strong>Nox Corp</strong>, l'identité visuelle, le code source et les interfaces de
            Sentinel / Nox Connect demeurent la propriété exclusive de leurs auteurs respectifs. Les
            contenus publiés par les utilisateurs restent leur propriété.
          </p>
        </section>

        <section style="display:flex;flex-direction:column;gap:0.5rem;">
          <h2 style="margin:0;font-size:1.1rem;">
            7. Disponibilité, limitation de responsabilité &amp; Suspension
          </h2>
          <p style="margin:0;font-size:0.9rem;color:var(--nox-text-secondary);line-height:1.6;">
            Le service est fourni « en l'état » selon une obligation de moyens. Nox Corp ne peut
            être tenu responsable des interruptions dues à Discord, aux plateformes tierces ou à des
            opérations de maintenance. Nox Corp se réserve le droit de suspendre ou révoquer l'accès
            d'un serveur ou d'un utilisateur en cas de violation des présentes conditions.
          </p>
        </section>

        <section style="display:flex;flex-direction:column;gap:0.5rem;">
          <h2 style="margin:0;font-size:1.1rem;">8. Modifications &amp; Contact</h2>
          <p style="margin:0;font-size:0.9rem;color:var(--nox-text-secondary);line-height:1.6;">
            Nous pouvons mettre à jour ces Conditions d'Utilisation à tout moment ; la date de mise
            à jour affichée en haut de page fait foi. Pour toute question ou signalement,
            contactez-nous à{" "}
            <a
              href="mailto:discord@nox-corp.net"
              class="nox-mono"
              style="color:var(--nox-accent-amber);text-decoration:underline;"
            >
              discord@nox-corp.net
            </a>.
          </p>
        </section>

        <div style="display:flex;gap:0.75rem;flex-wrap:wrap;padding-top:0.5rem;border-top:1px solid var(--nox-border);">
          <a href="/" class="nox-btn">← Retour à l'accueil</a>
          <a href="/privacy-policy.html" class="nox-btn">Politique de Confidentialité</a>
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
              <span class="material-symbols-outlined ms ms-sm">check_circle</span>{" "}
              SYNCHRONISATION RÉUSSIE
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
                <span class="material-symbols-outlined ms">link</span>{" "}
                Vérifier et lier mon compte Discord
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

export function renderDataDeletionPage(params: {
  session?: DashboardSession;
  portalBaseUrl: string;
  confirmationCode?: string;
}): Response {
  return renderNoxPage(
    <NoxShell title="Suppression des Données" activeNav="home" session={params.session}>
      <article
        class="nox-card"
        style="max-width:880px;margin:0 auto;padding:2.25rem;display:flex;flex-direction:column;gap:1.35rem;"
      >
        <div>
          <span class="nox-badge nox-badge-sage" style="margin-bottom:0.75rem;">
            SUPPRESSION DES DONNÉES UTILISATEUR · META / RGPD
          </span>
          <h1 style="margin:0;font-size:1.85rem;font-weight:700;">
            Suppression des données utilisateur — Nox Connect / Sentinel
          </h1>
          <p
            class="nox-mono"
            style="margin:0.45rem 0 0;font-size:0.78rem;color:var(--nox-text-muted);"
          >
            Service : {params.portalBaseUrl} · Conforme RGPD (Art. 17) &amp; Meta Platform Terms
          </p>
        </div>

        {params.confirmationCode && (
          <div
            class="nox-card-elevated"
            style="border-color:var(--nox-accent-sage-border);display:flex;flex-direction:column;gap:0.45rem;"
          >
            <div style="display:flex;align-items:center;gap:0.5rem;">
              <span class="material-symbols-outlined ms" style="color:var(--nox-accent-sage);">
                check_circle
              </span>
              <strong style="font-size:0.95rem;color:var(--nox-accent-sage);">
                Demande de suppression enregistrée
              </strong>
            </div>
            <p style="margin:0;font-size:0.88rem;color:var(--nox-text-secondary);line-height:1.55;">
              Code de confirmation :{" "}
              <code class="nox-mono" style="color:var(--nox-text-primary);">
                {params.confirmationCode}
              </code>
              . Aucun jeton d'accès OAuth tiers n'est conservé par Sentinel ; toute empreinte
              associée à cette demande est purgée.
            </p>
          </div>
        )}

        <section style="display:flex;flex-direction:column;gap:0.55rem;">
          <h2 style="margin:0;font-size:1.1rem;">1. Données traitées via OAuth (Meta, X, etc.)</h2>
          <p style="margin:0;font-size:0.9rem;color:var(--nox-text-secondary);line-height:1.6;">
            Lorsqu'un utilisateur s'authentifie via un fournisseur OAuth externe sur{" "}
            <span class="nox-mono">{params.portalBaseUrl}</span>, aucun jeton d'accès, mot de passe
            ou donnée personnelle de profil n'est stocké en base de données. Seule une empreinte
            cryptographique irréversible (<span class="nox-mono">HMAC-SHA256</span>) est utilisée
            pour la protection anti-multicompte.
          </p>
        </section>

        <section style="display:flex;flex-direction:column;gap:0.55rem;">
          <h2 style="margin:0;font-size:1.1rem;">2. Comment demander la suppression</h2>
          <ul style="margin:0;padding-left:1.25rem;font-size:0.9rem;color:var(--nox-text-secondary);line-height:1.65;">
            <li>
              <strong>Via Meta (Facebook / Instagram)</strong> : accédez à vos{" "}
              <em>Paramètres et confidentialité → Applications et sites web</em>, sélectionnez{" "}
              <strong>Nox Connect / Sentinel</strong> puis cliquez sur{" "}
              <strong>Supprimer</strong>. Meta transmet automatiquement une requête signée à notre
              endpoint <span class="nox-mono">/api/meta/data-deletion</span>.
            </li>
            <li>
              <strong>Par départ ou suppression sur Discord</strong>{" "}
              : lorsqu'un serveur retire le bot Sentinel, l'ensemble de sa configuration, de ses
              tickets et de ses journaux est immédiatement purgé.
            </li>
            <li>
              <strong>Demande directe</strong>{" "}
              : vous pouvez également demander la suppression complète de vos identifiants
              techniques en indiquant votre identifiant Discord aux administrateurs via{" "}
              <a href="/privacy-policy.html" style="color:var(--nox-accent-amber);">
                la politique de confidentialité
              </a>
              .
            </li>
          </ul>
        </section>

        <div style="display:flex;gap:0.75rem;flex-wrap:wrap;padding-top:0.5rem;">
          <a href="/privacy-policy.html" class="nox-btn">Politique de Confidentialité</a>
          <a href="/terms-of-service.html" class="nox-btn">Conditions d'Utilisation</a>
          <a href="/" class="nox-btn nox-btn-primary">← Retour à l'accueil</a>
        </div>
      </article>
    </NoxShell>,
  );
}

import type { OAuthProvider, VoterDemographicProfile } from "@sentinel/shared";
import { renderHtmlPage } from "./layout.tsx";

export interface VerifyHubBanner {
  tone: "success" | "info" | "danger";
  title: string;
  message: string;
}

export interface RenderVerifyHubParams {
  token: string;
  providers: OAuthProvider[];
  requiredProviderIds: string[];
  linkedProviderIds: string[];
  demographicProfile?: VoterDemographicProfile;
  banner?: VerifyHubBanner;
  status?: number;
}

function genderLabel(g: VoterDemographicProfile["gender"]): string {
  switch (g) {
    case "male":
      return "Homme";
    case "female":
      return "Femme";
    case "non_binary":
      return "Non-binaire";
    default:
      return "Autre";
  }
}

export function renderVerifyHubPage(params: RenderVerifyHubParams): Response {
  const {
    token,
    providers,
    requiredProviderIds,
    linkedProviderIds,
    demographicProfile,
    banner,
    status = 200,
  } = params;

  const requiredSet = new Set(requiredProviderIds);
  const linkedSet = new Set(linkedProviderIds);

  const sortedProviders = [...providers].sort((a, b) => {
    const aReq = requiredSet.has(a.id) ? 0 : 1;
    const bReq = requiredSet.has(b.id) ? 0 : 1;
    if (aReq !== bReq) return aReq - bReq;
    return a.displayName.localeCompare(b.displayName);
  });

  const requiredProviders = sortedProviders.filter((p) => requiredSet.has(p.id));
  const statusTone = banner?.tone === "success"
    ? "success"
    : banner?.tone === "danger"
    ? "danger"
    : "neutral";

  const genderSelectValue = demographicProfile
    ? (demographicProfile.gender === "male"
      ? "H"
      : demographicProfile.gender === "female"
      ? "F"
      : demographicProfile.gender === "non_binary"
      ? "NB"
      : "Autre")
    : "";

  return renderHtmlPage(
    {
      title: "Vérification de votre compte",
      badgeText: linkedSet.size > 0 ? "Compte vérifié" : "Sentinel Gatekeeper",
      statusTone,
      children: (
        <div style="display:flex;flex-direction:column;gap:1.15rem;">
          {banner && (
            <div
              style={`padding:0.75rem 0.9rem;border-radius:var(--nox-radius);border:1px solid ${
                banner.tone === "success"
                  ? "var(--nox-accent-sage-border)"
                  : banner.tone === "danger"
                  ? "var(--nox-accent-red-border)"
                  : "var(--nox-border-strong)"
              };background:${
                banner.tone === "success"
                  ? "rgba(47, 184, 154, 0.08)"
                  : banner.tone === "danger"
                  ? "rgba(239, 68, 68, 0.08)"
                  : "rgba(234, 179, 8, 0.08)"
              };`}
            >
              <div style="font-weight:700;font-size:0.88rem;margin-bottom:0.2rem;">
                {banner.title}
              </div>
              <div style="font-size:0.8rem;color:var(--nox-text-secondary);">
                {banner.message}
              </div>
            </div>
          )}

          {/* Section 1 : Fournisseurs OAuth */}
          <section style="display:flex;flex-direction:column;gap:0.6rem;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:0.5rem;">
              <h2 style="margin:0;font-size:0.95rem;display:flex;align-items:center;gap:0.4rem;">
                <span
                  class="material-symbols-outlined"
                  style="font-size:18px;color:var(--nox-gold);"
                >
                  shield
                </span>
                Comptes OAuth disponibles
              </h2>
              <span class="nox-mono" style="font-size:0.72rem;color:var(--nox-text-muted);">
                {linkedSet.size}/{sortedProviders.length} lié(s)
              </span>
            </div>

            <p style="margin:0;font-size:0.8rem;color:var(--nox-text-secondary);line-height:1.45;">
              {requiredProviders.length > 0
                ? (
                  <>
                    Pour valider votre accès au serveur, la connexion à{" "}
                    <strong>
                      {requiredProviders.map((p) => p.displayName).join(", ")}
                    </strong>{" "}
                    est{" "}
                    <span class="nox-badge nox-badge-amber">Obligatoire</span>. Les autres
                    fournisseurs sont facultatifs et renforcent votre profil.
                  </>
                )
                : (
                  <>
                    Connectez au moins un fournisseur ci-dessous pour débloquer l'accès au serveur.
                    Vous pouvez également lier des comptes supplémentaires.
                  </>
                )}
            </p>

            <div style="display:flex;flex-direction:column;gap:0.5rem;">
              {sortedProviders.length === 0
                ? (
                  <p style="margin:0;font-size:0.82rem;color:var(--nox-gold);">
                    Aucun fournisseur OAuth n'est actuellement configuré sur ce portail. Contactez
                    un administrateur.
                  </p>
                )
                : sortedProviders.map((provider) => {
                  const isRequired = requiredSet.has(provider.id);
                  const isLinked = linkedSet.has(provider.id);
                  return (
                    <div
                      key={provider.id}
                      style="display:flex;align-items:center;justify-content:space-between;gap:0.65rem;padding:0.65rem 0.75rem;border:1px solid var(--nox-border);border-radius:var(--nox-radius);background:var(--nox-surface-2);"
                    >
                      <div style="display:flex;flex-direction:column;gap:0.2rem;min-width:0;">
                        <div style="display:flex;align-items:center;gap:0.4rem;flex-wrap:wrap;">
                          <strong style="font-size:0.86rem;">{provider.displayName}</strong>
                          <span
                            class={isRequired ? "nox-badge nox-badge-amber" : "nox-badge"}
                            style="font-size:0.66rem;"
                          >
                            {isRequired ? "Obligatoire" : "Facultatif"}
                          </span>
                          {isLinked && (
                            <span
                              class="nox-badge nox-badge-sage"
                              style="font-size:0.66rem;display:inline-flex;align-items:center;gap:0.2rem;"
                            >
                              <span class="material-symbols-outlined" style="font-size:12px;">
                                check_circle
                              </span>
                              Lié
                            </span>
                          )}
                        </div>
                      </div>
                      {isLinked
                        ? (
                          <span
                            class="nox-mono"
                            style="font-size:0.74rem;color:var(--nox-accent-sage);"
                          >
                            Vérifié
                          </span>
                        )
                        : (
                          <a
                            href={`/oauth/${provider.id}/start?token=${encodeURIComponent(token)}`}
                            class={isRequired ? "nox-btn nox-btn-primary" : "nox-btn"}
                            style="padding:0.38rem 0.7rem;font-size:0.78rem;white-space:nowrap;display:inline-flex;align-items:center;gap:0.3rem;text-decoration:none;"
                          >
                            <span class="material-symbols-outlined" style="font-size:15px;">
                              link
                            </span>
                            Connecter
                          </a>
                        )}
                    </div>
                  );
                })}
            </div>
          </section>

          <hr style="border:none;border-top:1px solid var(--nox-border);margin:0;" />

          {/* Section 2 : Profil démographique anonyme pour les sondages */}
          <section style="display:flex;flex-direction:column;gap:0.65rem;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:0.5rem;">
              <h2 style="margin:0;font-size:0.95rem;display:flex;align-items:center;gap:0.4rem;">
                <span
                  class="material-symbols-outlined"
                  style="font-size:18px;color:var(--nox-gold);"
                >
                  how_to_vote
                </span>
                Profil démographique (Sondages)
              </h2>
              {demographicProfile
                ? (
                  <span
                    class="nox-badge nox-badge-sage"
                    style="font-size:0.68rem;display:inline-flex;align-items:center;gap:0.2rem;"
                  >
                    <span class="material-symbols-outlined" style="font-size:12px;">
                      check_circle
                    </span>
                    Enregistré
                  </span>
                )
                : (
                  <span class="nox-badge nox-badge-amber" style="font-size:0.68rem;">
                    Requis pour voter
                  </span>
                )}
            </div>

            {!demographicProfile
              ? (
                <div style="padding:0.65rem 0.75rem;border-radius:var(--nox-radius);border:1px solid var(--nox-border-strong);background:rgba(234, 179, 8, 0.08);font-size:0.79rem;color:var(--nox-text-secondary);display:flex;align-items:flex-start;gap:0.45rem;">
                  <span
                    class="material-symbols-outlined"
                    style="font-size:17px;color:var(--nox-gold);flex-shrink:0;margin-top:1px;"
                  >
                    info
                  </span>
                  <span>
                    <strong>Rappel :</strong>{" "}
                    pour participer aux sondages sur Discord et sur le portail public, veuillez
                    renseigner vos informations démographiques anonymes ci-dessous.
                  </span>
                </div>
              )
              : (
                <div style="padding:0.6rem 0.75rem;border-radius:var(--nox-radius);border:1px solid var(--nox-accent-sage-border);background:rgba(47, 184, 154, 0.08);font-size:0.78rem;color:var(--nox-text-secondary);">
                  <strong>Profil démographique enregistré :</strong>{" "}
                  {genderLabel(demographicProfile.gender)} · Tranche {demographicProfile.ageBucket}
                  {" "}
                  ans · Nationalité{" "}
                  <span class="nox-mono">{demographicProfile.nationality}</span>. Vous pouvez le
                  mettre à jour ci-dessous si besoin.
                </div>
              )}

            <form
              method="POST"
              action="/verify/demographics"
              style="display:flex;flex-direction:column;gap:0.65rem;"
            >
              <input type="hidden" name="token" value={token} />
              <div class="nox-grid-2" style="gap:0.6rem;">
                <div>
                  <label class="nox-label" style="font-size:0.76rem;">Genre</label>
                  <select name="gender" class="nox-input" required>
                    <option value="">Sélectionner...</option>
                    <option value="H" selected={genderSelectValue === "H"}>Homme</option>
                    <option value="F" selected={genderSelectValue === "F"}>Femme</option>
                    <option value="NB" selected={genderSelectValue === "NB"}>Non-binaire</option>
                    <option value="Autre" selected={genderSelectValue === "Autre"}>Autre</option>
                  </select>
                </div>
                <div>
                  <label class="nox-label" style="font-size:0.76rem;">Date de naissance</label>
                  <input
                    type="date"
                    name="birth_date"
                    class="nox-input"
                    value={demographicProfile?.birthDateIso ?? ""}
                    required
                  />
                </div>
              </div>
              <div>
                <label class="nox-label" style="font-size:0.76rem;">
                  Nationalité (code ISO ou pays)
                </label>
                <input
                  type="text"
                  name="nationality"
                  class="nox-input"
                  placeholder="Ex : FR, BE, CH, CA"
                  value={demographicProfile?.nationality ?? ""}
                  required
                />
              </div>
              <button
                type="submit"
                class="nox-btn nox-btn-primary"
                style="width:100%;justify-content:center;font-size:0.82rem;padding:0.55rem 0.9rem;"
              >
                {demographicProfile
                  ? "Mettre à jour mon profil démographique"
                  : "Enregistrer mon profil démographique"}
              </button>
            </form>
          </section>
        </div>
      ),
    },
    status,
  );
}

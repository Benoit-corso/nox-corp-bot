import type { DashboardSession, DistributedPollWithResults } from "@sentinel/shared";
import { NoxShell, renderNoxPage } from "./shell.tsx";

function PollCard(props: {
  poll: DistributedPollWithResults;
  session?: DashboardSession;
  isOwner: boolean;
  detailed?: boolean;
}) {
  const { poll, session, isOwner } = props;
  const isActive = poll.status === "active";
  const isPending = poll.status === "pending_approval";

  const statusBadge = isActive
    ? <span class="nox-badge nox-badge-sage">LIVE</span>
    : isPending
    ? (
      <span class="nox-badge nox-badge-amber">
        <span class="material-symbols-outlined ms ms-sm">schedule</span> Validation Dev
      </span>
    )
    : (
      <span class="nox-badge">
        <span class="material-symbols-outlined ms ms-sm">lock</span> Clôturé
      </span>
    );

  return (
    <article
      class="nox-card"
      data-poll-card-id={poll.id}
      style="display:flex;flex-direction:column;gap:1rem;"
    >
      <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:1rem;flex-wrap:wrap;">
        <div style="space-y:0.25rem;">
          <div style="display:flex;align-items:center;gap:0.6rem;flex-wrap:wrap;margin-bottom:0.4rem;">
            {statusBadge}
            <span
              class="nox-mono"
              data-poll-meta={poll.id}
              style="font-size:0.75rem;color:var(--nox-text-muted);"
            >
              {poll.totalVotes} vote(s) · {poll.guildCount} communauté(s)
            </span>
          </div>
          <h2 style="margin:0;font-size:1.25rem;font-weight:700;">
            <a href={`/polls/${poll.slug}`} style="hover:underline;">{poll.title}</a>
          </h2>
          {poll.description && (
            <p
              class="nox-serif"
              style="margin:0.4rem 0 0;color:var(--nox-text-secondary);font-size:0.95rem;"
            >
              {poll.description}
            </p>
          )}
        </div>
        <span class="nox-mono" style="font-size:0.75rem;color:var(--nox-text-muted);">
          par {poll.createdByUsername}
        </span>
      </div>

      <div style="display:flex;flex-direction:column;gap:0.75rem;">
        {poll.options.map((opt, idx) => {
          const cnt = poll.counts[idx] ?? 0;
          const pct = poll.totalVotes > 0 ? Math.round((cnt / poll.totalVotes) * 100) : 0;
          return (
            <div
              key={idx}
              data-poll-opt-index={String(idx)}
              style="display:flex;flex-direction:column;gap:0.35rem;"
            >
              <div style="display:flex;align-items:center;justify-content:space-between;gap:0.75rem;font-size:0.875rem;">
                <span style="font-weight:600;">{opt}</span>
                <div style="display:flex;align-items:center;gap:0.6rem;">
                  <span
                    class="nox-mono poll-opt-stats"
                    style="font-size:0.78rem;color:var(--nox-text-secondary);"
                  >
                    {pct}% ({cnt})
                  </span>
                  {isActive && session && (
                    <button
                      type="button"
                      class="nox-btn nox-btn-sage poll-vote-btn"
                      data-poll-id={poll.id}
                      data-option-index={String(idx)}
                      style="padding:0.25rem 0.65rem;font-size:0.75rem;"
                    >
                      Voter
                    </button>
                  )}
                </div>
              </div>
              <div class="nox-poll-bar-track">
                <div class="nox-poll-bar-fill" style={`width:${pct}%;`}></div>
              </div>
            </div>
          );
        })}
      </div>

      <div style="display:flex;align-items:center;justify-content:space-between;gap:0.75rem;flex-wrap:wrap;padding-top:0.5rem;border-top:1px solid var(--nox-border);">
        <div style="font-size:0.78rem;color:var(--nox-text-muted);display:flex;align-items:center;gap:0.75rem;flex-wrap:wrap;">
          {isActive && !session && (
            <a
              href={`/auth/discord/login?next=${encodeURIComponent(`/polls/${poll.slug}`)}`}
              style="color:var(--nox-accent-amber);"
            >
              Connectez-vous via Discord pour voter en ligne →
            </a>
          )}
          {isActive && session && (
            <span>1 compte Discord = 1 vote unique · Profil anonyme requis.</span>
          )}
          <a
            href={`/api/polls/${poll.slug}/dataset`}
            class="nox-mono"
            style="color:var(--nox-accent-sage);font-size:0.74rem;"
          >
            Dataset JSON anonyme →
          </a>
        </div>

        {isOwner && (
          <div style="display:flex;align-items:center;gap:0.5rem;">
            {isPending && (
              <button
                type="button"
                class="nox-btn nox-btn-primary poll-approve-btn"
                data-poll-id={poll.id}
                style="padding:0.35rem 0.8rem;font-size:0.78rem;"
              >
                <span class="material-symbols-outlined ms ms-sm">check</span> Valider &amp; Diffuser
              </button>
            )}
            {isActive && (
              <button
                type="button"
                class="nox-btn nox-btn-danger poll-close-btn"
                data-poll-id={poll.id}
                style="padding:0.35rem 0.8rem;font-size:0.78rem;"
              >
                Clôturer
              </button>
            )}
          </div>
        )}
      </div>

      {poll.totalVotes > 0 && poll.demographics && (
        <div class="nox-grid-3" style="padding-top:0.5rem;border-top:1px solid var(--nox-border);">
          <div class="nox-card-elevated" style="padding:0.65rem 0.8rem;">
            <div class="nox-label" style="margin-bottom:0.3rem;">Genre (anonyme)</div>
            <div class="nox-mono" style="font-size:0.74rem;color:var(--nox-text-secondary);">
              {Object.entries(poll.demographics.byGender)
                .sort((a, b) =>
                  b[1] - a[1]
                )
                .map(([k, v]) => `${k}: ${v}`)
                .join(" · ") || "—"}
            </div>
          </div>
          <div class="nox-card-elevated" style="padding:0.65rem 0.8rem;">
            <div class="nox-label" style="margin-bottom:0.3rem;">Tranches d'âge</div>
            <div class="nox-mono" style="font-size:0.74rem;color:var(--nox-text-secondary);">
              {Object.entries(poll.demographics.byAgeBucket)
                .sort((a, b) => b[1] - a[1])
                .map(([k, v]) => `${k}: ${v}`)
                .join(" · ") || "—"}
            </div>
          </div>
          <div class="nox-card-elevated" style="padding:0.65rem 0.8rem;">
            <div class="nox-label" style="margin-bottom:0.3rem;">Nationalités</div>
            <div class="nox-mono" style="font-size:0.74rem;color:var(--nox-text-secondary);">
              {Object.entries(poll.demographics.byNationality)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 5)
                .map(([k, v]) => `${k}: ${v}`)
                .join(" · ") || "—"}
            </div>
          </div>
        </div>
      )}
    </article>
  );
}

export function renderPollsPage(params: {
  polls: DistributedPollWithResults[];
  pendingPolls: DistributedPollWithResults[];
  session?: DashboardSession;
  isOwner: boolean;
  singlePoll?: DistributedPollWithResults;
}): Response {
  const { polls, pendingPolls, session, isOwner, singlePoll } = params;

  return renderNoxPage(
    <NoxShell
      title={singlePoll ? singlePoll.title : "Sondages Distribués"}
      activeNav="polls"
      session={session}
    >
      <div style="display:flex;flex-direction:column;gap:2rem;">
        <div style="display:flex;align-items:flex-end;justify-content:space-between;gap:1rem;flex-wrap:wrap;">
          <div>
            <span class="nox-badge nox-badge-amber" style="margin-bottom:0.6rem;">
              PANEL MULTI-COMMUNAUTÉS
            </span>
            <h1 style="margin:0;font-size:2rem;font-weight:700;">
              {singlePoll ? singlePoll.title : "Sondages Distribués"}
            </h1>
            <p style="margin:0.4rem 0 0;color:var(--nox-text-secondary);font-size:0.95rem;">
              Consultations synchronisées en temps réel sur l'ensemble des serveurs Discord
              participants.
            </p>
          </div>
          {singlePoll && <a href="/polls" class="nox-btn">← Tous les sondages</a>}
        </div>

        {isOwner && !singlePoll && (
          <section class="nox-card-elevated" style="display:flex;flex-direction:column;gap:1rem;">
            <div style="display:flex;align-items:center;justify-content:space-between;">
              <h2 style="margin:0;font-size:1.05rem;font-weight:700;">
                Validation &amp; Diffusion Dev
              </h2>
              <span class="nox-badge nox-badge-sage">Compte Développeur</span>
            </div>

            {pendingPolls.length > 0 && (
              <div style="display:flex;flex-direction:column;gap:0.75rem;">
                {pendingPolls.map((p) => (
                  <PollCard key={p.id} poll={p} session={session} isOwner />
                ))}
              </div>
            )}

            <form id="nox-create-poll-form" style="display:flex;flex-direction:column;gap:0.85rem;">
              <div class="nox-grid-2">
                <div>
                  <label class="nox-label">Question du sondage</label>
                  <input
                    type="text"
                    name="title"
                    required
                    placeholder="Ex: Quelle fonctionnalité prioriser pour Sentinel ?"
                    class="nox-input"
                  />
                </div>
                <div>
                  <label class="nox-label">Options (séparées par |, max 5)</label>
                  <input
                    type="text"
                    name="options"
                    required
                    placeholder="Option A | Option B | Option C"
                    class="nox-input"
                  />
                </div>
              </div>
              <div>
                <label class="nox-label">Description (optionnel)</label>
                <input
                  type="text"
                  name="description"
                  placeholder="Contexte affiché sur Discord et sur la page publique"
                  class="nox-input"
                />
              </div>
              <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.75rem;">
                <label style="display:flex;align-items:center;gap:0.5rem;font-size:0.85rem;color:var(--nox-text-secondary);">
                  <input type="checkbox" name="is_public" value="1" checked />
                  Afficher sur l'onglet public du site
                </label>
                <button type="submit" class="nox-btn nox-btn-primary">
                  Diffuser immédiatement sur tous les serveurs
                </button>
              </div>
            </form>
          </section>
        )}

        {singlePoll
          ? <PollCard poll={singlePoll} session={session} isOwner={isOwner} detailed />
          : polls.length === 0
          ? (
            <div
              class="nox-card"
              style="text-align:center;padding:3rem;color:var(--nox-text-secondary);"
            >
              Aucun sondage distribué n'a encore été publié.
            </div>
          )
          : (
            <div style="display:flex;flex-direction:column;gap:1.25rem;">
              {polls.map((p) => (
                <PollCard key={p.id} poll={p} session={session} isOwner={isOwner} />
              ))}
            </div>
          )}
      </div>

      <div id="nox-poll-profile-modal" class="nox-setup-modal-backdrop" style="display:none;">
        <div class="nox-setup-modal" style="max-width:440px;">
          <h2 style="margin:0;font-size:1.05rem;">Profil démographique anonyme</h2>
          <p style="margin:0;font-size:0.82rem;color:var(--nox-text-secondary);">
            Requis une seule fois pour participer aux sondages et enrichir les statistiques
            publiques (aucune identité Discord exposée).
          </p>
          <form id="nox-poll-profile-form" style="display:flex;flex-direction:column;gap:0.75rem;">
            <label style="display:block;">
              <span class="nox-label">Sexe</span>
              <select name="gender" class="nox-select" required>
                <option value="male">Homme</option>
                <option value="female">Femme</option>
                <option value="non_binary">Non-binaire</option>
                <option value="other">Autre</option>
              </select>
            </label>
            <label style="display:block;">
              <span class="nox-label">Date de naissance</span>
              <input type="date" name="birthDate" class="nox-input" required />
            </label>
            <label style="display:block;">
              <span class="nox-label">Nationalité (code pays ISO, ex: FR, BE, CH, CA)</span>
              <input
                type="text"
                name="nationality"
                class="nox-input"
                maxlength={24}
                placeholder="FR"
                required
              />
            </label>
            <div style="display:flex;justify-content:flex-end;gap:0.5rem;">
              <button type="button" id="nox-poll-profile-cancel" class="nox-btn">Annuler</button>
              <button type="submit" class="nox-btn nox-btn-primary">
                Enregistrer et voter
              </button>
            </div>
          </form>
        </div>
      </div>

      <script
        dangerouslySetInnerHTML={{
          __html: `
(function() {
  var csrf = ${JSON.stringify(session?.csrfToken ?? "")};
  var pendingVote = null;
  var profileModal = document.getElementById('nox-poll-profile-modal');
  var profileForm = document.getElementById('nox-poll-profile-form');
  var profileCancel = document.getElementById('nox-poll-profile-cancel');
  if (profileCancel && profileModal) {
    profileCancel.addEventListener('click', function() {
      profileModal.style.display = 'none';
      pendingVote = null;
    });
  }
  async function submitVote(pollId, optionIndex, profileData) {
    var body = Object.assign({ optionIndex: optionIndex, csrfToken: csrf }, profileData || {});
    var res = await fetch('/api/polls/' + encodeURIComponent(pollId) + '/vote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (res.status === 428) {
      pendingVote = { pollId: pollId, optionIndex: optionIndex };
      if (profileModal) profileModal.style.display = 'flex';
      return;
    }
    if (res.ok) {
      if (profileModal) profileModal.style.display = 'none';
      pendingVote = null;
      window.noxToast('Vote enregistré et synchronisé !');
      refreshPollsLive(true);
    } else {
      var err = await res.json().catch(function() { return {}; });
      window.noxToast(err.error || 'Impossible d\\'enregistrer le vote.', 'error');
    }
  }
  if (profileForm) {
    profileForm.addEventListener('submit', async function(e) {
      e.preventDefault();
      if (!pendingVote) return;
      var fd = new FormData(profileForm);
      await submitVote(pendingVote.pollId, pendingVote.optionIndex, {
        gender: String(fd.get('gender') || ''),
        birthDate: String(fd.get('birthDate') || ''),
        nationality: String(fd.get('nationality') || '')
      });
    });
  }
  document.querySelectorAll('.poll-vote-btn').forEach(function(btn) {
    btn.addEventListener('click', async function() {
      var pollId = btn.getAttribute('data-poll-id');
      var optionIndex = Number(btn.getAttribute('data-option-index'));
      await submitVote(pollId, optionIndex);
    });
  });

  document.querySelectorAll('.poll-approve-btn').forEach(function(btn) {
    btn.addEventListener('click', async function() {
      var pollId = btn.getAttribute('data-poll-id');
      var res = await fetch('/api/polls/' + encodeURIComponent(pollId) + '/approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csrfToken: csrf })
      });
      if (res.ok) {
        window.noxToast('Sondage validé et diffusé aux serveurs !');
        setTimeout(function() { location.reload(); }, 600);
      } else {
        window.noxToast('Erreur lors de la validation.', 'error');
      }
    });
  });

  document.querySelectorAll('.poll-close-btn').forEach(function(btn) {
    btn.addEventListener('click', async function() {
      var pollId = btn.getAttribute('data-poll-id');
      var res = await fetch('/api/polls/' + encodeURIComponent(pollId) + '/close', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csrfToken: csrf })
      });
      if (res.ok) {
        window.noxToast('Sondage clôturé.', 'warning');
        setTimeout(function() { location.reload(); }, 600);
      } else {
        window.noxToast('Erreur lors de la clôture.', 'error');
      }
    });
  });

  var createForm = document.getElementById('nox-create-poll-form');
  if (createForm) {
    createForm.addEventListener('submit', async function(e) {
      e.preventDefault();
      var fd = new FormData(createForm);
      var payload = {
        title: String(fd.get('title') || ''),
        options: String(fd.get('options') || '').split('|').map(function(s) { return s.trim(); }).filter(Boolean),
        description: String(fd.get('description') || ''),
        isPublic: fd.get('is_public') === '1',
        csrfToken: csrf
      };
      var res = await fetch('/api/polls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        window.noxToast('Sondage créé et diffusé !');
        setTimeout(function() { location.reload(); }, 600);
      } else {
        var err = await res.json().catch(function() { return {}; });
        window.noxToast(err.error || 'Erreur lors de la création du sondage.', 'error');
      }
    });
  }

  var pollsEtag = '';
  async function refreshPollsLive(force) {
    var headers = {};
    if (!force && pollsEtag) headers['If-None-Match'] = pollsEtag;
    try {
      var res = await fetch('/api/polls/live', { headers: headers });
      if (res.status === 304 || !res.ok) return;
      var newEtag = res.headers.get('ETag');
      if (newEtag) pollsEtag = newEtag;
      var json = await res.json();
      var pollsList = Array.isArray(json.polls) ? json.polls : [];
      pollsList.forEach(function(p) {
        var card = document.querySelector('[data-poll-card-id="' + p.id + '"]');
        if (!card) return;
        var meta = card.querySelector('[data-poll-meta="' + p.id + '"]');
        if (meta) {
          meta.textContent = p.totalVotes + ' vote(s) · ' + p.guildCount + ' communauté(s)';
        }
        (p.counts || []).forEach(function(cnt, idx) {
          var optEl = card.querySelector('[data-poll-opt-index="' + idx + '"]');
          if (!optEl) return;
          var pct = p.totalVotes > 0 ? Math.round((cnt / p.totalVotes) * 100) : 0;
          var statEl = optEl.querySelector('.poll-opt-stats');
          if (statEl) statEl.textContent = pct + '% (' + cnt + ')';
          var barEl = optEl.querySelector('.nox-poll-bar-fill');
          if (barEl) barEl.style.width = pct + '%';
        });
      });
    } catch {
      // Ignore network hiccups
    }
  }

  if (typeof EventSource !== 'undefined') {
    var pollEs = new EventSource('/api/polls/events');
    pollEs.addEventListener('poll_sync', function() {
      if (!document.hidden) refreshPollsLive(false);
    });
  }
})();
`,
        }}
      />
    </NoxShell>,
  );
}

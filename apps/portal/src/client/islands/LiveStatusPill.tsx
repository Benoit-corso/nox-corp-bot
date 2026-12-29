import type { GuildRealtimeStore } from "../guild_store.ts";
import { useSignalValue } from "../signals.ts";

export function LiveStatusPill(props: { store: GuildRealtimeStore }) {
  const state = useSignalValue(props.store.connectionState);

  const badgeClass = state === "connected"
    ? "nox-badge nox-badge-sage"
    : state === "reconnecting"
    ? "nox-badge nox-badge-amber"
    : "nox-badge nox-badge-red";

  const label = state === "connected"
    ? "● Live"
    : state === "reconnecting"
    ? "○ Reconnexion..."
    : "○ Hors ligne";

  return (
    <span
      id="nox-live-pill"
      class={badgeClass}
      title="Synchronisation temps réel SSE"
    >
      {label}
    </span>
  );
}

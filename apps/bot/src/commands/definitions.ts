import { ApplicationCommandOptionTypes, type CreateApplicationCommand } from "@discordeno/bot";

/**
 * Commandes Slash essentielles de Sentinel (les paramètres avancés sont gérés via la Dashboard Web).
 */
export const SENTINEL_SLASH_COMMANDS: CreateApplicationCommand[] = [
  {
    name: "panel",
    description: "Déployer un panneau interactif (Vérification OAuth ou Tickets) dans ce salon",
    options: [
      {
        type: ApplicationCommandOptionTypes.SubCommand,
        name: "verify",
        description: "Publier le bouton de vérification OAuth dans ce salon",
      },
      {
        type: ApplicationCommandOptionTypes.SubCommand,
        name: "ticket",
        description: "Publier le panneau d'ouverture de tickets dans ce salon",
      },
    ],
  },
  {
    name: "raid",
    description: "Activer ou désactiver rapidement le Mode Raid (OAuth forcé)",
    options: [
      {
        type: ApplicationCommandOptionTypes.Boolean,
        name: "active",
        description: "Activer (true) ou désactiver (false) le Mode Raid",
        required: true,
      },
    ],
  },
  {
    name: "ticket",
    description: "Gérer les participants d'un ticket actif",
    options: [
      {
        type: ApplicationCommandOptionTypes.SubCommand,
        name: "add",
        description: "Ajouter un membre au fil privé du ticket actuel",
        options: [
          {
            type: ApplicationCommandOptionTypes.User,
            name: "user",
            description: "Membre à ajouter",
            required: true,
          },
        ],
      },
      {
        type: ApplicationCommandOptionTypes.SubCommand,
        name: "remove",
        description: "Retirer un membre du fil privé du ticket actuel",
        options: [
          {
            type: ApplicationCommandOptionTypes.User,
            name: "user",
            description: "Membre à retirer",
            required: true,
          },
        ],
      },
    ],
  },
  {
    name: "news",
    description: "Publier, programmer ou agréger automatiquement des actualités",
    options: [
      {
        type: ApplicationCommandOptionTypes.SubCommand,
        name: "publish",
        description: "Publier immédiatement une actualité formatée (avec crosspost auto)",
        options: [
          {
            type: ApplicationCommandOptionTypes.String,
            name: "title",
            description: "Titre de l'actualité",
            required: true,
          },
          {
            type: ApplicationCommandOptionTypes.String,
            name: "body",
            description: "Contenu Markdown de l'actualité",
            required: true,
          },
          {
            type: ApplicationCommandOptionTypes.String,
            name: "url",
            description: "Lien externe associé",
            required: false,
          },
          {
            type: ApplicationCommandOptionTypes.String,
            name: "image_url",
            description: "URL d'une image de couverture",
            required: false,
          },
          {
            type: ApplicationCommandOptionTypes.Role,
            name: "role_ping",
            description: "Rôle abonné à mentionner",
            required: false,
          },
          {
            type: ApplicationCommandOptionTypes.Channel,
            name: "channel",
            description: "Salon cible (par défaut le salon actuel)",
            required: false,
          },
        ],
      },
      {
        type: ApplicationCommandOptionTypes.SubCommand,
        name: "schedule",
        description: "Programmer la publication différée d'une actualité",
        options: [
          {
            type: ApplicationCommandOptionTypes.String,
            name: "publish_at",
            description: "Date/heure ISO 8601 (ex: 2026-12-28T18:00:00Z)",
            required: true,
          },
          {
            type: ApplicationCommandOptionTypes.String,
            name: "title",
            description: "Titre de l'actualité",
            required: true,
          },
          {
            type: ApplicationCommandOptionTypes.String,
            name: "body",
            description: "Contenu Markdown",
            required: true,
          },
          {
            type: ApplicationCommandOptionTypes.String,
            name: "url",
            description: "Lien externe optionnel",
            required: false,
          },
          {
            type: ApplicationCommandOptionTypes.Role,
            name: "role_ping",
            description: "Rôle à notifier",
            required: false,
          },
          {
            type: ApplicationCommandOptionTypes.Channel,
            name: "channel",
            description: "Salon cible",
            required: false,
          },
        ],
      },
      {
        type: ApplicationCommandOptionTypes.SubCommand,
        name: "feed_add",
        description: "Ajouter un flux RSS/Atom ou générer une source Webhook entrante",
        options: [
          {
            type: ApplicationCommandOptionTypes.String,
            name: "name",
            description: "Nom de la source (ex: Blog Officiel)",
            required: true,
          },
          {
            type: ApplicationCommandOptionTypes.String,
            name: "feed_url",
            description: "URL du flux RSS/Atom (laisser vide pour créer un endpoint Webhook HTTP)",
            required: false,
          },
          {
            type: ApplicationCommandOptionTypes.Channel,
            name: "channel",
            description: "Salon de publication",
            required: false,
          },
          {
            type: ApplicationCommandOptionTypes.Role,
            name: "role_ping",
            description: "Rôle à notifier à chaque nouvelle publication",
            required: false,
          },
        ],
      },
      {
        type: ApplicationCommandOptionTypes.SubCommand,
        name: "feed_list",
        description: "Lister les sources automatiques RSS/Atom et Webhooks actives",
      },
      {
        type: ApplicationCommandOptionTypes.SubCommand,
        name: "feed_remove",
        description: "Supprimer une source automatique de news par son identifiant",
        options: [
          {
            type: ApplicationCommandOptionTypes.Integer,
            name: "id",
            description: "Identifiant de la source (#id affiché dans /news feed_list)",
            required: true,
          },
        ],
      },
    ],
  },
  {
    name: "social",
    description: "Intégrer une publication sociale avec ses médias et une traduction optionnelle",
    options: [
      {
        type: ApplicationCommandOptionTypes.String,
        name: "link",
        description: "Lien X/Twitter, Instagram, Threads, Facebook, TikTok, Reddit ou Bluesky",
        required: true,
      },
      {
        type: ApplicationCommandOptionTypes.String,
        name: "langue",
        description: "Langue de traduction souhaitée",
        required: false,
        choices: [
          { name: "Français (fr)", value: "fr" },
          { name: "Anglais (en)", value: "en" },
          { name: "Espagnol (es)", value: "es" },
          { name: "Allemand (de)", value: "de" },
          { name: "Italien (it)", value: "it" },
          { name: "Portugais (pt)", value: "pt" },
          { name: "Japonais (ja)", value: "ja" },
          { name: "Coréen (ko)", value: "ko" },
          { name: "Chinois (zh)", value: "zh" },
          { name: "Arabe (ar)", value: "ar" },
          { name: "Russe (ru)", value: "ru" },
        ],
      },
    ],
  },
  {
    name: "clear",
    description: "Vider les messages d'un salon (nombre précis ou tout le salon)",
    options: [
      {
        type: ApplicationCommandOptionTypes.Integer,
        name: "amount",
        description: "Nombre de messages à supprimer (laisser vide pour vider le salon, max 1000)",
        required: false,
        minValue: 1,
        maxValue: 1000,
      },
      {
        type: ApplicationCommandOptionTypes.Channel,
        name: "channel",
        description: "Salon cible (par défaut le salon actuel)",
        required: false,
      },
      {
        type: ApplicationCommandOptionTypes.Boolean,
        name: "include_pinned",
        description: "Supprimer aussi les messages épinglés (défaut : non)",
        required: false,
      },
    ],
  },
  {
    name: "poll",
    description: "Créer un sondage local, soumettre un sondage distribué ou gérer votre profil",
    options: [
      {
        type: ApplicationCommandOptionTypes.SubCommand,
        name: "create",
        description: "Créer un sondage local sur ce serveur uniquement",
        options: [
          {
            type: ApplicationCommandOptionTypes.String,
            name: "title",
            description: "Question du sondage",
            required: true,
          },
          {
            type: ApplicationCommandOptionTypes.String,
            name: "options",
            description: "Choix séparés par | (ex: Oui | Non | Neutre)",
            required: true,
          },
          {
            type: ApplicationCommandOptionTypes.String,
            name: "description",
            description: "Contexte ou explication optionnelle",
            required: false,
          },
          {
            type: ApplicationCommandOptionTypes.Integer,
            name: "duration_hours",
            description: "Durée en heures (1 à 720, défaut : 24)",
            required: false,
            minValue: 1,
            maxValue: 720,
          },
        ],
      },
      {
        type: ApplicationCommandOptionTypes.SubCommand,
        name: "submit",
        description: "Soumettre un sondage distribué à Nox Corp",
        options: [
          {
            type: ApplicationCommandOptionTypes.String,
            name: "title",
            description: "Question du sondage",
            required: true,
          },
          {
            type: ApplicationCommandOptionTypes.String,
            name: "options",
            description: "Choix séparés par | (ex: Oui | Non | Neutre)",
            required: true,
          },
          {
            type: ApplicationCommandOptionTypes.String,
            name: "description",
            description: "Contexte ou explication optionnelle",
            required: false,
          },
          {
            type: ApplicationCommandOptionTypes.Integer,
            name: "duration_hours",
            description: "Durée d'ouverture en heures (1 à 720, défaut : 48)",
            required: false,
            minValue: 1,
            maxValue: 720,
          },
          {
            type: ApplicationCommandOptionTypes.String,
            name: "publish_at",
            description: "Date de publication ISO (ex: 2026-12-30T18:00:00Z, optionnel)",
            required: false,
          },
          {
            type: ApplicationCommandOptionTypes.String,
            name: "target_locale",
            description: "Langue cible des serveurs (all, fr, en, es, de)",
            required: false,
            choices: [
              { name: "Tous les serveurs", value: "all" },
              { name: "Français (fr)", value: "fr" },
              { name: "English (en)", value: "en" },
              { name: "Español (es)", value: "es" },
              { name: "Deutsch (de)", value: "de" },
            ],
          },
        ],
      },
      {
        type: ApplicationCommandOptionTypes.SubCommand,
        name: "profile",
        description: "Renseigner ou supprimer votre profil démographique anonyme de vote",
        options: [
          {
            type: ApplicationCommandOptionTypes.Boolean,
            name: "delete",
            description: "Supprimer votre profil anonyme enregistré",
            required: false,
          },
        ],
      },
      {
        type: ApplicationCommandOptionTypes.SubCommand,
        name: "list",
        description: "Lister les sondages actifs (locaux et distribués)",
      },
      {
        type: ApplicationCommandOptionTypes.SubCommand,
        name: "close",
        description: "Clôturer un sondage (local par le staff, distribué par Nox Corp)",
        options: [
          {
            type: ApplicationCommandOptionTypes.String,
            name: "poll_id",
            description: "Identifiant ou slug du sondage",
            required: true,
          },
        ],
      },
    ],
  },
  {
    name: "voice",
    description:
      "Gérer votre salon vocal dynamique (rename, status, lock, limit, kick, ban, claim, transfer)",
    options: [
      {
        type: ApplicationCommandOptionTypes.String,
        name: "action",
        description: "Action à effectuer sur votre salon vocal",
        required: true,
        choices: [
          { name: "rename — Renommer le salon", value: "rename" },
          { name: "status — Modifier le statut du salon", value: "status" },
          { name: "lock — Verrouiller / déverrouiller (valeur: on/off)", value: "lock" },
          { name: "limit — Limite de places (valeur: 0 à 99)", value: "limit" },
          { name: "kick — Expulser un membre", value: "kick" },
          { name: "ban — Bannir un membre du salon", value: "ban" },
          { name: "claim — Récupérer la propriété (si le propriétaire a quitté)", value: "claim" },
          {
            name: "transfer — Donner la propriété à un membre présent",
            value: "transfer",
          },
        ],
      },
      {
        type: ApplicationCommandOptionTypes.String,
        name: "valeur",
        description: "Nom, statut, on/off (lock) ou nombre de places (0-99)",
        required: false,
      },
      {
        type: ApplicationCommandOptionTypes.User,
        name: "membre",
        description: "Membre ciblé (pour kick ou ban)",
        required: false,
      },
    ],
  },
  {
    name: "warn",
    description: "Avertir un membre et enregistrer la raison dans l'historique de modération",
    options: [
      {
        type: ApplicationCommandOptionTypes.User,
        name: "membre",
        description: "Membre à avertir",
        required: true,
      },
      {
        type: ApplicationCommandOptionTypes.String,
        name: "raison",
        description: "Motif de l'avertissement",
        required: true,
      },
    ],
  },
  {
    name: "kick",
    description: "Expulser un membre avec enregistrement du motif dans l'historique",
    options: [
      {
        type: ApplicationCommandOptionTypes.User,
        name: "membre",
        description: "Membre à expulser",
        required: true,
      },
      {
        type: ApplicationCommandOptionTypes.String,
        name: "raison",
        description: "Motif de l'expulsion",
        required: true,
      },
    ],
  },
  {
    name: "ban",
    description: "Bannir un membre avec enregistrement du motif dans l'historique",
    options: [
      {
        type: ApplicationCommandOptionTypes.User,
        name: "membre",
        description: "Membre à bannir",
        required: true,
      },
      {
        type: ApplicationCommandOptionTypes.String,
        name: "raison",
        description: "Motif du bannissement",
        required: true,
      },
      {
        type: ApplicationCommandOptionTypes.Integer,
        name: "jours_suppression",
        description: "Nombre de jours de messages à supprimer (0 à 7)",
        required: false,
        minValue: 0,
        maxValue: 7,
      },
    ],
  },
  {
    name: "history",
    description:
      "Consulter l'historique des avertissements, expulsions et bannissements d'un membre",
    options: [
      {
        type: ApplicationCommandOptionTypes.User,
        name: "membre",
        description: "Membre à inspecter",
        required: true,
      },
    ],
  },
];

import { ApplicationCommandOptionTypes, type CreateApplicationCommand } from "@discordeno/bot";

/**
 * Définitions complètes des commandes Slash d'administration Sentinel.
 */
export const SENTINEL_SLASH_COMMANDS: CreateApplicationCommand[] = [
  {
    name: "gatekeeper",
    description: "Configurer le filtrage des nouveaux arrivants, le mode raid et le panneau OAuth",
    options: [
      {
        type: ApplicationCommandOptionTypes.SubCommand,
        name: "config",
        description: "Modifier les critères de filtrage et les rôles du Gatekeeper",
        options: [
          {
            type: ApplicationCommandOptionTypes.Integer,
            name: "min_age_days",
            description: "Âge minimal du compte Discord en jours (ex: 7)",
            required: false,
            minValue: 0,
            maxValue: 365,
          },
          {
            type: ApplicationCommandOptionTypes.Boolean,
            name: "require_avatar",
            description: "Exiger un avatar personnalisé pour éviter la quarantaine",
            required: false,
          },
          {
            type: ApplicationCommandOptionTypes.Role,
            name: "quarantine_role",
            description: "Rôle attribué aux comptes filtrés en attente d'OAuth",
            required: false,
          },
          {
            type: ApplicationCommandOptionTypes.Role,
            name: "verified_role",
            description: "Rôle attribué une fois la vérification réussie",
            required: false,
          },
          {
            type: ApplicationCommandOptionTypes.Channel,
            name: "mod_log_channel",
            description: "Salon des journaux Gatekeeper & alertes anti-multicompte",
            required: false,
          },
        ],
      },
      {
        type: ApplicationCommandOptionTypes.SubCommand,
        name: "raid",
        description: "Activer ou désactiver manuellement le Mode Raid (OAuth forcé pour tous)",
        options: [
          {
            type: ApplicationCommandOptionTypes.Boolean,
            name: "active",
            description: "État du Mode Raid",
            required: true,
          },
        ],
      },
      {
        type: ApplicationCommandOptionTypes.SubCommand,
        name: "panel",
        description: "Publier le panneau interactif de vérification OAuth dans ce salon",
      },
    ],
  },
  {
    name: "ticket",
    description: "Gérer le système de tickets en fils privés",
    options: [
      {
        type: ApplicationCommandOptionTypes.SubCommand,
        name: "setup",
        description: "Déployer le panneau d'ouverture de tickets dans ce salon",
        options: [
          {
            type: ApplicationCommandOptionTypes.Role,
            name: "staff_role",
            description: "Rôle staff habilité à gérer les tickets",
            required: false,
          },
          {
            type: ApplicationCommandOptionTypes.Channel,
            name: "log_channel",
            description: "Salon où archiver les transcripts HTML & Markdown",
            required: false,
          },
          {
            type: ApplicationCommandOptionTypes.Integer,
            name: "max_open",
            description: "Nombre maximal de tickets ouverts par membre (1 à 50)",
            required: false,
            minValue: 1,
            maxValue: 50,
          },
        ],
      },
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
    name: "linkfixer",
    description:
      "Configurer la réécriture automatique des liens sociaux (fixupx, kkinstagram, etc.)",
    options: [
      {
        type: ApplicationCommandOptionTypes.Boolean,
        name: "enabled",
        description: "Activer ou désactiver globalement Link Fixer sur le serveur",
        required: true,
      },
      {
        type: ApplicationCommandOptionTypes.String,
        name: "disabled_platforms",
        description:
          "Liste séparée par virgules à exclure (x, instagram, threads, tiktok, reddit, bluesky)",
        required: false,
      },
    ],
  },
  {
    name: "social",
    description:
      "Transformer un lien réseau social en embed optimisé (avec traduction pour X/Twitter)",
    options: [
      {
        type: ApplicationCommandOptionTypes.String,
        name: "link",
        description: "Lien X/Twitter, Instagram, Threads, TikTok, Reddit ou Bluesky",
        required: true,
      },
      {
        type: ApplicationCommandOptionTypes.String,
        name: "langue",
        description: "Langue de traduction (actuellement supportée pour X/Twitter)",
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
        maxValue: 100,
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
];

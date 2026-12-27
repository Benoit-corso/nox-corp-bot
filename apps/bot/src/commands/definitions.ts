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
        description: "Lien X/Twitter, Instagram, Threads, TikTok, Reddit ou Bluesky",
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

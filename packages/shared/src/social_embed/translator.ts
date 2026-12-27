export interface TextTranslator {
  translate(text: string, targetLang: string): Promise<string | undefined>;
}

export interface TextTranslatorOptions {
  deeplApiKey?: string;
  libreTranslateUrl?: string;
  fetchFn?: typeof fetch;
}

/**
 * Traducteur standalone multi-fournisseurs (DeepL, LibreTranslate self-hosted ou Google GTX sans clé).
 */
export function createTextTranslator(options: TextTranslatorOptions = {}): TextTranslator {
  const fetchFn = options.fetchFn ?? fetch;

  return {
    async translate(text: string, targetLang: string): Promise<string | undefined> {
      const cleanText = text.trim();
      const lang = targetLang.trim().toLowerCase();
      if (!cleanText || !/^[a-z]{2}$/.test(lang)) return undefined;

      try {
        if (options.deeplApiKey) {
          const base = options.deeplApiKey.endsWith(":fx")
            ? "https://api-free.deepl.com/v2/translate"
            : "https://api.deepl.com/v2/translate";
          const res = await fetchFn(base, {
            method: "POST",
            headers: {
              Authorization: `DeepL-Auth-Key ${options.deeplApiKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              text: [cleanText],
              target_lang: lang.toUpperCase(),
            }),
          });
          if (!res.ok) return undefined;
          const json = (await res.json()) as { translations?: Array<{ text?: string }> };
          return json.translations?.[0]?.text;
        }

        if (options.libreTranslateUrl) {
          const endpoint = `${options.libreTranslateUrl.replace(/\/+$/, "")}/translate`;
          const res = await fetchFn(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              q: cleanText,
              source: "auto",
              target: lang,
              format: "text",
            }),
          });
          if (!res.ok) return undefined;
          const json = (await res.json()) as { translatedText?: string };
          return json.translatedText;
        }

        // Repli léger sans clé API
        const url = new URL("https://translate.googleapis.com/translate_a/single");
        url.searchParams.set("client", "gtx");
        url.searchParams.set("sl", "auto");
        url.searchParams.set("tl", lang);
        url.searchParams.set("dt", "t");
        url.searchParams.set("q", cleanText.slice(0, 1500));

        const res = await fetchFn(url.toString(), {
          headers: { "User-Agent": "SentinelDiscordBot/1.0" },
        });
        if (!res.ok) return undefined;
        const json = (await res.json()) as unknown[];
        const segments = Array.isArray(json?.[0]) ? (json[0] as unknown[]) : [];
        const combined = segments
          .map((seg) => (Array.isArray(seg) && typeof seg[0] === "string" ? seg[0] : ""))
          .join("")
          .trim();
        return combined || undefined;
      } catch {
        return undefined;
      }
    },
  };
}

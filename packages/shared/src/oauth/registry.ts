import { MetaOAuthProvider, type MetaOAuthProviderOptions } from "./providers/meta.ts";
import { XOAuthProvider, type XOAuthProviderOptions } from "./providers/x.ts";
import type { OAuthProvider, OAuthProviderId } from "./types.ts";

/**
 * Registre extensible des fournisseurs OAuth supportés (voir `OAuth/PROVIDERS.md`).
 */
export class OAuthProviderRegistry {
  readonly #providers = new Map<OAuthProviderId, OAuthProvider>();

  register(provider: OAuthProvider): this {
    this.#providers.set(provider.id, provider);
    return this;
  }

  get(id: string): OAuthProvider | undefined {
    return this.#providers.get(id as OAuthProviderId);
  }

  list(): OAuthProvider[] {
    return Array.from(this.#providers.values());
  }
}

export interface DefaultRegistryConfig {
  x?: XOAuthProviderOptions;
  meta?: MetaOAuthProviderOptions;
  threads?: MetaOAuthProviderOptions;
  instagram?: MetaOAuthProviderOptions;
}

export function createDefaultOAuthRegistry(config: DefaultRegistryConfig): OAuthProviderRegistry {
  const registry = new OAuthProviderRegistry();
  if (config.x) {
    registry.register(new XOAuthProvider(config.x));
  }
  if (config.meta) {
    registry.register(new MetaOAuthProvider(config.meta));
  }
  if (config.threads) {
    registry.register(new MetaOAuthProvider({ ...config.threads, mode: "threads" }));
  }
  if (config.instagram) {
    registry.register(new MetaOAuthProvider({ ...config.instagram, mode: "instagram" }));
  }
  return registry;
}

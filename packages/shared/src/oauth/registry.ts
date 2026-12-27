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
}

export function createDefaultOAuthRegistry(config: DefaultRegistryConfig): OAuthProviderRegistry {
  const registry = new OAuthProviderRegistry();
  if (config.x) {
    registry.register(new XOAuthProvider(config.x));
  }
  return registry;
}

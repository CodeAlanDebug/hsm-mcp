import type { Candidate } from "./types";
import { search, type RegisterIndex } from "./matcher";

/**
 * Seam for entity resolution strategies.
 *
 * Today only local fuzzy matching exists. If fuzzy matching proves too weak
 * against trade names ("Adyen" vs registered "Adyen N.V." works, but a trade
 * name completely different from the registered name cannot be matched by
 * string similarity), a KvkResolver can be added behind this interface:
 * query -> KvK Zoeken API -> KvK numbers -> exact lookup in the register.
 * That needs a KvK developer API key (€6.40/month) — deliberately out of v1.
 */
export interface EntityResolver {
  resolve(index: RegisterIndex, query: string, limit: number): Promise<Candidate[]>;
}

export class LocalFuzzyResolver implements EntityResolver {
  async resolve(index: RegisterIndex, query: string, limit: number): Promise<Candidate[]> {
    return search(index, query, limit);
  }
}

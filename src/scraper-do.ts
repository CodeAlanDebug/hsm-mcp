import { DurableObject } from "cloudflare:workers";
import { runScrape } from "./scraper";
import type { ScrapeStatus } from "./types";

/**
 * The scrape runs inside a Durable Object because the Workers Free plan caps
 * Worker CPU at 10 ms per invocation — parsing ~13k table rows plus
 * serializing the register blob sits right at that edge (observed
 * "Worker exceeded CPU time limit" in the scheduled handler). DO requests
 * have a much larger CPU budget; one scrape per day is far inside the free
 * DO compute allowance.
 */
export class Scraper extends DurableObject<Env> {
  async scrape(): Promise<ScrapeStatus> {
    return runScrape(this.env);
  }
}

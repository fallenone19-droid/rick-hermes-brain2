import { newBookId } from "./ids";
import type { SettingPlan, WorldRule } from "./stage2-contracts";

export function buildSettings(): SettingPlan[] {
  return [
    {
      id: newBookId("bset"),
      location: "Research university campus",
      timePeriod: "Contemporary",
      importance: "Primary pressure-cooker",
      sensoryIdentity: "fluorescent labs, winter courtyards, server hum",
      socialRules: ["hierarchy", "publish-or-perish"],
      constraints: ["badge access", "IRB optics"],
      storyFunction: "Makes silence easy and truth expensive",
      continuityFacts: ["Single campus unless travel justified"],
    },
  ];
}

export function buildWorldRules(speculative: boolean): WorldRule[] {
  if (!speculative) return [];
  return [
    {
      id: newBookId("bwr"),
      domain: "technology",
      rule: "Data systems leave logs unless actively scrubbed",
      limitation: "Scrubbing leaves secondary traces",
      cost: "Requires privileged access",
      exceptions: ["air-gapped legacy systems"],
      knownUnknowns: ["Exact vendor tooling"],
    },
  ];
}

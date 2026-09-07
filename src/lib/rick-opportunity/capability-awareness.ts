/**
 * Eyes Opportunity Integration — capability awareness.
 * Honest automation / platform assessments — no planned integrations as available.
 */
import {
  getSourcesForCapability,
  sourceSupportsMode,
} from "@/lib/rick-research/sources";
import type { ResearchCapability } from "@/lib/rick-research/types";

export type CapabilityAvailability = {
  capability: ResearchCapability;
  availableForLive: boolean;
  status: "AVAILABLE" | "FIXTURE_ONLY" | "UNAVAILABLE";
  detail: string;
};

export function assessResearchCapability(
  capability: ResearchCapability,
): CapabilityAvailability {
  const sources = getSourcesForCapability(capability);
  const live = sources.filter((s) => sourceSupportsMode(s, "live"));
  if (live.length === 0) {
    if (sources.length === 0) {
      return {
        capability,
        availableForLive: false,
        status: "UNAVAILABLE",
        detail: `${capability} has no registered adapter — not available for live research.`,
      };
    }
    return {
      capability,
      availableForLive: false,
      status: "FIXTURE_ONLY",
      detail: `${capability} is fixture-only — cannot satisfy live marketplace-native requirements.`,
    };
  }
  return {
    capability,
    availableForLive: true,
    status: "AVAILABLE",
    detail: `${capability} has ${live.length} live-capable source(s).`,
  };
}

export function etsyNativeAvailable(): CapabilityAvailability {
  return assessResearchCapability("ETSY_RESEARCH");
}

export function youtubeNativeAvailable(): CapabilityAvailability {
  return assessResearchCapability("YOUTUBE_RESEARCH");
}

/**
 * Automation realism for a candidate lane — based on current Rick capabilities,
 * not roadmap aspirations.
 */
export function assessAutomationPotential(lane: string): {
  level: "HIGH" | "MEDIUM" | "LOW" | "UNKNOWN";
  explanation: string;
  gaps: string[];
  warnings: string[];
} {
  const gaps: string[] = [];
  const warnings: string[] = [];
  const etsy = etsyNativeAvailable();
  const yt = youtubeNativeAvailable();

  if (lane === "etsy") {
    if (!etsy.availableForLive) {
      gaps.push("Automated Etsy listing upload / native sales metrics unavailable");
      warnings.push(etsy.detail);
    }
    return {
      level: gaps.length ? "MEDIUM" : "HIGH",
      explanation:
        "Rick can automate research/content drafts; Etsy publishing and native demand metrics remain incomplete.",
      gaps,
      warnings,
    };
  }
  if (lane === "video") {
    if (!yt.availableForLive) {
      gaps.push("YouTube native analytics / auto-upload unavailable");
      warnings.push(yt.detail);
    }
    return {
      level: gaps.length ? "MEDIUM" : "HIGH",
      explanation:
        "Rick can automate scene planning/scripts; YouTube publish and native metrics remain incomplete.",
      gaps,
      warnings,
    };
  }
  if (lane === "apps" || lane === "websites") {
    gaps.push("Production deploy requires Michael L3 approval — no auto-deploy");
    return {
      level: "MEDIUM",
      explanation:
        "Rick can assist coding loops; launch/deploy remain gated. Not fully automated.",
      gaps,
      warnings,
    };
  }
  if (lane === "ai_services") {
    return {
      level: "HIGH",
      explanation:
        "Research, drafting, and support workflows fit Rick well; customer acquisition and platform publishing still need human gates.",
      gaps: ["Customer acquisition not automated", "No auto-spend"],
      warnings: [],
    };
  }
  return {
    level: "UNKNOWN",
    explanation: "Automation fit not assessed for this lane.",
    gaps: [],
    warnings: [],
  };
}

export function assessPassiveIncomeRealism(lane: string): {
  realism: "PASSIVE" | "SEMI_PASSIVE" | "ACTIVE" | "UNKNOWN";
  explanation: string;
} {
  if (lane === "etsy" || lane === "books") {
    return {
      realism: "SEMI_PASSIVE",
      explanation:
        "Digital SKUs / books can be semi-passive after creation, but listing, updates, support, and acquisition remain ongoing.",
    };
  }
  if (lane === "video") {
    return {
      realism: "ACTIVE",
      explanation:
        "YouTube channels typically require ongoing production, SEO, and community work — not fully passive.",
    };
  }
  if (lane === "apps" || lane === "websites" || lane === "ai_services") {
    return {
      realism: "SEMI_PASSIVE",
      explanation:
        "Software/services can approach semi-passive with automation, but support, maintenance, and acquisition usually continue.",
    };
  }
  return { realism: "UNKNOWN", explanation: "Passive-income realism unknown." };
}

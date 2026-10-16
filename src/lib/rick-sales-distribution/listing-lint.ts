import type { ListingPlatform } from "./contracts";
import { LISTING_PLATFORMS } from "./contracts";

export type ListingLintLevel = "error" | "warn" | "info";

export type ListingLintIssue = {
  level: ListingLintLevel;
  code: string;
  message: string;
};

export type ListingDraft = {
  title?: string;
  subtitle?: string;
  description?: string;
  tags?: string[];
  keywords?: string[];
  hook?: string;
};

export type ListingLintResult = {
  platform: ListingPlatform;
  ok: boolean;
  issues: ListingLintIssue[];
};

const LIMITS: Record<
  ListingPlatform,
  {
    titleMax: number;
    titleLead?: number;
    tagCount?: number;
    tagMaxLen?: number;
    keywordCount?: number;
    keywordMaxLen?: number;
    subtitleMax?: number;
    hookMax?: number;
  }
> = {
  etsy: {
    titleMax: 140,
    titleLead: 50,
    tagCount: 13,
    tagMaxLen: 20,
  },
  kdp: {
    titleMax: 200,
    subtitleMax: 200,
    keywordCount: 7,
    keywordMaxLen: 50,
  },
  amazon_product: {
    titleMax: 200,
    keywordCount: 5,
  },
  youtube: {
    titleMax: 100,
    hookMax: 120,
  },
  app_store: {
    titleMax: 30,
    subtitleMax: 30,
  },
};

export function normalizePlatform(raw: string): ListingPlatform {
  const p = String(raw || "").trim().toLowerCase().replace(/-/g, "_");
  if (p === "amazon") return "amazon_product";
  if ((LISTING_PLATFORMS as readonly string[]).includes(p)) {
    return p as ListingPlatform;
  }
  throw new Error(
    `platform must be one of: ${LISTING_PLATFORMS.join(", ")}`,
  );
}

function push(
  issues: ListingLintIssue[],
  level: ListingLintLevel,
  code: string,
  message: string,
) {
  issues.push({ level, code, message });
}

export function lintListing(
  platform: ListingPlatform,
  draft: ListingDraft,
): ListingLintResult {
  const issues: ListingLintIssue[] = [];
  const limits = LIMITS[platform];
  const title = String(draft.title ?? "").trim();

  if (!title) {
    push(issues, "error", "title_missing", "Title is required.");
  } else if (title.length > limits.titleMax) {
    push(
      issues,
      "error",
      "title_too_long",
      `Title is ${title.length} characters; max ${limits.titleMax} for ${platform}.`,
    );
  } else if (limits.titleLead && title.length >= 10) {
    const lead = title.slice(0, limits.titleLead);
    if (!/[a-zA-Z0-9]/.test(lead)) {
      push(
        issues,
        "warn",
        "title_lead_weak",
        `Lead ${limits.titleLead} characters should include a clear buyer phrase.`,
      );
    }
  }

  if (limits.subtitleMax !== undefined) {
    const sub = String(draft.subtitle ?? "").trim();
    if (sub && sub.length > limits.subtitleMax) {
      push(
        issues,
        "error",
        "subtitle_too_long",
        `Subtitle is ${sub.length} characters; max ${limits.subtitleMax}.`,
      );
    }
  }

  if (limits.tagCount !== undefined) {
    const tags = (draft.tags ?? []).map((t) => String(t).trim()).filter(Boolean);
    if (tags.length === 0) {
      push(issues, "warn", "tags_empty", `Add up to ${limits.tagCount} tags.`);
    } else if (tags.length < limits.tagCount) {
      push(
        issues,
        "warn",
        "tags_underfilled",
        `Using ${tags.length}/${limits.tagCount} tags — fill unused slots when honest.`,
      );
    } else if (tags.length > limits.tagCount) {
      push(
        issues,
        "error",
        "tags_too_many",
        `At most ${limits.tagCount} tags; got ${tags.length}.`,
      );
    }
    if (limits.tagMaxLen) {
      for (const tag of tags) {
        if (tag.length > limits.tagMaxLen) {
          push(
            issues,
            "error",
            "tag_too_long",
            `Tag "${tag}" exceeds ${limits.tagMaxLen} characters.`,
          );
        }
      }
    }
    const lower = tags.map((t) => t.toLowerCase());
    if (new Set(lower).size !== lower.length) {
      push(issues, "error", "tags_duplicate", "Remove duplicate tags.");
    }
  }

  if (limits.keywordCount !== undefined) {
    const keys = (draft.keywords ?? [])
      .map((k) => String(k).trim())
      .filter(Boolean);
    if (keys.length === 0) {
      push(
        issues,
        "warn",
        "keywords_empty",
        `Add up to ${limits.keywordCount} backend keywords.`,
      );
    } else if (keys.length > limits.keywordCount) {
      push(
        issues,
        "error",
        "keywords_too_many",
        `At most ${limits.keywordCount} keywords; got ${keys.length}.`,
      );
    }
    if (limits.keywordMaxLen) {
      for (const kw of keys) {
        if (kw.length > limits.keywordMaxLen) {
          push(
            issues,
            "error",
            "keyword_too_long",
            `Keyword "${kw}" exceeds ${limits.keywordMaxLen} characters.`,
          );
        }
      }
    }
  }

  if (limits.hookMax !== undefined && draft.hook) {
    const hook = String(draft.hook).trim();
    if (hook.length > limits.hookMax) {
      push(
        issues,
        "warn",
        "hook_long",
        `Hook is ${hook.length} characters; aim under ${limits.hookMax} for on-screen text.`,
      );
    }
  }

  const ok = !issues.some((i) => i.level === "error");
  return { platform, ok, issues };
}

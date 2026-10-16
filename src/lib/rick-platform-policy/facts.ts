/**
 * Pre-submit signals read from FACTS about the thing being submitted, so a caller does not have to know the signal names.
 * Before this, the KDP daily-title cap, TikTok, Reels and app-store rules could only fire if a caller typed the signal by hand,
 * and no caller did.
 */
import type { PlatformId } from "./contracts";

/** New KDP titles allowed per day (Amazon KDP help; see the rule kdp-new-title-cap). */
export const KDP_NEW_TITLES_PER_DAY = 3;

export type SubmissionFacts = {
  /** KDP: titles already submitted in the last 24 hours (this one not counted). */
  kdpTitlesSubmittedLast24h?: number;
  /** Short video: the clip carries another platform's watermark or is a repost of someone else's clip. */
  hasForeignWatermark?: boolean;
  isRepostOfOthersClip?: boolean;
  /** Short video: the same clip, caption or hook posted this many times in the last day. */
  samePostRepeatsLast24h?: number;
  /** Short video: the track is commercial music and the licence for it is recorded. */
  usesCommercialMusic?: boolean;
  musicLicenceRecorded?: boolean;
  /** App stores: data types the app collects, and data types the store listing declares. */
  dataTypesCollected?: string[];
  dataTypesDeclared?: string[];
};

/** More than this many identical posts in a day counts as spam. */
export const MAX_SAME_POST_REPEATS = 2;

function undeclared(collected: string[] | undefined, declared: string[] | undefined): string[] {
  if (!collected) return [];
  const have = new Set((declared ?? []).map((s) => s.trim().toLowerCase()));
  return collected.map((s) => s.trim().toLowerCase()).filter((s) => s && !have.has(s));
}

export function signalsFromFacts(platform: PlatformId, f: SubmissionFacts | undefined): string[] {
  if (!f) return [];
  const out: string[] = [];
  if (platform === "amazon_kdp" && (f.kdpTitlesSubmittedLast24h ?? 0) + 1 > KDP_NEW_TITLES_PER_DAY) out.push("exceeds_daily_title_cap");
  if (platform === "tiktok" || platform === "meta_reels") {
    if (f.hasForeignWatermark) out.push("reposted_watermark_stack");
    if (f.isRepostOfOthersClip) out.push("scraped_feed_repost");
    if ((f.samePostRepeatsLast24h ?? 0) > MAX_SAME_POST_REPEATS) out.push("engagement_bait_spam");
    if (f.usesCommercialMusic && !f.musicLicenceRecorded) out.push("unlicensed_commercial_music");
  }
  if (platform === "apple_app_store" && undeclared(f.dataTypesCollected, f.dataTypesDeclared).length) out.push("privacy_label_mismatch");
  if (platform === "google_play" && undeclared(f.dataTypesCollected, f.dataTypesDeclared).length) out.push("data_safety_mismatch");
  return out;
}

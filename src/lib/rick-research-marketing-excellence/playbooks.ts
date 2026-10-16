import fs from "node:fs";
import path from "node:path";
import type { MarketingPlatform } from "./contracts";
import { playbooksDir } from "./paths";

const BUNDLED: Record<MarketingPlatform, string> = {
  youtube: `# YouTube marketing playbook (living)

## Hook
- First 5 seconds: state the payoff or tension (no slow logos).
- Title = search phrase + specificity; thumbnail readable on mobile.

## Structure
- Pattern interrupt every 20–40s on long form; chapters for retention.
- End screen: one CTA (subscribe or next video), not five.

## Honest marketing
- No misleading claims, bought views, or fake engagement.
- Track each upload in post-metrics ledger after publish gate.

## Refresh
- Re-read platform-policy.md YouTube rows every 90 days.
`,
  youtube_shorts: `# YouTube Shorts playbook (living)

- Vertical 9:16; hook in frame 1; captions on.
- Loop-friendly endings when honest (no fake loops).
- Posting cadence: test 3/week max until results loop has data.
`,
  tiktok: `# TikTok playbook (living)

- Native sound or clear voiceover; on-screen text for silent scrollers.
- 7–15s tests before 60s; trend sounds are leads — verify licensing.
- No bots, no bought views; disclose sponsored content per FTC.
`,
  instagram_reels: `# Instagram Reels playbook (living)

- Cover frame + first line carry the hook; hashtags = niche phrases not spam blocks.
- Link in bio only after publish gate approves destination.
`,
  etsy: `# Etsy marketing playbook (living)

- Title formula from etsy-digital.md teardown template.
- 10-image carousel: context, detail, size proof, license note.
- Sales and coupons only after 14-day experiment baseline exists.
`,
  amazon_kdp: `# Amazon KDP marketing playbook (living)

- Cover + subtitle carry genre promise; look inside must match interior.
- Ads and price changes are spending gates.
`,
  gumroad: `# Gumroad / own-site playbook (living)

- One clear outcome on the hero; email capture = CAN-SPAM compliant gate.
- Affiliate links need FTC disclosure on page.
`,
  local_web: `# Local web + outreach playbook (living)

- Service pages: city + trade in H1; proof = real photos only.
- No cold spam; outreach drafts stay in BUSINESS_PREPARATION until Michael approves send.
`,
};

export function bundledPlaybook(platform: MarketingPlatform): string {
  return BUNDLED[platform];
}

export function syncBundledPlaybooks(hermesHome: string): string[] {
  const dir = playbooksDir(hermesHome);
  fs.mkdirSync(dir, { recursive: true });
  const written: string[] = [];
  for (const [platform, body] of Object.entries(BUNDLED)) {
    const file = path.join(dir, `${platform}.md`);
    if (!fs.existsSync(file)) {
      fs.writeFileSync(file, body.trim() + "\n");
      written.push(file);
    }
  }
  return written;
}

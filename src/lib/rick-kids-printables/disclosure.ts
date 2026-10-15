/**
 * Etsy + Teachers Pay Teachers AI-assisted content disclosure records.
 */
import type { ArtProvenance, MarketplaceAiDisclosure } from "./contracts";

export function buildMarketplaceAiDisclosure(opts: {
  pagesProvenance: ArtProvenance[];
  titleHasAiAssist?: boolean;
  now?: Date;
}): MarketplaceAiDisclosure {
  const hasOllama = opts.pagesProvenance.some((p) => p === "ollama_local");
  const allSelf =
    opts.pagesProvenance.length > 0 &&
    opts.pagesProvenance.every((p) => p === "self_made" || p === "fixture");
  const aiGeneratedImages = hasOllama || Boolean(opts.titleHasAiAssist);
  const aiGeneratedText = false;
  const humanEdited = true;
  const imageLine = allSelf && !hasOllama
    ? "Printable pages are self-made/procedural for this draft (no generative image API)."
    : aiGeneratedImages
      ? "Printable art may include AI-assisted images generated with local/Ollama tools per Rick policy."
      : "Printable art is procedural/self-made for this draft; no cloud image model used.";
  const etsyStatement = [
    imageLine,
    "Listing copy drafted with Rick; Michael reviews before any Etsy publish.",
    "DRAFT ONLY — not listed on Etsy.",
  ].join(" ");
  const tptStatement = [
    imageLine,
    "Product description drafted with Rick; Michael reviews before any TPT upload.",
    "DRAFT ONLY — not uploaded to Teachers Pay Teachers.",
  ].join(" ");
  return {
    schemaVersion: 1,
    aiGeneratedImages,
    aiGeneratedText,
    humanEdited,
    productionArtPolicy: "local_or_licensed_only",
    etsyStatement,
    tptStatement,
    recordedAt: (opts.now || new Date()).toISOString(),
  };
}

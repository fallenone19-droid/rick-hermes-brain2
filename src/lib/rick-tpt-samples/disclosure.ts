import type { ArtProvenance, MarketplaceAiDisclosure } from "./contracts";

export function buildMarketplaceAiDisclosure(opts: {
  pagesProvenance: ArtProvenance[];
  now?: Date;
}): MarketplaceAiDisclosure {
  const hasOllama = opts.pagesProvenance.some((p) => p === "ollama_local");
  const allSelf =
    opts.pagesProvenance.length > 0 &&
    opts.pagesProvenance.every((p) => p === "self_made" || p === "fixture");
  const aiGeneratedImages = hasOllama;
  const imageLine = allSelf && !hasOllama
    ? "Printable pages are self-made/procedural for this draft (no generative image API)."
    : aiGeneratedImages
      ? "Printable art may include AI-assisted images generated with local/Ollama tools per Rick policy."
      : "Printable art is procedural/self-made for this draft; no cloud image model used.";
  const tptStatement = [
    imageLine,
    "Product description drafted with Rick; Michael reviews before any TPT upload.",
    "DRAFT ONLY — not uploaded to Teachers Pay Teachers.",
  ].join(" ");
  return {
    schemaVersion: 1,
    aiGeneratedImages,
    aiGeneratedText: false,
    humanEdited: true,
    productionArtPolicy: "local_or_licensed_only",
    tptStatement,
    recordedAt: (opts.now || new Date()).toISOString(),
  };
}

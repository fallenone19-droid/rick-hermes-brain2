export type KidsPuzzleReskin = {
  schemaVersion: number;
  appTitle: string;
  tagline: string;
  tiles: string[];
  shapes: { id: string; label: string }[];
  colors: Record<string, string>;
  monetization: {
    mode: "paid" | "one_time_unlock";
    priceHintUsd: number;
    freeGames: string[];
    lockedGames: string[];
  };
};

export type BuildKidsPuzzleResult =
  | { status: "OK"; outputDir: string; reskinFile: string }
  | { status: "FAIL"; error: string };

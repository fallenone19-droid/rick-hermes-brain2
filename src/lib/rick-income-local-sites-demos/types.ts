export const LOCAL_SITES_DEMOS_ROADMAP_ITEM = "income-local-sites-demos";
export const LOCAL_SITES_DEMOS_SOURCE = "01 Human/Goals.md";

export type LocalSiteService = {
  title: string;
  blurb: string;
};

export type LocalSiteProspect = {
  prospectId: string;
  /** Public-safe label for demos (codename or trade label — never legal name in git fixtures). */
  displayName: string;
  trade: string;
  demoSlug: string;
  heroHeadline: string;
  tagline: string;
  cityRegion: string;
  phoneDisplay: string;
  services: LocalSiteService[];
  brand: {
    primary: string;
    accent: string;
    surface: string;
    text: string;
  };
};

export type LocalSitesResearchBundle = {
  schemaVersion: 1;
  roadmapItem: string;
  taskId?: string;
  updatedAt?: string;
  prospects: LocalSiteProspect[];
};

export type BuildDemosResult = {
  status: "OK" | "FAIL";
  outputDir: string;
  built: string[];
  error?: string;
};

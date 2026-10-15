/**
 * Cloud workers wrote parallel skill notes in the repo (PRs 583, 584, 592, 605) because the gold-standard playbooks lived
 * only on the PC. The playbooks now live in the repo; workers merge into them instead of writing a second note.
 */
export const SKILLS_FOLDER = "RickVault/07 Knowledge/Skills";

export const WORKER_SKILLS_SOURCE_RULE = [
  `Skill notes rule: the playbooks are in ${SKILLS_FOLDER}/ (read README.md, _SKILL-NOTE-TEMPLATE.md and research-method.md there first). If a note for your area already exists (for example etsy-digital.md, local-business.md, websites.md), MERGE your findings into its matching sections, keep what is there, and add a row to its Update log.`,
  "Do not create a second note for the same area (no <area>-research.md or <area>-notes.md) and never overwrite a playbook with a shorter version. If no note exists yet, create <area>.md from the template. Put real results only in section 9; research goes in the other sections with a source, a date and a confidence label.",
].join("\n");

import { readRoadmapList, syncRoadmapMd } from "/home/omni/rick-w-oai/control-center/lib/roadmap-list.js";
const list = readRoadmapList();
console.log(JSON.stringify(syncRoadmapMd(list)));
console.log(list.rows.slice(0, 12).map((r) => `${r.n}. [${r.groupLabel}] ${r.item.slice(0, 44)} - ${r.stageLabel}`).join("\n"));

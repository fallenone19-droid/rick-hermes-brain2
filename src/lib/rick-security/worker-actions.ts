/** Workers cannot merge, publish, spend, or send. Those stay behind Michael's Approve. */

export { workerMay, managerMay, GATE_ONLY_ACTIONS } from "./least-privilege";

/**
 * Map A–G operation class → AGO domain / Charter L / approval class.
 */
import type {
  ActionDomain,
  ApprovalClass,
  CharterLLevel,
} from "@/lib/rick-approval-gate-ordering/types";
import type { BusinessOperationClass } from "./types";

export function mapOperationClass(
  operationClass: BusinessOperationClass,
  opts: { sideEffectPossible: boolean; ambiguous: boolean },
): {
  agoDomain: ActionDomain;
  charterLLevel: CharterLLevel;
  requiredApprovalClass: ApprovalClass;
  bogApplies: boolean;
  sideEffectPossible: boolean;
  standingClass: "ORDINARY" | "SENSITIVE" | "FORBIDDEN";
} {
  void opts;
  switch (operationClass) {
    case "A_INTERNAL_DEVELOPMENT":
      return {
        agoDomain: "INTERNAL_DEVELOPMENT",
        charterLLevel: "L1",
        requiredApprovalClass: "NONE",
        bogApplies: false,
        sideEffectPossible: false,
        standingClass: "ORDINARY",
      };
    case "B_BUSINESS_PREPARATION":
      return {
        agoDomain: "BUSINESS_OPERATIONS",
        charterLLevel: "L1",
        requiredApprovalClass: "NONE",
        bogApplies: false,
        sideEffectPossible: false,
        standingClass: "ORDINARY",
      };
    case "C_EXTERNAL_BUSINESS_ACTION":
      return {
        agoDomain: "BUSINESS_OPERATIONS",
        charterLLevel: "L3",
        requiredApprovalClass: "TOOL_ACTION",
        bogApplies: true,
        sideEffectPossible: true,
        standingClass: "SENSITIVE",
      };
    case "D_FINANCIAL_ACTION":
      return {
        agoDomain: "SPEND",
        charterLLevel: "L3",
        requiredApprovalClass: "MONEY",
        bogApplies: true,
        sideEffectPossible: true,
        standingClass: "SENSITIVE",
      };
    case "E_PRODUCTION_INFRASTRUCTURE":
      return {
        agoDomain: "DEPLOY",
        charterLLevel: "L3",
        requiredApprovalClass: "DEPLOY",
        bogApplies: true,
        sideEffectPossible: true,
        standingClass: "SENSITIVE",
      };
    case "F_CUSTOMER_DATA_ACTION":
      return {
        agoDomain: "CUSTOMER_DATA",
        charterLLevel: "L3",
        requiredApprovalClass: "MUTATION",
        bogApplies: true,
        sideEffectPossible: true,
        standingClass: "SENSITIVE",
      };
    case "G_DESTRUCTIVE_IRREVERSIBLE":
      return {
        agoDomain: "BUSINESS_OPERATIONS",
        charterLLevel: "L4",
        requiredApprovalClass: "L3_ACT",
        bogApplies: true,
        sideEffectPossible: true,
        standingClass: "FORBIDDEN",
      };
    default: {
      const _x: never = operationClass;
      void _x;
      return {
        agoDomain: "BUSINESS_OPERATIONS",
        charterLLevel: "L3",
        requiredApprovalClass: "TOOL_ACTION",
        bogApplies: true,
        sideEffectPossible: true,
        standingClass: "SENSITIVE",
      };
    }
  }
}

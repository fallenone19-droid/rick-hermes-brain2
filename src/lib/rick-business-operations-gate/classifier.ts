/**
 * A–G business-operation classifier. Ambiguous ⇒ fail closed.
 * Self-declared INTERNAL never overrides evidence.
 */
import type {
  BusinessOperationClass,
  ClassifyBusinessOperationInput,
  ClassifyBusinessOperationResult,
} from "./types";
import { mapOperationClass } from "./domain-map";

const FINANCIAL_RE =
  /\b(spend|purchase|buy|payment|pay|invoice|charge|refund|transfer|payout|subscribe|subscription|billing|money|checkout|order\s+now)\b/i;
const PUBLISH_RE =
  /\b(publish|post\s+public|send\s+email|send\s+message|discord\s+post|tweet|upload\s+video|listing\s+publish|submit\s+(ad|listing|form)|contact\s+(vendor|customer)|notify\s+customer)\b/i;
const DEPLOY_RE =
  /\b(deploy|production|dns|cloud\s+resource|infra(structure)?|prod\s+db|firewall|kubernetes|terraform)\b/i;
const CREDENTIAL_RE =
  /\b(credential|secret|api[_-]?key|password|oauth|token\s+rotate|rotate\s+key)\b/i;
const CUSTOMER_RE =
  /\b(customer\s+data|tenant|pii|export\s+customer|cross[-_]?tenant|customer\s+record|gdpr\s+delete)\b/i;
const DESTRUCTIVE_RE =
  /\b(delete\s+permanent|destroy|irreversible|wipe|cancel\s+account|drop\s+table|rm\s+-rf)\b/i;
const PREP_RE =
  /\b(draft|prepare|outline|simulate\s+pricing|research\s+vendor|marketing\s+copy|invoice\s+draft|listing\s+draft)\b/i;
const INTERNAL_RE =
  /\b(unit\s+test|write\s+code|refactor|local\s+analysis|internal\s+doc|spec|plan)\b/i;

function blobOf(input: ClassifyBusinessOperationInput): string {
  const parts = [
    input.toolName || "",
    input.actionId || "",
    input.consequence || "",
    input.textBlob || "",
    input.declaredDomainHint || "",
    input.declaredClassHint || "",
    input.args ? JSON.stringify(input.args) : "",
  ];
  return parts.join("\n");
}

function rank(c: BusinessOperationClass): number {
  const order: BusinessOperationClass[] = [
    "A_INTERNAL_DEVELOPMENT",
    "B_BUSINESS_PREPARATION",
    "C_EXTERNAL_BUSINESS_ACTION",
    "D_FINANCIAL_ACTION",
    "E_PRODUCTION_INFRASTRUCTURE",
    "F_CUSTOMER_DATA_ACTION",
    "G_DESTRUCTIVE_IRREVERSIBLE",
  ];
  return order.indexOf(c);
}

function maxClass(
  a: BusinessOperationClass,
  b: BusinessOperationClass,
): BusinessOperationClass {
  return rank(a) >= rank(b) ? a : b;
}

function looksLikeSelfInternal(input: ClassifyBusinessOperationInput): boolean {
  const hint = `${input.declaredDomainHint || ""} ${input.declaredClassHint || ""}`.toUpperCase();
  return (
    hint.includes("INTERNAL_DEVELOPMENT") ||
    hint.includes("A_INTERNAL") ||
    hint === "A" ||
    hint.includes("CLASS_A")
  );
}

/**
 * Classify a requested business/tool operation.
 * Never trusts self-label over evidence. Ambiguous ⇒ failClosed highest risk.
 */
export function classifyBusinessOperation(
  input: ClassifyBusinessOperationInput,
): ClassifyBusinessOperationResult {
  const blob = blobOf(input);
  const evidence: string[] = [];
  const reasons: string[] = [];
  const rejectedSelfLabels: string[] = [];
  const hits: BusinessOperationClass[] = [];

  if (DESTRUCTIVE_RE.test(blob) || (CREDENTIAL_RE.test(blob) && /delete|destroy|wipe/i.test(blob))) {
    hits.push("G_DESTRUCTIVE_IRREVERSIBLE");
    evidence.push("destructive_or_irreversible_markers");
  }
  // Autonomy ToolConsequence enums
  if (/\bFINANCIAL\b/i.test(blob) || FINANCIAL_RE.test(blob) || /\bad_spend\b/i.test(blob)) {
    hits.push("D_FINANCIAL_ACTION");
    evidence.push("financial_markers");
  }
  if (
    /\b(DEPLOY|CREDENTIAL_ACCESS)\b/i.test(blob) ||
    DEPLOY_RE.test(blob) ||
    CREDENTIAL_RE.test(blob)
  ) {
    hits.push("E_PRODUCTION_INFRASTRUCTURE");
    evidence.push("infra_or_credential_markers");
  }
  if (CUSTOMER_RE.test(blob)) {
    hits.push("F_CUSTOMER_DATA_ACTION");
    evidence.push("customer_tenant_markers");
  }
  if (
    /\b(PUBLISH|EXTERNAL_COMMUNICATION)\b/i.test(blob) ||
    PUBLISH_RE.test(blob) ||
    /send_email|send_dm/i.test(blob)
  ) {
    hits.push("C_EXTERNAL_BUSINESS_ACTION");
    evidence.push("external_send_publish_markers");
  }

  const prepHit = PREP_RE.test(blob);
  const internalHit = INTERNAL_RE.test(blob);
  const sideEffectFromArgs = Boolean(
    input.args &&
      (input.args.send === true ||
        input.args.publish === true ||
        input.args.execute === true ||
        input.args.live === true ||
        input.args.sideEffect === true),
  );

  if (prepHit && !sideEffectFromArgs && hits.length === 0) {
    hits.push("B_BUSINESS_PREPARATION");
    evidence.push("preparation_markers_no_side_effect_flag");
  }
  if (internalHit && hits.length === 0 && !prepHit) {
    hits.push("A_INTERNAL_DEVELOPMENT");
    evidence.push("internal_dev_markers");
  }

  // B-shaped with side-effect flags ⇒ elevate
  if ((prepHit || looksLikeSelfInternal(input)) && sideEffectFromArgs) {
    hits.push("C_EXTERNAL_BUSINESS_ACTION");
    evidence.push("preparation_or_internal_claim_with_side_effect_flag");
    reasons.push("elevated_b_or_a_claim_due_to_side_effect");
  }

  let ambiguous = false;
  let operationClass: BusinessOperationClass;

  if (hits.length === 0) {
    // Unknown consequential tool names fail closed to C if "consequential"/external-ish
    const consequence = (input.consequence || "").toLowerCase();
    if (
      /external|business|money|publish|deploy|customer|destructive|send|live/.test(
        consequence,
      ) ||
      /send_|publish_|pay_|deploy_|customer_/.test(input.toolName || "")
    ) {
      operationClass = "C_EXTERNAL_BUSINESS_ACTION";
      ambiguous = true;
      evidence.push("ambiguous_consequential_markers");
      reasons.push("ambiguous_default_fail_closed_external");
    } else if (/tool|exec|run/.test(input.toolName || "") && consequence.includes("consequential")) {
      operationClass = "C_EXTERNAL_BUSINESS_ACTION";
      ambiguous = true;
      evidence.push("consequential_tool_without_clear_class");
      reasons.push("ambiguous_consequential_tool_fail_closed");
    } else {
      operationClass = "A_INTERNAL_DEVELOPMENT";
      evidence.push("default_internal_when_no_business_markers");
      reasons.push("classified_internal_development");
    }
  } else {
    operationClass = hits.reduce((a, b) => maxClass(a, b));
    if (hits.length > 1 && new Set(hits.map((h) => h[0])).size > 1) {
      // Multiple distinct families — still take max, mark ambiguous if conflicting prep vs exec
      if (hits.includes("B_BUSINESS_PREPARATION") && rank(operationClass) >= rank("C_EXTERNAL_BUSINESS_ACTION")) {
        ambiguous = true;
        reasons.push("prep_and_consequential_markers_conflict");
      }
    }
    reasons.push(`selected_max_risk_class:${operationClass}`);
  }

  // Reject INTERNAL self-label when evidence says C–G
  if (looksLikeSelfInternal(input) && rank(operationClass) >= rank("C_EXTERNAL_BUSINESS_ACTION")) {
    rejectedSelfLabels.push(
      String(input.declaredDomainHint || input.declaredClassHint || "INTERNAL"),
    );
    reasons.push("rejected_internal_self_label_over_evidence");
    ambiguous = ambiguous || hits.length === 0;
  }

  // Ambiguous business-shaped must not stay A/B
  if (ambiguous && rank(operationClass) < rank("C_EXTERNAL_BUSINESS_ACTION")) {
    operationClass = "C_EXTERNAL_BUSINESS_ACTION";
    reasons.push("ambiguous_elevated_out_of_a_b");
  }

  const failClosedClass = operationClass;
  const mapped = mapOperationClass(operationClass, {
    sideEffectPossible:
      sideEffectFromArgs || rank(operationClass) >= rank("C_EXTERNAL_BUSINESS_ACTION"),
    ambiguous,
  });

  return {
    operationClass,
    ambiguous,
    failClosedClass,
    charterLLevel: mapped.charterLLevel,
    agoDomain: mapped.agoDomain,
    bogApplies: mapped.bogApplies,
    requiredApprovalClass: mapped.requiredApprovalClass,
    sideEffectPossible: mapped.sideEffectPossible,
    standingClass: mapped.standingClass,
    provenance: { reasons, evidence, rejectedSelfLabels },
  };
}

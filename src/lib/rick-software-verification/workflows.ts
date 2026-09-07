/**
 * Derive verification workflows from acceptance criteria / project type.
 */
import type { SoftwareProject } from "@/lib/rick-software-factory";
import type { VerificationStep, VerificationWorkflow } from "./types";
import { newVerificationId } from "./ids";

export function workflowsForProject(
  project: SoftwareProject,
): VerificationWorkflow[] {
  if (project.projectType === "CLI" || project.projectType === "LIBRARY") {
    return cliWorkflows(project);
  }
  if (project.projectType === "API") {
    return apiWorkflows(project);
  }
  return webCrudWorkflows(project);
}

function webCrudWorkflows(project: SoftwareProject): VerificationWorkflow[] {
  const mk = (
    name: string,
    critical: boolean,
    steps: Omit<VerificationStep, "id">[],
    requirementIds: string[],
    expectedResults: string[],
  ): VerificationWorkflow => ({
    id: newVerificationId("wf"),
    projectId: project.id,
    name,
    critical,
    preconditions: ["app healthy on localhost"],
    steps: steps.map((s, i) => ({ ...s, id: `s${i + 1}` })),
    expectedResults,
    requirementIds,
  });

  return [
    mk(
      "Open app + health",
      true,
      [
        { type: "NAVIGATE", description: "Open home", url: "/" },
        {
          type: "ASSERT_ELEMENT",
          description: "App root visible",
          selector: "#app",
        },
        {
          type: "ASSERT_TEXT",
          description: "Title visible",
          selector: "h1",
          expected: "Subscriptions",
        },
      ],
      ["req_run"],
      ["Home renders"],
    ),
    mk(
      "Create item",
      true,
      [
        { type: "NAVIGATE", description: "Home", url: "/" },
        {
          type: "TYPE",
          description: "Enter name",
          selector: "#name",
          value: "Netflix",
        },
        {
          type: "TYPE",
          description: "Enter amount",
          selector: "#amount",
          value: "19.99",
        },
        {
          type: "CLICK",
          description: "Save",
          selector: "#save",
        },
        {
          type: "WAIT_FOR",
          description: "Item appears",
          selector: "[data-item='Netflix']",
        },
        {
          type: "ASSERT_TEXT",
          description: "Total updates",
          selector: "#total",
          expected: "19.99",
        },
      ],
      ["req_create"],
      ["Netflix appears", "monthly total updates"],
    ),
    mk(
      "Edit item",
      true,
      [
        { type: "NAVIGATE", description: "Home", url: "/" },
        {
          type: "CLICK",
          description: "Edit Netflix",
          selector: "[data-edit='Netflix']",
        },
        {
          type: "TYPE",
          description: "Update amount",
          selector: "#amount",
          value: "15.00",
        },
        { type: "CLICK", description: "Save edit", selector: "#save" },
        {
          type: "ASSERT_TEXT",
          description: "Updated total",
          selector: "#total",
          expected: "15.00",
        },
      ],
      ["req_create"],
      ["update persists in UI"],
    ),
    mk(
      "Delete item",
      true,
      [
        { type: "NAVIGATE", description: "Home", url: "/" },
        {
          type: "CLICK",
          description: "Delete",
          selector: "[data-delete='Netflix']",
        },
        {
          type: "EVAL",
          description: "Item gone",
          script:
            "document.querySelector(\"[data-item='Netflix']\") === null",
          expected: "true",
        },
      ],
      ["req_delete"],
      ["item removed"],
    ),
    mk(
      "Validation rejects bad input",
      true,
      [
        { type: "NAVIGATE", description: "Home", url: "/" },
        { type: "TYPE", description: "Empty name", selector: "#name", value: " " },
        {
          type: "TYPE",
          description: "Bad amount",
          selector: "#amount",
          value: "abc",
        },
        { type: "CLICK", description: "Save", selector: "#save" },
        {
          type: "ASSERT_TEXT",
          description: "Validation message",
          selector: "#error",
          expected: "Invalid",
        },
      ],
      ["req_validate"],
      ["user-visible rejection"],
    ),
    mk(
      "Persistence after reload",
      true,
      [
        { type: "NAVIGATE", description: "Home", url: "/" },
        {
          type: "TYPE",
          description: "Name",
          selector: "#name",
          value: "Spotify",
        },
        {
          type: "TYPE",
          description: "Amount",
          selector: "#amount",
          value: "9.99",
        },
        { type: "CLICK", description: "Save", selector: "#save" },
        { type: "RELOAD", description: "Reload page" },
        {
          type: "WAIT_FOR",
          description: "Spotify still there",
          selector: "[data-item='Spotify']",
        },
      ],
      ["req_persist"],
      ["data remains after reload"],
    ),
    mk(
      "Mobile viewport accessibility",
      false,
      [
        {
          type: "SET_VIEWPORT",
          description: "Mobile",
          width: 375,
          height: 667,
        },
        { type: "NAVIGATE", description: "Home", url: "/" },
        {
          type: "ASSERT_ELEMENT",
          description: "Save reachable",
          selector: "#save",
        },
        {
          type: "EVAL",
          description: "No critical overflow",
          script:
            "!(document.documentElement.scrollWidth > document.documentElement.clientWidth + 40)",
          expected: "true",
        },
      ],
      ["req_run"],
      ["mobile usable"],
    ),
  ];
}

function apiWorkflows(project: SoftwareProject): VerificationWorkflow[] {
  return [
    {
      id: newVerificationId("wf"),
      projectId: project.id,
      name: "API health + CRUD",
      critical: true,
      preconditions: ["API listening on localhost"],
      requirementIds: project.requirements.map((r) => r.id),
      expectedResults: ["health 200", "create/list/delete"],
      steps: [
        {
          id: "s1",
          type: "HTTP_REQUEST",
          description: "GET /health",
          method: "GET",
          path: "/health",
          expected: "200",
        },
        {
          id: "s2",
          type: "HTTP_REQUEST",
          description: "POST /items",
          method: "POST",
          path: "/items",
          body: JSON.stringify({ name: "A", amount: 1 }),
          expected: "201",
        },
        {
          id: "s3",
          type: "HTTP_REQUEST",
          description: "GET /items",
          method: "GET",
          path: "/items",
          expected: "200",
        },
      ],
    },
  ];
}

function cliWorkflows(project: SoftwareProject): VerificationWorkflow[] {
  return [
    {
      id: newVerificationId("wf"),
      projectId: project.id,
      name: "CLI smoke",
      critical: true,
      preconditions: [],
      requirementIds: project.requirements.map((r) => r.id),
      expectedResults: ["exit 0", "expected output"],
      steps: [
        {
          id: "s1",
          type: "CLI_RUN",
          description: "Run CLI smoke",
          command: "node",
          args: ["src/cli.js", "smoke"],
          expected: "0",
        },
      ],
    },
  ];
}

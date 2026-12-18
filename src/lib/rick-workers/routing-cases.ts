/**
 * Labelled everyday tasks for the worker router: what a person would type to Rick, and which kind of worker should get it.
 * "ASK" means the wording does not say enough, so Rick must ask instead of guessing. Used by routing-accuracy.test.ts.
 * Written by hand from how Michael talks to Rick and from the router's first failures; grow it whenever Rick misroutes a real task.
 */
import type { WorkerType } from "./types";

export type RoutingCase = { task: string; expect: WorkerType | "ASK" };

export const ROUTING_CASES: RoutingCase[] = [
  // coding
  { task: "Build me a calculator app for Windows", expect: "CODING" },
  { task: "Write a script that renames my files", expect: "CODING" },
  { task: "Find out what is wrong with the login page and fix the bug", expect: "CODING" },
  { task: "Make the app faster", expect: "CODING" },
  { task: "Review this code for security problems", expect: "CODING" },
  { task: "Analyze the competitor code and implement the same feature", expect: "CODING" },
  { task: "Refactor the settings module and keep the tests green", expect: "CODING" },
  { task: "Add a dark mode toggle to the website", expect: "CODING" },
  { task: "Create a Python program that converts PDFs to text", expect: "CODING" },
  { task: "The checkout button crashes on mobile, fix it", expect: "CODING" },
  { task: "Add an API endpoint that returns the order list", expect: "CODING" },
  { task: "Write unit tests for the invoice parser", expect: "CODING" },
  { task: "Make a Discord bot that posts the daily summary", expect: "CODING" },
  { task: "Build a tool that researches competitors every week", expect: "CODING" },
  // verification
  { task: "Check that the site still works after the update", expect: "VERIFICATION" },
  { task: "Run the test suite and tell me what fails", expect: "VERIFICATION" },
  { task: "Verify the new signup flow end to end", expect: "VERIFICATION" },
  { task: "Make sure the calculator still adds correctly after the change", expect: "VERIFICATION" },
  { task: "Do an acceptance check on the Etsy listing page", expect: "VERIFICATION" },
  { task: "Smoke test the app on the phone emulator", expect: "VERIFICATION" },
  // research
  { task: "Research competitors for printable planners on Etsy", expect: "RESEARCH" },
  { task: "Find out what the sources say about the KDP royalty change", expect: "RESEARCH" },
  { task: "Look up the current trend for kids puzzle books", expect: "RESEARCH" },
  { task: "Learn about ethical hacking", expect: "RESEARCH" },
  { task: "Investigate why people refund digital downloads", expect: "RESEARCH" },
  { task: "Research how to build an app", expect: "RESEARCH" },
  { task: "Don't write any code, just research the market for planners", expect: "RESEARCH" },
  // writing
  { task: "Write chapter 3 of the activity book", expect: "WRITING" },
  { task: "Draft a reply to the customer who asked for a refund", expect: "WRITING" },
  { task: "Write a product description for the planner listing", expect: "WRITING" },
  { task: "Proofread the README and fix the grammar", expect: "WRITING" },
  { task: "Draft a newsletter for this week's launch", expect: "WRITING" },
  { task: "Write the documentation for the control center setup", expect: "WRITING" },
  { task: "Rewrite my About page so it sounds friendlier", expect: "WRITING" },
  { task: "Write the chapter, no images needed", expect: "WRITING" },
  // analysis
  { task: "Compare these two business ideas and tell me which is better", expect: "ANALYSIS" },
  { task: "Rank the opportunity list by expected profit", expect: "ANALYSIS" },
  { task: "Analyze last month's sales and tell me what to do next", expect: "ANALYSIS" },
  { task: "Should I focus on Etsy or KDP? Give me pros and cons", expect: "ANALYSIS" },
  { task: "Synthesize the research notes into a one-page strategy", expect: "ANALYSIS" },
  // media
  { task: "Make a thumbnail for my YouTube short", expect: "MEDIA" },
  { task: "Design a logo for the new shop", expect: "MEDIA" },
  { task: "Edit the video and add captions", expect: "MEDIA" },
  { task: "Generate a cover image for the coloring book", expect: "MEDIA" },
  { task: "Create a voiceover for the intro", expect: "MEDIA" },
  { task: "Render a 10 second animation of the logo", expect: "MEDIA" },
  // not enough to go on: ask, do not guess
  { task: "Make it better", expect: "ASK" },
  { task: "Do the thing we talked about yesterday", expect: "ASK" },
  { task: "Fix it", expect: "ASK" },
  { task: "Help me with my shop", expect: "ASK" },
  { task: "Rick, are you there?", expect: "ASK" },
];

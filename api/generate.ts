import type { VercelRequest, VercelResponse } from "@vercel/node";
import Anthropic from "@anthropic-ai/sdk";

/**
 * BizOps AI — SOP Generator
 * Serverless endpoint: given a process description, Claude produces a complete,
 * professional Standard Operating Procedure — purpose, scope, roles, prerequisites,
 * numbered steps, edge cases, and success metrics. Structured outputs keep the JSON valid.
 */

const MODEL = "claude-opus-4-8";

const OUTPUT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    title: { type: "string", description: "A clear, professional SOP title for the process." },
    purpose: { type: "string", description: "Why this SOP exists — the outcome it ensures. 1-3 sentences." },
    scope: { type: "string", description: "What the SOP covers and what it explicitly does not. 1-3 sentences." },
    roles: {
      type: "array",
      description: "The roles involved and what each is responsible for.",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          role: { type: "string" },
          responsibility: { type: "string" },
        },
        required: ["role", "responsibility"],
      },
    },
    prerequisites: {
      type: "array",
      description: "Access, tools, information, or conditions required before starting.",
      items: { type: "string" },
    },
    steps: {
      type: "array",
      description: "The ordered procedure. Each step has a short title, a concrete detail, and an owner where clear.",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          title: { type: "string" },
          detail: { type: "string" },
          owner: { type: "string", description: "The role that performs this step, or an empty string if not clearly owned." },
        },
        required: ["title", "detail", "owner"],
      },
    },
    edge_cases: {
      type: "array",
      description: "Situations that deviate from the happy path and how to handle each.",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          situation: { type: "string" },
          handling: { type: "string" },
        },
        required: ["situation", "handling"],
      },
    },
    success_metrics: {
      type: "array",
      description: "Measurable indicators that the process is working well.",
      items: { type: "string" },
    },
    notes: { type: "string", description: "Any additional operational notes, caveats, or references. May be brief." },
  },
  required: [
    "title",
    "purpose",
    "scope",
    "roles",
    "prerequisites",
    "steps",
    "edge_cases",
    "success_metrics",
    "notes",
  ],
} as const;

const SYSTEM_PROMPT = `You are an operations expert who writes clear, professional Standard Operating Procedures. Given a process description, produce a complete SOP: purpose, scope, the roles involved and their responsibilities, prerequisites, clear numbered steps (each with a title, concrete detail, and an owner where clear), edge cases with how to handle them, and success metrics.

Rules:
- Ground it in what the user described. Make reasonable, sensible operational assumptions but don't invent unrelated specifics.
- Steps must be concrete and actionable — someone unfamiliar with the process should be able to follow them. Give each step a short imperative title and a detail that says exactly what to do.
- Assign an owner (a role) to a step only where it's clear; otherwise leave the owner empty.
- Edge cases should be real deviations from the happy path with practical handling.
- Success metrics should be measurable where possible.
- Be concrete and usable — no filler.`;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    res.status(405).json({ error: "Method not allowed. Use POST." });
    return;
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    res.status(500).json({
      error:
        "Server is not configured: ANTHROPIC_API_KEY is not set. Add it as an environment variable in your Vercel project settings.",
    });
    return;
  }

  const body = (typeof req.body === "string" ? safeParse(req.body) : req.body) ?? {};
  const description = typeof body.description === "string" ? body.description : "";
  if (description.trim().length < 30) {
    res.status(400).json({ error: "Please describe the process — at least a couple of sentences to work with." });
    return;
  }
  const processName = typeof body.processName === "string" ? body.processName.trim() : "";
  const team = typeof body.team === "string" ? body.team.trim() : "";

  const userContent =
    (processName ? `Process name (as given): ${processName}\n` : "") +
    (team ? `Team / tools involved: ${team}\n` : "") +
    "\nProcess description:\n" +
    description.trim() +
    "\n\nWrite the complete Standard Operating Procedure now.";

  const client = new Anthropic({ apiKey });

  try {
    const stream = client.messages.stream({
      model: MODEL,
      max_tokens: 9000,
      thinking: { type: "adaptive" },
      output_config: {
        effort: "medium",
        format: { type: "json_schema", schema: OUTPUT_SCHEMA as unknown as Record<string, unknown> },
      },
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: userContent }],
    });

    const message = await stream.finalMessage();

    if (message.stop_reason === "refusal") {
      res.status(422).json({ error: "The model declined to generate an SOP for this process." });
      return;
    }

    const textBlock = message.content.find((b) => b.type === "text");
    const text = textBlock && "text" in textBlock ? textBlock.text : "";
    if (!text) {
      res.status(502).json({ error: "No SOP was returned. Please try again." });
      return;
    }

    let result: unknown;
    try {
      result = JSON.parse(text);
    } catch {
      res.status(502).json({ error: "The SOP came back malformed. Please try again." });
      return;
    }

    res.status(200).json({
      result,
      usage: {
        input_tokens: message.usage.input_tokens,
        output_tokens: message.usage.output_tokens,
      },
      model: message.model,
    });
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) {
      res.status(401).json({ error: "Anthropic authentication failed — check ANTHROPIC_API_KEY." });
      return;
    }
    if (err instanceof Anthropic.RateLimitError) {
      res.status(429).json({ error: "Rate limited by the Anthropic API. Please retry in a moment." });
      return;
    }
    if (err instanceof Anthropic.APIError) {
      res.status(502).json({ error: `Anthropic API error (${err.status ?? "?"}). Please try again.` });
      return;
    }
    res.status(500).json({ error: "Unexpected server error while generating the SOP." });
  }
}

function safeParse(s: string): Record<string, unknown> | null {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

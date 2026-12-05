import Anthropic from "@anthropic-ai/sdk";
import { claudeClientFromEnv, usesGateway } from "@/server/llm/anthropic";

export type ModelBlock = { type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: unknown };
export type ToolResultBlock = { type: "tool_result"; tool_use_id: string; content: string; is_error?: boolean };
export type ModelMessage =
  | { role: "user"; content: string | ToolResultBlock[] }
  | { role: "assistant"; content: ModelBlock[] };

export interface ModelTool {
  name: string;
  description: string;
  input_schema: { type: "object"; properties: Record<string, unknown>; required?: string[] };
}

export interface ModelRequest {
  model: string;
  system: string;
  messages: ModelMessage[];
  tools?: ModelTool[];
  /** Force a specific tool (used for structured outputs). */
  toolChoice?: string;
  maxTokens: number;
  signal?: AbortSignal;
}

export interface ModelResponse {
  content: ModelBlock[];
  stopReason: string | null;
  usage: { inputTokens: number; outputTokens: number };
}

/** The narrow slice of the Messages API the swarm uses, so tests can script it. */
export interface ModelClient {
  create(req: ModelRequest): Promise<ModelResponse>;
}

export class AnthropicModelClient implements ModelClient {
  private readonly client: Anthropic;
  /** Gateways like OpenRouter reject a forced tool_choice; there we let the model pick (one tool offered). */
  private readonly forceTool: boolean;
  constructor(client: Anthropic | string, opts: { forceTool?: boolean } = {}) {
    this.client = typeof client === "string" ? new Anthropic({ apiKey: client, maxRetries: 1, timeout: 30_000 }) : client;
    this.forceTool = opts.forceTool ?? true;
  }

  async create(req: ModelRequest): Promise<ModelResponse> {
    const res = await this.client.messages.create(
      {
        model: req.model,
        system: req.system,
        max_tokens: req.maxTokens,
        messages: req.messages as Anthropic.MessageParam[],
        ...(req.tools ? { tools: req.tools as Anthropic.Tool[] } : {}),
        ...(req.toolChoice && this.forceTool ? { tool_choice: { type: "tool" as const, name: req.toolChoice } } : {}),
      },
      { signal: req.signal },
    );
    const content: ModelBlock[] = [];
    for (const b of res.content) {
      if (b.type === "text") content.push({ type: "text", text: b.text });
      else if (b.type === "tool_use") content.push({ type: "tool_use", id: b.id, name: b.name, input: b.input });
    }
    return {
      content,
      stopReason: res.stop_reason,
      usage: { inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens },
    };
  }
}

/** Counts calls and tokens for `DiscoveryUsage`. */
export class MeteredModelClient implements ModelClient {
  calls = 0;
  inputTokens = 0;
  outputTokens = 0;
  constructor(private readonly inner: ModelClient) {}
  async create(req: ModelRequest) {
    this.calls++;
    const res = await this.inner.create(req);
    this.inputTokens += res.usage.inputTokens;
    this.outputTokens += res.usage.outputTokens;
    return res;
  }
}

export interface ModelConfig {
  client: ModelClient;
  orchestratorModel: string;
  workerModel: string;
}

/**
 * Model IDs come from env only; nothing is hard-coded. One model for both roles is a valid
 * MVP setup. Returns null (deterministic scoring only) when unconfigured.
 */
export function modelConfigFromEnv(env: Record<string, string | undefined> = process.env): ModelConfig | null {
  const client = claudeClientFromEnv({ timeout: 30_000 }, env);
  const orchestratorModel = env.GOOSE_ORCHESTRATOR_MODEL || env.GOOSE_WORKER_MODEL;
  const workerModel = env.GOOSE_WORKER_MODEL || env.GOOSE_ORCHESTRATOR_MODEL;
  if (!client || !orchestratorModel || !workerModel) return null;
  return { client: new AnthropicModelClient(client, { forceTool: !usesGateway(env) }), orchestratorModel, workerModel };
}

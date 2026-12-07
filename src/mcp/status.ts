export type AgentState = "attaching" | "attached" | "unattached" | "errored";

// d~start(+agent_status, :mcp.agent_status)
export function deriveAgentState(input: { attaching: boolean; attached: boolean; errored: boolean }): AgentState {
  if (input.attaching) return "attaching";
  if (input.attached) return "attached";
  if (input.errored) return "errored";
  return "unattached";
}
// d~end(+agent_status)

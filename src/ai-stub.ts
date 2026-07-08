// Build-time stand-in for the optional "ai" (Vercel AI SDK) peer of `agents`.
// Only reached from agents' chat/AI paths, which this MCP server never uses.
export function jsonSchema(): never {
  throw new Error("The 'ai' package is not bundled in hsm-mcp");
}
export default {};

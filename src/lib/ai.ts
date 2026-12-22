// Minimal Anthropic Messages API client (no SDK). Needs ANTHROPIC_API_KEY on Vercel.
export const aiReady = () => Boolean(process.env.ANTHROPIC_API_KEY);

const MODEL = () => process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";

export type AiMessage = { role: "user" | "assistant"; content: string };

export async function askClaude(system: string, messages: AiMessage[], maxTokens = 700): Promise<string | null> {
  if (!aiReady()) return null;
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": process.env.ANTHROPIC_API_KEY!,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({ model: MODEL(), max_tokens: maxTokens, system, messages }),
    });
    const data = await res.json();
    if (!res.ok) {
      console.error("anthropic error", res.status, JSON.stringify(data).slice(0, 300));
      return null;
    }
    return (data.content ?? [])
      .filter((b: { type: string }) => b.type === "text")
      .map((b: { text: string }) => b.text)
      .join("")
      .trim();
  } catch (e) {
    console.error("anthropic fetch failed", e);
    return null;
  }
}

// Pulls the first {...} block out of a model answer and parses it.
export function parseJson<T>(text: string | null): T | null {
  if (!text) return null;
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}

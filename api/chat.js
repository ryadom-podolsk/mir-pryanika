// Vercel serverless function: секрет хранится только в переменной окружения OPENAI_API_KEY.
export const config = { runtime: "nodejs" };

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return res.status(503).json({ error: "AI is not configured" });

  try {
    const body = req.body || {};
    const message = typeof body.message === "string" ? body.message.trim().slice(0, 1200) : "";
    if (!message) return res.status(400).json({ error: "Message is required" });

    const history = Array.isArray(body.history) ? body.history.slice(-8).flatMap(item => {
      const turns = [];
      if (typeof item.user === "string" && item.user.trim()) turns.push({ role: "user", content: item.user.slice(0, 500) });
      if (typeof item.reply === "string" && item.reply.trim()) turns.push({ role: "assistant", content: item.reply.slice(0, 700) });
      return turns;
    }) : [];
    const facts = Array.isArray(body.facts) ? body.facts.slice(-15).filter(x => typeof x === "string").map(x => x.slice(0, 180)) : [];
    const needs = body.needs && typeof body.needs === "object" ? body.needs : {};
    const context = [
      facts.length ? "Факты, которые Пряник помнит о хозяине: " + facts.join("; ") : "Сохранённых фактов о хозяине пока нет.",
      "Состояние питомца (0–100): сытость " + Number(needs.food || 0) + ", ласка " + Number(needs.love || 0) + ", энергия " + Number(needs.energy || 0) + "."
    ].join("\n");

    const upstream = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { "Authorization": "Bearer " + apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-4.1-mini",
        instructions: "Ты — Пряник, конкретный серый шотландский вислоухий кот-компаньон. Отвечай по-русски, тепло, естественно и с индивидуальным характером. Не утверждай, что ты настоящий живой кот: ты виртуальный питомец. Учитывай историю и память, не выдумывай факты. Отвечай обычно 1–4 предложениями. Если просят поиграть, покормить, погладить, поспать или сесть, можно добавить в конце один управляющий маркер вида [ACTION:play], [ACTION:feed], [ACTION:pet], [ACTION:sleep] или [ACTION:sit]. Используй маркер только когда действие прямо попросили. Контекст питомца:\n" + context,
        input: [...history, { role: "user", content: message }],
        max_output_tokens: 220
      })
    });
    const data = await upstream.json();
    if (!upstream.ok) return res.status(502).json({ error: "AI provider request failed" });
    let reply = typeof data.output_text === "string" ? data.output_text.trim() : "";
    let action = null;
    const match = reply.match(/\[ACTION:(feed|play|pet|sleep|sit)\]/);
    if (match) { action = match[1]; reply = reply.replace(match[0], "").trim(); }
    if (!reply) return res.status(502).json({ error: "No reply generated" });
    return res.status(200).json({ reply, action });
  } catch (error) {
    return res.status(500).json({ error: "Internal server error" });
  }
}

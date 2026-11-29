// Diagnostic: which Gemini models respond, and how fast. No key is returned.
export default async function handler(req, res) {
  const models = (req.query.models || 'gemini-3.8-flash,gemini-flash-latest,gemini-flash-lite-latest').split(',');
  const out = [];
  for (const m of models) {
    const t0 = Date.now();
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Reply with OK' }] }] })
      });
      const txt = await r.text();
      out.push({ model: m, status: r.status, ms: Date.now() - t0, snippet: txt.slice(0, 160) });
    } catch (e) { out.push({ model: m, error: e.message, ms: Date.now() - t0 }); }
  }
  res.status(200).json(out);
}

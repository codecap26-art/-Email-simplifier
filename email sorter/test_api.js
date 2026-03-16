const apiKey = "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";

async function test() {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`;

  const prompt = "Reply with simply the output: OK";

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [{ text: prompt }]
          }
        ],
        generationConfig: {
          maxOutputTokens: 1024,
          temperature: 0.3
        }
      })
    });

    if (!response.ok) {
      const errorData = await response.json();
      console.error("API Error Response:", JSON.stringify(errorData, null, 2));
      return;
    }

    const data = await response.json();
    console.log("Success! Output:", data?.candidates?.[0]?.content?.parts?.[0]?.text);
  } catch (err) {
    console.error("Fetch Exception:", err.message);
  }
}

test();

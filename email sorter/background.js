// ============================================================
// BACKGROUND SERVICE WORKER — Gmail Email Simplifier
// Uses Google Gemini API (FREE tier)
// ============================================================

// Import config so CONFIG variable is available in service worker scope
importScripts('config.js');

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === "SIMPLIFY_EMAIL") {
    handleSimplifyEmail(request.emailContent, request.language)
      .then(result => sendResponse({ success: true, data: result }))
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true; 
  }

  if (request.type === "NOTIFY_MATCH") {
    chrome.notifications.create({
      type: "basic",
      iconUrl: "icons/icon128.png",
      title: "Email Match Found!",
      message: `Keywords: ${request.keywords.join(", ")}\n${request.snippet}`,
      priority: 2
    });
  }
});

async function handleSimplifyEmail(emailContent, language) {
  // Get API key from storage or config
  const stored = await chrome.storage.local.get(["groqApiKey"]);
  const apiKey = stored.groqApiKey || CONFIG.API_KEY;

  if (!apiKey || apiKey === "gsk_...") {
    throw new Error(
      "API key not set! Get your FREE Groq key at console.groq.com/keys and paste it in config.js"
    );
  }

  const prompt = `You are an email simplifier. 
Read this email and:
1. Simplify it in plain simple language
2. List what action the user needs to take
3. Give a 3 bullet point summary
Reply in this language: ${language}

Email: ${emailContent}

Format your response EXACTLY as follows (use these exact section headers):

SIMPLIFIED:
[Your simplified plain-language version here]

ACTION POINTS:
- [Action item 1]
- [Action item 2]
- [Add more if needed]

SUMMARY:
• [Bullet 1]
• [Bullet 2]
• [Bullet 3]`;

  const response = await fetch(CONFIG.API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: CONFIG.MODEL,
      messages: [
        {
          role: "user",
          content: prompt
        }
      ],
      temperature: 0.3,
      max_tokens: 1024
    })
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    const errorMsg =
      errorData?.error?.message ||
      `Gemini API request failed with status ${response.status}`;
    throw new Error(errorMsg);
  }

  const data = await response.json();
  const text = data?.choices?.[0]?.message?.content;

  if (!text) {
    throw new Error("No response received from Groq API.");
  }

  return parseResponse(text);
}

function parseResponse(text) {
  const result = {
    simplified: "",
    actionPoints: [],
    summary: []
  };

  // Extract SIMPLIFIED section
  const simplifiedMatch = text.match(/SIMPLIFIED:\s*([\s\S]*?)(?=ACTION POINTS:|$)/i);
  if (simplifiedMatch) {
    result.simplified = simplifiedMatch[1].trim();
  }

  // Extract ACTION POINTS section
  const actionMatch = text.match(/ACTION POINTS:\s*([\s\S]*?)(?=SUMMARY:|$)/i);
  if (actionMatch) {
    result.actionPoints = actionMatch[1]
      .split("\n")
      .map(line => line.replace(/^[-•*]\s*/, "").trim())
      .filter(line => line.length > 0);
  }

  // Extract SUMMARY section
  const summaryMatch = text.match(/SUMMARY:\s*([\s\S]*?)$/i);
  if (summaryMatch) {
    result.summary = summaryMatch[1]
      .split("\n")
      .map(line => line.replace(/^[-•*]\s*/, "").trim())
      .filter(line => line.length > 0);
  }

  // Fallback: if parsing fails, show raw text
  if (!result.simplified && !result.actionPoints.length) {
    result.simplified = text;
  }

  return result;
}

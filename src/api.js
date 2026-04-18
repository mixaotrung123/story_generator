const GEMINI_API_KEY = () => import.meta.env.VITE_GEMINI_API_KEY;
const OPENAI_API_KEY = () => import.meta.env.VITE_OPENAI_API_KEY;

// ── Story models (text generation) ──────────────────────────────────────────
const STORY_MODELS = ['gemini-2.5-flash', 'gemini-flash-latest', 'gemini-pro-latest'];

export async function callGeminiStorybook(userTopic, customStory = '') {
    const API_KEY = GEMINI_API_KEY();

    let prompt = '';
    if (customStory.trim()) {
        prompt = `Here is a story provided by the user:\n\n"${customStory}"\n\nDivide this EXACT story into exactly 5 pages. Do not rewrite the story completely, just adapt it slightly if needed for pacing. If the story is not in English, translate it to English. The output story MUST be completely in English. Provide high-quality, vivid image generation prompts for each page in a warm children's storybook illustration style.`;
    } else {
        prompt = `Write a captivating children's story about: "${userTopic}". 
The story MUST be completely in English. Divide the story into exactly 5 pages. 
Provide high-quality, vivid image generation prompts for each page in a warm children's storybook illustration style.`;
    }

    const requestBody = {
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
            responseMimeType: 'application/json',
            responseSchema: {
                type: 'ARRAY',
                items: {
                    type: 'OBJECT',
                    properties: {
                        content: { type: 'STRING' },
                        image_prompt: { type: 'STRING' }
                    },
                    required: ['content', 'image_prompt']
                }
            }
        }
    };

    let lastError = null;
    for (const model of STORY_MODELS) {
        try {
            console.log(`[Story] Trying ${model}...`);
            const response = await fetch(
                `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${API_KEY}`,
                { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(requestBody) }
            );
            if (response.status === 503 || response.status === 429) {
                const e = await response.json().catch(() => ({}));
                lastError = new Error(`${model} (${response.status}): ${e.error?.message || 'overloaded'}`);
                console.warn(`[Story] ${lastError.message}, trying next...`);
                await new Promise(r => setTimeout(r, 1500));
                continue;
            }
            if (!response.ok) {
                const e = await response.json().catch(() => ({}));
                throw new Error(`Story API ${response.status}: ${e.error?.message || response.statusText}`);
            }
            const data = await response.json();
            console.log(`[Story] ✅ Success with ${model}`);
            return JSON.parse(data.candidates[0].content.parts[0].text);
        } catch (err) {
            if (err.message.includes('503') || err.message.includes('429') || err.message.includes('overloaded')) {
                lastError = err; continue;
            }
            throw err;
        }
    }
    throw new Error(`Tất cả models đều bận. Thử lại sau vài phút.\n(${lastError?.message})`);
}

// ── Helpers ──────────────────────────────────────────────────────────────────
async function saveImageToFile(base64, mimeType, pageIndex, storyId) {
    if (import.meta.env.PROD) {
        // In production, just return the data URL directly
        return `data:${mimeType};base64,${base64}`;
    }
    const response = await fetch('/api/save-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ base64, mimeType, pageIndex, storyId })
    });
    if (!response.ok) throw new Error(`Save failed: ${response.status}`);
    const { url } = await response.json();
    return url;
}

export async function clearOldImages() {
    if (import.meta.env.PROD) return; // Skip in production
    try { await fetch('/api/clear-images', { method: 'POST' }); } catch { /* silent */ }
}

// ── Image generation ─────────────────────────────────────────────────────────
// Cập nhật: Gọi thẳng DALL-E 3 của OpenAI
export async function generateImageWithGemini(imagePrompt, pageIndex, storyId) {
    const API_KEY = OPENAI_API_KEY();
    const prompt = `${imagePrompt}, children's storybook illustration style, warm pastel colors, soft lighting, magical atmosphere, high quality. Do not include any text in the image.`;

    console.log(`[Image] page ${pageIndex + 1}: trying DALL-E 3...`);
    
    try {
        const response = await fetch('https://api.openai.com/v1/images/generations', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${API_KEY}`
            },
            body: JSON.stringify({
                model: "dall-e-3",
                prompt: prompt.substring(0, 4000), // DALL-E 3 max prompt length is 4000 characters
                n: 1,
                size: "1024x1024",
                response_format: "b64_json"
            })
        });

        if (!response.ok) {
            const errData = await response.json().catch(() => ({}));
            throw new Error(`HTTP ${response.status} - ${errData.error?.message || response.statusText}`);
        }

        const data = await response.json();
        const b64 = data.data[0].b64_json;
        console.log(`[Image] page ${pageIndex + 1}: ✅ DALL-E 3 success!`);
        
        // Lưu thành file thật qua Vite server → trả URL file
        return await saveImageToFile(b64, 'image/png', pageIndex, storyId);

    } catch (err) {
        console.error(`[Image] DALL-E 3 error: ${err.message}`);
        
        // Phân giải dự phòng xuống Pollinations nếu DALL-E 3 lỗi
        console.log(`[Image] page ${pageIndex + 1}: DALL-E 3 unavailable → Pollinations fallback`);
        const seed = (Date.now() % 99991) + pageIndex * 31;
        const pollinationsUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(
            imagePrompt.substring(0, 180) + ', storybook illustration, warm colors'
        )}?width=512&height=512&nologo=true&model=flux&seed=${seed}&nofeed=true`;

        if (import.meta.env.PROD) {
            return pollinationsUrl; // Direct URL in production
        }

        try {
            const serverRes = await fetch('/api/fetch-and-save', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ imageUrl: pollinationsUrl, pageIndex, storyId })
            });
            if (!serverRes.ok) throw new Error(`server HTTP ${serverRes.status}`);
            const { url } = await serverRes.json();
            return url;
        } catch (pollErr) {
            console.error(`[Image] Pollinations also failed: ${pollErr.message} → direct URL`);
            return pollinationsUrl;
        }
    }
}

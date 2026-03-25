const API_URL = 'https://api.openai.com/v1/chat/completions';

const hasApiKey = () => Boolean(process.env.OPENAI_API_KEY);

const callLLM = async (messages, temperature = 0.2) => {
    if (!hasApiKey()) return null;

    const response = await fetch(API_URL, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
            model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
            messages,
            temperature,
            response_format: { type: 'json_object' },
        }),
    });

    if (!response.ok) {
        const text = await response.text();
        throw new Error(`LLM API error: ${response.status} ${text}`);
    }

    const json = await response.json();
    return json.choices?.[0]?.message?.content || null;
};

const fallbackCategory = (title = '', description = '') => {
    const text = `${title} ${description}`.toLowerCase();
    if (/uber|lyft|taxi|bus|fuel|petrol|gas/.test(text)) return 'transport';
    if (/food|swiggy|zomato|restaurant|coffee|cafe|grocery/.test(text)) return 'food';
    if (/doctor|hospital|medicine|pharmacy|medical/.test(text)) return 'medical';
    if (/rent|electricity|internet|water|utility/.test(text)) return 'utilities';
    if (/netflix|spotify|prime|subscription/.test(text)) return 'subscriptions';
    return 'other';
};

exports.autoCategorizeExpense = async ({ title, description, amount }) => {
    try {
        const prompt = [
            {
                role: 'system',
                content:
                    'You categorize personal finance expenses. Return strict JSON: {"category":"...","merchant":"...","confidence":0-1,"reason":"short"}.',
            },
            {
                role: 'user',
                content: `title=${title || ''}; description=${description || ''}; amount=${amount || 0}`,
            },
        ];

        const raw = await callLLM(prompt, 0);
        if (!raw) {
            const category = fallbackCategory(title, description);
            return { category, merchant: title || 'Unknown', confidence: 0.55, reason: 'Rule-based fallback' };
        }

        const parsed = JSON.parse(raw);
        return {
            category: parsed.category || fallbackCategory(title, description),
            merchant: parsed.merchant || title || 'Unknown',
            confidence: Number(parsed.confidence || 0.7),
            reason: parsed.reason || 'AI classified',
        };
    } catch (error) {
        const category = fallbackCategory(title, description);
        return { category, merchant: title || 'Unknown', confidence: 0.5, reason: 'Fallback after AI error' };
    }
};

exports.generateBudgetAdvice = async ({ monthlyIncome, topCategories, currency }) => {
    try {
        const prompt = [
            {
                role: 'system',
                content:
                    'You are a budget coach. Return strict JSON: {"healthScore":0-100,"safeToSpend":number,"recommendations":[string],"categoryBudgets":[{"category":string,"suggestedLimit":number}]}.',
            },
            {
                role: 'user',
                content: JSON.stringify({ monthlyIncome, topCategories, currency }),
            },
        ];

        const raw = await callLLM(prompt, 0.3);
        if (!raw) return null;
        return JSON.parse(raw);
    } catch (error) {
        return null;
    }
};

exports.chatWithFinanceAssistant = async ({ question, context }) => {
    try {
        const prompt = [
            {
                role: 'system',
                content:
                    'You are a personal finance assistant. Use only the provided context. Return strict JSON: {"answer":"...","followUps":["...","..."]}.',
            },
            { role: 'user', content: `Question: ${question}\nContext: ${JSON.stringify(context)}` },
        ];

        const raw = await callLLM(prompt, 0.4);
        if (!raw) {
            return {
                answer: 'AI chat is in fallback mode. Add OPENAI_API_KEY for richer responses. Your spending context was processed locally.',
                followUps: ['Ask: top spending categories this month', 'Ask: how to reduce food expense'],
            };
        }

        const parsed = JSON.parse(raw);
        return {
            answer: parsed.answer || 'No answer generated.',
            followUps: Array.isArray(parsed.followUps) ? parsed.followUps : [],
        };
    } catch (error) {
        return {
            answer: 'I could not complete the AI response, but your data is ready. Please retry.',
            followUps: ['Ask again with a shorter question'],
        };
    }
};

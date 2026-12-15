const { validateConfig } = require("./api-config");

const MAX_MESSAGE_LENGTH = 4000;
const REQUEST_TIMEOUT_MS = 60000;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

class ApiError extends Error {
    constructor(message, code = "API_ERROR") {
        super(message);
        this.name = "ApiError";
        this.code = code;
    }
}

function validateMessage(message) {
    if (typeof message !== "string") {
        throw new ApiError("消息必须是字符串", "INVALID_MESSAGE");
    }

    const content = message.trim();

    if (!content) {
        throw new ApiError("消息不能为空", "INVALID_MESSAGE");
    }

    if (content.length > MAX_MESSAGE_LENGTH) {
        throw new ApiError(`消息过长（最多 ${MAX_MESSAGE_LENGTH} 个字符）`, "INVALID_MESSAGE");
    }

    return content;
}

function buildEndpoint(baseURL) {
    const normalized = baseURL.replace(/\/+$/, "");

    if (/\/chat\/completions$/i.test(normalized)) {
        return normalized;
    }

    return `${normalized}/chat/completions`;
}

function sanitize(text, apiKey) {
    if (!apiKey || typeof text !== "string") {
        return text;
    }

    return text.split(apiKey).join("***");
}

function extractText(content) {
    if (typeof content === "string") {
        return content;
    }

    if (Array.isArray(content)) {
        return content
            .map((part) => {
                if (typeof part === "string") {
                    return part;
                }

                if (part && typeof part.text === "string") {
                    return part.text;
                }

                return "";
            })
            .join("");
    }

    return "";
}

async function sendChatMessage(message, config) {
    const content = validateMessage(message);
    const validConfig = validateConfig(config);
    const endpoint = buildEndpoint(validConfig.baseURL);

    const body = {
        model: validConfig.model,
        messages: [
            { role: "user", content }
        ],
        stream: false
    };

    if (validConfig.temperature !== undefined) {
        body.temperature = validConfig.temperature;
    }

    if (validConfig.maxTokens !== undefined) {
        body.max_tokens = validConfig.maxTokens;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    let response;
    let rawText;

    try {
        try {
            response = await fetch(endpoint, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Accept": "application/json",
                    "Authorization": `Bearer ${validConfig.apiKey}`
                },
                body: JSON.stringify(body),
                signal: controller.signal
            });
        } catch (error) {
            if (error && error.name === "AbortError") {
                throw new ApiError(`请求超时（${REQUEST_TIMEOUT_MS / 1000} 秒）`, "TIMEOUT");
            }

            const detail = (error && error.cause && (error.cause.code || error.cause.message))
                || (error && error.message)
                || "未知错误";

            throw new ApiError(sanitize(`网络请求失败：${detail}`, validConfig.apiKey), "NETWORK_ERROR");
        }

        try {
            const declaredLength = Number(response.headers.get("content-length"));
            if (Number.isFinite(declaredLength) && declaredLength > MAX_RESPONSE_BYTES) {
                throw new ApiError("API 响应过大", "RESPONSE_TOO_LARGE");
            }
            const reader = response.body && response.body.getReader();
            if (reader) {
                const chunks = [];
                let size = 0;
                while (true) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    size += value.byteLength;
                    if (size > MAX_RESPONSE_BYTES) {
                        await reader.cancel();
                        throw new ApiError("API 响应过大", "RESPONSE_TOO_LARGE");
                    }
                    chunks.push(value);
                }
                const bytes = new Uint8Array(size);
                let offset = 0;
                for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
                rawText = new TextDecoder().decode(bytes);
            } else {
                rawText = await response.text();
            }
        } catch (error) {
            if (error instanceof ApiError) throw error;
            if (error && error.name === "AbortError") {
                throw new ApiError(`请求超时（${REQUEST_TIMEOUT_MS / 1000} 秒）`, "TIMEOUT");
            }

            throw new ApiError(
                sanitize(`读取 API 响应失败：${(error && error.message) || "未知错误"}`, validConfig.apiKey),
                "NETWORK_ERROR"
            );
        }
    } finally {
        clearTimeout(timer);
    }

    if (!response.ok) {
        let serverMessage = "";

        try {
            const errorBody = JSON.parse(rawText);
            serverMessage = (errorBody && errorBody.error && errorBody.error.message)
                || (errorBody && errorBody.message)
                || "";
        } catch {
            serverMessage = "";
        }

        if (typeof serverMessage !== "string") {
            serverMessage = "";
        }

        serverMessage = sanitize(serverMessage.slice(0, 500), validConfig.apiKey);
        const detail = serverMessage ? `：${serverMessage}` : "";

        throw new ApiError(`API 请求失败（HTTP ${response.status}）${detail}`, "HTTP_ERROR");
    }

    let data;
    try {
        data = rawText ? JSON.parse(rawText) : null;
    } catch {
        throw new ApiError("API 返回的不是有效的 JSON", "RESPONSE_ERROR");
    }

    const reply = extractText(data && data.choices && data.choices[0] && data.choices[0].message
        ? data.choices[0].message.content
        : undefined);

    if (!reply.trim()) {
        throw new ApiError("API 响应中没有可用的回复内容", "RESPONSE_ERROR");
    }

    return {
        content: reply,
        model: (data && data.model) || validConfig.model,
        usage: (data && data.usage) || null
    };
}

module.exports = {
    MAX_MESSAGE_LENGTH,
    ApiError,
    validateMessage,
    sendChatMessage
};

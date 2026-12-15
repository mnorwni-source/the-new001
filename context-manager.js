const MAX_HISTORY_MESSAGES = 40;
const MAX_HISTORY_CHARS = 24000;
const ALLOWED_ROLES = new Set(["user", "assistant"]);

function normalizeMessage(message) {
    if (!message || !ALLOWED_ROLES.has(message.role) || typeof message.content !== "string") return null;
    const content = message.content.trim();
    if (!content) return null;
    return { role: message.role, content, timestamp: Number.isFinite(message.timestamp) ? message.timestamp : Date.now() };
}

class ContextManager {
    constructor({ messages = [], maxMessages = MAX_HISTORY_MESSAGES, maxChars = MAX_HISTORY_CHARS } = {}) {
        this.maxMessages = maxMessages;
        this.maxChars = maxChars;
        this.messages = [];
        this.restore(messages);
    }

    restore(messages) {
        this.messages = Array.isArray(messages) ? messages.map(normalizeMessage).filter(Boolean) : [];
        this._trim();
        return this.getHistory();
    }

    addUserMessage(content) { return this._add("user", content); }
    addAssistantMessage(content) { return this._add("assistant", content); }

    _add(role, content) {
        if (typeof content !== "string" || !content.trim()) throw new TypeError("消息内容不能为空");
        const message = { role, content: content.trim(), timestamp: Date.now() };
        this.messages.push(message);
        this._trim();
        return { ...message };
    }

    _trim() {
        let chars = this.messages.reduce((sum, item) => sum + item.content.length, 0);
        while (this.messages.length > this.maxMessages || chars > this.maxChars) {
            const removed = this.messages.shift();
            chars -= removed.content.length;
        }
    }

    getHistory() { return this.messages.map(message => ({ ...message })); }
    getRequestMessages(systemMessage) {
        return [systemMessage, ...this.messages.map(({ role, content }) => ({ role, content }))];
    }
    clear() { this.messages = []; }
}

module.exports = { ContextManager, MAX_HISTORY_MESSAGES, MAX_HISTORY_CHARS };

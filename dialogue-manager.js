const { ContextManager } = require("./Context/context-manager");
const { getSystemPrompt, DEFAULT_PERSONA } = require("./Context/system-prompt");
const { ResponseHandler } = require("./Response/response-handler");
const { validateMessage } = require("./APIClient/api-client");

class DialogueManager {
    constructor({ apiClient, loadHistory = () => [], saveHistory = () => {}, persona = DEFAULT_PERSONA } = {}) {
        if (!apiClient || typeof apiClient.sendChatMessage !== "function") throw new TypeError("必须提供 apiClient.sendChatMessage");
        this.apiClient = apiClient;
        this.saveHistory = saveHistory;
        this.systemMessage = getSystemPrompt(persona);
        this.context = new ContextManager({ messages: loadHistory() });
        this.activeRequests = new Map();
    }

    getHistory() { return this.context.getHistory(); }
    clearHistory() { this.context.clear(); this.saveHistory([]); }

    async send(message, { requestId, onEvent = () => {} } = {}) {
        const content = validateMessage(message);
        const id = requestId || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        if (this.activeRequests.has(id)) throw Object.assign(new Error("请求 ID 已在使用"), { code: "DUPLICATE_REQUEST" });
        const controller = new AbortController();
        const handler = new ResponseHandler(event => onEvent({ requestId: id, ...event }));
        this.activeRequests.set(id, controller);
        this.context.addUserMessage(content);
        handler.start();
        let reply = "";
        try {
            const result = await this.apiClient.sendChatMessage(content, {
                messages: this.context.getRequestMessages(this.systemMessage),
                signal: controller.signal,
                onDelta: chunk => { reply += chunk; handler.delta(chunk); }
            });
            if (!reply && result?.content) { reply = result.content; handler.delta(reply); }
            if (controller.signal.aborted) { handler.cancel(); return { requestId: id, cancelled: true }; }
            handler.complete(reply);
            if (handler.state === "completed") {
                this.context.addAssistantMessage(reply);
                this.saveHistory(this.context.getHistory());
            }
            return { requestId: id, content: reply };
        } catch (error) {
            if (controller.signal.aborted || error?.name === "AbortError") handler.cancel();
            else handler.error(error);
            return { requestId: id, cancelled: controller.signal.aborted, error: { code: error?.code || "API_ERROR", message: error?.message || "请求失败" } };
        } finally { this.activeRequests.delete(id); }
    }

    cancel(requestId) { const controller = this.activeRequests.get(requestId); if (!controller) return false; controller.abort(); return true; }
    cancelAll() { for (const controller of this.activeRequests.values()) controller.abort(); }
}

module.exports = { DialogueManager };

class ResponseHandler {
    constructor(onEvent = () => {}) {
        this.onEvent = onEvent;
        this.state = "idle";
        this.completed = false;
    }

    start() { this.state = "streaming"; this._emit("start"); }
    delta(content) {
        if (this.state !== "streaming" || typeof content !== "string" || !content) return;
        this._emit("delta", { content });
    }
    complete(content) {
        if (this.completed) return;
        this.completed = true;
        if (!content.trim()) return this.error(Object.assign(new Error("模型返回了空回复"), { code: "EMPTY_RESPONSE" }));
        this.state = "completed";
        this._emit("complete", { content });
    }
    error(error) {
        if (this.completed) return;
        this.completed = true;
        this.state = "error";
        this._emit("error", { error: { code: error?.code || "API_ERROR", message: error?.message || "请求失败" } });
    }
    cancel() {
        if (this.completed) return;
        this.completed = true;
        this.state = "cancelled";
        this._emit("cancelled");
    }
    _emit(type, payload = {}) { this.onEvent({ type, ...payload }); }
}

module.exports = { ResponseHandler };

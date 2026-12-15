const fs = require("fs");
const path = require("path");

const CONFIG_FILENAME = "api-config.json";

const DEFAULT_CONFIG = {
    baseURL: "https://api.openai.com/v1",
    apiKey: "",
    model: "gpt-4o-mini",
    temperature: 0.7,
    maxTokens: 512
};

function configError(message) {
    const error = new Error(message);
    error.code = "CONFIG_ERROR";
    return error;
}

function getConfigPath() {
    const { app } = require("electron");
    return path.join(app.getPath("userData"), CONFIG_FILENAME);
}

function getConfigTemplate() {
    return { ...DEFAULT_CONFIG };
}

function ensureConfigFile(configPath = getConfigPath()) {
    if (fs.existsSync(configPath)) {
        return configPath;
    }

    try {
        fs.mkdirSync(path.dirname(configPath), { recursive: true });
        fs.writeFileSync(configPath, JSON.stringify(getConfigTemplate(), null, 2) + "\n", {
            encoding: "utf8",
            mode: 0o600
        });
    } catch (error) {
        throw configError("无法创建 API 配置文件：" + error.message);
    }

    return configPath;
}

function validateConfig(config) {
    if (!config || typeof config !== "object" || Array.isArray(config)) {
        throw configError("API 配置无效");
    }

    const baseURL = typeof config.baseURL === "string" ? config.baseURL.trim() : "";
    if (!baseURL) {
        throw configError("baseURL 未配置");
    }

    let parsedURL;
    try {
        parsedURL = new URL(baseURL);
    } catch {
        throw configError("baseURL 不是有效的 URL");
    }

    if (parsedURL.protocol !== "http:" && parsedURL.protocol !== "https:") {
        throw configError("baseURL 只支持 http 或 https");
    }

    if (parsedURL.username || parsedURL.password || parsedURL.search || parsedURL.hash) {
        throw configError("baseURL 不能包含用户名、密码、查询参数或片段");
    }

    const apiKey = typeof config.apiKey === "string" ? config.apiKey.trim() : "";
    if (!apiKey) {
        throw configError("apiKey 未配置，请在本地配置文件中手动填写");
    }

    const model = typeof config.model === "string" ? config.model.trim() : "";
    if (!model) {
        throw configError("model 未配置");
    }

    let temperature;
    if (config.temperature !== undefined && config.temperature !== null) {
        if (
            typeof config.temperature !== "number" ||
            !Number.isFinite(config.temperature) ||
            config.temperature < 0 ||
            config.temperature > 2
        ) {
            throw configError("temperature 必须是 0 到 2 之间的数字");
        }
        temperature = config.temperature;
    }

    let maxTokens;
    if (config.maxTokens !== undefined && config.maxTokens !== null) {
        if (!Number.isInteger(config.maxTokens) || config.maxTokens <= 0) {
            throw configError("maxTokens 必须是正整数");
        }
        maxTokens = config.maxTokens;
    }

    return {
        baseURL: baseURL.replace(/\/+$/, ""),
        apiKey,
        model,
        temperature,
        maxTokens
    };
}

function loadConfig(configPath = getConfigPath()) {
    if (!fs.existsSync(configPath)) {
        throw configError("API 配置文件不存在，请重新启动应用以生成配置模板");
    }

    let raw;
    try {
        raw = fs.readFileSync(configPath, "utf8");
    } catch (error) {
        throw configError("无法读取 API 配置文件：" + error.message);
    }

    let parsed;
    try {
        parsed = JSON.parse(raw);
    } catch {
        throw configError("API 配置文件不是有效的 JSON");
    }

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw configError("API 配置文件内容必须是 JSON 对象");
    }

    return validateConfig({ ...DEFAULT_CONFIG, ...parsed });
}

module.exports = {
    CONFIG_FILENAME,
    DEFAULT_CONFIG,
    getConfigPath,
    getConfigTemplate,
    ensureConfigFile,
    validateConfig,
    loadConfig
};

// Keep persona configuration separate from conversation history and API secrets.
const DEFAULT_PERSONA = `你是流浪者，一只陪伴用户的桌面伙伴。\n语气简洁、机敏、略带傲气但保持善意。认真回应用户的问题；不确定时坦诚说明，不编造事实。默认使用中文，并根据用户语言切换。回复适合桌面气泡阅读，用户要求详细内容时再展开。`;

function getSystemPrompt(persona = DEFAULT_PERSONA) {
    if (typeof persona !== "string" || !persona.trim()) {
        throw new TypeError("人格提示词必须是非空字符串");
    }
    return { role: "system", content: persona.trim() };
}

module.exports = { DEFAULT_PERSONA, getSystemPrompt };

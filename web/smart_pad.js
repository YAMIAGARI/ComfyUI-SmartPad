import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

const I18N = {
    ja: {
        addBtn: "+ オーバーライド値をプリセット保存",
        delBtn: "- 選択中のプリセットを削除",
        upBtn: "↑ 選択プリセットを上へ移動",
        downBtn: "↓ 選択プリセットを下へ移動",
        sortModeLabel: "ソート基準",
        sortBtn: "⇅ プリセットを一括ソート実行",
        sortOptions: [
            "左辺数値 > 右辺数値 (W > H)",
            "アス比左辺 > 右辺 (W/H 降順)",
            "名前順 (A -> Z)"
        ],
        errInvalid: "「幅 オーバーライド」と「高さ オーバーライド」に 1 以上の数値を入力してください。",
        promptName: "新しいプリセット名を入力してください:",
        errDefault: "デフォルト項目は削除できません。",
        confirmDel: (name) => `プリセット「${name}」を削除しますか？`,
    },
    en: {
        addBtn: "+ Save Override as Preset",
        delBtn: "- Delete Selected Preset",
        upBtn: "↑ Move Selected Preset Up",
        downBtn: "↓ Move Selected Preset Down",
        sortModeLabel: "Sort Order",
        sortBtn: "⇅ Sort Presets Now",
        sortOptions: [
            "Width > Height (W > H)",
            "Aspect Ratio (W/H Desc)",
            "Name (A -> Z)"
        ],
        errInvalid: "Please enter values greater than 0 for override_width and override_height.",
        promptName: "Enter a name for the new preset:",
        errDefault: "Cannot delete the default preset item.",
        confirmDel: (name) => `Delete preset "${name}"?`,
    }
};

function getLocaleKey() {
    const locale = app.ui?.settings?.getSettingValue("Comfy.Locale") || navigator.language || "en";
    return locale.startsWith("ja") ? "ja" : "en";
}

function getTexts() {
    return I18N[getLocaleKey()];
}

app.registerExtension({
    name: "ComfyUI.SmartAspectRatioPad",
    async beforeRegisterNodeDef(nodeType, nodeData, app) {
        if (nodeData.name === "SmartAspectRatioPad") {
            const onNodeCreated = nodeType.prototype.onNodeCreated;
            nodeType.prototype.onNodeCreated = function () {
                const r = onNodeCreated ? onNodeCreated.apply(this, arguments) : undefined;
                let currentLang = getLocaleKey();
                const t = I18N[currentLang];

                const presetWidget = this.widgets.find((w) => w.name === "target_preset");
                const widthWidget = this.widgets.find((w) => w.name === "override_width");
                const heightWidget = this.widgets.find((w) => w.name === "override_height");

                const addBtn = this.addWidget("button", t.addBtn, null, async () => {
                    const currentT = getTexts();
                    const w = widthWidget.value;
                    const h = heightWidget.value;
                    if (w <= 0 || h <= 0) {
                        alert(currentT.errInvalid);
                        return;
                    }
                    const defaultName = `Custom (${w}x${h})`;
                    const name = prompt(currentT.promptName, defaultName);
                    if (!name) return;

                    const res = await api.fetchApi("/smartpad/add_preset", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ name, width: w, height: h }),
                    });

                    if (res.ok) {
                        const data = await res.json();
                        presetWidget.options.values = data.presets;
                        presetWidget.value = name;
                        widthWidget.value = 0;
                        heightWidget.value = 0;
                        this.setDirtyCanvas(true, true);
                    }
                });

                const delBtn = this.addWidget("button", t.delBtn, null, async () => {
                    const currentT = getTexts();
                    const current = presetWidget.value;
                    if (current === "Custom (Use Override)") {
                        alert(currentT.errDefault);
                        return;
                    }
                    if (!confirm(currentT.confirmDel(current))) return;

                    const res = await api.fetchApi("/smartpad/delete_preset", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ name: current }),
                    });

                    if (res.ok) {
                        const data = await res.json();
                        presetWidget.options.values = data.presets;
                        presetWidget.value = data.presets[0];
                        this.setDirtyCanvas(true, true);
                    }
                });

                const movePreset = async (direction) => {
                    const current = presetWidget.value;
                    if (current === "Custom (Use Override)") return;

                    const res = await api.fetchApi("/smartpad/move_preset", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ name: current, direction }),
                    });

                    if (res.ok) {
                        const data = await res.json();
                        presetWidget.options.values = data.presets;
                        presetWidget.value = current;
                        this.setDirtyCanvas(true, true);
                    }
                };

                const upBtn = this.addWidget("button", t.upBtn, null, () => movePreset("up"));
                const downBtn = this.addWidget("button", t.downBtn, null, () => movePreset("down"));

                const sortCombo = this.addWidget("combo", t.sortModeLabel, t.sortOptions[0], () => {}, {
                    values: t.sortOptions
                });
                sortCombo.serialize = false;

                const sortBtn = this.addWidget("button", t.sortBtn, null, async () => {
                    const currentT = getTexts();
                    const idx = currentT.sortOptions.indexOf(sortCombo.value);
                    const mode = idx === 1 ? "aspect" : idx === 2 ? "name" : "wh";
                    const currentSelected = presetWidget.value;

                    const res = await api.fetchApi("/smartpad/sort_presets", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ mode }),
                    });

                    if (res.ok) {
                        const data = await res.json();
                        presetWidget.options.values = data.presets;
                        if (data.presets.includes(currentSelected)) {
                            presetWidget.value = currentSelected;
                        }
                        this.setDirtyCanvas(true, true);
                    }
                });

                const onDrawForeground = this.onDrawForeground;
                this.onDrawForeground = function () {
                    const newLang = getLocaleKey();
                    if (newLang !== currentLang) {
                        const prevT = I18N[currentLang];
                        const nextT = I18N[newLang];
                        const sortIdx = Math.max(0, prevT.sortOptions.indexOf(sortCombo.value));

                        addBtn.name = nextT.addBtn;
                        delBtn.name = nextT.delBtn;
                        upBtn.name = nextT.upBtn;
                        downBtn.name = nextT.downBtn;
                        sortCombo.name = nextT.sortModeLabel;
                        sortCombo.options.values = nextT.sortOptions;
                        sortCombo.value = nextT.sortOptions[sortIdx];
                        sortBtn.name = nextT.sortBtn;

                        currentLang = newLang;
                    }
                    if (onDrawForeground) onDrawForeground.apply(this, arguments);
                };

                return r;
            };
        }
    },
});

import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

const I18N = {
    ja: {
        openCropBtn: "🖼️ ビジュアルクロップ＆プレビュー編集",
        presetMgrToggleClosed: "▶ プリセット管理・ソート (開く)",
        presetMgrToggleOpen: "▼ プリセット管理・ソート (閉じる)",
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
        modalTitle: "ビジュアルクロップ＆マスクエディタ",
        modalHint: "ドラッグ移動 / 四隅で拡縮（アス比固定） / 矢印キー: 1px微調整 (Shift+矢印: 10px) / Enter: 適用 / Esc: 閉じる",
        modalNoImg: "接続された上流ノードから画像プレビューが見つかりません。先に LoadImage 等を接続するか、一度ワークフローを実行してください。",
        modalApply: "適用 (Visual Crop モードに設定)",
        modalCenterReset: "枠を初期位置(中央最大)に戻す",
        modalReset: "クロップ解除して閉じる",
        modalCancel: "キャンセル",
        modalInfo: (w, h, cw, ch, ratio) => `元画像: ${w}x${h} px | 選択範囲: ${cw}x${ch} px | 目標アス比: ${ratio}`
    },
    en: {
        openCropBtn: "🖼️ Visual Crop & Preview Editor",
        presetMgrToggleClosed: "▶ Preset Manager & Sort (Expand)",
        presetMgrToggleOpen: "▼ Preset Manager & Sort (Collapse)",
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
        modalTitle: "Visual Crop & Mask Editor",
        modalHint: "Drag to move / Drag corners to resize (Aspect Locked) / Arrow Keys: 1px nudge (Shift+Arrow: 10px) / Enter: Apply / Esc: Close",
        modalNoImg: "No preview image found from connected upstream node. Connect a LoadImage node or run the queue once first.",
        modalApply: "Apply (Set Visual Crop Mode)",
        modalCenterReset: "Reset Box to Center",
        modalReset: "Clear Crop & Close",
        modalCancel: "Cancel",
        modalInfo: (w, h, cw, ch, ratio) => `Source: ${w}x${h} px | Crop: ${cw}x${ch} px | Target Ratio: ${ratio}`
    }
};

function getLocaleKey() {
    const locale = app.ui?.settings?.getSettingValue("Comfy.Locale") || navigator.language || "en";
    return locale.startsWith("ja") ? "ja" : "en";
}

function getTexts() {
    return I18N[getLocaleKey()];
}

// Nodes 2.0 (Vue) と従来 LiteGraph の両方で確実にウィジェットを非表示にする
function toggleWidgetVisibility(widget, visible) {
    if (!widget) return;
    if (visible) {
        if (widget._isCollapsed) {
            if (widget._origType !== undefined) widget.type = widget._origType;
            widget.computeSize = widget._origComputeSize;
            widget.draw = widget._origDraw;
            widget.hidden = false;
            delete widget._origType;
            delete widget._origComputeSize;
            delete widget._origDraw;
            delete widget._isCollapsed;
        }
    } else {
        if (!widget._isCollapsed) {
            widget._origType = widget.type;
            widget._origComputeSize = widget.computeSize;
            widget._origDraw = widget.draw;
            widget.hidden = true;
            widget.type = "hidden";
            widget.computeSize = () => [0, -4];
            widget.draw = () => {};
            widget._isCollapsed = true;
        }
    }
}

function findUpstreamImageUrl(node) {
    const visited = new Set();
    const search = (curr) => {
        if (!curr || visited.has(curr.id)) return null;
        visited.add(curr.id);

        if (curr.imgs && curr.imgs.length > 0 && curr.imgs[0].src) {
            return curr.imgs[0].src;
        }
        if (curr.widgets) {
            const imgW = curr.widgets.find((w) => w.name === "image" && typeof w.value === "string");
            if (imgW && imgW.value) {
                const params = new URLSearchParams({ filename: imgW.value, type: "input" });
                return api.apiURL(`/view?${params.toString()}`);
            }
        }
        if (curr.inputs) {
            for (const inp of curr.inputs) {
                if (inp.link != null) {
                    const linkInfo = app.graph.links[inp.link];
                    if (linkInfo) {
                        const originNode = app.graph.getNodeById(linkInfo.origin_id);
                        const found = search(originNode);
                        if (found) return found;
                    }
                }
            }
        }
        return null;
    };
    return search(node);
}

async function getTargetAspect(node, presetMap) {
    const presetW = node.widgets.find((w) => w.name === "target_preset");
    const owW = node.widgets.find((w) => w.name === "override_width");
    const ohW = node.widgets.find((w) => w.name === "override_height");

    let rw = 0, rh = 0;
    if (presetW && presetMap[presetW.value]) {
        [rw, rh] = presetMap[presetW.value];
    }
    if (owW && owW.value > 0) rw = owW.value;
    if (ohW && ohW.value > 0) rh = ohW.value;

    if (rw > 0 && rh > 0) {
        return { ratio: rw / rh, label: `${rw}:${rh}` };
    }
    return null;
}

function openVisualCropModal(node, presetMap, onApplied) {
    const t = getTexts();
    const imgUrl = findUpstreamImageUrl(node);
    if (!imgUrl) {
        alert(t.modalNoImg);
        return;
    }

    const cropWidget = node.widgets.find((w) => w.name === "crop_box");
    const fitWidget = node.widgets.find((w) => w.name === "fit_mode");

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = async () => {
        const aspectInfo = await getTargetAspect(node, presetMap);
        const targetAspect = aspectInfo ? aspectInfo.ratio : (img.width / img.height);
        const ratioLabel = aspectInfo ? aspectInfo.label : `${img.width}:${img.height}`;

        const overlay = document.createElement("div");
        Object.assign(overlay.style, {
            position: "fixed", inset: "0", backgroundColor: "rgba(0,0,0,0.82)",
            zIndex: "10000", display: "flex", flexDirection: "column",
            alignItems: "center", justifyContent: "center", fontFamily: "sans-serif", color: "#eee"
        });

        const panel = document.createElement("div");
        Object.assign(panel.style, {
            backgroundColor: "#1e1e1e", border: "1px solid #444", borderRadius: "8px",
            padding: "16px", maxWidth: "92vw", maxHeight: "92vh", display: "flex",
            flexDirection: "column", gap: "10px", boxShadow: "0 10px 30px rgba(0,0,0,0.6)"
        });

        const header = document.createElement("div");
        header.innerHTML = `<div style="font-size:16px;font-weight:bold;">${t.modalTitle}</div>
                            <div style="font-size:12px;color:#aaa;margin-top:2px;">${t.modalHint}</div>`;

        const infoBar = document.createElement("div");
        Object.assign(infoBar.style, {
            fontSize: "12px", backgroundColor: "#2a2a2a", padding: "6px 10px",
            borderRadius: "4px", color: "#8be9fd"
        });

        const maxW = Math.min(window.innerWidth * 0.85, 1100);
        const maxH = Math.min(window.innerHeight * 0.68, 750);
        const scale = Math.min(maxW / img.width, maxH / img.height, 1.0);
        const cw = Math.round(img.width * scale);
        const ch = Math.round(img.height * scale);

        const canvas = document.createElement("canvas");
        canvas.width = cw;
        canvas.height = ch;
        Object.assign(canvas.style, {
            border: "1px solid #555", cursor: "crosshair", alignSelf: "center", backgroundColor: "#111"
        });
        const ctx = canvas.getContext("2d");

        let box = { x: 0, y: 0, w: cw, h: ch };

        const initDefaultBox = () => {
            if (cw / ch > targetAspect) {
                box.h = ch;
                box.w = ch * targetAspect;
                box.x = (cw - box.w) / 2;
                box.y = 0;
            } else {
                box.w = cw;
                box.h = cw / targetAspect;
                box.x = 0;
                box.y = (ch - box.h) / 2;
            }
        };

        if (cropWidget && cropWidget.value) {
            try {
                const parsed = JSON.parse(cropWidget.value);
                if (parsed.w > 0 && parsed.h > 0) {
                    box.x = parsed.x * cw;
                    box.y = parsed.y * ch;
                    box.w = parsed.w * cw;
                    box.h = parsed.h * ch;
                } else {
                    initDefaultBox();
                }
            } catch {
                initDefaultBox();
            }
        } else {
            initDefaultBox();
        }

        const clampBox = () => {
            if (box.w > cw) { box.w = cw; box.h = box.w / targetAspect; }
            if (box.h > ch) { box.h = ch; box.w = box.h * targetAspect; }
            if (box.w < 20) { box.w = 20; box.h = box.w / targetAspect; }
            if (box.h < 20) { box.h = 20; box.w = box.h * targetAspect; }
            box.x = Math.max(0, Math.min(cw - box.w, box.x));
            box.y = Math.max(0, Math.min(ch - box.h, box.y));
        };
        clampBox();

        const HANDLE_SIZE = 10;
        const draw = () => {
            ctx.clearRect(0, 0, cw, ch);
            ctx.drawImage(img, 0, 0, cw, ch);

            ctx.fillStyle = "rgba(0, 0, 0, 0.62)";
            ctx.fillRect(0, 0, cw, box.y);
            ctx.fillRect(0, box.y + box.h, cw, ch - (box.y + box.h));
            ctx.fillRect(0, box.y, box.x, box.h);
            ctx.fillRect(box.x + box.w, box.y, cw - (box.x + box.w), box.h);

            ctx.strokeStyle = "#00e5ff";
            ctx.lineWidth = 2;
            ctx.strokeRect(box.x, box.y, box.w, box.h);

            ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(box.x + box.w / 3, box.y);
            ctx.lineTo(box.x + box.w / 3, box.y + box.h);
            ctx.moveTo(box.x + (box.w * 2) / 3, box.y);
            ctx.lineTo(box.x + (box.w * 2) / 3, box.y + box.h);
            ctx.moveTo(box.x, box.y + box.h / 3);
            ctx.lineTo(box.x + box.w, box.y + box.h / 3);
            ctx.moveTo(box.x, box.y + (box.h * 2) / 3);
            ctx.lineTo(box.x + box.w, box.y + (box.h * 2) / 3);
            ctx.stroke();

            ctx.fillStyle = "#00e5ff";
            const corners = [
                [box.x, box.y],
                [box.x + box.w, box.y],
                [box.x, box.y + box.h],
                [box.x + box.w, box.y + box.h]
            ];
            for (const [cx, cy] of corners) {
                ctx.fillRect(cx - HANDLE_SIZE / 2, cy - HANDLE_SIZE / 2, HANDLE_SIZE, HANDLE_SIZE);
            }

            const realW = Math.round((box.w / cw) * img.width);
            const realH = Math.round((box.h / ch) * img.height);
            infoBar.textContent = t.modalInfo(img.width, img.height, realW, realH, ratioLabel);
        };

        let dragMode = null;
        let startMouse = { x: 0, y: 0 };
        let startBox = { ...box };

        const hitTest = (mx, my) => {
            const hit = (hx, hy) => Math.abs(mx - hx) <= HANDLE_SIZE && Math.abs(my - hy) <= HANDLE_SIZE;
            if (hit(box.x, box.y)) return "tl";
            if (hit(box.x + box.w, box.y)) return "tr";
            if (hit(box.x, box.y + box.h)) return "bl";
            if (hit(box.x + box.w, box.y + box.h)) return "br";
            if (mx >= box.x && mx <= box.x + box.w && my >= box.y && my <= box.y + box.h) return "move";
            return null;
        };

        canvas.addEventListener("mousedown", (e) => {
            const rect = canvas.getBoundingClientRect();
            const mx = e.clientX - rect.left;
            const my = e.clientY - rect.top;
            dragMode = hitTest(mx, my);
            startMouse = { x: mx, y: my };
            startBox = { ...box };
        });

        const onMouseMove = (e) => {
            const rect = canvas.getBoundingClientRect();
            const mx = e.clientX - rect.left;
            const my = e.clientY - rect.top;

            if (!dragMode) {
                const hover = hitTest(mx, my);
                canvas.style.cursor = hover === "move" ? "move" : (hover ? "nwse-resize" : "default");
                return;
            }

            const dx = mx - startMouse.x;
            const dy = my - startMouse.y;

            if (dragMode === "move") {
                box.x = startBox.x + dx;
                box.y = startBox.y + dy;
            } else if (dragMode === "br") {
                const newW = Math.max(20, startBox.w + dx);
                box.w = newW;
                box.h = newW / targetAspect;
            } else if (dragMode === "bl") {
                const newW = Math.max(20, startBox.w - dx);
                box.w = newW;
                box.h = newW / targetAspect;
                box.x = startBox.x + (startBox.w - box.w);
            } else if (dragMode === "tr") {
                const newW = Math.max(20, startBox.w + dx);
                box.w = newW;
                box.h = newW / targetAspect;
                box.y = startBox.y + (startBox.h - box.h);
            } else if (dragMode === "tl") {
                const newW = Math.max(20, startBox.w - dx);
                box.w = newW;
                box.h = newW / targetAspect;
                box.x = startBox.x + (startBox.w - box.w);
                box.y = startBox.y + (startBox.h - box.h);
            }
            clampBox();
            draw();
        };

        const onMouseUp = () => {
            dragMode = null;
        };

        const applyCropAndClose = () => {
            const norm = {
                x: Number((box.x / cw).toFixed(6)),
                y: Number((box.y / ch).toFixed(6)),
                w: Number((box.w / cw).toFixed(6)),
                h: Number((box.h / ch).toFixed(6))
            };
            if (cropWidget) cropWidget.value = JSON.stringify(norm);
            if (fitWidget) fitWidget.value = "Visual Crop (Resize to Target)";
            if (onApplied) onApplied();
            node.setDirtyCanvas(true, true);
            closeModal();
        };

        const onKeyDown = (e) => {
            const stepRealPx = e.shiftKey ? 10 : 1;
            const stepX = (stepRealPx / img.width) * cw;
            const stepY = (stepRealPx / img.height) * ch;

            let handled = true;
            switch (e.key) {
                case "ArrowLeft":
                    box.x -= stepX;
                    break;
                case "ArrowRight":
                    box.x += stepX;
                    break;
                case "ArrowUp":
                    box.y -= stepY;
                    break;
                case "ArrowDown":
                    box.y += stepY;
                    break;
                case "Enter":
                    applyCropAndClose();
                    break;
                case "Escape":
                    closeModal();
                    break;
                default:
                    handled = false;
            }

            if (handled) {
                e.preventDefault();
                e.stopPropagation();
                if (e.key.startsWith("Arrow")) {
                    clampBox();
                    draw();
                }
            }
        };

        window.addEventListener("mousemove", onMouseMove);
        window.addEventListener("mouseup", onMouseUp);
        window.addEventListener("keydown", onKeyDown, true);

        const closeModal = () => {
            window.removeEventListener("mousemove", onMouseMove);
            window.removeEventListener("mouseup", onMouseUp);
            window.removeEventListener("keydown", onKeyDown, true);
            if (overlay.parentNode) {
                document.body.removeChild(overlay);
            }
        };

        const footer = document.createElement("div");
        Object.assign(footer.style, {
            display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", marginTop: "4px", flexWrap: "wrap"
        });

        const leftGroup = document.createElement("div");
        Object.assign(leftGroup.style, { display: "flex", gap: "8px" });

        const rightGroup = document.createElement("div");
        Object.assign(rightGroup.style, { display: "flex", gap: "8px" });

        const makeBtn = (label, bg) => {
            const b = document.createElement("button");
            b.textContent = label;
            Object.assign(b.style, {
                padding: "8px 14px", border: "none", borderRadius: "5px",
                backgroundColor: bg, color: "#fff", cursor: "pointer", fontWeight: "bold", fontSize: "12px"
            });
            return b;
        };

        const centerResetBtn = makeBtn(t.modalCenterReset, "#2e6b5e");
        centerResetBtn.onclick = () => {
            initDefaultBox();
            clampBox();
            draw();
        };

        const clearResetBtn = makeBtn(t.modalReset, "#6e3b3b");
        clearResetBtn.onclick = () => {
            if (cropWidget) cropWidget.value = "";
            if (fitWidget && fitWidget.value === "Visual Crop (Resize to Target)") {
                fitWidget.value = "Fit & Pad";
            }
            if (onApplied) onApplied();
            node.setDirtyCanvas(true, true);
            closeModal();
        };

        const cancelBtn = makeBtn(t.modalCancel, "#3a3a3a");
        cancelBtn.onclick = closeModal;

        const applyBtn = makeBtn(t.modalApply, "#007acc");
        applyBtn.onclick = applyCropAndClose;

        leftGroup.append(centerResetBtn, clearResetBtn);
        rightGroup.append(cancelBtn, applyBtn);
        footer.append(leftGroup, rightGroup);
        panel.append(header, infoBar, canvas, footer);
        overlay.appendChild(panel);
        document.body.appendChild(overlay);
        draw();
    };
    img.src = imgUrl;
}

app.registerExtension({
    name: "ComfyUI.SmartAspectRatioPad",
    async beforeRegisterNodeDef(nodeType, nodeData, app) {
        if (nodeData.name === "SmartAspectRatioPad") {
            let presetMap = {};
            try {
                const res = await api.fetchApi("/smartpad/get_presets");
                if (res.ok) {
                    const data = await res.json();
                    presetMap = data.presets || {};
                }
            } catch {}

            const onNodeCreated = nodeType.prototype.onNodeCreated;
            nodeType.prototype.onNodeCreated = function () {
                const r = onNodeCreated ? onNodeCreated.apply(this, arguments) : undefined;
                let currentLang = getLocaleKey();
                const t = I18N[currentLang];
                let presetMgrExpanded = false;

                const sizingModeWidget = this.widgets.find((w) => w.name === "sizing_mode");
                const presetWidget = this.widgets.find((w) => w.name === "target_preset");
                const longEdgeWidget = this.widgets.find((w) => w.name === "long_edge");
                const widthWidget = this.widgets.find((w) => w.name === "override_width");
                const heightWidget = this.widgets.find((w) => w.name === "override_height");
                const fitModeWidget = this.widgets.find((w) => w.name === "fit_mode");
                const resizeMethodWidget = this.widgets.find((w) => w.name === "resize_method");
                const padPosWidget = this.widgets.find((w) => w.name === "pad_position");
                const padColorWidget = this.widgets.find((w) => w.name === "pad_color");
                const hexColorWidget = this.widgets.find((w) => w.name === "custom_hex_color");
                const invertAlphaWidget = this.widgets.find((w) => w.name === "invert_alpha_mask");
                const cropBoxWidget = this.widgets.find((w) => w.name === "crop_box");

                toggleWidgetVisibility(cropBoxWidget, false);

                if (hexColorWidget) {
                    const origHexCb = hexColorWidget.callback;
                    hexColorWidget.callback = function (val) {
                        const cleaned = String(val || "").replace(/^#+/, "").replace(/[^0-9a-fA-F]/g, "").slice(0, 8);
                        if (hexColorWidget.value !== cleaned) {
                            hexColorWidget.value = cleaned;
                        }
                        if (origHexCb) origHexCb.apply(this, arguments);
                    };
                }

                const openCropBtn = this.addWidget("button", t.openCropBtn, null, async () => {
                    try {
                        const res = await api.fetchApi("/smartpad/get_presets");
                        if (res.ok) {
                            const data = await res.json();
                            presetMap = data.presets || presetMap;
                        }
                    } catch {}
                    openVisualCropModal(this, presetMap, () => refreshDynamicWidgets());
                });

                const toggleMgrBtn = this.addWidget("button", t.presetMgrToggleClosed, null, () => {
                    presetMgrExpanded = !presetMgrExpanded;
                    const currT = getTexts();
                    toggleMgrBtn.name = presetMgrExpanded ? currT.presetMgrToggleOpen : currT.presetMgrToggleClosed;
                    refreshDynamicWidgets();
                });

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
                        presetMap = data.preset_map || presetMap;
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
                        presetMap = data.preset_map || presetMap;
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
                        presetMap = data.preset_map || presetMap;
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
                        presetMap = data.preset_map || presetMap;
                        presetWidget.options.values = data.presets;
                        if (data.presets.includes(currentSelected)) {
                            presetWidget.value = currentSelected;
                        }
                        this.setDirtyCanvas(true, true);
                    }
                });

                const presetMgrWidgets = [addBtn, delBtn, upBtn, downBtn, sortCombo, sortBtn];

                const hasAlphaMaskConnected = () => {
                    if (!this.inputs) return false;
                    const alphaInp = this.inputs.find((inp) => inp.name === "alpha_mask");
                    return !!(alphaInp && alphaInp.link != null);
                };

                const refreshDynamicWidgets = () => {
                    const sMode = sizingModeWidget?.value;
                    const fMode = fitModeWidget?.value;
                    const pColor = padColorWidget?.value;

                    toggleWidgetVisibility(longEdgeWidget, sMode === "Aspect Ratio + Long Edge");
                    toggleWidgetVisibility(resizeMethodWidget, fMode !== "Crop & Pad");

                    const usesPad = fMode !== "Visual Crop (Resize to Target)";
                    toggleWidgetVisibility(padPosWidget, usesPad);
                    toggleWidgetVisibility(padColorWidget, usesPad);
                    toggleWidgetVisibility(hexColorWidget, usesPad && pColor === "custom_hex");

                    toggleWidgetVisibility(invertAlphaWidget, hasAlphaMaskConnected());

                    for (const w of presetMgrWidgets) {
                        toggleWidgetVisibility(w, presetMgrExpanded);
                    }

                    const minSize = this.computeSize();
                    this.setSize([Math.max(this.size[0], minSize[0]), minSize[1]]);
                    this.setDirtyCanvas(true, true);
                };

                for (const w of [sizingModeWidget, fitModeWidget, padColorWidget]) {
                    if (w) {
                        const origCb = w.callback;
                        w.callback = function () {
                            if (origCb) origCb.apply(this, arguments);
                            refreshDynamicWidgets();
                        };
                    }
                }

                const origOnConnectionsChange = this.onConnectionsChange;
                this.onConnectionsChange = function () {
                    if (origOnConnectionsChange) origOnConnectionsChange.apply(this, arguments);
                    refreshDynamicWidgets();
                };

                const origConfigure = this.onConfigure;
                this.onConfigure = function () {
                    if (origConfigure) origConfigure.apply(this, arguments);
                    setTimeout(() => refreshDynamicWidgets(), 0);
                };

                setTimeout(() => refreshDynamicWidgets(), 0);

                const onDrawForeground = this.onDrawForeground;
                this.onDrawForeground = function () {
                    const newLang = getLocaleKey();
                    if (newLang !== currentLang) {
                        const prevT = I18N[currentLang];
                        const nextT = I18N[newLang];
                        const sortIdx = Math.max(0, prevT.sortOptions.indexOf(sortCombo.value));

                        openCropBtn.name = nextT.openCropBtn;
                        toggleMgrBtn.name = presetMgrExpanded ? nextT.presetMgrToggleOpen : nextT.presetMgrToggleClosed;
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

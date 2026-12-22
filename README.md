# ComfyUI-SmartPad

A lightweight, dependency-free custom node for **ComfyUI** that dynamically adjusts image aspect ratios and adds padding (or crops) with automatic multiple-rounding, an interactive visual crop editor, context-aware dynamic UI, full alpha-channel / `LoadImage` mask passthrough, custom HEX/RGBA padding colors, GUI preset management, and bilingual UI support (English / Japanese).

[日本語の説明はこちら](#日本語ドキュメント)

---

## Features

- **Context-Aware Dynamic UI**
  - Automatically shows only the parameters relevant to your current mode (`long_edge`, `resize_method`, `pad_position`, `pad_color`, `custom_hex_color`, `invert_alpha_mask`) and collapses preset management controls into an expandable drawer to keep the node compact.
- **Full Alpha Channel & `LoadImage` Mask Passthrough**
  - Connect `LoadImage`'s `MASK` output directly into the optional `alpha_mask` input (`invert_alpha_mask` defaults to `True` to match ComfyUI's inverted transparency convention) so transparent PNGs keep their transparency without needing a separate `Join Image with Alpha` node.
  - Preserves existing 4-channel RGBA inputs automatically and outputs both a 4-channel RGBA `IMAGE` (when transparency is present or `transparent_rgba` is chosen) and an `alpha_mask` (`MASK`) alongside `pad_mask`.
- **Interactive Visual Crop & Preview Editor**
  - Open a modal editor directly from the node (`🖼️ Visual Crop & Preview Editor`) that automatically loads the preview image from connected upstream nodes.
  - Drag the aspect-locked selection frame or resize it using corner handles with a dark outer mask and rule-of-thirds grid overlay.
  - **Keyboard Shortcuts**: Use **Arrow Keys** for 1px precision nudging (**Shift + Arrow** for 10px), **Enter** to apply, and **Esc** to close. Includes a one-click **Reset Box to Center** button.
- **Flexible Sizing Modes**
  - **Exact Resolution**: Fits, crops, or pads images to an exact target width and height.
  - **Aspect Ratio + Long Edge**: Extracts the target aspect ratio from a preset or custom dimensions and scales the canvas to a specified `long_edge` (set `0` to preserve the input image's original long edge).
- **Priority-Based Dimension Overrides**
  - Override preset values via manual widget inputs (`override_width`, `override_height`) or external `INT` node connections (`ext_width`, `ext_height`).
  - Priority order: `External INT Input > Manual Override > Selected Preset`.
- **Automatic Multiple Rounding (`divisible_by`)**
  - Automatically rounds up final dimensions to multiples of `1`, `8`, `16`, `32`, or `64` to match model requirements (e.g., FLUX, SDXL, Wan2.1).
- **4 Fit & Crop Modes (`fit_mode`)**
  - **Fit & Pad**: Scales the image up or down to fit inside the target frame while preserving aspect ratio, then pads the remaining area.
  - **Shrink Only & Pad**: Downscales only if the image exceeds the target size; keeps smaller images at their original resolution and pads around them.
  - **Crop & Pad**: Keeps original pixel scale without resizing; crops overflowing edges and pads shorter edges based on `pad_position`.
  - **Visual Crop (Resize to Target)**: Crops the exact region defined in the visual editor (`crop_box`) and resizes it cleanly to the target resolution without padding.
- **Selectable Resize Interpolation**
  - Supports `lanczos`, `bicubic`, `area`, `bilinear`, and `nearest-exact` via ComfyUI's built-in `common_upscale`.
- **Custom Padding Colors & Transparent Padding**
  - Choose from `black`, `white`, `gray`, `edge_average`, **`custom_hex`** (auto-prefixed `#`, enter hex digits only like `FF5500` or 8-digit RGBA `FF550080`), or **`transparent_rgba`** (transparent padding).
- **GUI Preset Manager & Sorting**
  - Save current override dimensions as reusable presets directly from the node UI (`presets.json`).
  - Delete presets, reorder them manually (`Up` / `Down`), or batch-sort by **Width > Height**, **Aspect Ratio (W/H)**, or **Name**.
- **Auto Bilingual UI (EN / JA)**
  - Automatically switches node labels, options, and GUI buttons between English and Japanese based on ComfyUI's `Comfy.Locale` setting.

---

## Installation

1. Navigate to your ComfyUI `custom_nodes` directory:
   ```bash
   cd ComfyUI/custom_nodes/
   ```
2. Clone this repository (or place the files in a folder named `ComfyUI-SmartPad`):
   ```bash
   git clone https://github.com/<your-username>/ComfyUI-SmartPad.git
   ```
3. Verify the directory structure:
   ```text
   ComfyUI/custom_nodes/ComfyUI-SmartPad/
   ├── __init__.py
   ├── README.md
   ├── LICENSE
   ├── .gitignore
   ├── web/
   │   └── smart_pad.js
   └── locales/
       └── ja/
           ├── main.json
           └── nodeDefs.json
   ```
4. Restart ComfyUI. No additional `pip` packages are required.

---

## Node Reference

Search for **`Smart Aspect Ratio & Pad`** (Category: `image/transform`).

### Inputs

| Parameter | Type | Description |
| :--- | :--- | :--- |
| `image` | `IMAGE` | Input image or batch of images (3-channel RGB or 4-channel RGBA). |
| `sizing_mode` | `COMBO` | `Exact Resolution` or `Aspect Ratio + Long Edge`. |
| `target_preset` | `COMBO` | Select a saved resolution/aspect ratio preset. |
| `long_edge` | `INT` | *(Shown in `Aspect Ratio + Long Edge` mode)* Target long edge in pixels (`0` = use input image's long edge). |
| `override_width` | `INT` | Manual width override (`0` = disabled). |
| `override_height` | `INT` | Manual height override (`0` = disabled). |
| `divisible_by` | `COMBO` | Rounds up final width and height to a multiple of `1`, `8`, `16`, `32`, or `64`. |
| `fit_mode` | `COMBO` | `Fit & Pad`, `Shrink Only & Pad`, `Crop & Pad`, or `Visual Crop (Resize to Target)`. |
| `resize_method` | `COMBO` | *(Hidden in `Crop & Pad` mode)* Interpolation algorithm (`lanczos`, `bicubic`, `area`, `bilinear`, `nearest-exact`). |
| `pad_position` | `COMBO` | *(Hidden in `Visual Crop` mode)* Anchor alignment for image placement or cropping (`center`, `top-left`, `top-center`, `bottom-center`). |
| `pad_color` | `COMBO` | *(Hidden in `Visual Crop` mode)* Fill color for padded areas (`black`, `white`, `gray`, `edge_average`, `custom_hex`, `transparent_rgba`). |
| `custom_hex_color` | `STRING` | *(Shown when `pad_color` is `custom_hex`)* Hex digits without `#` (`RRGGBB` or `RRGGBBAA`, e.g., `FF5500`). |
| `invert_alpha_mask` | `BOOLEAN` | *(Shown when `alpha_mask` is connected)* `True` = `LoadImage` convention (`1.0` = transparent), `False` = direct alpha (`1.0` = opaque). |
| `alpha_mask` *(Optional)* | `MASK` | Optional transparency mask input (connect directly from `LoadImage`'s `MASK` output). |
| `ext_width` *(Optional)* | `INT` | External width input from another node (highest priority). |
| `ext_height` *(Optional)* | `INT` | External height input from another node (highest priority). |

### Outputs

| Output | Type | Description |
| :--- | :--- | :--- |
| `image` | `IMAGE` | Resized/cropped and padded image (3-channel RGB or 4-channel RGBA). |
| `pad_mask` | `MASK` | Binary mask (`1.0` = padded area, `0.0` = original image placement area). |
| `alpha_mask` | `MASK` | Transparency mask (`1.0` = transparent, `0.0` = opaque) reflecting both input alpha and transparent padding. |
| `final_width` | `INT` | Final output width after rounding. |
| `final_height` | `INT` | Final output height after rounding. |

---

## License

This project is released under the [MIT License](LICENSE).

---

<a id="日本語ドキュメント"></a>
## 日本語ドキュメント

**ComfyUI-SmartPad** は、任意の画像をComfyUIのワークフローに入力する際、指定したアスペクト比や解像度に合わせて**余白追加（パディング）・リサイズ・切り抜き（クロップ）**を自動で行うカスタムノードです。追加ライブラリ不要で動作します。

### 主な機能

- **選択状態に応じた動的UI表示**
  - 選択中のモードや配線状態に応じて必要なパラメータ（長辺サイズ・補間方法・余白位置・余白カラー・カラーコード入力・アルファマスク反転など）だけが自動表示されます。プリセット管理・ソートボタンも折りたたみ収納できるため、ノードが縦長になりすぎません。
- **透過PNG（アルファチャンネル）＆ `LoadImage` の `MASK` 直接入力対応**
  - 標準の `LoadImage` ノードの `MASK` ピンを本ノードの `alpha_mask` に直接繋ぐだけで、別途 `Join Image with Alpha` ノードを挟まずに透過PNGの透明部分を維持したまま余白追加・リサイズ・切り抜きができます（`invert_alpha_mask` は初期状態で `LoadImage` 仕様の反転ONになっています）。
  - 出力側も4チャンネルRGBAの `IMAGE` と、ComfyUI標準形式の `alpha_mask`（透明=1.0, 不透明=0.0）の両方を出力します。
- **ビジュアルクロップ＆プレビューエディタ**
  - ノード上の **`🖼️ ビジュアルクロップ＆プレビュー編集`** ボタンから、接続された上流ノードの画像をプレビュー表示する専用モーダルを開けます。
  - 目標アスペクト比にロックされた枠のドラッグ移動、四隅ハンドルによる拡大縮小、三分割グリッド・枠外ダークマスク表示に対応しています。
  - **キーボードショートカット対応**: **矢印キー**で元画像基準1pxずつの微調整（**Shift + 矢印キー**で10px移動）、**Enter**で適用、**Esc**でキャンセルが可能です。枠だけを中央最大位置に戻すリセットボタンも備えています。
- **2つのサイズ決定モード (`sizing_mode`)**
  - **Exact Resolution（指定解像度）**: プリセットや数値指定の絶対解像度に合わせて枠を作成します。
  - **Aspect Ratio + Long Edge（アスペクト比固定＋長辺指定）**: プリセット等の縦横比を維持したまま、指定した長辺サイズ（`long_edge`）に自動計算します（`0` を指定すると元画像の長辺サイズを維持します）。
- **外部ノード入力＆数値オーバーライド**
  - 他ノードからの `INT` 入力（`ext_width` / `ext_height`）や手入力オーバーライド（`override_width` / `override_height`）に対応。
  - 優先順位: `外部INT入力 > 手入力オーバーライド > プリセット選択`
- **倍数切り上げ (`divisible_by`)**
  - 出力解像度を `8`, `16`, `32`, `64` などの倍数へ自動切り上げし、各種生成モデル（FLUX, SDXL, Wan2.1 等）の解像度制約に適合させます。
- **4種類のフィット・切り抜きモード (`fit_mode`)**
  - **Fit & Pad**: アスペクト比を維持して枠内に拡大・縮小し、足りない部分に余白を追加します。
  - **Shrink Only & Pad**: 元画像が目標より大きい場合のみ縮小し、小さい場合は原寸のまま余白を追加します。
  - **Crop & Pad**: 拡大・縮小を行わず、はみ出る辺は切り抜き、足りない辺には余白を追加します。
  - **Visual Crop (Resize to Target)**: ビジュアルエディタで指定した範囲を切り抜き、目標解像度へそのままリサイズします（余白なし）。
- **余白カラー指定（HEX / RGBA）＆透明アルファチャンネル対応**
  - `black` / `white` / `gray` / `edge_average` に加え、**カラーコード指定（`custom_hex`：`#`自動付与で16進数のみ入力、`RRGGBB` および半透明の `RRGGBBAA` 対応）** や **透明アルファチャンネル（`transparent_rgba`：余白を完全透過の4ch RGBA画像として出力）** を選択できます。
- **GUIからのプリセット管理・ソート機能**
  - ノード下部の折りたたみメニューから、現在のオーバーライド値をプリセットとして `presets.json` に保存・削除できます。
  - 手動での上下移動（`↑` / `↓`）や、**左辺 > 右辺（W > H）**・**アスペクト比順（W/H 降順）**・**名前順**での一括ソートが可能です。
- **日英UI自動切り替え**
  - ComfyUIの環境設定（`Comfy.Locale`）に連動し、日本語UIと英語UIが自動で切り替わります。

### 導入方法

1. `ComfyUI/custom_nodes/` フォルダ内に `ComfyUI-SmartPad` フォルダを作成し、各ファイルを配置します（または `git clone` します）。
2. ComfyUIを再起動し、ノード検索から **`スマート アスペクト比＆余白追加`**（英語UIでは **`Smart Aspect Ratio & Pad`**）を追加します。

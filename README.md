# Portfolio 作品集網站

用 VS Code 打開這個資料夾，安裝 **Live Server** 擴充套件後，在 `index.html` 上按右鍵 →「Open with Live Server」就能預覽。
（直接雙擊 `index.html` 也能看，大部分功能都正常。）

修改檔案後會自動 commit 並推送到 GitHub。

## 檔案結構

```
index.html        首頁（Portfolio 眼睛跟著滑鼠轉 + 手寫字選單）
about.html        1.0 About me
typography.html   2.0 Typography & Layout
poster.html       2.5 Poster（海報卡片格，新增）
web.html          3.0 Web Design
interaction.html  3.5 Interaction Design（影片 + 說明 + 過程照，新增）
packaging.html    4.0 Packaging & Binding
fine-arts.html    5.0 Fine Arts（瀑布流 + 分類篩選 + 點圖放大）

頁面順序（上一頁／下一頁）：
About → Typography → Poster → Web → Interaction → Packaging → Fine Arts

css/style.css     全部樣式（最上面的 :root 可以改顏色、字體）
js/main.js        首頁眼睛跟隨滑鼠
js/lightbox.js    點圖放大檢視（所有 class="zoomable" 的圖片）
js/gallery.js     Fine Arts 瀑布流排版
js/artworks.js    Fine Arts 作品清單（新增 / 刪除 / 排序作品改這裡）

images/
  logo/           首頁 logo（眼睛已拆成 pupil1.png、pupil2.png）、內頁 logo
  hand/           手寫字 PNG（首頁選單 + 各頁標題）
  about/          大頭照、學校 logo、QR code
  typography/     字體作品
  web/            台藝好課
  poster/         海報作品（poster-01.jpg、poster-02.jpg…）
  interaction/    互動作品的影片 .mp4 和照片
  packaging/      夢境檔案、綠色包裝設計、Ragazza
  fine-arts/full  作品大圖（點開時顯示）
  fine-arts/thumb 作品縮圖（瀑布流顯示）
```

## 常見修改

**新增海報**：圖片放進 `images/poster/`，到 `poster.html` 複製一個
`<article class="poster-card">…</article>`，改圖片檔名、標題、說明。

**新增互動作品**：影片和照片放進 `images/interaction/`，到 `interaction.html` 複製一整個
`<article class="ix">…</article>`，改裡面的檔名和文字。用 YouTube 的話，照註解把 `<video>` 換成 `<iframe>`。

**還沒放圖片的位置**會顯示虛線框和該放的檔名，放進去之後就會自動出現。

**換掉 Poster / Interaction Design 的手寫字**：目前的 `images/hand/poster.png`、
`images/hand/interaction.png` 是暫時用字型做的，請用你自己的手寫字（白字、透明背景、寬 700px）
同檔名覆蓋，風格才會跟其他分類一致。

**再新增一個全新分類**（例如 3D、Motion）：
1. 複製 `poster.html` 改名（例如 `motion.html`），換標題手寫字和內容
2. 手寫字 PNG 放進 `images/hand/`
3. `index.html` 的選單複製一個 `<a class="hand-link …">`，在 `css/style.css` 第 2 節給它一個位置
   （例如 `.hand-link--xx { left: …; top: …; width: …; }`，手機版在第 13 節響應式裡也要加）
4. 把前後兩頁底部的「上一頁／下一頁」連結改成串到新頁面

**換手寫字**：把新的 PNG 用同樣檔名放進 `images/hand/` 覆蓋就好。
建議白色字、透明背景（內頁會自動反轉成黑色）。

**眼睛移動幅度**：`js/main.js` 最上面的 `MAX_X`、`MAX_Y`（數字越大眼睛轉越多）。

**新增 Fine Arts 作品**：圖片放進 `images/fine-arts/full/`（和 `thumb/`），
再到 `js/artworks.js` 加一行，例如：
```js
{ file: 'my-new-work.jpg', category: 'watercolor', title: '靜物 2026', w: 720, h: 540 },
```
`title` 會顯示在放大檢視下方，目前都是空的，可以補上作品名稱。

**Poster / Interaction Design 目前暫時隱藏**（頁面檔案還在，只是首頁和上下頁不會連過去）。放好作品後要恢復：
1. `index.html` 選單裡把 Poster、Interaction 兩個連結的 `<!-- -->` 註解拿掉
2. `typography.html`、`web.html`、`packaging.html` 底部的上下頁連結照旁邊註解改回來
3. `css/style.css` 響應式區的 `.hand-link--center` 改回 `top: 73vh; top: 73svh;`

**還沒放的圖片**（頁面上會顯示虛線框）：
- `images/poster/poster-01.jpg` ~ `poster-04.jpg` — 海報作品
- `images/interaction/` — 三個互動作品的影片（.mp4）和照片（-1/-2/-3.jpg）

**QR code 連結**：`about.html` 裡兩個 `href="#"` 換成你的 Behance / LinkedIn 網址。

## Fine Arts 圖片處理說明

- 原始 HEIC 照片已轉成 JPG，裁掉地板、紙膠帶、拖鞋等背景。
- 三組重複拍攝的照片只保留一張（IMG_3383/3384、IMG_3393/3394、IMG_3400/3401）。
- 轉正的照片：IMG_3367、IMG_3395（轉 180°）、IMG_3387、IMG_3388（轉 90°）。
  如果有其他張方向不對，可以用任何看圖軟體旋轉後覆蓋 `full/` 和 `thumb/` 裡的同名檔案，
  並把 `artworks.js` 裡那一張的 `w`、`h` 對調。

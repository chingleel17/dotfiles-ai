# Spaces Compact

> 在 Herdr App 的 Spaces 側欄顯示 Git 分支，方便辨識各工作區。

繁體中文 | [English](README.en.md)

## 安裝與使用

依[環境設定](../../../docs/setup.md)連結 Herdr App mods。在使用中的 `layouts/<名稱>.json`，將 Spaces 區塊的 `content.mod` 從 `spaces` 改成 `spaces-compact`。若使用 App 內建版面，先複製成自訂版面再修改。

Space 的狀態點顯示在每列右側。展開的側欄會在 Space 名稱下方顯示 Git 分支；分支是 `main`、`master`，或最後一段與 Space 同名時只顯示一行，滑鼠移到該列可查看分支。主 checkout 與 worktree 都開成 Space 時，worktree 會縮排在主 checkout 下。mod 優先使用 Space 內第一個有工作目錄的終端，沒有時使用 Space 的資料夾。

## 來源與授權

衍生自 Herdr App v0.1.18 的 Spaces mod，授權見 [LICENSE](LICENSE)。

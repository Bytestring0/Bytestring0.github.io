# mizuki

[Bytestring Blog](https://bytestring.top/) 的源码。文章写在 Obsidian 里，Astro 将公开笔记生成静态页面。首页是湖面导航，文章按时间横向排列，分类、标签、友链和项目共享同一套总览。所有文章使用同一个阅读器。

## 本地运行

使用 Node.js 22.12+ 和 pnpm 10.22.0。在仓库根目录执行：

```sh
pnpm install --frozen-lockfile
pnpm dev
```

```sh
pnpm check       # Astro / TypeScript 检查
pnpm build       # 生成 dist/
pnpm test        # 验证构建后的页面、时间线、总览和笔记发布规则
pnpm preview     # 预览生产构建
```

默认使用本地笔记，不需要另建内容仓库。`pnpm deploy` 会构建、暂存所有改动、提交并推送，并非预览命令。推送到 `main` 后，GitHub Actions 将 `dist/` 发布到 `pages` 分支。

## 写作与发布

- 在 Obsidian 打开 `src/content/posts/`，或用 `pnpm new-post "分类/文章标题"` 新建笔记。新建笔记默认不发布。
- 公开笔记需要 `title` 和 `published`。`publish: false` 或 `draft: true` 会阻止发布。旧笔记未写 `publish` 时仍按原规则处理。**不发布不等于不提交到 Git**，请勿在公开仓库保存私密内容。
- `scripts/obsidian/` 负责发布过滤、附件、双链与工作台。只有修改工作台源码时才需要 `pnpm obsidian:build`。
- `src/content/spec/about.md` 是关于页正文；`src/data/friends.ts` 和 `src/data/github-repos.json` 是友链和项目数据。

## 浏览器 Linux 终端

右上角终端按钮或 `` Ctrl+` `` 打开、最小化 Linux。点 `+` 新建独立 shell，点旁边的下拉按钮可以复制、粘贴和查看快捷键。双击标题栏空白处切换最大化。手机上可横滑标签栏，下方有 Esc、Tab、Ctrl 与方向键。

首次打开终端或点击代码块的「运行」时才启动 Linux，需要浏览器支持 WebAssembly JSPI。Python、GCC、Neovim、Icarus Verilog、Yosys、GTKWave 和 ngspice 在首次调用时从本站加载。进入 `/workspace/examples` 后可以用 `make sim`、`make wave`、`make synth`、`make mos` 运行示例。

```sh
cat /blog/README.txt
tree /blog/articles
rg -n 时序 /blog/articles/EDA
open /blog/articles/EDA/*上*
toc          # 列出当前网页的文章目录
goto 3       # 最小化终端并定位到第 3 节
clear-cache  # 弹窗确认后结束所有终端并清空本浏览器的 Linux 数据盘
busybox --list
```

`/blog/articles/` 只读，仅收录公开且未加密的文章。终端标签共享同一台 Linux。工作区 `/workspace` 和主目录 `/root` 挂载在本网站的 IndexedDB 数据盘上。编辑器保存的脚本、运行结果、配置和历史记录在刷新、关闭窗口或退出后仍然保留。刷新或关闭整个终端会结束进程，未保存的编辑和系统目录的更改不会保留。

同一浏览器中一次只允许一个网页写入数据盘。需要多个 shell 时请点终端的 `+`。只有执行 `clear-cache` 并在浏览器中确认才会重置这块盘，博客偏好设置不受影响。重置后点「重新启动」恢复内置示例。数据不会同步到其他设备或上传到 GitHub，清除网站数据、结束无痕会话或浏览器回收存储空间也可能使文件丢失，请另行备份重要文件。

### 在文章里运行代码

在 Markdown 围栏的语言后加 `run`，可选 `file` 指定文件名。例如

````md
```python run file="demo.py"
for i in range(3):
    print("你好", i)
```
````

读者点击「运行」后，网页在新标签的 `/workspace/run-XXXXXX` 随机目录写入文件并执行。可以在同一标签输入 `nvim demo.py` 修改，再用 `python3 demo.py` 重跑。再次点「运行」会从文章创建新副本。代码可读写同一数据盘上的所有文件，请只运行信任的内容。

支持 `python`、`sh`、`bash`、`zsh`、`lua`、`c`、`verilog`、`systemverilog` 和 `spice`，默认文件名依次为 `main.py`、`main.sh`、`main.sh`、`main.zsh`、`main.lua`、`main.c`、`main.v`、`main.sv` 和 `main.cir`。文件名限 80 个字符，首字符可用中英文、数字或下划线，后续可加点号和连字符。扩展名与默认值一致。普通代码块、未支持的语言和无效文件名不显示运行按钮。

`src/assets/linux/init.zsh` 配置 Zsh 5.9、Oh My Zsh、Git、extract、历史建议、语法高亮和补全。`shell-aarch64.tgz` 和 `tools-aarch64.tgz` 是从 Alpine 3.22 ARM64 软件包及上游 Zsh 插件整理的离线运行文件，包含本地 Git、Bash、Nano、htop、fzf、jq、tmux、SQLite、Lua、GNU Make、TinyCC 等，不是完整发行版。包版本、上游源和许可见 `src/assets/linux/tools.LICENSE`。终端使用 JetBrains Mono Latin（OFL）。

`src/assets/linux/rg-aarch64.gz` 是 `@vscode/ripgrep-linux-arm64@1.18.0` 的静态 musl 版 `bin/rg`（ripgrep 15.0.0），以 `gzip -n -9` 压缩。解压后的 SHA-256 为 `e152ea689d6e8420357e592f0d8253b96476c164118ca3e6e13074fa1705ddda`。内核、BusyBox、终端和工具的来源及许可见 `/linux-licenses.txt`；发布二进制时须同时遵守 GPL 对对应源码提供的要求。

## 代码入口

| 位置 | 职责 |
| --- | --- |
| `src/config.ts` | 站点、作者、许可与固定链接 |
| `src/layouts/LakeLayout.astro` | 导航、主题与页面切换 |
| `src/components/lake/` | 时间线、分支索引、总览与阅读器 |
| `src/scripts/lake/` | WebGL 水面、相机、搜索与阅读交互 |
| `src/styles/` | 基础样式、湖面和总览 |
| `src/plugins/` | Markdown、公式、代码块和图表处理 |
| `src/pages/` | 静态路由、搜索、RSS、Atom 和日历数据 |

## 许可与来源

本仓库独立维护。早期代码来自 [Mizuki](https://github.com/matsuzaka-yuki/mizuki) 和 [Fuwari](https://github.com/saicaca/fuwari)。本站已替换布局、导航、阅读器、搜索和发布流程。保留 [Apache-2.0](LICENSE) 和 [MIT](LICENSE.MIT) 许可与原作者声明。文章许可见各文章页，第三方资源遵循各自的许可。

# 7game

一个适合继续开发双人小游戏的网页联机框架。

## 当前功能

- 房主创建 6 位房间号
- 第二位玩家输入房间号加入
- 双方连接状态提示
- 一个用于验证数据同步的共享计数按钮
- 手机和桌面端响应式界面
- 参考《Message From Aliens》的黑金外星牌桌界面

项目使用 [PeerJS](https://peerjs.com/) 建立浏览器之间的点对点连接，因此静态部署到 GitHub Pages 即可运行，不需要自行维护游戏服务器。

牌桌原型使用社区制作的 Xingyu 字体。该字体仅限个人非商业使用，详见 [`FONT-NOTICE.md`](FONT-NOTICE.md)。

## 本地预览

直接使用静态服务器打开项目目录，例如 VS Code Live Server。由于浏览器安全限制，不建议直接双击 `index.html` 测试。

## GitHub Pages

在仓库的 **Settings → Pages** 中，将发布源设置为 **Deploy from a branch**，选择 `main` 分支和 `/ (root)` 目录。发布后网址通常是：

`https://holdwoodd.github.io/7game/`

## 下一步开发

把 `app.js` 中的共享 `score` 状态替换为具体游戏状态，并通过 `send()` 发送移动、出牌或回合事件。正式竞技游戏还应增加状态校验、断线重连和防作弊机制。

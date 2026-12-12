# 架构与开发

项目为原生静态网页，无运行时框架、第三方 npm 依赖或服务端。

`src/index.html` 定义四个面板及所有控件，样式集中在 `src/css/app.css`。经典 `defer` 脚本按 HTML 中声明的依赖顺序运行；不需要将 HTML 再嵌进 JavaScript 或修改某个旧大 HTML 才能构建。

| 模块 | 职责 |
| --- | --- |
| `firmware/flasher.js` | 唯一 IPS 目标、升级接口及写入/校验流程；不包含固件数据 |
| `device/screen-client.js` | 槽位 INFO、LIST、DELETE 和 ACK 协议 |
| `device/connection.js` | 唯一普通设备连接、互斥操作、烧录交接、成功后重连 |
| `ui/tabs.js` | 四个静态标签页及键盘导航 |
| `ui/animation-manager.js` | 槽位界面、删除确认与日志 |
| `ui/basic-info.js` | 电量、灯光状态与粗略续航 |
| `firmware/bin-validator.js` | 本地镜像结构与范围检查，不访问 HID |
| `firmware/source.js` | 本地文件选择、确认、SHA-256 和只读写入快照 |
| `ui/theme-browser.js` | 主题浏览弹窗、320×172 封面与 GIF、经校验和确认后选用 |
| `src/viewer/` | 点击 3D 后才加载的键盘模型、交互和 Three.js r150（MIT） |

## 3D 键盘预览

首页展示静态图。打开预览时，`ui/basic-info.js` 才加载本地渲染器、样式和 GLB。画面只在交互或视图过渡时更新，关闭弹窗会中止请求、移除事件监听并释放 WebGL 资源。离线包通过同目录下的 `viewer/` 加载预览，请保留该目录。

`node scripts/keyboard-model.mjs` 同时生成整机 `src/viewer/rainy75.glb` 和独立轴体 `src/viewer/switch.glb`。轴体由 `scripts/switch-model.mjs` 建模，整机内按材质分批渲染 79 颗轴。轴体近景复用整机中的网格，单独移动十字轴心，无需再次下载。

模型参考 17.4 mm 前高和 8.5° 输入角。USB 后壁从凹槽向下弯至底面，弧线仅沿前后方向变化，以保持正视图两端竖直、底边水平。后壳弧度、轴体 3.6 mm 行程、内部结构及模组均为外观示意。

整机读取器只支持该生成脚本输出的单缓冲区、平铺节点和无外部资源的网格。替换模型时需要一起检查节点标记、轴体网格的 `extras.switchPart` 标记和 `stem` 材质、坐标系及按键映射。

预览通过 `RainyCatalog.previews()` 获取已校验目录内的封面，优先显示烧录页已选主题。预览不访问 HID，也不下载 BIN。按键反馈只响应弹窗中的浏览器键盘事件。热力图由用户开启，按键次数只保留在当次预览的内存中，关闭即清空。仅配色写入 `rainy-3d-color`。

普通设备操作必须通过 `RainyConnection.run()`。不能在 UI 模块中重新打开或关闭共享 HIDDevice。烧录前先释放普通接口，交由升级流程管理；只有已授权接口可以自动重连。

固件数组仅保存在当前页面闭包内。传给烧录器的是副本，不写入 LocalStorage、IndexedDB、HTML 或仓库。修改固件文件读取功能时，保留“选择/确认/开始烧录”三个独立步骤。

## 开发命令

`npm run dev` 启动 localhost。`npm test` 运行带模拟 HID 的行为检查，`npm run check` 检查脚本、静态资源和目录清单，`npm run build` 生成可部署的 `dist`。

普通构建只收集 `src` 和公开目录清单明确引用的固件及预览文件，不会扫描或打包仓库旁边的旧固件、个人路径及测试 ZIP。没有公开目录项时，输出中没有 BIN。

本地开发服务将忽略目录中的本地条目合并到返回的社区清单，不修改公开 JSON。只有显式 `--include-local` 构建会复制本地样例，且该标志在 CI 中会被拒绝。前端也只在 localhost 接受 `private` 条目。

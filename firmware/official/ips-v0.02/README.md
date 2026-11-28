# Rainy75 V2 原厂 IPS 固件 v0.02

这份原版固件可用于恢复 Rainy75 V2 的 IPS 彩屏界面。封面使用固件内的木鱼页面图形制作。

![IPS v0.02 固件封面](cover.png)

## 恢复原厂彩屏

1. 用 USB 数据线连接带 IPS 彩屏的 Rainy75 V2。
2. 在 RainyMurphy 的「固件烧录」中选择「键盘彩屏」，点击「浏览主题」。
3. 选择官方目录中的「Factory Firmware v0.02」，确认文件后点击「开始更新」，等待屏幕重启。

## 文件来源

BIN 直接从原厂 `Rainy75V2烧录工具.html` 的 `FIRMWARE.ips` 提取，原工具中的版本号为 `0x0002`。发布文件与提取结果逐字节一致。

| 项目 | 值 |
| --- | --- |
| 固件文件 | [Rainy75V2_IPS_v0.02_original.bin](Rainy75V2_IPS_v0.02_original.bin) |
| 目标部件 | Rainy75 V2 IPS 彩屏 |
| 写入起始地址 | `0x08004000` |
| 文件大小 | `502925` 字节 |
| 固件 SHA-256 | `32defab7902e57eb972a577fc6cbf3a7e57bc772d59b99f11038370412b77f41` |
| 来源 HTML SHA-256 | `c507695e23505f4a53633cb49224d365794f8c2b0a7027aa4cb4d6c6b44b5196` |

本目录已获准公开分发此原版 BIN。固件及其中的图形素材沿用厂商的原始条款。

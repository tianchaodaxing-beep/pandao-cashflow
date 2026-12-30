# 1.1.0

## 简体中文

首屏改为资金仪表盘：四张指标卡、每日余额双折线图、最低预留线、缺口阴影和逐日悬停数值。

新增按日期的收支明细，找出「月底够用、月中不够」的日子；可推演回款延期 0、7、15、30 天或自定义天数，以及单笔付款延后。

新增每日余额表、缺口预警清单的 Excel 和 CSV 导出，A4 资金安排决策单，本地 JSON 存档与读取。原月度预算完整保留，可一键带到日期明细。

改走明净白瓷界面：左侧磨砂导航、白色轻阴影卡片、皇家蓝主交互，3D 熊猫自然融入顶部指标卡。

计算层新增 cashflowAnalysis：区分「资金缺口」和「低于预留」，给出首次资金缺口月份、需补足的现金缺口和距最低预留的补足金额。

旧图只画收入柱、会遮蔽赤字；现在改为动态 SVG 净现金流与期末余额曲线，赤字月份和低于预留月份分别标红、标黄。

编辑不再清空结果，改为实时重算；演示数据标记在编辑后自动隐藏；新增 3 套跨市场预设和一步撤销；新增一键复制财务摘要和 A4 白底打印。

## English

Rebuilt as a clean porcelain interface: frosted left navigation, white soft-shadow cards, royal blue primary actions, and the 3D panda sitting naturally on the top KPI card.

The maths adds cashflowAnalysis, which separates a cash deficit from a below-reserve month and reports the first negative month, the cash deficit and the funding gap to the reserve.

The old chart plotted income bars only and hid deficits. It is now a dynamic SVG net cash flow and closing balance curve with red deficit markers and amber below-reserve markers.

Editing no longer wipes the results; it recalculates live. The demo badge hides as soon as you edit. Three cross-market presets, a one-step undo, a one-click finance summary and A4 white-paper printing are added.

Project: Cash flow budget planner.

# 1.0.5

Version 1.0.5 fixes year-end date handling.

Starting with version 1.0.5, the tool is free for personal and non-commercial use. Commercial use requires a separate written license. Contact [tianchaodaxing@gmail.com](mailto:tianchaodaxing@gmail.com).

Version 1.0.4 and earlier releases retain their original MIT license.

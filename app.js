(function(){
  "use strict";
  const U=Pandao,E=ToolEditor,P=Planning;
  const today=new Date();
  const month=offset=>Business.dateString(new Date(today.getFullYear(),today.getMonth()+offset,1)).slice(0,7);
  const lang=()=>(typeof PandaoLang!=="undefined"&&PandaoLang.language==="en"?"en":"zh");
  const toneText=t=>t==="loss"?"资金缺口":t==="thin"?"低于预留":"充足";
  const workbench=E.workbench({
    key:"cashflow",
    title:"现金流预算工具",
    icon:"↗",
    category:"资金计划",
    description:"编排月度收入和支出，查看月底余额与资金缺口。",
    repo:"https://github.com/tianchaodaxing-beep/pandao-cashflow",
    inputTitle:"月度预算",
    outputTitle:"资金预算",
    presetsKey:"cashflow",
    columns:[
      {label:"月份",key:"month",type:"month"},
      {label:"预计收入",key:"income",type:"number",default:0},
      {label:"预计支出",key:"expense",type:"number",default:0}
    ],
    examples:[
      {month:month(0),income:20000,expense:25000},
      {month:month(1),income:15000,expense:28000},
      {month:month(2),income:40000,expense:22000}
    ],
    parameters:[["期初余额","opening",15000,"number"],["最低预留金额","reserve",8000,"number"],["币种","currency","人民币"]],
    calculateLabel:"计算现金流",
    exportLabel:"导出现金流预算",
    copyLabel:"复制财务摘要",
    compute:(rows,p)=>P.cashflowAnalysis(rows,p.opening,p.reserve),
    export:(v,p)=>v.details.map(r=>({币种:p.currency,月份:r.month,月初余额:r.opening,预计收入:r.income,预计支出:r.expense,净流入:r.net,月底余额:r.closing,最低预留金额:v.reserve,状态:r.status})),
    summary:(v,p)=>P.formatCashflowSummary(v,{currency:p.currency,lang:lang()}),
    hero:(v,p)=>({
      eyebrow:"PANDAO // AI 资金雷达",
      kpi:{label:"最低月底余额",value:U.money(v.lowest),unit:p.currency,tone:v.tone},
      aux:[["期末余额",U.money(v.closing),p.currency],["需补足缺口",U.money(v.reserveGap),p.currency]],
      status:{text:toneText(v.tone),tone:v.tone}
    }),
    view:(v,p)=>[
      E.card("净现金流与期末余额",[E.cashChart(v.details,{reserve:v.reserve})]),
      E.card("月度状态分布",[
        E.stackedBar([
          {label:"充足月",value:v.statusCounts.healthy,tone:"healthy"},
          {label:"低于预留",value:v.statusCounts.thin,tone:"thin"},
          {label:"资金缺口",value:v.statusCounts.loss,tone:"loss"}
        ],{format:n=>String(n)}),
        U.h("p",{class:"aux-line"},[
          U.h("span",{text:"预留达标月占比"}),
          U.h("strong",{text:v.reserveRatio+"%"}),
          U.h("span",{text:" · "}),
          U.h("span",{text:"共"}),
          U.h("strong",{text:String(v.details.length)}),
          U.h("span",{text:"个月"})
        ])
      ]),
      E.card("收入与支出合计",[
        E.bars([
          {label:"预计收入合计",value:v.income},
          {label:"预计支出合计",value:v.expense}
        ])
      ]),
      E.card("月度预算明细",[
        E.table([
          {label:"月份",key:"month"},
          {label:"收入",value:r=>U.money(r.income),number:true},
          {label:"支出",value:r=>U.money(r.expense),number:true},
          {label:"净流入",value:r=>U.money(r.net),number:true},
          {label:"月底余额",value:r=>U.money(r.closing),number:true,tone:r=>r.closing<0?"loss":r.closing<v.reserve?"thin":""},
          {label:"状态",key:"status"}
        ],v.details)
      ])
    ]
  });
  CashDashboard.start(workbench);
})();

import { useState, useRef, useEffect } from "react";
import {
  BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer
} from "recharts";

// ═══════════════════════════════════════════════════════════════
// 1. BANCO DE DADOS SIMULADO (Engenharia Reversa das Views SQL)
// ═══════════════════════════════════════════════════════════════
// Schema reverso de: View_ContasReceber_ContasPagar_ATRIA
//   Campos: NomeCliFor, ValorDoLancamento, DataDeEmissao, DataDeVencimento,
//           DataDePagamento, DataDePrevisao, TipoCpCr(R/P), Baixado(0/1),
//           ReceitasDespesas(R/D), DescricaoDoCentroDeCusto,
//           DescricaoDoItemDeLancamento, NumeroDaTransacao, Historico
//
// Schema reverso de: View_ContasReceber_NotaFiscal_ATRIA
//   Campos: IdNf, NomeDoCliente, ValorDoLancamento, ValorDoLancamentoBruto,
//           DataDeEmissao, DataDePagamento, Baixado

const CLIENTES = [
  "Alpha Sistemas Ltda","Beta Consultoria SA","Gama Tech Solutions",
  "Delta Digital Ltda","Epsilon Serviços SA","Zeta Automation Ltda",
  "Eta Tecnologia SA","Theta Informática Ltda","Iota Software SA",
  "Kappa Analytics","Lambda Sistemas Ltda","Mu Consulting Group",
  "Nu Data Science SA","Xi Process Automation","Omicron Tech Ltda",
  "Pi Desenvolvimento SA","Rho Services Ltda","Sigma Digital",
  "Tau Systems Ltda","Upsilon Solutions SA"
];

const FORNECEDORES = [
  "Aluguel Sede Comercial","Companhia Elétrica","Operadora Telecom",
  "Provedor Internet","Material de Escritório SA","Limpeza e Conservação",
  "Escritório Contábil ABC","Advocacia Jurídico","Agência Marketing",
  "Consultoria RH Ltda"
];

const CENTROS_CUSTO = ["Marketing","Vendas","TI","RH","Financeiro","Operações"];
const TIPOS_SERVICO = [
  "Consultoria Estratégica","Suporte Técnico","Licença de Software",
  "Treinamento Corporativo","Implementação de Sistema","Manutenção Preventiva",
  "Desenvolvimento Customizado"
];

function seededRng(seed = 42) {
  let s = seed;
  return () => { s = (Math.imul(1664525, s) + 1013904223) | 0; return (s >>> 0) / 4294967296; };
}

function addDays(dateStr, n) {
  const d = new Date(dateStr + "T12:00:00");
  d.setDate(d.getDate() + n);
  return d.toISOString().split("T")[0];
}

function buildDB() {
  const rng = seededRng(42);
  const pick = (a) => a[Math.floor(rng() * a.length)];
  const ri = (min, max) => Math.floor(min + rng() * (max - min));
  const rf = (min, max) => min + rng() * (max - min);
  const pad = (n) => String(n).padStart(2, "0");

  const cr = [], cp = [], nf = [];
  let tid = 1000, nid = 5000;

  for (let y = 2023; y <= 2025; y++) {
    for (let m = 1; m <= 12; m++) {
      const dim = new Date(y, m, 0).getDate();

      // Contas a Receber (15-25/mês) — TipoCpCr='R'
      for (let i = 0; i < ri(15, 25); i++) {
        const emissao = `${y}-${pad(m)}-${pad(ri(1, dim))}`;
        const venc = addDays(emissao, ri(7, 30));
        const pago = rng() > 0.12;
        const pgto = pago ? addDays(venc, ri(0, 10)) : null;
        const valor = ri(3000, 80000);
        const cliente = pick(CLIENTES);
        const cc = pick(CENTROS_CUSTO);
        const tipo = pick(TIPOS_SERVICO);

        cr.push({
          NomeCliFor: cliente, ValorDoLancamento: valor,
          DataDeEmissao: emissao, DataDeVencimento: venc,
          DataDePagamento: pgto, DataDePrevisao: venc,
          TipoCpCr: "R", Baixado: pago ? "1" : "0",
          ReceitasDespesas: "R", DescricaoDoCentroDeCusto: cc,
          DescricaoDoItemDeLancamento: tipo,
          NumeroDaTransacao: `TX${++tid}`, Historico: `${tipo} - ${cliente}`
        });

        // ~70% das recebíveis geram NF
        if (rng() > 0.3) {
          const bruto = Math.floor(valor * (1 + rf(0.05, 0.20)));
          nf.push({
            IdNf: `NF${++nid}`, NomeDoCliente: cliente,
            ValorDoLancamento: valor, ValorDoLancamentoBruto: bruto,
            DataDeEmissao: emissao, DataDePagamento: pgto,
            Baixado: pago ? "1" : "0"
          });
        }
      }

      // Contas a Pagar (8-14/mês) — TipoCpCr='P'
      for (let i = 0; i < ri(8, 14); i++) {
        const emissao = `${y}-${pad(m)}-${pad(ri(1, dim))}`;
        const venc = addDays(emissao, ri(15, 30));
        const pago = rng() > 0.08;
        const pgto = pago ? addDays(venc, ri(0, 5)) : null;
        const forn = pick(FORNECEDORES);

        cp.push({
          NomeCliFor: forn, ValorDoLancamento: ri(500, 20000),
          DataDeEmissao: emissao, DataDeVencimento: venc,
          DataDePagamento: pgto, TipoCpCr: "P",
          Baixado: pago ? "1" : "0", ReceitasDespesas: "D",
          DescricaoDoCentroDeCusto: pick(CENTROS_CUSTO),
          DescricaoDoItemDeLancamento: forn
        });
      }
    }
  }

  return { cr, cp, nf, all: [...cr, ...cp] };
}

const DB = buildDB();

// ═══════════════════════════════════════════════════════════════
// 2. FUNÇÕES DE QUERY (simulação das 14 queries SQL do n8n)
// ═══════════════════════════════════════════════════════════════

const fmtBRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 0 });
const fC = (v) => fmtBRL.format(v);
const fN = (v) => new Intl.NumberFormat("pt-BR").format(Math.round(v));

// Tool 1 — Receita Mensal
function qReceitaMensal(ano) {
  const m = {};
  DB.nf.filter(r => r.Baixado === "1" && r.DataDePagamento && new Date(r.DataDePagamento).getFullYear() === ano)
    .forEach(r => {
      const k = r.DataDePagamento.substring(0, 7);
      if (!m[k]) m[k] = { mes: k, receita_liquida: 0, receita_bruta: 0, qtd: 0 };
      m[k].receita_liquida += r.ValorDoLancamento;
      m[k].receita_bruta += r.ValorDoLancamentoBruto;
      m[k].qtd++;
    });
  return Object.values(m).sort((a, b) => a.mes.localeCompare(b.mes));
}

// Tool 2 — Top Clientes
function qTopClientes(limite = 10) {
  const m = {};
  DB.nf.filter(r => r.Baixado === "1" && r.DataDePagamento)
    .forEach(r => {
      if (!m[r.NomeDoCliente]) m[r.NomeDoCliente] = { cliente: r.NomeDoCliente, total_recebido: 0, qtd_notas: 0 };
      m[r.NomeDoCliente].total_recebido += r.ValorDoLancamento;
      m[r.NomeDoCliente].qtd_notas++;
    });
  return Object.values(m).sort((a, b) => b.total_recebido - a.total_recebido).slice(0, limite);
}

// Tool 3 — Status Títulos
function qStatusTitulos() {
  const m = { Baixado: { status: "Baixado", qtd: 0, valor_total: 0 }, "Em Aberto": { status: "Em Aberto", qtd: 0, valor_total: 0 } };
  DB.cr.forEach(r => { const k = r.Baixado === "1" ? "Baixado" : "Em Aberto"; m[k].qtd++; m[k].valor_total += r.ValorDoLancamento; });
  return Object.values(m);
}

// Tool 4 — Atraso Médio
function qAtrasoMedio() {
  const m = {};
  DB.cr.filter(r => r.Baixado === "1" && r.DataDePagamento && r.DataDePagamento > r.DataDeVencimento)
    .forEach(r => {
      const dias = Math.round((new Date(r.DataDePagamento) - new Date(r.DataDeVencimento)) / 864e5);
      if (!m[r.NomeCliFor]) m[r.NomeCliFor] = { cliente: r.NomeCliFor, sum: 0, cnt: 0 };
      m[r.NomeCliFor].sum += dias; m[r.NomeCliFor].cnt++;
    });
  return Object.values(m)
    .map(d => ({ cliente: d.cliente, dias_atraso_medio: Math.round(d.sum / d.cnt), qtd_transacoes: d.cnt }))
    .sort((a, b) => b.dias_atraso_medio - a.dias_atraso_medio).slice(0, 10);
}

// Tool 5 — Receita por Centro de Custo
function qReceitaCC() {
  const m = {};
  DB.cr.filter(r => r.Baixado === "1" && r.ReceitasDespesas === "R")
    .forEach(r => {
      if (!m[r.DescricaoDoCentroDeCusto]) m[r.DescricaoDoCentroDeCusto] = { centro_custo: r.DescricaoDoCentroDeCusto, receita_total: 0, qtd: 0 };
      m[r.DescricaoDoCentroDeCusto].receita_total += r.ValorDoLancamento;
      m[r.DescricaoDoCentroDeCusto].qtd++;
    });
  return Object.values(m).sort((a, b) => b.receita_total - a.receita_total);
}

// Tool 6 — Previsão vs Realizado
function qPrevisaoRealizado(ano) {
  const m = {};
  DB.cr.filter(r => r.TipoCpCr === "R" && r.DataDePrevisao && new Date(r.DataDePrevisao).getFullYear() === ano)
    .forEach(r => {
      const k = r.DataDePrevisao.substring(0, 7);
      if (!m[k]) m[k] = { mes_previsto: k, valor_previsto: 0, valor_realizado: 0 };
      m[k].valor_previsto += r.ValorDoLancamento;
      if (r.Baixado === "1") m[k].valor_realizado += r.ValorDoLancamento;
    });
  return Object.values(m).sort((a, b) => a.mes_previsto.localeCompare(b.mes_previsto));
}

// Tool 7 — Desconto por Cliente
function qDescontoCliente() {
  const m = {};
  DB.nf.filter(r => r.Baixado === "1").forEach(r => {
    if (!m[r.NomeDoCliente]) m[r.NomeDoCliente] = { cliente: r.NomeDoCliente, bruto: 0, liq: 0, qtd: 0 };
    m[r.NomeDoCliente].bruto += r.ValorDoLancamentoBruto;
    m[r.NomeDoCliente].liq += r.ValorDoLancamento;
    m[r.NomeDoCliente].qtd++;
  });
  return Object.values(m)
    .map(d => ({ cliente: d.cliente, percentual_desconto: ((d.bruto - d.liq) / d.bruto * 100), desconto_medio: (d.bruto - d.liq) / d.qtd, total_liquido: d.liq }))
    .sort((a, b) => b.percentual_desconto - a.percentual_desconto).slice(0, 15);
}

// Tool 8 — NFs por Período
function qNFsPeriodo(ano) {
  const m = {};
  DB.nf.filter(r => r.IdNf && r.DataDeEmissao && new Date(r.DataDeEmissao).getFullYear() === ano)
    .forEach(r => {
      const k = r.DataDeEmissao.substring(0, 7);
      if (!m[k]) m[k] = { mes_emissao: k, qtd_nfs: 0, valor_bruto: 0, valor_liquido: 0 };
      m[k].qtd_nfs++; m[k].valor_bruto += r.ValorDoLancamentoBruto; m[k].valor_liquido += r.ValorDoLancamento;
    });
  return Object.values(m).sort((a, b) => a.mes_emissao.localeCompare(b.mes_emissao));
}

// Tool 9 — Receita por Tipo de Serviço
function qReceitaTipoServico() {
  const m = {};
  DB.cr.filter(r => r.ReceitasDespesas === "R" && r.Baixado === "1").forEach(r => {
    if (!m[r.DescricaoDoItemDeLancamento]) m[r.DescricaoDoItemDeLancamento] = { tipo_servico: r.DescricaoDoItemDeLancamento, receita_total: 0, qtd: 0 };
    m[r.DescricaoDoItemDeLancamento].receita_total += r.ValorDoLancamento;
    m[r.DescricaoDoItemDeLancamento].qtd++;
  });
  return Object.values(m).map(d => ({ ...d, ticket_medio: d.receita_total / d.qtd })).sort((a, b) => b.receita_total - a.receita_total);
}

// Tool 10 — Buscar Cliente Específico
function qBuscarCliente(nome) {
  return DB.cr.filter(r => r.NomeCliFor.toLowerCase().includes((nome || "").toLowerCase()))
    .sort((a, b) => new Date(b.DataDeEmissao) - new Date(a.DataDeEmissao)).slice(0, 30);
}

// Tool 11 — Despesas por Categoria
function qDespesasCategoria(ano) {
  const m = {};
  DB.cp.filter(r => r.TipoCpCr === "P" && r.Baixado === "1" && r.DataDePagamento && new Date(r.DataDePagamento).getFullYear() === ano)
    .forEach(r => {
      if (!m[r.DescricaoDoCentroDeCusto]) m[r.DescricaoDoCentroDeCusto] = { categoria: r.DescricaoDoCentroDeCusto, total_despesa: 0, qtd: 0 };
      m[r.DescricaoDoCentroDeCusto].total_despesa += r.ValorDoLancamento;
      m[r.DescricaoDoCentroDeCusto].qtd++;
    });
  return Object.values(m).sort((a, b) => b.total_despesa - a.total_despesa);
}

// Tool 12 — Fluxo de Caixa Mensal
function qFluxoCaixa(ano) {
  const m = {};
  DB.all.filter(r => r.Baixado === "1" && r.DataDePagamento && new Date(r.DataDePagamento).getFullYear() === ano)
    .forEach(r => {
      const k = r.DataDePagamento.substring(0, 7);
      if (!m[k]) m[k] = { mes: k, total_receitas: 0, total_despesas: 0 };
      if (r.TipoCpCr === "R") m[k].total_receitas += r.ValorDoLancamento;
      else m[k].total_despesas += r.ValorDoLancamento;
    });
  return Object.values(m).map(d => ({ ...d, saldo_mes: d.total_receitas - d.total_despesas })).sort((a, b) => a.mes.localeCompare(b.mes));
}

// Tool 13 — Contas a Receber em Aberto (Inadimplência)
function qContasAberto() {
  const hoje = new Date();
  const m = {};
  DB.cr.filter(r => r.Baixado === "0" && r.TipoCpCr === "R" && new Date(r.DataDeVencimento) < hoje)
    .forEach(r => {
      if (!m[r.NomeCliFor]) m[r.NomeCliFor] = { cliente: r.NomeCliFor, qtd_titulos: 0, valor_em_aberto: 0, max_atraso: 0, vencimento_mais_antigo: r.DataDeVencimento };
      m[r.NomeCliFor].qtd_titulos++;
      m[r.NomeCliFor].valor_em_aberto += r.ValorDoLancamento;
      const atraso = Math.round((hoje - new Date(r.DataDeVencimento)) / 864e5);
      m[r.NomeCliFor].max_atraso = Math.max(m[r.NomeCliFor].max_atraso, atraso);
      if (r.DataDeVencimento < m[r.NomeCliFor].vencimento_mais_antigo) m[r.NomeCliFor].vencimento_mais_antigo = r.DataDeVencimento;
    });
  return Object.values(m)
    .map(d => ({ ...d, maior_atraso_dias: d.max_atraso }))
    .sort((a, b) => b.valor_em_aberto - a.valor_em_aberto).slice(0, 20);
}

// Tool 14 — Comparativo Anual
function qComparativoAnual(ano1, ano2) {
  const meses = ["Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"];
  const data = meses.map((mes, i) => ({ mes, num_mes: i + 1, receita_ano1: 0, receita_ano2: 0 }));
  DB.nf.filter(r => r.Baixado === "1" && r.DataDePagamento).forEach(r => {
    const y = new Date(r.DataDePagamento).getFullYear();
    const mo = new Date(r.DataDePagamento).getMonth();
    if (y === ano1) data[mo].receita_ano1 += r.ValorDoLancamento;
    if (y === ano2) data[mo].receita_ano2 += r.ValorDoLancamento;
  });
  return data;
}

// ═══════════════════════════════════════════════════════════════
// 3. CONFIGURAÇÃO DAS TOOLS (mapeamento idêntico ao n8n)
// ═══════════════════════════════════════════════════════════════

const TOOLS = {
  receita_mensal:       { fn: p => qReceitaMensal(p.ano || 2024),           chart: "bar",   xKey: "mes",            series: [{ k: "receita_liquida", n: "Receita Líquida", c: "#00ff87" }, { k: "receita_bruta", n: "Receita Bruta", c: "#3b82f6" }], yFmt: fC },
  top_clientes:         { fn: p => qTopClientes(p.limite || 10),             chart: "hbar",  xKey: "cliente",        series: [{ k: "total_recebido", n: "Total Recebido", c: "#00ff87" }], yFmt: fC },
  status_titulos:       { fn: _  => qStatusTitulos(),                        chart: "pie",   xKey: "status",         series: [{ k: "qtd", n: "Títulos" }] },
  atraso_medio:         { fn: _  => qAtrasoMedio(),                          chart: "hbar",  xKey: "cliente",        series: [{ k: "dias_atraso_medio", n: "Dias Médios", c: "#ef4444" }], yFmt: v => `${fN(v)} dias` },
  receita_cc:           { fn: _  => qReceitaCC(),                            chart: "hbar",  xKey: "centro_custo",   series: [{ k: "receita_total", n: "Receita Total", c: "#a855f7" }], yFmt: fC },
  previsao_realizado:   { fn: p => qPrevisaoRealizado(p.ano || 2024),        chart: "bar",   xKey: "mes_previsto",   series: [{ k: "valor_previsto", n: "Previsto", c: "#f59e0b" }, { k: "valor_realizado", n: "Realizado", c: "#00ff87" }], yFmt: fC },
  desconto_cliente:     { fn: _  => qDescontoCliente(),                      chart: "hbar",  xKey: "cliente",        series: [{ k: "percentual_desconto", n: "Desconto %", c: "#f97316" }], yFmt: v => `${v.toFixed(1)}%` },
  nfs_periodo:          { fn: p => qNFsPeriodo(p.ano || 2024),               chart: "bar",   xKey: "mes_emissao",    series: [{ k: "qtd_nfs", n: "Qtd NFs", c: "#06b6d4" }, { k: "valor_liquido", n: "Valor Líquido", c: "#00ff87" }], yFmt: fC },
  receita_tipo_servico: { fn: _  => qReceitaTipoServico(),                   chart: "pie",   xKey: "tipo_servico",   series: [{ k: "receita_total", n: "Receita" }] },
  buscar_cliente:       { fn: p => qBuscarCliente(p.nome || ""),             chart: "table", xKey: "NomeCliFor",     series: [] },
  despesas_categoria:   { fn: p => qDespesasCategoria(p.ano || 2024),        chart: "hbar",  xKey: "categoria",      series: [{ k: "total_despesa", n: "Total Despesas", c: "#ef4444" }], yFmt: fC },
  fluxo_caixa:          { fn: p => qFluxoCaixa(p.ano || 2024),               chart: "bar",   xKey: "mes",            series: [{ k: "total_receitas", n: "Receitas", c: "#00ff87" }, { k: "total_despesas", n: "Despesas", c: "#ef4444" }], yFmt: fC },
  contas_aberto:        { fn: _  => qContasAberto(),                         chart: "hbar",  xKey: "cliente",        series: [{ k: "valor_em_aberto", n: "Em Aberto", c: "#f59e0b" }], yFmt: fC },
  comparativo_anual:    { fn: p => qComparativoAnual(p.ano1 || 2023, p.ano2 || 2024), chart: "line", xKey: "mes", series: [{ k: "receita_ano1", n: `Ano ${2023}`, c: "#3b82f6" }, { k: "receita_ano2", n: `Ano ${2024}`, c: "#00ff87" }], yFmt: fC }
};

// ═══════════════════════════════════════════════════════════════
// 4. SYSTEM PROMPT (engenharia reversa do prompt n8n)
// ═══════════════════════════════════════════════════════════════

const SYSTEM_PROMPT = `Você é um analista financeiro especialista da empresa Gestio.
Você tem acesso a duas views no banco Microsoft SQL Server (simuladas em JavaScript):
- View_ContasReceber_ContasPagar_ATRIA
- View_ContasReceber_NotaFiscal_ATRIA

Dado o input do usuário, retorne APENAS um JSON válido (sem markdown, sem texto extra, sem \`\`\`):
{
  "tool": "<nome_da_ferramenta>",
  "params": { "<param>": <valor> },
  "title": "<título descritivo>",
  "analysis": "<análise em 2-3 frases explicando o que os dados mostram>"
}

FERRAMENTAS DISPONÍVEIS:
- receita_mensal: params {ano:number} — receita líquida e bruta por mês
- top_clientes: params {limite:number} — ranking de clientes por valor total
- status_titulos: params {} — títulos baixados vs em aberto
- atraso_medio: params {} — dias médios de atraso por cliente
- receita_cc: params {} — receita por centro de custo
- previsao_realizado: params {ano:number} — previsto vs realizado por mês
- desconto_cliente: params {} — percentual de desconto por cliente
- nfs_periodo: params {ano:number} — notas fiscais emitidas por período
- receita_tipo_servico: params {} — receita por tipo de serviço
- buscar_cliente: params {nome:string} — histórico de transações de um cliente
- despesas_categoria: params {ano:number} — despesas agrupadas por centro de custo
- fluxo_caixa: params {ano:number} — receitas vs despesas vs saldo por mês
- contas_aberto: params {} — inadimplência, títulos vencidos em aberto
- comparativo_anual: params {ano1:number, ano2:number} — comparar receita entre dois anos

REGRAS:
- Se mencionar cliente específico → buscar_cliente com o nome
- Se comparar anos → comparativo_anual
- Se mencionar inadimplência, atraso, vencido → contas_aberto
- Se não conseguir identificar → usar receita_mensal ano 2024
- Para o campo "analysis", interprete os dados e dê insights reais
- Retorne APENAS o JSON, sem nenhum outro caractere`;

// ═══════════════════════════════════════════════════════════════
// 5. STATS SUMMARY (KPIs por tipo de análise)
// ═══════════════════════════════════════════════════════════════

function getStats(toolName, data, params) {
  switch (toolName) {
    case "receita_mensal": {
      const total = data.reduce((s, r) => s + r.receita_liquida, 0);
      const best = data.reduce((a, b) => a.receita_liquida > b.receita_liquida ? a : b, { receita_liquida: 0, mes: "-" });
      return [{ l: "Receita Total", v: fC(total) }, { l: "Melhor Mês", v: best.mes }, { l: "Pico", v: fC(best.receita_liquida) }, { l: "Média/Mês", v: fC(total / (data.length || 1)) }];
    }
    case "fluxo_caixa": {
      const tr = data.reduce((s, r) => s + r.total_receitas, 0);
      const td = data.reduce((s, r) => s + r.total_despesas, 0);
      return [{ l: "Total Receitas", v: fC(tr) }, { l: "Total Despesas", v: fC(td) }, { l: "Saldo do Período", v: fC(tr - td) }, { l: "Meses Positivos", v: `${data.filter(d => d.saldo_mes > 0).length}/${data.length}` }];
    }
    case "top_clientes": {
      const total = data.reduce((s, r) => s + r.total_recebido, 0);
      return [{ l: "Maior Cliente", v: data[0]?.cliente?.split(" ")[0] || "-" }, { l: "Maior Valor", v: fC(data[0]?.total_recebido || 0) }, { l: "Total Geral", v: fC(total) }, { l: "Clientes", v: data.length }];
    }
    case "contas_aberto": {
      const total = data.reduce((s, r) => s + r.valor_em_aberto, 0);
      const maxA = data.length ? Math.max(...data.map(d => d.maior_atraso_dias)) : 0;
      return [{ l: "Total em Aberto", v: fC(total) }, { l: "Maior Atraso", v: `${maxA} dias` }, { l: "Clientes Inadimpl.", v: data.length }, { l: "Média/Cliente", v: fC(total / (data.length || 1)) }];
    }
    case "comparativo_anual": {
      const t1 = data.reduce((s, r) => s + r.receita_ano1, 0);
      const t2 = data.reduce((s, r) => s + r.receita_ano2, 0);
      const var_ = t1 > 0 ? ((t2 - t1) / t1 * 100).toFixed(1) : 0;
      return [{ l: `Total ${params?.ano1 || 2023}`, v: fC(t1) }, { l: `Total ${params?.ano2 || 2024}`, v: fC(t2) }, { l: "Variação", v: `${var_ > 0 ? "+" : ""}${var_}%` }, { l: "Crescimento", v: fC(t2 - t1) }];
    }
    case "despesas_categoria": {
      const total = data.reduce((s, r) => s + r.total_despesa, 0);
      const top = data[0];
      return [{ l: "Total Despesas", v: fC(total) }, { l: "Maior Categoria", v: top?.categoria || "-" }, { l: "Maior Valor", v: fC(top?.total_despesa || 0) }, { l: "Categorias", v: data.length }];
    }
    default: return null;
  }
}

// ═══════════════════════════════════════════════════════════════
// 6. COMPONENTE DE GRÁFICO
// ═══════════════════════════════════════════════════════════════

const PIE_COLORS = ["#00ff87","#3b82f6","#f59e0b","#ef4444","#a855f7","#06b6d4","#f97316","#84cc16","#ec4899","#14b8a6"];
const TICK_STYLE = { fill: "#6b7280", fontSize: 11, fontFamily: "JetBrains Mono, monospace" };
const TOOLTIP_STYLE = { background: "#0a0f1a", border: "1px solid #1e293b", color: "#e2e8f0", fontSize: 12, fontFamily: "monospace" };

function CustomTooltip({ active, payload, label, yFmt }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: "#0d1117", border: "1px solid #00ff8740", borderRadius: 6, padding: "8px 12px", fontSize: 12, fontFamily: "monospace" }}>
      <div style={{ color: "#94a3b8", marginBottom: 4 }}>{label}</div>
      {payload.map((p, i) => (
        <div key={i} style={{ color: p.color, fontWeight: 600 }}>{p.name}: {yFmt ? yFmt(p.value) : fN(p.value)}</div>
      ))}
    </div>
  );
}

function ChartBlock({ config, data }) {
  const { chart, xKey, series, yFmt } = config;
  const h = chart === "hbar" ? Math.max(260, data.length * 34 + 80) : 300;
  const shortLabel = (s) => s.length > 20 ? s.substring(0, 18) + "…" : s;

  if (chart === "pie") {
    const pieData = data.map(d => ({ name: d[xKey], value: d[series[0].k] }));
    return (
      <div style={{ width: "100%", height: 300 }}>
        <ResponsiveContainer>
          <PieChart>
            <Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={100}
              label={({ name, percent }) => `${shortLabel(name)}: ${(percent * 100).toFixed(1)}%`}
              labelLine={{ stroke: "#334155" }}>
              {pieData.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
            </Pie>
            <Tooltip formatter={v => yFmt ? yFmt(v) : fC(v)} contentStyle={TOOLTIP_STYLE} />
          </PieChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (chart === "line") {
    return (
      <div style={{ width: "100%", height: h }}>
        <ResponsiveContainer>
          <LineChart data={data} margin={{ top: 5, right: 20, left: 20, bottom: 5 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
            <XAxis dataKey={xKey} tick={TICK_STYLE} />
            <YAxis tickFormatter={v => `R$${(v / 1000).toFixed(0)}k`} tick={TICK_STYLE} width={60} />
            <Tooltip content={<CustomTooltip yFmt={yFmt} />} />
            <Legend wrapperStyle={{ fontSize: 12, fontFamily: "monospace", color: "#94a3b8" }} />
            {series.map(s => <Line key={s.k} dataKey={s.k} name={s.n} stroke={s.c} strokeWidth={2} dot={{ r: 3, fill: s.c }} activeDot={{ r: 5 }} />)}
          </LineChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (chart === "table") {
    return (
      <div style={{ maxHeight: 320, overflowY: "auto", fontSize: 12 }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ background: "#0d1117", position: "sticky", top: 0 }}>
              {["Cliente", "Emissão", "Valor", "Status"].map(h => (
                <th key={h} style={{ padding: "8px 10px", textAlign: h === "Valor" ? "right" : "left", color: "#475569", fontFamily: "monospace", fontWeight: 600, fontSize: 11, borderBottom: "1px solid #1e293b" }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.slice(0, 25).map((r, i) => (
              <tr key={i} style={{ borderBottom: "1px solid #0f172a" }}>
                <td style={{ padding: "6px 10px", color: "#cbd5e1" }}>{r.NomeCliFor}</td>
                <td style={{ padding: "6px 10px", color: "#64748b", fontFamily: "monospace" }}>{r.DataDeEmissao}</td>
                <td style={{ padding: "6px 10px", textAlign: "right", color: "#00ff87", fontFamily: "monospace" }}>{fC(r.ValorDoLancamento)}</td>
                <td style={{ padding: "6px 10px", textAlign: "center" }}>
                  <span style={{ background: r.Baixado === "1" ? "#052e16" : "#431407", color: r.Baixado === "1" ? "#00ff87" : "#f97316", padding: "2px 8px", borderRadius: 4, fontSize: 10, fontFamily: "monospace" }}>
                    {r.Baixado === "1" ? "PAGO" : "ABERTO"}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (chart === "hbar") {
    return (
      <div style={{ width: "100%", height: h }}>
        <ResponsiveContainer>
          <BarChart data={data} layout="vertical" margin={{ top: 5, right: 20, left: 170, bottom: 5 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
            <XAxis type="number" tickFormatter={v => yFmt && yFmt !== fC ? yFmt(v) : `R$${(v / 1000).toFixed(0)}k`} tick={TICK_STYLE} />
            <YAxis type="category" dataKey={xKey} tick={{ ...TICK_STYLE, fill: "#94a3b8" }} width={160} tickFormatter={shortLabel} />
            <Tooltip content={<CustomTooltip yFmt={yFmt} />} />
            <Legend wrapperStyle={{ fontSize: 12, fontFamily: "monospace", color: "#94a3b8" }} />
            {series.map(s => <Bar key={s.k} dataKey={s.k} name={s.n} fill={s.c || "#00ff87"} radius={[0, 3, 3, 0]} />)}
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  // bar vertical
  return (
    <div style={{ width: "100%", height: h }}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 5, right: 20, left: 20, bottom: 55 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
          <XAxis dataKey={xKey} tick={{ ...TICK_STYLE, fontSize: 10 }} angle={-35} textAnchor="end" interval={0} />
          <YAxis tickFormatter={v => `R$${(v / 1000).toFixed(0)}k`} tick={TICK_STYLE} width={60} />
          <Tooltip content={<CustomTooltip yFmt={yFmt} />} />
          <Legend wrapperStyle={{ fontSize: 12, fontFamily: "monospace", color: "#94a3b8" }} />
          {series.map(s => <Bar key={s.k} dataKey={s.k} name={s.n} fill={s.c || "#00ff87"} radius={[3, 3, 0, 0]} />)}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// 7. AÇÕES RÁPIDAS
// ═══════════════════════════════════════════════════════════════

function extractYears(text) {
  const matches = String(text || "").match(/\b20\d{2}\b/g) || [];
  return [...new Set(matches.map(Number))];
}

function normalizeText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function buildLocalAnalysis(tool, data, params) {
  switch (tool) {
    case "receita_mensal": {
      const total = data.reduce((s, r) => s + r.receita_liquida, 0);
      const best = data.reduce((a, b) => (a.receita_liquida > b.receita_liquida ? a : b), { receita_liquida: 0, mes: "-" });
      return `A receita líquida total do período foi de ${fC(total)}. O melhor mês foi ${best.mes}, com ${fC(best.receita_liquida)}, mostrando o pico de faturamento do ano analisado.`;
    }
    case "fluxo_caixa": {
      const saldoTotal = data.reduce((s, r) => s + r.saldo_mes, 0);
      const positivos = data.filter(d => d.saldo_mes > 0).length;
      return `O fluxo de caixa acumulado no período fechou em ${fC(saldoTotal)}. ${positivos} de ${data.length} meses ficaram positivos, indicando o nível de equilíbrio entre entradas e saídas.`;
    }
    case "top_clientes": {
      const top = data[0];
      return top
        ? `${top.cliente} lidera o ranking com ${fC(top.total_recebido)} recebidos. A concentração nos principais clientes ajuda a identificar dependência comercial e oportunidades de expansão da carteira.`
        : "Não encontrei clientes suficientes para montar o ranking solicitado.";
    }
    case "contas_aberto": {
      const total = data.reduce((s, r) => s + r.valor_em_aberto, 0);
      return `Há ${data.length} clientes com títulos vencidos em aberto, somando ${fC(total)}. Esse quadro indica os principais focos de inadimplência e prioriza onde a cobrança deve começar.`;
    }
    case "comparativo_anual": {
      const t1 = data.reduce((s, r) => s + r.receita_ano1, 0);
      const t2 = data.reduce((s, r) => s + r.receita_ano2, 0);
      const delta = t1 > 0 ? ((t2 - t1) / t1) * 100 : 0;
      return `Na comparação entre ${params?.ano1} e ${params?.ano2}, a receita saiu de ${fC(t1)} para ${fC(t2)}. Isso representa uma variação de ${delta.toFixed(1)}%, útil para medir crescimento ou retração anual.`;
    }
    case "despesas_categoria": {
      const top = data[0];
      return top
        ? `${top.categoria} é a categoria com maior despesa no período, totalizando ${fC(top.total_despesa)}. Essa visão ajuda a localizar onde estão os maiores consumos de caixa.`
        : "Não encontrei despesas suficientes para o período informado.";
    }
    case "buscar_cliente": {
      return data.length
        ? `Encontrei ${data.length} lançamentos relacionados ao cliente pesquisado. O histórico permite verificar valores, datas e status dos títulos mais recentes.`
        : "Não encontrei lançamentos para o cliente informado no banco simulado.";
    }
    default:
      return "Consulta processada com sucesso. Aqui estão os dados calculados com base no banco simulado.";
  }
}

function inferQueryFromText(text) {
  const original = String(text || "").trim();
  const normalized = normalizeText(original);
  const years = extractYears(original);
  const firstYear = years[0] || 2024;
  const secondYear = years[1] || 2025;

  if (/cliente/.test(normalized)) {
    const match = original.match(/cliente\s+(.+)$/i);
    const nome = match?.[1]?.trim() || original.replace(/^.*cliente\s*/i, "").trim();
    return {
      tool: "buscar_cliente",
      params: { nome },
      title: nome ? `Histórico do cliente: ${nome}` : "Histórico do cliente",
      analysis: ""
    };
  }

  if (/compar|vs|versus/.test(normalized) && years.length >= 2) {
    return {
      tool: "comparativo_anual",
      params: { ano1: firstYear, ano2: secondYear },
      title: `Comparativo ${firstYear} vs ${secondYear}`,
      analysis: ""
    };
  }

  if (/inadimpl|vencid|atraso|em aberto/.test(normalized)) {
    return {
      tool: "contas_aberto",
      params: {},
      title: "Contas em aberto e inadimplência",
      analysis: ""
    };
  }

  if (/fluxo de caixa/.test(normalized)) {
    return {
      tool: "fluxo_caixa",
      params: { ano: firstYear },
      title: `Fluxo de caixa mensal ${firstYear}`,
      analysis: ""
    };
  }

  if (/top|maiores|ranking/.test(normalized) && /cliente/.test(normalized)) {
    const limitMatch = original.match(/\b(\d{1,2})\b/);
    const limite = limitMatch ? Number(limitMatch[1]) : 10;
    return {
      tool: "top_clientes",
      params: { limite },
      title: `Top ${limite} clientes`,
      analysis: ""
    };
  }

  if (/despesa|gasto|categoria/.test(normalized)) {
    return {
      tool: "despesas_categoria",
      params: { ano: firstYear },
      title: `Despesas por categoria em ${firstYear}`,
      analysis: ""
    };
  }

  if (/previsto|realizado/.test(normalized)) {
    return {
      tool: "previsao_realizado",
      params: { ano: firstYear },
      title: `Previsto vs realizado em ${firstYear}`,
      analysis: ""
    };
  }

  if (/nota fiscal|notas fiscais|nfs/.test(normalized)) {
    return {
      tool: "nfs_periodo",
      params: { ano: firstYear },
      title: `Notas fiscais emitidas em ${firstYear}`,
      analysis: ""
    };
  }

  if (/centro de custo/.test(normalized)) {
    return {
      tool: "receita_cc",
      params: {},
      title: "Receita por centro de custo",
      analysis: ""
    };
  }

  if (/servico|tipo de servico/.test(normalized)) {
    return {
      tool: "receita_tipo_servico",
      params: {},
      title: "Receita por tipo de serviço",
      analysis: ""
    };
  }

  if (/desconto/.test(normalized)) {
    return {
      tool: "desconto_cliente",
      params: {},
      title: "Desconto por cliente",
      analysis: ""
    };
  }

  if (/status|titulo/.test(normalized)) {
    return {
      tool: "status_titulos",
      params: {},
      title: "Status dos títulos",
      analysis: ""
    };
  }

  if (/receita/.test(normalized)) {
    return {
      tool: "receita_mensal",
      params: { ano: firstYear },
      title: `Receita mensal ${firstYear}`,
      analysis: ""
    };
  }

  return {
    tool: "receita_mensal",
    params: { ano: 2024 },
    title: "Receita mensal 2024",
    analysis: ""
  };
}

const QUICK_ACTIONS = [
  { icon: "📈", label: "Receita 2024", msg: "Mostre a receita mensal de 2024" },
  { icon: "💰", label: "Receita 2025", msg: "Mostre a receita mensal de 2025" },
  { icon: "👑", label: "Top Clientes", msg: "Quais são os top 10 clientes?" },
  { icon: "🔄", label: "Fluxo de Caixa", msg: "Fluxo de caixa mensal de 2024" },
  { icon: "⚠️", label: "Inadimplência", msg: "Quais clientes estão com títulos vencidos em aberto?" },
  { icon: "📊", label: "Despesas 2024", msg: "Mostre as despesas por categoria em 2024" },
  { icon: "📅", label: "2023 vs 2024", msg: "Compare a receita de 2023 vs 2024" },
  { icon: "🎯", label: "Previsto vs Real", msg: "Previsto vs realizado em 2024" },
  { icon: "🏷️", label: "Por Serviço", msg: "Como está a receita dividida por tipo de serviço?" },
  { icon: "🕐", label: "Atraso Médio", msg: "Quais clientes têm maior atraso médio de pagamento?" },
  { icon: "🔖", label: "NFs Emitidas", msg: "Notas fiscais emitidas em 2024" },
  { icon: "🏢", label: "Centro de Custo", msg: "Receita por centro de custo" },
];

// ═══════════════════════════════════════════════════════════════
// 8. COMPONENTE PRINCIPAL
// ═══════════════════════════════════════════════════════════════

export default function GestioChat() {
  const [messages, setMessages] = useState([{
    id: 0, role: "assistant",
    text: "Olá! Sou a **IA da Gestio** 📊\n\nPosso analisar suas finanças, identificar inadimplências, comparar períodos e gerar visualizações automáticas.\n\nBanco simulado: **2023–2025** com dados realistas de recebimentos, pagamentos e notas fiscais.\n\nO que você quer analisar?",
    data: null, toolCfg: null, stats: null, title: null, params: null
  }]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const bottomRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

  async function sendMessage(text) {
    if (!text.trim() || loading) return;
    setMessages(prev => [...prev, { id: Date.now(), role: "user", text, data: null }]);
    setInput("");
    setLoading(true);

    try {
      const parsed = inferQueryFromText(text);
      const { tool, params, title } = parsed;
      const toolCfg = TOOLS[tool] || TOOLS["receita_mensal"];

      if (tool === "comparativo_anual") {
        toolCfg.series[0].n = `Ano ${params?.ano1 || 2023}`;
        toolCfg.series[1].n = `Ano ${params?.ano2 || 2024}`;
      }

      const data = toolCfg.fn(params || {});
      const stats = getStats(tool, data, params);
      const analysis = buildLocalAnalysis(tool, data, params);

      setMessages(prev => [...prev, {
        id: Date.now() + 1,
        role: "assistant",
        text: analysis || "Aqui estão os dados:",
        title,
        data,
        toolCfg,
        stats,
        params
      }]);
    } catch (err) {
      setMessages(prev => [...prev, {
        id: Date.now() + 1,
        role: "assistant",
        text: `Erro ao processar a consulta: ${err.message}`,
        data: null
      }]);
    } finally {
      setLoading(false);
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }

  const dbStats = {
    recebimentos: DB.cr.length,
    pagamentos: DB.cp.length,
    nfs: DB.nf.length,
    receita: DB.cr.filter(r => r.Baixado === "1").reduce((s, r) => s + r.ValorDoLancamento, 0)
  };

  return (
    <div style={{ display: "flex", height: "100vh", background: "#080c14", color: "#e2e8f0", fontFamily: "'JetBrains Mono', 'Fira Code', 'Cascadia Code', monospace", overflow: "hidden" }}>

      {/* SIDEBAR */}
      {sidebarOpen && (
        <div style={{ width: 220, background: "#0d1117", borderRight: "1px solid #1e293b", display: "flex", flexDirection: "column", flexShrink: 0 }}>
          {/* Logo */}
          <div style={{ padding: "16px 14px 12px", borderBottom: "1px solid #1e293b" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div style={{ width: 36, height: 36, background: "linear-gradient(135deg, #00ff87, #059669)", borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18 }}>📊</div>
              <div>
                <div style={{ fontWeight: 700, fontSize: 16, color: "#f8fafc", letterSpacing: "0.05em" }}>GESTIO</div>
                <div style={{ fontSize: 9, color: "#00ff87", letterSpacing: "0.15em" }}>IA FINANCEIRA</div>
              </div>
            </div>
          </div>

          {/* DB Stats */}
          <div style={{ padding: "10px 14px", borderBottom: "1px solid #1e293b", background: "#050810" }}>
            <div style={{ fontSize: 9, color: "#475569", letterSpacing: "0.1em", marginBottom: 8 }}>▸ BANCO DE DADOS</div>
            {[
              ["CR", `${DB.cr.length} recebimentos`],
              ["CP", `${DB.cp.length} pagamentos`],
              ["NF", `${DB.nf.length} notas fiscais`],
              ["PER", "2023 – 2025"],
            ].map(([k, v]) => (
              <div key={k} style={{ display: "flex", justifyContent: "space-between", fontSize: 10, marginBottom: 4 }}>
                <span style={{ color: "#475569" }}>{k}</span>
                <span style={{ color: "#64748b" }}>{v}</span>
              </div>
            ))}
          </div>

          {/* Quick actions */}
          <div style={{ flex: 1, overflowY: "auto", padding: "10px 10px" }}>
            <div style={{ fontSize: 9, color: "#475569", letterSpacing: "0.1em", marginBottom: 8, paddingLeft: 4 }}>▸ CONSULTAS RÁPIDAS</div>
            {QUICK_ACTIONS.map((a, i) => (
              <button key={i} onClick={() => sendMessage(a.msg)} disabled={loading}
                style={{ width: "100%", background: "transparent", border: "none", color: "#64748b", padding: "7px 8px", textAlign: "left", cursor: loading ? "not-allowed" : "pointer", fontSize: 11, display: "flex", alignItems: "center", gap: 7, borderRadius: 5, transition: "all 0.15s", marginBottom: 1 }}
                onMouseEnter={e => { e.currentTarget.style.background = "#111827"; e.currentTarget.style.color = "#00ff87"; }}
                onMouseLeave={e => { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = "#64748b"; }}>
                <span style={{ fontSize: 13 }}>{a.icon}</span>
                <span>{a.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* MAIN */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>

        {/* Header */}
        <div style={{ padding: "12px 18px", borderBottom: "1px solid #1e293b", display: "flex", alignItems: "center", justifyContent: "space-between", background: "#0d1117", flexShrink: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <button onClick={() => setSidebarOpen(!sidebarOpen)} style={{ background: "transparent", border: "1px solid #1e293b", color: "#475569", borderRadius: 5, padding: "4px 8px", cursor: "pointer", fontSize: 12 }}>
              {sidebarOpen ? "◀" : "▶"}
            </button>
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: "#f1f5f9", letterSpacing: "0.05em" }}>ANÁLISE FINANCEIRA</div>
              <div style={{ fontSize: 10, color: "#334155" }}>claude-sonnet · SQL simulado · 2023-2025</div>
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, fontSize: 10, color: "#475569" }}>
            <span style={{ background: "#052e16", color: "#00ff87", padding: "3px 10px", borderRadius: 20, fontWeight: 700 }}>● ONLINE</span>
          </div>
        </div>

        {/* Messages */}
        <div style={{ flex: 1, overflowY: "auto", padding: "20px 18px", display: "flex", flexDirection: "column", gap: 18 }}>
          {messages.map(msg => (
            <div key={msg.id} style={{ display: "flex", justifyContent: msg.role === "user" ? "flex-end" : "flex-start", gap: 10 }}>
              {msg.role === "assistant" && (
                <div style={{ width: 30, height: 30, background: "linear-gradient(135deg,#00ff87,#059669)", borderRadius: 7, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, flexShrink: 0, marginTop: 4 }}>📊</div>
              )}
              <div style={{ maxWidth: msg.role === "user" ? "72%" : "92%", minWidth: 120 }}>
                {msg.role === "user" ? (
                  <div style={{ background: "#1d4ed8", color: "#eff6ff", padding: "10px 14px", borderRadius: "14px 14px 4px 14px", fontSize: 13, lineHeight: 1.6 }}>
                    {msg.text}
                  </div>
                ) : (
                  <div style={{ background: "#0d1117", border: "1px solid #1e293b", borderRadius: "4px 14px 14px 14px", overflow: "hidden" }}>
                    {/* Texto de análise */}
                    <div style={{ padding: "12px 14px", fontSize: 13, lineHeight: 1.7, color: "#cbd5e1" }}>
                      {msg.text.split("**").map((p, i) =>
                        i % 2 === 0 ? p : <strong key={i} style={{ color: "#00ff87" }}>{p}</strong>
                      )}
                    </div>

                    {/* KPIs */}
                    {msg.stats && (
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 0, borderTop: "1px solid #1e293b", background: "#080c14" }}>
                        {msg.stats.map((s, i) => (
                          <div key={i} style={{ padding: "10px 8px", textAlign: "center", borderRight: i < 3 ? "1px solid #1e293b" : "none" }}>
                            <div style={{ fontSize: 13, fontWeight: 700, color: "#00ff87", letterSpacing: "0.02em" }}>{s.v}</div>
                            <div style={{ fontSize: 9, color: "#475569", marginTop: 2, letterSpacing: "0.05em" }}>{s.l}</div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Chart */}
                    {msg.data && msg.toolCfg && (
                      <div style={{ padding: "0 12px 14px", borderTop: msg.stats ? "1px solid #1e293b" : "none" }}>
                        {msg.title && (
                          <div style={{ fontSize: 11, fontWeight: 600, color: "#334155", padding: "10px 2px 6px", letterSpacing: "0.08em" }}>
                            {msg.title.toUpperCase()}
                          </div>
                        )}
                        {msg.data.length === 0 ? (
                          <div style={{ textAlign: "center", padding: 20, color: "#475569", fontSize: 12 }}>Nenhum dado encontrado para o período.</div>
                        ) : (
                          <ChartBlock config={msg.toolCfg} data={msg.data} />
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}

          {/* Loading */}
          {loading && (
            <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
              <div style={{ width: 30, height: 30, background: "linear-gradient(135deg,#00ff87,#059669)", borderRadius: 7, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14 }}>📊</div>
              <div style={{ background: "#0d1117", border: "1px solid #1e293b", borderRadius: "4px 14px 14px 14px", padding: "14px 18px" }}>
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  {[0, 1, 2].map(i => (
                    <div key={i} style={{ width: 7, height: 7, borderRadius: "50%", background: "#00ff87", animation: `blink 1.2s ease-in-out ${i * 0.2}s infinite` }} />
                  ))}
                  <span style={{ fontSize: 11, color: "#475569", marginLeft: 6, letterSpacing: "0.05em" }}>consultando banco de dados...</span>
                </div>
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input */}
        <div style={{ padding: "12px 18px", borderTop: "1px solid #1e293b", background: "#0d1117", flexShrink: 0 }}>
          <div style={{ display: "flex", gap: 10, alignItems: "flex-end" }}>
            <div style={{ flex: 1, position: "relative" }}>
              <span style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "#00ff87", fontSize: 13, pointerEvents: "none" }}>›</span>
              <input
                ref={inputRef}
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); sendMessage(input); } }}
                placeholder="Digite sua pergunta financeira..."
                style={{ width: "100%", background: "#080c14", border: "1px solid #1e293b", borderRadius: 8, padding: "11px 14px 11px 28px", color: "#e2e8f0", fontSize: 13, outline: "none", fontFamily: "inherit", boxSizing: "border-box", transition: "border-color 0.2s" }}
                onFocus={e => e.target.style.borderColor = "#00ff87"}
                onBlur={e => e.target.style.borderColor = "#1e293b"}
              />
            </div>
            <button
              onClick={() => sendMessage(input)}
              disabled={loading || !input.trim()}
              style={{ background: loading || !input.trim() ? "#1e293b" : "linear-gradient(135deg,#00ff87,#059669)", color: loading || !input.trim() ? "#475569" : "#000", border: "none", borderRadius: 8, padding: "11px 18px", cursor: loading || !input.trim() ? "not-allowed" : "pointer", fontWeight: 700, fontSize: 14, fontFamily: "inherit", transition: "all 0.2s", flexShrink: 0 }}>
              {loading ? "…" : "SEND"}
            </button>
          </div>
          <div style={{ fontSize: 9, color: "#1e293b", marginTop: 6, textAlign: "center", letterSpacing: "0.1em" }}>
            ENTER PARA ENVIAR · BANCO: {DB.cr.length + DB.cp.length} LANÇAMENTOS · 2023–2025
          </div>
        </div>
      </div>

      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600;700&display=swap');
        @keyframes blink { 0%,100%{opacity:.2;transform:scale(.8)} 50%{opacity:1;transform:scale(1)} }
        ::-webkit-scrollbar{width:4px;height:4px}
        ::-webkit-scrollbar-track{background:#080c14}
        ::-webkit-scrollbar-thumb{background:#1e293b;border-radius:2px}
        ::-webkit-scrollbar-thumb:hover{background:#334155}
        * { box-sizing: border-box; }
      `}</style>
    </div>
  );
}

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const root = resolve(import.meta.dirname, '..');
const html = join(root, 'app', 'ms-sql-plan-analyzer.html');
const chromeCandidates = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].filter(Boolean);
const browserPath = chromeCandidates.find(existsSync);
if (!browserPath) throw new Error('Chrome or Edge not found');

function filesUnder(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? filesUnder(path) : /\.(sqlplan|sqplan)$/i.test(entry.name) ? [path] : [];
  });
}

const allPlans = filesUnder(join(root, 'Test data'));

// Run inside the browser. Compare the rendered values on every tab directly
// with the exported XML, independently of the analyzer's parsed node model.
function verifyCapturedCounters() {
  document.getElementById('rawPlanBtn').click();
  const xml = new DOMParser().parseFromString(document.getElementById('queryText').textContent, 'application/xml');
  document.getElementById('closeQuery').click();
  const operators = Array.from(xml.getElementsByTagNameNS('*', 'RelOp'));
  let index = 0;
  const tabCount = document.querySelectorAll('.statement-tab').length;
  for (let tab = 0; tab < tabCount; tab++) {
    document.querySelectorAll('.statement-tab')[tab].click();
    document.querySelector('[data-metric="time"]').click();
    const times = Array.from(document.querySelectorAll('.tree-row .tree-bar'), el => el.title.split(': ').pop());
    document.querySelector('[data-metric="rows"]').click();
    const rows = document.querySelectorAll('.tree-row');
    for (const [position, row] of rows.entries()) {
      const op = operators[index++];
      const counters = Array.from(op.querySelectorAll(':scope > RunTimeInformation > RunTimeCountersPerThread'));
      const expected = (key, aggregate) => {
        if (!counters.some(c => c.hasAttribute(key))) return '—';
        const contributors = counters.filter(c => c.hasAttribute(key) || c.getAttribute('ActualExecutions') !== '0');
        if (contributors.some(c => !c.hasAttribute(key))) return '—';
        return String(aggregate(contributors.map(c => Number(c.getAttribute(key)))));
      };
      const total = expected('ActualRows', values => values.reduce((a,b) => a+b, 0));
      const elapsed = expected('ActualElapsedms', values => Math.max(...values));
      if (row.querySelector('.tree-value').title.split(' / ')[1] !== total || times[position] !== elapsed) {
        throw new Error('XML counter mismatch at tab ' + tab + ', NodeId ' + op.getAttribute('NodeId'));
      }
    }
  }
  if (index !== operators.length) throw new Error('Operator count differs from the source XML');
  document.querySelector('.statement-tab').click();
  document.querySelector('[data-metric="time"]').click();
  return index;
}

const smokeSkip = Number(process.env.SMOKE_SKIP || 0);
const plans = process.env.SMOKE_PUBLIC_ONLY ? [] : process.env.SMOKE_LIMIT ? allPlans.slice(smokeSkip, smokeSkip + Number(process.env.SMOKE_LIMIT)) : allPlans.slice(smokeSkip);
const repeatedSubplan = `<?xml version="1.0"?>
<ShowPlanXML xmlns="http://schemas.microsoft.com/sqlserver/2004/07/showplan" Version="1.0" Build="test"><BatchSequence><Batch><Statements>
<StmtSimple StatementId="1" StatementType="SELECT" StatementText="synthetic repeated subtree"><QueryPlan CompileTime="23">
<MemoryGrantInfo MaxUsedMemory="2048"/><QueryTimeStats CpuTime="93600" ElapsedTime="351000"/>
<RelOp NodeId="0" PhysicalOp="Concatenation" LogicalOp="Concatenation" EstimateRebinds="0" EstimateRewinds="0" EstimateRows="2" EstimatedTotalSubtreeCost="2"><OutputList><ColumnReference Database="[db]" Schema="[dbo]" Table="[A]" Column="Id"/><ColumnReference Database="[db]" Schema="[dbo]" Table="[A]" Column="Name"/></OutputList><DefinedValues><DefinedValue><ColumnReference Column="Expr1000"/></DefinedValue></DefinedValues><Predicate><ScalarOperator ScalarString="[A].[Id]&gt;(0) OR [A].[Id]&lt;(100)"/></Predicate><RunTimeInformation><RunTimeCountersPerThread Thread="0" ActualRows="2" ActualExecutions="1" ActualElapsedms="351000" ActualCPUms="93600"/></RunTimeInformation>
<Concatenation>
<RelOp NodeId="1" PhysicalOp="Nested Loops" LogicalOp="Inner Join" EstimateRebinds="0" EstimateRewinds="0" EstimateRows="1" EstimatedTotalSubtreeCost="1"><RunTimeInformation><RunTimeCountersPerThread Thread="0" ActualRows="100" ActualExecutions="1" ActualElapsedms="172800" ActualCPUms="50000"/></RunTimeInformation><NestedLoops>
<RelOp NodeId="2" PhysicalOp="Compute Scalar" LogicalOp="Compute Scalar" EstimateRebinds="0" EstimateRewinds="0" EstimateRows="1" EstimatedTotalSubtreeCost="0.4"><RunTimeInformation><RunTimeCountersPerThread Thread="0" ActualRows="1" ActualExecutions="1"/></RunTimeInformation><ComputeScalar><RelOp NodeId="7" PhysicalOp="Stream Aggregate" LogicalOp="Aggregate" EstimateRebinds="0" EstimateRewinds="0" EstimateRows="1" EstimatedTotalSubtreeCost="0.3"><RunTimeInformation><RunTimeCountersPerThread Thread="0" ActualRows="1" ActualExecutions="1" ActualElapsedms="172800" ActualCPUms="40000"/></RunTimeInformation><StreamAggregate><RelOp NodeId="9" PhysicalOp="Filter" LogicalOp="Filter" EstimateRebinds="0" EstimateRewinds="0" EstimateRows="1" EstimatedTotalSubtreeCost="0.2"><RunTimeInformation><RunTimeCountersPerThread Thread="0" ActualRows="1" ActualExecutions="1" ActualElapsedms="400" ActualCPUms="100"/></RunTimeInformation><Filter><RelOp NodeId="10" PhysicalOp="Index Scan" LogicalOp="Index Scan" EstimateRebinds="0" EstimateRewinds="0" EstimateRows="1" EstimatedTotalSubtreeCost="0.1"><RunTimeInformation><RunTimeCountersPerThread Thread="0" ActualRows="1" ActualExecutions="1" ActualElapsedms="170000" ActualCPUms="39000"/></RunTimeInformation><IndexScan><Object Schema="[dbo]" Table="[A]" Index="[IX_A]"/></IndexScan></RelOp></Filter></RelOp></StreamAggregate></RelOp></ComputeScalar></RelOp>
<RelOp NodeId="3" PhysicalOp="Index Seek" LogicalOp="Index Seek" EstimateRebinds="0" EstimateRewinds="0" EstimateRows="1" EstimatedTotalSubtreeCost="0.4"><RunTimeInformation><RunTimeCountersPerThread Thread="0" ActualRows="1" ActualExecutions="1"/></RunTimeInformation><IndexScan><Object Schema="[dbo]" Table="[B]" Index="[IX_B]"/></IndexScan></RelOp>
</NestedLoops></RelOp>
<RelOp NodeId="4" PhysicalOp="Nested Loops" LogicalOp="Inner Join" EstimateRebinds="0" EstimateRewinds="0" EstimateRows="1" EstimatedTotalSubtreeCost="1"><RunTimeInformation><RunTimeCountersPerThread Thread="0" ActualRows="0" ActualExecutions="1" ActualElapsedms="1000" ActualCPUms="500"/></RunTimeInformation><NestedLoops>
<RelOp NodeId="5" PhysicalOp="Compute Scalar" LogicalOp="Compute Scalar" EstimateRebinds="0" EstimateRewinds="0" EstimateRows="1" EstimatedTotalSubtreeCost="0.4"><RunTimeInformation><RunTimeCountersPerThread Thread="0" ActualRows="1" ActualExecutions="1"/></RunTimeInformation><ComputeScalar><RelOp NodeId="8" PhysicalOp="Stream Aggregate" LogicalOp="Aggregate" EstimateRebinds="0" EstimateRewinds="0" EstimateRows="1" EstimatedTotalSubtreeCost="0.3"><RunTimeInformation><RunTimeCountersPerThread Thread="0" ActualRows="1" ActualExecutions="1" ActualElapsedms="800" ActualCPUms="300"/></RunTimeInformation><StreamAggregate><RelOp NodeId="11" PhysicalOp="Filter" LogicalOp="Filter" EstimateRebinds="0" EstimateRewinds="0" EstimateRows="1" EstimatedTotalSubtreeCost="0.2"><RunTimeInformation><RunTimeCountersPerThread Thread="0" ActualRows="1" ActualExecutions="1" ActualElapsedms="200" ActualCPUms="100"/></RunTimeInformation><Filter><RelOp NodeId="12" PhysicalOp="Index Scan" LogicalOp="Index Scan" EstimateRebinds="0" EstimateRewinds="0" EstimateRows="1" EstimatedTotalSubtreeCost="0.1"><RunTimeInformation><RunTimeCountersPerThread Thread="0" ActualRows="1" ActualExecutions="1" ActualElapsedms="700" ActualCPUms="200"/></RunTimeInformation><IndexScan><Object Schema="[dbo]" Table="[A]" Index="[IX_A]"/></IndexScan></RelOp></Filter></RelOp></StreamAggregate></RelOp></ComputeScalar></RelOp>
<RelOp NodeId="6" PhysicalOp="Index Seek" LogicalOp="Index Seek" EstimateRebinds="0" EstimateRewinds="0" EstimateRows="1" EstimatedTotalSubtreeCost="0.4"><RunTimeInformation><RunTimeCountersPerThread Thread="0" ActualRows="1" ActualExecutions="1"/></RunTimeInformation><IndexScan><Object Schema="[dbo]" Table="[B]" Index="[IX_B]"/></IndexScan></RelOp>
</NestedLoops></RelOp>
<RelOp NodeId="13" PhysicalOp="Hash Match" LogicalOp="Inner Join" EstimateRebinds="0" EstimateRewinds="0" EstimateRows="1" EstimatedTotalSubtreeCost="0.8"><Hash>
<RelOp NodeId="14" PhysicalOp="Index Scan" LogicalOp="Index Scan" EstimateRebinds="0" EstimateRewinds="0" EstimateRows="1" EstimatedTotalSubtreeCost="0.3"><IndexScan><Object Schema="[dbo]" Table="[C]" Index="[IX_C]"/></IndexScan></RelOp>
<RelOp NodeId="15" PhysicalOp="Index Scan" LogicalOp="Index Scan" EstimateRebinds="0" EstimateRewinds="0" EstimateRows="1" EstimatedTotalSubtreeCost="0.2"><IndexScan><Object Schema="[dbo]" Table="[D]" Index="[IX_D]"/></IndexScan></RelOp>
</Hash></RelOp>
<RelOp NodeId="16" PhysicalOp="Hash Match" LogicalOp="Inner Join" EstimateRebinds="0" EstimateRewinds="0" EstimateRows="1" EstimatedTotalSubtreeCost="0.8"><Hash>
<RelOp NodeId="17" PhysicalOp="Index Scan" LogicalOp="Index Scan" EstimateRebinds="0" EstimateRewinds="0" EstimateRows="1" EstimatedTotalSubtreeCost="0.3"><IndexScan><Object Schema="[dbo]" Table="[C]" Index="[IX_C]"/></IndexScan></RelOp>
<RelOp NodeId="18" PhysicalOp="Index Scan" LogicalOp="Index Scan" EstimateRebinds="0" EstimateRewinds="0" EstimateRows="1" EstimatedTotalSubtreeCost="0.2"><IndexScan><Object Schema="[dbo]" Table="[D]" Index="[IX_D]"/></IndexScan></RelOp>
</Hash></RelOp>
</Concatenation></RelOp></QueryPlan></StmtSimple></Statements></Batch></BatchSequence></ShowPlanXML>`;
const mixedModeTiming = `<?xml version="1.0"?>
<ShowPlanXML xmlns="http://schemas.microsoft.com/sqlserver/2004/07/showplan" Version="1.0" Build="test"><BatchSequence><Batch><Statements>
<StmtSimple StatementId="1" StatementType="SELECT" StatementText="synthetic mixed execution modes"><QueryPlan>
<RelOp NodeId="0" PhysicalOp="Merge Join" LogicalOp="Inner Join" EstimateRebinds="0" EstimateRewinds="0" EstimateRows="1" EstimatedTotalSubtreeCost="1" EstimatedExecutionMode="Row"><RunTimeInformation><RunTimeCountersPerThread Thread="0" ActualRows="1" ActualExecutions="1" ActualElapsedms="50000" ActualCPUms="40000" ActualExecutionMode="Row"/></RunTimeInformation><Merge>
<RelOp NodeId="1" PhysicalOp="Sort" LogicalOp="Sort" EstimateRebinds="0" EstimateRewinds="0" EstimateRows="1" EstimatedTotalSubtreeCost="0.7" EstimatedExecutionMode="Batch"><RunTimeInformation><RunTimeCountersPerThread Thread="0" ActualRows="1" ActualExecutions="1" ActualElapsedms="10000" ActualCPUms="9000" ActualExecutionMode="Batch"/></RunTimeInformation><Sort>
<RelOp NodeId="2" PhysicalOp="Merge Join" LogicalOp="Inner Join" EstimateRebinds="0" EstimateRewinds="0" EstimateRows="1" EstimatedTotalSubtreeCost="0.5" EstimatedExecutionMode="Row"><RunTimeInformation><RunTimeCountersPerThread Thread="0" ActualRows="1" ActualExecutions="1" ActualElapsedms="30000" ActualCPUms="28000" ActualExecutionMode="Row"/></RunTimeInformation><Merge>
<RelOp NodeId="3" PhysicalOp="Index Scan" LogicalOp="Index Scan" EstimateRebinds="0" EstimateRewinds="0" EstimateRows="1" EstimatedTotalSubtreeCost="0.2" EstimatedExecutionMode="Row"><RunTimeInformation><RunTimeCountersPerThread Thread="0" ActualRows="1" ActualExecutions="1" ActualElapsedms="25000" ActualCPUms="24000" ActualExecutionMode="Row"/></RunTimeInformation><IndexScan/></RelOp>
<RelOp NodeId="4" PhysicalOp="Index Scan" LogicalOp="Index Scan" EstimateRebinds="0" EstimateRewinds="0" EstimateRows="1" EstimatedTotalSubtreeCost="0.1" EstimatedExecutionMode="Row"><RunTimeInformation><RunTimeCountersPerThread Thread="0" ActualRows="1" ActualExecutions="1" ActualElapsedms="5000" ActualCPUms="4000" ActualExecutionMode="Row"/></RunTimeInformation><IndexScan/></RelOp>
</Merge></RelOp></Sort></RelOp>
<RelOp NodeId="5" PhysicalOp="Clustered Index Scan" LogicalOp="Clustered Index Scan" EstimateRebinds="0" EstimateRewinds="0" EstimateRows="1" EstimatedTotalSubtreeCost="0.2" EstimatedExecutionMode="Row"><RunTimeInformation><RunTimeCountersPerThread Thread="0" ActualRows="1" ActualExecutions="1" ActualElapsedms="5000" ActualCPUms="0" ActualExecutionMode="Row"/></RunTimeInformation><IndexScan/></RelOp>
</Merge></RelOp></QueryPlan></StmtSimple></Statements></Batch></BatchSequence></ShowPlanXML>`;
function adaptiveJoinPlan(types, omit = '') {
  const runtime = types.map((type, thread) => `<RunTimeCountersPerThread Thread="${thread}" ActualRows="1" ActualExecutions="1" ActualElapsedms="10" ActualCPUms="8" ActualExecutionMode="Row" ActualJoinType="${type}"/>`).join('');
  const branch = (id, type) => type === omit ? '' : `
    <RelOp NodeId="${id}" PhysicalOp="Filter">
      ${types.length ? `<RunTimeInformation><RunTimeCountersPerThread Thread="0" ActualRows="0" ActualExecutions="${Number(types.includes(type))}"/></RunTimeInformation>` : ''}
      <Filter><RelOp NodeId="${id + 1}" PhysicalOp="Sort"><Sort>
        <RelOp NodeId="${id + 2}" PhysicalOp="Index Seek"><IndexScan/></RelOp>
      </Sort></RelOp></Filter>
    </RelOp>`;
  return `<?xml version="1.0"?>
<ShowPlanXML xmlns="http://schemas.microsoft.com/sqlserver/2004/07/showplan" Version="1.6" Build="test"><BatchSequence><Batch><Statements>
<StmtSimple StatementId="1" StatementType="SELECT" StatementText="synthetic adaptive join"><QueryPlan>
  <RelOp NodeId="0" PhysicalOp="Adaptive Join" LogicalOp="Inner Join" IsAdaptive="true" EstimatedJoinType="Nested Loops" EstimateRebinds="0" EstimateRewinds="0" EstimateRows="1" EstimatedTotalSubtreeCost="1">
    ${runtime ? `<RunTimeInformation>${runtime}</RunTimeInformation>` : ''}
    <AdaptiveJoin>
      <RelOp NodeId="1" PhysicalOp="Index Scan"><IndexScan/></RelOp>
      ${branch(2, 'Hash Match')}
      ${branch(5, 'Nested Loops')}
    </AdaptiveJoin>
  </RelOp>
</QueryPlan></StmtSimple></Statements></Batch></BatchSequence></ShowPlanXML>`;
}

function adaptiveGraphSnapshot(graph) {
  const cards = Array.from(graph.querySelectorAll('.node-card'));
  const edges = Array.from(graph.querySelectorAll('.edge'));
  return {
    title: graph.querySelector('[data-node-id="0"] .node-title')?.textContent,
    size: [graph.style.width, graph.style.height],
    cards: cards.map(card => [card.dataset.nodeId, card.style.left, card.style.top]),
    mutedCards: cards.filter(card => getComputedStyle(card).filter !== 'none').map(card => card.dataset.nodeId),
    edges: edges.map(edge => edge.getAttribute('d')),
    mutedEdges: edges.filter(edge => Number(getComputedStyle(edge).opacity) < 1).length,
    zones: graph.querySelectorAll('.subplan-zone').length
  };
}

function firstTreeTime(tree) {
  const value = tree.querySelector('.tree-row .tree-value');
  const {color, fontStyle} = getComputedStyle(value);
  return {text:value.textContent, color, fontStyle};
}
const repeatedExecutionRows = `<?xml version="1.0"?>
<ShowPlanXML xmlns="http://schemas.microsoft.com/sqlserver/2004/07/showplan" Version="1.0" Build="test"><BatchSequence><Batch><Statements>
<StmtSimple StatementId="1" StatementType="SELECT" StatementText="synthetic rows per execution"><QueryPlan>
<RelOp NodeId="0" PhysicalOp="Concatenation" LogicalOp="Concatenation" EstimateRebinds="0" EstimateRewinds="0" EstimateRows="2" EstimatedTotalSubtreeCost="1"><RunTimeInformation><RunTimeCountersPerThread Thread="0" ActualRows="2" ActualExecutions="1"/></RunTimeInformation><Concatenation>
<RelOp NodeId="1" PhysicalOp="Index Seek" LogicalOp="Index Seek" EstimateRebinds="39552" EstimateRewinds="0" EstimateRows="1" EstimatedRowsRead="1" EstimatedTotalSubtreeCost="0.4"><RunTimeInformation><RunTimeCountersPerThread Thread="0" ActualRows="39553" ActualRowsRead="39553" ActualExecutions="39553"/></RunTimeInformation><IndexScan/></RelOp>
<RelOp NodeId="2" PhysicalOp="Index Seek" LogicalOp="Index Seek" Parallel="1" EstimateRebinds="8.5" EstimateRewinds="0.5" EstimateRows="8" EstimatedRowsRead="8" EstimatedTotalSubtreeCost="0.4"><RunTimeInformation><RunTimeCountersPerThread Thread="0" ActualRows="20" ActualRowsRead="20" ActualExecutions="10"/><RunTimeCountersPerThread Thread="1" ActualRows="60" ActualRowsRead="60" ActualExecutions="10"/></RunTimeInformation><IndexScan/></RelOp>
</Concatenation></RelOp></QueryPlan></StmtSimple></Statements></Batch></BatchSequence></ShowPlanXML>`;
const waitStatsPlan = `<?xml version="1.0"?>
<ShowPlanXML xmlns="http://schemas.microsoft.com/sqlserver/2004/07/showplan" Version="1.0" Build="test"><BatchSequence><Batch><Statements>
<StmtSimple StatementId="1" StatementType="SELECT" StatementText="synthetic wait statistics"><QueryPlan>
<WaitStats>
<Wait WaitType="ASYNC_NETWORK_IO" WaitTimeMs="1000" WaitCount="5"/>
<Wait WaitType="PAGEIOLATCH_SH" WaitTimeMs="500" WaitCount="20"/>
<Wait WaitType="RESERVED_MEMORY_ALLOCATION_EXT" WaitTimeMs="250" WaitCount="10"/>
<Wait WaitType="SOS_SCHEDULER_YIELD" WaitTimeMs="750" WaitCount="40"/>
<Wait WaitType="MEMORY_ALLOCATION_EXT" WaitTimeMs="100" WaitCount="2"/>
<Wait WaitType="UNKNOWN_WAIT_TEST" WaitTimeMs="50" WaitCount="1"/>
</WaitStats>
<RelOp NodeId="0" PhysicalOp="Constant Scan" LogicalOp="Constant Scan" EstimateRebinds="0" EstimateRewinds="0" EstimateRows="1" EstimatedTotalSubtreeCost="0.01"><ConstantScan/></RelOp>
</QueryPlan></StmtSimple></Statements></Batch></BatchSequence></ShowPlanXML>`;
const memorySpillPlan = `<?xml version="1.0"?>
<ShowPlanXML xmlns="http://schemas.microsoft.com/sqlserver/2004/07/showplan" Version="1.0" Build="test"><BatchSequence><Batch><Statements>
<StmtSimple StatementId="1" StatementType="SELECT" StatementText="synthetic memory spill"><QueryPlan><MemoryGrantInfo RequiredMemory="1024" RequestedMemory="4096" GrantWaitTime="12" GrantedMemory="4096" MaxUsedMemory="2048"/>
<RelOp NodeId="0" PhysicalOp="Hash Match" LogicalOp="Inner Join" EstimateRebinds="0" EstimateRewinds="0" EstimateRows="1" EstimatedTotalSubtreeCost="1"><Warnings><SpillToTempDb SpillLevel="1"/><HashSpillDetails GrantedMemoryKb="2048" UsedMemoryKb="1024" WritesToTempDb="25" ReadsFromTempDb="100"/></Warnings><Hash>
<RelOp NodeId="1" PhysicalOp="Sort" LogicalOp="Sort" EstimateRebinds="0" EstimateRewinds="0" EstimateRows="1" EstimatedTotalSubtreeCost="0.5"><Warnings><SpillToTempDb SpillLevel="2"/><SortSpillDetails GrantedMemoryKb="1024" UsedMemoryKb="256" WritesToTempDb="10" ReadsFromTempDb="50"/></Warnings><Sort/></RelOp>
</Hash></RelOp></QueryPlan></StmtSimple></Statements></Batch></BatchSequence></ShowPlanXML>`;
const longSqlText = `SELECT /* ${'horizontal-scroll-marker-'.repeat(80)} */\n${Array.from({length:700},(_,index)=>`  CASE WHEN source.[Column${index}] IS NULL THEN ${index} ELSE source.[Column${index}] END AS [Result${index}]`).join(',\n')}\nFROM dbo.Source AS source;`;
const longSqlTail = `SELECT COUNT_BIG(*) AS [Tail marker] FROM dbo.Source;`;
const xmlAttr = value => value.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('\r','&#13;').replaceAll('\n','&#10;');
const longSqlPlan = `<?xml version="1.0"?><ShowPlanXML xmlns="http://schemas.microsoft.com/sqlserver/2004/07/showplan" Version="1.0" Build="test"><BatchSequence><Batch><Statements><StmtSimple StatementId="1" StatementType="SELECT" StatementText="${xmlAttr(longSqlText)}"><QueryPlan><RelOp NodeId="0" PhysicalOp="Constant Scan" LogicalOp="Constant Scan" EstimateRebinds="0" EstimateRewinds="0" EstimateRows="1" EstimatedTotalSubtreeCost="0.01"><ConstantScan/></RelOp></QueryPlan></StmtSimple><StmtSimple StatementId="2" StatementType="SELECT" StatementText="${xmlAttr(longSqlTail)}"><QueryPlan><RelOp NodeId="1" PhysicalOp="Constant Scan" LogicalOp="Constant Scan" EstimateRebinds="0" EstimateRewinds="0" EstimateRows="1" EstimatedTotalSubtreeCost="0.01"><ConstantScan/></RelOp></QueryPlan></StmtSimple></Statements></Batch></BatchSequence></ShowPlanXML>`;
const longSqlBatch = `${longSqlText}\n\n${longSqlTail}`;
function parallelTimingPlan(profile, physical = 'Filter', childThreads = [2,1]) {
  const timers = pairs => '<RunTimeInformation>' + pairs.map(([thread,time]) =>
    `<RunTimeCountersPerThread Thread="${thread}" ActualExecutions="1" ActualExecutionMode="Row" ActualElapsedms="${time}"/>`
  ).join('') + '</RunTimeInformation>';
  return `<ShowPlanXML xmlns="http://schemas.microsoft.com/sqlserver/2004/07/showplan"><BatchSequence><Batch><Statements>
    <StmtSimple><QueryPlan ExclusiveProfileTimeActive="${profile}">
    <RelOp NodeId="0" PhysicalOp="${physical}">${timers([[1,100],[2,90]])}<${physical}>
    <RelOp NodeId="1" PhysicalOp="Index Scan">${timers([[childThreads[0],80],[childThreads[1],10]])}<IndexScan/></RelOp>
    </${physical}></RelOp></QueryPlan></StmtSimple></Statements></Batch></BatchSequence></ShowPlanXML>`;
}
const partialPlan = `<?xml version="1.0" encoding="utf-16"?>
<ShowPlanXML xmlns="http://schemas.microsoft.com/sqlserver/2004/07/showplan"><BatchSequence><Batch><Statements>
<StmtSimple StatementText="SELECT N'Проверка'"><QueryPlan><QueryTimeStats ElapsedTime="300" CpuTime="150"/>
<RelOp NodeId="0" PhysicalOp="Concatenation" Parallel="true" EstimateRows="120" EstimateRebinds="0" EstimateRewinds="0">
<RunTimeInformation>
  <RunTimeCountersPerThread Thread="0" ActualExecutions="0" ActualRows="0"/>
  <RunTimeCountersPerThread Thread="1" ActualExecutions="1" ActualRows="40" ActualElapsedms="30" ActualCPUms="25" ActualLogicalReads="12" ActualScans="0"/>
  <RunTimeCountersPerThread Thread="2" ActualExecutions="1" ActualRows="80" ActualElapsedms="80" ActualCPUms="75" ActualScans="0"/>
</RunTimeInformation><Concatenation>
<RelOp NodeId="1" PhysicalOp="Index Seek" EstimateRows="99" EstimateRebinds="0" EstimateRewinds="0">
<RunTimeInformation><RunTimeCountersPerThread Thread="1" ActualRows="0" ActualExecutions="0" ActualElapsedms="0"/></RunTimeInformation><IndexScan/></RelOp>
<RelOp NodeId="2" PhysicalOp="Compute Scalar"><ComputeScalar/></RelOp>
</Concatenation></RelOp></QueryPlan></StmtSimple>
<StmtSimple StatementText="SELECT 2"><QueryPlan CompileTime="3"><RelOp NodeId="0" PhysicalOp="Clustered Index Seek" EstimateRows="7" EstimateRebinds="99" EstimateRewinds="0">
<IndexScan Lookup="true"><Predicate><ScalarOperator ScalarString="[col]&gt;0"/></Predicate></IndexScan></RelOp></QueryPlan></StmtSimple>
</Statements></Batch></BatchSequence></ShowPlanXML>`;
const profile = mkdtempSync(join(tmpdir(), 'sql-plan-smoke-'));
const port = 9300 + Math.floor(Math.random() * 500);
const browser = spawn(browserPath, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, pathToFileURL(html).href
], { stdio: 'ignore', windowsHide: true });

const delay = ms => new Promise(resolveDelay => setTimeout(resolveDelay, ms));
async function retry(fn, attempts = 200) {
  let error;
  for (let i = 0; i < attempts; i++) {
    try { return await fn(); } catch (e) { error = e; await delay(100); }
  }
  throw error;
}

try {
  const pages = await retry(async () => {
    const response = await fetch(`http://127.0.0.1:${port}/json/list`);
    if (!response.ok) throw new Error('DevTools endpoint is not ready');
    const value = await response.json();
    const page = value.find(item => item.type === 'page' && item.url.includes('ms-sql-plan-analyzer.html'));
    if (!page) throw new Error('Analyzer page is not ready');
    return page;
  });
  const socket = new WebSocket(pages.webSocketDebuggerUrl);
  await new Promise((ok, fail) => { socket.onopen = ok; socket.onerror = fail; });
  let sequence = 0;
  const pending = new Map();
  const browserErrors = [];
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { ok, fail } = pending.get(message.id);
      pending.delete(message.id);
      message.error ? fail(new Error(message.error.message)) : ok(message.result);
    }
    if (message.method === 'Runtime.exceptionThrown') browserErrors.push(message.params.exceptionDetails.text);
  };
  const send = (method, params = {}) => new Promise((ok, fail) => {
    const id = ++sequence;
    pending.set(id, { ok, fail });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  };
  await send('Runtime.enable');
  await retry(async () => {
    if (!await evaluate("document.readyState === 'complete'")) throw new Error('Page is loading');
  });
  const documentNode = await send('DOM.getDocument');
  const input = await send('DOM.querySelector', { nodeId: documentNode.root.nodeId, selector: '#fileInput' });
  const failures = [];
  let timeAlerts = 0;
  let rowAlerts = 0;
  let verifiedOperators = 0;
  let maxIndent = 0;
  for (const plan of plans) {
    if (process.env.SMOKE_PROGRESS) console.log(`Testing ${basename(plan)}`);
    await evaluate("document.getElementById('toast').textContent = ''");
    await send('DOM.setFileInputFiles', { nodeId: input.nodeId, files: [plan] });
    try {
      await retry(async () => {
        const snapshot = await evaluate("({title:document.getElementById('planTitle').textContent,visible:document.getElementById('viewer').classList.contains('visible'),toast:document.getElementById('toast').textContent})");
        const expected = basename(plan).replace(/\.(sqlplan|sqplan)$/i, '');
        if (!snapshot.visible || snapshot.title !== expected || !snapshot.toast) throw new Error(snapshot.toast || 'Plan did not render');
      }, 120);
      const snapshot = await evaluate(`(() => {
        const cards=Array.from(document.querySelectorAll('.node-card'));
        const boxes=cards.map(card=>({id:card.dataset.id,left:card.offsetLeft,top:card.offsetTop,right:card.offsetLeft+card.offsetWidth,bottom:card.offsetTop+card.offsetHeight}));
        let overlaps=0;
        for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){const a=boxes[i],b=boxes[j];if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1)overlaps++;}
        return {tabs:document.querySelectorAll('.statement-tab').length,tree:document.querySelectorAll('.tree-row').length,cards:cards.length,zones:document.querySelectorAll('.subplan-zone').length,overlaps,timeAlerts:document.querySelectorAll('[data-alert="time"]').length,rowAlerts:document.querySelectorAll('[data-alert="rows"]').length,maxIndent:Math.max(0,...Array.from(document.querySelectorAll('.tree-op')).map(x=>parseFloat(getComputedStyle(x).paddingLeft))),missingFlagTips:Array.from(document.querySelectorAll('.flag,.performance-badge')).filter(x=>!x.title).length,meta:document.getElementById('planMeta').textContent};
      })()`);
      timeAlerts += snapshot.timeAlerts;
      rowAlerts += snapshot.rowAlerts;
      maxIndent = Math.max(maxIndent, snapshot.maxIndent);
      if (!snapshot.tabs || Boolean(snapshot.tree) !== Boolean(snapshot.cards)) failures.push(`${plan}: inconsistent UI (${JSON.stringify(snapshot)})`);
      if (snapshot.overlaps) failures.push(`${plan}: ${snapshot.overlaps} graph-card overlaps`);
      if (snapshot.missingFlagTips) failures.push(`${plan}: flags without tooltips`);
      if (process.env.SMOKE_BENCHMARK && basename(plan).toLowerCase().includes(process.env.SMOKE_BENCHMARK.toLowerCase())) {
        const panBenchmark = await evaluate(`new Promise(resolve => {
          const canvas=document.getElementById('canvasWrap'),samples=[];let previous=performance.now(),frame=0;
          const maxLeft=Math.max(0,canvas.scrollWidth-canvas.clientWidth),maxTop=Math.max(0,canvas.scrollHeight-canvas.clientHeight);
          const tick=now=>{samples.push(now-previous);previous=now;const phase=frame/119;canvas.scrollLeft=maxLeft*Math.abs(Math.sin(phase*Math.PI*2));canvas.scrollTop=maxTop*Math.abs(Math.sin(phase*Math.PI*3));frame++;if(frame<120)requestAnimationFrame(tick);else{const sorted=samples.slice(1).sort((a,b)=>a-b),pct=p=>sorted[Math.min(sorted.length-1,Math.floor(sorted.length*p))];resolve({cards:document.querySelectorAll('.node-card').length,width:canvas.scrollWidth,height:canvas.scrollHeight,p50:pct(.5),p95:pct(.95),max:sorted.at(-1),over20:sorted.filter(x=>x>20).length});}};requestAnimationFrame(tick);
        })`);
        console.log(`PAN ${basename(plan)} ${JSON.stringify(panBenchmark)}`);
      }
      if (basename(plan).toLowerCase() === 'batch_hash_table_build.sqlplan') {
        const timeState = await evaluate(`(() => {document.querySelector('[data-metric="time"]').click();return {notice:document.getElementById('metricNotice').textContent,elapsedBars:document.querySelectorAll('.time-elapsed').length}})()`);
        if (!timeState.notice || timeState.elapsedBars) failures.push(`${plan}: missing elapsed time is represented as measured data: ${JSON.stringify(timeState)}`);
      }
      if (basename(plan).toLowerCase() === 'hashspilldetails.sqlplan') {
        const memoryState = await evaluate(`(() => {document.querySelector('[data-metric="memory"]').click();const values=Array.from(document.querySelectorAll('.tree-row')).filter(row=>row.querySelector('.memory-used')).map(row=>row.querySelector('.tree-value').textContent);const result={spillNodes:values.length,values,grantEntries:document.querySelectorAll('.memory-info-tree [data-memory-info]').length};document.querySelector('[data-metric="time"]').click();return result})()`);
        if (memoryState.spillNodes!==2 || !memoryState.values.includes('19.04K / 10.04K') || !memoryState.values.includes('19.32K / 19.32K') || memoryState.grantEntries<5) failures.push(`${plan}: real spill memory details failed: ${JSON.stringify(memoryState)}`);
      }
      verifiedOperators += await evaluate('(' + verifyCapturedCounters.toString() + ')()');
    } catch (error) {
      failures.push(`${plan}: ${error.message}`);
    }
  }
  await evaluate(`document.getElementById('planNameInput').value='Smoke custom name'; document.getElementById('pasteBox').value = ${JSON.stringify(repeatedSubplan)}; document.getElementById('parsePasteBtn').click()`);
  await retry(async () => {
    const snapshot = await evaluate("({title:document.getElementById('planTitle').textContent,zones:document.querySelectorAll('.subplan-zone').length,calls:document.querySelectorAll('.edge.call').length})");
    if (snapshot.title!=='Smoke custom name'||snapshot.zones!==2 || snapshot.calls!==4) throw new Error(`Custom name or reusable subplan rendering failed: ${JSON.stringify(snapshot)}`);
  });
  const structure = await evaluate(`(() => {
    const card=id=>document.querySelector('.node-card[data-subplan="false"][data-node-id="'+id+'"]');
    const root=card('0'),left=card('1'),right=card('16');
    const center=el=>el?el.offsetLeft+el.offsetWidth/2:null;
    const toggle=document.querySelector('.tree-toggle'),bar=document.querySelector('.tree-bar'),metrics=document.querySelector('.tree-metrics'),value=document.querySelector('.tree-value');
    const version=document.querySelector('.app-version'),versionStyle=getComputedStyle(version);
    const stats=Array.from(document.querySelectorAll('#planStats .plan-stat')).map(item=>({text:item.textContent,title:item.title}));
    const build=document.querySelector('#planMeta [title]');
    const rename=document.getElementById('renamePlanBtn'),renameRect=rename.getBoundingClientRect(),titleRow=rename.parentElement.getBoundingClientRect();
    return {rootTop:root?.offsetTop,rootBottom:root?root.offsetTop+root.offsetHeight:null,leftTop:left?.offsetTop,rightTop:right?.offsetTop,rootX:center(root),leftX:center(left),rightX:center(right),detailsButton:Boolean(document.getElementById('detailsBtn')),flagSvg:Boolean(document.querySelector('#languageFlag svg')),emojiLanguage:Array.from(document.querySelectorAll('#languageSelect option')).some(option=>!['Русский','English'].includes(option.textContent)),version:version.textContent,versionFont:parseFloat(versionStyle.fontSize),versionColor:versionStyle.color,toggleFont:parseFloat(getComputedStyle(toggle).fontSize),toggleOpacity:getComputedStyle(toggle).opacity,hoverNone:matchMedia('(hover: none)').matches,barBackground:getComputedStyle(bar).backgroundColor,barMask:getComputedStyle(bar,'::before').backgroundColor,metricsBackground:getComputedStyle(metrics).backgroundColor,metricsZ:getComputedStyle(metrics).zIndex,nameZ:getComputedStyle(document.querySelector('.tree-name')).zIndex,metricsWidth:metrics.getBoundingClientRect().width,contentsWidth:bar.getBoundingClientRect().width+value.getBoundingClientRect().width,stats,buildText:build?.textContent,buildTitle:build?.title,renameWidth:renameRect.width,renameHeight:renameRect.height,renameRightError:Math.abs(renameRect.right-titleRow.right),renameIcon:Boolean(rename.querySelector('svg')),renameTitle:rename.title,renameAria:rename.getAttribute('aria-label')};
  })()`);
  if (structure.rootTop === undefined || structure.leftTop <= structure.rootBottom || structure.rightTop <= structure.rootBottom || !(structure.leftX < structure.rootX && structure.rootX < structure.rightX)) failures.push(`Top-down graph layout failed: ${JSON.stringify(structure)}`);
  if (structure.detailsButton || !structure.flagSvg || structure.emojiLanguage) failures.push(`Toolbar or embedded language flags failed: ${JSON.stringify(structure)}`);
  if (structure.buildText!=='SQL Server build test' || !structure.buildTitle || structure.stats.length!==4 || structure.stats[0].text!=='Statement time: 5.85 min' || structure.stats[1].text!=='CPU: 1.56 min' || structure.stats[2].text!=='Compilation: 23 ms' || structure.stats[3].text!=='Peak used grant: 2.00 MB' || !structure.stats[3].title.includes('MaxUsedMemory')) failures.push(`Plan summary metrics failed: ${JSON.stringify(structure)}`);
  if (Math.abs(structure.renameWidth-22)>1 || Math.abs(structure.renameHeight-22)>1 || structure.renameRightError>1 || !structure.renameIcon || structure.renameTitle!=='Rename plan' || structure.renameAria!=='Rename plan') failures.push(`Plan rename control layout failed: ${JSON.stringify(structure)}`);
  if (structure.version!=='v0.5.6' || structure.versionFont>11 || structure.versionColor==='rgb(237, 241, 247)') failures.push(`Application version label failed: ${JSON.stringify(structure)}`);
  if (structure.toggleFont < 20 || (structure.toggleOpacity !== '0' && !structure.hoverNone) || structure.barBackground === 'rgba(0, 0, 0, 0)' || structure.barMask === 'rgba(0, 0, 0, 0)' || structure.metricsBackground === 'rgba(0, 0, 0, 0)' || Number(structure.metricsZ) <= Number(structure.nameZ) || structure.metricsWidth <= structure.contentsWidth) failures.push(`Tree controls or opaque metric column failed: ${JSON.stringify(structure)}`);
  const subplanPacking = await evaluate(`(() => {
    const zones=Array.from(document.querySelectorAll('.subplan-zone')).map(zone=>({number:zone.dataset.subplanZone,left:zone.offsetLeft,right:zone.offsetLeft+zone.offsetWidth,top:zone.offsetTop,bottom:zone.offsetTop+zone.offsetHeight,center:zone.offsetLeft+zone.offsetWidth/2}));
    const mainCards=Array.from(document.querySelectorAll('.node-card[data-subplan="false"]')),mainBottom=Math.max(...mainCards.map(card=>card.offsetTop+card.offsetHeight));
    const callCenters=number=>mainCards.filter(card=>card.querySelector('.node-title')?.textContent.includes('Similar subtree '+number)).map(card=>card.offsetLeft+card.offsetWidth/2);
    const anchors=zones.map(zone=>{const calls=callCenters(zone.number),preferred=(Math.min(...calls)+Math.max(...calls))/2;return {calls:calls.length,error:Math.abs(zone.center-preferred)}});
    const overlap=Math.min(zones[0].right,zones[1].right)-Math.max(zones[0].left,zones[1].left);
    return {zones,anchors,mainBottom,sameRow:zones[0].top===zones[1].top,overlap};
  })()`);
  if (!subplanPacking.sameRow || subplanPacking.overlap>0 || subplanPacking.zones.some(zone=>zone.top<=subplanPacking.mainBottom) || subplanPacking.anchors.some(anchor=>anchor.calls!==2||anchor.error>221)) failures.push(`Reusable-subplan row packing failed: ${JSON.stringify(subplanPacking)}`);
  const planRename = await evaluate(`(async()=>{
    const button=document.getElementById('renamePlanBtn'),input=document.getElementById('planTitleInput'),title=document.getElementById('planTitle');
    button.click();const started=!input.classList.contains('hidden')&&document.activeElement===input&&input.selectionStart===0&&input.selectionEnd===input.value.length;
    input.value='Cancelled name';input.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
    const cancelled=title.textContent==='Smoke custom name'&&input.classList.contains('hidden');
    button.click();input.value='Renamed smoke plan';input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
    await new Promise(resolve=>setTimeout(resolve,100));
    const historyNames=Array.from(document.querySelectorAll('#homeHistoryList .history-name')).map(item=>item.textContent);
    return {started,cancelled,title:title.textContent,inputHidden:input.classList.contains('hidden'),buttonVisible:!button.classList.contains('hidden'),historyNames,toast:document.getElementById('toast').textContent};
  })()`);
  if (!planRename.started || !planRename.cancelled || planRename.title!=='Renamed smoke plan' || !planRename.inputHidden || !planRename.buttonVisible || !planRename.historyNames.includes('Renamed smoke plan') || planRename.toast!=='Plan renamed') failures.push(`Inline plan rename failed: ${JSON.stringify(planRename)}`);

  const branchPoint = await evaluate(`(() => {
    const id = document.querySelector('.node-card[data-node-id="1"]').dataset.id;
    const root = document.querySelector('.tree-row');
    const branch = document.querySelector('.tree-row[data-id="'+id+'"]');
    const child = branch.nextElementSibling;
    branch.scrollIntoView({block:'nearest', inline:'nearest'});
    const rect = branch.getBoundingClientRect();
    const widths = [root, branch, child].map(row => getComputedStyle(row, '::before').width);
    return {id, x:rect.left + 55, y:rect.top + rect.height / 2, widths};
  })()`);
  assert.deepEqual(branchPoint.widths, ['0px','15px','30px']);
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:branchPoint.x,y:branchPoint.y,button:'none'});
  const branchFocus = await evaluate(`(() => {
    const id = ${JSON.stringify(branchPoint.id)};
    const rows = Array.from(document.querySelectorAll('.tree-row'));
    const included = row => row.dataset.id === id || row.dataset.id.startsWith(id + '.');
    const outside = rows.find(row => !included(row));
    const overlay = getComputedStyle(outside, '::after');
    return {
      correct:rows.every(row => row.classList.contains('dimmed') === !included(row)),
      descendants:rows.filter(included).length - 1,
      overlayIgnoresClicks:overlay.pointerEvents === 'none'
    };
  })()`);
  assert.ok(branchFocus.correct && branchFocus.descendants > 0 && branchFocus.overlayIgnoresClicks);
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:10,y:20,button:'none'});
  assert.equal(await evaluate("document.querySelectorAll('.tree-row.dimmed').length"),0);

  const collapseBefore = await evaluate(`(() => {const tree=document.getElementById('tree');tree.scrollLeft=0;tree.scrollTop=0;document.querySelector('.tree-row').click();const toggle=document.querySelector('.tree-row .tree-toggle'),r=toggle.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;return {before:document.querySelectorAll('.tree-row').length,selectedBefore:document.querySelectorAll('.tree-row.selected').length,x,y,hitToggle:Boolean(document.elementFromPoint(x,y)?.closest('[data-toggle]'))}})()`);
  await send('Input.dispatchMouseEvent',{type:'mousePressed',x:collapseBefore.x,y:collapseBefore.y,button:'left',clickCount:1});
  await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:collapseBefore.x,y:collapseBefore.y,button:'left',clickCount:1});
  const collapseMiddle = await evaluate(`(() => {const toggle=document.querySelector('.tree-row .tree-toggle'),r=toggle.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;return {collapsed:document.querySelectorAll('.tree-row').length,selectedCollapsed:document.querySelectorAll('.tree-row.selected').length,x,y,hitToggle:Boolean(document.elementFromPoint(x,y)?.closest('[data-toggle]'))}})()`);
  await send('Input.dispatchMouseEvent',{type:'mousePressed',x:collapseMiddle.x,y:collapseMiddle.y,button:'left',clickCount:1});
  await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:collapseMiddle.x,y:collapseMiddle.y,button:'left',clickCount:1});
  const collapseAfter = await evaluate(`(() => {const result={expanded:document.querySelectorAll('.tree-row').length,selectedExpanded:document.querySelectorAll('.tree-row.selected').length};document.querySelector('.tree-row').click();return result})()`);
  const collapse = {...collapseBefore,...collapseMiddle,...collapseAfter};
  if (!(collapse.collapsed < collapse.before && collapse.expanded === collapse.before && collapse.selectedBefore===1 && collapse.selectedCollapsed===1 && collapse.selectedExpanded===1)) failures.push(`Tree collapse or toggle selection isolation failed: ${JSON.stringify(collapse)}`);
  if (!collapseBefore.hitToggle || !collapseMiddle.hitToggle) failures.push(`Tree toggle is covered in pointer hit-testing: ${JSON.stringify(collapse)}`);
  const expandAll = await evaluate(`(() => {const button=document.getElementById('expandAllBtn'),before=document.querySelectorAll('.tree-row').length;document.querySelector('.tree-row .tree-toggle').click();const collapsed=document.querySelectorAll('.tree-row').length,enabled=!button.disabled,label=button.textContent,metricLabel=Boolean(document.querySelector('.metric-switch .label'));button.click();return {before,collapsed,expanded:document.querySelectorAll('.tree-row').length,enabled,disabledAfter:button.disabled,label,metricLabel}})()`);
  if (!(expandAll.collapsed<expandAll.before && expandAll.expanded===expandAll.before && expandAll.enabled && expandAll.disabledAfter) || expandAll.label!=='Expand all' || expandAll.metricLabel) failures.push(`Expand-all tree control failed: ${JSON.stringify(expandAll)}`);

  const rowsMetric = await evaluate(`(() => {
    document.querySelector('[data-metric="rows"]').click();
    const segments=nodeId=>{
      const graphCard=document.querySelector('.node-card[data-subplan="false"][data-node-id="'+nodeId+'"]');
      const row=document.querySelector('.tree-row[data-id="'+graphCard.dataset.id+'"]');
      return Array.from(row.querySelectorAll('.rows-segment')).map(segment=>({series:segment.dataset.series,left:parseFloat(segment.style.left)||0,width:parseFloat(segment.style.width)||0,severity:Array.from(segment.classList).find(value=>value.startsWith('severity-'))}));
    };
    return {high:segments('1'),low:segments('4'),legend:document.querySelectorAll('#metricNotice .metric-dot').length};
  })()`);
  const highEstimate=rowsMetric.high.find(segment=>segment.series==='estimate'),highActual=rowsMetric.high.find(segment=>segment.series==='actual');
  const lowEstimate=rowsMetric.low.find(segment=>segment.series==='estimate'),lowActual=rowsMetric.low.find(segment=>segment.series==='actual');
  if (!highEstimate || !highActual || Math.abs(highEstimate.width-1)>0.1 || Math.abs(highActual.left-1)>0.1 || Math.abs(highActual.width-99)>0.1 || highActual.severity!=='severity-2' || !lowEstimate || !lowActual || Math.abs(lowEstimate.width-1)>0.1 || lowEstimate.severity!=='severity-4' || rowsMetric.legend!==4) failures.push(`Rows metric scale or estimate/actual segments failed: ${JSON.stringify(rowsMetric)}`);
  await evaluate(`document.querySelector('[data-metric="time"]').click()`);
  const timeMetric = await evaluate(`(() => {
    const series=nodeId=>{
      const card=document.querySelector('.node-card[data-subplan="false"][data-node-id="'+nodeId+'"]');
      const row=document.querySelector('.tree-row[data-id="'+card.dataset.id+'"]');
      const width=name=>parseFloat(row.querySelector('[data-series="'+name+'"]').style.width)||0;
      return {elapsed:width('elapsed'),value:row.querySelector('.tree-value').textContent};
    };
    return {root:series('0'),child:series('1'),legend:document.querySelectorAll('#metricNotice .metric-dot').length};
  })()`);
  if (Math.abs(timeMetric.root.elapsed-100)>0.1 || timeMetric.root.value!=='—' || Math.abs(timeMetric.child.elapsed-(172800/351000*100))>0.1 || timeMetric.child.value!=='—' || timeMetric.legend!==3) failures.push(`Time metric elapsed/current-operator scale failed: ${JSON.stringify(timeMetric)}`);
  const graphOperatorStats = await evaluate(`(() => {
    const value=nodeId=>document.querySelector('.node-card[data-subplan="false"][data-node-id="'+nodeId+'"] .node-stats .stat:nth-child(2) .stat-value').textContent;
    return {root:value('0'),child:value('4')};
  })()`);
  if (graphOperatorStats.root!=='— / —' || graphOperatorStats.child!=='— / 0.2') failures.push(`Graph cards do not show current-operator time/cost: ${JSON.stringify(graphOperatorStats)}`);

  const treePoint = await evaluate(`(() => {const tree=document.getElementById('tree'),name=tree.querySelector('.tree-name');tree.scrollLeft=0;const r=tree.getBoundingClientRect(),n=name.getBoundingClientRect();return {x:n.left+Math.min(70,n.width/2),y:n.top+n.height/2,left:r.left+10,canPan:tree.scrollWidth>tree.clientWidth}})()`);
  if (treePoint.canPan) {
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:treePoint.x,y:treePoint.y,button:'none'});
    await send('Input.dispatchMouseEvent',{type:'mousePressed',x:treePoint.x,y:treePoint.y,button:'left',clickCount:1});
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:treePoint.x-15,y:treePoint.y,button:'left',buttons:1});
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:treePoint.left,y:treePoint.y,button:'left',buttons:1});
    await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:treePoint.left,y:treePoint.y,button:'left',clickCount:1});
  }
  const horizontalPan = await evaluate("document.getElementById('tree').scrollLeft");
  if (treePoint.canPan && horizontalPan <= 0) failures.push(`Tree horizontal drag failed: ${JSON.stringify({treePoint,horizontalPan})}`);

  const wheelPoint = await evaluate(`(() => {const tree=document.getElementById('tree');tree.style.maxHeight='120px';tree.scrollTop=0;const r=tree.getBoundingClientRect();return {x:r.left+40,y:r.top+60}})()`);
  await send('Input.dispatchMouseEvent',{type:'mouseWheel',x:wheelPoint.x,y:wheelPoint.y,deltaX:0,deltaY:120});
  await delay(100);
  const verticalWheel = await evaluate(`(() => {const tree=document.getElementById('tree');const top=tree.scrollTop;tree.style.maxHeight='';return top})()`);
  if (verticalWheel <= 0) failures.push(`Tree vertical wheel scrolling failed: ${verticalWheel}`);

  const treeClickTarget = await evaluate(`(() => {const id=document.querySelector('.node-card[data-subplan="false"][data-node-id="4"]').dataset.id,tree=document.getElementById('tree'),row=document.querySelector('.tree-row[data-id="'+id+'"]');tree.scrollLeft=0;row.scrollIntoView({block:'center'});const r=row.getBoundingClientRect();return {id,x:r.left+Math.min(90,r.width/3),y:r.top+r.height/2}})()`);
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:treeClickTarget.x,y:treeClickTarget.y,button:'none'});
  await send('Input.dispatchMouseEvent',{type:'mousePressed',x:treeClickTarget.x,y:treeClickTarget.y,button:'left',clickCount:1});
  await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:treeClickTarget.x,y:treeClickTarget.y,button:'left',clickCount:1});
  await delay(500);
  const targetId = treeClickTarget.id;
  const camera = await evaluate(`(() => {const canvas=document.getElementById('canvasWrap'),stage=document.getElementById('graphStage'),card=document.querySelector('.node-card[data-id=${JSON.stringify(targetId)}]'),drawer=document.getElementById('detailsDrawer'),inset=drawer.classList.contains('open')?drawer.offsetWidth:0,visibleWidth=Math.max(1,canvas.clientWidth-inset);const expectedLeft=Math.max(0,Math.min(stage.scrollWidth-canvas.clientWidth,(card.offsetLeft+card.offsetWidth/2)-visibleWidth/2));const expectedTop=Math.max(0,Math.min(stage.scrollHeight-canvas.clientHeight,(card.offsetTop+card.offsetHeight/2)-canvas.clientHeight/2));return {selected:card.classList.contains('selected'),drawer:drawer.classList.contains('open'),leftError:Math.abs(canvas.scrollLeft-expectedLeft),topError:Math.abs(canvas.scrollTop-expectedTop)}})()`);
  if (!camera.selected || !camera.drawer || camera.leftError > 3 || camera.topError > 3) failures.push(`Tree-to-graph camera focus failed: ${JSON.stringify(camera)}`);
  await send('Input.dispatchMouseEvent',{type:'mousePressed',x:treeClickTarget.x,y:treeClickTarget.y,button:'left',clickCount:1});
  await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:treeClickTarget.x,y:treeClickTarget.y,button:'left',clickCount:1});
  const repeatedSelection = await evaluate(`({selected:document.querySelectorAll('.node-card.selected').length,drawer:document.getElementById('detailsDrawer').classList.contains('open')})`);
  if (repeatedSelection.selected || repeatedSelection.drawer) failures.push(`Repeated node click did not clear selection: ${JSON.stringify(repeatedSelection)}`);

  const graphToTreeId = await evaluate("document.querySelector('.node-card[data-subplan=\"true\"][data-node-id=\"3\"]').dataset.id");
  await evaluate(`(() => {const tree=document.getElementById('tree');tree.style.maxHeight='120px';tree.scrollTop=0;document.querySelector('.tree-row .tree-toggle').click();document.querySelector('.node-card[data-id=${JSON.stringify(graphToTreeId)}]').click()})()`);
  await delay(500);
  const graphToTree = await evaluate(`(() => {const tree=document.getElementById('tree'),row=document.querySelector('.tree-row[data-id=${JSON.stringify(graphToTreeId)}]');const result={rows:document.querySelectorAll('.tree-row').length,exists:Boolean(row),selected:row?.classList.contains('selected'),scrollTop:tree.scrollTop,drawer:document.getElementById('detailsDrawer').classList.contains('open')};tree.style.maxHeight='';return result})()`);
  if (!graphToTree.exists || !graphToTree.selected || graphToTree.rows<=1 || graphToTree.scrollTop<=0 || !graphToTree.drawer) failures.push(`Graph-to-tree camera focus failed: ${JSON.stringify(graphToTree)}`);

  const elapsedDetails = await evaluate(`(() => {
    document.querySelector('.node-card[data-node-id="0"]').click();
    const values = Object.fromEntries(Array.from(document.querySelectorAll('#drawerBody .detail-section:first-child .kv'), row => [row.firstElementChild.textContent, row.lastElementChild.textContent]));
    document.querySelector('.node-card[data-node-id="7"]').click();
    return {values, note:document.querySelector('#drawerBody .detail-note')?.textContent};
  })()`);
  if (elapsedDetails.values['Reported elapsed (max thread) (ms)'] !== '351000' || elapsedDetails.values['CPU time (ms)'] !== '93600' || !elapsedDetails.note?.includes('overlap')) failures.push(`Elapsed and CPU counter details failed: ${JSON.stringify(elapsedDetails)}`);
  const collapsedDetails = await evaluate(`(() => {
    document.querySelector('.node-card[data-subplan="false"][data-node-id="0"]').click();
    const sections=Array.from(document.querySelectorAll('#drawerBody details.detail-collapsible'));
    const initial=sections.map(section=>section.open),labels=sections.map(section=>section.querySelector('summary').textContent),cpuLabel=document.getElementById('drawerBody').textContent.includes('CPU time (ms)');
    sections[0].querySelector('summary').click();const opened=sections[0].open;
    sections[0].querySelector('summary').click();const closedAgain=!sections[0].open;
    return {count:sections.length,initial,labels,cpuLabel,opened,closedAgain};
  })()`);
  if (collapsedDetails.count!==3 || collapsedDetails.initial.some(Boolean) || !collapsedDetails.cpuLabel || !collapsedDetails.opened || !collapsedDetails.closedAgain) failures.push(`Collapsed detail sections or CPU label failed: ${JSON.stringify(collapsedDetails)}`);
  const detailCopy = await evaluate(`(async() => {
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.__detailCopied=value}}});
    const findSection=label=>Array.from(document.querySelectorAll('#drawerBody .detail-section')).find(section=>{const heading=section.querySelector('.detail-heading h3,summary span');return heading?.textContent.startsWith(label)});
    const copy=async label=>{const section=findSection(label),button=section?.querySelector('.detail-copy-button'),wasOpen=section?.open;window.__detailCopied=null;button?.click();await new Promise(resolve=>setTimeout(resolve,0));return {value:window.__detailCopied,button:Boolean(button),stayedClosed:section?.tagName!=='DETAILS'||(!wasOpen&&!section.open)};};
    const primary=await copy('Primary metrics'),io=await copy('I/O and cache'),predicates=await copy('Operands and predicates'),outputs=await copy('Output columns'),estimates=await copy('Optimizer estimates');
    const buttons=Array.from(document.querySelectorAll('#drawerBody .detail-copy-button')),rect=buttons[0]?.getBoundingClientRect();
    return {primary,io,predicates,outputs,estimates,buttons:buttons.length,allIcons:buttons.every(button=>Boolean(button.querySelector('svg'))),width:rect?.width,height:rect?.height,allLabels:buttons.every(button=>button.title==='Copy section'&&button.getAttribute('aria-label')==='Copy section'),allRightAligned:buttons.every(button=>Math.abs(button.getBoundingClientRect().right-button.closest('.detail-section').getBoundingClientRect().right)<1)};
  })()`);
  const primaryTsv=detailCopy.primary.value?.split('\n')||[],outputLines=detailCopy.outputs.value?.split('\n')||[];
  if (!detailCopy.primary.button || primaryTsv.length<5 || !primaryTsv.every(line=>line.includes('\t')) || !detailCopy.io.value?.includes('Logical reads\t—') || detailCopy.predicates.value!=='[A].[Id]>(0) OR [A].[Id]<(100)' || detailCopy.predicates.value.includes('\nOR') || !detailCopy.predicates.stayedClosed || outputLines.length!==2 || outputLines.some(line=>line.includes('\t')) || !detailCopy.outputs.stayedClosed || !detailCopy.estimates.value?.includes('Estimate CPU\t—') || detailCopy.buttons<6 || !detailCopy.allIcons || Math.abs(detailCopy.width-22)>1 || Math.abs(detailCopy.height-22)>1 || !detailCopy.allLabels || !detailCopy.allRightAligned) failures.push(`Detail-section copy controls failed: ${JSON.stringify(detailCopy)}`);

  const secondInstance = await evaluate(`(() => {
    const second = document.querySelector('.call-node[data-node-id="4"]').dataset.id;
    document.querySelector('.tree-row[data-id="'+second+'.0.0"]').click();
    const selected = document.querySelector('.node-card.selected[data-subplan="true"]');
    return [selected?.dataset.nodeId, selected?.querySelector('.node-stats .stat:nth-child(2) .stat-value').textContent];
  })()`);
  assert.deepEqual(secondInstance, ['8','— / 0.1']);
  const emptySelection = await evaluate(`(() => {document.querySelector('.node-card[data-subplan="false"][data-node-id="4"]').click();const opened=document.getElementById('detailsDrawer').classList.contains('open');document.getElementById('graph').dispatchEvent(new MouseEvent('click',{bubbles:true}));return {opened,selected:document.querySelectorAll('.node-card.selected').length,drawer:document.getElementById('detailsDrawer').classList.contains('open')}})()`);
  if (!emptySelection.opened || emptySelection.selected || emptySelection.drawer) failures.push(`Empty graph click did not clear selection: ${JSON.stringify(emptySelection)}`);

  const lockState = await evaluate(`(() => {
    document.querySelector('.node-card[data-subplan="false"][data-node-id="0"]').click();
    const drawerOpened=document.getElementById('detailsDrawer').classList.contains('open');
    const check=document.getElementById('hideDetailsCheck');check.checked=true;check.dispatchEvent(new Event('change',{bubbles:true}));
    document.querySelector('.node-card[data-subplan="false"][data-node-id="4"]').click();
    const stayedClosed=!document.getElementById('detailsDrawer').classList.contains('open')&&document.getElementById('detailsHandle').classList.contains('visible');
    document.getElementById('detailsHandle').click();
    return {drawerOpened,stayedClosed,unlocked:document.getElementById('detailsDrawer').classList.contains('open')};
  })()`);
  const cameraBounds = await evaluate(`new Promise(resolve => {
    const canvas=document.getElementById('canvasWrap'),stage=document.getElementById('graphStage'),graph=document.getElementById('graph'),drawer=document.getElementById('detailsDrawer');
    const sample=()=>{const scale=graph.getBoundingClientRect().width/graph.offsetWidth,inset=drawer.classList.contains('open')?drawer.offsetWidth:0,baseWidth=Math.max(graph.offsetWidth,graph.scrollWidth),expectedStage=Math.max(canvas.clientWidth,Math.ceil(baseWidth*scale+inset+24)),expectedMax=Math.max(0,expectedStage-canvas.clientWidth);canvas.scrollLeft=1e9;const max=canvas.scrollLeft,rightEdge=baseWidth*scale-max;return {scale,inset,stage:stage.scrollWidth,expectedStage,max,expectedMax,rightEdge,availableRight:canvas.clientWidth-inset};};
    requestAnimationFrame(()=>{const open=sample();document.getElementById('closeDetails').click();canvas.dispatchEvent(new WheelEvent('wheel',{deltaY:10000,ctrlKey:true,clientX:100,clientY:100,cancelable:true,bubbles:true}));requestAnimationFrame(()=>requestAnimationFrame(()=>resolve({open,closed:sample()})));});
  })`);
  if (cameraBounds.open.inset<=0 || Math.abs(cameraBounds.open.stage-cameraBounds.open.expectedStage)>2 || Math.abs(cameraBounds.open.max-cameraBounds.open.expectedMax)>2 || (cameraBounds.open.expectedMax>0 && cameraBounds.open.rightEdge>cameraBounds.open.availableRight-20) || cameraBounds.closed.inset!==0 || Math.abs(cameraBounds.closed.scale-.35)>.01 || Math.abs(cameraBounds.closed.stage-cameraBounds.closed.expectedStage)>2 || Math.abs(cameraBounds.closed.max-cameraBounds.closed.expectedMax)>2 || cameraBounds.closed.rightEdge<=0) failures.push(`Zoom-aware graph camera bounds failed: ${JSON.stringify(cameraBounds)}`);
  const graphWheel = await evaluate(`(() => {const canvas=document.getElementById('canvasWrap');canvas.scrollTop=0;const before=document.getElementById('zoomLabel').textContent,canScroll=canvas.scrollHeight>canvas.clientHeight;canvas.dispatchEvent(new WheelEvent('wheel',{deltaY:140,clientX:100,clientY:100,cancelable:true,bubbles:true}));return {top:canvas.scrollTop,before,after:document.getElementById('zoomLabel').textContent,canScroll}})()`);
  if ((graphWheel.canScroll && graphWheel.top<=0) || graphWheel.after!==graphWheel.before) failures.push(`Plain graph wheel did not scroll without zooming: ${JSON.stringify(graphWheel)}`);
  const interaction = await evaluate(`(() => {
    const language=document.getElementById('languageSelect');language.value='ru';language.dispatchEvent(new Event('change',{bubbles:true}));
    const russian=document.getElementById('menuBtn').textContent,ruFlag=Boolean(document.querySelector('#languageFlag svg'));
    language.value='en';language.dispatchEvent(new Event('change',{bubbles:true}));
    const english=document.getElementById('menuBtn').textContent,enFlag=Boolean(document.querySelector('#languageFlag svg'));
    const canvas=document.getElementById('canvasWrap');const before=document.getElementById('zoomLabel').textContent;canvas.dispatchEvent(new WheelEvent('wheel',{deltaY:-150,ctrlKey:true,clientX:100,clientY:100,cancelable:true,bubbles:true}));const after=document.getElementById('zoomLabel').textContent;
    document.getElementById('menuBtn').click();
    return {russian,english,ruFlag,enFlag,before,after,homeVisible:!document.getElementById('homeSidebar').classList.contains('hidden'),viewerButtonsHidden:document.getElementById('menuBtn').classList.contains('hidden')&&document.getElementById('historyBtn').classList.contains('hidden'),languageSaved:localStorage.getItem('sql-plan-language')};
  })()`);
  if (!lockState.drawerOpened || !lockState.stayedClosed || !lockState.unlocked) failures.push(`Graph click or details locking failed: ${JSON.stringify(lockState)}`);
  if (interaction.russian !== 'Возврат в меню' || interaction.english !== 'Back to menu' || !interaction.ruFlag || !interaction.enFlag || interaction.languageSaved !== 'en') failures.push(`Language switching failed: ${JSON.stringify(interaction)}`);
  if (interaction.before === interaction.after) failures.push(`Graph zoom failed: ${JSON.stringify(interaction)}`);
  if (!interaction.homeVisible || !interaction.viewerButtonsHidden) failures.push(`Home screen state failed: ${JSON.stringify(interaction)}`);
  await evaluate(`document.getElementById('pasteBox').value=${JSON.stringify(mixedModeTiming)};document.getElementById('parsePasteBtn').click()`);
  await retry(async () => {
    const visible=await evaluate("document.getElementById('viewer').classList.contains('visible') && document.querySelectorAll('.node-card').length===6");
    if (!visible) throw new Error('Mixed-mode timing plan did not render');
  });
  const mixedTiming = await evaluate(`(() => {
    document.querySelector('[data-metric="time"]').click();
    return ['0','1','2','3'].map(id => {
      const card = document.querySelector('.node-card[data-node-id="'+id+'"]');
      const row = document.querySelector('.tree-row[data-id="'+card.dataset.id+'"]');
      const width = (el, series) => parseFloat(el.querySelector('[data-series="'+series+'"]').style.width);
      return [row.querySelector('.tree-value').textContent, width(row,'elapsed'), width(row,'own'), width(card,'own')];
    });
  })()`);
  assert.deepEqual(mixedTiming, [
    ['≈ 5.00 s',100,10,10],
    ['10.00 s',80,20,20],
    ['≈ 0 ms',60,0,0],
    ['25.00 s',50,50,50]
  ]);
  const knownSubtreePlan = parallelTimingPlan(false, 'Filter', [3,4]);
  const unknownSubtreePlan = parallelTimingPlan(false, 'Parallelism');
  const singleTreeTimes = [];
  for (const [xml, own, total, thread, striped, treeTime, fontStyle] of [
    [parallelTimingPlan(false), '≈ 90', '100', '1', false, '≈ 90 ms', 'normal'],
    [parallelTimingPlan(true), '90', '≈ 170', '2', false, '90 ms', 'normal'],
    [knownSubtreePlan, '—', '100', '1', true, '100 ms', 'italic'],
    [unknownSubtreePlan, '—', '—', undefined, true, '—', 'normal']
  ]) {
    const fixtureName = `Timing test ${thread ?? 'exchange'} (${own})`;
    const displayed = await evaluate(`(() => {
      document.getElementById('menuBtn').click();
      document.getElementById('planNameInput').value = ${JSON.stringify(fixtureName)};
      document.getElementById('pasteBox').value = ${JSON.stringify(xml)};
      document.getElementById('parsePasteBtn').click();
      document.querySelector('[data-metric="time"]').click();
      document.querySelector('.node-card[data-node-id="0"]').click();
      const details = Object.fromEntries(Array.from(document.querySelectorAll('#drawerBody .detail-section:first-child .kv'),
        row => [row.firstElementChild.textContent, row.lastElementChild.textContent]));
      const time = (${firstTreeTime.toString()})(document.getElementById('tree'));
      return {details, time, striped:Boolean(document.querySelector('.tree-row .time-unattributed'))};
    })()`);
    assert.equal(displayed.details['Operator time (ms)'], own);
    assert.equal(displayed.details['Subtree time (ms)'], total);
    assert.equal(displayed.details['Timing thread'], thread);
    assert.equal(displayed.striped, striped);
    assert.equal(displayed.time.text, treeTime);
    assert.equal(displayed.time.fontStyle, fontStyle);
    singleTreeTimes.push(displayed.time);
    await retry(async () => assert.ok(await evaluate(`Array.from(document.querySelectorAll('#homeHistoryList .history-name')).some(el => el.textContent === ${JSON.stringify(fixtureName)})`)));
  }
  assert.notEqual(singleTreeTimes[2].color, singleTreeTimes[0].color);
  const hashJoinPlan = adaptiveJoinPlan(['Hash Match']);
  const loopsJoinPlan = adaptiveJoinPlan(['Nested Loops']);
  const adaptiveSnapshot = adaptiveGraphSnapshot.toString();
  const openAdaptivePlan = xml => evaluate(`(() => {
    document.getElementById('menuBtn').click();
    document.getElementById('pasteBox').value = ${JSON.stringify(xml)};
    document.getElementById('parsePasteBtn').click();
    return (${adaptiveSnapshot})(document.getElementById('graph'));
  })()`);
  const toggleAdaptiveBranches = () => evaluate("document.getElementById('menuBtn').click(); document.getElementById('showUnusedAdaptiveBranches').click()");
  assert.equal(await evaluate("document.getElementById('showUnusedAdaptiveBranches').checked"), true);
  const shownHashJoin = await openAdaptivePlan(hashJoinPlan);
  assert.equal(shownHashJoin.title, 'Adaptive Join (HMatch)');
  assert.equal(shownHashJoin.cards.length, 8);
  assert.deepEqual(shownHashJoin.mutedCards, ['5', '6', '7']);
  assert.equal(shownHashJoin.mutedEdges, 3);
  assert.equal(shownHashJoin.zones, 0);
  const adaptiveJoinDetails = await evaluate(`(() => {
    document.querySelector('.node-card[data-subplan="false"][data-node-id="0"]').click();
    const sections=Array.from(document.querySelectorAll('#drawerBody .detail-section')),table=section=>Object.fromEntries(Array.from(section.querySelectorAll('.kv')).map(item=>[item.querySelector('.k').textContent,item.lastElementChild.textContent]));
    const primary=table(sections[0]),attributes=table(sections.find(section=>section.querySelector('h3')?.textContent==='ShowPlan attributes'));
    return {actual:primary['Actual join type'],estimated:attributes.EstimatedJoinType,primaryCopy:sections[0].querySelector('.detail-copy-button')?.dataset.copyDetail};
  })()`);
  if (adaptiveJoinDetails.actual!=='Hash Match' || adaptiveJoinDetails.estimated!=='Nested Loops' || adaptiveJoinDetails.actual===adaptiveJoinDetails.estimated || adaptiveJoinDetails.primaryCopy===undefined) failures.push(`Adaptive Join actual type details failed: ${JSON.stringify(adaptiveJoinDetails)}`);
  await toggleAdaptiveBranches();
  const hiddenHashJoin = await openAdaptivePlan(hashJoinPlan);
  const hiddenLoopsJoin = await openAdaptivePlan(loopsJoinPlan);
  assert.deepEqual(hiddenHashJoin, await openAdaptivePlan(adaptiveJoinPlan(['Hash Match'], 'Nested Loops')));
  assert.deepEqual(hiddenLoopsJoin, await openAdaptivePlan(adaptiveJoinPlan(['Nested Loops'], 'Hash Match')));
  assert.deepEqual(hiddenHashJoin.cards.map(([id]) => id), ['0', '1', '2', '3', '4']);
  assert.deepEqual(hiddenLoopsJoin.cards.map(([id]) => id), ['0', '1', '5', '6', '7']);
  assert.ok(parseInt(hiddenHashJoin.size[0]) < parseInt(shownHashJoin.size[0]));
  const estimatedAdaptiveJoin = await openAdaptivePlan(adaptiveJoinPlan([]));
  const mixedAdaptiveJoin = await openAdaptivePlan(adaptiveJoinPlan(['Hash Match', 'Nested Loops']));
  for (const [result, title] of [[estimatedAdaptiveJoin, 'Adaptive Join'], [mixedAdaptiveJoin, 'Adaptive Join (HMatch / NLoops)']]) {
    assert.equal(result.title, title);
    assert.equal(result.mutedEdges, 0);
    assert.deepEqual(result.mutedCards, []);
    assert.ok(['2', '5'].every(branch => result.cards.some(([id]) => id === branch)));
  }
  await evaluate(`document.getElementById('menuBtn').click();document.getElementById('pasteBox').value=${JSON.stringify(repeatedExecutionRows)};document.getElementById('parsePasteBtn').click()`);
  await retry(async () => {
    if (!await evaluate("document.getElementById('viewer').classList.contains('visible') && document.querySelectorAll('.node-card').length===3")) throw new Error('Rows-per-execution plan did not render');
  });
  const totalRows = await evaluate(`(() => {
    document.querySelector('[data-metric="rows"]').click();
    const card = id => document.querySelector('.node-card[data-node-id="'+id+'"]');
    const tree = id => document.querySelector('.tree-row[data-id="'+card(id).dataset.id+'"] .tree-value').textContent;
    const graph = id => card(id).querySelector('.node-stats .stat-value').textContent;
    const stats = key => Array.from(document.querySelectorAll('[data-row-stat="'+key+'"] .wait-scale'), bar => bar.title);
    card('1').click();
    const details = Object.fromEntries(Array.from(document.querySelectorAll('#drawerBody .kv'), row => [row.firstElementChild.textContent, row.lastElementChild.textContent]));
    return {tree:[tree('1'), tree('2')], graph:[graph('1'), graph('2')], details, processed:stats('processed'), read:stats('read'), output:stats('output'), alerts:document.querySelectorAll('[data-alert="rows"]').length};
  })()`);
  const expectedRows = ['39.55K / 39.55K','80.0 / 80.0'];
  if (JSON.stringify(totalRows.tree)!==JSON.stringify(expectedRows) || JSON.stringify(totalRows.graph)!==JSON.stringify(expectedRows) || totalRows.alerts ||
      totalRows.details['Estimated executions']!=='39553' || totalRows.details['Estimated rows per execution']!=='1' ||
      totalRows.details['Actual rows for all executions']!=='39553' || totalRows.details['Executions across threads']!=='39553' ||
      totalRows.processed.join()!=='Estimate: 39635,Actual: 39635' || totalRows.read.join()!=='Estimate: 39633,Actual: 39633' ||
      totalRows.output.join()!=='Estimate: 2,Actual: 2') failures.push(`All-execution row counts failed: ${JSON.stringify(totalRows)}`);
  await evaluate(`document.getElementById('menuBtn').click();document.getElementById('pasteBox').value=${JSON.stringify(waitStatsPlan)};document.getElementById('parsePasteBtn').click()`);
  await retry(async () => {
    const snapshot=await evaluate("(()=>{const visible=document.getElementById('viewer').classList.contains('visible'),time=document.querySelector('[data-metric=\"time\"]');if(visible&&!time.classList.contains('active'))time.click();return {visible,waits:document.querySelectorAll('.wait-row[data-wait-type]').length,toast:document.getElementById('toast').textContent}})()");
    if (!snapshot.visible || snapshot.waits!==6) throw new Error(`Wait-statistics plan did not render: ${JSON.stringify(snapshot)}`);
  });
  const waitStats = await evaluate(`(() => {
    const section=document.querySelector('.wait-tree'),rows=Array.from(section.querySelectorAll('[data-wait-type]'));
    const row=type=>section.querySelector('[data-wait-type="'+type+'"]');
    const widths=type=>Array.from(row(type).querySelectorAll('.wait-scale-fill')).map(fill=>parseFloat(fill.style.width));
    const tracks=Array.from(section.querySelectorAll('.wait-scale')).map(track=>getComputedStyle(track).backgroundColor);
    const names=rows.map(item=>item.dataset.waitType),tips=rows.map(item=>item.querySelector('.wait-stat-name').title),indents=rows.map(item=>parseFloat(getComputedStyle(item.querySelector('.wait-name')).paddingLeft));
    document.querySelector('[data-metric="cost"]').click();const hiddenOnCost=!document.querySelector('.wait-tree');document.querySelector('[data-metric="time"]').click();
    return {labels:Array.from(section.querySelectorAll('.wait-heading .wait-name')).map(item=>item.textContent),names,tips,indents,async:widths('ASYNC_NETWORK_IO'),page:widths('PAGEIOLATCH_SH'),scheduler:widths('SOS_SCHEDULER_YIELD'),tracks,hiddenOnCost,restored:Boolean(document.querySelector('.wait-tree'))};
  })()`);
  const knownWaits=['ASYNC_NETWORK_IO','PAGEIOLATCH_SH','RESERVED_MEMORY_ALLOCATION_EXT','SOS_SCHEDULER_YIELD','MEMORY_ALLOCATION_EXT'];
  if (waitStats.labels[0]!=='Stats' || waitStats.labels[1]!=='WaitStats' || !knownWaits.every(type=>waitStats.names.includes(type)) || !waitStats.names.includes('UNKNOWN_WAIT_TEST') || waitStats.tips.some(tip=>!tip) || new Set(waitStats.indents).size!==1 || Math.abs(waitStats.async[0]-100)>0.1 || Math.abs(waitStats.async[1]-12.5)>0.1 || Math.abs(waitStats.page[0]-50)>0.1 || Math.abs(waitStats.page[1]-50)>0.1 || Math.abs(waitStats.scheduler[0]-75)>0.1 || Math.abs(waitStats.scheduler[1]-100)>0.1 || waitStats.tracks.some(color=>color==='rgba(0, 0, 0, 0)') || !waitStats.hiddenOnCost || !waitStats.restored) failures.push(`Wait statistics tree or dual scales failed: ${JSON.stringify(waitStats)}`);
  await evaluate(`document.getElementById('menuBtn').click();document.getElementById('pasteBox').value=${JSON.stringify(memorySpillPlan)};document.getElementById('parsePasteBtn').click()`);
  await retry(async () => {
    if (!await evaluate("document.getElementById('viewer').classList.contains('visible') && document.querySelectorAll('.node-card').length===2")) throw new Error('Memory-spill plan did not render');
  });
  const memoryMetric = await evaluate(`(() => {
    const button=document.querySelector('[data-metric="memory"]');button.click();
    const row=nodeId=>{const card=document.querySelector('.node-card[data-node-id="'+nodeId+'"]'),item=document.querySelector('.tree-row[data-id="'+card.dataset.id+'"]'),width=series=>parseFloat(item.querySelector('[data-series="'+series+'"]').style.width);return {granted:width('granted'),used:width('used'),value:item.querySelector('.tree-value').textContent,title:item.querySelector('.tree-bar').title};};
    const info=key=>{const item=document.querySelector('[data-memory-info="'+key+'"]');return {value:item.querySelector('.tree-value').textContent,width:parseFloat(item.querySelector('[data-series="memory-info"]')?.style.width)||0}};
    const infoTree=document.querySelector('.memory-info-tree'),firstOperator=document.querySelector('.tree-row');
    const result={label:button.textContent,active:button.classList.contains('active'),root:row('0'),child:row('1'),legend:document.getElementById('metricNotice').textContent,infoTitle:infoTree.querySelector('.wait-heading .wait-name').textContent,infoCount:infoTree.querySelectorAll('[data-memory-info]').length,infoBeforeOperators:Boolean(infoTree.compareDocumentPosition(firstOperator)&Node.DOCUMENT_POSITION_FOLLOWING),grantedInfo:info('GrantedMemory'),usedInfo:info('MaxUsedMemory'),grantInMemory:Boolean(infoTree.querySelector('[data-memory-info="GrantWaitTime"]'))};
    document.querySelector('[data-metric="time"]').click();const grant=document.querySelector('[data-time-stat="GrantWaitTime"]');return {...result,grantInTime:Boolean(grant),grantValue:grant?.querySelector('.wait-scale-value').textContent,grantParent:grant?.previousElementSibling?.querySelector('.wait-name').textContent};
  })()`);
  if (memoryMetric.label!=='Memory' || !memoryMetric.active || Math.abs(memoryMetric.root.granted-100)>0.1 || Math.abs(memoryMetric.root.used-50)>0.1 || memoryMetric.root.value!=='100 / 25' || !memoryMetric.root.title.includes('2.00 MB') || !memoryMetric.root.title.includes('1.00 MB') || Math.abs(memoryMetric.child.granted-100)>0.1 || Math.abs(memoryMetric.child.used-25)>0.1 || memoryMetric.child.value!=='50 / 10' || !memoryMetric.legend.includes('Granted memory') || !memoryMetric.legend.includes('tempdb reads / writes') || memoryMetric.infoTitle!=='MemoryGrantInfo' || memoryMetric.infoCount!==4 || !memoryMetric.infoBeforeOperators || memoryMetric.grantedInfo.value!=='4.00 MB' || Math.abs(memoryMetric.grantedInfo.width-100)>0.1 || memoryMetric.usedInfo.value!=='2.00 MB' || Math.abs(memoryMetric.usedInfo.width-50)>0.1 || memoryMetric.grantInMemory || !memoryMetric.grantInTime || memoryMetric.grantValue!=='12 ms' || memoryMetric.grantParent!=='MemoryGrantInfo') failures.push(`Memory metric scale, grant wait placement, or tempdb counters failed: ${JSON.stringify(memoryMetric)}`);
  await evaluate(`document.getElementById('menuBtn').click();document.getElementById('pasteBox').value=${JSON.stringify(longSqlPlan)};document.getElementById('parsePasteBtn').click()`);
  await retry(async () => {
    if (!await evaluate("document.getElementById('viewer').classList.contains('visible')")) throw new Error('Long-SQL plan did not render');
  });
  const textViewers = await evaluate(`(async() => {
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.__copiedText=value}}});
    document.getElementById('queryBtn').click();
    const modal=document.getElementById('queryModal'),text=document.getElementById('queryText'),card=modal.querySelector('.modal-card'),rect=card.getBoundingClientRect();
    text.scrollTop=text.scrollHeight;text.scrollLeft=text.scrollWidth;
    document.getElementById('copyTextBtn').click();await new Promise(resolve=>setTimeout(resolve,0));
    const query={length:text.textContent.length,exact:text.textContent===${JSON.stringify(longSqlBatch)},hasTail:text.textContent.endsWith(${JSON.stringify(longSqlTail)}),tabs:document.querySelectorAll('.statement-tab').length,vertical:text.scrollHeight>text.clientHeight,horizontal:text.scrollWidth>text.clientWidth,atBottom:Math.abs(text.scrollHeight-text.clientHeight-text.scrollTop)<2,atRight:Math.abs(text.scrollWidth-text.clientWidth-text.scrollLeft)<2,insideViewport:rect.top>=0&&rect.bottom<=innerHeight,overflowX:getComputedStyle(text).overflowX,copied:window.__copiedText===text.textContent,title:document.getElementById('textModalTitle').textContent,copyLabel:document.getElementById('copyTextBtn').textContent};
    document.getElementById('rawPlanBtn').click();text.scrollLeft=text.scrollWidth;window.__copiedText='';document.getElementById('copyTextBtn').click();await new Promise(resolve=>setTimeout(resolve,0));
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw new Error('permission denied')}}});window.__fallbackCopied='';document.execCommand=command=>{window.__fallbackCopied=document.activeElement?.value||'';return command==='copy'};document.getElementById('copyTextBtn').click();await new Promise(resolve=>setTimeout(resolve,0));
    const raw={exact:text.textContent===${JSON.stringify(longSqlPlan)},horizontal:text.scrollWidth>text.clientWidth,scrolled:text.scrollLeft>0,copied:window.__copiedText===text.textContent,fallbackCopied:window.__fallbackCopied===text.textContent,title:document.getElementById('textModalTitle').textContent,button:document.getElementById('rawPlanBtn').textContent,adjacent:document.getElementById('queryBtn').nextElementSibling===document.getElementById('rawPlanBtn')};
    return {query,raw};
  })()`);
  const longQuery=textViewers.query,rawPlan=textViewers.raw;
  if (!longQuery.exact || longQuery.length!==longSqlBatch.length || !longQuery.hasTail || longQuery.tabs!==2 || !longQuery.vertical || !longQuery.horizontal || !longQuery.atBottom || !longQuery.atRight || !longQuery.insideViewport || !['auto','scroll'].includes(longQuery.overflowX) || !longQuery.copied || longQuery.title!=='Query text' || longQuery.copyLabel!=='Copy') failures.push(`Long SQL batch viewer failed: ${JSON.stringify(longQuery)}`);
  if (!rawPlan.exact || !rawPlan.horizontal || !rawPlan.scrolled || !rawPlan.copied || !rawPlan.fallbackCopied || rawPlan.title!=='Raw XML plan' || rawPlan.button!=='Show raw plan' || !rawPlan.adjacent) failures.push(`Raw plan viewer failed: ${JSON.stringify(rawPlan)}`);
  const utf16Bytes = Buffer.from('\uFEFF' + partialPlan, 'utf16le').toString('base64');
  await evaluate(`(() => {
    document.getElementById('closeQuery').click();
    document.getElementById('menuBtn').click();
    const bytes = Uint8Array.from(atob(${JSON.stringify(utf16Bytes)}), c => c.charCodeAt(0));
    const data = new DataTransfer();
    data.items.add(new File([bytes], 'partial.sqlplan'));
    const input = document.getElementById('fileInput');
    input.files = data.files;
    input.dispatchEvent(new Event('change'));
  })()`);
  await retry(async () => assert.equal(await evaluate("document.getElementById('planTitle').textContent"), 'partial'));
  const partial = await evaluate(`(() => {
    const card = id => document.querySelector('.node-card[data-node-id="'+id+'"]');
    card('0').click();
    const details = Object.fromEntries(Array.from(document.querySelectorAll('#drawerBody .kv'), row => [row.firstElementChild.textContent,row.lastElementChild.textContent]));
    const badge = card('0').querySelector('[data-alert="time"]')?.title;
    const skippedAlert = Boolean(card('1').querySelector('[data-alert="rows"]'));
    document.querySelector('[data-metric="rows"]').click();
    const processed = document.querySelector('[data-row-stat="processed"] .rows-actual .wait-scale-value').textContent;
    const rows = Array.from(document.querySelectorAll('.tree-row .tree-value'), el => el.title);
    const header = () => Array.from(document.querySelectorAll('.plan-stat'), el => el.textContent);
    const firstHeader = header();
    document.querySelector('.statement-tab[data-index="1"]').click();
    const lookup = document.querySelector('.tree-row .tree-value').title;
    document.getElementById('queryBtn').click();
    return {details, badge, skippedAlert, processed, rows, firstHeader, secondHeader:header(), lookup, sql:document.getElementById('queryText').textContent};
  })()`);
  assert.equal(partial.details['CPU time (ms)'], '100');
  assert.equal(partial.details['Reported elapsed (max thread) (ms)'], '80');
  assert.equal(partial.details['Logical reads'], '—');
  assert.equal(partial.details.Scans, '0');
  assert.equal(partial.badge, undefined);
  assert.equal(partial.skippedAlert, false);
  assert.equal(partial.processed, '—');
  assert.deepEqual(partial.rows, ['120 / 120', '99 / 0', '— / —']);
  assert.deepEqual(partial.firstHeader, ['Statement time: 300 ms','CPU: 150 ms']);
  assert.deepEqual(partial.secondHeader, ['Compilation: 3 ms']);
  assert.equal(partial.lookup, '7 / —');
  assert.match(partial.sql, /Проверка/);
  await retry(async () => assert.ok(await evaluate("Array.from(document.querySelectorAll('#homeHistoryList .history-name')).some(el => el.textContent === 'partial.sqlplan')")));
  const historyReorder = await evaluate(`(async()=>{
    document.getElementById('closeQuery').click();document.getElementById('menuBtn').click();await new Promise(resolve=>setTimeout(resolve,150));
    const list=document.getElementById('homeHistoryList'),items=Array.from(list.querySelectorAll('.history-item')),before=items.map(item=>item.dataset.id);
    if(items.length<3)return {before,after:[],reason:'too few items'};
    const source=items[0],target=items[2],rect=target.getBoundingClientRect(),transfer=new DataTransfer();
    source.dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true,dataTransfer:transfer}));
    target.dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:transfer,clientY:rect.bottom-1}));
    target.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:transfer,clientY:rect.bottom-1}));
    await new Promise(resolve=>setTimeout(resolve,250));
    const after=Array.from(list.querySelectorAll('.history-item')).map(item=>item.dataset.id);
    return {before,after,allDraggable:Array.from(list.querySelectorAll('.history-item')).every(item=>item.draggable&&item.title==='Drag to reorder'),drawerDraggable:document.querySelectorAll('#historyList .history-item[draggable="true"]').length,markers:list.querySelectorAll('.dragging,.drop-before,.drop-after').length};
  })()`);
  const expectedHistoryOrder=historyReorder.before.length>=3?[historyReorder.before[1],historyReorder.before[2],historyReorder.before[0],...historyReorder.before.slice(3)]:[];
  if (!expectedHistoryOrder.length || JSON.stringify(historyReorder.after)!==JSON.stringify(expectedHistoryOrder) || !historyReorder.allDraggable || historyReorder.drawerDraggable || historyReorder.markers) failures.push(`Home history drag reorder failed: ${JSON.stringify(historyReorder)}`);
  await evaluate('location.reload();true');
  const persistedHistoryOrder = await retry(async()=>{const value=await evaluate(`Array.from(document.querySelectorAll('#homeHistoryList .history-item')).map(item=>item.dataset.id)`);if(value.length!==expectedHistoryOrder.length)throw new Error('History has not reloaded');return value;},120);
  if (JSON.stringify(persistedHistoryOrder)!==JSON.stringify(expectedHistoryOrder)) failures.push(`History order was not persisted: ${JSON.stringify({expectedHistoryOrder,persistedHistoryOrder})}`);
  assert.equal(await evaluate("document.getElementById('showUnusedAdaptiveBranches').checked"), false);
  await send('Emulation.setDeviceMetricsOverride', {width:1440, height:900, deviceScaleFactor:1, mobile:false});
  const secondPlan = partialPlan.replace('<IndexScan/></RelOp>', '<IndexScan><RelOp NodeId="3" PhysicalOp="Filter"><Filter/></RelOp></IndexScan></RelOp>');
  await evaluate(`(() => {
    document.querySelector('#compareBtn').click();
    const source = document.querySelector('#sourceA');
    source.value = Array.from(source.options).find(option => option.text === 'partial.sqlplan').value;
    source.dispatchEvent(new Event('change'));
    const file = document.querySelector('.plan-source[data-side="1"] input');
    const data = new DataTransfer();
    data.items.add(new File(['<wrong/>'], 'invalid.sqlplan'));
    file.files = data.files;
    file.dispatchEvent(new Event('change'));
    document.querySelector('#startCompare').click();
  })()`);
  await retry(async () => assert.match(await evaluate("document.querySelector('.picker-error').textContent"), /Plan 2/));
  assert.ok(await evaluate("document.querySelector('#comparePicker').open && document.querySelector('#sourceA').value"));
  await evaluate(`(() => {
    const file = document.querySelector('.plan-source[data-side="1"] input');
    const data = new DataTransfer();
    data.items.add(new File([${JSON.stringify(secondPlan)}], 'comparison.sqlplan'));
    file.files = data.files;
    file.dispatchEvent(new Event('change'));
    document.querySelector('#startCompare').click();
  })()`);
  await retry(async () => assert.equal(await evaluate("document.querySelectorAll('.compare-canvas .graph').length"), 2));
  const comparisonSnapshot = () => evaluate(`Array.from(document.querySelectorAll('.compare-canvas .graph'), graph => ({
    front:graph.style.zIndex === '1', scale:new DOMMatrix(getComputedStyle(graph).transform).a,
    cards:Object.fromEntries(Array.from(graph.querySelectorAll('.node-card'), card => {
      const {x,y,width} = card.getBoundingClientRect();
      return [card.dataset.nodeId, {x,y,width}];
    })),
    edges:Array.from(graph.querySelectorAll('.edge'), path => path.getAttribute('d'))
  }))`);
  const start = await comparisonSnapshot();
  assert.deepEqual(start.map(layer => layer.front), [true,false]);
  assert.equal(await evaluate("document.querySelector('#foreground').value"), 'auto');
  assert.equal(start[1].cards[0].x - start[0].cards[0].x, 55);
  assert.equal(start[1].cards[0].y - start[0].cards[0].y, 26.5);
  async function dragPointer(x, y, dx, dy, modifiers = 0) {
    await send('Input.dispatchMouseEvent', {type:'mousePressed',x,y,button:'left',buttons:1,clickCount:1,modifiers});
    await send('Input.dispatchMouseEvent', {type:'mouseMoved',x:x+dx,y:y+dy,button:'left',buttons:1,modifiers});
    await send('Input.dispatchMouseEvent', {type:'mouseReleased',x:x+dx,y:y+dy,button:'left',buttons:0,clickCount:1,modifiers});
  }
  const mouseDrag = (card, dx, dy, modifiers = 0) => dragPointer(card.x + 12, card.y + 12, dx, dy, modifiers);
  const pin = value => evaluate(`document.querySelector('#foreground').value=${JSON.stringify(value)};document.querySelector('#foreground').dispatchEvent(new Event('change'))`);
  await pin('1');
  await mouseDrag(start[1].cards[1], 48, -22, 2);
  const moved = await comparisonSnapshot();
  assert.deepEqual(moved[0].cards, start[0].cards);
  for (const id of [1,3]) {
    assert.equal(moved[1].cards[id].x - start[1].cards[id].x, 48);
    assert.equal(moved[1].cards[id].y - start[1].cards[id].y, -22);
  }
  for (const id of [0,2]) assert.deepEqual(moved[1].cards[id], start[1].cards[id]);
  assert.notDeepEqual(moved[1].edges, start[1].edges);
  await evaluate(`const tabs = document.querySelectorAll('.compare-rail[data-side="1"] .statement-tab');
    tabs[1].click(); document.querySelector('.compare-rail[data-side="1"] .statement-tab').click();`);
  assert.deepEqual((await comparisonSnapshot())[1], moved[1]);
  await pin('0');
  await mouseDrag(start[0].cards[0], -36, 44);
  const panned = await comparisonSnapshot();
  assert.deepEqual(panned[1].cards, moved[1].cards);
  for (const id of [0,1,2]) {
    assert.equal(panned[0].cards[id].x - start[0].cards[id].x, -36);
    assert.equal(panned[0].cards[id].y - start[0].cards[id].y, 44);
  }
  await evaluate(`document.querySelector('.compare-canvas').dispatchEvent(new WheelEvent('wheel',{ctrlKey:true,deltaY:-150,clientX:700,clientY:300,cancelable:true}))`);
  const zoomed = await comparisonSnapshot();
  assert.ok(zoomed[0].scale > 1);
  assert.equal(zoomed[0].scale, zoomed[1].scale);
  await evaluate("document.querySelector('#compareReset').click()");
  const reset = await comparisonSnapshot();
  assert.deepEqual(reset, start);
  const background = await evaluate(`(() => {
    const {right,bottom} = document.querySelector('.compare-canvas').getBoundingClientRect();
    return {x:right-55,y:bottom-95};
  })()`);
  await mouseDrag(background, -28, 45, 2);
  const cameraPan = await comparisonSnapshot();
  for (const [index, layer] of cameraPan.entries()) {
    assert.equal(layer.front, start[index].front);
    for (const [id, card] of Object.entries(layer.cards)) {
      assert.equal(card.x - start[index].cards[id].x, -28);
      assert.equal(card.y - start[index].cards[id].y, 45);
    }
  }
  await mouseDrag(background, 28, -45);
  assert.deepEqual(await comparisonSnapshot(), start);
  await evaluate(`document.querySelector('.compare-canvas .node-card').dispatchEvent(new WheelEvent('wheel',{deltaY:-25,bubbles:true,cancelable:true}))`);
  assert.deepEqual((await comparisonSnapshot()).map((layer, index) => layer.cards[0].y - start[index].cards[0].y), [25,25]);
  await evaluate("document.querySelector('#compareReset').click()");

  await mouseDrag(background, -640, 0);
  const originalLimit = await comparisonSnapshot();
  await mouseDrag(background, -640, 0);
  assert.deepEqual(await comparisonSnapshot(), originalLimit);
  await pin('1');
  await mouseDrag(originalLimit[1].cards[0], 450, 0);
  const separated = await comparisonSnapshot();
  assert.deepEqual(separated[0].cards, originalLimit[0].cards);
  assert.equal(separated[1].cards[0].x - originalLimit[1].cards[0].x, 450);
  await mouseDrag(background, -640, 0);
  const expandedLimit = await comparisonSnapshot();
  assert.ok(expandedLimit[0].cards[0].x < originalLimit[0].cards[0].x - 250);
  assert.equal(expandedLimit[1].cards[0].x - expandedLimit[0].cards[0].x, 505);
  await mouseDrag(expandedLimit[1].cards[0], -450, 0);
  const returned = await comparisonSnapshot();
  await mouseDrag(background, -640, 0);
  assert.deepEqual(await comparisonSnapshot(), returned);
  await mouseDrag({x:background.x-640,y:background.y}, 640, 0);
  await mouseDrag(background, -640, 0);
  assert.deepEqual((await comparisonSnapshot()).map(layer => layer.cards), originalLimit.map(layer => layer.cards));
  await evaluate("document.querySelector('#compareReset').click()");
  await pin('auto');
  await evaluate(`document.querySelector('.compare-canvas [data-side="0"] [data-node-id="1"]').click();
    document.querySelector('.compare-canvas [data-side="1"] [data-node-id="3"]').click();`);
  assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('.compare-field .details-drawer.open [data-role="drawerTitle"]'), el => el.textContent)`), ['Index Seek','Filter']);
  assert.deepEqual((await comparisonSnapshot()).map(layer => layer.front), [false,true]);
  await evaluate("document.querySelector('.compare-rail[data-side=\"1\"] [data-index=\"1\"]').click()");
  assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.compare-field .details-drawer.open'), el => el.dataset.side)"), ['0']);
  assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.compare-rail .statement-tab.active'), el => el.dataset.index)"), ['0','1']);
  await pin('0');
  await evaluate("document.querySelector('.compare-canvas [data-side=\"1\"] [data-node-id=\"0\"]').click()");
  assert.deepEqual((await comparisonSnapshot()).map(layer => layer.front), [true,false]);
  await pin('auto');
  assert.deepEqual((await comparisonSnapshot()).map(layer => layer.front), [false,true]);
  const railWidths = () => evaluate("Array.from(document.querySelectorAll('.compare-rail'), rail => rail.getBoundingClientRect().width)");
  const dragRail = async (side, delta) => {
    const handle = await evaluate(`(() => {
      const handle = document.querySelector('.compare-rail[data-side="${side}"] .rail-resizer');
      const {x,y,width,height} = handle.getBoundingClientRect();
      const px = x + width / 2, py = y + height / 2;
      return {x:px,y:py,cursor:getComputedStyle(document.elementFromPoint(px,py)).cursor,label:handle.getAttribute('aria-label')};
    })()`);
    assert.equal(handle.cursor, 'col-resize');
    assert.equal(handle.label, `Resize plan ${side + 1} tree`);
    await dragPointer(handle.x, handle.y, delta, 0);
    assert.equal(await evaluate("document.querySelectorAll('.rail-resizer.dragging').length"), 0);
  };
  const initialRailWidths = await railWidths();
  const graphPositions = await comparisonSnapshot();
  await dragRail(0, 84);
  assert.deepEqual(await railWidths(), [initialRailWidths[0] + 84, initialRailWidths[1]]);
  await dragRail(1, -60);
  const resizedRailWidths = [initialRailWidths[0] + 84, initialRailWidths[1] + 60];
  assert.deepEqual(await railWidths(), resizedRailWidths);
  const drawersAlign = () => evaluate(`(() => {
    const field = document.querySelector('.compare-field').getBoundingClientRect();
    const drawers = Array.from(document.querySelectorAll('.compare-field .details-drawer.open'), drawer => drawer.getBoundingClientRect());
    return drawers.length === 2 && drawers[0].left === field.left && drawers[1].right === field.right && drawers[0].right < drawers[1].left;
  })()`);
  await retry(async () => {
    assert.ok(await drawersAlign());
    const resizedGraphs = await comparisonSnapshot();
    assert.deepEqual(resizedGraphs.map((layer, index) => layer.cards[0].x - graphPositions[index].cards[0].x), [12,12]);
  });
  const drawerTransitions = await evaluate(`(async () => {
    const results = [];
    for (const drawer of document.querySelectorAll('.compare-field .details-drawer')) {
      const field = drawer.parentElement.getBoundingClientRect();
      const side = Number(drawer.dataset.side);
      const waitForSlide = async () => {
        const animations = drawer.getAnimations();
        await Promise.all(animations.map(animation => animation.finished));
        return animations.some(animation => animation.transitionProperty === 'transform');
      };
      drawer.querySelector('[data-role="closeDetails"]').click();
      const closing = await waitForSlide();
      const closed = drawer.getBoundingClientRect();
      const hidden = getComputedStyle(drawer).visibility === 'hidden';
      const rail = document.querySelector('.compare-rail[data-side="'+side+'"]');
      rail.querySelector('.tree-row.selected')?.click();
      rail.querySelector('.tree-row').click();
      const opening = await waitForSlide();
      results.push({closing, opening, hidden, outward:side ? closed.left >= field.right : closed.right <= field.left});
    }
    return results;
  })()`);
  assert.deepEqual(drawerTransitions, Array.from({length:2}, () => ({closing:true, opening:true, hidden:true, outward:true})));
  assert.ok(await drawersAlign());
  await evaluate(`(() => { const button = document.querySelector('.rail-toggle[data-side="0"]'); button.click(); button.click(); })()`);
  assert.deepEqual(await railWidths(), resizedRailWidths);
  const constrainedWidths = await evaluate(`Array.from(document.querySelectorAll('.rail-resizer'), handle => {
    handle.dispatchEvent(new KeyboardEvent('keydown', {key:'End', cancelable:true}));
    return [Number(handle.getAttribute('aria-valuenow')), Number(handle.getAttribute('aria-valuemax'))];
  })`);
  assert.ok(constrainedWidths.every(([width, max]) => width === max));
  assert.ok(await evaluate("document.querySelector('.compare-canvas').clientWidth >= 220"));
  await send('Emulation.setDeviceMetricsOverride', {width:390, height:800, deviceScaleFactor:1, mobile:false});
  await retry(async () => assert.equal(await evaluate("document.querySelectorAll('.compare-rail.hidden').length"), 2));
  await evaluate("document.querySelector('.rail-toggle[data-side=\"1\"]').click()");
  const narrowWidth = (await railWidths())[1];
  await dragRail(1, 36);
  assert.equal((await railWidths())[1], narrowWidth - 36);
  await evaluate("document.querySelector('.rail-toggle[data-side=\"0\"]').click(); document.querySelector('.compare-rail[data-side=\"0\"] .tree-row:not(.selected)').click()");
  assert.ok(await evaluate("document.querySelectorAll('.compare-rail.hidden').length === 2 && document.querySelector('.compare-field .details-drawer[data-side=\"0\"]').classList.contains('open')"));
  await send('Emulation.clearDeviceMetricsOverride');
  await evaluate("document.querySelector('#menuBtn').click(); document.querySelector('#homeHistoryList .history-item').click()");
  await retry(async () => assert.equal(await evaluate("document.querySelector('#viewer').classList.contains('visible') && !document.querySelector('.compare-canvas .graph')"), true));
  const openComparisonForXml = async (xmlPlans, fixtureName) => {
    await evaluate(`(() => {
      document.getElementById('menuBtn').click();
      document.getElementById('compareBtn').click();
      const plans = ${JSON.stringify(xmlPlans)};
      document.querySelectorAll('.plan-source input').forEach((input, side) => {
        const data = new DataTransfer();
        data.items.add(new File([plans[side]], ${JSON.stringify(fixtureName)} + '-' + side + '.sqlplan'));
        input.files = data.files;
        input.dispatchEvent(new Event('change'));
      });
      document.getElementById('startCompare').click();
    })()`);
    await retry(async () => assert.equal(await evaluate("document.querySelectorAll('.compare-canvas .graph').length"), 2));
  };
  const compareAdaptiveJoins = async () => {
    await openComparisonForXml([hashJoinPlan, loopsJoinPlan], 'adaptive');
    return evaluate(`Array.from(document.querySelectorAll('.compare-canvas .graph'), ${adaptiveSnapshot})`);
  };
  assert.deepEqual(await compareAdaptiveJoins(), [hiddenHashJoin, hiddenLoopsJoin]);
  await toggleAdaptiveBranches();
  const [comparedHashJoin, comparedLoopsJoin] = await compareAdaptiveJoins();
  assert.deepEqual(comparedHashJoin, shownHashJoin);
  assert.equal(comparedLoopsJoin.title, 'Adaptive Join (NLoops)');
  assert.equal(comparedLoopsJoin.cards.length, 8);
  assert.deepEqual(comparedLoopsJoin.mutedCards, ['2', '3', '4']);
  assert.equal(comparedLoopsJoin.mutedEdges, 3);
  await openComparisonForXml([knownSubtreePlan, unknownSubtreePlan], 'subtree-time');
  assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('.compare-rail .tree'), ${firstTreeTime.toString()})`), singleTreeTimes.slice(2));
  const savedPair = ['comparison.sqlplan', 'partial.sqlplan'];
  const savedPlanNames = () => evaluate("Array.from(document.querySelectorAll('#homeHistoryList .history-name'), name => name.textContent)");
  const returnHomeWithSavedPair = async () => {
    await evaluate("document.getElementById('menuBtn').click()");
    await retry(async () => {
      const names = await savedPlanNames();
      assert.ok(savedPair.every(name => names.includes(name)));
    });
  };
  await returnHomeWithSavedPair();
  assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.home-history-actions .btn'), btn => btn.textContent)"), ['Compare', 'Clear']);
  const toggleSavedCompare = () => evaluate("document.getElementById('homeCompareBtn').click()");
  const clickSaved = name => evaluate(`
    Array.from(document.querySelectorAll('#homeHistoryList .history-plan')).find(button => button.querySelector('.history-name').textContent === ${JSON.stringify(name)}).click()
  `);
  const savedCompareState = () => evaluate(`(() => {
    const button = document.getElementById('homeCompareBtn');
    return {
      pressed:button.getAttribute('aria-pressed') === 'true',
      latched:button.classList.contains('latched'),
      selected:Array.from(document.querySelectorAll('#homeHistoryList .compare-selected .history-name'), name => name.textContent)
    };
  })()`);
  const assertSavedState = async (pressed, latched, selected = []) => assert.deepEqual(await savedCompareState(), {pressed,latched,selected});
  const ctrl = down => send('Input.dispatchKeyEvent', {
    type:down ? 'rawKeyDown' : 'keyUp', key:'Control', code:'ControlLeft', windowsVirtualKeyCode:17, modifiers:down ? 2 : 0
  });
  const comparedSavedNames = () => evaluate("Array.from(document.querySelectorAll('.compare-rail [data-role=planTitle]'), title => title.textContent)");

  await assertSavedState(false, false);
  await toggleSavedCompare();
  await clickSaved(savedPair[0]);
  await assertSavedState(true, true, savedPair.slice(0, 1));
  await clickSaved(savedPair[0]);
  await assertSavedState(true, true);
  await clickSaved(savedPair[0]);
  await toggleSavedCompare();
  await assertSavedState(false, false, savedPair.slice(0, 1));
  await clickSaved(savedPair[0]);
  assert.ok(await evaluate("document.getElementById('viewer').classList.contains('visible') && document.getElementById('comparison').classList.contains('hidden')"));
  await returnHomeWithSavedPair();
  await assertSavedState(false, false, savedPair.slice(0, 1));
  await toggleSavedCompare();
  await ctrl(true);
  await ctrl(false);
  await assertSavedState(true, true, savedPair.slice(0, 1));
  await clickSaved(savedPair[1]);
  assert.deepEqual(await comparedSavedNames(), ['comparison', 'partial']);

  await returnHomeWithSavedPair();
  await assertSavedState(false, false);
  await ctrl(true);
  await assertSavedState(true, false);
  await clickSaved(savedPair[0]);
  await ctrl(false);
  await assertSavedState(false, false, savedPair.slice(0, 1));
  await ctrl(true);
  await clickSaved(savedPair[1]);
  await ctrl(false);
  assert.deepEqual(await comparedSavedNames(), ['comparison', 'partial']);

  const pressEscape = async () => {
    const key = {key:'Escape', code:'Escape', windowsVirtualKeyCode:27};
    await send('Input.dispatchKeyEvent', {...key, type:'rawKeyDown'});
    await send('Input.dispatchKeyEvent', {...key, type:'keyUp'});
  };
  const homeIsVisible = () => evaluate(`
    !document.getElementById('homeSidebar').classList.contains('hidden') &&
    !document.getElementById('emptyState').classList.contains('hidden') &&
    !document.getElementById('viewer').classList.contains('visible') &&
    document.getElementById('comparison').classList.contains('hidden')
  `);
  await evaluate("document.querySelector('.compare-canvas .node-card').click()");
  assert.ok(await evaluate("document.querySelector('.compare-field .details-drawer.open') !== null"));
  await pressEscape();
  assert.ok(await homeIsVisible());
  await clickSaved(savedPair[0]);
  await evaluate("document.getElementById('rawPlanBtn').click()");
  await pressEscape();
  assert.ok(await evaluate("document.getElementById('viewer').classList.contains('visible') && !document.getElementById('queryModal').classList.contains('open')"));
  await evaluate("document.querySelector('#graph .node-card').click()");
  assert.ok(await evaluate("document.getElementById('detailsDrawer').classList.contains('open')"));
  await pressEscape();
  assert.ok(await homeIsVisible());

  const shortcutsVisible = () => evaluate("getComputedStyle(document.getElementById('shortcutsPopup')).visibility === 'visible'");
  const shortcutsButton = await evaluate(`(() => {
    const control = document.getElementById('shortcutsBtn');
    const {x,y,width,height} = control.getBoundingClientRect();
    return {x:x+width/2,y:y+height/2,label:control.getAttribute('aria-label')};
  })()`);
  assert.equal(shortcutsButton.label, 'Keyboard shortcuts');
  assert.equal(await shortcutsVisible(), false);
  await send('Input.dispatchMouseEvent', {type:'mouseMoved',x:shortcutsButton.x,y:shortcutsButton.y});
  await retry(async () => assert.equal(await shortcutsVisible(), true));
  const shortcutHeadings = () => evaluate("Array.from(document.querySelectorAll('#shortcutsPopup h3'), heading => [heading.textContent, getComputedStyle(heading).textAlign])");
  assert.deepEqual(await shortcutHeadings(), [['Main menu','center'], ['Plan viewer','center']]);
  await pressEscape();
  await retry(async () => assert.equal(await shortcutsVisible(), false));
  await send('Input.dispatchMouseEvent', {type:'mouseMoved',x:2,y:2});
  await evaluate("document.getElementById('shortcutsBtn').click()");
  assert.equal(await shortcutsVisible(), true);
  assert.ok(await homeIsVisible());
  const changeLanguage = locale => evaluate(`(() => {
    const select = document.getElementById('languageSelect');
    select.value = ${JSON.stringify(locale)};
    select.dispatchEvent(new Event('change'));
  })()`);
  await changeLanguage('ru');
  assert.deepEqual(await shortcutHeadings(), [['Основное меню','center'], ['Режим просмотра','center']]);
  await changeLanguage('en');
  await pressEscape();
  await retry(async () => assert.equal(await shortcutsVisible(), false));

  await send('Page.enable');
  const clearSavedPlans = async accept => {
    const opening = new Promise(resolve => {
      function onDialog(event) {
        const message = JSON.parse(event.data);
        if (message.method !== 'Page.javascriptDialogOpening') return;
        socket.removeEventListener('message', onDialog);
        resolve(message.params);
      }
      socket.addEventListener('message', onDialog);
    });
    const click = evaluate("document.getElementById('homeClearHistoryBtn').click()");
    const dialog = await Promise.race([opening, click.then(() => { throw new Error('Clear did not prompt for confirmation'); })]);
    await send('Page.handleJavaScriptDialog', {accept});
    await click;
    assert.equal(dialog.type, 'confirm');
    assert.match(dialog.message, /Delete every saved plan\?/);
  };
  const beforeClear = await savedPlanNames();
  await clearSavedPlans(false);
  assert.deepEqual(await savedPlanNames(), beforeClear);
  await clearSavedPlans(true);
  await retry(async () => assert.deepEqual(await savedPlanNames(), []));
  if (plans.length > 10 && (!timeAlerts || !rowAlerts || maxIndent <= 105)) failures.push(`PEV2 alerts or deep indentation missing: ${JSON.stringify({timeAlerts,rowAlerts,maxIndent})}`);
  socket.close();
  if (browserErrors.length) failures.push(...browserErrors.map(x => `Browser exception: ${x}`));
  if (failures.length) {
    console.error(failures.join('\n'));
    process.exitCode = 1;
  } else {
    console.log(`OK: synthetic regressions passed; ${plans.length} captured plans, ${verifiedOperators} operators checked against XML in Chromium`);
  }
} finally {
  browser.kill();
  await delay(200);
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}

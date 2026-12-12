import type { CatalogItem, Flow, Zone, DwellEdge, DwellNode, EdgeData, NodeData, Presence } from '../types'
import { handlesFor } from './layout'
import { arrange } from './arrange'

/** Seconds, in the minutes every time is kept in. */
const s = (seconds: number) => seconds / 60

const item = (
  id: string,
  kind: CatalogItem['kind'],
  label: string,
  tool: string,
  icon: CatalogItem['icon'],
  current: number,
  future: number,
  presence: Presence = 'both',
  extra: Pick<CatalogItem, 'brand' | 'category' | 'lever'> = {},
): CatalogItem => ({ id, kind, label, tool, icon, current, future, presence, category: 'Incident', ...extra })

const mon = (id: string, label: string, tool: string, icon: CatalogItem['icon'], brand?: CatalogItem['brand']): CatalogItem =>
  item(id, 'input', label, tool, icon, 0, 0, 'both', { brand, category: 'Monitoring' })
const ci = (
  id: string,
  kind: CatalogItem['kind'],
  label: string,
  tool: string,
  icon: CatalogItem['icon'],
  current: number,
  future: number,
  brand?: CatalogItem['brand'],
  presence: Presence = 'both',
): CatalogItem => item(id, kind, label, tool, icon, current, future, presence, { brand, category: 'CI/CD' })

/** A PagerDuty capability: its function's icon on a PagerDuty tile, added by the platform in Future. */
const pd = (
  id: string,
  kind: CatalogItem['kind'],
  label: string,
  tool: string,
  icon: CatalogItem['icon'],
  future: number,
  lever: CatalogItem['lever'],
  current = 0,
  presence: Presence = 'future-only',
): CatalogItem => item(id, kind, label, tool, icon, current, future, presence, { brand: 'pagerduty', category: 'PagerDuty', lever })

/**
 * Default figures for incident handling: hands-on effort per run, in minutes. Only work someone does, or work
 * PagerDuty changes, has a time: signals (detection), decisions (branch points), waits (elapsed) and pipeline
 * machine time are 0. Every number can be changed in File > Step timings, which the MCP server reads too.
 * TIMING_BASIS says what each one assumes.
 */
export const SEED_CATALOGUE: CatalogItem[] = [
  item('in-alert', 'input', 'Monitoring alert', 'Datadog, AppDynamics, Splunk', 'bell', 0, 0),
  item('in-contact', 'input', 'Customer contact', 'Genesys, customer portal', 'headset', 8, 8),
  item('in-network', 'input', 'Network event', 'Cisco, PRTG, ThousandEyes', 'network', 0, 0),

  item('st-triage', 'step', 'Triage alert', 'On-call engineer', 'magnifier', 15, 5),
  item('st-gather', 'step', 'Gather context across tools', 'Consoles, logs, dashboards', 'stack', 20, 2),
  item('st-fix', 'step', 'Carry out fix', 'Runbook', 'wrench', 20, 15),
  item('st-log', 'step', 'Log resolution notes', 'ServiceNow', 'notepad', 10, 1),
  item('st-post', 'step', 'Post to MS Teams', 'MS Teams', 'chat', 3, s(5)),
  item('st-approval', 'step', 'On-call rota approval', 'Change approval', 'handshake', 20, 1),
  item('st-chg', 'step', 'Raise change ticket', 'ServiceNow CHG', 'ticket', 15, s(5)),
  item('st-channel', 'step', 'Open collaboration channel', 'MS Teams', 'users', 5, s(10)),
  item('st-status', 'step', 'Update status page', 'Status page', 'broadcast', 10, s(30)),
  item('st-notify', 'step', 'Notify stakeholders', 'SMS, email', 'envelope', 10, s(5)),
  item('st-repair', 'step', 'Triage and repair', 'Resolver group', 'gear', 45, 35),

  item('de-quick', 'decision', 'Quick fix?', 'On-call engineer', 'question', 0, 0),
  item('de-severity', 'decision', 'Impact and severity?', 'On-call engineer', 'gauge', 0, 0),
  item('de-hours', 'decision', 'Out of hours?', 'Rota', 'clock', 0, 0),
  item('de-change', 'decision', 'Change approval needed?', 'Change manager', 'split', 0, 0),

  // Handoffs, waits, records, systems and whole processes of their own
  item('ho-escalate', 'handoff', 'Escalate to next tier', 'Escalation policy', 'escalate', 12, s(5)),
  item('ho-vendor', 'handoff', 'Hand off to vendor', 'Vendor support', 'handover', 20, 2),
  item('ho-shift', 'handoff', 'Shift handover', 'Follow the sun', 'users', 15, 5),
  item('wa-vendor', 'wait', 'Wait for vendor response', 'Vendor support', 'hourglass', 0, 0),
  item('wa-window', 'wait', 'Wait for change window', 'Change calendar', 'calendar', 0, 0),
  item('wa-approval', 'wait', 'Wait for approver', 'Change manager', 'hourglass', 0, 0),
  item('do-ticket', 'document', 'Update incident ticket', 'ServiceNow', 'ticket', 8, s(2)),
  item('do-postmortem', 'document', 'Write postmortem', 'Confluence', 'book', 180, 45),
  item('do-report', 'document', 'Compliance report', 'Audit log', 'file', 30, 2),
  item('sy-cmdb', 'system', 'Look up CMDB', 'ServiceNow CMDB', 'database', 5, s(5)),
  item('sy-catalogue', 'system', 'Check service catalogue', 'Service directory', 'cube', 3, s(5)),
  item('sy-logs', 'system', 'Query log store', 'Log platform', 'database', 12, 1),
  item('sp-major', 'subprocess', 'Major incident process', 'MIM team', 'siren', 90, 45),
  item('sp-change', 'subprocess', 'Change management process', 'CAB', 'checklist', 60, 20),
  item('sp-problem', 'subprocess', 'Problem management', 'Problem manager', 'bug', 45, 30),

  // PagerDuty capabilities, by what each one does
  pd('au-signal', 'automation', 'Signal Intelligence grouping', 'Signal Intelligence', 'faders', s(1), 'ai'),
  pd('pd-orchestration', 'automation', 'Event Orchestration', 'Route, enrich and suppress', 'flow', s(1), 'automation'),
  pd('pd-aiops', 'automation', 'AIOps noise reduction', 'Alert grouping and suppression', 'funnel', s(1), 'ai'),
  pd('pd-oncall', 'automation', 'Page the right on-call', 'Schedules and escalation policies', 'pager', s(5), 'automation'),
  pd('pd-workflow', 'automation', 'Incident Workflow', 'Channels, roles, tasks', 'flow', s(10), 'automation'),
  pd('au-paige', 'automation', 'Paige SRE Agent query', 'Paige, MCP and API', 'robot', s(20), 'ai'),
  pd('pd-runbook', 'automation', 'Runbook Automation', 'Diagnostics and remediation', 'play', 2, 'automation'),
  pd('pd-rollback', 'automation', 'Automated rollback', 'Runbook Automation', 'rollback', 1, 'automation'),
  pd('pd-ticket', 'automation', 'Ticket or change raised via API', 'ServiceNow, Jira integration', 'ticket', s(2), 'automation'),
  pd('pd-api', 'automation', 'Workflow API action', 'Webhooks and HTTP actions', 'lightning', s(2), 'automation'),
  pd('pd-advance', 'automation', 'PagerDuty Advance summary', 'Generative AI', 'sparkle', s(10), 'ai'),
  pd('au-notify', 'automation', 'Automated stakeholder update', 'Status page, email', 'megaphone', s(5), 'automation'),
  pd('pd-status', 'automation', 'Status Page update', 'PagerDuty Status Pages', 'broadcast', s(5), 'automation'),
  pd('au-scribe', 'automation', 'Scribe writes the notes', 'Scribe', 'notepad', s(30), 'ai'),
  pd('pd-postmortem', 'document', 'Postmortem draft', 'PagerDuty Advance', 'clipboard', 1, 'ai'),
  pd('pd-insights', 'output', 'Insights and analytics', 'PagerDuty Analytics', 'chart', 0, undefined),

  // Monitoring tools: each one is a source of alerts
  mon('mo-datadog', 'Datadog monitor alert', 'Datadog', 'pulse', 'datadog'),
  mon('mo-splunk', 'Splunk alert', 'Splunk', 'chart', 'splunk'),
  mon('mo-dynatrace', 'Dynatrace problem', 'Dynatrace', 'pulse', 'dynatrace'),
  mon('mo-newrelic', 'New Relic alert', 'New Relic', 'chart', 'newrelic'),
  mon('mo-grafana', 'Grafana alert', 'Grafana', 'chart', 'grafana'),
  mon('mo-prom', 'Alertmanager alert', 'Prometheus', 'bell', 'prometheus'),
  mon('mo-elastic', 'Elastic alert', 'Elastic', 'magnifier', 'elastic'),
  mon('mo-sentry', 'Sentry issue', 'Sentry', 'bug', 'sentry'),
  mon('mo-appd', 'AppDynamics health rule', 'AppDynamics', 'gauge'),
  mon('mo-cw', 'CloudWatch alarm', 'Amazon CloudWatch', 'cloud'),
  mon('mo-te', 'ThousandEyes alert', 'ThousandEyes', 'network'),
  mon('mo-prtg', 'PRTG sensor down', 'PRTG', 'network'),
  mon('mo-otel', 'OpenTelemetry signal', 'OpenTelemetry', 'pulse', 'opentelemetry'),

  // CI/CD pipelines
  ci('ci-gha', 'input', 'GitHub Actions run fails', 'GitHub Actions', 'branch', 0, 0, 'githubactions'),
  ci('ci-gl', 'input', 'GitLab pipeline fails', 'GitLab CI', 'branch', 0, 0, 'gitlab'),
  ci('ci-jenkins', 'input', 'Jenkins build fails', 'Jenkins', 'hammer', 0, 0, 'jenkins'),
  ci('ci-circle', 'input', 'CircleCI job fails', 'CircleCI', 'branch', 0, 0, 'circleci'),
  ci('ci-commit', 'input', 'Commit merged', 'GitHub', 'merge', 0, 0, 'github'),
  ci('ci-build', 'step', 'Build image', 'Docker', 'package', 0, 0, 'docker'),
  ci('ci-test', 'step', 'Run test suite', 'CI runner', 'flask', 0, 0),
  ci('ci-scan', 'step', 'Security scan', 'Snyk', 'shield', 0, 0, 'snyk'),
  ci('ci-plan', 'step', 'Plan infrastructure', 'Terraform', 'cube', 0, 0, 'terraform'),
  ci('ci-deploy', 'step', 'Deploy to cluster', 'Kubernetes', 'rocket', 0, 0, 'kubernetes'),
  ci('ci-gitops', 'step', 'Sync with Argo CD', 'Argo CD', 'merge', 0, 0, 'argo'),
  ci('ci-helm', 'step', 'Helm release', 'Helm', 'package', 0, 0, 'helm'),
  ci('ci-gate', 'step', 'Release approval gate', 'Change manager', 'handshake', 30, 1),
  ci('ci-rollback', 'step', 'Roll back release', 'Argo CD', 'rollback', 20, s(10), 'argo'),
  ci('ci-testok', 'decision', 'Tests pass?', 'CI runner', 'question', 0, 0),
  ci('ci-canary', 'decision', 'Canary healthy?', 'Datadog', 'gauge', 6, 1, 'datadog'),
  ci('ci-live', 'output', 'Released to production', '', 'rocket', 0, 0),

  item('ou-resolved', 'output', 'Incident resolved', '', 'check', 0, 0),
  item('ou-informed', 'output', 'Stakeholders informed', '', 'flag', 0, 0),
]

const byId = (id: string) => {
  const found = SEED_CATALOGUE.find((c) => c.id === id)
  if (!found) throw new Error(`Unknown catalogue item ${id}`)
  return found
}

type NodeSpec = [id: string, catalogueId: string, share: number, note?: string, overrides?: Partial<NodeData>]

const LEVERS: Record<string, NodeData['lever']> = {
  signal: 'ai',
  triage: 'ai',
  gather: 'ai',
  paige: 'ai',
  log: 'ai',
  quick: 'ai',
  severity: 'ai',
  post: 'automation',
  approval: 'automation',
  chg: 'automation',
  channel: 'automation',
  status: 'automation',
  notify: 'automation',
}

const NODE_SPECS: NodeSpec[] = [
  ['alert', 'in-alert', 70, 'Raised by the monitors behind the MCP and API layer.'],
  ['contact', 'in-contact', 30],
  ['signal', 'au-signal', 100, 'Groups related alerts so one incident is one page.'],
  ['triage', 'st-triage', 100, 'DXP triage by the on-call engineer.'],
  ['gather', 'st-gather', 100, 'Jumping between consoles to assemble the picture. Paige does this in one query.'],
  ['paige', 'au-paige', 100, 'Returns impact, size, criticality, threshold and whether the fix is a quick one.'],
  ['quick', 'de-quick', 100],
  ['fix', 'st-fix', 35],
  ['log', 'st-log', 35, 'Resolution notes captured at the point of the fix.'],
  ['severity', 'de-severity', 65],
  ['post', 'st-post', 25],
  ['hours', 'de-hours', 40],
  ['approval', 'st-approval', 15],
  ['chg', 'st-chg', 40],
  ['channel', 'st-channel', 40],
  ['status', 'st-status', 40],
  ['notify', 'st-notify', 40],
  ['repair', 'st-repair', 40],
  ['done', 'ou-resolved', 100],
]

type EdgeSpec = [from: string, to: string, label?: string, presence?: Presence]

const EDGE_SPECS: EdgeSpec[] = [
  ['alert', 'triage', '', 'current-only'],
  ['alert', 'signal', '', 'future-only'],
  ['signal', 'triage', '', 'future-only'],
  ['contact', 'triage'],
  ['triage', 'gather'],
  ['gather', 'quick'],
  ['triage', 'paige', '', 'future-only'],
  ['paige', 'quick', '', 'future-only'],
  ['quick', 'fix', 'Yes'],
  ['quick', 'severity', 'No'],
  ['fix', 'log'],
  ['log', 'done'],
  ['severity', 'post', 'Low'],
  ['severity', 'hours', 'High'],
  ['post', 'done'],
  ['hours', 'approval', 'Yes'],
  ['hours', 'chg', 'No'],
  ['approval', 'chg'],
  ['chg', 'channel'],
  ['chg', 'status'],
  ['chg', 'notify'],
  ['channel', 'repair'],
  ['status', 'repair'],
  ['notify', 'repair'],
  ['repair', 'done'],
]

export function nodeFromItem(c: CatalogItem, id: string, position: { x: number; y: number }, share = 100, note = ''): DwellNode {
  return {
    id,
    type: 'flow',
    position,
    data: {
      kind: c.kind,
      label: c.label,
      tool: c.tool,
      icon: c.icon,
      brand: c.brand,
      current: c.current,
      future: c.future,
      share,
      presence: c.presence,
      note,
      lever: c.lever,
    },
  }
}

export const SAMPLE_ZONES: Zone[] = []

export const SAMPLE_FLOWS: Flow[] = [
  { id: 'f-quick', name: 'Quick fix path', color: '#2fbf71' },
  { id: 'f-major', name: 'High severity, out of hours', color: '#f5a623' },
]

const FLOW_EDGES: Record<string, string[]> = {
  'f-quick': ['alert-triage', 'triage-gather', 'gather-quick', 'triage-paige', 'paige-quick', 'quick-fix', 'fix-log', 'log-done', 'alert-signal', 'signal-triage'],
  'f-major': ['quick-severity', 'severity-hours', 'hours-chg', 'hours-approval', 'approval-chg', 'chg-channel', 'chg-status', 'chg-notify', 'channel-repair', 'status-repair', 'notify-repair', 'repair-done'],
}

export function buildSample(): { nodes: DwellNode[]; edges: DwellEdge[] } {
  const nodes = NODE_SPECS.map(([id, cid, share, note]) => {
    const n = nodeFromItem(byId(cid), `n-${id}`, { x: 0, y: 0 }, share, note ?? '')
    return { ...n, data: { ...n.data, lever: LEVERS[id] ?? n.data.lever } }
  })
  const { sourceHandle, targetHandle } = handlesFor('LR')
  const edges: DwellEdge[] = EDGE_SPECS.map(([from, to, label = '', presence = 'both']) => ({
    id: `e-${from}-${to}`,
    type: 'flow',
    source: `n-${from}`,
    target: `n-${to}`,
    sourceHandle,
    targetHandle,
    data: {
      presence,
      label,
      flows: Object.keys(FLOW_EDGES).filter((f) => FLOW_EDGES[f].includes(`${from}-${to}`)),
    } satisfies EdgeData,
  }))
  return arrange(nodes, edges, 'LR')
}

export const SAMPLE_TITLE = 'Alert engagement, sample figures'

/**
 * What each default figure assumes, shown beside it in File > Step timings. Times are hands-on effort per run,
 * not elapsed time: a wait or a timeout is only counted where the step is itself a wait.
 */
export const TIMING_BASIS: Record<string, string> = {
  'in-alert': 'No time: detection is the monitoring tool’s job and runs at the same rate with or without PagerDuty. Spotting and acknowledging it is timed in triage.',
  'in-contact': 'The service desk takes the call and logs it: the same before and after, as PagerDuty does not change how customers get in touch.',
  'in-network': 'No time: as a monitoring alert, detection is unchanged and takes no one’s time.',
  'st-triage': 'Spotting the alert, working out what is broken and how badly. After: starting from one grouped, enriched incident and an agent summary.',
  'st-gather': 'Logging in to consoles, dashboards and logs one by one. After: reading what Paige or Advance gathered.',
  'st-fix': 'Hands-on repair from a runbook. The fix itself is the same; after, diagnostics have already run, so less trial and error.',
  'st-log': 'Writing up what happened. After: checking notes Scribe or Advance drafted.',
  'st-post': 'Typing an update into Teams. After: the Incident Workflow posts it.',
  'st-approval': 'Finding and asking the right approver. After: the workflow requests approval with the context attached; the approver clicks.',
  'st-chg': 'Filling in a change ticket by hand. After: raised and pre-filled through the ServiceNow or Jira integration in seconds.',
  'st-channel': 'Creating a channel and inviting people. After: the Incident Workflow does it.',
  'st-status': 'Drafting and agreeing the wording. After: a templated update a person approves.',
  'st-notify': 'Emails and texts to stakeholders. After: sent from the incident to subscribers by a workflow.',
  'st-repair': 'Resolver group investigation and repair. After: context and diagnostics arrive with the incident; the repair is the same. Varies most by service, so set your own.',
  'de-quick': 'No time: a branch point. The judgement is timed in the step before it.',
  'de-severity': 'No time: a branch point. Assessing impact is timed in triage, which is where Event Orchestration priority rules save it.',
  'de-hours': 'No time: a branch point. The schedule decides who is paged.',
  'de-change': 'No time: a branch point. Checking change policy is timed in the approval step.',
  'ho-escalate': 'Finding who is next and phoning them. After: the escalation policy pages them (effort, not the escalation timeout).',
  'ho-vendor': 'Raising and briefing a vendor case. After: opened through the vendor API with the incident context; a person confirms.',
  'ho-shift': 'Briefing the next shift. After: they read the incident timeline and summary, with a short call.',
  'wa-vendor': 'No time: elapsed waiting, not effort, and PagerDuty does not change it. Add time only if people are tied up waiting.',
  'wa-window': 'No time: elapsed waiting for a change window, not effort.',
  'wa-approval': 'No time: elapsed waiting, not effort. The approver’s own effort is timed in the approval step.',
  'do-ticket': 'Updating the ITSM ticket by hand. After: kept in step by the two-way ServiceNow or Jira sync.',
  'do-postmortem': 'Rebuilding the timeline, writing and reviewing: often half a day. After: reviewing an AI draft.',
  'do-report': 'Collating evidence for audit. After: exported from the incident record.',
  'sy-cmdb': 'Looking up the service and owner. After: Event Orchestration enriches the alert from the CMDB.',
  'sy-catalogue': 'Checking who owns what. After: the PagerDuty service directory routes it.',
  'sy-logs': 'Writing and refining log queries. After: reading results an agent or runbook already pulled.',
  'sp-major': 'Major incident overhead: bridge, roles, comms and updates. After: workflows set up the bridge, roles and comms; the coordination stays. Set from the customer.',
  'sp-change': 'CAB and change overhead. After: standard changes are raised and approved through the ITSM integration; CAB only for the rest. Set from the customer.',
  'sp-problem': 'Problem management overhead. After: the timeline, related incidents and postmortem data are already gathered. Set from the customer.',
  'au-signal': 'Grouping and correlation as the alert arrives: about a second.',
  'pd-orchestration': 'Routing, enrichment and suppression rules run as the event arrives: about a second.',
  'pd-aiops': 'Noise reduction as the alert arrives: about a second. Add your grouping window if you use time-based grouping.',
  'pd-oncall': 'Notification sent to the right person in seconds. Time to acknowledge sits on the triage step.',
  'pd-workflow': 'Channel, conference bridge, roles and tasks set up in about ten seconds.',
  'au-paige': 'Paige SRE Agent gathers context across tools in around 20 seconds.',
  'pd-runbook': 'A diagnostics or remediation job: typically 30 seconds to a few minutes. Set to the job you run.',
  'pd-rollback': 'A Runbook Automation job that rolls a release back: about a minute of machine time, no one’s effort.',
  'pd-ticket': 'An incident, change or problem record created or updated through the ServiceNow or Jira integration: seconds.',
  'pd-api': 'A workflow step that calls any API (vendor case, CMDB update, feature flag, scaling): seconds.',
  'pd-advance': 'A generated incident summary in about ten seconds.',
  'au-notify': 'Stakeholder update sent from the incident in seconds.',
  'pd-status': 'Status page post from a template in seconds. Add a minute if a person approves it.',
  'au-scribe': 'Scribe transcribes the call as it happens; the summary is ready about 30 seconds after.',
  'pd-postmortem': 'Advance drafts the postmortem in about a minute. The review time sits on Write postmortem.',
  'ci-gate': 'Finding and chasing an approver for the release. After: a change raised from the pipeline and approved by rule or one click.',
  'ci-rollback': 'Deciding on and running a rollback by hand. After: Runbook Automation rolls back on a failed health check, or on one click.',
  'ci-canary': 'Watching dashboards to judge the canary. After: an automated health check decides.',
  'pd-insights': 'Reporting, no time per incident.',
  'ou-resolved': 'End of the flow.',
  'ou-informed': 'End of the flow.',
}

const CATEGORY_BASIS: Record<string, string> = {
  Monitoring: 'No time: detection is the monitoring tool’s job and runs at the same rate with or without PagerDuty.',
  'CI/CD': 'No time: pipeline machine time, which PagerDuty does not change. Add time only if someone babysits it.',
}

/** What a step's default time assumes, or nothing for a step someone added. */
export const basisOf = (item: CatalogItem): string | undefined => TIMING_BASIS[item.id] ?? CATEGORY_BASIS[item.category ?? '']

/** The built-in step with this id, as shipped. */
export const seedItem = (id: string): CatalogItem | undefined => SEED_CATALOGUE.find((c) => c.id === id)

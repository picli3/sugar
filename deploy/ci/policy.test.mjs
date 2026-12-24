import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { YAML, validate } from './policy.mjs'
const fixture = () => YAML.parse(fs.readFileSync(new URL('../../.github/workflows/deploy.yml', import.meta.url), 'utf8'))
test('workflow separates validation from main-only publication and deployment', () => assert.deepEqual(validate(fixture()), []))
test('workflow rejects unsafe release and validation changes', () => {
  const changes = [
    w => { w.jobs.publish.if = 'true' }, w => { w.jobs.deploy.if = 'true' },
    w => { w.jobs.publish.needs = ['test'] }, w => { w.jobs.deploy.environment = 'development' },
    w => { w.on.push.branches.push('dev/**') },
    w => { w.on.pull_request = { branches: ['main'] } },
    w => { w.on.workflow_dispatch = null },
    w => { w.on.push.paths = ['web/**'] },
    w => { w.on.pull_request_target = {} }, w => { w.on.push.branches = ['**'] },
    w => { w.permissions.contents = 'write' }, w => { w.jobs.secrets.permissions = { packages: 'write' } },
    w => { w.jobs.test.env = { PASSWORD: '${{ secrets.VPS_SSH_KEY }}' } },
    w => { w.jobs.test.steps[0].uses = 'actions/checkout@v4' },
    w => { w.jobs.test.steps[0].with['persist-credentials'] = true },
    w => { w.jobs.extra = { steps: [] } },
    w => { w.jobs.secrets.steps = w.jobs.secrets.steps.slice(0, 1) },
    w => { w.jobs.secrets.steps[0].with['fetch-depth'] = 1 },
    w => { w.jobs.test.steps = w.jobs.test.steps.filter(step => !step.run?.includes('scan-vulnerabilities.py')) },
    w => { w.jobs.test.steps.find(step => step.uses?.startsWith('actions/upload-artifact@')).if = 'true' },
    w => { w.jobs.test.steps.find(step => step.uses?.startsWith('actions/upload-artifact@')).with['retention-days'] = 90 },
    w => { w.jobs.test.steps = w.jobs.test.steps.filter(step => !step.run?.includes('runtime-artifact.py export')) },
    w => { w.jobs.publish.steps.find(step => step.uses?.startsWith('actions/download-artifact@')).with['run-id'] = 123 },
    w => { w.jobs.publish.steps = w.jobs.publish.steps.filter(step => !step.run?.includes('runtime-artifact.py promote')) },
    w => { w.jobs.publish.steps.push({ run: 'docker build api' }) },
    w => { w.jobs.publish.strategy.matrix.component = ['api', 'web'] },
    w => { w.jobs.deploy.steps = w.jobs.deploy.steps.filter(step => !step.uses?.startsWith('actions/download-artifact@')) },
    w => { w.jobs.deploy.steps.find(step => step.run?.includes('runtime-artifact.py describe')).run = 'echo deploy' },
  ]
  for (const change of changes) { const workflow = fixture(); change(workflow); assert(validate(workflow).length) }
})

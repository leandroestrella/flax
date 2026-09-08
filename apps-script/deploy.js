#!/usr/bin/env node
/**
 * Wraps `clasp deploy`, targeting the deployment id pinned in `.clasp.json`
 * when one is recorded there.
 *
 * `.clasp.json` is personal, gitignored config (see auth-setup.md), so a
 * bare `clasp deploy` is the right thing to run exactly once — the first
 * time, before any deployment exists to pin. Every deploy after that must
 * target that same deployment id explicitly, or clasp creates a new,
 * separate deployment instead of updating the live one: the app's
 * VITE_API_URL stays pointed at the old one, the new deployment sits there
 * unused, and nothing errors to say so. `.clasp.json`'s own fields
 * (scriptId, rootDir, parentId) are all clasp's; `deploymentId` here is a
 * field only this script reads, once you've added it by hand.
 */
const { execFileSync } = require('node:child_process')

let deploymentId
try {
  ;({ deploymentId } = require('./.clasp.json'))
} catch (err) {
  // no .clasp.json yet — clasp itself will report the missing-config error below
}

const args = ['deploy']
if (deploymentId) args.push('-i', deploymentId)

execFileSync('clasp', args, { stdio: 'inherit' })

if (!deploymentId) {
  console.log(
    '\nNo deploymentId in .clasp.json yet, so clasp just created a new deployment ' +
      '(expected on the very first deploy). Copy the id it printed above into ' +
      '.clasp.json as "deploymentId" so every deploy after this one updates it in ' +
      'place instead of creating another one.',
  )
}

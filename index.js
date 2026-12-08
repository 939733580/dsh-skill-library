/**
 * dsh-skill-library — Host half.
 *
 * Registers the panel's HTTP API (`/dsh-skill-library/*`) and the usage ledger
 * that listens for `tools/result` events of the native `skill` tool.
 *
 * @module dsh-skill-library
 */

import { StateStore } from './src/store.js'
import { createLedger } from './src/ledger.js'
import { SkillsManagerApi, installHttpApi } from './src/web-api.js'

const logger = {
  warn: (...args) => console.warn('[skill-library]', ...args),
  debug: () => {},
}

/**
 * @param {object} ctx plugin context
 * @param {{skillsDir?: string}} [config] row config (optional initial folder)
 */
export function apply(ctx, config = {}) {
  const store = new StateStore({ logger })
  const ledger = createLedger({ ctx, logger })
  const api = new SkillsManagerApi({ store, ledger, logger })

  const seeded = typeof config?.skillsDir === 'string' ? config.skillsDir.trim() : ''
  if (seeded.length > 0) {
    store
      .update((state) => {
        if (!state.settings.skillsDir) state.settings.skillsDir = seeded
        return state
      })
      .catch((error) => logger.warn(`seed skillsDir failed: ${error?.message ?? error}`))
  }

  installHttpApi({ ctx, api, logger })
}
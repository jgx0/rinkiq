import { defineConfig, bindings, exports } from 'cf/config'
import * as entrypoint from './src/worker/index.ts' with { type: 'cf-worker' }

export default defineConfig(({ mode }) => {
  const stage = mode === 'staging' || mode === 'production' ? mode : 'local'
  const name = 'rinkiq-' + stage
  const bucket = process.env.R2_BUCKET
  return {
    worker: {
      name,
      entrypoint,
      compatibilityDate: '2026-12-17',
      workersDev: false,
      previewUrls: false,
      domains:
        stage === 'local' ? [] : [stage === 'production' ? 'rinkiq.jacobg.co' : 'rinkiq-staging.jacobg.co'],
      assets: { notFoundHandling: 'single-page-application', runWorkerFirst: ['/api/*'] },
      observability: { enabled: true, headSamplingRate: 0.1, redactQueryString: true },
      exports: {
        PasswordGate: exports.durableObject({ storage: 'sqlite' }),
        GameRoom: exports.durableObject({ storage: 'sqlite' }),
      },
      env: {
        DB: bindings.d1({ name, ...(process.env.D1_ID ? { id: process.env.D1_ID } : {}) }),
        STAGE: bindings.text(stage),
        SIGN_IN_LIMIT: bindings.rateLimit({
          namespace: stage === 'production' ? '842233' : '842234',
          simple: { limit: 12, period: 60 },
        }),
        LIMIT: bindings.rateLimit({
          namespace: stage === 'production' ? '842231' : '842232',
          simple: { limit: 160, period: 60 },
        }),
        ...(bucket ? { FILES: bindings.r2({ name: bucket }) } : {}),
        ...(process.env.STREAM_APPROVED === 'yes'
          ? { STREAM_TOKEN: bindings.secret(), STREAM_ACCOUNT: bindings.secret() }
          : {}),
      },
    },
  }
})

# Deploy Verbatim to Vercel

Import `rt8mhtj4t4-hub/Verbatim-`, branch `main`, root directory `standalone`, framework Other. Configuration in `vercel.json` runs syntax checks and core tests; output is `public`. `/api/title` uses a bounded YouTube oEmbed request. This deployment does not use Lovable. Existing Railway deployment is unaffected.

Current release is browser-local: IndexedDB is origin-specific, so existing records on Railway do not automatically appear on Vercel. AI calls use a user-supplied Gemini key held only in tab memory; long-running server jobs and authenticated cloud storage are not implemented. Do not treat the deployment as a completed cloud archive. Real transcription and deployment must be independently tested.

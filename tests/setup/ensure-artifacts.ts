import { mkdirSync } from 'node:fs'
import path from 'node:path'

// Unit and integration tests create temporary folders under `artifacts/`, which
// is gitignored. Make sure a fresh checkout / CI runner has that parent folder.
mkdirSync(path.join(process.cwd(), 'artifacts'), { recursive: true })

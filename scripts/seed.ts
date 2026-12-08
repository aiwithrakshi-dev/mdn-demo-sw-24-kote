/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
import 'dotenv/config';
import { ensureKoteSchema, seedKote } from '../server/kote/db';
import { ensureResourceSchema } from '../server/kote/resources';
import { ensureQueueSchema } from '../server/kote/queue';
import { seedDemoHistory } from '../server/kote/seed-history';
await ensureKoteSchema();
await ensureResourceSchema();
await ensureQueueSchema();
await seedKote();
console.info(await seedDemoHistory());
process.exit(0);

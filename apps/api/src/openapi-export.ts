import 'reflect-metadata';
import 'dotenv/config';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { buildOpenApi, configureApp } from './bootstrap';

/** Writes docs/openapi.json from the live route definitions. */
async function main() {
  const app = configureApp(await NestFactory.create(AppModule, { logger: false }));
  await app.init();
  const doc = buildOpenApi(app);
  const out = join(__dirname, '..', '..', '..', 'docs', 'openapi.json');
  writeFileSync(out, JSON.stringify(doc, null, 2));
  console.log(`wrote ${out} (${Object.keys(doc.paths).length} paths)`);
  await app.close();
}
main();

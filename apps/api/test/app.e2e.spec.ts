import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { testConfig } from './test-config.js';

describe('API (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createApp(testConfig({ CORS_ORIGINS: 'http://localhost:3000', APP_VERSION: 'test-1' }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/health returns ok with version', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(res.body).toMatchObject({ status: 'ok', version: 'test-1', environment: 'development' });
    expect(Number.isNaN(Date.parse(res.body.time))).toBe(false);
  });

  it('GET /api/v1/health/ready confirms the database connection', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health/ready').expect(200);
    expect(res.body).toEqual({ status: 'ok', database: 'ok', version: 'test-1', captcha: 'pending', email: 'pending', google: 'pending', translation: 'pending', storage: 'pending', map: 'pending' });
  });

  it('has no routes outside /api/v1', async () => {
    await request(app.getHttpServer()).get('/health').expect(404);
    await request(app.getHttpServer()).get('/api/health').expect(404);
  });

  it('sends security headers and hides the framework', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['strict-transport-security']).toBeDefined();
    expect(res.headers['content-security-policy']).toBeDefined();
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('allows CORS only for our own origins', async () => {
    const ok = await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('Origin', 'http://localhost:3000');
    expect(ok.headers['access-control-allow-origin']).toBe('http://localhost:3000');

    const other = await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('Origin', 'https://evil.example');
    expect(other.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('publishes the OpenAPI document', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/docs-json').expect(200);
    expect(res.body.info.title).toBe('Aangan API');
    expect(Object.keys(res.body.paths)).toEqual(
      expect.arrayContaining(['/api/v1/health', '/api/v1/health/ready']),
    );
  });
});

describe('API readiness without a database', () => {
  it('answers 503 when the database cannot be reached', async () => {
    const app = await createApp(
      testConfig({ DATABASE_URL: 'postgresql://nobody:x@127.0.0.1:1/none', APP_VERSION: 'test-2' }),
    );
    await app.init();
    const res = await request(app.getHttpServer()).get('/api/v1/health/ready').expect(503);
    expect(res.body).toEqual({ status: 'error', database: 'down', version: 'test-2', captcha: 'pending', email: 'pending', google: 'pending', translation: 'pending', storage: 'pending', map: 'pending' });
    await app.close();
  });
});

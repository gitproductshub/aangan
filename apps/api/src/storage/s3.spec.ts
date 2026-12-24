import { describe, expect, it } from 'vitest';
import { FAKE_STORAGE_KEY, FakeStorage } from '../../test/fake-storage.js';
import { S3Storage, signS3 } from './s3.js';

const config = (endpoint: string, accessKeyId = FAKE_STORAGE_KEY) => ({ endpoint, region: 'ap-south-1', accessKeyId, secretAccessKey: 'test-only', bucket: 'aangan-files' });

describe('S3 storage (CLAUDE.md section 15)', () => {
  it('signs as Amazon writes it ("GET Object" example of the Signature Version 4 guide)', () => {
    const headers = signS3(
      { region: 'us-east-1', accessKeyId: 'AKIAIOSFODNN7EXAMPLE', secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY' },
      { method: 'GET', url: new URL('https://examplebucket.s3.amazonaws.com/test.txt'), headers: { range: 'bytes=0-9' }, at: new Date('2013-05-24T00:00:00Z') },
    );
    expect(headers.authorization).toBe(
      'AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41',
    );
  });

  it('makes its bucket by itself, keeps a file, gives a part of it and takes it away', async () => {
    const fake = new FakeStorage();
    const storage = new S3Storage(config(await fake.start()));
    await storage.put('listings/a/big', Buffer.from('hello world'), { type: 'image/webp', bytes: 11 });
    expect([...fake.buckets]).toEqual(['aangan-files']);
    const part = await storage.get('listings/a/big', 'bytes=6-');
    expect(part).toMatchObject({ status: 206, type: 'image/webp', bytes: 5, range: 'bytes 6-10/11' });
    expect(String(await part?.body.toArray())).toBe('world');
    await storage.remove('listings/a/big');
    expect(await storage.get('listings/a/big')).toBeNull();
    await fake.stop();
  });

  it('the storage was away when the server started: the first file after that is kept', async () => {
    const fake = new FakeStorage();
    const storage = new S3Storage(config(await fake.start()));
    fake.broken = 500;
    expect(await storage.checkKeys()).toBe('unreachable');
    fake.broken = null;
    await storage.put('a', Buffer.from('a'), { type: 'image/webp', bytes: 1 });
    expect([...fake.files.keys()]).toEqual(['a']);
    await fake.stop();
  });

  it('says plainly: wrong keys, not reachable', async () => {
    const fake = new FakeStorage();
    const at = await fake.start();
    expect(await new S3Storage(config(at, 'another-key')).checkKeys()).toBe('wrong-keys');
    fake.broken = 500;
    const storage = new S3Storage(config(at));
    expect(await storage.checkKeys()).toBe('unreachable');
    await expect(storage.put('x', Buffer.from('x'), { type: 'image/webp', bytes: 1 })).rejects.toThrow('storage answered 500 InternalError');
    await fake.stop();
    expect(await storage.checkKeys()).toBe('unreachable');
  });
});

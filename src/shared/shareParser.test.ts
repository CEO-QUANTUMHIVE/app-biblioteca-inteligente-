import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseSharePayload,
  normalizeUrl,
  extractCandidateUrls,
  buildIdempotencyKey,
} from './shareParser';

test('extracts Instagram reel URL embedded inside text field and strips igsh tracking param', () => {
  const result = parseSharePayload({
    title: 'Instagram',
    text: 'Mirá este reel increíble de @automatiza.ia https://www.instagram.com/reel/C9xAbC12345/?igsh=MzRlODBiNWFlZA==&utm_source=ig_web_copy_link',
    url: '',
  });

  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.plataforma, 'instagram');
    assert.equal(result.externalId, 'C9xAbC12345');
    assert.equal(result.urlNormalizada, 'https://www.instagram.com/reel/C9xAbC12345');
  }
});

test('handles Instagram mobile share link and instagr.am short domain identically', () => {
  const a = normalizeUrl('https://m.instagram.com/reels/XYZ789/?utm_medium=share_sheet');
  const b = normalizeUrl('https://instagr.am/reel/XYZ789/');
  assert.equal(a.ok, true);
  assert.equal(b.ok, true);
  if (a.ok && b.ok) {
    assert.equal(a.urlNormalizada, 'https://www.instagram.com/reel/XYZ789');
    assert.equal(b.urlNormalizada, 'https://www.instagram.com/reel/XYZ789');
    assert.equal(a.externalId, 'XYZ789');
    assert.equal(b.externalId, 'XYZ789');
  }
});

test('normalizes YouTube Shorts and youtu.be links cleanly', () => {
  const res = parseSharePayload({
    url: 'https://youtu.be/dQw4w9WgXcQ?si=tracking123',
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.plataforma, 'youtube');
    assert.equal(res.externalId, 'dQw4w9WgXcQ');
    assert.equal(res.urlNormalizada, 'https://www.youtube.com/shorts/dQw4w9WgXcQ');
  }
});

test('extracts TikTok creator and video ID while dropping tracking parameters', () => {
  const res = parseSharePayload({
    text: 'Video de productividad https://www.tiktok.com/@sofia.producto/video/7349182736451234567?_r=1&sender_device=pc',
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.plataforma, 'tiktok');
    assert.equal(res.externalId, '7349182736451234567');
    assert.equal(res.creadorInferido, '@sofia.producto');
    assert.equal(
      res.urlNormalizada,
      'https://www.tiktok.com/@sofia.producto/video/7349182736451234567'
    );
  }
});

test('rejects unsupported domains and private/unsafe URLs', () => {
  const unsupported = parseSharePayload({ url: 'https://example.com/blog/post' });
  assert.equal(unsupported.ok, false);
  if (!unsupported.ok) {
    assert.equal(unsupported.code, 'UNSUPPORTED_SOURCE');
  }

  const privateUrl = parseSharePayload({ url: 'http://127.0.0.1:3000/secret' });
  assert.equal(privateUrl.ok, false);
  if (!privateUrl.ok) {
    assert.equal(privateUrl.code, 'UNSAFE_URL');
  }
});

test('strips trailing punctuation from URLs inside text and builds deterministic idempotency keys', () => {
  const urls = extractCandidateUrls({
    text: 'Guardate esto (https://www.instagram.com/reel/AbC123/).',
  });
  assert.deepEqual(urls, ['https://www.instagram.com/reel/AbC123/']);

  const k1 = buildIdempotencyKey('ws-1', 'https://www.instagram.com/reel/AbC123');
  const k2 = buildIdempotencyKey('ws-1', 'https://www.instagram.com/reel/AbC123');
  assert.equal(k1, k2);
});

import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { parseAirwaveM3U } from '../providers/AirwaveProvider.ts';
import { parseJsonFeedContent, parseM3UContent } from '../providers/CustomSourceProvider.ts';
import { mergeAdditionalChannels } from '../providers/FreeTVGardenProvider.ts';
import { findTvLogoCandidates } from '../providers/TVLogosProvider.ts';
import { BoosterService } from '../services/BoosterService.ts';
import { CacheService } from '../services/CacheService.ts';
import { ChannelService } from '../services/ChannelService.ts';
import { RemoteService } from '../services/RemoteService.ts';
import { StreamHealthService } from '../services/StreamHealthService.ts';
import { isPrivateIp, parseSafePublicHttpUrl } from '../utils/urlSecurity.ts';

test('urlSecurity rejects private/loopback/non-http URLs and allows public HTTPS', () => {
  assert.equal(parseSafePublicHttpUrl('https://iptv-org.github.io/api/channels.json')?.hostname, 'iptv-org.github.io');
  assert.equal(parseSafePublicHttpUrl('http://127.0.0.1:8080/live.m3u8'), null);
  assert.equal(parseSafePublicHttpUrl('http://localhost:4173/test'), null);
  assert.equal(parseSafePublicHttpUrl('http://169.254.169.254/latest/meta-data'), null);
  assert.equal(parseSafePublicHttpUrl('http://192.168.1.10/stream.m3u8'), null);
  assert.equal(parseSafePublicHttpUrl('file:///C:/Windows/win.ini'), null);
  assert.equal(parseSafePublicHttpUrl('https://user:pass@example.com/a.m3u8'), null);

  assert.equal(isPrivateIp('10.0.0.5'), true);
  assert.equal(isPrivateIp('172.16.4.1'), true);
  assert.equal(isPrivateIp('::1'), true);
  assert.equal(isPrivateIp('8.8.8.8'), false);
});

test('ChannelService preserves existing cache when upstream fails', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'vistra-test-'));
  try {
    const cache = new CacheService(tmpDir);
    const cachedSnapshot = {
      updatedAt: Date.now() - 24 * 60 * 60 * 1000,
      source: 'Test Cache',
      stale: false,
      channels: [
        {
          id: 'Asianet.in',
          name: 'Asianet',
          nativeName: 'ഏഷ്യാനെറ്റ്',
          logo: 'https://example.com/asianet.png',
          hasLogo: true,
          country: 'India',
          countryCode: 'IN',
          countryFlag: '🇮🇳',
          language: 'Malayalam',
          languages: ['Malayalam'],
          category: 'Entertainment',
          categories: ['Entertainment'],
          streamUrl: 'https://example.com/live.m3u8',
          streams: [{ url: 'https://example.com/live.m3u8', labels: [], format: 'hls', requiresHeaders: false }],
          isKerala: true,
          isRecentlyAdded: false,
          isLive: true,
          isFavorite: false
        }
      ],
      countries: [{ code: 'IN', name: 'India', flag: '🇮🇳', count: 1 }],
      categories: [{ id: 'entertainment', name: 'Entertainment', count: 1 }],
      languages: ['Malayalam']
    };
    await cache.writeCatalog(cachedSnapshot);

    const failingProvider = {
      name: 'Failing Upstream',
      async fetchCatalog() {
        throw new Error('Network unreachable');
      }
    };

    const service = new ChannelService(failingProvider, cache);
    await service.init();

    // Give background refresh a moment to settle
    await new Promise((r) => setTimeout(r, 50));

    const home = await service.getHomeFeed();
    assert.equal(home.meta.totalChannels, 1);
    assert.equal(home.meta.stale, true);
    assert.equal(home.sections.malayalam[0].id, 'Asianet.in');

    const queried = await service.queryChannels({ kerala: true, q: 'ഏഷ്യാനെറ്റ്' });
    assert.equal(queried.total, 1);
    assert.equal(queried.channels[0].name, 'Asianet');

    // Rejects invalid country codes for flags
    assert.equal(await service.getFlag('../etc'), null);
    assert.equal(await service.getFlag('123'), null);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('BoosterService safely rejects private/invalid stream URLs during probing', async () => {
  const booster = new BoosterService();
  const res = await booster.probeChannelStreams({
    id: 'Test.in',
    name: 'Test',
    logo: '',
    hasLogo: false,
    country: 'India',
    countryCode: 'IN',
    countryFlag: '🇮🇳',
    language: 'Malayalam',
    languages: ['Malayalam'],
    category: 'Entertainment',
    categories: ['Entertainment'],
    streamUrl: 'http://127.0.0.1:8080/live.m3u8',
    streams: [{ url: 'http://127.0.0.1:8080/live.m3u8', labels: [], format: 'hls', requiresHeaders: false }],
    isKerala: true,
    isRecentlyAdded: false,
    isLive: true,
    isFavorite: false
  });
  assert.equal(res.length, 1);
  assert.equal(res[0].ok, false);
});

test('RemoteService validates room codes, actions, and delivers SSE commands/state', () => {
  const remote = new RemoteService();
  assert.equal(remote.dispatchCommand('bad!', 'scroll', { dy: 50 }).ok, false);
  assert.equal(remote.dispatchCommand('TV01', 'invalid_action', {}).ok, false);

  const tvEvents = [];
  const remoteEvents = [];
  const fakeTvRes = {
    write(chunk) { tvEvents.push(chunk); },
    on() {}
  };
  const fakePhoneRes = {
    write(chunk) { remoteEvents.push(chunk); },
    on() {}
  };

  assert.equal(remote.subscribeTv('tv01', fakeTvRes), true);
  assert.equal(remote.subscribeRemote('tv01', fakePhoneRes), true);

  const sent = remote.dispatchCommand('TV01', 'scroll', { dx: 0, dy: 120 });
  assert.equal(sent.ok, true);
  assert.equal(sent.delivered, 1);
  assert.ok(tvEvents.some((c) => c.includes('event: command') && c.includes('"dy":120')));

  const updated = remote.updateTvState('TV01', {
    page: 'live',
    isPlaying: true,
    volume: 0.75,
    muted: false,
    streamMode: 'low_data',
    activeSourceIdx: 0,
    sourcesCount: 2,
    hudVisible: true,
    channel: {
      id: 'Asianet.in',
      name: 'Asianet',
      category: 'Entertainment',
      country: 'India',
      countryCode: 'IN'
    },
    updatedAt: Date.now()
  });
  assert.equal(updated, true);
  assert.ok(remoteEvents.some((c) => c.includes('event: state') && c.includes('Asianet')));

  const info = remote.getRoomInfo('TV01', 4173);
  assert.equal(info.tvConnected, true);
  assert.equal(info.remoteCount, 1);
  assert.equal(info.state?.streamMode, 'low_data');
});

test('CustomSourceProvider parsers skip private SSRF URLs and normalize M3U/JSON entries', () => {
  const m3u = [
    '#EXTM3U',
    '#EXTINF:-1 tvg-id="Surya.in" tvg-name="Surya TV" tvg-language="Malayalam" group-title="Entertainment",Surya TV',
    'https://cdn.example.com/surya/live.m3u8',
    '#EXTINF:-1 tvg-name="Local Leak",Local Leak',
    'http://127.0.0.1:8080/internal.m3u8'
  ].join('\n');

  const parsedM3u = parseM3UContent(m3u, 'My M3U');
  assert.equal(parsedM3u.length, 1);
  assert.equal(parsedM3u[0].id, 'Surya.in');
  assert.equal(parsedM3u[0].isKerala, true);
  assert.equal(parsedM3u[0].streams[0].format, 'hls');

  const parsedJson = parseJsonFeedContent(
    [
      { name: 'Safe Stream', streamUrl: 'https://live.example.org/stream.mp4', country: 'IN' },
      { name: 'SSRF', streamUrl: 'http://192.168.1.50/secret.m3u8' }
    ],
    'My JSON'
  );
  assert.equal(parsedJson.length, 1);
  assert.equal(parsedJson[0].streams[0].format, 'mp4');
});

test('StreamHealthService marks unsafe/private URLs dead immediately and caches cleanly', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'vistra-health-'));
  try {
    const health = new StreamHealthService(tmpDir);
    await health.init();
    const rec = await health.checkStreamUrl('http://127.0.0.1:9000/dead.m3u8');
    assert.equal(rec.status, 'dead');

    const chHealth = health.getChannelHealth({
      id: 'Dead.in',
      name: 'Dead',
      logo: '',
      hasLogo: false,
      country: 'India',
      countryCode: 'IN',
      countryFlag: '',
      language: 'English',
      languages: ['English'],
      category: 'News',
      categories: ['News'],
      streamUrl: 'http://127.0.0.1:9000/dead.m3u8',
      streams: [{ url: 'http://127.0.0.1:9000/dead.m3u8', labels: [], format: 'hls', requiresHeaders: false }],
      isKerala: false,
      isRecentlyAdded: false,
      isLive: true,
      isFavorite: false
    });
    assert.equal(chHealth, 'dead');
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('TVLogosProvider resolves official GitHub raw PNG fallback URLs cleanly', () => {
  const asianet = findTvLogoCandidates({
    id: 'Asianet.in',
    name: 'Asianet',
    countryCode: 'IN',
    altNames: []
  });
  assert.ok(asianet.some((u) => u.startsWith('https://raw.githubusercontent.com/tv-logo/tv-logos/main/') && u.endsWith('.png')));

  const missing = findTvLogoCandidates({
    id: 'NonExistentStation999.zz',
    name: 'NonExistentStation999',
    countryCode: 'ZZ',
    altNames: []
  });
  assert.equal(missing.length, 0);
});

test('AirwaveProvider parses public M3U feeds cleanly, skips DRM/Twitch, and deduplicates on merge', () => {
  const m3u = [
    '#EXTM3U',
    '#EXTINF:-1 tvg-name="Asianet News" tvg-id="AsianetNews.in" tvg-country="IN" tvg-logo="https://cdn.example.org/asianet-news.png" group-title="India",Asianet News Ⓢ',
    'https://edge.example.org/asianet-news/live.m3u8',
    '#EXTINF:-1 tvg-name="FTF Sports" tvg-logo="https://a.jsrdn.com/ftf.png" group-title="Undefined",FTF Sports 1080p',
    'https://d35j504z0x2vu2.cloudfront.net/ftf/master.m3u8',
    '#EXTINF:-1 tvg-name="Twitch Stream" group-title="News",Twitch Stream',
    'https://www.twitch.tv/somechannel',
    '#EXTINF:-1 tvg-name="DRM Protected" group-title="Movies",DRM Movie',
    '#KODIPROP:inputstream.adaptive.license_type=com.widevine.alpha',
    'https://drm.example.org/protected.mpd'
  ].join('\n');

  const parsed = parseAirwaveM3U(m3u, {
    id: 'free-tv',
    name: 'Free-TV',
    defaultCountryCode: 'US'
  });
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].name, 'Asianet News');
  assert.equal(parsed[0].countryCode, 'IN');
  assert.equal(parsed[0].category, 'News');
  assert.equal(parsed[1].category, 'Sports');
  assert.equal(parsed[1].quality, '1080p');

  const baseSnapshot = {
    cacheVersion: 3,
    updatedAt: Date.now(),
    source: 'Base',
    stale: false,
    channels: [
      {
        id: 'AsianetNews.in',
        name: 'Asianet News',
        logo: '',
        logoCandidates: [],
        hasLogo: false,
        country: 'India',
        countryCode: 'IN',
        countryFlag: '',
        language: 'Malayalam',
        languages: ['Malayalam'],
        category: 'News',
        categories: ['News'],
        streamUrl: 'https://primary.example.org/asianet-news.m3u8',
        streams: [{ url: 'https://primary.example.org/asianet-news.m3u8', labels: [], format: 'hls', requiresHeaders: false }],
        isKerala: true,
        isRecentlyAdded: false,
        isLive: true,
        isFavorite: false
      }
    ],
    countries: [{ code: 'IN', name: 'India', flag: '', count: 1 }],
    categories: [{ id: 'news', name: 'News', count: 1 }],
    languages: ['Malayalam']
  };

  const merged = mergeAdditionalChannels(baseSnapshot, parsed);
  assert.equal(merged.channels.length, 2);
  const existing = merged.channels.find((c) => c.id === 'AsianetNews.in');
  assert.equal(existing?.streams.length, 2);
  assert.equal(existing?.logo, 'https://cdn.example.org/asianet-news.png');
  assert.equal(existing?.hasLogo, true);
});

test('ChannelService.getSquareIcon renders valid 192x192 PNG icons for Home Screen shortcuts', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'vistra-icon-'));
  try {
    const cache = new CacheService(tmpDir);
    await cache.writeCatalog({
      cacheVersion: 3,
      updatedAt: Date.now(),
      source: 'Test',
      stale: false,
      channels: [
        {
          id: 'TestHome.in',
          name: 'Test Home TV',
          logo: '',
          logoCandidates: [],
          hasLogo: false,
          country: 'India',
          countryCode: 'IN',
          countryFlag: '',
          language: 'Malayalam',
          languages: ['Malayalam'],
          category: 'Entertainment',
          categories: ['Entertainment'],
          streamUrl: 'https://example.org/live.m3u8',
          streams: [{ url: 'https://example.org/live.m3u8', labels: [], format: 'hls', requiresHeaders: false }],
          isKerala: true,
          isRecentlyAdded: false,
          isLive: true,
          isFavorite: false
        }
      ],
      countries: [{ code: 'IN', name: 'India', flag: '', count: 1 }],
      categories: [{ id: 'entertainment', name: 'Entertainment', count: 1 }],
      languages: ['Malayalam']
    });
    const service = new ChannelService({ name: 'Test', async fetchCatalog() { throw new Error('unused'); } }, cache);
    await service.init();
    const icon192 = await service.getSquareIcon('TestHome.in', 192);
    assert.ok(icon192 && icon192.length > 500);
    // PNG magic header: 89 50 4E 47
    assert.deepEqual([...icon192.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

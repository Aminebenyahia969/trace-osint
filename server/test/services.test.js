import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSubdomain, enumerateSubdomains } from '../services/subdomainService.js';
import { analyzeTechnologies } from '../services/technologyService.js';

const realFetch = globalThis.fetch;

afterEach(() => {
    globalThis.fetch = realFetch;
});

// Replaces fetch with canned responses keyed by URL substring.
function mockFetch(routes) {
    globalThis.fetch = async url => {
        const key = Object.keys(routes).find(part => String(url).includes(part));
        const route = routes[key];

        if (!route) throw new Error(`Unexpected fetch: ${url}`);

        return new Response(
            typeof route.body === 'string' ? route.body : JSON.stringify(route.body),
            { status: route.status || 200 }
        );
    };
}

test('normalizeSubdomain strips wildcards and rejects foreign hosts', () => {
    assert.equal(normalizeSubdomain('*.API.example.com.', 'example.com'), 'api.example.com');
    assert.equal(normalizeSubdomain('evil.com', 'example.com'), null);
    assert.equal(normalizeSubdomain('notexample.com', 'example.com'), null);
    assert.equal(normalizeSubdomain('', 'example.com'), null);
});

test('enumerateSubdomains merges sources and keeps hostnames containing "error"', async () => {
    mockFetch({
        'crt.sh': { body: [{ name_value: 'www.example.com\n*.mail.example.com' }, { name_value: 'example.com' }] },
        'hackertarget': { body: 'error.example.com,203.0.113.5\nwww.example.com,203.0.113.6' },
        'certspotter': { body: [{ dns_names: ['api.example.com', 'other.org'] }] }
    });

    const result = await enumerateSubdomains('example.com');

    assert.equal(result.successfulSources, 3);
    assert.equal(result.sources.HackerTarget.status, 'success');
    assert.deepEqual(
        result.subdomains.map(item => item.hostname),
        ['api.example.com', 'error.example.com', 'mail.example.com', 'www.example.com']
    );
    assert.deepEqual(
        result.subdomains.find(item => item.hostname === 'www.example.com').sources,
        ['crt.sh', 'HackerTarget']
    );
});

test('HackerTarget quota messages are reported as source failures', async () => {
    mockFetch({
        'crt.sh': { body: [] },
        'hackertarget': { body: 'API count exceeded - Increase Quota with Membership' },
        'certspotter': { body: [] }
    });

    const result = await enumerateSubdomains('example.com');

    assert.equal(result.sources.HackerTarget.status, 'failed');
    assert.match(result.sources.HackerTarget.error, /API count exceeded/);
    assert.equal(result.sources['crt.sh'].status, 'success');
});

test('RapidDNS is skipped when no key is configured', async () => {
    delete process.env.RAPIDDNS_API_KEY;

    mockFetch({
        'crt.sh': { body: [] },
        'hackertarget': { body: '' },
        'certspotter': { body: [] }
    });

    const result = await enumerateSubdomains('example.com');

    assert.equal(result.sources.RapidDNS.status, 'not_configured');
    assert.equal(result.configuredSources, 3);
});

test('analyzeTechnologies detects headers and HTML fingerprints', () => {
    const technologies = analyzeTechnologies(
        { server: 'nginx/1.25', 'cf-ray': 'abc', 'x-powered-by': 'PHP/8.2' },
        '<link href="/wp-content/themes/x.css"><script src="jquery.min.js"></script>'
    );

    const names = technologies.map(item => item.name);

    for (const name of ['Nginx', 'Cloudflare', 'PHP', 'WordPress', 'jQuery']) {
        assert.ok(names.includes(name), `expected ${name}`);
    }

    // No duplicate entries when several rules match the same technology.
    assert.equal(names.length, new Set(names).size);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPublicIP } from '../lib/network.js';
import { isValidDomain, normalizeDomain, isWithinDomain } from '../lib/validation.js';

test('isPublicIP accepts public addresses', () => {
    for (const ip of ['8.8.8.8', '1.1.1.1', '192.0.1.1', '140.82.121.4', '2606:4700::1111', '2001:4860:4860::8888']) {
        assert.equal(isPublicIP(ip), true, ip);
    }
});

test('isPublicIP rejects private, reserved and embedding ranges', () => {
    for (const ip of [
        '127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254',
        '100.100.1.1', '0.0.0.0', '192.0.0.5', '192.0.2.10', '198.19.0.1',
        '224.0.0.1', '255.255.255.255',
        '::', '::1', '::ffff:127.0.0.1', 'fe80::1', 'fd00::1', 'ff02::1',
        '2001:db8::1', '2002:7f00:1::', '64:ff9b::7f00:1', '2001:0::1', '4000::1',
        'not-an-ip', ''
    ]) {
        assert.equal(isPublicIP(ip), false, ip);
    }
});

test('domain validation and normalization', () => {
    assert.equal(isValidDomain('example.com'), true);
    assert.equal(isValidDomain('sub.example.co.uk'), true);
    assert.equal(isValidDomain('localhost'), false);
    assert.equal(isValidDomain('exa mple.com'), false);
    assert.equal(isValidDomain('-bad.com'), false);
    assert.equal(isValidDomain(undefined), false);
    assert.equal(normalizeDomain(' Example.COM. '), 'example.com');
});

test('isWithinDomain does not match look-alike suffixes', () => {
    assert.equal(isWithinDomain('api.example.com', 'example.com'), true);
    assert.equal(isWithinDomain('example.com', 'example.com'), true);
    assert.equal(isWithinDomain('badexample.com', 'example.com'), false);
    assert.equal(isWithinDomain('example.com.evil.net', 'example.com'), false);
});

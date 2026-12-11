// ======================================================
// TECHNOLOGY DETECTION
// Header + HTML fingerprinting with restricted redirects.
// ======================================================

import { isIP } from 'node:net';
import { resolvePublicAddresses, pinnedRequest } from '../lib/network.js';
import { isValidDomain, isWithinDomain, HttpError } from '../lib/validation.js';

const REDIRECT_STATUSES = [301, 302, 303, 307, 308];
const MAX_REDIRECTS = 5;

function fetchPage(url, address) {
    return pinnedRequest({
        hostname: url.hostname,
        address: address.address,
        family: address.family,
        protocol: url.protocol,
        path: `${url.pathname}${url.search}`,
        method: 'GET',
        readBody: true,
        maxBodySize: 256 * 1024,
        idleTimeout: 8000,
        deadline: 15000,
        userAgent: 'TRACE-Technology-Detection/1.0',
        accept: 'text/html,application/xhtml+xml,*/*'
    });
}

async function resolvePublicRedirectHost(hostname) {
    if (
        !hostname ||
        hostname.includes(':') ||
        hostname.endsWith('.local') ||
        hostname === 'localhost' ||
        isIP(hostname)
    ) {
        throw new Error('Redirect destination is not an allowed public hostname');
    }

    if (!isValidDomain(hostname)) {
        throw new Error('Invalid redirect hostname');
    }

    const resolved = await resolvePublicAddresses(hostname);

    if (resolved.public.length === 0) {
        throw new Error('Redirect hostname has no publicly routable IP address');
    }

    return resolved.public[0];
}

async function probeWithRedirects(domain, initialAddress, initialProtocol) {
    let currentUrl = new URL(`${initialProtocol}//${domain}/`);
    let currentAddress = initialAddress;
    const redirectChain = [];

    for (let attempt = 0; attempt <= MAX_REDIRECTS; attempt++) {
        const response = await fetchPage(currentUrl, currentAddress);

        if (
            !REDIRECT_STATUSES.includes(response.statusCode) ||
            !response.headers.location
        ) {
            return { ...response, finalUrl: currentUrl.href, redirectChain };
        }

        if (attempt === MAX_REDIRECTS) {
            throw new Error('Maximum redirect limit reached');
        }

        const nextUrl = new URL(response.headers.location, currentUrl);

        if (!['http:', 'https:'].includes(nextUrl.protocol)) {
            throw new Error('Unsupported redirect protocol');
        }

        if (nextUrl.username || nextUrl.password) {
            throw new Error('Redirects containing credentials are not allowed');
        }

        if (
            (nextUrl.protocol === 'https:' && nextUrl.port && nextUrl.port !== '443') ||
            (nextUrl.protocol === 'http:' && nextUrl.port && nextUrl.port !== '80')
        ) {
            throw new Error('Redirect to a non-standard port is not allowed');
        }

        if (currentUrl.protocol === 'https:' && nextUrl.protocol !== 'https:') {
            throw new Error('HTTPS-to-HTTP redirect blocked');
        }

        const destinationHost = nextUrl.hostname.toLowerCase();

        if (!isWithinDomain(destinationHost, domain.toLowerCase())) {
            throw new Error('Redirect to a hostname outside the original domain was blocked');
        }

        const nextAddress = await resolvePublicRedirectHost(destinationHost);

        redirectChain.push({
            from: currentUrl.href,
            to: nextUrl.href,
            statusCode: response.statusCode
        });

        currentUrl = nextUrl;
        currentAddress = nextAddress;
    }

    throw new Error('Redirect processing failed');
}

export function analyzeTechnologies(headers, body) {
    const detected = [];

    const server = String(headers.server || '');
    const poweredBy = String(headers['x-powered-by'] || '');
    const generator = String(headers['x-generator'] || '');
    const cookies = String(headers['set-cookie'] || '');

    const content = `${body} ${generator} ${cookies}`;
    const lowerBody = body.toLowerCase();

    function add(name, category, evidence, confidence = 'High') {
        if (!detected.some(item => item.name === name)) {
            detected.push({ name, category, confidence, evidence });
        }
    }

    // Web servers
    if (/nginx/i.test(server)) add('Nginx', 'Web Server', `Server header: ${server}`);
    if (/apache/i.test(server)) add('Apache', 'Web Server', `Server header: ${server}`);
    if (/microsoft-iis/i.test(server)) add('Microsoft IIS', 'Web Server', `Server header: ${server}`);

    // CDN and infrastructure
    if (/cloudflare/i.test(server) || headers['cf-ray'] || headers['cf-cache-status']) {
        add('Cloudflare', 'CDN / Infrastructure', 'Cloudflare response headers');
    }

    if (headers['x-amz-cf-id'] || headers['x-amz-cf-pop']) {
        add('Amazon CloudFront', 'CDN / Infrastructure', 'Amazon CloudFront response headers');
    }

    if (headers['x-fastly-request-id']) {
        add('Fastly', 'CDN / Infrastructure', 'Fastly response header');
    }

    if (headers['x-akamai-transformed']) {
        add('Akamai', 'CDN / Infrastructure', 'Akamai response header');
    }

    // CMS
    if (/wp-content|wp-includes|wp-json/i.test(body)) {
        add('WordPress', 'CMS', 'WordPress paths found in HTML');
    }

    if (/Drupal\.settings|\/sites\/default\/files/i.test(body)) {
        add('Drupal', 'CMS', 'Drupal-specific HTML patterns');
    }

    if (/\/media\/system\/js\/|option=com_content/i.test(body)) {
        add('Joomla', 'CMS', 'Joomla-specific HTML patterns');
    }

    // Frameworks
    if (/__NEXT_DATA__|\/_next\/static\//i.test(body)) {
        add('Next.js', 'Framework', 'Next.js HTML or asset pattern');
    }

    if (
        /data-reactroot|__REACT_DEVTOOLS_GLOBAL_HOOK__|react-dom/i.test(body) ||
        /react\.production\.min\.js/i.test(body)
    ) {
        add('React', 'Framework', 'React-specific HTML or script pattern', 'Medium');
    }

    if (/data-v-[a-f0-9]{4,}|__VUE__/i.test(body)) {
        add('Vue.js', 'Framework', 'Vue-specific HTML pattern', 'Medium');
    }

    if (/ng-version=|ng-version="/i.test(body)) {
        add('Angular', 'Framework', 'Angular version attribute');
    }

    if (/laravel_session|laravel_cookie/i.test(cookies)) {
        add('Laravel', 'Framework', 'Laravel session cookie');
    }

    // JavaScript libraries
    if (/jquery(?:\.min)?\.js|jquery\/[0-9.]+/i.test(body)) {
        add('jQuery', 'JavaScript Library', 'jQuery script reference');
    }

    if (/bootstrap(?:\.min)?\.js|bootstrap(?:\.min)?\.css/i.test(body)) {
        add('Bootstrap', 'CSS / UI Framework', 'Bootstrap asset reference', 'Medium');
    }

    // Languages and platforms
    if (/PHP/i.test(poweredBy) || /PHPSESSID/i.test(cookies)) {
        add('PHP', 'Programming Language', 'PHP response header or session cookie');
    }

    if (
        /ASP\.NET/i.test(poweredBy) ||
        /ASP\.NET_SessionId/i.test(cookies) ||
        headers['x-aspnet-version']
    ) {
        add('ASP.NET', 'Web Platform', 'ASP.NET response header or cookie');
    }

    if (/Express/i.test(poweredBy)) {
        add('Express.js', 'Framework', `X-Powered-By header: ${poweredBy}`);
    }

    // Additional HTML indicators
    if (/content="wordpress/i.test(content)) {
        add('WordPress', 'CMS', 'WordPress generator metadata', 'High');
    }

    if (/content="drupal/i.test(content)) {
        add('Drupal', 'CMS', 'Drupal generator metadata', 'High');
    }

    if (/shopify/i.test(lowerBody) || headers['x-shopify-stage']) {
        add('Shopify', 'E-commerce Platform', 'Shopify HTML or response indicator', 'Medium');
    }

    return detected;
}

export async function detectTechnologies(domain) {
    const resolved = await resolvePublicAddresses(domain);

    if (resolved.public.length === 0) {
        throw new HttpError(400, 'No publicly routable IP address was found.');
    }

    const errors = [];

    for (const address of resolved.public) {
        for (const protocol of ['https:', 'http:']) {
            try {
                const response = await probeWithRedirects(domain, address, protocol);
                const technologies = analyzeTechnologies(response.headers, response.body);

                return {
                    connection: {
                        protocol: new URL(response.finalUrl).protocol.replace(':', ''),
                        initialIpAddress: address.address,
                        httpStatus: response.statusCode,
                        finalUrl: response.finalUrl
                    },
                    redirects: {
                        total: response.redirectChain.length,
                        chain: response.redirectChain
                    },
                    totalDetected: technologies.length,
                    technologies
                };
            } catch (error) {
                errors.push(`${protocol}//${domain}: ${error.message}`);
            }
        }
    }

    throw new HttpError(502, 'Could not retrieve a public HTTP or HTTPS response.', {
        diagnostics: errors
    });
}

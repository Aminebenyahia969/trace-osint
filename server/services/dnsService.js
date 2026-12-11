import dns from 'node:dns/promises';

// Standard DNS records for a domain. Missing record types return [].
export async function lookupDnsRecords(domain) {
    const [A, AAAA, MX, NS, TXT] = await Promise.all([
        dns.resolve4(domain).catch(() => []),
        dns.resolve6(domain).catch(() => []),
        dns.resolveMx(domain).catch(() => []),
        dns.resolveNs(domain).catch(() => []),
        dns.resolveTxt(domain).catch(() => [])
    ]);

    return {
        A,
        AAAA,
        MX,
        NS,
        // TXT records arrive as chunk arrays; join chunks of each record.
        TXT: TXT.map(chunks => chunks.join(''))
    };
}

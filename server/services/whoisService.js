import whois from 'whois-json';

const NOT_AVAILABLE = 'Not available';

// Registries name the same field differently; take the first present.
function pick(record, keys) {
    for (const key of keys) {
        const value = record[key];

        if (value !== undefined && value !== null && String(value).trim() !== '') {
            return value;
        }
    }

    return NOT_AVAILABLE;
}

export async function lookupWhois(domain) {
    let timeout;

    try {
        const raw = await Promise.race([
            whois(domain, { follow: 3 }),

            new Promise((_, reject) => {
                timeout = setTimeout(() => {
                    reject(new Error('WHOIS request timed out'));
                }, 20000);
            })
        ]);

        // Some lookups return one record per server queried; merge them,
        // letting the most specific (last) server win.
        const record = Array.isArray(raw)
            ? Object.assign({}, ...raw.map(item => item?.data || item || {}))
            : raw || {};

        return {
            registrar: pick(record, ['registrar', 'registrarName', 'sponsoringRegistrar']),
            creationDate: pick(record, ['creationDate', 'createdDate', 'created', 'registered', 'registrationTime']),
            expirationDate: pick(record, [
                'registrarRegistrationExpirationDate',
                'registryExpiryDate',
                'expirationDate',
                'expiryDate',
                'expires',
                'paidTill'
            ]),
            updatedDate: pick(record, ['updatedDate', 'lastModified', 'lastUpdated', 'changed']),
            nameServers: pick(record, ['nameServer', 'nameServers', 'nserver']),
            domainStatus: pick(record, ['domainStatus', 'status']),
            dnssec: pick(record, ['dnssec'])
        };
    } finally {
        clearTimeout(timeout);
    }
}

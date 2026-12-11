// Terminal prompts for setup scripts. askHidden never echoes input.

export function ask(question) {
    return new Promise(resolve => {
        process.stdout.write(question);
        process.stdin.resume();
        process.stdin.setEncoding('utf8');
        process.stdin.once('data', data => {
            process.stdin.pause();
            resolve(String(data).trim());
        });
    });
}

// Reads a line without echoing it.
export function askHidden(question) {
    return new Promise((resolve, reject) => {
        const stdin = process.stdin;

        if (!stdin.isTTY) return reject(new Error('Run this script in an interactive terminal.'));

        process.stdout.write(question);
        stdin.setRawMode(true);
        stdin.resume();
        stdin.setEncoding('utf8');

        let value = '';

        const onData = chunk => {
            for (const char of chunk) {
                if (char === '\r' || char === '\n') {
                    stdin.setRawMode(false);
                    stdin.pause();
                    stdin.removeListener('data', onData);
                    process.stdout.write('\n');
                    return resolve(value);
                }

                if (char === '\u0003') {
                    stdin.setRawMode(false);
                    process.stdout.write('\n');
                    process.exit(130);
                }

                if (char === '\u0008' || char === '\u007f') value = value.slice(0, -1);
                else if (char >= ' ') value += char;
            }
        };

        stdin.on('data', onData);
    });
}

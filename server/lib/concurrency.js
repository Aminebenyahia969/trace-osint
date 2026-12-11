// Runs task over items with at most `limit` running at once,
// preserving result order.
export async function runWithConcurrency(items, limit, task) {
    const results = new Array(items.length);
    let currentIndex = 0;

    async function worker() {
        while (true) {
            const index = currentIndex++;

            if (index >= items.length) return;

            results[index] = await task(items[index]);
        }
    }

    const workers = Array.from(
        { length: Math.min(limit, items.length) },
        () => worker()
    );

    await Promise.all(workers);

    return results;
}

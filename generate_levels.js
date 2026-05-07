const fs = require('fs');
const readline = require('readline');

async function process() {
    console.log('Starting processing...');

    const dictionaryPath = 'words_alpha.txt';
    const lexiPath = 'Lexi.txt';
    const outputPath = 'levels.js';

    // 1. Load and pre-process dictionary
    console.log('Loading dictionary...');
    const dictionary = [];
    const dictStream = fs.createReadStream(dictionaryPath);
    const rlDict = readline.createInterface({
        input: dictStream,
        crlfDelay: Infinity
    });

    for await (const line of rlDict) {
        const word = line.trim().toUpperCase();
        if (word.length >= 3 && word.length <= 8) {
            dictionary.push({
                word: word,
                counts: getLetterCounts(word)
            });
        }
    }
    console.log(`Dictionary loaded: ${dictionary.length} words.`);

    // 2. Process target words and write output
    const outputStream = fs.createWriteStream(outputPath);
    // Use a promise to wait for the header to be written
    await new Promise((resolve, reject) => {
        outputStream.write('window.RAW_LEVELS = [\n', (err) => {
            if (err) reject(err);
            else resolve();
        });
    });

    const lexiStream = fs.createReadStream(lexiPath);
    const rlLexi = readline.createInterface({
        input: lexiStream,
        crlfDelay: Infinity
    });

    let levelCount = 0;
    for await (const line of rlLexi) {
        const trimmedLine = line.trim();
        if (!trimmedLine) continue;

        // Extract word from "1. WORD"
        const match = trimmedLine.match(/^\d+\.\s+(.+)$/);
        if (!match) {
            console.warn(`Could not parse line: ${trimmedLine}`);
            continue;
        }

        const targetWord = match[1].trim().toUpperCase();
        const targetCounts = getLetterCounts(targetWord);

        const poolSet = new Set();
        for (const dictEntry of dictionary) {
            if (canForm(dictEntry.counts, targetCounts)) {
                poolSet.add(dictEntry.word);
            }
        }

        const pool = Array.from(poolSet);

        // Sort pool: length descending, then alphabetically
        pool.sort((a, b) => {
            if (a.length !== b.length) {
                return b.length - a.length;
            }
            return a.localeCompare(b);
        });

        levelCount++;
        const levelObj = {
            level: levelCount,
            letters: targetWord.split(''),
            pool: pool
        };

        let chunk = '';
        if (levelCount > 1) {
            chunk += ',\n';
        }
        chunk += JSON.stringify(levelObj);

        if (!outputStream.write(chunk)) {
            await new Promise(resolve => outputStream.once('drain', resolve));
        }

        if (levelCount % 500 === 0) {
            console.log(`Processed ${levelCount} levels...`);
        }
    }

    await new Promise((resolve, reject) => {
        outputStream.write('\n];\n', (err) => {
            if (err) reject(err);
            else resolve();
        });
    });

    outputStream.end();

    await new Promise(resolve => outputStream.on('finish', resolve));
    console.log(`Finished! Total levels: ${levelCount}`);
}

function getLetterCounts(word) {
    const counts = {};
    for (const char of word) {
        counts[char] = (counts[char] || 0) + 1;
    }
    return counts;
}

function canForm(wordCounts, targetCounts) {
    for (const char in wordCounts) {
        if (!targetCounts[char] || wordCounts[char] > targetCounts[char]) {
            return false;
        }
    }
    return true;
}

process().catch(err => {
    console.error(err);
    process.exit(1);
});

const fs = require('fs');
const readline = require('readline');

async function process() {
    console.log('Starting processing...');

    const dictionaryPath = 'words_alpha.txt';
    const meaningsPath = 'dictionary.json';
    const lexiPath = 'Lexi.txt';
    const outputPath = 'levels.js';

    // 1. Load meanings dictionary
    console.log('Loading meanings dictionary...');
    let wordMeaningsDict = {};
    if (fs.existsSync(meaningsPath)) {
        wordMeaningsDict = JSON.parse(fs.readFileSync(meaningsPath, 'utf8'));
        // Normalize keys to uppercase
        const normalized = {};
        for (const word in wordMeaningsDict) {
            normalized[word.toUpperCase()] = wordMeaningsDict[word];
        }
        wordMeaningsDict = normalized;
        console.log(`Meanings dictionary loaded: ${Object.keys(wordMeaningsDict).length} words.`);
    } else {
        console.warn('dictionary.json not found. Meanings will be empty.');
    }

    // 2. Load and pre-process word list (for pool generation)
    console.log('Loading word list...');
    const poolDictionary = [];
    const dictStream = fs.createReadStream(dictionaryPath);
    const rlDict = readline.createInterface({
        input: dictStream,
        crlfDelay: Infinity
    });

    for await (const line of rlDict) {
        const word = line.trim().toUpperCase();
        if (word.length >= 3 && word.length <= 8) {
            poolDictionary.push({
                word: word,
                counts: getLetterCounts(word)
            });
        }
    }
    console.log(`Word list loaded: ${poolDictionary.length} words.`);

    // 3. Process target words and write output
    const outputStream = fs.createWriteStream(outputPath);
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

    const usedWords = new Set();
    let levelCount = 0;

    for await (const line of rlLexi) {
        const trimmedLine = line.trim();
        if (!trimmedLine) continue;

        const match = trimmedLine.match(/^\d+\.\s+(.+)$/);
        if (!match) continue;

        const targetWord = match[1].trim().toUpperCase();
        usedWords.add(targetWord);

        const targetCounts = getLetterCounts(targetWord);
        const poolSet = new Set();
        for (const dictEntry of poolDictionary) {
            if (canForm(dictEntry.counts, targetCounts)) {
                poolSet.add(dictEntry.word);
                usedWords.add(dictEntry.word);
            }
        }

        const pool = Array.from(poolSet);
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

        let chunk = (levelCount > 1 ? ',\n' : '') + JSON.stringify(levelObj);
        if (!outputStream.write(chunk)) {
            await new Promise(resolve => outputStream.once('drain', resolve));
        }

        if (levelCount % 500 === 0) {
            console.log(`Processed ${levelCount} levels...`);
        }
    }

    await new Promise((resolve) => outputStream.write('\n];\n\n', resolve));

    // 4. Write word meanings
    console.log(`Writing meanings for ${usedWords.size} unique words...`);
    outputStream.write('window.WORD_MEANINGS = {\n');

    const usedWordsArray = Array.from(usedWords).sort();
    let first = true;
    for (const word of usedWordsArray) {
        if (wordMeaningsDict[word]) {
            const definition = wordMeaningsDict[word].replace(/"/g, '\\"').replace(/\n/g, ' ');
            const line = (first ? '' : ',\n') + `  "${word}": "${definition}"`;
            if (!outputStream.write(line)) {
                await new Promise(resolve => outputStream.once('drain', resolve));
            }
            first = false;
        }
    }

    outputStream.write('\n};\n');
    outputStream.end();

    await new Promise(resolve => outputStream.on('finish', resolve));
    console.log(`Finished! Total levels: ${levelCount}, Unique words: ${usedWords.size}`);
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

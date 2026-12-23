export function normalizeWord(word) {
  return word
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z0-9']/g, '')
    .replace(/^'+|'+$/g, '');
}

export function tokenizeDisplay(text) {
  return text
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const matrix = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i++) matrix[i][0] = i;
  for (let j = 0; j <= b.length; j++) matrix[0][j] = j;

  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost
      );
    }
  }
  return matrix[a.length][b.length];
}

function wordsMatch(targetNorm, spokenNorm) {
  if (!targetNorm || !spokenNorm) return 'miss';
  if (targetNorm === spokenNorm) return 'exact';
  // Common contraction equivalence
  const contractions = {
    "we're": 'were',
    "i've": 'ive',
    "i'm": 'im',
    "it's": 'its',
    "that's": 'thats',
    "don't": 'dont',
    "haven't": 'havent',
    "can't": 'cant',
    "won't": 'wont',
    "you're": 'youre',
    "let's": 'lets',
  };
  if (contractions[targetNorm] === spokenNorm || contractions[spokenNorm] === targetNorm) {
    return 'exact';
  }
  const dist = levenshtein(targetNorm, spokenNorm);
  const maxLen = Math.max(targetNorm.length, spokenNorm.length);
  if (maxLen >= 4 && dist <= 1) return 'close';
  if (maxLen >= 7 && dist <= 2) return 'close';
  return 'miss';
}

/**
 * Aligns target tokens against spoken transcript tokens using dynamic programming.
 */
export function evaluateAttempt(targetText, spokenText, durationSeconds = 0, targetWpmRange = [115, 160]) {
  const targetDisplay = tokenizeDisplay(targetText);
  const spokenDisplay = tokenizeDisplay(spokenText);
  const targetNorm = targetDisplay.map(normalizeWord);
  const spokenNorm = spokenDisplay.map(normalizeWord);

  const m = targetNorm.length;
  const n = spokenNorm.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const matchType = wordsMatch(targetNorm[i - 1], spokenNorm[j - 1]);
      if (matchType !== 'miss') {
        dp[i][j] = dp[i - 1][j - 1] + (matchType === 'exact' ? 2 : 1.5);
      } else {
        dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
  }

  // Backtrack alignment
  const tokens = [];
  let i = m;
  let j = n;
  let exactCount = 0;
  let closeCount = 0;

  while (i > 0 || j > 0) {
    if (i > 0 && j > 0) {
      const matchType = wordsMatch(targetNorm[i - 1], spokenNorm[j - 1]);
      const matchGain = matchType === 'exact' ? 2 : matchType === 'close' ? 1.5 : -Infinity;
      if (matchType !== 'miss' && dp[i][j] === dp[i - 1][j - 1] + matchGain) {
        if (matchType === 'exact') exactCount += 1;
        else closeCount += 1;
        tokens.push({
          word: targetDisplay[i - 1],
          spoken: spokenDisplay[j - 1],
          status: matchType,
        });
        i -= 1;
        j -= 1;
        continue;
      }
    }
    if (i > 0 && (j === 0 || dp[i - 1][j] >= dp[i][j - 1])) {
      tokens.push({
        word: targetDisplay[i - 1],
        spoken: null,
        status: 'miss',
      });
      i -= 1;
    } else {
      j -= 1;
    }
  }

  tokens.reverse();

  const rawScore = m === 0 ? 0 : ((exactCount + closeCount * 0.72) / m) * 100;
  const score = Math.round(Math.min(100, Math.max(0, rawScore)));
  const wpm =
    durationSeconds >= 1.5 && spokenDisplay.length > 0
      ? Math.round((spokenDisplay.length / durationSeconds) * 60)
      : null;

  const missedWords = tokens
    .filter((t) => t.status === 'miss')
    .map((t) => t.word.replace(/^[^a-zA-Z]+|[^a-zA-Z]+$/g, ''));

  let feedback = '';
  if (score >= 92) {
    feedback = 'Crisp and natural delivery. Try increasing speed slightly or turning off the text hint.';
  } else if (score >= 76) {
    feedback = `Strong rhythm! Give extra clarity to: ${missedWords.slice(0, 3).join(', ') || 'your word endings'}.`;
  } else if (score >= 50) {
    feedback = `Good start—listen once at 0.75× speed, then focus on: ${missedWords.slice(0, 3).join(', ')}.`;
  } else {
    feedback = 'Take it slowly phrase by phrase. Play the model audio first and shadow along with it.';
  }

  let paceLabel = 'Measured';
  if (wpm) {
    if (wpm < targetWpmRange[0] - 12) paceLabel = 'Unrushed';
    else if (wpm > targetWpmRange[1] + 20) paceLabel = 'Brisk';
    else paceLabel = 'Natural pace';
  }

  return {
    score,
    exactCount,
    closeCount,
    totalWords: m,
    tokens,
    wpm,
    paceLabel,
    feedback,
    missedWords,
  };
}

export function evaluateRoleplayTurn(transcript, keywords = []) {
  const words = tokenizeDisplay(transcript).map(normalizeWord).filter(Boolean);
  const wordSet = new Set(words);
  const matched = keywords.filter((kw) => wordSet.has(normalizeWord(kw)));
  const wordCount = words.length;

  let score = 0;
  if (wordCount === 0) return { score: 0, matched: [], feedback: 'Try speaking or typing a short reply.' };

  const lengthScore = Math.min(1, wordCount / 10) * 45;
  const keywordTarget = Math.min(3, Math.max(1, Math.ceil(keywords.length * 0.25)));
  const keywordScore = Math.min(1, matched.length / keywordTarget) * 55;
  score = Math.round(lengthScore + keywordScore);

  let feedback = '';
  if (score >= 85) {
    feedback = 'Natural, complete reply that keeps the conversation flowing effortlessly.';
  } else if (score >= 60) {
    feedback = 'Solid answer! Adding one more specific detail makes your response even stronger.';
  } else {
    feedback = 'Nice attempt. Try using a full sentence—toggle the hint below if you want a starter.';
  }

  return { score, matched, wordCount, feedback };
}

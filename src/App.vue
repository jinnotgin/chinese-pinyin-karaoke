<template>
	<div class="karaoke-app">
		<h1>Chinese Karaoke Lyrics</h1>

		<!-- API Key Toggle -->
		<div class="api-key-toggle">
			<button @click="showApiKeyInput = !showApiKeyInput" class="toggle-api-key-button">
				{{ showApiKeyInput ? 'Hide' : 'Configure' }} API Key
			</button>
		</div>

		<!-- API Key Input (Conditional) -->
		<div v-if="showApiKeyInput" class="api-key-section">
			<label for="gemini-key">Gemini API Key:</label>
			<input id="gemini-key" type="password" v-model="geminiApiKey"
				placeholder="Enter key for cloud processing/query guessing/pinyin enhancement" />
			<p class="api-key-notice">
				Attempts local processing first. API key needed for cloud fallback, complex lyrics, Pinyin query guessing, or
				Pinyin enhancement. Stored locally, sent only to Google Gemini.
			</p>
		</div>

		<!-- Search Section -->
		<div class="search-section">
			<div class="search-input-wrapper">
				<input type="text" v-model="searchQuery" @keyup.enter="handleUserTriggerSearch"
					placeholder="Search song (e.g. 七里香, qi li xiang, Jay Chou)" ref="searchInput" />
				<button v-if="searchQuery" @click="clearSearchQuery" class="clear-search-button" title="Clear search"
					type="button">✕</button>
			</div>
			<button @click="handleUserTriggerSearch"
				:disabled="isLoadingSearch || isLoadingGuess || !searchQuery || isLoadingLyrics || isLoadingConversion || isLoadingEnrichment">
				<span v-if="isLoadingGuess">Thinking...</span>
				<span v-else-if="isLoadingSearch">Searching...</span>
				<span v-else>Search</span>
			</button>
		</div>

		<!-- Status Messages Below Search (Guessing/Searching) -->
		<div v-if="(isLoadingGuess || (isLoadingSearch && !isLoadingGuess) || guessedSearchQuery) && !selectedSong"
			class="status-messages status-messages-top">
			<!-- Search Guess Feedback -->
			<div v-if="isLoadingGuess && !isLoadingSearch" class="loading">Thinking...</div>
			<div v-if="guessedSearchQuery && !isLoadingSearch && !isLoadingGuess" class="search-guess-feedback">
				Showing results for "<b>{{ guessedSearchQuery }}</b>".
				Search for "<button @click="searchOriginalQuery" class="link-button">{{ originalSearchQuery }}</button>"
				instead?
			</div>
			<!-- LRCLib Search Loading (only if not guessing) -->
			<div v-if="isLoadingSearch && !isLoadingGuess" class="loading">Searching lyrics database...</div>
		</div>

		<!-- NO RESULTS MESSAGE AREA -->
		<div
			v-if="noResultsFoundMessage && !searchResults.length && !selectedSong && !isLoadingSearch && !isLoadingGuess && !isLoadingLyrics && !isLoadingConversion && !isLoadingEnrichment"
			class="no-results-message status-messages">
			<div class="error"> <!-- Use error styling -->
				{{ noResultsFoundMessage }}
			</div>
		</div>

		<!-- Search Results -->
		<div v-if="searchResults.length > 0 && !selectedSong" class="search-results">
			<h2>Search Results:</h2>
			<ul>
				<li v-for="result in searchResults" :key="result.id">
					<button @click="selectSong(result)"
						:disabled="isLoadingLyrics || isLoadingConversion || isLoadingSearch || isLoadingGuess || isLoadingEnrichment">
						{{ result.trackName }} - {{ result.artistName }} ({{ formatDuration(result.duration) }})
					</button>
				</li>
			</ul>
		</div>

		<!-- Selected Song & Lyrics -->
		<div
			v-if="selectedSong && ((processedLyrics && processedLyrics.lines) || selectedSong.instrumental || isLoadingConversion || isLoadingLyrics || isLoadingEnrichment)"
			class="lyrics-display">
			<div class="song-header">
				<button @click="goBackToSearch" class="back-button">← Back</button>
				<button @click="refreshLyrics" class="refresh-button"
					:disabled="isLoadingLyrics || isLoadingConversion || isLoadingGuess || isLoadingEnrichment">
					↻ Refresh
				</button>
			</div>
			<h2>{{ selectedSong.trackName }}</h2>
			<h3>{{ selectedSong.artistName }}</h3>
			<span><em>{{ selectedSong.albumName }} ({{ formatDuration(selectedSong.duration) }})</em></span>

			<!-- Display logic -->
			<div v-if="processedLyrics && processedLyrics.lines && processedLyrics.lines.length > 0" class="lyrics-content">

				<!-- Render Chinese Lyrics with Pinyin AND Singer Tags -->
				<div v-if="processedLyrics.isChinese" class="lyrics-chinese">
					<div v-for="(line, lineIndex) in processedLyrics.lines" :key="`line-${lineIndex}`" class="lyrics-line">
						<span v-if="line.singerTag" class="singer-tag">
							{{ line.singerTag }}
						</span>
						<span v-for="(item, itemIndex) in line.items" :key="`item-${lineIndex}-${itemIndex}`"
							class="char-pinyin-pair">
							<span class="pinyin">{{ item.pinyin || ' ' }}</span>
							<span class="char">{{ item.char }}</span>
						</span>
						<span v-if="!line.singerTag && line.items.length === 0 && line.originalText === ''"
							class="char-pinyin-pair">
							<span class="pinyin"> </span>
							<span class="char"> </span>
						</span>
					</div>
				</div>

				<!-- Render English/Other/Fallback Lyrics -->
				<div v-else class="lyrics-plain">
					<p v-for="(line, index) in processedLyrics.lines" :key="`plain-line-${index}`">
						{{ (line.originalText != null && line.originalText !== '') ? line.originalText : ' ' }}
					</p>
				</div>
			</div>
			<!-- Instrumental -->
			<div v-else-if="selectedSong.instrumental && !isLoadingLyrics && !isLoadingConversion && !isLoadingEnrichment">
				<p><i>(Instrumental)</i></p>
			</div>
			<!-- No lyrics found -->
			<div
				v-else-if="!isLoadingLyrics && !isLoadingConversion && !isLoadingEnrichment && !selectedSong.instrumental && (!processedLyrics || processedLyrics.lines.length === 0)">
				<p><i>No lyrics found or available for processing.</i></p>
			</div>
		</div>

		<!-- Search History -->
		<div v-if="searchHistory.length > 0 && !selectedSong" class="search-history">
			<h2>Search History</h2>
			<ul>
				<li v-for="(item, index) in searchHistory" :key="item.id" class="history-item">
					<button @click="selectFromHistory(item)"
						:disabled="isLoadingLyrics || isLoadingConversion || isLoadingSearch || isLoadingGuess || isLoadingEnrichment"
						class="history-select-button">
						{{ item.trackName }} - {{ item.artistName }}
					</button>
					<button @click="removeHistoryItem(index)" title="Remove from history"
						:disabled="isLoadingLyrics || isLoadingConversion || isLoadingSearch || isLoadingGuess || isLoadingEnrichment"
						class="history-remove-button">
						✕
					</button>
				</li>
			</ul>
			<button @click="clearHistory" v-if="searchHistory.length > 0" class="clear-history-button">Clear History</button>
		</div>


		<!-- Status Message Area (Bottom - Loading/Conversion/Enrichment/Errors) -->
		<div v-if="isLoadingLyrics || isLoadingConversion || isLoadingEnrichment || errorMessage"
			class="status-messages status-messages-bottom">
			<!-- Loading messages -->
			<div v-if="isLoadingLyrics" class="loading">Loading lyrics...</div>
			<div v-if="isLoadingConversion" class="loading">
				Processing lyrics... {{ conversionProgress }}
			</div>
			<!-- ADDED: Enrichment Loading -->
			<div v-if="isLoadingEnrichment" class="loading">
				Enhancing Pinyin... {{ enrichmentProgress }}
			</div>
			<!-- General Error Message (excluding 'no results') -->
			<div v-if="errorMessage && !isLoadingEnrichment" class="error">{{ errorMessage }}</div>
			<!-- Hide general error during enrichment if desired -->
			<div v-if="errorMessage && isLoadingEnrichment" class="loading"> <!-- Show enrichment errors as loading style -->
				Enhancing Pinyin... {{ enrichmentProgress }} (Error: {{ errorMessage }})
			</div>
		</div>

		<!-- Bottom Buttons Area -->
		<div v-if="selectedSong && !isLoadingSearch && !isLoadingLyrics && !isLoadingConversion && !isLoadingEnrichment"
			class="bottom-buttons-area">
			<button @click="goBackToSearch" class="back-button">
				← Back
			</button>
			<button @click="scrollToTop" class="back-to-top-button">
				↑ Back to Top
			</button>
		</div>

		<!-- Footer -->
		<footer class="app-footer">
			<p>Created by <a href="https://linjin.me" target="_blank">Jin</a>, 2025, using Gemini 2.5 Pro Preview 03-25.</p>
			<p>Powered by: LRCLIB API, Gemini Flash 2.0, OpenCC-JS, tiny-pinyin.</p>
		</footer>

	</div> <!-- End .karaoke-app -->
</template>

<script setup>
import { ref, onMounted, onUnmounted, watch, nextTick, toRaw } from 'vue';
import * as OpenCC from 'opencc-js'; // Ensure OpenCC is installed: npm install opencc-js
import pinyin from 'tiny-pinyin';   // Ensure tiny-pinyin is installed: npm install tiny-pinyin

// --- Reactive State ---
const geminiApiKey = ref('');
const searchInput = ref(null);
const searchQuery = ref('');
const searchResults = ref([]);
const selectedSong = ref(null);
const processedLyrics = ref(null);
const searchHistory = ref([]);
const showApiKeyInput = ref(false);
const originalSearchQuery = ref('');
const guessedSearchQuery = ref('');
const noResultsFoundMessage = ref('');
const lastSearchedQuery = ref('');

const isLoadingSearch = ref(false);
const isLoadingLyrics = ref(false);
const isLoadingConversion = ref(false); // Local conversion or Gemini fallback
const isLoadingGuess = ref(false);
const isLoadingEnrichment = ref(false); // *** NEW: For Gemini Pinyin enhancement ***
const conversionProgress = ref('');
const enrichmentProgress = ref(''); // *** NEW: Progress for enhancement ***
const errorMessage = ref('');

// --- Abort Controller ---
const currentAbortController = ref(null);

// --- Constants ---
const LRCLIB_BASE_URL = 'https://lrclib.net';
const GEMINI_API_URL_STREAMING = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:streamGenerateContent';  // DO NOT CHANGE MODEL/VERSION
const GEMINI_API_URL_NON_STREAMING = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent';  // DO NOT CHANGE MODEL/VERSION
const CHINESE_REGEX = /[\u4E00-\u9FFF\u3400-\u4DBF]/;
const SINGER_TAG_REGEX = /^(\[[^\]]+?\]:?\s*)/;
const MAX_HISTORY = 20;
const API_INPUT_CHUNK_SIZE = 20;
const ENRICHMENT_CHUNK_SIZE = 25; // Can be slightly larger for just Pinyin

// --- Local Conversion ---
let openccConverter = null;
let openccS2TConverter = null;

// --- Gemini Schemas ---
// For Lyrics Processing (Fallback)
const GEMINI_LYRICS_SCHEMA = { type: "OBJECT", properties: { lines: { type: "ARRAY", description: "An array where each element represents a line from the original lyrics chunk.", items: { type: "OBJECT", description: "Represents a single line with its singer tag (if any), characters, and corresponding pinyin.", properties: { singerTag: { type: "STRING", nullable: true, description: "The identified singer/speaker tag (e.g., '[MALE]', '[DUET]', '[John]:') found EXACTLY at the beginning of the line, including brackets and any trailing colon. Should be null if no such tag is detected at the very start." }, chars: { type: "ARRAY", description: "An array of single characters (Simplified Chinese or original non-Chinese) for the *lyric portion* of the line (excluding the singer tag). Preserve original case for non-Chinese. Each element must be a single character string.", items: { type: "STRING" } }, pinyins: { type: "ARRAY", description: "An array of Hanyu Pinyin strings (without tone marks) corresponding to the characters in the 'chars' array. Use null for non-Chinese characters or punctuation/symbols. This array MUST have the same length as the 'chars' array.", items: { type: "STRING", nullable: true } } }, required: ["singerTag", "chars", "pinyins"] } } }, required: ["lines"] };

// For Query Guessing
const GEMINI_GUESS_SCHEMA = { type: "OBJECT", properties: { guessed_traditional_chinese_title: { type: "STRING", nullable: true, description: "If the input query appears to be pinyin, an English name, or a fragment primarily related to a Chinese song TITLE, provide the most likely full song title in Traditional Chinese characters. Return null if no reasonable song title guess can be made, or if the input seems to be only an artist." }, guessed_traditional_chinese_artist: { type: "STRING", nullable: true, description: "If the input query appears to be pinyin, an English name, or a fragment primarily related to a Chinese ARTIST name, provide the most likely full artist name in Traditional Chinese characters. Return null if no reasonable artist guess can be made, or if the input seems to be only a song title." }, original_query: { type: "STRING", description: "The original input query, returned verbatim." } }, required: ["guessed_traditional_chinese_title", "guessed_traditional_chinese_artist", "original_query"] };

// *** NEW: Schema for Pinyin Enrichment ***
const GEMINI_PINYIN_SCHEMA = {
	type: "OBJECT",
	properties: {
		lines: {
			type: "ARRAY",
			description: "An array mirroring the input lines chunk. Each element corresponds to one input line.",
			items: {
				type: "OBJECT",
				description: "Contains the Pinyin for a single line.",
				properties: {
					pinyins: {
						type: "ARRAY",
						description: "An array of Hanyu Pinyin strings (WITHOUT tone marks, e.g., 'wo', 'ai', 'ni') corresponding exactly to the sequence of characters in the original input line provided for this chunk. Use null for non-Chinese characters, punctuation, or whitespace. This array MUST have the same length as the number of characters in the corresponding input line.",
						items: {
							type: "STRING",
							nullable: true
						}
					}
				},
				required: ["pinyins"]
			}
		}
	},
	required: ["lines"]
};


// --- Utility Functions ---

function abortCurrentOperation(reason = 'User initiated abort') {
	if (currentAbortController.value) {
		console.log(`Aborting previous operation: ${reason}`);
		currentAbortController.value.abort(reason);
		currentAbortController.value = null;
	}
	// Reset all loading flags on abort
	isLoadingSearch.value = false;
	isLoadingLyrics.value = false;
	isLoadingConversion.value = false;
	isLoadingGuess.value = false;
	isLoadingEnrichment.value = false; // Reset new flag
	conversionProgress.value = '';
	enrichmentProgress.value = ''; // Reset new progress
	errorMessage.value = '';
	noResultsFoundMessage.value = '';
}

async function initializeOpenCC(type = 'tw2cn') {
	// Implementation unchanged...
	if (type === 'tw2cn' && !openccConverter) {
		try {
			conversionProgress.value = '(Initializing TW->CN converter...)';
			await nextTick();
			openccConverter = await OpenCC.Converter({ from: 'tw', to: 'cn' });
			console.log("OpenCC converter initialized (tw -> cn).");
			conversionProgress.value = ''; // Clear init message
		} catch (err) {
			console.error("Failed to initialize OpenCC (tw->cn):", err);
			errorMessage.value = "Failed to initialize local text converter (TW->CN).";
			openccConverter = null; // Ensure it's null on failure
			throw err; // Re-throw to signal failure
		}
	} else if (type === 'cn2t' && !openccS2TConverter) {
		try {
			console.log("Initializing CN->T converter...");
			await nextTick();
			openccS2TConverter = await OpenCC.Converter({ from: 'cn', to: 't' });
			console.log("OpenCC converter initialized (cn -> t).");
		} catch (err) {
			console.error("Failed to initialize OpenCC (cn->t):", err);
			errorMessage.value = "Failed to initialize local text converter (CN->T). Search might be less accurate.";
			openccS2TConverter = null; // Ensure it's null on failure
			// Don't throw, allow search to proceed with original query
		}
	}
}

async function tryLocalConversion(plainLyrics) {
	console.log("Attempting local conversion...");
	conversionProgress.value = ''; // Clear previous progress
	if (!pinyin.isSupported()) {
		console.warn("Tiny-pinyin not supported in this environment.");
		errorMessage.value = "Tiny-pinyin (local) not supported. Cloud fallback needed.";
		return null; // Signal failure: Can't do pinyin locally
	}

	try {
		await initializeOpenCC('tw2cn');
		if (!openccConverter) {
			errorMessage.value = "Failed to initialize TW->CN converter for local processing.";
			return null;
		}
	} catch (initErr) {
		// Error message already set in initializeOpenCC
		return null; // Initialization failed
	}

	try {
		conversionProgress.value = '(Converting to Simplified...)';
		await nextTick();
		const simplifiedLyrics = await openccConverter(plainLyrics);
		const lines = simplifiedLyrics.split('\n');
		const processedLines = [];
		const totalLines = lines.length;
		let charsProcessedCount = 0;
		const totalChars = simplifiedLyrics.length; // Approx total chars

		conversionProgress.value = `(Processing Pinyin 0/${totalLines} lines...)`;
		await nextTick();

		for (let i = 0; i < lines.length; i++) {
			if (currentAbortController.value?.signal?.aborted) {
				console.log("Local conversion aborted mid-process.");
				throw new DOMException('Local conversion aborted', 'AbortError');
			}

			const line = lines[i];
			let currentLineText = line;
			let singerTag = null;

			const tagMatch = currentLineText.match(SINGER_TAG_REGEX);
			if (tagMatch) {
				singerTag = tagMatch[1].trim();
				currentLineText = currentLineText.substring(tagMatch[0].length);
			}

			const items = [];
			for (const char of currentLineText) {
				let pinyinResult = null;
				if (CHINESE_REGEX.test(char)) {
					// Use tiny-pinyin WITHOUT tone marks initially for speed
					// Gemini will add tones later if enabled
					const result = pinyin.convertToPinyin(char, { toneType: 'none', type: 'string' });
					if (result !== char) {
						pinyinResult = String(result).toLowerCase(); // Store basic pinyin
					}
				}
				items.push({ char: char, pinyin: pinyinResult });
				charsProcessedCount++;
			}

			processedLines.push({
				items,
				singerTag,
				originalText: currentLineText // Store the text *after* tag removal
			});

			// Update progress based on lines or characters
			if ((i + 1) % 10 === 0 || i === totalLines - 1) {
				const progressPercent = totalChars > 0 ? Math.round((charsProcessedCount / totalChars) * 100) : 0;
				conversionProgress.value = `(Local Pinyin ${i + 1}/${totalLines} lines, ~${progressPercent}%)`;
				await nextTick();
			}
		}

		console.log("Local conversion successful.");
		return { isChinese: true, lines: processedLines };

	} catch (error) {
		if (error.name === 'AbortError') {
			console.log("Local conversion caught abort signal.");
			errorMessage.value = "Local conversion cancelled.";
		} else {
			console.error("Local conversion process failed:", error);
			errorMessage.value = `Local conversion failed: ${error.message}`;
		}
		return null; // Signal failure
	} finally {
		// Clear progress unless there was an error
		if (!errorMessage.value.includes('Local conversion failed') && !errorMessage.value.includes('cancelled')) {
			conversionProgress.value = ''; // Clear progress on success or abort
		}
	}
}

function clearSearchQuery() {
	// Implementation unchanged...
	searchQuery.value = '';
	nextTick(() => {
		searchInput.value?.focus();
	});
}

// --- API Functions (LRCLIB & Gemini) ---

async function getChineseTitleArtistGuess(query, apiKey, signal) {
	// Implementation unchanged...
	if (!apiKey) {
		console.warn("Gemini API Key not provided for query guessing.");
		return { guessedTitle: null, guessedArtist: null, originalQuery: query, aborted: false };
	}
	if (signal.aborted) {
		console.log("Query guessing aborted before start.");
		return { guessedTitle: null, guessedArtist: null, originalQuery: query, aborted: true };
	}

	console.log("Attempting query guess with Gemini for:", query);
	errorMessage.value = ''; // Clear previous errors

	const prompt = `
        Analyze the input query to determine if it represents a Chinese song title, a Chinese artist name, or related terms (like pinyin or English equivalents).
        Task:
        1. If the input seems like a Chinese song request (potentially in pinyin or English), guess the most likely full song TITLE in Traditional Chinese characters and put it in 'guessed_traditional_chinese_title'. If no reasonable song title guess can be made, set 'guessed_traditional_chinese_title' to null.
        2. If the input seems like a Chinese ARTIST name (potentially in pinyin or English), guess the most likely full artist name in Traditional Chinese characters and put it in 'guessed_traditional_chinese_artist'. If no reasonable artist name guess can be made, set 'guessed_traditional_chinese_artist' to null.
        3. It is possible for both fields to have values (e.g., if the query implies both) or for one or both to be null.
        4. If the input is already in Chinese characters, return null for both guess fields unless you are very confident it's a fragment that can be expanded.
        5. Return the original query verbatim in 'original_query'.
        Strictly adhere to the JSON schema provided. Only output the JSON object.

        Input Query: "${query}"
    `;

	const requestBody = {
		contents: [{ parts: [{ text: prompt }] }],
		generationConfig: {
			response_mime_type: "application/json",
			response_schema: GEMINI_GUESS_SCHEMA,
			temperature: 0.2
		},
		safetySettings: [
			{ category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_NONE" },
			{ category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_NONE" },
			{ category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold: "BLOCK_NONE" },
			{ category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_NONE" },
		]
	};
	const requestUrl = `${GEMINI_API_URL_NON_STREAMING}?key=${apiKey}`;

	try {
		const response = await fetch(requestUrl, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', },
			body: JSON.stringify(requestBody),
			signal: signal
		});

		if (!response.ok) {
			let errorBodyText = await response.text(); console.error("Gemini Guess Error Response Body:", errorBodyText);
			let errorJson = {}; try { errorJson = JSON.parse(errorBodyText); } catch (e) { /* ignore */ }
			const geminiMessage = errorJson.error?.message || 'Unknown error during guess';
			let friendlyMessage = `Gemini guess error (${response.status} ${response.statusText}). ${geminiMessage}`;
			throw new Error(friendlyMessage);
		}

		const data = await response.json();
		const candidate = data?.candidates?.[0];
		if (!candidate?.content?.parts?.[0]?.text) {
			const finishReason = candidate?.finishReason; const safetyRatings = candidate?.safetyRatings; const promptFeedback = data.promptFeedback;
			if (promptFeedback?.blockReason) throw new Error(`Gemini blocked guess prompt: ${promptFeedback.blockReason}`);
			if (safetyRatings?.some(r => r.blocked)) throw new Error(`Gemini blocked guess response due to safety settings (${safetyRatings.find(r => r.blocked)?.category || 'Unknown'}).`);
			if (finishReason && finishReason !== 'STOP') throw new Error(`Guess generation stopped unexpectedly: ${finishReason}`);
			throw new Error("Invalid response structure from Gemini guess API.");
		}

		const jsonText = candidate.content.parts[0].text.trim();
		let cleanedJsonText = jsonText; if (cleanedJsonText.startsWith('```json')) cleanedJsonText = cleanedJsonText.substring(7).trimStart(); if (cleanedJsonText.endsWith('```')) cleanedJsonText = cleanedJsonText.substring(0, cleanedJsonText.length - 3).trimEnd();
		const result = JSON.parse(cleanedJsonText);

		if (result && typeof result.original_query === 'string' && (result.guessed_traditional_chinese_title === null || typeof result.guessed_traditional_chinese_title === 'string') && (result.guessed_traditional_chinese_artist === null || typeof result.guessed_traditional_chinese_artist === 'string')) {
			const guessedTitle = result.guessed_traditional_chinese_title || null; const guessedArtist = result.guessed_traditional_chinese_artist || null;
			console.log("Gemini guess result:", { guessedTitle, guessedArtist });
			return { guessedTitle, guessedArtist, originalQuery: result.original_query, aborted: false };
		} else { throw new Error("Parsed JSON from guess API missing required fields or has incorrect types."); }

	} catch (error) {
		if (error.name === 'AbortError') {
			console.log('Gemini guess fetch aborted.');
			return { guessedTitle: null, guessedArtist: null, originalQuery: query, aborted: true };
		} else {
			console.error('Error getting Gemini query guess:', error);
			errorMessage.value = `Failed to get query guess: ${error.message}`;
			return { guessedTitle: null, guessedArtist: null, originalQuery: query, aborted: false };
		}
	}
}

async function searchSongs(queryToSearch) {
	// Implementation unchanged...
	if (!queryToSearch) return;
	isLoadingSearch.value = true;
	errorMessage.value = '';
	noResultsFoundMessage.value = '';

	const signal = currentAbortController.value?.signal;
	if (!signal) {
		console.warn("No abort signal available for searchSongs call.");
		const tempController = new AbortController(); signal = tempController.signal;
	}

	try {
		const url = `${LRCLIB_BASE_URL}/api/search?q=${encodeURIComponent(queryToSearch)}`;
		console.log("Searching LRCLIB with query:", queryToSearch);
		const response = await fetch(url, { signal });

		if (!response.ok) { throw new Error(`LRCLIB search failed: ${response.statusText} (Status: ${response.status})`); }
		const data = await response.json();

		if (!signal.aborted) {
			if (queryToSearch === lastSearchedQuery.value) {
				searchResults.value = data || [];
				if (searchResults.value.length === 0) {
					if (guessedSearchQuery.value && originalSearchQuery.value) { noResultsFoundMessage.value = `No results found for guessed query "${guessedSearchQuery.value}". Try searching for "${originalSearchQuery.value}" or refining your search.`; }
					else { noResultsFoundMessage.value = `No results found for "${queryToSearch}". Try different keywords.`; }
				}
			} else { console.log("Search results received, but query context has changed. Discarding."); }
		} else { console.log("LRCLIB search aborted before processing results."); }
	} catch (error) {
		if (error.name === 'AbortError') { console.log('LRCLIB search fetch aborted successfully.'); }
		else { console.error('Error searching songs:', error); if (queryToSearch === lastSearchedQuery.value) { errorMessage.value = `Error searching songs: ${error.message}`; } }
	} finally {
		if (!signal.aborted) {
			if (currentAbortController.value && currentAbortController.value.signal === signal) { isLoadingSearch.value = false; }
			else if (!currentAbortController.value) { isLoadingSearch.value = false; }
			else { console.log("SearchSongs finished, but a newer operation is active. Loading state managed elsewhere."); }
		}
	}
}

async function getLyrics(songId, signal) {
	// Implementation unchanged...
	errorMessage.value = '';
	try {
		const url = `${LRCLIB_BASE_URL}/api/get/${songId}`;
		const response = await fetch(url, { signal });
		if (response.status === 404) { console.warn(`Lyrics not found in LRCLIB for ID: ${songId}`); return { plainLyrics: null, syncedLyrics: null, instrumental: false }; }
		if (!response.ok) { throw new Error(`LRCLIB get failed: ${response.statusText} (Status: ${response.status})`); }
		const data = await response.json();
		const songDetails = { trackName: data.trackName, artistName: data.artistName, albumName: data.albumName, duration: data.duration };
		return { ...data, ...songDetails };
	} catch (error) {
		if (error.name === 'AbortError') { console.log('Get lyrics fetch aborted successfully.'); return { aborted: true }; }
		else { console.error('Error getting lyrics:', error); errorMessage.value = `Error fetching lyrics: ${error.message}`; return null; }
	}
}

// --- Gemini Fallback Conversion ---
function transformRawLineData(lineData, originalLineText = "??") {
	// Implementation unchanged...
	if (!lineData || typeof lineData !== 'object' || !Array.isArray(lineData.chars) || !Array.isArray(lineData.pinyins) || typeof lineData.singerTag === 'undefined') { console.warn(`Invalid line structure received from API:`, lineData, `Original line approx: "${originalLineText}"`); return { items: [{ char: `[Invalid API Data for line: ${originalLineText}]`, pinyin: null }], singerTag: null, originalText: `[Invalid API Data] ${originalLineText}` }; }
	const singerTag = lineData.singerTag === "" || lineData.singerTag === undefined || lineData.singerTag === null ? null : lineData.singerTag;
	const maxLength = Math.max(lineData.chars.length, lineData.pinyins.length);
	if (lineData.chars.length !== lineData.pinyins.length) { console.warn(`Mismatched lengths in API response. Chars: ${lineData.chars.length}, Pinyins: ${lineData.pinyins.length}. Padding/truncating. Orig: "${originalLineText}"`, lineData); }
	const items = [];
	for (let i = 0; i < maxLength; i++) {
		const char = (i < lineData.chars.length && typeof lineData.chars[i] === 'string') ? lineData.chars[i] : '?'; const pinyin = (i < lineData.pinyins.length && (typeof lineData.pinyins[i] === 'string' || lineData.pinyins[i] === null)) ? lineData.pinyins[i] : null; items.push({ char, pinyin });
	}
	const reconstructedOriginal = lineData.chars.join(''); if (lineData.chars.length === 0 && lineData.pinyins.length === 0) { return { items: [], singerTag: singerTag, originalText: "" }; }
	return { items, singerTag, originalText: reconstructedOriginal };
}

async function streamProcessLyricsChunk(
	lyricsChunkText,
	apiKey,
	schema,
	abortSignal,
	onLinesReceived, // Callback: (lines: Array<ProcessedLine>) => void
	onError,         // Callback: (error: Error) => void
	onComplete       // Callback: () => void
) {
	if (!lyricsChunkText || !lyricsChunkText.trim()) { onComplete(); return; }
	if (abortSignal.aborted) { onError(new DOMException('Operation aborted before chunk processing', 'AbortError')); onComplete(); return; }

	let accumulatedJsonText = '';
	let parsePosition = 0; // Position in accumulatedJsonText up to which we've successfully processed
	let inLinesArray = false; // State flag: are we currently inside the "lines": [...] structure?
	let braceLevel = 0; // Current nesting level of braces {}
	let objectStartIndex = -1; // Start index of the current potential object being parsed
	let foundCompleteObjectInCurrentEvent = false;

	let fullResponseReceived = false;
	let finalError = null;
	let processedLineCount = 0; // Total lines *sent* via callback for this chunk
	const originalChunkLinesForContext = lyricsChunkText.split('\n'); // Cache for context lookup

	// Prompt and initial request setup remains the same...
	const prompt = `
    Analyze the following chunk of song lyrics line by line. Your output MUST be ONLY the JSON object matching the schema.
    For each line in this chunk:
    1. Identify Tag: Check if the line starts EXACTLY with a tag enclosed in square brackets (e.g., '[MALE]:', '[DUET]', '[背景]'). It might include a colon.
    2. Extract Tag: If a starting tag is found, extract it fully (including brackets and any trailing colon) into 'singerTag'. The rest of the line is the lyric content.
    3. No Tag: If no starting tag is found, set 'singerTag' to null. The entire line is the lyric content.
    4. Process Lyric Content:
       a. Create 'chars' array: For each character in the lyric content:
          - If it's a Chinese character, rewrite it as Simplified Chinese character. (e.g. 愛 -> 爱, 龍 -> 龙, 車 -> 车, 繞 -> 绕, 讓 -> 让, 講 -> 讲).
          - If it's a non-Chinese character (letter, number, punctuation, symbol, emoji), preserve it exactly as it is in the input.
       b. Create 'pinyins' array: Create a parallel array to 'chars'. For each corresponding character in the 'chars' array:
          - If it is a Simplified Chinese character, provide its Hanyu Pinyin without tone marks (e.g., 'ai', 'wo', 'shi').
          - If it's a non-Chinese character (letter, number, punctuation, symbol, emoji), use null.
          - This array MUST have the exact same length as the 'chars' array.
    5. Line Structure: Maintain the original line structure FROM THE INPUT CHUNK. Each input line corresponds to one object in the output 'lines' array. An empty input line should result in an object with singerTag: null, chars: [], pinyins: []. Preserve whitespace characters within lines if they are part of the lyrics (excluding leading/trailing whitespace unless meaningful).
    6. Strict JSON Output: Respond ONLY with the JSON object conforming to the provided schema. Do not include explanations, markdown formatting (like \`\`\`json), or any text outside the JSON structure. Ensure the final output is a single, valid JSON object containing the 'lines' array for this chunk.

    Lyrics Chunk:
    ---
    ${lyricsChunkText}
    ---
    `;


	try {
		const requestBody = { contents: [{ parts: [{ text: prompt }] }], generationConfig: { response_mime_type: "application/json", response_schema: schema, temperature: 0.2 }, safetySettings: [{ category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_NONE" }, { category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_NONE" }, { category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold: "BLOCK_NONE" }, { category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_NONE" },] };
		const requestUrl = `${GEMINI_API_URL_STREAMING}?key=${apiKey}&alt=sse`;
		const response = await fetch(requestUrl, { method: 'POST', headers: { 'Content-Type': 'application/json', }, body: JSON.stringify(requestBody), signal: abortSignal });

		// Response validation remains the same...
		if (!response.ok) {
			let errorBodyText = await response.text(); console.error("Gemini Fetch Error Response Body:", errorBodyText);
			let errorJson = {}; try { errorJson = JSON.parse(errorBodyText); } catch (e) { /* ignore */ }
			const geminiMessage = errorJson.error?.message || 'Unknown error'; let friendlyMessage = `Gemini API error (${response.status} ${response.statusText}). ${geminiMessage}`;
			if (response.status === 400 && errorBodyText.includes("API_KEY_INVALID")) friendlyMessage = `Invalid Gemini API Key. Please check and re-enter.`;
			else if (response.status === 403) friendlyMessage = `Permission denied. Ensure the Gemini API is enabled for your key/project.`;
			else if (response.status === 429) friendlyMessage = `Rate limit exceeded. Please wait and try again.`;
			else if (response.status === 400) friendlyMessage = `Gemini API Bad Request (${response.status}): ${geminiMessage}`;
			else if (response.status >= 500) friendlyMessage = `Gemini server error (${response.status}). Please try again later.`;
			throw new Error(friendlyMessage);
		}
		if (!response.body) throw new Error("Response body is null (Streaming)");

		const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
		let done = false; let currentBuffer = '';

		while (!done) {
			if (abortSignal.aborted) { reader.cancel('Operation aborted by user'); throw new DOMException('Operation aborted during streaming', 'AbortError'); }
			const { value, done: streamDone } = await reader.read(); done = streamDone;
			if (value) {
				currentBuffer += value.replace(/\r/g, ''); // Clean potential carriage returns
				const messageBoundary = "\n\n"; let boundaryIndex;

				while ((boundaryIndex = currentBuffer.indexOf(messageBoundary)) !== -1) {
					const message = currentBuffer.substring(0, boundaryIndex);
					currentBuffer = currentBuffer.substring(boundaryIndex + messageBoundary.length);
					if (abortSignal.aborted) break;
					const lines = message.split('\n');

					for (const line of lines) {
						if (line.startsWith('data:')) {
							const jsonDataChunk = line.substring(5).trim(); if (!jsonDataChunk) continue;
							try {
								const chunkData = JSON.parse(jsonDataChunk); // Parse the SSE wrapper JSON
								const textContent = chunkData.candidates?.[0]?.content?.parts?.[0]?.text;

								if (textContent !== undefined && textContent !== null) {
									accumulatedJsonText += textContent;
									foundCompleteObjectInCurrentEvent = false; // Reset flag for this new data
									let newlyProcessedLines = []; // Lines found *in this iteration*

									// --- *** START: Brace Counting Parsing Logic *** ---
									while (parsePosition < accumulatedJsonText.length) { // Keep parsing as long as there's new text
										const char = accumulatedJsonText[parsePosition];

										if (!inLinesArray) {
											// Look for the start of the "lines" array
											// This is a simplified check; robust parsing would find the key first
											const linesStartMarker = '"lines":';
											const windowStart = Math.max(0, parsePosition - linesStartMarker.length - 5); // Look back a bit
											if (accumulatedJsonText.substring(windowStart, parsePosition + 1).includes(linesStartMarker)) {
												// Now look for the opening bracket after the marker
												const bracketIndex = accumulatedJsonText.indexOf('[', parsePosition);
												if (bracketIndex !== -1) {
													// console.log("Found 'lines': ["); // Debug
													inLinesArray = true;
													braceLevel = 0; // Reset brace level for array content
													parsePosition = bracketIndex + 1; // Move past '['
													continue; // Re-evaluate the character at the new position
												}
											}
										} else {
											// We are inside the "lines" array
											if (char === '{') {
												if (braceLevel === 0) {
													objectStartIndex = parsePosition; // Mark start of a potential top-level object
												}
												braceLevel++;
											} else if (char === '}') {
												if (braceLevel > 0) {
													braceLevel--;
													if (braceLevel === 0 && objectStartIndex !== -1) {
														// Found a complete top-level object within the array
														const objectString = accumulatedJsonText.substring(objectStartIndex, parsePosition + 1);
														// console.log("Attempting parse on object:", objectString.substring(0, 50)+"..."); // Debug
														try {
															const parsedLine = JSON.parse(objectString);
															// Basic validation
															if (parsedLine && Array.isArray(parsedLine.chars) && Array.isArray(parsedLine.pinyins)) {

																const originalIndexInChunk = processedLineCount + newlyProcessedLines.length;
																const originalTextForContext = originalChunkLinesForContext[originalIndexInChunk] ?? `[Line ${originalIndexInChunk} Context Unavailable]`;

																const transformed = transformRawLineData(parsedLine, originalTextForContext);
																newlyProcessedLines.push(transformed);
																foundCompleteObjectInCurrentEvent = true;
															} else {
																console.warn("Parsed object invalid structure:", parsedLine);
															}
														} catch (parseError) {
															// This might happen if braces are mismatched due to stream truncation within the object
															console.warn(`Parse error on supposed complete object (start ${objectStartIndex}, end ${parsePosition}):`, parseError.message, objectString.substring(0, 100) + "...");
														}
														objectStartIndex = -1; // Reset for the next object
													}
												}
											} else if (char === ']') {
												// Potential end of the "lines" array
												// Check if braceLevel is 0 (or should be 0 if parsing was perfect)
												// More robust check: check if the *overall* JSON seems to be ending.
												// For simplicity here, we'll just assume it might end.
												if (braceLevel === 0) {
													// console.log("Found potential end of 'lines' array ]"); // Debug
													inLinesArray = false; // Exit array state
													// We could try parsing the entire accumulated text here for final validation
												}
											}
										}
										parsePosition++; // Move to the next character
									} // End while(parsePosition < accumulatedJsonText.length)
									// --- *** END: Brace Counting Parsing Logic *** ---

									// If we found new lines in this iteration, send them
									if (newlyProcessedLines.length > 0) {
										// console.log(`Stream: Sending ${newlyProcessedLines.length} new lines to UI.`); // Debug
										onLinesReceived(newlyProcessedLines);
										processedLineCount += newlyProcessedLines.length;
									}

									// If we processed data, potentially reset parsePosition to avoid rescanning already processed text *unless*
									// an object might be incomplete. Resetting parsePosition fully might be too simple if an object
									// started but didn't finish in this chunk.
									// Safer approach: parsePosition is naturally advanced. We just need to handle the start correctly.
									// Let parsePosition remain where it is for the next chunk addition.


								} else { // Handle finish reason, safety etc.
									const finishReason = chunkData.candidates?.[0]?.finishReason;
									const safetyRatings = chunkData.candidates?.[0]?.safetyRatings;
									const promptFeedback = chunkData.promptFeedback;
									// Error/Finish handling unchanged...
									if (promptFeedback?.blockReason) { console.error(`Gemini prompt blocked: ${promptFeedback.blockReason}`, promptFeedback); throw new Error(`Gemini blocked the request: ${promptFeedback.blockReason}`); }
									if (safetyRatings?.some(r => r.blocked)) { const blockedReason = safetyRatings.find(r => r.blocked)?.category || 'Unknown'; console.error(`Gemini response blocked due to safety ratings: ${blockedReason}`, safetyRatings); throw new Error(`Gemini blocked the response due to safety settings (${blockedReason}).`); }
									if (finishReason && finishReason !== 'STOP') { console.warn(`Stream for chunk finished with reason: ${finishReason}`); if (finishReason === 'MAX_TOKENS') finalError = new Error("Processing chunk stopped: Max length reached."); else if (finishReason === 'SAFETY') finalError = new Error(`Processing chunk stopped due to safety settings.`); else finalError = new Error(`Processing chunk stopped unexpectedly: ${finishReason}`); }
									if (finishReason === 'STOP') { fullResponseReceived = true; }
								}
							} catch (sseParseError) { // Error parsing the SSE wrapper
								console.error(`Error parsing SSE data chunk:`, sseParseError, `Chunk: "${jsonDataChunk}"`);
								if (!finalError) finalError = new Error(`Error parsing streaming data: ${sseParseError.message}`);
							}
						}
					}
					if (abortSignal.aborted) break;
				} // End while(messageBoundary)
			} // End if(value)
		} // End while(!done)

		// --- Final Processing ---
		// The character-by-character parser should ideally handle everything.
		// A final parse of the *entire* accumulated text *could* be done here
		// as a fallback, but it risks duplicating lines if the main loop
		// was slightly imperfect. Let's rely on the main loop for now.
		if (!finalError && fullResponseReceived && objectStartIndex !== -1) {
			console.warn("Stream finished, but parser might be inside an incomplete object (braceLevel:", braceLevel, "start:", objectStartIndex + ")");
			// Potentially try one last parse if braceLevel became 0 somehow?
		}


	} catch (error) {
		if (error.name === 'AbortError') { console.log('Stream processing aborted for chunk.'); if (!finalError) finalError = error; }
		else { console.error('!!! Error in streamProcessLyricsChunk !!!:', error); if (!finalError) finalError = error; }
	} finally {
		if (finalError) { onError(finalError); }
		onComplete();
	}
}

async function convertChineseLyricsViaGemini(plainLyrics) {
	// Implementation unchanged...
	if (!geminiApiKey.value) { errorMessage.value = "Local processing failed. Please enter your Gemini API Key for cloud conversion fallback."; showApiKeyInput.value = true; isLoadingConversion.value = false; conversionProgress.value = '(API Key Required)'; return; }
	const signal = currentAbortController.value?.signal;
	if (signal?.aborted) { console.log("Gemini conversion aborted before starting."); return; }
	if (!signal) { console.error("!!! AbortController signal missing in convertChineseLyricsViaGemini !!!"); errorMessage.value = "Internal error: Missing control signal for conversion."; isLoadingConversion.value = false; return; }

	isLoadingConversion.value = true; errorMessage.value = ''; conversionProgress.value = '(Starting cloud conversion...)';
	processedLyrics.value = { isChinese: true, lines: [] }; // Initialize structure
	let totalLinesProcessed = 0; const linesArray = plainLyrics.split('\n'); const totalInputLines = linesArray.length; const numChunks = Math.ceil(totalInputLines / API_INPUT_CHUNK_SIZE); let overallError = null;

	try {
		for (let chunkIndex = 0; chunkIndex < numChunks; chunkIndex++) {
			if (overallError || signal.aborted) break;
			const startIndex = chunkIndex * API_INPUT_CHUNK_SIZE; const endIndex = startIndex + API_INPUT_CHUNK_SIZE; const currentChunkLines = linesArray.slice(startIndex, endIndex); const chunkText = currentChunkLines.join('\n');
			if (!chunkText.trim()) {
				if (currentChunkLines.every(l => l.trim() === '')) {
					const emptyLineObjects = currentChunkLines.map(() => ({ items: [], singerTag: null, originalText: "" }));
					if (processedLyrics.value?.lines) { processedLyrics.value.lines = processedLyrics.value.lines.concat(emptyLineObjects); totalLinesProcessed += emptyLineObjects.length; conversionProgress.value = `(Cloud chunk ${chunkIndex + 1}/${numChunks}, Line ${totalLinesProcessed}/${totalInputLines}...)`; await nextTick(); }
				} continue;
			}
			conversionProgress.value = `(Cloud chunk ${chunkIndex + 1}/${numChunks}, Line ${totalLinesProcessed}/${totalInputLines}...)`; await nextTick();

			await new Promise((resolve, reject) => {
				const handleNewLines = (newLines) => {
					if (signal.aborted) return;
					if (processedLyrics.value?.lines) { // Check if structure still exists
						processedLyrics.value.lines = processedLyrics.value.lines.concat(newLines); totalLinesProcessed += newLines.length;
						conversionProgress.value = `(Cloud chunk ${chunkIndex + 1}/${numChunks}, Line ${totalLinesProcessed}/${totalInputLines}...)`; nextTick();
					} else { console.error("processedLyrics state invalid during cloud conversion stream."); overallError = new Error("Internal state error during conversion."); reject(overallError); }
				};
				const handleStreamError = (error) => {
					if (error.name !== 'AbortError') { console.error(`Error during Gemini conversion (Chunk ${chunkIndex + 1}):`, error); errorMessage.value = `Gemini error: ${error.message}. Partial results may be shown.`; overallError = error; conversionProgress.value = `(Error in Cloud Chunk ${chunkIndex + 1})`; reject(error); }
					else { console.log(`Gemini Chunk ${chunkIndex + 1} aborted.`); overallError = error; resolve(); /* Resolve on abort */ }
				};
				const handleStreamComplete = () => { resolve(); }; // Resolve on normal completion
				streamProcessLyricsChunk(chunkText, geminiApiKey.value, GEMINI_LYRICS_SCHEMA, signal, handleNewLines, handleStreamError, handleStreamComplete);
			});
		}
	} catch (error) { // Catch errors from the Promise reject
		if (error.name !== 'AbortError' && !overallError) { // Only log if not already handled
			console.error('!!! Overall error during Gemini chunked conversion !!!:', error); if (!errorMessage.value) errorMessage.value = `Unexpected error during cloud conversion: ${error.message}`; overallError = error;
		} else if (error.name === 'AbortError' && !overallError) { console.log("Overall Gemini conversion aborted."); overallError = error; }
	} finally {
		isLoadingConversion.value = false;
		if (overallError?.name === 'AbortError' || signal.aborted) conversionProgress.value = '(Cloud conversion Cancelled)';
		else if (overallError) conversionProgress.value = `(Cloud conversion finished with error)`;
		else conversionProgress.value = `(Cloud conversion Complete - ${totalLinesProcessed} lines processed)`;
		setTimeout(() => { const isErrorOrCancel = overallError || signal.aborted || conversionProgress.value?.includes('Cancelled') || conversionProgress.value?.includes('error'); if (!isErrorOrCancel || !errorMessage.value) conversionProgress.value = ''; }, 5000);

		// Fallback display logic
		if (overallError && overallError.name !== 'AbortError' && (!processedLyrics.value || !processedLyrics.value.lines || processedLyrics.value.lines.length === 0)) {
			console.warn("Gemini conversion failed, falling back to plain text display."); errorMessage.value = `Cloud conversion failed. Displaying raw lyrics. Error: ${overallError.message}`;
			processedLyrics.value = { isChinese: false, lines: plainLyrics.split('\n').map(line => ({ items: [], singerTag: null, originalText: line })) };
		} else if (!overallError && !signal.aborted) {
			// Check if processed lines match input lines (ignoring empty lines)
			const nonEmptyInputLines = linesArray.filter(line => line.trim() !== '').length;
			// Check non-empty processed lines
			const nonEmptyProcessedLines = processedLyrics.value?.lines?.filter(line => line.originalText?.trim() !== '' || line.items?.length > 0).length ?? 0;
			if (nonEmptyProcessedLines < nonEmptyInputLines) console.warn(`Potential Issue: Gemini processed non-empty lines (${nonEmptyProcessedLines}) less than non-empty input lines (${nonEmptyInputLines}).`);
		}
	}
}

// --- *** NEW: Gemini Pinyin Enrichment Functions *** ---

/**
 * Streams Pinyin enrichment request to Gemini for a chunk of *characters*.
 * Updates the UI *in place* via the onPinyinLinesReceived callback.
 * Uses brace-counting to parse streamed JSON objects.
 */
async function streamEnrichPinyinChunk(
	chunkLinesData, // Array of { originalLineIndex: number, chars: string[] }
	apiKey,
	schema, // GEMINI_PINYIN_SCHEMA
	abortSignal,
	onPinyinLinesReceived, // Callback: (pinyinLines: { pinyins: (string|null)[] }[], chunkStartIndex: number) => void
	onError, // Callback: (error: Error) => void
	onComplete // Callback: () => void
) {
	if (!chunkLinesData || chunkLinesData.length === 0) { onComplete(); return; }
	if (abortSignal.aborted) { onError(new DOMException('Operation aborted before Pinyin enrichment chunk processing', 'AbortError')); onComplete(); return; }

	// --- Brace Counting State ---
	let accumulatedJsonText = '';
	let parsePosition = 0;
	let inLinesArray = false;
	let braceLevel = 0;
	let objectStartIndex = -1;
	let foundCompleteObjectInCurrentEvent = false; // Flag specifically for objects found *within* the current stream event processing
	// ---------------------------

	let fullResponseReceived = false;
	let finalError = null;
	const chunkStartIndex = chunkLinesData[0]?.originalLineIndex ?? 0; // Global index of the first line in this chunk
	let processedPinyinLineCountInChunk = 0; // Count lines sent via callback

	const inputTextChunk = chunkLinesData.map(lineData => lineData.chars.join('')).join('\n');

	// Prompt remains the same for Pinyin enrichment
	const prompt = `
    Analyze the following chunk of Chinese text line by line. Your output MUST be ONLY the JSON object matching the schema.
    For each line in this chunk:
    1. Create a 'pinyins' array containing the Hanyu Pinyin WITHOUT tone marks (e.g., 'wo', 'ai', 'ni') for each corresponding character in the input line.
    2. Use null for any non-Chinese characters (letters, numbers, punctuation, symbols, emoji, whitespace) or empty characters (e.g spaces) within the line.
    3. The 'pinyins' array MUST have the exact same length as the number of characters in the corresponding input line for this chunk.
    4. Maintain the original line structure. Each input line corresponds to one object in the output 'lines' array. An empty input line should result in an object with pinyins: [].

    Strict JSON Output: Respond ONLY with the JSON object conforming to the provided schema. Do not include explanations, markdown formatting (like \`\`\`json), or any text outside the JSON structure. Ensure the final output is a single, valid JSON object containing the 'lines' array for this chunk.

    Input Text Chunk (Chinese & other chars):
    ---
    ${inputTextChunk}
    ---
    `;


	try {
		// Request setup remains the same
		const requestBody = {
			contents: [{ parts: [{ text: prompt }] }],
			generationConfig: {
				response_mime_type: "application/json",
				response_schema: schema, // Use GEMINI_PINYIN_SCHEMA
				temperature: 0.1
			},
			safetySettings: [ // Same safety settings
				{ category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_NONE" },
				{ category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_NONE" },
				{ category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold: "BLOCK_NONE" },
				{ category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_NONE" },
			]
		};
		const requestUrl = `${GEMINI_API_URL_STREAMING}?key=${apiKey}&alt=sse`;
		const response = await fetch(requestUrl, { method: 'POST', headers: { 'Content-Type': 'application/json', }, body: JSON.stringify(requestBody), signal: abortSignal });

		// Response validation remains the same
		if (!response.ok) { // Error handling similar to lyrics processing
			let errorBodyText = await response.text(); console.error("Gemini Pinyin Enrich Fetch Error Response Body:", errorBodyText);
			let errorJson = {}; try { errorJson = JSON.parse(errorBodyText); } catch (e) { /* ignore */ }
			const geminiMessage = errorJson.error?.message || 'Unknown error'; let friendlyMessage = `Gemini Pinyin API error (${response.status} ${response.statusText}). ${geminiMessage}`;
			if (response.status === 400 && errorBodyText.includes("API_KEY_INVALID")) friendlyMessage = `Invalid Gemini API Key for Pinyin enrichment.`;
			else if (response.status === 429) friendlyMessage = `Pinyin enrichment rate limit exceeded.`;
			else if (response.status >= 500) friendlyMessage = `Gemini server error during Pinyin enrichment (${response.status}).`;
			throw new Error(friendlyMessage);
		}
		if (!response.body) throw new Error("Response body is null (Pinyin Enrichment Streaming)");


		const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
		let done = false; let currentBuffer = '';

		while (!done) {
			if (abortSignal.aborted) { reader.cancel('Operation aborted by user'); throw new DOMException('Operation aborted during Pinyin streaming', 'AbortError'); }
			const { value, done: streamDone } = await reader.read(); done = streamDone;
			if (value) {
				currentBuffer += value.replace(/\r/g, '');
				const messageBoundary = "\n\n"; let boundaryIndex;

				while ((boundaryIndex = currentBuffer.indexOf(messageBoundary)) !== -1) {
					const message = currentBuffer.substring(0, boundaryIndex);
					currentBuffer = currentBuffer.substring(boundaryIndex + messageBoundary.length);
					if (abortSignal.aborted) break;
					const lines = message.split('\n');

					for (const line of lines) {
						if (line.startsWith('data:')) {
							const jsonDataChunk = line.substring(5).trim(); if (!jsonDataChunk) continue;
							try {
								const chunkData = JSON.parse(jsonDataChunk); // Parse SSE wrapper
								const textContent = chunkData.candidates?.[0]?.content?.parts?.[0]?.text;

								if (textContent !== undefined && textContent !== null) {
									accumulatedJsonText += textContent;
									foundCompleteObjectInCurrentEvent = false; // Reset flag
									let newlyProcessedPinyinLines = []; // Lines found in this iteration

									// --- *** START: Ported Brace Counting Logic *** ---
									while (parsePosition < accumulatedJsonText.length) {
										const char = accumulatedJsonText[parsePosition];

										if (!inLinesArray) {
											const linesStartMarker = '"lines":';
											const windowStart = Math.max(0, parsePosition - linesStartMarker.length - 5);
											if (accumulatedJsonText.substring(windowStart, parsePosition + 1).includes(linesStartMarker)) {
												const bracketIndex = accumulatedJsonText.indexOf('[', parsePosition);
												if (bracketIndex !== -1) {
													// console.log("Pinyin Stream: Found 'lines': ["); // Debug
													inLinesArray = true;
													braceLevel = 0;
													parsePosition = bracketIndex + 1;
													continue;
												}
											}
										} else {
											// Inside "lines" array
											if (char === '{') {
												if (braceLevel === 0) {
													objectStartIndex = parsePosition;
												}
												braceLevel++;
											} else if (char === '}') {
												if (braceLevel > 0) {
													braceLevel--;
													if (braceLevel === 0 && objectStartIndex !== -1) {
														// Found complete object { pinyins: [...] }
														const objectString = accumulatedJsonText.substring(objectStartIndex, parsePosition + 1);
														// console.log("Pinyin Stream: Attempt parse:", objectString.substring(0,50)+"..."); // Debug
														try {
															const parsedPinyinLine = JSON.parse(objectString);

															// *** SCHEMA VALIDATION FOR PINYIN ***
															if (parsedPinyinLine && Array.isArray(parsedPinyinLine.pinyins)) {
																newlyProcessedPinyinLines.push(parsedPinyinLine); // Push the raw { pinyins: [...] } object
																foundCompleteObjectInCurrentEvent = true;
															} else {
																console.warn("Pinyin Stream: Parsed object invalid structure:", parsedPinyinLine);
															}
														} catch (parseError) {
															console.warn(`Pinyin Stream: Parse error on supposed complete object (start ${objectStartIndex}, end ${parsePosition}):`, parseError.message, objectString.substring(0, 100) + "...");
														}
														objectStartIndex = -1; // Reset
													}
												}
											} else if (char === ']') {
												if (braceLevel === 0) {
													// console.log("Pinyin Stream: Found potential end ]"); // Debug
													inLinesArray = false;
												}
											}
										}
										parsePosition++;
									} // End while(parsePosition...)
									// --- *** END: Ported Brace Counting Logic *** ---

									// If new lines were found, send them via callback
									if (newlyProcessedPinyinLines.length > 0) {
										// console.log(`Pinyin Stream: Sending ${newlyProcessedPinyinLines.length} new pinyin lines.`); // Debug
										// Pass the raw { pinyins: [...] } objects and the global start index
										onPinyinLinesReceived(newlyProcessedPinyinLines, chunkStartIndex);
										processedPinyinLineCountInChunk += newlyProcessedPinyinLines.length; // Update count for this chunk
									}

								} else { // Handle finish reason, safety etc. (unchanged)
									const finishReason = chunkData.candidates?.[0]?.finishReason; const safetyRatings = chunkData.candidates?.[0]?.safetyRatings; const promptFeedback = chunkData.promptFeedback;
									if (promptFeedback?.blockReason) { console.error(`Gemini Pinyin prompt blocked: ${promptFeedback.blockReason}`, promptFeedback); throw new Error(`Gemini blocked the Pinyin request: ${promptFeedback.blockReason}`); }
									if (safetyRatings?.some(r => r.blocked)) { const blockedReason = safetyRatings.find(r => r.blocked)?.category || 'Unknown'; console.error(`Gemini Pinyin response blocked: ${blockedReason}`, safetyRatings); throw new Error(`Gemini blocked the Pinyin response (${blockedReason}).`); }
									if (finishReason && finishReason !== 'STOP') { console.warn(`Pinyin stream finished with reason: ${finishReason}`); if (finishReason === 'MAX_TOKENS') finalError = new Error("Pinyin enrichment stopped: Max length."); else if (finishReason === 'SAFETY') finalError = new Error(`Pinyin enrichment stopped due to safety.`); else finalError = new Error(`Pinyin enrichment stopped unexpectedly: ${finishReason}`); }
									if (finishReason === 'STOP') { fullResponseReceived = true; }
								}
							} catch (sseParseError) {
								console.error(`Error parsing Pinyin SSE chunk:`, sseParseError, `Chunk: "${jsonDataChunk}"`);
								if (!finalError) finalError = new Error(`Error parsing Pinyin stream: ${sseParseError.message}`);
							}
						}
					}
					if (abortSignal.aborted) break;
				} // End while(messageBoundary)
			} // End if(value)
		} // End while(!done)

		// Final check (Optional - brace counting should handle most cases)
		if (!finalError && fullResponseReceived && objectStartIndex !== -1) {
			console.warn("Pinyin Stream finished, but parser might be inside an incomplete object (braceLevel:", braceLevel, "start:", objectStartIndex + ")");
		}

	} catch (error) {
		if (error.name === 'AbortError') { console.log('Pinyin enrichment stream processing aborted.'); if (!finalError) finalError = error; }
		else { console.error('!!! Error in streamEnrichPinyinChunk !!!:', error); if (!finalError) finalError = error; }
	} finally {
		if (finalError) { onError(finalError); }
		onComplete();
	}
}

/**
 * Coordinates the Pinyin enrichment process after local conversion.
 */
async function enrichPinyinWithGemini(processedData) {
	if (!geminiApiKey.value) {
		console.log("Skipping Pinyin enrichment: No API Key.");
		return; // No key, nothing to do
	}
	if (!processedData || !processedData.lines || processedData.lines.length === 0) {
		console.log("Skipping Pinyin enrichment: No processed lines data.");
		return;
	}

	const signal = currentAbortController.value?.signal;
	if (signal?.aborted) { console.log("Pinyin enrichment aborted before starting."); return; }
	if (!signal) { console.error("!!! AbortController signal missing in enrichPinyinWithGemini !!!"); errorMessage.value = "Internal error: Missing control signal for Pinyin enrichment."; return; }

	isLoadingEnrichment.value = true;
	errorMessage.value = ''; // Clear previous general errors during enrichment
	enrichmentProgress.value = '(Starting Pinyin enhancement...)';
	await nextTick();

	const allLines = processedData.lines;
	const totalInputLines = allLines.length;
	const numChunks = Math.ceil(totalInputLines / ENRICHMENT_CHUNK_SIZE);
	let overallError = null;
	let totalLinesAttempted = 0; // Lines sent to API
	let totalPinyinUpdated = 0; // Count of individual pinyin values updated

	try {
		for (let chunkIndex = 0; chunkIndex < numChunks; chunkIndex++) {
			if (overallError || signal.aborted) break;

			const startIndex = chunkIndex * ENRICHMENT_CHUNK_SIZE;
			const endIndex = startIndex + ENRICHMENT_CHUNK_SIZE;
			const currentChunkLines = allLines.slice(startIndex, endIndex);

			// Prepare data for this chunk: { originalLineIndex: number, chars: string[] }
			const chunkLinesData = currentChunkLines.map((line, index) => ({
				originalLineIndex: startIndex + index, // Global index
				chars: line.items.map(item => item.char) // Array of chars for this line
			}));

			totalLinesAttempted += currentChunkLines.length;
			enrichmentProgress.value = `(Enhancing Pinyin chunk ${chunkIndex + 1}/${numChunks}, Line ${startIndex + 1}...)`;
			await nextTick();

			await new Promise((resolve, reject) => {
				// Callback to handle received Pinyin data for the chunk
				const handleNewPinyinLines = (newPinyinLinesData, chunkStartGlobalIndex) => {
					// newPinyinLinesData is an array of { pinyins: [...] }
					if (signal.aborted) return;

					newPinyinLinesData.forEach((pinyinLineData, indexInChunk) => {
						const globalLineIndex = chunkStartGlobalIndex + indexInChunk;
						if (globalLineIndex >= allLines.length) {
							console.warn(`Pinyin Enrichment: Received data for index ${globalLineIndex} which is out of bounds (${allLines.length}).`);
							return;
						}

						const targetLine = processedLyrics.value?.lines?.[globalLineIndex]; // Access reactive ref directly
						const receivedPinyins = pinyinLineData.pinyins;

						if (targetLine && targetLine.items && receivedPinyins) {
							if (targetLine.items.length !== receivedPinyins.length) {
								console.warn(`Pinyin Enrichment Mismatch: Line ${globalLineIndex}: Expected ${targetLine.items.length} pinyins, received ${receivedPinyins.length}. Skipping update for this line.`);
							} else {
								for (let i = 0; i < targetLine.items.length; i++) {
									// Update pinyin if it's not null (Gemini provides null for non-Chinese)
									// AND if it's different from the current one (avoid unnecessary reactivity triggers)
									if (receivedPinyins[i] !== null && targetLine.items[i].pinyin !== receivedPinyins[i]) {
										targetLine.items[i].pinyin = receivedPinyins[i];
										totalPinyinUpdated++;
									} else if (receivedPinyins[i] === null && targetLine.items[i].pinyin !== null && !CHINESE_REGEX.test(targetLine.items[i].char)) {
										// If Gemini returns null for a non-Chinese char that locally might have had something, reset it
										targetLine.items[i].pinyin = null;
									}
								}
							}
						} else {
							console.warn(`Pinyin Enrichment: Target line ${globalLineIndex} or its items/received pinyins invalid.`);
						}
					});
					// Update progress based on lines attempted
					enrichmentProgress.value = `(Enhancing Pinyin chunk ${chunkIndex + 1}/${numChunks}, ~${Math.round((totalLinesAttempted / totalInputLines) * 100)}%)`;
					nextTick(); // Allow UI to potentially update incrementally
				};

				// Error handling for this chunk
				const handleStreamError = (error) => {
					if (error.name !== 'AbortError') {
						console.error(`Error during Pinyin enrichment (Chunk ${chunkIndex + 1}):`, error);
						errorMessage.value = `Pinyin enhancement error: ${error.message}`; // Set specific error
						overallError = error;
						enrichmentProgress.value = `(Error in Pinyin Chunk ${chunkIndex + 1})`;
						reject(error); // Reject promise on error
					} else {
						console.log(`Pinyin Enrichment Chunk ${chunkIndex + 1} aborted.`);
						overallError = error; // Mark as aborted
						resolve(); // Resolve on abort
					}
				};

				// Completion handler for this chunk
				const handleStreamComplete = () => { resolve(); }; // Resolve on normal completion

				// Start the streaming for the current chunk
				streamEnrichPinyinChunk(
					chunkLinesData,
					geminiApiKey.value,
					GEMINI_PINYIN_SCHEMA,
					signal,
					handleNewPinyinLines,
					handleStreamError,
					handleStreamComplete
				);
			});
		}

	} catch (error) { // Catch errors from Promise reject
		if (error.name !== 'AbortError' && !overallError) { // Only log if not already handled
			console.error('!!! Overall error during Pinyin enrichment !!!:', error);
			if (!errorMessage.value) errorMessage.value = `Unexpected error during Pinyin enrichment: ${error.message}`;
			overallError = error;
		} else if (error.name === 'AbortError' && !overallError) {
			console.log("Overall Pinyin enrichment aborted.");
			overallError = error;
		}
	} finally {
		isLoadingEnrichment.value = false;
		if (overallError?.name === 'AbortError' || signal.aborted) {
			enrichmentProgress.value = '(Pinyin enhancement Cancelled)';
		} else if (overallError) {
			enrichmentProgress.value = `(Pinyin enhancement finished with error)`;
			// Keep error message displayed
		} else {
			enrichmentProgress.value = `(Pinyin enhancement Complete - ${totalPinyinUpdated} updates)`;
		}
		// Clear progress message after a delay, unless it was an error/cancel
		setTimeout(() => {
			const isErrorOrCancel = overallError || signal.aborted || enrichmentProgress.value?.includes('Cancelled') || enrichmentProgress.value?.includes('error');
			if (!isErrorOrCancel) {
				enrichmentProgress.value = '';
			}
		}, 5000);
		// Don't clear errorMessage here if enrichment failed
	}
}


// --- Event Handlers & Routing ---
async function handleUserTriggerSearch() {
	return await handleSearch();
}

async function handleSearch(skipGuessing = false) {
	// --- Reset State ---
	const currentQuery = searchQuery.value.trim();
	if (!currentQuery) return;

	abortCurrentOperation('New search started');
	errorMessage.value = '';
	noResultsFoundMessage.value = '';
	searchResults.value = [];
	selectedSong.value = null;
	processedLyrics.value = null;
	originalSearchQuery.value = '';
	guessedSearchQuery.value = '';
	// isLoadingEnrichment/enrichmentProgress reset by abort

	const controller = new AbortController();
	currentAbortController.value = controller;
	const signal = controller.signal;

	let queryForLRCLib = currentQuery;
	let finalGuessedDisplayQuery = null;

	// --- Guessing / Query Prep ---
	try {
		isLoadingGuess.value = true; // Assume guess might happen initially
		await nextTick(); // Allow UI update

		if (skipGuessing || CHINESE_REGEX.test(currentQuery)) {
			// Implementation unchanged...
			isLoadingGuess.value = false;
			console.log("Query contains Chinese characters. Converting to Traditional for search.");
			try {
				await initializeOpenCC('cn2t');
				if (openccS2TConverter) { queryForLRCLib = await openccS2TConverter(currentQuery); console.log("Converted Chinese query to Traditional:", queryForLRCLib); }
				else { console.warn("CN->T converter not available, searching with original Chinese query."); queryForLRCLib = currentQuery; }
			} catch (err) { console.error("Error during CN->T conversion:", err); queryForLRCLib = currentQuery; }
		} else if (geminiApiKey.value) {
			// Implementation unchanged...
			const guessResult = await getChineseTitleArtistGuess(currentQuery, geminiApiKey.value, signal);
			isLoadingGuess.value = false;
			if (signal.aborted || guessResult.aborted) { throw new DOMException('Search aborted during query guess', 'AbortError'); }
			const { guessedTitle, guessedArtist, originalQuery } = guessResult;
			let combinedGuess = '';
			if (guessedTitle) combinedGuess = guessedTitle;
			else if (guessedArtist) combinedGuess = guessedArtist;
			if (combinedGuess) {
				finalGuessedDisplayQuery = combinedGuess; queryForLRCLib = combinedGuess; originalSearchQuery.value = originalQuery; guessedSearchQuery.value = finalGuessedDisplayQuery;
				console.log(`Using guessed query for search: "${queryForLRCLib}" (Original: "${originalSearchQuery.value}")`);
			} else { console.log("No guess made by Gemini. Searching with original non-Chinese query."); queryForLRCLib = currentQuery; originalSearchQuery.value = ''; guessedSearchQuery.value = ''; }
		} else {
			// Implementation unchanged...
			isLoadingGuess.value = false; console.log("No Chinese characters, no API key. Searching directly with original query."); queryForLRCLib = currentQuery; originalSearchQuery.value = ''; guessedSearchQuery.value = '';
		}

		// --- Search Execution ---
		lastSearchedQuery.value = queryForLRCLib;
		const url = new URL(window.location); url.searchParams.delete('song'); url.searchParams.set('q', queryForLRCLib); history.pushState({ query: queryForLRCLib }, '', url);

		if (!signal.aborted) {
			await searchSongs(queryForLRCLib); // Sets isLoadingSearch
		} else {
			throw new DOMException('Search aborted before LRCLib call', 'AbortError');
		}

	} catch (error) {
		// Error handling unchanged...
		if (error.name === 'AbortError') { console.log("HandleSearch caught abort signal."); }
		else { console.error("Error during handleSearch logic:", error); errorMessage.value = `Search preparation error: ${error.message}`; }
		isLoadingGuess.value = false; isLoadingSearch.value = false;
	} finally {
		// Cleanup unchanged...
		if (currentAbortController.value && currentAbortController.value.signal === signal) { currentAbortController.value = null; isLoadingGuess.value = false; }
	}
}

function searchOriginalQuery() {
	// Implementation unchanged...
	if (originalSearchQuery.value) {
		console.log("Searching for original query:", originalSearchQuery.value); searchQuery.value = originalSearchQuery.value; const originalQueryVal = originalSearchQuery.value;
		originalSearchQuery.value = ''; guessedSearchQuery.value = ''; noResultsFoundMessage.value = ''; handleSearch(true);
	}
}

async function selectSong(songResult, isInitialLoad = false) {
	console.log('selectSong called for:', songResult?.trackName ?? `ID ${songResult?.id}`, `isInitialLoad: ${isInitialLoad}`);

	// --- Initial Checks and Abort ---
	if (!songResult || songResult.id === undefined || songResult.id === null) { console.error("selectSong called with invalid songResult:", songResult); errorMessage.value = "Cannot select invalid song."; return; }
	if (isLoadingLyrics.value || isLoadingConversion.value || isLoadingSearch.value || isLoadingGuess.value || isLoadingEnrichment.value) { console.warn('selectSong blocked by loading state.'); return; }
	if (!isInitialLoad && selectedSong.value?.id === songResult.id) { console.warn('Duplicate song selection blocked.'); searchResults.value = []; return; }
	abortCurrentOperation('New song selected or loaded');

	// --- Reset State (Partial) ---
	errorMessage.value = ''; // Clear previous errors first
	conversionProgress.value = '';
	enrichmentProgress.value = '';

	// --- Set Selected Song ---
	selectedSong.value = { id: songResult.id, trackName: songResult.trackName || "Loading...", artistName: songResult.artistName || "", albumName: songResult.albumName || "", duration: songResult.duration || 0, instrumental: songResult.isInstrumental ?? false };
	const songId = selectedSong.value.id;

	// --- Update URL (Conditional) ---
	if (!isInitialLoad) { const url = new URL(window.location); url.searchParams.set('song', String(songId)); url.searchParams.delete('q'); history.pushState({ song: songId }, '', url); }
	else { const url = new URL(window.location); if (url.searchParams.get('song') !== String(songId)) { url.searchParams.set('song', String(songId)); url.searchParams.delete('q'); history.replaceState({ song: songId }, '', url); } }

	// --- Reset Lyrics and Loading Flags ---
	processedLyrics.value = null;
	isLoadingLyrics.value = false;
	isLoadingConversion.value = false;
	isLoadingEnrichment.value = false; // Reset enrichment flag

	// --- ***** CACHE CHECK ***** ---
	let lyricsLoadedFromCache = false;
	const hasCachedLyrics = songResult.processedLyricsData && !songResult.isInstrumental; // Use songResult's instrumental status for check
	const isCachedInstrumental = songResult.hasOwnProperty('isInstrumental') && songResult.isInstrumental;

	if (hasCachedLyrics) {
		console.log(`Attempting to load lyrics for song ${songId} from history cache.`);
		try {
			processedLyrics.value = structuredClone(toRaw(songResult.processedLyricsData));
			lyricsLoadedFromCache = true;
			const index = searchHistory.value.findIndex(item => item.id === songId);
			if (index > -1) { const itemToMove = searchHistory.value.splice(index, 1)[0]; searchHistory.value.unshift(itemToMove); }
			console.log(`Successfully loaded lyrics for song ${songId} from cache.`);
			// *** Potential: Trigger enrichment even for cached data if desired? ***
			// if (processedLyrics.value?.isChinese && geminiApiKey.value) {
			//     console.log("Triggering Pinyin enrichment for cached lyrics...");
			//     enrichPinyinWithGemini(processedLyrics.value); // Run in background, don't await
			// }
		} catch (e) { console.error("Failed to clone lyrics from history cache:", e); processedLyrics.value = null; errorMessage.value = "Error loading lyrics from cache. Refetching..."; /* Allow fall-through */ }
	} else if (isCachedInstrumental) {
		console.log(`Song ${songId} identified as instrumental from history/initial data.`);
		processedLyrics.value = null; lyricsLoadedFromCache = true;
		const index = searchHistory.value.findIndex(item => item.id === songId);
		if (index > -1) { const itemToMove = searchHistory.value.splice(index, 1)[0]; searchHistory.value.unshift(itemToMove); }
	}

	// --- Fetch ONLY if not loaded from cache ---
	if (!lyricsLoadedFromCache) {
		console.log(`Lyrics for song ${songId} not in cache or fetch needed. Fetching...`);
		isLoadingLyrics.value = true;

		const controller = new AbortController();
		currentAbortController.value = controller;
		const signal = controller.signal;

		try {
			const lyricsData = await getLyrics(songId, signal);

			if (signal.aborted || lyricsData?.aborted) throw new DOMException('Aborted', 'AbortError');
			isLoadingLyrics.value = false;
			if (lyricsData === null) throw new Error(errorMessage.value || "Failed to retrieve lyrics data.");

			// --- Update Song Details & Process Lyrics (Post-Fetch) ---
			if (selectedSong.value?.id !== songId) { console.warn("Selection changed during lyrics fetch. Discarding."); return; }
			selectedSong.value = { ...selectedSong.value, trackName: lyricsData.trackName || selectedSong.value.trackName, artistName: lyricsData.artistName || selectedSong.value.artistName, albumName: lyricsData.albumName || selectedSong.value.albumName, duration: lyricsData.duration || selectedSong.value.duration, instrumental: lyricsData.instrumental || false };
			const currentSongIsInstrumental = selectedSong.value.instrumental;

			if (currentSongIsInstrumental) {
				console.log("Track is instrumental (post-fetch):", selectedSong.value.trackName);
				processedLyrics.value = null;
				addToHistory(selectedSong.value, true, null); // Add/update history as instrumental

			} else if (lyricsData.plainLyrics) {
				const plainLyrics = lyricsData.plainLyrics.trim(); // Trim whitespace
				if (!plainLyrics) { // Handle case where plainLyrics exists but is empty
					console.log("Plain lyrics text is empty after trim:", selectedSong.value.trackName);
					processedLyrics.value = null;
					errorMessage.value = 'Lyrics text is empty for this song.';
					addToHistory(selectedSong.value, false, null); // Add to history as having no lyrics
				} else {
					const isChinese = CHINESE_REGEX.test(plainLyrics);

					if (isChinese) {
						isLoadingConversion.value = true;
						conversionProgress.value = '(Attempting local conversion...)';
						errorMessage.value = ''; // Clear previous error
						await nextTick();
						let localResult = null;
						try { localResult = await tryLocalConversion(plainLyrics); }
						catch (localErr) { if (localErr.name === 'AbortError') throw localErr; else localResult = null; }

						if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
						if (selectedSong.value?.id !== songId) return; // Check again

						if (localResult) {
							isLoadingConversion.value = false; // Local conversion done
							processedLyrics.value = localResult; // Show local results immediately
							conversionProgress.value = '(Local processing complete)';
							await nextTick(); // Ensure UI updates with local pinyin

							// *** Start ENRICHMENT if key available ***
							if (geminiApiKey.value && !signal.aborted) {
								console.log("Starting background Pinyin enrichment...");
								try {
									await enrichPinyinWithGemini(processedLyrics.value); // Await completion
									console.log("Pinyin enrichment process finished.");
									// History is updated after enrichment completes (or fails)
								} catch (enrichError) {
									if (enrichError.name !== 'AbortError') {
										console.error("Error during Pinyin enrichment:", enrichError);
										// Keep existing errorMessage from enrichment function
									} else {
										console.log("Pinyin enrichment aborted.");
									}
								}
								// Regardless of enrichment success/failure, save the current state
								addToHistory(selectedSong.value, false, processedLyrics.value);

							} else {
								// No enrichment needed/possible, save local result to history
								console.log("Skipping enrichment, saving local results to history.");
								addToHistory(selectedSong.value, false, processedLyrics.value);
							}

						} else { // Local conversion failed, use Gemini fallback
							isLoadingConversion.value = true; // Keep true for Gemini fallback
							conversionProgress.value = '(Using cloud conversion...)'; await nextTick();
							// Add basic history entry now, watcher will update later
							if (!searchHistory.value.some(item => item.id === songId)) {
								addToHistory(selectedSong.value, false, null);
							}
							await convertChineseLyricsViaGemini(plainLyrics); // This sets isLoadingConversion=false inside
							// Watcher handles history update for fallback case
						}
					} else { // Non-Chinese lyrics
						if (selectedSong.value?.id !== songId) return;
						processedLyrics.value = { isChinese: false, lines: plainLyrics.split('\n').map(line => ({ items: [], singerTag: null, originalText: line })) };
						addToHistory(selectedSong.value, false, processedLyrics.value);
					}
				}

			} else { // No plainLyrics text returned
				if (selectedSong.value?.id !== songId) return;
				console.log("No plain lyrics text found (post-fetch):", selectedSong.value.trackName);
				processedLyrics.value = null;
				errorMessage.value = 'Lyrics text not found for this song.';
				addToHistory(selectedSong.value, false, null); // Add to history as having no lyrics
			}

		} catch (error) {
			if (error.name !== 'AbortError') {
				console.error("Error during song selection fetch/processing:", error);
				if (selectedSong.value?.id === songId) {
					errorMessage.value = `Error selecting song: ${error.message}`;
					if (!searchHistory.value.some(item => item.id === songId)) { addToHistory(selectedSong.value, selectedSong.value.instrumental); }
					selectedSong.value = null; const url = new URL(window.location); url.searchParams.delete('song'); history.replaceState(null, '', url);
				}
			} else { console.log("Song selection fetch/process aborted."); if (selectedSong.value?.id === songId) { selectedSong.value = null; } }
			if (selectedSong.value?.id === songId || !selectedSong.value) { isLoadingLyrics.value = false; isLoadingConversion.value = false; isLoadingEnrichment.value = false; conversionProgress.value = ''; enrichmentProgress.value = ''; if (error.name === 'AbortError') processedLyrics.value = null; }
		} finally {
			if (currentAbortController.value && currentAbortController.value.signal === signal) { currentAbortController.value = null; if (selectedSong.value?.id === songId) { isLoadingLyrics.value = false; } }
		}
	} else { // Loaded from cache
		console.log(`Finished loading song ${songId} from cache.`);
		isLoadingLyrics.value = false; isLoadingConversion.value = false; isLoadingEnrichment.value = false;
		await nextTick();
		// scrollToTop(); // Optional
	}
} // End selectSong


async function refreshLyrics() {
	if (!selectedSong.value || isLoadingLyrics.value || isLoadingConversion.value || isLoadingGuess.value || isLoadingSearch.value || isLoadingEnrichment.value) {
		return;
	}

	const songToRefresh = { ...selectedSong.value };
	const songId = songToRefresh.id;

	abortCurrentOperation('Refreshing lyrics');

	console.log("Refreshing lyrics for:", songToRefresh.trackName);

	// --- Reset State ---
	originalSearchQuery.value = ''; guessedSearchQuery.value = ''; noResultsFoundMessage.value = '';
	processedLyrics.value = null; errorMessage.value = ''; isLoadingLyrics.value = true; isLoadingConversion.value = false; isLoadingEnrichment.value = false; conversionProgress.value = ''; enrichmentProgress.value = '';

	const controller = new AbortController();
	currentAbortController.value = controller;
	const signal = controller.signal;

	try {
		const lyricsData = await getLyrics(songId, signal);

		if (signal.aborted || lyricsData?.aborted) throw new DOMException('Aborted', 'AbortError');
		isLoadingLyrics.value = false;
		if (lyricsData === null) throw new Error(errorMessage.value || "Failed to retrieve refreshed lyrics data.");
		if (selectedSong.value?.id !== songId) { console.warn("Selection changed during refresh. Discarding refreshed data."); return; }

		// Update instrumental status
		selectedSong.value.instrumental = lyricsData.instrumental || false;
		const refreshedIsInstrumental = selectedSong.value.instrumental;

		// Remove old history before adding updated
		const oldHistoryIndex = searchHistory.value.findIndex(item => item.id === songId);
		if (oldHistoryIndex > -1) searchHistory.value.splice(oldHistoryIndex, 1);

		// --- Process Refreshed Lyrics ---
		if (refreshedIsInstrumental) {
			console.log("Track is now instrumental after refresh:", songToRefresh.trackName);
			processedLyrics.value = null;
			addToHistory(selectedSong.value, true, null);

		} else if (lyricsData.plainLyrics) {
			const plainLyrics = lyricsData.plainLyrics.trim();
			if (!plainLyrics) { // Handle empty lyrics on refresh
				console.log("Refreshed plain lyrics text is empty after trim:", selectedSong.value.trackName);
				processedLyrics.value = null;
				errorMessage.value = 'Refreshed lyrics text is empty for this song.';
				addToHistory(selectedSong.value, false, null);
			} else {
				const isChinese = CHINESE_REGEX.test(plainLyrics);

				if (isChinese) {
					isLoadingConversion.value = true;
					conversionProgress.value = '(Attempting local conversion...)';
					errorMessage.value = ''; await nextTick();
					let localResult = null;
					try { localResult = await tryLocalConversion(plainLyrics); }
					catch (localErr) { if (localErr.name === 'AbortError') throw localErr; else localResult = null; }

					if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
					if (selectedSong.value?.id !== songId) { console.warn("Selection changed during refresh local conversion. Aborting."); return; }

					if (localResult) {
						isLoadingConversion.value = false;
						processedLyrics.value = localResult; // Show local result
						conversionProgress.value = '(Local processing complete)';
						await nextTick(); // Update UI

						// *** Start ENRICHMENT if key available ***
						if (geminiApiKey.value && !signal.aborted) {
							console.log("Starting background Pinyin enrichment on refresh...");
							try {
								await enrichPinyinWithGemini(processedLyrics.value);
								console.log("Pinyin enrichment process finished on refresh.");
							} catch (enrichError) {
								if (enrichError.name !== 'AbortError') console.error("Error during Pinyin enrichment on refresh:", enrichError); else console.log("Pinyin enrichment aborted on refresh.");
							}
							// Save final state after enrichment attempt
							addToHistory(selectedSong.value, false, processedLyrics.value);
						} else {
							console.log("Skipping enrichment on refresh, saving local results to history.");
							addToHistory(selectedSong.value, false, processedLyrics.value);
						}

					} else { // Local failed, use Gemini fallback
						console.log("Local conversion failed on refresh, falling back to Gemini API.");
						isLoadingConversion.value = true; // Keep true for fallback
						conversionProgress.value = '(Using cloud conversion...)'; await nextTick();
						if (!searchHistory.value.some(item => item.id === songId)) {
							addToHistory(selectedSong.value, false, null); // Add basic entry
						}
						await convertChineseLyricsViaGemini(plainLyrics);
						// Watcher handles history update for fallback
					}
				} else { // Non-Chinese on refresh
					if (selectedSong.value?.id !== songId) { console.warn("Selection changed during refresh non-Chinese processing. Aborting."); return; }
					console.log("Refreshed lyrics detected as non-Chinese.");
					processedLyrics.value = { isChinese: false, lines: plainLyrics.split('\n').map(line => ({ items: [], singerTag: null, originalText: line })) };
					addToHistory(selectedSong.value, false, processedLyrics.value);
				}
			}
		} else { // No plainLyrics on refresh
			if (selectedSong.value?.id !== songId) { console.warn("Selection changed during refresh 'no lyrics found'. Aborting."); return; }
			console.log("No plain lyrics text found on refresh for:", songToRefresh.trackName);
			processedLyrics.value = null;
			errorMessage.value = 'Lyrics text not found for this song (refresh).';
			addToHistory(selectedSong.value, false, null);
		}

	} catch (error) {
		if (error.name !== 'AbortError') {
			console.error("Error during lyrics refresh process:", error);
			if (selectedSong.value?.id === songId) { errorMessage.value = `Error refreshing lyrics: ${error.message}`; if (!searchHistory.value.some(item => item.id === songId)) { addToHistory(songToRefresh, songToRefresh.instrumental ?? false); } }
		} else { console.log("Lyrics refresh process aborted."); }
		if (selectedSong.value?.id === songId) { isLoadingLyrics.value = false; isLoadingConversion.value = false; isLoadingEnrichment.value = false; conversionProgress.value = ''; enrichmentProgress.value = ''; if (error.name === 'AbortError') processedLyrics.value = null; }
	} finally {
		if (currentAbortController.value && currentAbortController.value.signal === signal) { currentAbortController.value = null; if (selectedSong.value?.id === songId) { isLoadingLyrics.value = false; } }
	}
}


function goBackToSearch() {
	console.log("goBackToSearch called. Last searched query:", lastSearchedQuery.value);
	abortCurrentOperation('Navigating back to search/history');

	// Reset song-specific view state
	selectedSong.value = null;
	processedLyrics.value = null;
	errorMessage.value = '';
	noResultsFoundMessage.value = '';
	originalSearchQuery.value = '';
	guessedSearchQuery.value = '';
	conversionProgress.value = '';
	enrichmentProgress.value = ''; // Clear enrichment progress

	// Ensure all loading flags are false
	isLoadingSearch.value = false; isLoadingLyrics.value = false; isLoadingConversion.value = false; isLoadingGuess.value = false; isLoadingEnrichment.value = false;

	// Update URL and search input
	const url = new URL(window.location);
	url.searchParams.delete('song');

	if (lastSearchedQuery.value) {
		searchQuery.value = lastSearchedQuery.value;
		url.searchParams.set('q', lastSearchedQuery.value);
		history.pushState({ query: lastSearchedQuery.value }, '', url.toString());
		console.log(`Returned to search view. Restored query: "${lastSearchedQuery.value}". Existing results count: ${searchResults.value.length}`);
		// Keep existing searchResults
	} else {
		searchQuery.value = '';
		url.searchParams.delete('q');
		history.pushState({ query: null, song: null }, '', url.toString());
		searchResults.value = []; // Clear results if returning to empty state
		console.log("Returned to base view (no previous query context).");
	}

	nextTick(() => { scrollToTop(false); });
}

function selectFromHistory(historyItem) {
	if (isLoadingLyrics.value || isLoadingConversion.value || isLoadingSearch.value || isLoadingGuess.value || isLoadingEnrichment.value) {
		return;
	}
	if (selectedSong.value?.id === historyItem.id) { console.log("History item already selected."); return; }

	abortCurrentOperation('Selecting from history');

	console.log("Selecting from history:", historyItem.trackName);

	// Reset search/guess state
	originalSearchQuery.value = ''; guessedSearchQuery.value = ''; noResultsFoundMessage.value = ''; searchResults.value = [];
	conversionProgress.value = ''; enrichmentProgress.value = '';

	// Set selected song from history
	selectedSong.value = { id: historyItem.id, trackName: historyItem.trackName, artistName: historyItem.artistName, albumName: historyItem.albumName, duration: historyItem.duration, instrumental: historyItem.isInstrumental };
	const songId = selectedSong.value.id;

	// Deep copy lyrics data
	try { processedLyrics.value = historyItem.processedLyricsData ? structuredClone(toRaw(historyItem.processedLyricsData)) : null; }
	catch (e) { console.warn("structuredClone failed history item, using JSON fallback.", e); try { processedLyrics.value = historyItem.processedLyricsData ? JSON.parse(JSON.stringify(historyItem.processedLyricsData)) : null; } catch (jsonError) { console.error("Failed deep copy history lyrics JSON.", jsonError); processedLyrics.value = null; errorMessage.value = "Failed to load lyrics from history."; } }

	errorMessage.value = ''; // Clear any previous errors

	// Update URL
	const url = new URL(window.location); url.searchParams.set('song', String(songId)); url.searchParams.delete('q'); history.pushState({ song: songId }, '', url);

	// Move item to top
	const index = searchHistory.value.findIndex(item => item.id === historyItem.id);
	if (index > -1) { const itemToMove = searchHistory.value.splice(index, 1)[0]; searchHistory.value.unshift(itemToMove); }

	// *** Potential: Trigger enrichment even for cached data if desired? ***
	// if (processedLyrics.value?.isChinese && geminiApiKey.value) {
	//     console.log("Triggering Pinyin enrichment for history item...");
	//     enrichPinyinWithGemini(processedLyrics.value); // Run in background
	// }

	nextTick(() => { scrollToTop(false); });
}

function removeHistoryItem(index) {
	// Implementation unchanged...
	if (index >= 0 && index < searchHistory.value.length) { searchHistory.value.splice(index, 1); }
}

function clearHistory() {
	// Implementation unchanged...
	abortCurrentOperation('Clearing history'); searchHistory.value = [];
	originalSearchQuery.value = ''; guessedSearchQuery.value = ''; noResultsFoundMessage.value = '';
}

function scrollToTop(smooth = true) {
	// Implementation unchanged...
	window.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'instant' });
}

// --- Helper Functions ---
function formatDuration(seconds) {
	// Implementation unchanged...
	if (typeof seconds !== 'number' || isNaN(seconds) || seconds < 0) return '0:00';
	const minutes = Math.floor(seconds / 60); const remainingSeconds = Math.floor(seconds % 60);
	return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
}

function addToHistory(songData, isInstrumental, lyrics = null) {
	// Implementation unchanged... but called more deliberately now
	if (!songData || songData.id === undefined || songData.id === null) { console.warn("Attempted to add invalid song stub to history:", songData); return; }
	const existingIndex = searchHistory.value.findIndex(item => item.id === songData.id);
	if (existingIndex > -1) searchHistory.value.splice(existingIndex, 1);
	let lyricsToStore = null;
	if (lyrics && !isInstrumental) {
		try { lyricsToStore = structuredClone(toRaw(lyrics)); }
		catch (e) { console.warn("structuredClone failed history add, JSON fallback.", e); try { lyricsToStore = JSON.parse(JSON.stringify(lyrics)); } catch (jsonError) { console.error("Failed clone lyrics history JSON:", jsonError); lyricsToStore = null; } }
	}
	const entryData = { id: songData.id, trackName: songData.trackName, artistName: songData.artistName, albumName: songData.albumName || null, duration: songData.duration, isInstrumental: isInstrumental, processedLyricsData: lyricsToStore };
	searchHistory.value.unshift(entryData);
	if (searchHistory.value.length > MAX_HISTORY) searchHistory.value.pop();
}

// --- Lifecycle & Persistence ---

async function loadSongFromUrl(songIdStr) {
	// Implementation unchanged... relies on selectSong
	const id = parseInt(songIdStr, 10);
	if (isNaN(id)) { console.error("Invalid song ID in URL:", songIdStr); errorMessage.value = "Invalid song ID in URL."; history.replaceState(null, '', window.location.pathname); return; }
	console.log("Attempting to load song from URL:", id);
	if (selectedSong.value?.id === id && !isLoadingLyrics.value && !isLoadingConversion.value && !isLoadingEnrichment.value) { console.log("Song already loaded and not loading."); const url = new URL(window.location); if (url.searchParams.get('song') !== String(id)) { url.searchParams.set('song', String(id)); url.searchParams.delete('q'); history.replaceState({ song: id }, '', url); } return; }
	const historyItem = searchHistory.value.find(item => item.id === id);
	if (historyItem) { console.log("Found song details in history for URL load."); await selectSong(historyItem, true); }
	else { console.log("Song not in history, fetching details/lyrics for URL load..."); await selectSong({ id: id, trackName: "Loading...", artistName: "", albumName: "", duration: 0 }, true); }
	// Ensure URL is correct after potential fetch
	if (selectedSong.value?.id === id) { const url = new URL(window.location); url.searchParams.set('song', String(id)); url.searchParams.delete('q'); history.replaceState({ song: id }, '', url); }
}

async function handlePopState(event) {
	// Implementation unchanged... relies on loadSongFromUrl/handleSearch
	console.log("Popstate triggered:", window.location.search, event.state);
	abortCurrentOperation('Browser navigation');
	const urlParams = new URLSearchParams(window.location.search);
	const songIdParam = urlParams.get('song'); const queryParam = urlParams.get('q');
	if (songIdParam) {
		const id = parseInt(songIdParam, 10); if (isNaN(id)) return;
		if (!selectedSong.value || selectedSong.value.id !== id) { console.log("Popstate: Loading song", id); await loadSongFromUrl(String(id)); }
		else { console.log("Popstate: Song", id, "already selected."); searchResults.value = []; noResultsFoundMessage.value = ''; }
	} else if (queryParam) {
		const shouldRunSearch = searchQuery.value !== queryParam || selectedSong.value || (lastSearchedQuery.value === queryParam && searchResults.value.length === 0 && !isLoadingSearch.value && !noResultsFoundMessage.value);
		if (shouldRunSearch) { console.log("Popstate: Running search for", queryParam); searchQuery.value = queryParam; selectedSong.value = null; processedLyrics.value = null; errorMessage.value = ''; await handleSearch(); }
		else { console.log("Popstate: Already in search state for", queryParam); selectedSong.value = null; processedLyrics.value = null; errorMessage.value = ''; if (lastSearchedQuery.value !== queryParam) { searchQuery.value = queryParam; await handleSearch(); } }
	} else { console.log("Popstate: Returning to base state"); selectedSong.value = null; processedLyrics.value = null; searchResults.value = []; searchQuery.value = ''; errorMessage.value = ''; noResultsFoundMessage.value = ''; originalSearchQuery.value = ''; guessedSearchQuery.value = ''; lastSearchedQuery.value = ''; }
}


onMounted(async () => {
	// Load API Key, History, Check Pinyin Support (unchanged)
	const urlParams = new URLSearchParams(window.location.search);
	const keyFromUrl = urlParams.get('gemini_key'); let keyLoaded = false;
	if (keyFromUrl) { console.log("Found Gemini key in URL parameter."); geminiApiKey.value = keyFromUrl; showApiKeyInput.value = true; keyLoaded = true; try { const nextURL = new URL(window.location); nextURL.searchParams.delete('gemini_key'); history.replaceState(null, '', nextURL.toString()); } catch (e) { console.warn("Could not remove key from URL history.", e); } }
	if (!keyLoaded) { const storedKey = localStorage.getItem('geminiApiKey'); if (storedKey) { geminiApiKey.value = storedKey; keyLoaded = true; } }
	const storedHistory = localStorage.getItem('karaokeSearchHistory');
	if (storedHistory) { try { const parsedHistory = JSON.parse(storedHistory); if (Array.isArray(parsedHistory)) { searchHistory.value = parsedHistory.filter(item => item && typeof item.id === 'number' && typeof item.trackName === 'string' && item.trackName && typeof item.artistName === 'string' && item.artistName && (item.albumName === null || typeof item.albumName === 'string') && typeof item.duration === 'number' && item.duration >= 0 && typeof item.isInstrumental === 'boolean' && (item.processedLyricsData === null || (typeof item.processedLyricsData === 'object' && typeof item.processedLyricsData.isChinese === 'boolean' && Array.isArray(item.processedLyricsData.lines)))).slice(0, MAX_HISTORY); } else { localStorage.removeItem('karaokeSearchHistory'); } } catch (e) { console.error("Failed to parse search history:", e); localStorage.removeItem('karaokeSearchHistory'); } }
	if (!pinyin.isSupported()) console.warn("Warning: Tiny-pinyin may not be supported. Local conversion might fail.");

	// --- Initial Load Routing (unchanged) ---
	window.addEventListener('popstate', handlePopState);
	const songIdParam = urlParams.get('song'); const queryParam = urlParams.get('q');
	if (songIdParam) { await loadSongFromUrl(songIdParam); }
	else if (queryParam) { console.log("Initial load: Restoring search from URL:", queryParam); searchQuery.value = queryParam; await handleSearch(); }
	else { console.log("Initial load: No params."); history.replaceState({ query: null, song: null }, '', window.location.pathname); }
});

onUnmounted(() => {
	// Unchanged
	window.removeEventListener('popstate', handlePopState);
	abortCurrentOperation('Component unmounted');
});


// Watchers for persistence
watch(geminiApiKey, (newKey) => {
	// Unchanged
	if (newKey) localStorage.setItem('geminiApiKey', newKey);
	else localStorage.removeItem('geminiApiKey');
});

watch(searchHistory, (newHistory) => {
	// Unchanged
	try { localStorage.setItem('karaokeSearchHistory', JSON.stringify(newHistory)); }
	catch (e) { console.error("Failed to save search history:", e); }
}, { deep: true });

// Watcher to Update History Entry AFTER Gemini *Fallback* Conversion Finishes
// This watcher is now less critical for the *enrichment* flow, as that's handled explicitly.
// It remains useful if *local* conversion fails and the *full* Gemini conversion runs.
watch([isLoadingConversion, errorMessage, processedLyrics, selectedSong], ([loading, errorMsg, lyrics, currentSong], [prevLoading, prevErrorMsg, prevLyrics, prevSong]) => {
	const conversionJustFinished = prevLoading && !loading;

	// Only proceed if fallback conversion finished AND there's a selected song
	if (conversionJustFinished && currentSong) {
		const songId = currentSong.id;

		// Check if Gemini fallback was likely used (local failed or API key present AND conversion was loading)
		const localConversionLikelyFailed = errorMessage.value?.includes('Local conversion failed') || errorMessage.value?.includes('not supported') || conversionProgress.value?.includes('Cloud conversion');
		const geminiFallbackLikelyUsed = localConversionLikelyFailed && prevLoading; // Check prevLoading specifically for conversion

		if (!geminiFallbackLikelyUsed) {
			// console.log("History Watcher: Skipping, likely local conversion success or enrichment handled elsewhere.");
			return;
		}
		console.log(`History Watcher: Updating history for Song ${songId} after Gemini fallback conversion.`);

		const wasAborted = currentAbortController.value?.signal?.aborted || errorMsg?.toLowerCase().includes('cancel') || errorMsg?.toLowerCase().includes('abort') || conversionProgress.value?.toLowerCase().includes('(cancelled)');

		const historyIndex = searchHistory.value.findIndex(item => item.id === songId);
		if (historyIndex > -1) {
			let lyricsToStore = null;
			const currentIsInstrumental = currentSong.instrumental; // Should be false here

			// Check for critical errors during the fallback conversion
			const criticalErrorOccurred = (errorMsg && (errorMsg.toLowerCase().includes("error during conversion") || errorMsg.toLowerCase().includes("gemini api error") || errorMsg.toLowerCase().includes("api key required") || errorMsg.toLowerCase().includes("failed to parse") || errorMsg.toLowerCase().includes("blocked"))) || conversionProgress.value?.toLowerCase().includes('(error');

			if (!currentIsInstrumental && lyrics && lyrics.lines && lyrics.lines.length > 0 && !criticalErrorOccurred && !wasAborted) {
				try { lyricsToStore = structuredClone(toRaw(lyrics)); }
				catch (cloneError) { console.warn("structuredClone failed history watcher (fallback), JSON fallback.", cloneError); try { lyricsToStore = JSON.parse(JSON.stringify(lyrics)); } catch (jsonError) { console.error("Failed clone final Gemini fallback lyrics history JSON:", jsonError); lyricsToStore = null; } }
			} else { lyricsToStore = null; } // Null if instrumental, no lyrics, critical error, or aborted

			const updatedEntry = { ...toRaw(searchHistory.value[historyIndex]), processedLyricsData: lyricsToStore, isInstrumental: currentIsInstrumental };

			// Update only if data actually changed
			try {
				const originalEntryString = JSON.stringify(searchHistory.value[historyIndex]);
				const updatedEntryString = JSON.stringify(updatedEntry);
				if (originalEntryString !== updatedEntryString) {
					searchHistory.value.splice(historyIndex, 1, updatedEntry);
					console.log(`History updated via watcher (Fallback) for ${currentSong.trackName}. Lyrics stored: ${!!lyricsToStore}, Instrumental: ${currentIsInstrumental}, Error: ${!!criticalErrorOccurred}, Aborted: ${wasAborted}`);
				}
			} catch (stringifyError) { console.error("Error comparing history entries (fallback), updating anyway:", stringifyError); searchHistory.value.splice(historyIndex, 1, updatedEntry); }

		} else {
			// This case should be less likely now with explicit history adds
			console.warn(`Watcher (Fallback) adding history entry as it wasn't found: ${currentSong.trackName}`);
			addToHistory(currentSong, currentSong.instrumental, lyrics);
		}
	}
}, { deep: true });

</script>

<style>
/* Styles remain the same */
:root {
	--primary-color: #007bff;
	--primary-hover-color: #0056b3;
	--danger-color: #dc3545;
	--danger-hover-color: #a71d2a;
	--light-gray: #eee;
	--medium-gray: #ccc;
	--dark-gray: #999;
	--text-color: #333;
	--text-muted: #555;
	--text-light: #777;
	--bg-color: #f9f9f9;
	--content-bg: #fff;
	--error-bg: #f2dede;
	--error-border: #ebccd1;
	--error-text: #d9534f;
	--loading-bg: #eef;
	--api-key-bg: #fff0f0;
	--api-key-border: #fcc;
	--font-size-base: 16px;
	--font-size-small: 0.875rem;
	--font-size-smaller: 0.75rem;
	--font-size-large: 1.125rem;
	--font-size-xl: 1.25rem;
	--font-size-xxl: 1.5rem;
}

html {
	box-sizing: border-box;
}

*,
*:before,
*:after {
	box-sizing: inherit;
}

body {
	font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol", "Noto Sans SC";
	font-size: var(--font-size-base);
	line-height: 1.6;
	color: var(--text-color);
	background-color: #e9eef2;
	margin: 0;
	padding: 0;
	-webkit-font-smoothing: antialiased;
	-moz-osx-font-smoothing: grayscale;
}

.karaoke-app {
	width: 90svw;
	max-width: 800px;
	margin: 10px auto;
	padding: 15px;
	border: 1px solid var(--medium-gray);
	border-radius: 8px;
	background-color: var(--bg-color);
	box-shadow: 0 2px 10px rgba(0, 0, 0, 0.1);
	display: flex;
	flex-direction: column;
	padding-bottom: 40px;
}

h1,
h2,
h3 {
	text-align: center;
	color: var(--text-color);
	margin-top: 0;
	margin-bottom: 0.5em;
}

h1 {
	font-size: var(--font-size-xxl);
}

h2 {
	font-size: var(--font-size-xl);
}

h3 {
	font-size: var(--font-size-large);
	font-weight: normal;
	color: var(--text-muted);
}

.api-key-toggle {
	text-align: right;
	margin-bottom: 10px;
}

.toggle-api-key-button {
	background: none;
	border: none;
	color: var(--text-muted);
	padding: 2px 4px;
	font-size: var(--font-size-smaller);
	text-decoration: underline;
	cursor: pointer;
	transition: color 0.2s;
}

.toggle-api-key-button:hover {
	color: var(--primary-color);
}

.api-key-section {
	margin-bottom: 20px;
	background-color: var(--api-key-bg);
	padding: 15px;
	border: 1px solid var(--api-key-border);
	border-radius: 4px;
	display: flex;
	flex-direction: column;
}

.api-key-section label {
	margin-bottom: 5px;
	font-weight: bold;
	display: block;
	font-size: var(--font-size-small);
}

.api-key-section input {
	padding: 10px;
	border: 1px solid var(--medium-gray);
	border-radius: 4px;
	width: 100%;
	font-size: 1rem;
}

.api-key-notice {
	font-size: var(--font-size-smaller);
	color: var(--text-muted);
	margin-top: 10px;
	line-height: 1.4;
}

.search-section {
	display: flex;
	flex-direction: column;
	margin-bottom: 5px;
	gap: 10px;
}

.search-input-wrapper {
	position: relative;
	display: flex;
	flex-grow: 1;
}

.search-input-wrapper input[type="text"] {
	padding: 12px;
	border: 1px solid var(--medium-gray);
	border-radius: 4px;
	font-size: 1rem;
	-webkit-appearance: none;
	appearance: none;
	flex-grow: 1;
	padding-right: 35px;
	margin-bottom: 0;
	width: 100%;
}

.clear-search-button {
	position: absolute;
	right: 5px;
	top: 50%;
	transform: translateY(-50%);
	background: none;
	border: none;
	color: var(--dark-gray);
	font-size: 1.4rem;
	line-height: 1;
	padding: 5px;
	cursor: pointer;
	height: auto;
	min-height: unset;
	width: auto;
	display: flex;
	align-items: center;
	justify-content: center;
	transition: color 0.2s;
	z-index: 2;
}

.clear-search-button:hover {
	color: var(--text-color);
}

.search-section>button:not(.clear-search-button) {
	padding: 12px 15px;
	border: 1px solid var(--primary-color);
	background-color: var(--primary-color);
	color: white;
	border-radius: 4px;
	cursor: pointer;
	transition: background-color 0.2s;
	font-size: 1rem;
	width: 100%;
	min-height: 46px;
	display: flex;
	align-items: center;
	justify-content: center;
	flex-shrink: 0;
}

.search-section>button:not(.clear-search-button):hover:not(:disabled) {
	background-color: var(--primary-hover-color);
}

.search-section>button:not(.clear-search-button):disabled {
	background-color: #aaa;
	border-color: var(--dark-gray);
	cursor: not-allowed;
}

.status-messages-top {
	margin-top: 5px;
	margin-bottom: 15px;
}

.search-guess-feedback {
	padding: 8px 12px;
	margin: 5px 0 0 0;
	background-color: #e7f3fe;
	border: 1px solid #b3d7ff;
	border-radius: 4px;
	font-size: var(--font-size-small);
	color: #0c5464;
	text-align: center;
}

.search-guess-feedback b {
	font-weight: 600;
}

.search-guess-feedback .link-button {
	background: none;
	border: none;
	color: var(--primary-color);
	text-decoration: underline;
	padding: 0 2px;
	margin: 0;
	font-size: inherit;
	cursor: pointer;
}

.search-guess-feedback .link-button:hover {
	color: var(--primary-hover-color);
}

.status-messages {
	padding: 5px 0;
	display: flex;
	flex-direction: column;
	gap: 5px;
	align-items: stretch;
	justify-content: center;
	width: 100%;
}

.status-messages-bottom {
	padding: 10px 0;
	margin-top: 15px;
}

.no-results-message {
	margin: 10px 0 15px 0;
	padding: 0;
}

.no-results-message .error {
	margin: 0;
}

.loading,
.error {
	text-align: center;
	padding: 10px 15px;
	border-radius: 4px;
	margin: 0;
	font-size: var(--font-size-base);
	width: 100%;
	box-sizing: border-box;
}

.loading {
	color: var(--text-muted);
	background-color: var(--loading-bg);
	border: 1px solid #d6e4f0;
}

.error {
	color: var(--error-text);
	background-color: var(--error-bg);
	border: 1px solid var(--error-border);
	white-space: pre-wrap;
	word-wrap: break-word;
}

.search-results,
.search-history {
	margin-bottom: 20px;
	border-top: 1px solid var(--light-gray);
	padding-top: 20px;
}

.search-results h2,
.search-history h2 {
	margin-bottom: 15px;
	text-align: left;
}

.search-results ul,
.search-history ul {
	list-style: none;
	padding: 0;
	margin: 0;
}

.search-results li,
.search-history li.history-item {
	margin-bottom: 10px;
}

.search-history li.history-item {
	display: flex;
	align-items: center;
}

.search-results button,
.search-history button.history-select-button {
	background: none;
	border: none;
	color: var(--primary-color);
	text-decoration: none;
	cursor: pointer;
	padding: 8px 5px;
	text-align: left;
	font-size: 1rem;
	border-radius: 3px;
	flex-grow: 1;
	line-height: 1.4;
	display: block;
	width: calc(100% - 45px);
	overflow-wrap: break-word;
}

.search-results button:hover:not(:disabled),
.search-history button.history-select-button:hover:not(:disabled) {
	color: var(--primary-hover-color);
	background-color: #e9ecef;
}

.search-results button:disabled,
.search-history button.history-select-button:disabled,
.search-history button.history-remove-button:disabled {
	color: var(--dark-gray);
	text-decoration: none;
	cursor: not-allowed;
	background-color: transparent;
}

button.history-remove-button {
	background: none;
	border: 1px solid transparent;
	color: var(--danger-color);
	cursor: pointer;
	padding: 5px 10px;
	font-size: 1.3em;
	font-weight: normal;
	line-height: 1;
	margin-left: 10px;
	border-radius: 50%;
	flex-shrink: 0;
	transition: background-color 0.2s, border-color 0.2s, color 0.2s;
	width: 35px;
	height: 35px;
	display: flex;
	align-items: center;
	justify-content: center;
}

button.history-remove-button:hover:not(:disabled) {
	color: var(--danger-hover-color);
	background-color: #f8d7da;
}

.clear-history-button {
	background: none;
	border: none;
	color: var(--danger-color);
	text-decoration: underline;
	cursor: pointer;
	padding: 8px 5px;
	text-align: left;
	font-size: var(--font-size-small);
	margin-top: 15px;
	display: inline-block;
}

.clear-history-button:hover {
	color: var(--danger-hover-color);
}

.lyrics-display {
	margin-bottom: 20px;
	border-top: 1px solid var(--light-gray);
	padding-top: 15px;
	position: relative;
	flex-grow: 1;
	display: flex;
	flex-direction: column;
}

.song-header {
	display: flex;
	justify-content: space-between;
	align-items: center;
	margin-bottom: 15px;
	flex-shrink: 0;
}

.lyrics-display h2,
.lyrics-display h3,
.lyrics-display span em {
	text-align: left;
	margin-bottom: 0.2em;
	margin-right: 0;
	margin-left: 0;
	flex-shrink: 0;
	overflow-wrap: break-word;
}

.lyrics-display h2 {
	font-size: var(--font-size-xl);
	line-height: 1.3;
}

.lyrics-display h3 {
	margin-top: 0;
	color: var(--text-muted);
	font-weight: normal;
	font-size: var(--font-size-large);
}

.lyrics-display span em {
	color: var(--text-light);
	font-size: var(--font-size-small);
	display: block;
}

.back-button,
.refresh-button,
.back-to-top-button {
	display: inline-block;
	background: var(--light-gray);
	border: 1px solid var(--medium-gray);
	padding: 8px 14px;
	border-radius: 4px;
	cursor: pointer;
	font-size: var(--font-size-small);
	color: var(--text-color);
	transition: background-color 0.2s, border-color 0.2s;
	white-space: nowrap;
}

.back-button:hover:not(:disabled),
.refresh-button:hover:not(:disabled),
.back-to-top-button:hover:not(:disabled) {
	background: #ddd;
	border-color: #bbb;
}

.back-button:disabled,
.refresh-button:disabled,
.back-to-top-button:disabled {
	background: #f0f0f0;
	border-color: #ddd;
	color: var(--dark-gray);
	cursor: not-allowed;
}

.lyrics-content {
	margin-top: 15px;
	line-height: 1.8;
	font-size: var(--font-size-base);
	background: var(--content-bg);
	padding: 15px;
	border-radius: 4px;
	box-shadow: 0 1px 3px rgba(0, 0, 0, 0.06);
	overflow-wrap: break-word;
	overflow-y: auto;
	flex-grow: 1;
	-webkit-overflow-scrolling: touch;
}

.lyrics-plain {
	white-space: pre-wrap;
	text-align: left;
}

.lyrics-plain p {
	margin: 0 0 0.6em 0;
	text-align: left;
	min-height: 1.2em;
	font-size: var(--font-size-large);
}

.lyrics-plain p:empty::before,
.lyrics-plain p:has(br):empty::before {
	content: '\00a0';
	display: inline-block;
}

.lyrics-chinese {
	text-align: left;
}

.lyrics-chinese .lyrics-line {
	margin-bottom: 1em;
	padding-bottom: 0.25em;
	display: flex;
	flex-wrap: wrap;
	align-items: flex-start;
	text-align: left;
	border-bottom: 2px dotted var(--light-gray);
	min-height: 3.4em;
	position: relative;
	gap: 0.15em;
}

.lyrics-chinese .lyrics-line:last-child {
	margin-bottom: 0;
	border-bottom: none;
}

.singer-tag {
	flex: 0 0 auto;
	max-width: 100px;
	padding-right: 0.6em;
	margin-right: 0.4em;
	font-weight: bold;
	color: var(--text-light);
	font-size: var(--font-size-smaller);
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
	line-height: 1.4;
	padding-top: 0.1em;
	align-self: flex-start;
}

.char-pinyin-pair {
	display: inline-flex;
	flex-direction: column;
	align-items: center;
	margin: 0 0.15em 0.8em 0.15em;
	width: auto;
	text-align: center;
	vertical-align: top;
	position: relative;
	padding-top: 1em;
}

.pinyin {
	position: absolute;
	top: 0;
	left: 50%;
	transform: translateX(-50%);
	width: max-content;
	max-width: 150%;
	padding: 0 3px;
	box-sizing: border-box;
	font-size: 0.7em;
	color: var(--text-muted);
	height: 1.4em;
	line-height: 1.2;
	display: block;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: clip;
	font-family: inherit;
	min-width: 1px;
	user-select: none;
}

.pinyin:empty::before {
	content: '\00a0';
}

.char {
	font-size: 1.3rem;
	line-height: 1.3;
	display: block;
	color: #111;
	min-width: 1em;
	text-align: center;
	font-family: 'Noto Sans SC', 'Microsoft YaHei', system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
}

.lyrics-chinese .lyrics-line .char-pinyin-pair .char:empty::before {
	content: '\00a0';
}

.lyrics-display>div>p>i {
	display: block;
	text-align: center;
	font-size: var(--font-size-large);
	color: var(--text-muted);
	padding: 20px;
	flex-grow: 1;
	display: flex;
	align-items: center;
	justify-content: center;
}

.bottom-buttons-area {
	padding: 15px 0 5px 0;
	display: flex;
	justify-content: space-between;
	align-items: center;
	margin-top: auto;
	border-top: 1px solid var(--light-gray);
	flex-shrink: 0;
}

.app-footer {
	text-align: center;
	padding: 10px 15px;
	margin-top: 20px;
	font-size: var(--font-size-smaller);
	color: var(--text-light);
	border-top: 1px solid var(--light-gray);
	width: 100%;
	flex-shrink: 0;
}

@media (min-width: 768px) {
	.karaoke-app {
		padding: 20px;
		margin: 20px auto;
	}

	h1 {
		font-size: 2rem;
	}

	.search-section {
		flex-direction: row;
		align-items: stretch;
		gap: 0;
		margin-bottom: 5px;
	}

	.search-input-wrapper {
		margin-right: -1px;
	}

	.search-input-wrapper input[type="text"] {
		border-radius: 4px 0 0 4px;
		width: auto;
		margin-bottom: 0;
	}

	.clear-search-button {
		right: 8px;
	}

	.search-section>button:not(.clear-search-button) {
		border-radius: 0 4px 4px 0;
		width: auto;
		flex-shrink: 0;
		min-width: 120px;
		margin-bottom: 0;
	}

	.status-messages-top {
		margin-top: 8px;
		margin-bottom: 18px;
	}

	.search-guess-feedback {
		text-align: left;
	}

	.api-key-section {
		flex-direction: row;
		align-items: center;
		gap: 10px;
	}

	.api-key-section label {
		margin-bottom: 0;
		margin-right: 0;
		display: inline-block;
		flex-shrink: 0;
	}

	.api-key-section input {
		width: auto;
		min-width: 250px;
		margin-right: 0;
		flex-grow: 1;
	}

	.api-key-notice {
		margin-top: 0;
		flex-shrink: 1;
		max-width: none;
		text-align: left;
		margin-left: 5px;
	}

	.lyrics-content {
		padding: 20px;
	}

	.char {
		font-size: 1.4rem;
	}

	.pinyin {
		font-size: 0.65em;
	}

	.status-messages {
		flex-direction: row;
		gap: 10px;
		align-items: center;
	}

	.status-messages-bottom {
		justify-content: flex-start;
		margin-top: 20px;
		padding: 10px 0;
	}

	.no-results-message {
		justify-content: center;
	}

	.status-messages .loading,
	.status-messages .error {
		width: auto;
		flex-grow: 1;
		flex-shrink: 1;
	}

	.bottom-buttons-area {
		justify-content: space-between;
	}
}

@media (max-width: 400px) {
	h1 {
		font-size: var(--font-size-xl);
	}

	.lyrics-display h2 {
		font-size: var(--font-size-large);
	}

	.lyrics-display h3 {
		font-size: var(--font-size-base);
	}

	.char {
		font-size: 1.1rem;
	}

	.pinyin {
		font-size: 0.7em;
	}

	.char-pinyin-pair {
		min-width: 1.7em;
		margin: 0 0.1em 0.6em 0.1em;
		padding-top: 1.3em;
	}

	.lyrics-chinese .lyrics-line {
		min-height: 3.0em;
	}

	.back-button,
	.refresh-button,
	.back-to-top-button {
		padding: 6px 10px;
	}

	.search-results button,
	.search-history button.history-select-button {
		font-size: 0.9rem;
		width: calc(100% - 42px);
	}

	button.history-remove-button {
		font-size: 1.2em;
		width: 32px;
		height: 32px;
		margin-left: 5px;
	}

	.search-guess-feedback {
		font-size: var(--font-size-smaller);
	}

	.app-footer {
		font-size: 0.65rem;
	}

	.clear-search-button {
		font-size: 1.2rem;
	}

	.search-input-wrapper input[type="text"] {
		padding-right: 30px;
	}
}

@media (max-width: 767px) {
	.search-section {
		flex-direction: column;
		gap: 10px;
	}

	.search-input-wrapper input[type="text"] {
		border-radius: 4px;
		margin-right: 0;
	}

	.search-section>button:not(.clear-search-button) {
		width: 100%;
		border-radius: 4px;
	}
}
</style>
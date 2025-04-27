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
				placeholder="Enter key for cloud processing/query guessing" />
			<p class="api-key-notice">
				Attempts local processing first for lyrics. API key needed for cloud fallback, complex lyrics, or Pinyin query
				guessing. Stored locally, sent only to Google Gemini.
			</p>
		</div>

		<!-- Search Section -->
		<div class="search-section">
			<!-- ADDED: Wrapper for input and clear button -->
			<div class="search-input-wrapper">
				<input type="text" v-model="searchQuery" @keyup.enter="handleUserTriggerSearch"
					placeholder="Search song (e.g., 月亮代表我的心, yue liang dai biao wo de xin, Teresa Teng)" ref="searchInput" />
				<!-- ADDED: Clear Button -->
				<button v-if="searchQuery" @click="clearSearchQuery" class="clear-search-button" title="Clear search"
					type="button">✕</button>
			</div>
			<button @click="handleUserTriggerSearch" :disabled="isLoadingSearch || isLoadingGuess || !searchQuery">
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
			v-if="noResultsFoundMessage && !searchResults.length && !selectedSong && !isLoadingSearch && !isLoadingGuess && !isLoadingLyrics && !isLoadingConversion"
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
						:disabled="isLoadingLyrics || isLoadingConversion || isLoadingSearch || isLoadingGuess">
						{{ result.trackName }} - {{ result.artistName }} ({{ formatDuration(result.duration) }})
					</button>
				</li>
			</ul>
		</div>

		<!-- Selected Song & Lyrics -->
		<div
			v-if="selectedSong && ((processedLyrics && processedLyrics.lines) || selectedSong.instrumental || isLoadingConversion || isLoadingLyrics)"
			class="lyrics-display">
			<div class="song-header">
				<button @click="goBackToSearch" class="back-button">← Back</button>
				<button @click="refreshLyrics" class="refresh-button"
					:disabled="isLoadingLyrics || isLoadingConversion || isLoadingGuess">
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
			<div v-else-if="selectedSong.instrumental && !isLoadingLyrics && !isLoadingConversion">
				<p><i>(Instrumental)</i></p>
			</div>
			<!-- No lyrics found -->
			<div
				v-else-if="!isLoadingLyrics && !isLoadingConversion && !selectedSong.instrumental && (!processedLyrics || processedLyrics.lines.length === 0)">
				<p><i>No lyrics found or available for processing.</i></p>
			</div>
		</div>

		<!-- Search History -->
		<div v-if="searchHistory.length > 0 && !selectedSong" class="search-history">
			<h2>Search History</h2>
			<ul>
				<li v-for="(item, index) in searchHistory" :key="item.id" class="history-item">
					<button @click="selectFromHistory(item)"
						:disabled="isLoadingLyrics || isLoadingConversion || isLoadingSearch || isLoadingGuess"
						class="history-select-button">
						{{ item.trackName }} - {{ item.artistName }}
					</button>
					<button @click="removeHistoryItem(index)" title="Remove from history"
						:disabled="isLoadingLyrics || isLoadingConversion || isLoadingSearch || isLoadingGuess"
						class="history-remove-button">
						✕
					</button>
				</li>
			</ul>
			<button @click="clearHistory" v-if="searchHistory.length > 0" class="clear-history-button">Clear History</button>
		</div>


		<!-- Status Message Area (Bottom - Loading/Conversion/Errors) -->
		<div v-if="isLoadingLyrics || isLoadingConversion || errorMessage" class="status-messages status-messages-bottom">
			<!-- Loading messages (Lyrics & Conversion) -->
			<div v-if="isLoadingLyrics" class="loading">Loading lyrics...</div>
			<div v-if="isLoadingConversion" class="loading">
				Processing lyrics... {{ conversionProgress }}
			</div>
			<!-- General Error Message (excluding 'no results') -->
			<div v-if="errorMessage" class="error">{{ errorMessage }}</div>
		</div>

		<!-- Bottom Buttons Area (Back, Back to Top) -->
		<div v-if="selectedSong && !isLoadingSearch && !isLoadingLyrics && !isLoadingConversion"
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
const searchInput = ref(null); // Ref for the search input 
const searchQuery = ref('');
const searchResults = ref([]);
const selectedSong = ref(null);
const processedLyrics = ref(null); // Structure: { isChinese: bool, lines: [{ singerTag: string|null, items: [{char: string, pinyin: string|null}], originalText: string }] }
const searchHistory = ref([]);
const showApiKeyInput = ref(false);
const originalSearchQuery = ref(''); // Store original query if guess is used
const guessedSearchQuery = ref(''); // Store guessed query if guess is used
const noResultsFoundMessage = ref(''); // For specific "no results" message
const lastSearchedQuery = ref(''); // Store the actual query used for the last successful search

const isLoadingSearch = ref(false);     // Loading LRCLIB results
const isLoadingLyrics = ref(false);     // Loading lyrics text from LRCLIB
const isLoadingConversion = ref(false); // Processing lyrics (local or Gemini)
const isLoadingGuess = ref(false);      // Loading Gemini query guess
const conversionProgress = ref(''); // More detailed progress/status
const errorMessage = ref(''); // General error message (NOT for 'no results')

// --- Abort Controller ---
const currentAbortController = ref(null);

// --- Constants ---
const LRCLIB_BASE_URL = 'https://lrclib.net';
const GEMINI_API_URL_STREAMING = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:streamGenerateContent'; // DO NOT CHANGE MODEL/VERSION
const GEMINI_API_URL_NON_STREAMING = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent'; // DO NOT CHANGE MODEL/VERSION
const CHINESE_REGEX = /[\u4E00-\u9FFF\u3400-\u4DBF]/; // Basic check for any CJK Unified Ideograph
const SINGER_TAG_REGEX = /^(\[[^\]]+?\]:?\s*)/; // Regex to find tag at start: [TAG] or [TAG]: potentially followed by space
const MAX_HISTORY = 20;
const API_INPUT_CHUNK_SIZE = 20; // For Gemini chunking

// --- Local Conversion ---
let openccConverter = null; // Lazy initialized OpenCC converter (TW -> CN)
let openccS2TConverter = null; // Lazy initialized OpenCC converter (CN -> TW)

// --- Gemini Schemas ---
// For Lyrics Processing (remains the same)
const GEMINI_LYRICS_SCHEMA = { type: "OBJECT", properties: { lines: { type: "ARRAY", description: "An array where each element represents a line from the original lyrics chunk.", items: { type: "OBJECT", description: "Represents a single line with its singer tag (if any), characters, and corresponding pinyin.", properties: { singerTag: { type: "STRING", nullable: true, description: "The identified singer/speaker tag (e.g., '[MALE]', '[DUET]', '[John]:') found EXACTLY at the beginning of the line, including brackets and any trailing colon. Should be null if no such tag is detected at the very start." }, chars: { type: "ARRAY", description: "An array of single characters (Simplified Chinese or original non-Chinese) for the *lyric portion* of the line (excluding the singer tag). Preserve original case for non-Chinese. Each element must be a single character string.", items: { type: "STRING" } }, pinyins: { type: "ARRAY", description: "An array of Hanyu Pinyin strings (with tone marks) corresponding to the characters in the 'chars' array. Use null for non-Chinese characters or punctuation/symbols. This array MUST have the same length as the 'chars' array.", items: { type: "STRING", nullable: true } } }, required: ["singerTag", "chars", "pinyins"] } } }, required: ["lines"] };

// For Query Guessing
const GEMINI_GUESS_SCHEMA = {
	type: "OBJECT",
	properties: {
		guessed_traditional_chinese_title: {
			type: "STRING",
			nullable: true,
			description: "If the input query appears to be pinyin, an English name, or a fragment primarily related to a Chinese song TITLE, provide the most likely full song title in Traditional Chinese characters. Return null if no reasonable song title guess can be made, or if the input seems to be only an artist."
		},
		guessed_traditional_chinese_artist: {
			type: "STRING",
			nullable: true,
			description: "If the input query appears to be pinyin, an English name, or a fragment primarily related to a Chinese ARTIST name, provide the most likely full artist name in Traditional Chinese characters. Return null if no reasonable artist guess can be made, or if the input seems to be only a song title."
		},
		original_query: {
			type: "STRING",
			description: "The original input query, returned verbatim."
		}
	},
	required: ["guessed_traditional_chinese_title", "guessed_traditional_chinese_artist", "original_query"]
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
	conversionProgress.value = '';
	errorMessage.value = ''; // Clear general error on abort
	noResultsFoundMessage.value = ''; // Clear no results message on abort
}

async function initializeOpenCC(type = 'tw2cn') {
	// Same implementation as before...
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
	// Same implementation as before...
	console.log("Attempting local conversion...");
	if (!pinyin.isSupported()) {
		console.warn("Tiny-pinyin not supported in this environment.");
		return null; // Signal failure: Can't do pinyin locally
	}

	// Initialize OpenCC converter (TW -> CN) if not already done
	try {
		await initializeOpenCC('tw2cn'); // Ensure converter is ready
		if (!openccConverter) {
			return null; // Signal failure: Can't simplify locally
		}
	} catch (initErr) {
		return null; // Initialization failed
	}


	try {
		conversionProgress.value = '(Converting to Simplified...)';
		await nextTick();
		const simplifiedLyrics = await openccConverter(plainLyrics);
		const lines = simplifiedLyrics.split('\n');
		const processedLines = [];
		const totalLines = lines.length;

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
					const result = pinyin.convertToPinyin(char, { toneType: 'symbol', type: 'string' });
					if (result !== char) {
						pinyinResult = String(result).toLowerCase();
					}
				}
				items.push({ char: char, pinyin: pinyinResult });
			}

			processedLines.push({
				items,
				singerTag,
				originalText: currentLineText
			});

			if ((i + 1) % 10 === 0 || i === totalLines - 1) {
				conversionProgress.value = `(Processing Pinyin ${i + 1}/${totalLines} lines...)`;
				await nextTick();
			}
		}

		console.log("Local conversion successful.");
		return { isChinese: true, lines: processedLines };

	} catch (error) {
		if (error.name === 'AbortError') {
			console.log("Local conversion caught abort signal.");
		} else {
			console.error("Local conversion process failed:", error);
			errorMessage.value = `Local conversion failed: ${error.message}`;
		}
		return null;
	}
}

function clearSearchQuery() {
	searchQuery.value = '';
	// Optional: Focus the input after clearing
	// nextTick ensures the input is visible if it was hidden by v-if logic elsewhere (unlikely here)
	nextTick(() => {
		searchInput.value?.focus();
	});
	// Maybe clear related states if needed? Usually not required for just clearing input.
	// originalSearchQuery.value = '';
	// guessedSearchQuery.value = '';
	// noResultsFoundMessage.value = '';
	// searchResults.value = []; // Decide if clearing should also clear results/messages
}

// --- API Functions (LRCLIB & Gemini) ---

async function getChineseTitleArtistGuess(query, apiKey, signal) {
	if (!apiKey) {
		console.warn("Gemini API Key not provided for query guessing.");
		// Return structure indicating no guess possible due to missing key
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
			response_schema: GEMINI_GUESS_SCHEMA, // Using the updated schema
			temperature: 0.2 // Slightly increased flexibility
		},
		safetySettings: [ // Keep safety settings relaxed for general queries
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
			let errorBodyText = await response.text();
			console.error("Gemini Guess Error Response Body:", errorBodyText);
			let errorJson = {};
			try { errorJson = JSON.parse(errorBodyText); } catch (e) { /* ignore */ }
			const geminiMessage = errorJson.error?.message || 'Unknown error during guess';
			let friendlyMessage = `Gemini guess error (${response.status} ${response.statusText}). ${geminiMessage}`;
			throw new Error(friendlyMessage);
		}

		const data = await response.json();
		const candidate = data?.candidates?.[0];
		if (!candidate?.content?.parts?.[0]?.text) {
			const finishReason = candidate?.finishReason;
			const safetyRatings = candidate?.safetyRatings;
			const promptFeedback = data.promptFeedback;
			if (promptFeedback?.blockReason) throw new Error(`Gemini blocked guess prompt: ${promptFeedback.blockReason}`);
			if (safetyRatings?.some(r => r.blocked)) throw new Error(`Gemini blocked guess response due to safety settings (${safetyRatings.find(r => r.blocked)?.category || 'Unknown'}).`);
			if (finishReason && finishReason !== 'STOP') throw new Error(`Guess generation stopped unexpectedly: ${finishReason}`);
			throw new Error("Invalid response structure from Gemini guess API.");
		}

		const jsonText = candidate.content.parts[0].text.trim();
		let cleanedJsonText = jsonText;
		if (cleanedJsonText.startsWith('```json')) cleanedJsonText = cleanedJsonText.substring(7).trimStart();
		if (cleanedJsonText.endsWith('```')) cleanedJsonText = cleanedJsonText.substring(0, cleanedJsonText.length - 3).trimEnd();
		const result = JSON.parse(cleanedJsonText);

		// Validate the structure according to the *new* schema
		if (result && typeof result.original_query === 'string' &&
			(result.guessed_traditional_chinese_title === null || typeof result.guessed_traditional_chinese_title === 'string') &&
			(result.guessed_traditional_chinese_artist === null || typeof result.guessed_traditional_chinese_artist === 'string')) {
			const guessedTitle = result.guessed_traditional_chinese_title || null;
			const guessedArtist = result.guessed_traditional_chinese_artist || null;

			console.log("Gemini guess result:", { guessedTitle, guessedArtist });
			return { guessedTitle, guessedArtist, originalQuery: result.original_query, aborted: false };
		} else {
			throw new Error("Parsed JSON from guess API missing required fields or has incorrect types.");
		}

	} catch (error) {
		if (error.name === 'AbortError') {
			console.log('Gemini guess fetch aborted.');
			return { guessedTitle: null, guessedArtist: null, originalQuery: query, aborted: true };
		} else {
			console.error('Error getting Gemini query guess:', error);
			errorMessage.value = `Failed to get query guess: ${error.message}`;
			// Return original query on error, no guess made
			return { guessedTitle: null, guessedArtist: null, originalQuery: query, aborted: false };
		}
	}
}

async function searchSongs(queryToSearch) {
	// Same implementation as before...
	if (!queryToSearch) return;
	isLoadingSearch.value = true;
	errorMessage.value = '';
	noResultsFoundMessage.value = '';

	const signal = currentAbortController.value?.signal;
	if (!signal) {
		console.warn("No abort signal available for searchSongs call.");
		const tempController = new AbortController();
		signal = tempController.signal;
	}

	try {
		const url = `${LRCLIB_BASE_URL}/api/search?q=${encodeURIComponent(queryToSearch)}`;
		console.log("Searching LRCLIB with query:", queryToSearch);
		const response = await fetch(url, { signal });

		if (!response.ok) {
			throw new Error(`LRCLIB search failed: ${response.statusText} (Status: ${response.status})`);
		}
		const data = await response.json();

		if (!signal.aborted) {
			const currentEffectiveQuery = guessedSearchQuery.value || searchQuery.value;
			// Make comparison more robust by comparing against lastSearchedQuery
			if (queryToSearch === lastSearchedQuery.value) {
				searchResults.value = data || [];
				if (searchResults.value.length === 0) {
					if (guessedSearchQuery.value && originalSearchQuery.value) {
						noResultsFoundMessage.value = `No results found for guessed query "${guessedSearchQuery.value}". Try searching for "${originalSearchQuery.value}" or refining your search.`;
					} else {
						noResultsFoundMessage.value = `No results found for "${queryToSearch}". Try different keywords.`;
					}
				}
			} else {
				console.log("Search results received, but query context has changed. Discarding.");
			}
		} else {
			console.log("LRCLIB search aborted before processing results.");
		}
	} catch (error) {
		if (error.name === 'AbortError') {
			console.log('LRCLIB search fetch aborted successfully.');
		} else {
			console.error('Error searching songs:', error);
			// Only set error if not aborted and query still matches last search attempt
			if (queryToSearch === lastSearchedQuery.value) {
				errorMessage.value = `Error searching songs: ${error.message}`;
			}
		}
	} finally {
		if (!signal.aborted) {
			// If the current active controller is for *this* operation, clear loading.
			if (currentAbortController.value && currentAbortController.value.signal === signal) {
				isLoadingSearch.value = false;
			} else if (!currentAbortController.value) {
				// If no controller is active (e.g., search finished normally), clear loading.
				isLoadingSearch.value = false;
			} else {
				console.log("SearchSongs finished, but a newer operation is active. Loading state managed elsewhere.");
			}
		}
		// Controller cleanup handled by handleSearch or abortCurrentOperation
	}
}

async function getLyrics(songId, signal) {
	// Same implementation as before...
	errorMessage.value = '';
	try {
		const url = `${LRCLIB_BASE_URL}/api/get/${songId}`;
		const response = await fetch(url, { signal });

		if (response.status === 404) {
			console.warn(`Lyrics not found in LRCLIB for ID: ${songId}`);
			return { plainLyrics: null, syncedLyrics: null, instrumental: false };
		}
		if (!response.ok) {
			throw new Error(`LRCLIB get failed: ${response.statusText} (Status: ${response.status})`);
		}
		const data = await response.json();
		// Add song details to the returned data if available
		const songDetails = {
			trackName: data.trackName,
			artistName: data.artistName,
			albumName: data.albumName,
			duration: data.duration
		};
		return { ...data, ...songDetails }; // Contains plainLyrics, syncedLyrics, instrumental, and song details

	} catch (error) {
		if (error.name === 'AbortError') {
			console.log('Get lyrics fetch aborted successfully.');
			return { aborted: true };
		} else {
			console.error('Error getting lyrics:', error);
			errorMessage.value = `Error fetching lyrics: ${error.message}`;
			return null;
		}
	}
}

// --- Gemini Streaming / Fallback Conversion ---
function transformRawLineData(lineData, originalLineText = "??") {
	// Same implementation as before...
	if (!lineData || typeof lineData !== 'object' || !Array.isArray(lineData.chars) || !Array.isArray(lineData.pinyins) || typeof lineData.singerTag === 'undefined') {
		console.warn(`Invalid line structure received from API:`, lineData, `Original line approx: "${originalLineText}"`);
		return { items: [{ char: `[Invalid API Data for line: ${originalLineText}]`, pinyin: null }], singerTag: null, originalText: `[Invalid API Data] ${originalLineText}` };
	}

	const singerTag = lineData.singerTag === "" || lineData.singerTag === undefined || lineData.singerTag === null ? null : lineData.singerTag;

	const maxLength = Math.max(lineData.chars.length, lineData.pinyins.length);
	if (lineData.chars.length !== lineData.pinyins.length) {
		console.warn(`Mismatched lengths in API response. Chars: ${lineData.chars.length}, Pinyins: ${lineData.pinyins.length}. Padding/truncating. Orig: "${originalLineText}"`, lineData);
	}

	const items = [];
	for (let i = 0; i < maxLength; i++) {
		const char = (i < lineData.chars.length && typeof lineData.chars[i] === 'string') ? lineData.chars[i] : '?';
		const pinyin = (i < lineData.pinyins.length && (typeof lineData.pinyins[i] === 'string' || lineData.pinyins[i] === null)) ? lineData.pinyins[i] : null;
		items.push({ char, pinyin });
	}
	const reconstructedOriginal = lineData.chars.join('');
	if (lineData.chars.length === 0 && lineData.pinyins.length === 0) {
		return { items: [], singerTag: singerTag, originalText: "" };
	}
	return { items, singerTag, originalText: reconstructedOriginal };
}

async function streamProcessLyricsChunk(lyricsChunkText, apiKey, schema, abortSignal, onLinesReceived, onError, onComplete) {
	// Same implementation as before...
	if (!lyricsChunkText || !lyricsChunkText.trim()) {
		onComplete(); return;
	}
	if (abortSignal.aborted) {
		onError(new DOMException('Operation aborted before chunk processing', 'AbortError')); onComplete(); return;
	}

	let accumulatedJsonText = '';
	let lastProcessedLineIndex = -1;
	let fullResponseReceived = false;
	let finalError = null;
	let processedLineCount = 0;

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
          - If it is a Simplified Chinese character, provide its Hanyu Pinyin with tone marks (e.g., 'ài', 'wǒ', 'shì').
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
		const requestBody = {
			contents: [{ parts: [{ text: prompt }] }],
			generationConfig: {
				response_mime_type: "application/json",
				response_schema: schema,
				temperature: 0.2
			},
			safetySettings: [
				{ category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_NONE" },
				{ category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_NONE" },
				{ category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold: "BLOCK_NONE" },
				{ category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_NONE" },
			]
		};
		const requestUrl = `${GEMINI_API_URL_STREAMING}?key=${apiKey}&alt=sse`;
		const response = await fetch(requestUrl, { method: 'POST', headers: { 'Content-Type': 'application/json', }, body: JSON.stringify(requestBody), signal: abortSignal });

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
				currentBuffer += value; const messageBoundary = "\n\n"; let boundaryIndex;
				while ((boundaryIndex = currentBuffer.indexOf(messageBoundary)) !== -1) {
					const message = currentBuffer.substring(0, boundaryIndex); currentBuffer = currentBuffer.substring(boundaryIndex + messageBoundary.length);
					if (abortSignal.aborted) break;
					const lines = message.split('\n');
					for (const line of lines) {
						if (line.startsWith('data:')) {
							const jsonDataChunk = line.substring(5).trim(); if (!jsonDataChunk) continue;
							try {
								const chunkData = JSON.parse(jsonDataChunk); const textContent = chunkData.candidates?.[0]?.content?.parts?.[0]?.text;
								if (textContent !== undefined && textContent !== null) {
									accumulatedJsonText += textContent;
									try {
										let potentialJsonString = accumulatedJsonText.trim();
										if (potentialJsonString.startsWith('{') && potentialJsonString.endsWith('}')) {
											const linesMatch = potentialJsonString.match(/"lines"\s*:\s*(\[.*)/s);
											if (linesMatch && linesMatch[1]) {
												let linesArrayString = linesMatch[1]; const lastBracketIndex = linesArrayString.lastIndexOf(']');
												if (lastBracketIndex > 0) {
													let arraySegment = linesArrayString.substring(0, lastBracketIndex + 1);
													const objectRegex = /\{"singerTag":(?:null|".*?"),"chars":\[.*?],"pinyins":\[.*?]\}\s*(?=,|\s*\])/g;
													let parseableSegment = '['; let objectsFoundCount = 0; let lastIndex = 0; let match;
													while ((match = objectRegex.exec(arraySegment)) !== null) {
														if (match.index >= lastIndex) {
															try {
																const tempParsed = JSON.parse(match[0]);
																if (tempParsed && typeof tempParsed === 'object' && 'singerTag' in tempParsed && Array.isArray(tempParsed.chars) && Array.isArray(tempParsed.pinyins)) {
																	if (objectsFoundCount > 0) parseableSegment += ','; parseableSegment += match[0]; objectsFoundCount++; lastIndex = match.index + match[0].length;
																} else { break; }
															} catch (objParseError) { break; }
														}
													}
													parseableSegment += ']';
													if (objectsFoundCount > 0) {
														try {
															const currentParsedObjects = JSON.parse(parseableSegment);
															if (Array.isArray(currentParsedObjects) && currentParsedObjects.length > lastProcessedLineIndex + 1) {
																const newRawLines = currentParsedObjects.slice(lastProcessedLineIndex + 1);
																const originalChunkLines = lyricsChunkText.split('\n');
																const transformedNewLines = newRawLines.map((rawLine, idx) => {
																	const originalIndexInChunk = lastProcessedLineIndex + 1 + idx; const originalTextForContext = originalChunkLines[originalIndexInChunk] ?? `[Line ${originalIndexInChunk} Missing]`;
																	return transformRawLineData(rawLine, originalTextForContext);
																});
																if (transformedNewLines.length > 0) { onLinesReceived(transformedNewLines); lastProcessedLineIndex += transformedNewLines.length; processedLineCount += transformedNewLines.length; }
															}
														} catch (segmentParseError) { /* Incomplete segment */ }
													}
												}
											}
										}
									} catch (incrementalParseError) { /* Ignore intermediate errors */ }
								} else {
									const finishReason = chunkData.candidates?.[0]?.finishReason; const safetyRatings = chunkData.candidates?.[0]?.safetyRatings; const promptFeedback = chunkData.promptFeedback;
									if (promptFeedback?.blockReason) { console.error(`Gemini prompt blocked: ${promptFeedback.blockReason}`, promptFeedback); throw new Error(`Gemini blocked the request: ${promptFeedback.blockReason}`); }
									if (safetyRatings?.some(r => r.blocked)) { const blockedReason = safetyRatings.find(r => r.blocked)?.category || 'Unknown'; console.error(`Gemini response blocked due to safety ratings: ${blockedReason}`, safetyRatings); throw new Error(`Gemini blocked the response due to safety settings (${blockedReason}).`); }
									if (finishReason && finishReason !== 'STOP') { console.warn(`Stream for chunk finished with reason: ${finishReason}`); if (finishReason === 'MAX_TOKENS') finalError = new Error("Processing chunk stopped: Max length reached."); else if (finishReason === 'SAFETY') finalError = new Error(`Processing chunk stopped due to safety settings.`); else finalError = new Error(`Processing chunk stopped unexpectedly: ${finishReason}`); }
									if (finishReason === 'STOP') { fullResponseReceived = true; }
								}
							} catch (parseError) { console.error(`Error parsing SSE data chunk:`, parseError, `Chunk: "${jsonDataChunk}"`); if (!finalError) finalError = new Error(`Error parsing streaming data: ${parseError.message}`); }
						}
					}
					if (abortSignal.aborted) break;
				}
			}
		}
		let finalParsedLines = [];
		if (!finalError && accumulatedJsonText && !abortSignal.aborted) {
			accumulatedJsonText = accumulatedJsonText.trim();
			if (accumulatedJsonText.startsWith('```json')) accumulatedJsonText = accumulatedJsonText.substring(7).trimStart();
			if (accumulatedJsonText.endsWith('```')) accumulatedJsonText = accumulatedJsonText.substring(0, accumulatedJsonText.length - 3).trimEnd();
			if (accumulatedJsonText) {
				try {
					const finalResult = JSON.parse(accumulatedJsonText);
					if (finalResult?.lines && Array.isArray(finalResult.lines)) { finalParsedLines = finalResult.lines; }
					else { console.error("Final JSON structure incorrect:", finalResult); if (!finalError) finalError = new Error("Invalid final JSON structure from API."); }
				} catch (finalParseError) { console.error("!!! Failed to parse FINAL JSON !!!", finalParseError, `Text: "${accumulatedJsonText}"`); if (!finalError) finalError = new Error(`Failed to parse final API response: ${finalParseError.message}`); }
			}
		}
		if (!finalError && !abortSignal.aborted && finalParsedLines.length > lastProcessedLineIndex + 1) {
			const newRawLines = finalParsedLines.slice(lastProcessedLineIndex + 1);
			const originalChunkLines = lyricsChunkText.split('\n');
			const transformedNewLines = newRawLines.map((rawLine, idx) => {
				const originalIndexInChunk = lastProcessedLineIndex + 1 + idx; const originalTextForContext = originalChunkLines[originalIndexInChunk] ?? `[Line ${originalIndexInChunk} Missing]`;
				return transformRawLineData(rawLine, originalTextForContext);
			});
			if (transformedNewLines.length > 0) { onLinesReceived(transformedNewLines); lastProcessedLineIndex += transformedNewLines.length; processedLineCount += transformedNewLines.length; }
		}
		const inputChunkLineCount = lyricsChunkText.split('\n').length;
		if (!finalError && !abortSignal.aborted && (processedLineCount < inputChunkLineCount) && fullResponseReceived) {
			// console.warn(`Processed ${processedLineCount} lines via API, but input chunk had ${inputChunkLineCount}.`);
		}
	} catch (error) {
		if (error.name === 'AbortError') { console.log('Stream processing aborted for chunk.'); if (!finalError) finalError = error; }
		else { console.error('!!! Error in streamProcessLyricsChunk !!!:', error); if (!finalError) finalError = error; }
	} finally { if (finalError) { onError(finalError); } onComplete(); }
}

async function convertChineseLyricsViaGemini(plainLyrics) {
	// Same implementation as before...
	if (!geminiApiKey.value) {
		errorMessage.value = "Local processing failed. Please enter your Gemini API Key for cloud conversion fallback.";
		showApiKeyInput.value = true; isLoadingConversion.value = false; conversionProgress.value = '(API Key Required)'; return;
	}
	const signal = currentAbortController.value?.signal;
	if (signal?.aborted) { console.log("Gemini conversion aborted before starting."); return; }
	if (!signal) { console.error("!!! AbortController signal missing in convertChineseLyricsViaGemini !!!"); errorMessage.value = "Internal error: Missing control signal for conversion."; isLoadingConversion.value = false; return; }

	isLoadingConversion.value = true; errorMessage.value = ''; conversionProgress.value = '(Starting cloud conversion...)';
	processedLyrics.value = { isChinese: true, lines: [] };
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
					if (processedLyrics.value?.lines) {
						processedLyrics.value.lines = processedLyrics.value.lines.concat(newLines); totalLinesProcessed += newLines.length;
						conversionProgress.value = `(Cloud chunk ${chunkIndex + 1}/${numChunks}, Line ${totalLinesProcessed}/${totalInputLines}...)`; nextTick();
					} else { console.error("processedLyrics state invalid."); overallError = new Error("Internal state error during conversion."); reject(overallError); }
				};
				const handleStreamError = (error) => {
					if (error.name !== 'AbortError') {
						console.error(`Error during Gemini conversion (Chunk ${chunkIndex + 1}):`, error); errorMessage.value = `Gemini error: ${error.message}. Partial results may be shown.`; overallError = error; conversionProgress.value = `(Error in Cloud Chunk ${chunkIndex + 1})`; reject(error);
					} else { console.log(`Gemini Chunk ${chunkIndex + 1} aborted.`); overallError = error; resolve(); }
				};
				const handleStreamComplete = () => { resolve(); };
				streamProcessLyricsChunk(chunkText, geminiApiKey.value, GEMINI_LYRICS_SCHEMA, signal, handleNewLines, handleStreamError, handleStreamComplete);
			});
		}
	} catch (error) {
		if (error.name !== 'AbortError') {
			console.error('!!! Overall error during Gemini chunked conversion !!!:', error); if (!errorMessage.value) errorMessage.value = `Unexpected error during cloud conversion: ${error.message}`; overallError = error;
		} else { console.log("Overall Gemini conversion aborted."); overallError = error; }
	} finally {
		isLoadingConversion.value = false;
		if (overallError?.name === 'AbortError' || signal.aborted) conversionProgress.value = '(Cloud conversion Cancelled)';
		else if (overallError) conversionProgress.value = `(Cloud conversion finished with error)`;
		else conversionProgress.value = `(Cloud conversion Complete - ${totalLinesProcessed} lines processed)`;
		setTimeout(() => { const isErrorOrCancel = overallError || signal.aborted || conversionProgress.value?.includes('Cancelled') || conversionProgress.value?.includes('error'); if (!isErrorOrCancel || !errorMessage.value) conversionProgress.value = ''; }, 5000);
		if (overallError && overallError.name !== 'AbortError' && (!processedLyrics.value || !processedLyrics.value.lines || processedLyrics.value.lines.length === 0)) {
			console.warn("Gemini conversion failed, falling back to plain text display."); errorMessage.value = `Cloud conversion failed. Displaying raw lyrics. Error: ${overallError.message}`;
			processedLyrics.value = { isChinese: false, lines: plainLyrics.split('\n').map(line => ({ items: [], singerTag: null, originalText: line })) };
		} else if (!overallError && !signal.aborted) {
			const nonEmptyInputLines = linesArray.filter(line => line.trim() !== '').length;
			if (totalLinesProcessed < nonEmptyInputLines) console.warn(`Potential Issue: Gemini processed lines (${totalLinesProcessed}) less than non-empty input lines (${nonEmptyInputLines}).`);
		}
	}
}

// --- Event Handlers & Routing ---
async function handleUserTriggerSearch() {
	return await handleSearch();
}

async function handleSearch(skipGuessing = false) {
	const currentQuery = searchQuery.value.trim();
	if (!currentQuery) return;

	abortCurrentOperation('New search started');
	errorMessage.value = '';
	noResultsFoundMessage.value = '';
	searchResults.value = []; // Clear previous results for new search
	selectedSong.value = null;
	processedLyrics.value = null;
	originalSearchQuery.value = '';
	guessedSearchQuery.value = ''; // Reset guessed query display text

	const controller = new AbortController();
	currentAbortController.value = controller;
	const signal = controller.signal;

	let queryForLRCLib = currentQuery; // Default to user input
	let finalGuessedDisplayQuery = null; // For user feedback message

	try {
		isLoadingGuess.value = true; // Assume guess might happen initially
		await nextTick(); // Allow UI update

		if (skipGuessing || CHINESE_REGEX.test(currentQuery)) {
			isLoadingGuess.value = false; // No guessing for Chinese input
			console.log("Query contains Chinese characters. Converting to Traditional for search.");
			try {
				await initializeOpenCC('cn2t'); // Ensure CN->T converter is ready
				if (openccS2TConverter) {
					queryForLRCLib = await openccS2TConverter(currentQuery);
					console.log("Converted Chinese query to Traditional:", queryForLRCLib);
				} else {
					console.warn("CN->T converter not available, searching with original Chinese query.");
					queryForLRCLib = currentQuery;
				}
			} catch (err) {
				console.error("Error during CN->T conversion:", err);
				queryForLRCLib = currentQuery; // Fallback to original
			}
		} else if (geminiApiKey.value) {
			// Try guessing for non-Chinese input if API key is present
			const guessResult = await getChineseTitleArtistGuess(currentQuery, geminiApiKey.value, signal);
			isLoadingGuess.value = false; // Guess finished or aborted

			if (signal.aborted || guessResult.aborted) {
				throw new DOMException('Search aborted during query guess', 'AbortError');
			}

			const { guessedTitle, guessedArtist, originalQuery } = guessResult;

			// Combine guesses for search query and display query
			let combinedGuess = '';
			if (guessedTitle) {
				combinedGuess = guessedTitle; // Use only title
			} else if (guessedArtist) {
				combinedGuess = guessedArtist; // Use only artist
			}

			if (combinedGuess) {
				// Store the combined guess (already in Traditional) for display
				finalGuessedDisplayQuery = combinedGuess;

				// Use the combined guess for the LRCLib search
				queryForLRCLib = combinedGuess;

				// Store the original query for the "search instead" link
				originalSearchQuery.value = originalQuery;
				guessedSearchQuery.value = finalGuessedDisplayQuery; // Update the reactive var for UI

				console.log(`Using guessed query for search: "${queryForLRCLib}" (Original: "${originalSearchQuery.value}")`);
			} else {
				console.log("No guess made by Gemini. Searching with original non-Chinese query.");
				queryForLRCLib = currentQuery; // Use the original query if no guess was made
				originalSearchQuery.value = ''; // Ensure these are cleared if no guess is used
				guessedSearchQuery.value = '';
			}
		} else {
			// No Chinese characters, no API key for guessing
			isLoadingGuess.value = false;
			console.log("No Chinese characters, no API key. Searching directly with original query.");
			queryForLRCLib = currentQuery;
			originalSearchQuery.value = ''; // Ensure these are cleared
			guessedSearchQuery.value = '';
		}

		// Store the query that will actually be used for the search and URL
		lastSearchedQuery.value = queryForLRCLib;

		// Update URL *before* async search starts
		const url = new URL(window.location);
		url.searchParams.delete('song');
		url.searchParams.set('q', queryForLRCLib); // Use the final query for URL
		history.pushState({ query: queryForLRCLib }, '', url);

		// Initiate the search with the determined query
		if (!signal.aborted) {
			await searchSongs(queryForLRCLib); // This will set isLoadingSearch
		} else {
			throw new DOMException('Search aborted before LRCLib call', 'AbortError');
		}

	} catch (error) {
		if (error.name === 'AbortError') {
			console.log("HandleSearch caught abort signal.");
		} else {
			console.error("Error during handleSearch logic:", error);
			errorMessage.value = `Search preparation error: ${error.message}`;
		}
		// Ensure loading flags are reset on error or abort
		isLoadingGuess.value = false;
		isLoadingSearch.value = false;
	} finally {
		// Controller cleanup handled by abortCurrentOperation or if it completes normally
		// and belongs to this specific operation instance.
		if (currentAbortController.value && currentAbortController.value.signal === signal) {
			currentAbortController.value = null;
			// Ensure loading states are false if this controller finished normally
			isLoadingGuess.value = false;
			// isLoadingSearch is handled within searchSongs' finally block
		}
	}
}

function searchOriginalQuery() {
	if (originalSearchQuery.value) {
		console.log("Searching for original query:", originalSearchQuery.value);
		searchQuery.value = originalSearchQuery.value;
		const originalQueryVal = originalSearchQuery.value; // Store before reset
		originalSearchQuery.value = '';
		guessedSearchQuery.value = '';
		noResultsFoundMessage.value = '';
		// Update lastSearchedQuery immediately before triggering search
		// lastSearchedQuery.value = originalQueryVal; // Let handleSearch set it
		handleSearch(true); // Trigger new search
	}
}

async function selectSong(songResult, isInitialLoad = false) {
	console.log('selectSong called for:', songResult?.trackName ?? `ID ${songResult?.id}`, `isInitialLoad: ${isInitialLoad}`);

	// --- Initial Checks and Abort ---
	if (!songResult || songResult.id === undefined || songResult.id === null) {
		console.error("selectSong called with invalid songResult:", songResult);
		errorMessage.value = "Cannot select invalid song.";
		return;
	}
	if (isLoadingLyrics.value || isLoadingConversion.value || isLoadingSearch.value || isLoadingGuess.value) {
		console.warn('selectSong blocked by loading state.');
		return;
	}
	if (!isInitialLoad && selectedSong.value?.id === songResult.id) {
		console.warn('Duplicate song selection blocked.');
		searchResults.value = [];
		return;
	}
	abortCurrentOperation('New song selected or loaded');

	// --- Reset State (Partial) ---
	errorMessage.value = ''; // Clear previous errors first

	// --- Set Selected Song ---
	// Use isInstrumental from history if available, default to false
	selectedSong.value = {
		id: songResult.id,
		trackName: songResult.trackName || "Loading...", // Provide defaults if fetching
		artistName: songResult.artistName || "",
		albumName: songResult.albumName || "",
		duration: songResult.duration || 0,
		instrumental: songResult.isInstrumental ?? false // Use history value
	};
	const songId = selectedSong.value.id;

	// --- Update URL (Conditional) ---
	// Use replaceState for initial load to avoid polluting back button history
	// Use pushState for user-driven selection
	if (!isInitialLoad) {
		const url = new URL(window.location);
		url.searchParams.set('song', String(songId));
		url.searchParams.delete('q');
		history.pushState({ song: songId }, '', url);
	} else {
		// Ensure URL reflects the loaded song ID during initial load or popstate
		const url = new URL(window.location);
		if (url.searchParams.get('song') !== String(songId)) {
			url.searchParams.set('song', String(songId));
			url.searchParams.delete('q');
			history.replaceState({ song: songId }, '', url); // Use replaceState
		}
	}

	// --- Reset Lyrics and Loading Flags ---
	processedLyrics.value = null;
	isLoadingLyrics.value = false; // Default to false, set true only if fetching
	isLoadingConversion.value = false;
	conversionProgress.value = '';

	// --- ***** CACHE CHECK ***** ---
	let lyricsLoadedFromCache = false;
	const hasCachedLyrics = songResult.processedLyricsData && !selectedSong.value.instrumental;
	const isCachedInstrumental = songResult.hasOwnProperty('isInstrumental') && selectedSong.value.instrumental; // Explicit check if instrumental status is from cache

	if (hasCachedLyrics) {
		console.log(`Attempting to load lyrics for song ${songId} from history cache.`);
		try {
			processedLyrics.value = structuredClone(toRaw(songResult.processedLyricsData));
			lyricsLoadedFromCache = true;
			// Move item to top of history
			const index = searchHistory.value.findIndex(item => item.id === songId);
			if (index > -1) {
				const itemToMove = searchHistory.value.splice(index, 1)[0];
				searchHistory.value.unshift(itemToMove); // Watcher saves history
			}
			console.log(`Successfully loaded lyrics for song ${songId} from cache.`);
		} catch (e) {
			console.error("Failed to clone lyrics from history cache:", e);
			processedLyrics.value = null; // Reset on error
			errorMessage.value = "Error loading lyrics from cache. Refetching...";
			// Allow fall-through to fetch
		}
	} else if (isCachedInstrumental) {
		console.log(`Song ${songId} identified as instrumental from history/initial data. No fetch needed.`);
		processedLyrics.value = null; // Ensure lyrics are null
		lyricsLoadedFromCache = true; // Mark as "loaded" since no fetch is required
		// Move item to top of history
		const index = searchHistory.value.findIndex(item => item.id === songId);
		if (index > -1) {
			const itemToMove = searchHistory.value.splice(index, 1)[0];
			searchHistory.value.unshift(itemToMove); // Watcher saves history
		}
	}

	// --- Fetch ONLY if not loaded from cache ---
	if (!lyricsLoadedFromCache) {
		console.log(`Lyrics for song ${songId} not in cache or fetch needed. Fetching...`);
		isLoadingLyrics.value = true; // Set loading flag *only* when fetching

		const controller = new AbortController();
		currentAbortController.value = controller;
		const signal = controller.signal;

		try {
			const lyricsData = await getLyrics(songId, signal);

			if (signal.aborted || lyricsData?.aborted) {
				throw new DOMException('Aborted', 'AbortError');
			}

			isLoadingLyrics.value = false; // Fetch complete

			if (lyricsData === null) {
				throw new Error(errorMessage.value || "Failed to retrieve lyrics data.");
			}

			// --- Update Song Details & Process Lyrics (Post-Fetch) ---
			// Check if selection changed *during* the fetch
			if (selectedSong.value?.id !== songId) {
				console.warn("Selection changed during lyrics fetch. Discarding fetched data.");
				return;
			}

			// Update selected song details with potentially newer info from API
			selectedSong.value = {
				...selectedSong.value, // Keep ID and potentially cached duration/album
				trackName: lyricsData.trackName || selectedSong.value.trackName,
				artistName: lyricsData.artistName || selectedSong.value.artistName,
				albumName: lyricsData.albumName || selectedSong.value.albumName,
				duration: lyricsData.duration || selectedSong.value.duration,
				instrumental: lyricsData.instrumental || false // Update instrumental status from API
			};

			const currentSongIsInstrumental = selectedSong.value.instrumental;

			if (currentSongIsInstrumental) {
				console.log("Track is instrumental (post-fetch):", selectedSong.value.trackName);
				processedLyrics.value = null;
				addToHistory(selectedSong.value, true); // Add/update history as instrumental

			} else if (lyricsData.plainLyrics) {
				const plainLyrics = lyricsData.plainLyrics;
				const isChinese = CHINESE_REGEX.test(plainLyrics);

				if (isChinese) {
					isLoadingConversion.value = true;
					conversionProgress.value = '(Attempting local conversion...)';
					await nextTick();
					let localResult = null;
					try { localResult = await tryLocalConversion(plainLyrics); }
					catch (localErr) { if (localErr.name === 'AbortError') throw localErr; else localResult = null; }

					if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
					if (selectedSong.value?.id !== songId) { /* check again */ return; }

					if (localResult) {
						processedLyrics.value = localResult;
						isLoadingConversion.value = false;
						conversionProgress.value = '(Local processing complete)';
						addToHistory(selectedSong.value, false, processedLyrics.value);
					} else {
						conversionProgress.value = '(Using cloud conversion...)'; await nextTick();
						if (!searchHistory.value.some(item => item.id === songId)) {
							addToHistory(selectedSong.value, false, null); // Add basic history entry now
						}
						await convertChineseLyricsViaGemini(plainLyrics); // Uses same signal, watcher updates history
					}
				} else {
					if (selectedSong.value?.id !== songId) { /* check again */ return; }
					processedLyrics.value = { isChinese: false, lines: plainLyrics.split('\n').map(line => ({ items: [], singerTag: null, originalText: line })) };
					addToHistory(selectedSong.value, false, processedLyrics.value);
				}
			} else {
				if (selectedSong.value?.id !== songId) { /* check again */ return; }
				console.log("No plain lyrics text found (post-fetch):", selectedSong.value.trackName);
				processedLyrics.value = null;
				errorMessage.value = 'Lyrics text not found for this song.';
				addToHistory(selectedSong.value, false); // Add to history as having no lyrics
			}

		} catch (error) {
			if (error.name !== 'AbortError') {
				console.error("Error during song selection fetch/processing:", error);
				if (selectedSong.value?.id === songId) { // Only show error if still selected
					errorMessage.value = `Error selecting song: ${error.message}`;
					// Add basic history entry if it failed fetch and isn't in history
					if (!searchHistory.value.some(item => item.id === songId)) {
						addToHistory(selectedSong.value, selectedSong.value.instrumental);
					}
					selectedSong.value = null; // Clear selection on error
					const url = new URL(window.location); url.searchParams.delete('song'); history.replaceState(null, '', url);
				}
			} else {
				console.log("Song selection fetch/process aborted.");
				if (selectedSong.value?.id === songId) { selectedSong.value = null; } // Clear if aborted for this song
			}
			// Reset loading flags only if the error/abort corresponds to the current context
			if (selectedSong.value?.id === songId || !selectedSong.value) {
				isLoadingLyrics.value = false;
				isLoadingConversion.value = false;
				conversionProgress.value = '';
				if (error.name === 'AbortError') processedLyrics.value = null;
			}
		} finally {
			// Clean up controller if it belongs to this operation
			if (currentAbortController.value && currentAbortController.value.signal === signal) {
				currentAbortController.value = null;
				// Ensure loading states are clear if this op finished normally for the song
				if (selectedSong.value?.id === songId) {
					isLoadingLyrics.value = false;
				}
			}
		}
	} else {
		// If loaded from cache, just ensure flags are correct and scroll (optional)
		console.log(`Finished loading song ${songId} from cache.`);
		isLoadingLyrics.value = false;
		isLoadingConversion.value = false;
		await nextTick(); // Allow DOM update
		// scrollToTop(); // Optional: scroll to top when loading from cache too
	}
} // End selectSong

async function refreshLyrics() {
	// Same implementation as before, adapted slightly for state checks
	if (!selectedSong.value || isLoadingLyrics.value || isLoadingConversion.value || isLoadingGuess.value || isLoadingSearch.value) {
		return;
	}

	const songToRefresh = { ...selectedSong.value }; // Copy current song data
	const songId = songToRefresh.id;

	abortCurrentOperation('Refreshing lyrics');

	console.log("Refreshing lyrics for:", songToRefresh.trackName);

	originalSearchQuery.value = '';
	guessedSearchQuery.value = '';
	noResultsFoundMessage.value = '';

	processedLyrics.value = null;
	errorMessage.value = '';
	isLoadingLyrics.value = true;
	isLoadingConversion.value = false;
	conversionProgress.value = '';

	const controller = new AbortController();
	currentAbortController.value = controller;
	const signal = controller.signal;

	try {
		const lyricsData = await getLyrics(songId, signal);

		if (signal.aborted || lyricsData?.aborted) throw new DOMException('Aborted', 'AbortError');

		isLoadingLyrics.value = false;

		if (lyricsData === null) throw new Error(errorMessage.value || "Failed to retrieve refreshed lyrics data.");

		// Check if the song being refreshed is STILL the selected one
		if (selectedSong.value?.id !== songId) {
			console.warn("Selection changed during refresh. Discarding refreshed data.");
			return; // Don't proceed if selection changed
		}

		// Update selected song's instrumental status
		selectedSong.value.instrumental = lyricsData.instrumental || false;
		const refreshedIsInstrumental = selectedSong.value.instrumental;

		// Remove old history entry before adding updated one
		const oldHistoryIndex = searchHistory.value.findIndex(item => item.id === songId);
		if (oldHistoryIndex > -1) searchHistory.value.splice(oldHistoryIndex, 1);

		// --- Process Refreshed Lyrics ---
		if (refreshedIsInstrumental) {
			console.log("Track is now instrumental after refresh:", songToRefresh.trackName);
			processedLyrics.value = null;
			addToHistory(selectedSong.value, true);

		} else if (lyricsData.plainLyrics) {
			const plainLyrics = lyricsData.plainLyrics.trim();
			const isChinese = CHINESE_REGEX.test(plainLyrics);

			if (isChinese) {
				isLoadingConversion.value = true;
				conversionProgress.value = '(Attempting local conversion...)';
				errorMessage.value = ''; await nextTick();
				let localResult = null;
				try { localResult = await tryLocalConversion(plainLyrics); }
				catch (localErr) { if (localErr.name === 'AbortError') throw localErr; else localResult = null; }

				if (signal.aborted) throw new DOMException('Aborted', 'AbortError');

				if (selectedSong.value?.id !== songId) { // Re-check selection
					console.warn("Selection changed during refresh local conversion. Aborting.");
					return;
				}

				if (localResult) {
					console.log("Using successfully processed local lyrics after refresh.");
					processedLyrics.value = localResult;
					isLoadingConversion.value = false;
					conversionProgress.value = '(Local processing complete)';
					addToHistory(selectedSong.value, false, processedLyrics.value);

				} else {
					console.log("Local conversion failed on refresh, falling back to Gemini API.");
					conversionProgress.value = '(Using cloud conversion...)'; await nextTick();
					if (!searchHistory.value.some(item => item.id === songId)) {
						addToHistory(selectedSong.value, false, null); // Add basic entry
					}
					await convertChineseLyricsViaGemini(plainLyrics);
					// History updated by watcher
				}
			} else {
				if (selectedSong.value?.id !== songId) { // Re-check selection
					console.warn("Selection changed during refresh non-Chinese processing. Aborting.");
					return;
				}
				console.log("Refreshed lyrics detected as non-Chinese.");
				processedLyrics.value = { isChinese: false, lines: plainLyrics.split('\n').map(line => ({ items: [], singerTag: null, originalText: line })) };
				addToHistory(selectedSong.value, false, processedLyrics.value);
			}
		} else {
			if (selectedSong.value?.id !== songId) { // Re-check selection
				console.warn("Selection changed during refresh 'no lyrics found'. Aborting.");
				return;
			}
			console.log("No plain lyrics text found on refresh for:", songToRefresh.trackName);
			processedLyrics.value = null;
			errorMessage.value = 'Lyrics text not found for this song (refresh).';
			addToHistory(selectedSong.value, false);
		}

	} catch (error) {
		if (error.name !== 'AbortError') {
			console.error("Error during lyrics refresh process:", error);
			// Only show error if the failed song is still the selected one
			if (selectedSong.value?.id === songId) {
				errorMessage.value = `Error refreshing lyrics: ${error.message}`;
				// Add basic history entry if missing
				if (!searchHistory.value.some(item => item.id === songId)) {
					addToHistory(songToRefresh, songToRefresh.instrumental ?? false);
				}
			}
		} else {
			console.log("Lyrics refresh process aborted.");
		}
		// Reset loading states only if the error/abort corresponds to the current selected song context
		if (selectedSong.value?.id === songId) {
			isLoadingLyrics.value = false;
			isLoadingConversion.value = false;
			conversionProgress.value = '';
			if (error.name === 'AbortError') processedLyrics.value = null;
		}
	} finally {
		if (currentAbortController.value && currentAbortController.value.signal === signal) {
			currentAbortController.value = null;
			// Ensure loading states are clear if this op finished normally for the song
			if (selectedSong.value?.id === songId) {
				isLoadingLyrics.value = false;
			}
		}
	}
}

function goBackToSearch() {
	console.log("goBackToSearch called. Last searched query:", lastSearchedQuery.value);
	// 1. Abort any ongoing operations (like lyrics fetch/conversion if somehow still running)
	abortCurrentOperation('Navigating back to search/history');

	// 2. Reset view-specific state related to the selected song
	selectedSong.value = null;
	processedLyrics.value = null;

	// 3. Clear status/error messages that are typically relevant to the song view
	//    or operations initiated from it. Keep `noResultsFoundMessage` potentially
	//    if we want to show it immediately upon returning to search with no results.
	//    However, clearing it is safer to avoid showing stale messages.
	errorMessage.value = '';
	noResultsFoundMessage.value = ''; // Clear "no results" message from previous search
	originalSearchQuery.value = ''; // Clear guess-related state
	guessedSearchQuery.value = '';  // Clear guess-related state
	conversionProgress.value = ''; // Clear any conversion progress text

	// 4. Ensure all loading flags are definitely false (redundant if abort works, but safe)
	isLoadingSearch.value = false;
	isLoadingLyrics.value = false;
	isLoadingConversion.value = false;
	isLoadingGuess.value = false;

	// 5. Update URL and search input based on the last search context
	const url = new URL(window.location);
	url.searchParams.delete('song'); // Always remove the song parameter

	if (lastSearchedQuery.value) {
		// If there was a previous search query stored...
		searchQuery.value = lastSearchedQuery.value; // Restore the query into the input field
		url.searchParams.set('q', lastSearchedQuery.value); // Set the 'q' parameter in the URL
		// Update browser history to reflect the restored search state. Use pushState
		// as this is a user-driven navigation back to a previous logical state.
		history.pushState({ query: lastSearchedQuery.value }, '', url.toString());

		// IMPORTANT: Do *not* clear searchResults.value here.
		// The template's v-if="searchResults.length > 0 && !selectedSong"
		// will automatically show the existing results associated with the last query
		// now that selectedSong is null.
		console.log(`Returned to search view. Restored query: "${lastSearchedQuery.value}". Existing results count: ${searchResults.value.length}`);
	} else {
		// If there was no last searched query (e.g., app started directly on a song via URL,
		// or history was cleared, or no search was ever performed)...
		searchQuery.value = ''; // Clear the search input field
		url.searchParams.delete('q'); // Ensure no 'q' parameter is in the URL
		// Update browser history to reflect the base state (no query, no song).
		history.pushState({ query: null, song: null }, '', url.toString());
		// Clear any potentially lingering search results when returning to a truly empty state.
		searchResults.value = [];
		console.log("Returned to base view (no previous query context).");
	}

	// 6. Optional: Scroll to the top of the page after navigating back.
	nextTick(() => {
		scrollToTop(false);
	});
}

function selectFromHistory(historyItem) {
	if (isLoadingLyrics.value || isLoadingConversion.value || isLoadingSearch.value || isLoadingGuess.value) {
		return;
	}
	if (selectedSong.value?.id === historyItem.id) {
		console.log("History item already selected.");
		return; // Avoid re-selecting the same item needlessly
	}

	abortCurrentOperation('Selecting from history');

	console.log("Selecting from history:", historyItem.trackName);

	originalSearchQuery.value = '';
	guessedSearchQuery.value = '';
	noResultsFoundMessage.value = '';
	searchResults.value = []; // Clear any search results

	// Create the selectedSong object from history data
	selectedSong.value = {
		id: historyItem.id,
		trackName: historyItem.trackName,
		artistName: historyItem.artistName,
		albumName: historyItem.albumName,
		duration: historyItem.duration,
		instrumental: historyItem.isInstrumental
	};
	const songId = selectedSong.value.id;

	try {
		processedLyrics.value = historyItem.processedLyricsData
			? structuredClone(toRaw(historyItem.processedLyricsData))
			: null;
	} catch (e) {
		console.warn("structuredClone failed for history item, using JSON fallback.", e);
		try {
			processedLyrics.value = historyItem.processedLyricsData
				? JSON.parse(JSON.stringify(historyItem.processedLyricsData))
				: null;
		} catch (jsonError) {
			console.error("Failed to deep copy history lyrics via JSON.", jsonError);
			processedLyrics.value = null;
			errorMessage.value = "Failed to load lyrics from history.";
		}
	}

	errorMessage.value = ''; // Clear any previous errors

	// Update URL
	const url = new URL(window.location);
	url.searchParams.set('song', String(songId));
	url.searchParams.delete('q');
	history.pushState({ song: songId }, '', url);

	// Move the selected item to the top of the history list
	const index = searchHistory.value.findIndex(item => item.id === historyItem.id);
	if (index > -1) {
		const itemToMove = searchHistory.value.splice(index, 1)[0];
		searchHistory.value.unshift(itemToMove);
		// Watcher saves history
	}

	nextTick(() => {
		scrollToTop(false);
	});
}

function removeHistoryItem(index) {
	if (index >= 0 && index < searchHistory.value.length) {
		searchHistory.value.splice(index, 1);
		// Watcher saves history
	}
}

function clearHistory() {
	abortCurrentOperation('Clearing history');
	searchHistory.value = [];
	originalSearchQuery.value = '';
	guessedSearchQuery.value = '';
	noResultsFoundMessage.value = '';
	// No URL change needed here
}

function scrollToTop(smooth = true) {
	window.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'instant' });
}

// --- Helper Functions ---
function formatDuration(seconds) {
	if (typeof seconds !== 'number' || isNaN(seconds) || seconds < 0) return '0:00';
	const minutes = Math.floor(seconds / 60);
	const remainingSeconds = Math.floor(seconds % 60);
	return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
}

function addToHistory(songData, isInstrumental, lyrics = null) {
	if (!songData || songData.id === undefined || songData.id === null) {
		console.warn("Attempted to add invalid song stub to history:", songData);
		return;
	}
	const existingIndex = searchHistory.value.findIndex(item => item.id === songData.id);
	if (existingIndex > -1) searchHistory.value.splice(existingIndex, 1);
	let lyricsToStore = null;
	if (lyrics && !isInstrumental) {
		try { lyricsToStore = structuredClone(toRaw(lyrics)); }
		catch (e) {
			console.warn("structuredClone failed history add, JSON fallback.", e);
			try { lyricsToStore = JSON.parse(JSON.stringify(lyrics)); }
			catch (jsonError) { console.error("Failed clone lyrics history JSON:", jsonError); lyricsToStore = null; }
		}
	}
	const entryData = {
		id: songData.id,
		trackName: songData.trackName,
		artistName: songData.artistName,
		albumName: songData.albumName || null,
		duration: songData.duration,
		isInstrumental: isInstrumental,
		processedLyricsData: lyricsToStore
	};
	searchHistory.value.unshift(entryData);
	if (searchHistory.value.length > MAX_HISTORY) searchHistory.value.pop();
	// Watcher saves history
}

// --- Lifecycle & Persistence ---

async function loadSongFromUrl(songIdStr) {
	const id = parseInt(songIdStr, 10);
	if (isNaN(id)) {
		console.error("Invalid song ID in URL:", songIdStr);
		errorMessage.value = "Invalid song ID in URL.";
		history.replaceState(null, '', window.location.pathname);
		return;
	}

	console.log("Attempting to load song from URL:", id);

	if (selectedSong.value?.id === id && !isLoadingLyrics.value && !isLoadingConversion.value) {
		console.log("Song already loaded and not loading.");
		// Ensure URL is correct (might have been navigated away and back)
		const url = new URL(window.location);
		if (url.searchParams.get('song') !== String(id)) {
			url.searchParams.set('song', String(id));
			url.searchParams.delete('q');
			history.replaceState({ song: id }, '', url);
		}
		return;
	}

	const historyItem = searchHistory.value.find(item => item.id === id);

	if (historyItem) {
		console.log("Found song details in history for URL load.");
		// Pass history item to selectSong, marking as initial load
		await selectSong(historyItem, true); // selectSong now handles cache check
		// URL is updated inside selectSong using replaceState if cached
	} else {
		console.log("Song not in history, fetching details/lyrics for URL load...");
		// Pass minimal data, selectSong will fetch
		await selectSong({ id: id, trackName: "Loading...", artistName: "", albumName: "", duration: 0 }, true);
		// If fetch succeeded, ensure URL reflects final state
		if (selectedSong.value?.id === id) {
			const url = new URL(window.location);
			url.searchParams.set('song', String(id));
			url.searchParams.delete('q');
			// Use replaceState here because it's completing the initial load state
			history.replaceState({ song: id }, '', url);
		}
	}
}

async function handlePopState(event) {
	console.log("Popstate triggered:", window.location.search, event.state);
	abortCurrentOperation('Browser navigation');

	const urlParams = new URLSearchParams(window.location.search);
	const songIdParam = urlParams.get('song');
	const queryParam = urlParams.get('q');

	if (songIdParam) {
		const id = parseInt(songIdParam, 10);
		if (isNaN(id)) return;
		if (!selectedSong.value || selectedSong.value.id !== id) {
			console.log("Popstate: Loading song", id);
			await loadSongFromUrl(String(id));
		} else {
			console.log("Popstate: Song", id, "already selected. Ensuring view consistency.");
			searchResults.value = []; // Ensure results are hidden
			noResultsFoundMessage.value = '';
		}
	} else if (queryParam) {
		// Only re-run search if query differs, or if navigating back from a song view,
		// or if results aren't currently shown for this query.
		const shouldRunSearch = searchQuery.value !== queryParam || selectedSong.value || (lastSearchedQuery.value === queryParam && searchResults.value.length === 0 && !isLoadingSearch.value && !noResultsFoundMessage.value);

		if (shouldRunSearch) {
			console.log("Popstate: Running search for", queryParam);
			searchQuery.value = queryParam;
			// Clear song view state
			selectedSong.value = null;
			processedLyrics.value = null;
			errorMessage.value = '';
			// Let handleSearch manage its state and history push
			await handleSearch();
		} else {
			console.log("Popstate: Already in search state for", queryParam);
			// Ensure consistency: Clear song view, show results/history
			selectedSong.value = null;
			processedLyrics.value = null;
			errorMessage.value = '';
			// Ensure search results are visible if they exist for this query
			if (lastSearchedQuery.value !== queryParam) {
				// This case shouldn't happen often due to shouldRunSearch logic, but as fallback:
				searchQuery.value = queryParam;
				await handleSearch();
			}
		}
	} else {
		// Base state (no query, no song)
		console.log("Popstate: Returning to base state (history/initial view)");
		selectedSong.value = null;
		processedLyrics.value = null;
		searchResults.value = []; // Clear results
		searchQuery.value = '';
		errorMessage.value = '';
		noResultsFoundMessage.value = '';
		originalSearchQuery.value = '';
		guessedSearchQuery.value = '';
		lastSearchedQuery.value = '';
	}
}


onMounted(async () => {
	// Load API Key (URL param first, then localStorage)
	const urlParams = new URLSearchParams(window.location.search);
	const keyFromUrl = urlParams.get('gemini_key');
	let keyLoaded = false;
	if (keyFromUrl) {
		console.log("Found Gemini key in URL parameter.");
		geminiApiKey.value = keyFromUrl; showApiKeyInput.value = true; keyLoaded = true;
		try { const nextURL = new URL(window.location); nextURL.searchParams.delete('gemini_key'); history.replaceState(null, '', nextURL.toString()); }
		catch (e) { console.warn("Could not remove key from URL history.", e); }
	}
	if (!keyLoaded) { const storedKey = localStorage.getItem('geminiApiKey'); if (storedKey) { geminiApiKey.value = storedKey; keyLoaded = true; } }

	// Load Search History
	const storedHistory = localStorage.getItem('karaokeSearchHistory');
	if (storedHistory) {
		try {
			const parsedHistory = JSON.parse(storedHistory);
			if (Array.isArray(parsedHistory)) {
				searchHistory.value = parsedHistory.filter(item =>
					item && typeof item.id === 'number' && typeof item.trackName === 'string' && item.trackName && typeof item.artistName === 'string' && item.artistName &&
					(item.albumName === null || typeof item.albumName === 'string') && typeof item.duration === 'number' && item.duration >= 0 && typeof item.isInstrumental === 'boolean' &&
					(item.processedLyricsData === null || (typeof item.processedLyricsData === 'object' && typeof item.processedLyricsData.isChinese === 'boolean' && Array.isArray(item.processedLyricsData.lines)))
				).slice(0, MAX_HISTORY);
			} else { localStorage.removeItem('karaokeSearchHistory'); }
		} catch (e) { console.error("Failed to parse search history:", e); localStorage.removeItem('karaokeSearchHistory'); }
	}

	// Check tiny-pinyin support
	if (!pinyin.isSupported()) console.warn("Warning: Tiny-pinyin may not be supported. Local conversion might fail.");

	// --- Initial Load Routing ---
	window.addEventListener('popstate', handlePopState);

	const songIdParam = urlParams.get('song');
	const queryParam = urlParams.get('q');

	if (songIdParam) {
		await loadSongFromUrl(songIdParam);
	} else if (queryParam) {
		console.log("Initial load: Restoring search from URL:", queryParam);
		searchQuery.value = queryParam;
		await handleSearch(); // Run search based on URL
	} else {
		console.log("Initial load: No params. Showing history/initial view.");
		// Set base state in history API
		history.replaceState({ query: null, song: null }, '', window.location.pathname);
	}
});

onUnmounted(() => {
	window.removeEventListener('popstate', handlePopState);
	abortCurrentOperation('Component unmounted'); // Clean up any running ops
});


// Watchers for persistence
watch(geminiApiKey, (newKey) => {
	if (newKey) localStorage.setItem('geminiApiKey', newKey);
	else localStorage.removeItem('geminiApiKey');
});

watch(searchHistory, (newHistory) => {
	try { localStorage.setItem('karaokeSearchHistory', JSON.stringify(newHistory)); }
	catch (e) { console.error("Failed to save search history:", e); }
}, { deep: true });

// Watcher to Update History Entry AFTER Gemini Conversion Finishes
watch([isLoadingConversion, errorMessage, processedLyrics, selectedSong], ([loading, errorMsg, lyrics, currentSong], [prevLoading, prevErrorMsg, prevLyrics, prevSong]) => {
	// Trigger condition: Conversion *finished* (was loading, now isn't) AND a song is selected
	const songJustSelected = currentSong && (!prevSong || prevSong.id !== currentSong.id);
	const conversionJustFinished = prevLoading && !loading;

	// Only proceed if conversion finished AND there's a selected song
	if (conversionJustFinished && currentSong) {
		const songId = currentSong.id; // ID of the song for which conversion likely finished

		// Heuristic check if Gemini was likely involved (more reliable than progress string)
		// Check if local conversion failed OR API key exists (implying Gemini could have been used)
		const localConversionFailed = errorMessage.value?.includes('Local conversion failed') || errorMessage.value?.includes('not supported');
		const geminiLikelyUsed = localConversionFailed || !!geminiApiKey.value;


		if (!geminiLikelyUsed) {
			// console.log("Skipping history update watcher: Likely successful local conversion.");
			return;
		}

		const wasAborted = currentAbortController.value?.signal?.aborted || // Check controller state (might be null if finished)
			errorMsg?.toLowerCase().includes('cancel') ||
			errorMsg?.toLowerCase().includes('abort') ||
			conversionProgress.value?.toLowerCase().includes('(cancelled)');

		if (wasAborted) {
			console.log(`History watcher: Conversion for song ${songId} was aborted/cancelled. Ensuring lyrics are null in history.`);
			const historyIndex = searchHistory.value.findIndex(item => item.id === songId);
			if (historyIndex > -1) {
				// Only update if lyrics data is not already null or instrumental status changed
				if (searchHistory.value[historyIndex].processedLyricsData !== null || searchHistory.value[historyIndex].isInstrumental !== currentSong.instrumental) {
					const updatedEntry = { ...searchHistory.value[historyIndex], processedLyricsData: null, isInstrumental: currentSong.instrumental };
					searchHistory.value.splice(historyIndex, 1, updatedEntry);
				}
			} else {
				// Add entry if completely missing (less likely now)
				addToHistory(currentSong, currentSong.instrumental, null);
			}
			return;
		}

		// Find the existing history entry
		const historyIndex = searchHistory.value.findIndex(item => item.id === songId);
		if (historyIndex > -1) {
			let lyricsToStore = null;
			let success = false;
			const currentIsInstrumental = currentSong.instrumental;

			const criticalErrorOccurred = (errorMsg && (
				errorMsg.toLowerCase().includes("error during conversion") || errorMsg.toLowerCase().includes("gemini api error") ||
				errorMsg.toLowerCase().includes("api key required") || errorMsg.toLowerCase().includes("failed to parse") ||
				errorMsg.toLowerCase().includes("blocked") || errorMsg.toLowerCase().includes("internal state error"))) ||
				conversionProgress.value?.toLowerCase().includes('(error');

			if (!currentIsInstrumental && lyrics && lyrics.lines && lyrics.lines.length > 0 && !criticalErrorOccurred) {
				try { lyricsToStore = structuredClone(toRaw(lyrics)); success = true; }
				catch (cloneError) {
					console.warn("structuredClone failed history watcher, JSON fallback.", cloneError);
					try { lyricsToStore = JSON.parse(JSON.stringify(lyrics)); success = true; }
					catch (jsonError) { console.error("Failed clone final Gemini lyrics history JSON:", jsonError); lyricsToStore = null; success = false; }
				}
			} else { lyricsToStore = null; } // Null if instrumental, no lyrics, or critical error

			const updatedEntry = { ...toRaw(searchHistory.value[historyIndex]), processedLyricsData: lyricsToStore, isInstrumental: currentIsInstrumental };

			// Update only if data actually changed
			try {
				const originalEntryString = JSON.stringify(searchHistory.value[historyIndex]);
				const updatedEntryString = JSON.stringify(updatedEntry);
				if (originalEntryString !== updatedEntryString) {
					searchHistory.value.splice(historyIndex, 1, updatedEntry);
					console.log(`History updated via watcher for ${currentSong.trackName}. Lyrics stored: ${success}, Instrumental: ${currentIsInstrumental}, Error: ${!!criticalErrorOccurred}`);
				}
			} catch (stringifyError) {
				console.error("Error comparing history entries, updating anyway:", stringifyError);
				searchHistory.value.splice(historyIndex, 1, updatedEntry); // Update as fallback
			}

		} else {
			// Add fresh entry if missing (e.g., refresh scenario)
			console.warn(`Watcher adding history entry on Gemini end as it wasn't found: ${currentSong.trackName}`);
			addToHistory(currentSong, currentSong.instrumental, lyrics); // Add with final lyrics state
		}
	}
}, { deep: true }); // Deep watch needed for lyrics object

</script>

<style>
/* Base Styles - Slightly adjusted for mobile-first thinking */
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
	/* Base for scaling */
	--font-size-small: 0.875rem;
	/* 14px */
	--font-size-smaller: 0.75rem;
	/* 12px */
	--font-size-large: 1.125rem;
	/* 18px */
	--font-size-xl: 1.25rem;
	/* 20px */
	--font-size-xxl: 1.5rem;
	/* 24px */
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


/* API Key Toggle & Section */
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

/* Search Section */
.search-section {
	display: flex;
	flex-direction: column;
	margin-bottom: 5px;
	gap: 10px;
	/* Add gap between input wrapper and search button */
}

/* Wrapper for input and clear button */
.search-input-wrapper {
	position: relative;
	/* Needed for absolute positioning of clear button */
	display: flex;
	/* Use flex to manage input width */
	flex-grow: 1;
	/* Allow wrapper to grow on desktop */
}

.search-input-wrapper input[type="text"] {
	padding: 12px;
	border: 1px solid var(--medium-gray);
	border-radius: 4px;
	/* Default rounded corners */
	font-size: 1rem;
	-webkit-appearance: none;
	/* Remove default iOS styling */
	appearance: none;
	flex-grow: 1;
	/* Make input take available space */
	padding-right: 35px;
	/* Add padding to prevent text overlap with button */
	margin-bottom: 0;
	/* Remove bottom margin from input */
	width: 100%;
	/* Ensure full width within wrapper */
}

/* Clear Search Button */
.clear-search-button {
	position: absolute;
	right: 5px;
	top: 50%;
	transform: translateY(-50%);
	background: none;
	border: none;
	color: var(--dark-gray);
	font-size: 1.4rem;
	/* Adjust size */
	line-height: 1;
	padding: 5px;
	cursor: pointer;
	height: auto;
	/* Override general button height if needed */
	min-height: unset;
	width: auto;
	/* Override general button width */
	display: flex;
	align-items: center;
	justify-content: center;
	transition: color 0.2s;
	z-index: 2;
	/* Ensure it's above the input */
}

.clear-search-button:hover {
	color: var(--text-color);
}

/* Main Search Button */
.search-section>button:not(.clear-search-button) {
	padding: 12px 15px;
	border: 1px solid var(--primary-color);
	background-color: var(--primary-color);
	color: white;
	border-radius: 4px;
	/* Default rounded corners */
	cursor: pointer;
	transition: background-color 0.2s;
	font-size: 1rem;
	width: 100%;
	/* Full width by default */
	min-height: 46px;
	display: flex;
	align-items: center;
	justify-content: center;
	flex-shrink: 0;
	/* Prevent shrinking */
}

.search-section>button:not(.clear-search-button):hover:not(:disabled) {
	background-color: var(--primary-hover-color);
}

.search-section>button:not(.clear-search-button):disabled {
	background-color: #aaa;
	border-color: var(--dark-gray);
	cursor: not-allowed;
}


/* Search Guess Feedback & Top Status Messages */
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


/* Status Message Area (General & Bottom) */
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

/* Loading / Error Messages */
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
	/* Allow wrapping */
	word-wrap: break-word;
	/* Break long words if needed */
}


/* Search Results / History */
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
	/* Adjust width calculation based on remove button */
	overflow-wrap: break-word;
	/* Wrap long song titles */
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

/* Lyrics Display */
.lyrics-display {
	margin-bottom: 20px;
	border-top: 1px solid var(--light-gray);
	padding-top: 15px;
	position: relative;
	flex-grow: 1;
	/* Allow lyrics section to grow */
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
	/* Wrap long titles/names */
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

/* Common Button Styles (Top Header and Bottom Area) */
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
	/* Ensure long words wrap */
	overflow-y: auto;
	/* Allow scrolling if content overflows */
	flex-grow: 1;
	/* Allow content area to expand */
	-webkit-overflow-scrolling: touch;
	/* Smooth scrolling on iOS */
}

.lyrics-plain {
	white-space: pre-wrap;
	text-align: left;
}

.lyrics-plain p {
	margin: 0 0 0.6em 0;
	text-align: left;
	min-height: 1.2em;
	/* Ensure empty lines take space */
	font-size: var(--font-size-large);
}

.lyrics-plain p:empty::before,
.lyrics-plain p:has(br):empty::before

/* Handle lines with just <br> */
	{
	content: '\00a0';
	/* Non-breaking space for empty lines */
	display: inline-block;
	/* Needs display to take space */
}

/* Chinese Lyrics Specific Styles */
.lyrics-chinese {
	text-align: left;
}

.lyrics-chinese .lyrics-line {
	margin-bottom: 1em;
	padding-bottom: 0.25em;
	display: flex;
	flex-wrap: wrap;
	align-items: flex-start;
	/* Align pinyin/char pairs to top */
	text-align: left;
	border-bottom: 2px dotted var(--light-gray);
	min-height: 3.4em;
	/* Ensure consistent line height */
	position: relative;
	gap: 0.15em;
	/* Small gap between char pairs */
}

.lyrics-chinese .lyrics-line:last-child {
	margin-bottom: 0;
	border-bottom: none;
}

.singer-tag {
	flex: 0 0 auto;
	/* Don't grow or shrink */
	max-width: 100px;
	/* Limit tag width */
	padding-right: 0.6em;
	margin-right: 0.4em;
	font-weight: bold;
	color: var(--text-light);
	font-size: var(--font-size-smaller);
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
	line-height: 1.4;
	/* Adjust line height for tag */
	padding-top: 0.1em;
	/* Align slightly with pinyin top */
	align-self: flex-start;
	/* Align tag itself to the top */
}

.char-pinyin-pair {
	display: inline-flex;
	flex-direction: column;
	align-items: center;
	margin: 0 0.15em 0.8em 0.15em;
	/* Bottom margin creates space below char */
	width: auto;
	/* Let width be determined by content */
	text-align: center;
	vertical-align: top;
	/* Align pairs to the top */
	position: relative;
	padding-top: 1em;
	/* Space for pinyin */
}

.pinyin {
	position: absolute;
	top: 0;
	left: 50%;
	transform: translateX(-50%);
	width: max-content;
	/* Fit pinyin width */
	max-width: 150%;
	/* Allow slightly wider than char if needed */
	padding: 0 3px;
	box-sizing: border-box;
	font-size: 0.7em;
	color: var(--text-muted);
	height: 1.4em;
	/* Fixed height for pinyin */
	line-height: 1.2;
	display: block;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: clip;
	/* Clip pinyin if too long */
	font-family: inherit;
	min-width: 1px;
	/* Ensure it renders */
	user-select: none;
	/* Prevent selecting pinyin easily */
}

.pinyin:empty::before {
	content: '\00a0';
	/* Non-breaking space if pinyin is null/empty */
}

.char {
	font-size: 1.3rem;
	/* Character size */
	line-height: 1.3;
	display: block;
	color: #111;
	min-width: 1em;
	/* Minimum width for spacing */
	text-align: center;
	font-family: 'Noto Sans SC', 'Microsoft YaHei', system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
}

.lyrics-chinese .lyrics-line .char-pinyin-pair .char:empty::before {
	content: '\00a0';
	/* Non-breaking space if char is just whitespace */
}

/* Style for instrumental/no lyrics messages */
.lyrics-display>div>p>i {
	display: block;
	/* Needs to be block for alignment */
	text-align: center;
	font-size: var(--font-size-large);
	color: var(--text-muted);
	padding: 20px;
	flex-grow: 1;
	/* Take up remaining space */
	display: flex;
	/* Use flex for centering */
	align-items: center;
	/* Vertical centering */
	justify-content: center;
	/* Horizontal centering */
}

/* Bottom Buttons Area */
.bottom-buttons-area {
	padding: 15px 0 5px 0;
	display: flex;
	justify-content: space-between;
	align-items: center;
	margin-top: auto;
	/* Push towards bottom */
	border-top: 1px solid var(--light-gray);
	flex-shrink: 0;
	/* Prevent shrinking */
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
	/* Prevent shrinking */
}


/* --- Media Queries for Responsiveness --- */

/* Larger Phones / Tablets (Example: 768px) */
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
		/* Align items vertically */
		gap: 0;
		/* Remove gap for desktop merged look */
		margin-bottom: 5px;
		/* Reset margin */
	}

	.search-input-wrapper {
		margin-right: -1px;
		/* Overlap border with search button */
	}

	/* Ensure input keeps rounded corners only on left */
	.search-input-wrapper input[type="text"] {
		border-radius: 4px 0 0 4px;
		width: auto;
		/* Allow shrinking/growing */
		margin-bottom: 0;
		/* Reset margin */
	}

	/* Adjust clear button position slightly if needed for desktop */
	.clear-search-button {
		right: 8px;
	}

	/* Ensure main search button corners are correct */
	.search-section>button:not(.clear-search-button) {
		border-radius: 0 4px 4px 0;
		width: auto;
		flex-shrink: 0;
		min-width: 120px;
		margin-bottom: 0;
		/* Remove margin if any */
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
		/* Add gap between elements */
	}

	.api-key-section label {
		margin-bottom: 0;
		margin-right: 0;
		/* Remove fixed margin */
		display: inline-block;
		flex-shrink: 0;
		/* Prevent label shrinking */
	}

	.api-key-section input {
		width: auto;
		min-width: 250px;
		/* Adjust min width */
		margin-right: 0;
		/* Remove fixed margin */
		flex-grow: 1;
		/* Allow input to grow */
	}

	.api-key-notice {
		margin-top: 0;
		flex-shrink: 1;
		/* Allow notice to shrink if needed */
		max-width: none;
		/* Remove max-width or adjust */
		text-align: left;
		margin-left: 5px;
		/* Add small margin */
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
		/* Allow width based on content */
		flex-grow: 1;
		/* Allow growing */
		flex-shrink: 1;
		/* Allow shrinking */
	}

	.bottom-buttons-area {
		justify-content: space-between;
	}

}

/* Smaller phone specific adjustments (Example: 400px) */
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
		/* Adjust spacing for smaller chars */
		margin: 0 0.1em 0.6em 0.1em;
		/* Adjust margins */
		padding-top: 1.3em;
		/* Adjust space for pinyin */
	}

	.lyrics-chinese .lyrics-line {
		min-height: 3.0em;
		/* Adjust min line height */
	}

	.back-button,
	.refresh-button,
	.back-to-top-button {
		padding: 6px 10px;
		/* Smaller padding */
	}

	.search-results button,
	.search-history button.history-select-button {
		font-size: 0.9rem;
		width: calc(100% - 42px);
		/* Recalculate based on smaller remove button */
	}

	button.history-remove-button {
		font-size: 1.2em;
		width: 32px;
		height: 32px;
		margin-left: 5px;
		/* Reduce margin */
	}

	.search-guess-feedback {
		font-size: var(--font-size-smaller);
	}

	.app-footer {
		font-size: 0.65rem;
		/* Even smaller footer */
	}

	.clear-search-button {
		font-size: 1.2rem;
		/* Slightly smaller clear button */
	}

	.search-input-wrapper input[type="text"] {
		padding-right: 30px;
		/* Adjust padding for smaller clear button */
	}
}

/* Mobile specific adjustments for search section (overrides desktop row layout) */
@media (max-width: 767px) {
	s .search-section {
		flex-direction: column;
		/* Stack vertically */
		gap: 10px;
		/* Restore gap */
	}

	.search-input-wrapper input[type="text"] {
		/* Ensure corners are rounded on mobile */
		border-radius: 4px;
		margin-right: 0;
		/* Remove right margin */
	}

	.search-section>button:not(.clear-search-button) {
		/* Ensure main search button is full width and rounded */
		width: 100%;
		border-radius: 4px;
	}
}
</style>
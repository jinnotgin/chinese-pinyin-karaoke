<template>
	<div class="karaoke-app">
		<h1>Chinese Karaoke Helper</h1>

		<!-- API Key Input -->
		<div class="api-key-section">
			<label for="gemini-key">Gemini API Key:</label>
			<input id="gemini-key" type="password" v-model="geminiApiKey" placeholder="Enter your Gemini API Key" />
			<p class="api-key-notice">
				Your API key is stored locally in your browser's localStorage and is
				never sent anywhere except directly to Google's API.
			</p>
		</div>

		<!-- Search Section -->
		<div class="search-section">
			<input type="text" v-model="searchQuery" @keyup.enter="handleSearch"
				placeholder="Search for a song (e.g., 月亮代表我的心 Teresa Teng)" />
			<button @click="handleSearch" :disabled="isLoadingSearch || !searchQuery">
				{{ isLoadingSearch ? 'Searching...' : 'Search' }}
			</button>
		</div>

		<!-- Loading / Error Messages -->
		<div v-if="isLoadingLyrics" class="loading">Loading lyrics...</div>
		<div v-if="isLoadingConversion" class="loading">Converting lyrics...</div>
		<div v-if="errorMessage" class="error">{{ errorMessage }}</div>

		<!-- Search Results -->
		<div v-if="searchResults.length > 0 && !selectedSong" class="search-results">
			<h2>Search Results:</h2>
			<ul>
				<li v-for="result in searchResults" :key="result.id">
					<!-- Button disabled state only depends on loading now -->
					<button @click="selectSong(result)" :disabled="isLoadingLyrics || isLoadingConversion || isLoadingSearch">
						{{ result.trackName }} - {{ result.artistName }} ({{ formatDuration(result.duration) }})
					</button>
				</li>
			</ul>
		</div>

		<!-- Selected Song & Lyrics -->
		<div v-if="selectedSong" class="lyrics-display">
			<button @click="goBackToSearch" class="back-button">← Back to Search Results</button>
			<h2>{{ selectedSong.trackName }}</h2>
			<h3>{{ selectedSong.artistName }}</h3>
			<p><em>{{ selectedSong.albumName }} ({{ formatDuration(selectedSong.duration) }})</em></p>

			<!-- Display logic based on processedLyrics and instrumental flag -->
			<div v-if="processedLyrics && processedLyrics.lines && processedLyrics.lines.length > 0" class="lyrics-content">
				<!-- Render Chinese Lyrics with Pinyin -->
				<div v-if="processedLyrics.isChinese" class="lyrics-chinese">
					<div v-for="(line, lineIndex) in processedLyrics.lines" :key="`line-${lineIndex}`" class="lyrics-line">
						<span v-for="(item, itemIndex) in line" :key="`item-${lineIndex}-${itemIndex}`" class="char-pinyin-pair">
							<span class="pinyin">{{ item.pinyin || ' ' }}</span>
							<span class="char">{{ item.char }}</span>
						</span>
					</div>
				</div>
				<!-- Render English/Other Lyrics -->
				<div v-else class="lyrics-plain">
					<!-- Ensure line is treated as plain text -->
					<p v-for="(line, index) in processedLyrics.lines" :key="`line-${index}`">{{ line || ' ' }}</p>
				</div>
			</div>
			<div v-else-if="selectedSong.instrumental">
				<p><i>(Instrumental)</i></p>
			</div>
			<div v-else-if="!isLoadingLyrics && !isLoadingConversion">
				<p><i>No lyrics found or available for processing.</i></p>
			</div>
		</div>

		<!-- Search History -->
		<div v-if="searchHistory.length > 0 && !selectedSong" class="search-history">
			<h2>Search History</h2>
			<ul>
				<li v-for="(item, index) in searchHistory" :key="`history-${index}`">
					<button @click="selectFromHistory(item)"
						:disabled="isLoadingLyrics || isLoadingConversion || isLoadingSearch">
						{{ item.trackName }} - {{ item.artistName }}
					</button>
				</li>
			</ul>
			<button @click="clearHistory" v-if="searchHistory.length > 0" class="clear-history-button">Clear History</button>
		</div>

	</div>
</template>

<script setup>
import { ref, onMounted, watch } from 'vue';

// --- Reactive State ---
const geminiApiKey = ref('');
const searchQuery = ref('');
const searchResults = ref([]);
const selectedSong = ref(null); // Stores the full track info once selected + instrumental flag
const processedLyrics = ref(null); // { isChinese: boolean, lines: string[] | Array<{char: string, pinyin: string | null}[]> } | null
const searchHistory = ref([]); // Stores past selected songs { id, trackName, ..., processedLyricsData: object | null, isInstrumental: boolean }

const isLoadingSearch = ref(false);
const isLoadingLyrics = ref(false);
const isLoadingConversion = ref(false);
const errorMessage = ref('');

// --- Constants ---
const LRCLIB_BASE_URL = 'https://lrclib.net';
const GEMINI_API_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent'; // Use Gemini 2.0 Flash model
const CHINESE_REGEX = /[\u4E00-\u9FFF]/; // Basic check for CJK Unified Ideographs
const MAX_HISTORY = 50; // Max number of history items

// --- API Functions ---

async function searchSongs(query) {
	if (!query) return;
	isLoadingSearch.value = true;
	errorMessage.value = '';
	searchResults.value = [];
	selectedSong.value = null;
	processedLyrics.value = null;

	try {
		const url = `${LRCLIB_BASE_URL}/api/search?q=${encodeURIComponent(query)}`;
		const response = await fetch(url);
		if (!response.ok) {
			throw new Error(`LRCLIB search failed: ${response.statusText}`);
		}
		const data = await response.json();
		searchResults.value = data || [];
		if (searchResults.value.length === 0) {
			errorMessage.value = `No results found for "${query}". Try different keywords.`;
		}
	} catch (error) {
		console.error('Error searching songs:', error);
		errorMessage.value = `Error searching songs: ${error.message}`;
	} finally {
		isLoadingSearch.value = false;
	}
}

async function getLyrics(songId) {
	// No need for isLoadingLyrics here as it's handled by selectSong
	errorMessage.value = '';

	try {
		const url = `${LRCLIB_BASE_URL}/api/get/${songId}`;
		const response = await fetch(url);

		if (response.status === 404) {
			console.warn(`Lyrics not found in LRCLIB for ID: ${songId}`);
			return { plainLyrics: null, syncedLyrics: null, instrumental: false }; // Indicate not found explicitly
		}
		if (!response.ok) {
			throw new Error(`LRCLIB get failed: ${response.statusText}`);
		}

		const data = await response.json();
		return data; // Return the fetched data { plainLyrics, syncedLyrics, instrumental }

	} catch (error) {
		console.error('Error getting lyrics:', error);
		errorMessage.value = `Error fetching lyrics: ${error.message}`;
		return null; // Indicate error
	}
}

async function convertChineseLyrics(plainLyrics) {
	if (!geminiApiKey.value) {
		errorMessage.value = "Please enter your Gemini API Key to process Chinese lyrics.";
		return {
			isChinese: false,
			lines: plainLyrics ? plainLyrics.split('\n') : []
		};
	}
	if (!plainLyrics || !CHINESE_REGEX.test(plainLyrics)) {
		return {
			isChinese: false,
			lines: plainLyrics ? plainLyrics.split('\n') : []
		};
	}

	isLoadingConversion.value = true;
	errorMessage.value = '';

	const schema = { /* ... (Schema remains the same) ... */
		type: "OBJECT",
		properties: {
			lines: {
				type: "ARRAY",
				description: "An array where each element represents a line from the original lyrics.",
				items: {
					type: "OBJECT",
					description: "Represents a single line with parallel arrays for characters and pinyin.",
					properties: {
						chars: {
							type: "ARRAY",
							description: "An array of single characters (Simplified Chinese or original non-Chinese) for the line.",
							items: { type: "STRING" }
						},
						pinyins: {
							type: "ARRAY",
							description: "An array of Hanyu Pinyin strings corresponding to the characters in the 'chars' array. Use null for non-Chinese characters. This array MUST have the same length as the 'chars' array.",
							items: { type: "STRING", nullable: true }
						}
					},
					required: ["chars", "pinyins"]
				}
			}
		},
		required: ["lines"]
	};
	const prompt = `
    Analyze the following song lyrics line by line.
    For each line:
    1. Create an array of its characters. If a character is Traditional Chinese, convert it to its Simplified Chinese equivalent first. Keep non-Chinese characters (punctuation, spaces, Latin letters) as they are. Store this in a "chars" array.
    2. Create a second array containing the Hanyu Pinyin for each corresponding character in the "chars" array.
    3. If a character in the "chars" array is Simplified Chinese, provide its Pinyin.
    4. If a character is not Chinese (e.g., punctuation, space, Latin letter), use null for its corresponding Pinyin value.
    5. The Pinyin array ("pinyins") MUST have the exact same number of elements as the character array ("chars") for that line.
    6. Maintain the original line breaks by representing each original line as one object containing the "chars" and "pinyins" arrays.
    7. Return the result ONLY as a JSON object matching this exact schema: ${JSON.stringify(schema)}

    Lyrics:
    ---
    ${plainLyrics}
    ---
    `;

	try {
		const response = await fetch(`${GEMINI_API_URL}?key=${geminiApiKey.value}`, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
			},
			body: JSON.stringify({
				contents: [{ parts: [{ text: prompt }] }],
				generationConfig: {
					response_mime_type: "application/json",
					response_schema: schema,
					// temperature: 0.2 // Optional: Lower temp might improve consistency
				}
			}),
		});

		if (!response.ok) {
			let errorBody = await response.text();
			try {
				const errorJson = JSON.parse(errorBody);
				errorBody = errorJson.error?.message || errorBody;
			} catch (e) { /* Ignore */ }
			throw new Error(`Gemini API error: ${response.status} ${response.statusText} - ${errorBody}`);
		}

		const data = await response.json();

		if (!data.candidates?.[0]?.content?.parts?.[0]?.text) {
			// Try to get error from finishReason/safetyRatings if available
			const finishReason = data.candidates?.[0]?.finishReason;
			const safetyRatings = data.candidates?.[0]?.safetyRatings;
			let extraErrorInfo = '';
			if (finishReason && finishReason !== 'STOP') {
				extraErrorInfo += ` Finish Reason: ${finishReason}.`;
			}
			if (safetyRatings?.some(r => r.blocked)) {
				extraErrorInfo += ` Blocked by Safety Settings.`;
			}
			if (data.promptFeedback?.blockReason) {
				extraErrorInfo += ` Prompt Blocked: ${data.promptFeedback.blockReason}.`;
			}
			throw new Error(`Gemini response is missing expected content.${extraErrorInfo}`);
		}

		const responseText = data.candidates[0].content.parts[0].text;
		let parsedResult;
		try {
			parsedResult = JSON.parse(responseText);
		} catch (parseError) {
			console.error("Failed to parse Gemini JSON response:", responseText);
			throw new Error(`Failed to parse Gemini response: ${parseError.message}. Raw response: ${responseText}`);
		}

		if (!parsedResult || !Array.isArray(parsedResult.lines)) {
			throw new Error("Gemini JSON response did not match the expected schema structure (missing 'lines' array).");
		}

		const transformedLines = parsedResult.lines.map((lineData, lineIndex) => {
			if (!lineData || typeof lineData !== 'object' || !Array.isArray(lineData.chars) || !Array.isArray(lineData.pinyins)) {
				console.warn(`Invalid line structure at index ${lineIndex}:`, lineData);
				return [];
			}

			if (lineData.chars.length !== lineData.pinyins.length) {
				console.warn(`Mismatched lengths for chars (${lineData.chars.length}) and pinyins (${lineData.pinyins.length}) at line index ${lineIndex}. Attempting to pad/truncate. Line data:`, lineData);
				// Basic recovery: pad shorter array with nulls or truncate longer one
				const maxLength = Math.max(lineData.chars.length, lineData.pinyins.length);
				const chars = lineData.chars.concat(Array(maxLength - lineData.chars.length).fill('?')).slice(0, maxLength);
				const pinyins = lineData.pinyins.concat(Array(maxLength - lineData.pinyins.length).fill(null)).slice(0, maxLength);

				return chars.map((char, charIndex) => ({
					char: typeof char === 'string' ? char : '?',
					pinyin: (pinyins[charIndex] === null || typeof pinyins[charIndex] === 'string') ? pinyins[charIndex] : null
				}));
			}

			return lineData.chars.map((char, charIndex) => ({
				char: typeof char === 'string' ? char : '?',
				pinyin: (lineData.pinyins[charIndex] === null || typeof lineData.pinyins[charIndex] === 'string') ? lineData.pinyins[charIndex] : null
			}));
		});

		return {
			isChinese: true,
			lines: transformedLines
		};

	} catch (error) {
		console.error('Error converting lyrics:', error);
		errorMessage.value = `Error converting lyrics: ${error.message}`;
		// Fallback remains the same
		return {
			isChinese: false,
			lines: plainLyrics.split('\n')
		};
	} finally {
		isLoadingConversion.value = false;
	}
}

// --- Event Handlers ---

function handleSearch() {
	searchResults.value = [];
	searchSongs(searchQuery.value);
}

async function selectSong(songResult) {
	// Check if already selected AND processed data is available
	// Note: We don't check processedLyrics.value here because it's cleared before calling
	if (selectedSong.value?.id === songResult.id) {
		searchResults.value = []; // Still hide results
		return; // Avoid re-processing if clicking the same result twice quickly
	}

	// Reset state for the new selection
	selectedSong.value = { ...songResult, instrumental: false }; // Initial assumption
	searchResults.value = [];
	processedLyrics.value = null;
	errorMessage.value = ''; // Clear previous errors

	// Set loading state for lyric fetching
	isLoadingLyrics.value = true;

	// Fetch the lyrics data (plainLyrics, syncedLyrics, instrumental)
	const lyricsData = await getLyrics(songResult.id);
	isLoadingLyrics.value = false; // Turn off lyric loading indicator

	let finalProcessedLyrics = null;
	let isInstrumental = false;

	if (lyricsData) {
		isInstrumental = lyricsData.instrumental;
		selectedSong.value.instrumental = isInstrumental; // Update selected song state

		if (isInstrumental) {
			console.log("Track is instrumental:", songResult.trackName);
			finalProcessedLyrics = null; // Explicitly null for instrumental
		} else if (lyricsData.plainLyrics) {
			// Process lyrics only if not instrumental and lyrics exist
			finalProcessedLyrics = await convertChineseLyrics(lyricsData.plainLyrics);
		} else {
			console.log("No plain lyrics found for:", songResult.trackName);
			finalProcessedLyrics = null; // Explicitly null if no lyrics found
			errorMessage.value = 'Lyrics not found for this song.' // Set specific message
		}
	} else {
		// getLyrics itself encountered an error, message is already set
		finalProcessedLyrics = null;
	}

	// Update the main reactive ref for display
	processedLyrics.value = finalProcessedLyrics;

	// Add to history AFTER processing is complete (or determined unnecessary)
	addToHistory(songResult, finalProcessedLyrics, isInstrumental);
}

function goBackToSearch() {
	selectedSong.value = null;
	processedLyrics.value = null;
	errorMessage.value = '';
	// Don't clear search results here, user might want to select another result
	// If searchQuery is present, the previous search results should still be in searchResults.value
	// If user wants new results, they will type and search again.
}

function selectFromHistory(historyItem) {
	console.log("Selecting from history:", historyItem.trackName);

	// Prevent selection if other operations are ongoing
	if (isLoadingLyrics.value || isLoadingConversion.value || isLoadingSearch.value) {
		return;
	}

	// Set the selected song using history data
	selectedSong.value = {
		id: historyItem.id,
		trackName: historyItem.trackName,
		artistName: historyItem.artistName,
		albumName: historyItem.albumName,
		duration: historyItem.duration,
		instrumental: historyItem.isInstrumental // Use stored instrumental flag
	};

	// Set the processed lyrics directly from history data
	processedLyrics.value = historyItem.processedLyricsData; // This can be null

	// Clear search results and errors
	searchResults.value = [];
	errorMessage.value = '';

	// Update history order: Move the selected item to the front
	const index = searchHistory.value.findIndex(item => item.id === historyItem.id);
	if (index > -1) {
		const itemToMove = searchHistory.value.splice(index, 1)[0];
		searchHistory.value.unshift(itemToMove); // Add to the beginning
	}
}

function clearHistory() {
	searchHistory.value = [];
	// localStorage will be updated by the watcher
}


// --- Helper Functions ---

function formatDuration(seconds) {
	if (typeof seconds !== 'number' || isNaN(seconds) || seconds < 0) return '0:00';
	const minutes = Math.floor(seconds / 60);
	const remainingSeconds = Math.floor(seconds % 60); // Ensure integer seconds
	return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
}

// Modified addToHistory to accept processed data
function addToHistory(song, processedData, isInstrumental) {
	const existingIndex = searchHistory.value.findIndex(item => item.id === song.id);

	// Remove if exists elsewhere (we'll add the potentially updated one to the front)
	if (existingIndex > -1) {
		searchHistory.value.splice(existingIndex, 1);
	}

	// Create the new history entry with processed data
	const historyEntry = {
		id: song.id,
		trackName: song.trackName,
		artistName: song.artistName,
		albumName: song.albumName,
		duration: song.duration,
		processedLyricsData: processedData, // Store the processed lyrics object (or null)
		isInstrumental: isInstrumental       // Store the instrumental flag
	};

	// Add to the beginning
	searchHistory.value.unshift(historyEntry);

	// Limit history size
	if (searchHistory.value.length > MAX_HISTORY) {
		searchHistory.value.pop();
	}
	// localStorage update is handled by the watcher
}


// --- Lifecycle & Persistence ---

onMounted(() => {
	const storedKey = localStorage.getItem('geminiApiKey');
	if (storedKey) {
		geminiApiKey.value = storedKey;
	}
	const storedHistory = localStorage.getItem('karaokeSearchHistory');
	if (storedHistory) {
		try {
			// Ensure loaded history conforms to the expected structure
			const parsedHistory = JSON.parse(storedHistory);
			if (Array.isArray(parsedHistory)) {
				// Basic validation: check if items have an 'id'
				searchHistory.value = parsedHistory.filter(item => item && typeof item.id !== 'undefined');
			} else {
				searchHistory.value = [];
			}
		} catch (e) {
			console.error("Failed to parse search history", e);
			searchHistory.value = [];
			localStorage.removeItem('karaokeSearchHistory'); // Clear corrupted data
		}
	}
});

watch(geminiApiKey, (newKey) => {
	localStorage.setItem('geminiApiKey', newKey);
});

// Watch searchHistory and save to localStorage (deep watch is important)
watch(searchHistory, (newHistory) => {
	try {
		localStorage.setItem('karaokeSearchHistory', JSON.stringify(newHistory));
	} catch (e) {
		console.error("Failed to save search history to localStorage:", e);
		// Handle potential storage quota errors etc.
	}
}, { deep: true });

</script>

<style>
/* ... (styles remain largely the same) ... */
.karaoke-app {
	font-family: sans-serif;
	max-width: 800px;
	margin: 20px auto;
	padding: 20px;
	border: 1px solid #ccc;
	border-radius: 8px;
	background-color: #f9f9f9;
}

h1,
h2,
h3 {
	text-align: center;
	color: #333;
}

/* API Key */
.api-key-section {
	margin-bottom: 20px;
	background-color: #fff0f0;
	padding: 15px;
	border: 1px solid #fcc;
	border-radius: 4px;
}

.api-key-section label {
	margin-right: 10px;
	font-weight: bold;
}

.api-key-section input {
	padding: 8px;
	border: 1px solid #ccc;
	border-radius: 4px;
	min-width: 300px;
	margin-right: 10px;
	/* Spacing */
}

.api-key-notice {
	font-size: 0.85em;
	color: #555;
	margin-top: 8px;
}

/* Search */
.search-section {
	display: flex;
	margin-bottom: 20px;
}

.search-section input {
	flex-grow: 1;
	padding: 10px;
	border: 1px solid #ccc;
	border-radius: 4px 0 0 4px;
	font-size: 1em;
}

.search-section button {
	padding: 10px 15px;
	border: 1px solid #007bff;
	background-color: #007bff;
	color: white;
	border-radius: 0 4px 4px 0;
	cursor: pointer;
	transition: background-color 0.2s;
	font-size: 1em;
}

.search-section button:hover:not(:disabled) {
	background-color: #0056b3;
}

.search-section button:disabled {
	background-color: #aaa;
	border-color: #999;
	cursor: not-allowed;
}

/* Loading / Error */
.loading {
	text-align: center;
	padding: 15px;
	color: #555;
	font-style: italic;
	background-color: #eef;
	border-radius: 4px;
	margin-bottom: 15px;
}

.error {
	text-align: center;
	padding: 15px;
	color: #d9534f;
	background-color: #f2dede;
	border: 1px solid #ebccd1;
	border-radius: 4px;
	margin-bottom: 15px;
}

/* Search Results / History */
.search-results,
.search-history {
	margin-top: 25px;
	margin-bottom: 20px;
	border-top: 1px solid #eee;
	padding-top: 20px;
}

.search-results h2,
.search-history h2 {
	margin-bottom: 15px;
}

.search-results ul,
.search-history ul {
	list-style: none;
	padding: 0;
}

.search-results li,
.search-history li {
	margin-bottom: 8px;
}

.search-results button,
.search-history button:not(.clear-history-button) {
	/* Style history item buttons like results */
	background: none;
	border: none;
	color: #007bff;
	text-decoration: underline;
	cursor: pointer;
	padding: 5px;
	text-align: left;
	font-size: 1em;
	display: block;
	/* Make buttons take full width */
	width: 100%;
	border-radius: 3px;
}

.search-results button:hover:not(:disabled),
.search-history button:not(.clear-history-button):hover:not(:disabled) {
	color: #0056b3;
	background-color: #e9ecef;
	/* Subtle hover */
}

.search-results button:disabled,
.search-history button:disabled {
	color: #999;
	text-decoration: none;
	cursor: not-allowed;
	background-color: transparent;
	/* No hover effect when disabled */
}


.clear-history-button {
	/* Specific style for Clear History */
	background: none;
	border: none;
	color: #dc3545;
	/* Red color */
	text-decoration: underline;
	cursor: pointer;
	padding: 8px 5px;
	text-align: left;
	font-size: 0.9em;
	margin-top: 15px;
	/* Space above clear button */
	display: inline-block;
	/* Don't take full width */
	width: auto;
}

.clear-history-button:hover {
	color: #a71d2a;
}


/* Lyrics Display */
.lyrics-display {
	margin-top: 25px;
	border-top: 1px solid #eee;
	padding-top: 20px;
	position: relative;
	/* For back button positioning */
}

.lyrics-display h2,
.lyrics-display h3,
.lyrics-display p {
	text-align: left;
	/* Align song info left */
}

.lyrics-display h2 {
	margin-bottom: 0;
	font-size: 1.8em;
}

.lyrics-display h3 {
	margin-top: 5px;
	margin-bottom: 5px;
	color: #555;
	font-weight: normal;
	font-size: 1.3em;
}

.lyrics-display p em {
	color: #777;
	font-size: 0.9em;
	display: block;
	margin-bottom: 20px;
	/* Space before lyrics content */
}

.back-button {
	/* position: absolute;
	top: 20px;
	right: 0; */
	/* Changed positioning to be less intrusive */
	display: inline-block;
	margin-bottom: 15px;
	background: #eee;
	border: 1px solid #ccc;
	padding: 6px 12px;
	border-radius: 4px;
	cursor: pointer;
	font-size: 0.9em;
	color: #333;
}

.back-button:hover {
	background: #ddd;
	border-color: #bbb;
}


.lyrics-content {
	margin-top: 15px;
	/* Reduced top margin as space is below song info */
	line-height: 1.8;
	font-size: 1.25em;
	/* Slightly larger lyrics */
	background: #fff;
	padding: 20px;
	/* More padding */
	border-radius: 4px;
	box-shadow: 0 2px 4px rgba(0, 0, 0, 0.08);
	white-space: pre-wrap;
	/* Preserve line breaks for plain text */
	text-align: center;
	/* Center the lines */
}

.lyrics-plain p {
	margin-bottom: 0.6em;
}

.lyrics-chinese .lyrics-line {
	margin-bottom: 1.8em;
	/* Increased space between Chinese lines */
	display: flex;
	flex-wrap: wrap;
	align-items: flex-start;
	/* Align tops of pairs */
}

.char-pinyin-pair {
	display: inline-flex;
	flex-direction: column;
	align-items: center;
	margin: 0 0.3em 0.6em 0.3em;
	/* Adjusted horizontal/vertical margin */
	min-width: 1.3em;
	/* Ensure consistent spacing */
	text-align: center;
	vertical-align: top;
}

.pinyin {
	font-size: 0.6em;
	color: #555;
	/* Darker pinyin */
	height: 1.1em;
	/* Reserve space */
	line-height: 1;
	display: block;
	font-family: inherit;
	/* Use main font */
	margin-bottom: 2px;
	/* Tiny space between pinyin/char */
	white-space: nowrap;
	/* Prevent pinyin wrapping */
}

.char {
	font-size: 1em;
	line-height: 1.2;
	display: block;
	color: #111;
	/* Darker char */
}

/* Style for instrumental/no lyrics messages */
.lyrics-display>p>i {
	display: block;
	text-align: center;
	font-size: 1.1em;
	color: #666;
	margin-top: 25px;
}
</style>
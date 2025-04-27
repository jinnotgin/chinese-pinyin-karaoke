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
					<button @click="selectSong(result)" :disabled="isLoadingLyrics || isLoadingConversion">
						{{ result.trackName }} - {{ result.artistName }} ({{ formatDuration(result.duration) }})
					</button>
				</li>
			</ul>
		</div>

		<!-- Selected Song & Lyrics -->
		<div v-if="selectedSong" class="lyrics-display">
			<button @click="goBackToSearch" class="back-button">← Back to Search</button>
			<h2>{{ selectedSong.trackName }}</h2>
			<h3>{{ selectedSong.artistName }}</h3>
			<p><em>{{ selectedSong.albumName }} ({{ formatDuration(selectedSong.duration) }})</em></p>

			<div v-if="processedLyrics" class="lyrics-content">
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
					<p v-for="(line, index) in processedLyrics.lines" :key="`line-${index}`" v-html="line || ' '"></p>
					<!-- v-html used cautiously here assuming LRCLIB synced lyrics format like [00:00.00]Text is safe,
                but only rendering plain text lines is safer. Using plain text lines directly. -->
					<!-- <p v-for="(line, index) in processedLyrics.lines" :key="`line-${index}`">{{ line || ' ' }}</p> -->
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
			<button @click="clearHistory" v-if="searchHistory.length > 0">Clear History</button>
		</div>

	</div>
</template>

<script setup>
import { ref, onMounted, watch } from 'vue';

// --- Reactive State ---
const geminiApiKey = ref('');
const searchQuery = ref('');
const searchResults = ref([]);
const selectedSong = ref(null); // Stores the full track info once selected
const processedLyrics = ref(null); // { isChinese: boolean, lines: string[] | Array<{char: string, pinyin: string | null}[]> }
const searchHistory = ref([]); // Stores past selected songs { id, trackName, artistName, albumName, duration }

const isLoadingSearch = ref(false);
const isLoadingLyrics = ref(false);
const isLoadingConversion = ref(false);
const errorMessage = ref('');

// --- Constants ---
const LRCLIB_BASE_URL = 'https://lrclib.net';
const GEMINI_API_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent';
// const USER_AGENT = 'VueKaraokeApp/1.0 (Client-Side Demo)'; // Recommended by LRCLIB
const CHINESE_REGEX = /[\u4E00-\u9FFF]/; // Basic check for CJK Unified Ideographs
const MAX_HISTORY = 10; // Max number of history items

// --- API Functions ---

async function searchSongs(query) {
	if (!query) return;
	isLoadingSearch.value = true;
	errorMessage.value = '';
	searchResults.value = []; // Clear previous results
	selectedSong.value = null; // Clear selected song
	processedLyrics.value = null; // Clear lyrics

	try {
		const url = `${LRCLIB_BASE_URL}/api/search?q=${encodeURIComponent(query)}`;
		const response = await fetch(url, {
			// headers: { 'User-Agent': USER_AGENT }    // face CORS issue if provided
		});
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
	isLoadingLyrics.value = true;
	errorMessage.value = '';
	processedLyrics.value = null; // Clear previous lyrics

	try {
		const url = `${LRCLIB_BASE_URL}/api/get/${songId}`;
		const response = await fetch(url, {
			// headers: { 'User-Agent': USER_AGENT }    // face CORS issue if provided
		});

		if (response.status === 404) {
			errorMessage.value = 'Lyrics not found in LRCLIB database for this exact track version.';
			selectedSong.value.plainLyrics = ''; // Mark as not found
			selectedSong.value.syncedLyrics = '';
			return null; // Indicate lyrics not found
		}
		if (!response.ok) {
			throw new Error(`LRCLIB get failed: ${response.statusText}`);
		}

		const data = await response.json();
		// Store raw lyrics temporarily in selectedSong to pass to conversion if needed
		selectedSong.value.plainLyrics = data.plainLyrics;
		selectedSong.value.syncedLyrics = data.syncedLyrics; // Keep synced for potential future use
		selectedSong.value.instrumental = data.instrumental;

		return data; // Return the fetched data

	} catch (error) {
		console.error('Error getting lyrics:', error);
		errorMessage.value = `Error fetching lyrics: ${error.message}`;
		return null; // Indicate error
	} finally {
		isLoadingLyrics.value = false;
	}
}

async function convertChineseLyrics(plainLyrics) {
	if (!geminiApiKey.value) {
		errorMessage.value = "Please enter your Gemini API Key to process Chinese lyrics.";
		// Return structure indicating plain text, as conversion isn't possible
		return {
			isChinese: false,
			lines: plainLyrics ? plainLyrics.split('\n') : []
		};
	}
	if (!plainLyrics || !CHINESE_REGEX.test(plainLyrics)) {
		// Not Chinese or empty, return structure indicating plain text
		return {
			isChinese: false,
			lines: plainLyrics ? plainLyrics.split('\n') : []
		};
	}

	isLoadingConversion.value = true;
	errorMessage.value = '';

	// --- Define the NEW, more compact JSON output structure for Gemini ---
	const schema = {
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

	// --- Construct the UPDATED Prompt ---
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
					// Ensure we explicitly ask for JSON output format.
					// This is preferred over relying solely on schema for some models/versions.
					response_mime_type: "application/json",
					// Provide the schema for stricter adherence
					response_schema: schema,
					// Optional: Lower temperature might help with structured output accuracy
					// temperature: 0.2
				}
			}),
		});

		if (!response.ok) {
			let errorBody = await response.text();
			try {
				// Try parsing as JSON, as Google API errors often are
				const errorJson = JSON.parse(errorBody);
				errorBody = errorJson.error?.message || errorBody;
			} catch (e) { /* Ignore if not JSON */ }
			throw new Error(`Gemini API error: ${response.status} ${response.statusText} - ${errorBody}`);
		}

		const data = await response.json();

		// Validate presence of candidates and content parts
		if (!data.candidates || !Array.isArray(data.candidates) || data.candidates.length === 0) {
			throw new Error("Gemini response is missing 'candidates' array.");
		}
		const candidate = data.candidates[0];
		if (!candidate.content || !candidate.content.parts || !Array.isArray(candidate.content.parts) || candidate.content.parts.length === 0) {
			throw new Error("Gemini response candidate is missing 'content' or 'parts'.");
		}
		// Assuming the JSON schema forces the output to be in the text part
		const responseText = candidate.content.parts[0].text;
		if (typeof responseText !== 'string') {
			throw new Error("Gemini response did not contain the expected text part for JSON output.");
		}

		// Parse the JSON string from the response
		let parsedResult;
		try {
			parsedResult = JSON.parse(responseText);
		} catch (parseError) {
			console.error("Failed to parse Gemini JSON response:", responseText);
			throw new Error(`Failed to parse Gemini response: ${parseError.message}. Check Gemini console/output.`);
		}


		// --- Validate and Transform the Parsed Data ---
		if (!parsedResult || !Array.isArray(parsedResult.lines)) {
			throw new Error("Gemini JSON response did not match the expected schema structure (missing 'lines' array).");
		}

		// Transform the parallel arrays back into the structure the template expects
		const transformedLines = parsedResult.lines.map((lineData, lineIndex) => {
			// Basic validation for each line object
			if (!lineData || typeof lineData !== 'object' || !Array.isArray(lineData.chars) || !Array.isArray(lineData.pinyins)) {
				console.warn(`Invalid line structure at index ${lineIndex}:`, lineData);
				// Return an empty line or handle as appropriate, preventing crash
				return [];
			}

			// Check for length mismatch - crucial for zipping
			if (lineData.chars.length !== lineData.pinyins.length) {
				console.warn(`Mismatched lengths for chars (${lineData.chars.length}) and pinyins (${lineData.pinyins.length}) at line index ${lineIndex}. Truncating to shorter length. Line data:`, lineData);
				// Attempt recovery by truncating to the minimum length
				const minLength = Math.min(lineData.chars.length, lineData.pinyins.length);
				return lineData.chars.slice(0, minLength).map((char, charIndex) => ({
					char: typeof char === 'string' ? char : '?', // Ensure char is string
					pinyin: (lineData.pinyins[charIndex] === null || typeof lineData.pinyins[charIndex] === 'string') ? lineData.pinyins[charIndex] : null // Ensure pinyin is string or null
				}));
			}

			// Zip the arrays together into the {char, pinyin} object format
			return lineData.chars.map((char, charIndex) => ({
				char: typeof char === 'string' ? char : '?', // Ensure char is string
				pinyin: (lineData.pinyins[charIndex] === null || typeof lineData.pinyins[charIndex] === 'string') ? lineData.pinyins[charIndex] : null // Ensure pinyin is string or null
			}));
		});


		return {
			isChinese: true,
			lines: transformedLines // Use the transformed data for the template
		};

	} catch (error) {
		console.error('Error converting lyrics:', error);
		errorMessage.value = `Error converting lyrics: ${error.message}`;
		// Fallback to plain lyrics display if conversion fails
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
	searchResults.value = []; // Clear results immediately for better UX
	searchSongs(searchQuery.value);
}

async function selectSong(songResult) {
	// Don't re-fetch if it's already selected and lyrics are processed
	if (selectedSong.value?.id === songResult.id && processedLyrics.value) {
		searchResults.value = []; // Hide search results
		return;
	}

	selectedSong.value = { ...songResult }; // Select the song (make a copy)
	searchResults.value = []; // Clear search results view
	processedLyrics.value = null; // Clear old lyrics

	// Add to history (if not already the most recent)
	addToHistory(songResult);

	// Fetch the full lyrics data (needed for plainLyrics)
	const lyricsData = await getLyrics(songResult.id);

	if (lyricsData && !lyricsData.instrumental && lyricsData.plainLyrics) {
		// Process lyrics (convert if Chinese, otherwise structure plainly)
		const processed = await convertChineseLyrics(lyricsData.plainLyrics);
		processedLyrics.value = processed;
	} else if (lyricsData && lyricsData.instrumental) {
		// Handle instrumental track explicitly
		processedLyrics.value = null; // Ensure no lyrics are displayed
		// selectedSong.value.instrumental is already set true by getLyrics
	} else {
		// Handle cases where lyricsData is null (error) or empty
		// Error message is likely already set by getLyrics or convertChineseLyrics
		processedLyrics.value = null;
	}
}

function goBackToSearch() {
	selectedSong.value = null;
	processedLyrics.value = null;
	errorMessage.value = ''; // Clear errors when going back
	// Optionally trigger a new search if the query is still there
	// if(searchQuery.value) handleSearch();
}

function selectFromHistory(historyItem) {
	searchQuery.value = `${historyItem.trackName} ${historyItem.artistName}`; // Optional: update search bar
	selectSong(historyItem); // Select directly using the stored data
}

function clearHistory() {
	searchHistory.value = [];
}


// --- Helper Functions ---

function formatDuration(seconds) {
	const minutes = Math.floor(seconds / 60);
	const remainingSeconds = seconds % 60;
	return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
}

function addToHistory(song) {
	// Avoid duplicates at the beginning
	const existingIndex = searchHistory.value.findIndex(item => item.id === song.id);
	if (existingIndex === 0) return; // Already the most recent item

	// Remove if exists elsewhere
	if (existingIndex > 0) {
		searchHistory.value.splice(existingIndex, 1);
	}

	// Add to the beginning
	searchHistory.value.unshift({
		id: song.id,
		trackName: song.trackName,
		artistName: song.artistName,
		albumName: song.albumName,
		duration: song.duration
	});

	// Limit history size
	if (searchHistory.value.length > MAX_HISTORY) {
		searchHistory.value.pop();
	}
}


// --- Lifecycle & Persistence ---

onMounted(() => {
	// Load API key from localStorage
	const storedKey = localStorage.getItem('geminiApiKey');
	if (storedKey) {
		geminiApiKey.value = storedKey;
	}
	// Load search history from localStorage
	const storedHistory = localStorage.getItem('karaokeSearchHistory');
	if (storedHistory) {
		try {
			searchHistory.value = JSON.parse(storedHistory);
		} catch (e) {
			console.error("Failed to parse search history", e);
			searchHistory.value = []; // Reset if corrupted
		}
	}
});

// Watch for changes in API key and save to localStorage
watch(geminiApiKey, (newKey) => {
	localStorage.setItem('geminiApiKey', newKey);
});

// Watch for changes in search history and save to localStorage
watch(searchHistory, (newHistory) => {
	localStorage.setItem('karaokeSearchHistory', JSON.stringify(newHistory));
}, { deep: true }); // Use deep watcher for array changes

</script>

<style>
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
	padding: 10px;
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
}

.api-key-notice {
	font-size: 0.8em;
	color: #555;
	margin-top: 5px;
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
}

.search-section button {
	padding: 10px 15px;
	border: 1px solid #007bff;
	background-color: #007bff;
	color: white;
	border-radius: 0 4px 4px 0;
	cursor: pointer;
	transition: background-color 0.2s;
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
	margin-top: 20px;
	margin-bottom: 20px;
	border-top: 1px solid #eee;
	padding-top: 15px;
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
.search-history button {
	background: none;
	border: none;
	color: #007bff;
	text-decoration: underline;
	cursor: pointer;
	padding: 5px;
	text-align: left;
	font-size: 1em;
}

.search-results button:hover:not(:disabled),
.search-history button:hover:not(:disabled) {
	color: #0056b3;
}

.search-results button:disabled,
.search-history button:disabled {
	color: #999;
	text-decoration: none;
	cursor: not-allowed;
}

.search-history button:last-of-type {
	/* Clear History button */
	color: #dc3545;
	text-decoration: underline;
	margin-top: 10px;
	display: block;
}


/* Lyrics Display */
.lyrics-display {
	margin-top: 20px;
	border-top: 1px solid #eee;
	padding-top: 15px;
	position: relative;
	/* For back button positioning */
}

.lyrics-display h2,
.lyrics-display h3,
.lyrics-display p {
	text-align: left;
}

.lyrics-display h2 {
	margin-bottom: 0;
}

.lyrics-display h3 {
	margin-top: 0;
	margin-bottom: 5px;
	color: #555;
}

.lyrics-display p em {
	color: #777;
	font-size: 0.9em;
}

.back-button {
	position: absolute;
	top: 15px;
	right: 0;
	background: #eee;
	border: 1px solid #ccc;
	padding: 5px 10px;
	border-radius: 4px;
	cursor: pointer;
}

.back-button:hover {
	background: #ddd;
}


.lyrics-content {
	margin-top: 20px;
	line-height: 1.8;
	/* More spacing for readability */
	font-size: 1.2em;
	/* Larger font for lyrics */
	background: #fff;
	padding: 15px;
	border-radius: 4px;
	box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
	white-space: pre-wrap;
	/* Preserve line breaks from plain text */
}

.lyrics-plain p {
	margin-bottom: 0.5em;
	/* Spacing between plain text lines */
}

.lyrics-chinese .lyrics-line {
	margin-bottom: 1.5em;
	/* More space between Chinese lines */
	display: flex;
	/* Arrange characters horizontally */
	flex-wrap: wrap;
	/* Allow wrapping within a line */
}

.char-pinyin-pair {
	display: inline-flex;
	/* Use inline-flex for inline behavior */
	flex-direction: column;
	/* Stack pinyin on top of char */
	align-items: center;
	/* Center pinyin over char */
	margin-right: 0.5em;
	/* Spacing between characters */
	margin-bottom: 0.5em;
	/* Spacing if line wraps */
	min-width: 1.2em;
	/* Ensure some space even for punctuation */
	text-align: center;
	vertical-align: top;
	/* Align pairs based on the top (pinyin) */
}

.pinyin {
	font-size: 0.6em;
	/* Smaller font for pinyin */
	color: #666;
	height: 1em;
	/* Reserve space even if no pinyin */
	line-height: 1;
	display: block;
	/* Take up its own line in the flex column */
}

.char {
	font-size: 1em;
	/* Base size for the character */
	line-height: 1.2;
	display: block;
	/* Take up its own line in the flex column */
}
</style>
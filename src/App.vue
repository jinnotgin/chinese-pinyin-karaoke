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
		<!-- Updated loading message for batching -->
		<div v-if="isLoadingConversion" class="loading">
			Converting lyrics... {{ conversionProgress }}
		</div>
		<div v-if="errorMessage" class="error">{{ errorMessage }}</div>

		<!-- Search Results -->
		<div v-if="searchResults.length > 0 && !selectedSong" class="search-results">
			<h2>Search Results:</h2>
			<ul>
				<li v-for="result in searchResults" :key="result.id">
					<button @click="selectSong(result)" :disabled="isLoadingLyrics || isLoadingConversion || isLoadingSearch">
						{{ result.trackName }} - {{ result.artistName }} ({{ formatDuration(result.duration) }})
					</button>
				</li>
			</ul>
		</div>

		<!-- Selected Song & Lyrics -->
		<!-- v-if="selectedSong && (processedLyrics || selectedSong.instrumental)" -->
		<!-- More robust check: Show if a song is selected AND EITHER lyrics ARE processed OR it's known to be instrumental -->
		<div
			v-if="selectedSong && ((processedLyrics && processedLyrics.lines) || selectedSong.instrumental || isLoadingConversion || isLoadingLyrics)"
			class="lyrics-display">
			<button @click="goBackToSearch" class="back-button">← Back to Search Results</button>
			<h2>{{ selectedSong.trackName }}</h2>
			<h3>{{ selectedSong.artistName }}</h3>
			<p><em>{{ selectedSong.albumName }} ({{ formatDuration(selectedSong.duration) }})</em></p>

			<!-- Display logic based on processedLyrics and instrumental flag -->
			<!-- Check specifically if lines exist and have content, or if loading -->
			<div v-if="processedLyrics && processedLyrics.lines && processedLyrics.lines.length > 0" class="lyrics-content">

				<!-- Render Chinese Lyrics with Pinyin AND Singer Tags -->
				<div v-if="processedLyrics.isChinese" class="lyrics-chinese">
					<!-- Iterate over line objects -->
					<div v-for="(line, lineIndex) in processedLyrics.lines" :key="`line-${lineIndex}`" class="lyrics-line">
						<!-- Display Singer Tag if present -->
						<span v-if="line.singerTag" class="singer-tag">
							{{ line.singerTag }}
						</span>
						<!-- Iterate over character/pinyin pairs -->
						<span v-for="(item, itemIndex) in line.items" :key="`item-${lineIndex}-${itemIndex}`"
							class="char-pinyin-pair">
							<span class="pinyin">{{ item.pinyin || ' ' }}</span>
							<span class="char">{{ item.char }}</span>
						</span>
						<!-- Handle empty lines properly -->
						<span v-if="!line.singerTag && line.items.length === 0" class="char-pinyin-pair">
							<span class="pinyin"> </span>
							<span class="char"> </span>
						</span>
					</div>
				</div>

				<!-- Render English/Other/Fallback Lyrics -->
				<div v-else class="lyrics-plain">
					<!-- Ensure originalText exists before rendering -->
					<p v-for="(line, index) in processedLyrics.lines" :key="`plain-line-${index}`">
						{{ line.originalText || ' ' }}
					</p>
				</div>
			</div>
			<!-- Only show instrumental message if NOT loading and IS instrumental -->
			<div v-else-if="selectedSong.instrumental && !isLoadingLyrics && !isLoadingConversion">
				<p><i>(Instrumental)</i></p>
			</div>
			<!-- Only show no lyrics if NOT loading conversion/lyrics and not instrumental -->
			<div v-else-if="!isLoadingLyrics && !isLoadingConversion && !selectedSong.instrumental">
				<p><i>No lyrics found or available for processing.</i></p>
			</div>
			<!-- Loading message is handled globally above -->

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
import { ref, onMounted, watch, nextTick } from 'vue'; // Import nextTick if needed for DOM updates

// --- Reactive State ---
const geminiApiKey = ref('');
const searchQuery = ref('');
const searchResults = ref([]);
const selectedSong = ref(null);
// Initialize processedLyrics to null, it will be structured later
const processedLyrics = ref(null);
const searchHistory = ref([]);

const isLoadingSearch = ref(false);
const isLoadingLyrics = ref(false);
const isLoadingConversion = ref(false);
const conversionProgress = ref(''); // For batch progress feedback
const errorMessage = ref('');

// --- Constants ---
const LRCLIB_BASE_URL = 'https://lrclib.net';
const GEMINI_API_URL_STREAMING = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:streamGenerateContent';


const CHINESE_REGEX = /[\u4E00-\u9FFF\u3400-\u4DBF]/; // Expanded range slightly for less common CJK chars
const MAX_HISTORY = 50;
const LYRICS_BATCH_SIZE = 25; // Reduced batch size slightly, might help with complex prompts/schema

// Gemini JSON Schema (no changes needed)
const GEMINI_LYRICS_SCHEMA = {
	type: "OBJECT", properties: { lines: { type: "ARRAY", description: "An array where each element represents a line from the original lyrics.", items: { type: "OBJECT", description: "Represents a single line with its singer tag (if any), characters, and corresponding pinyin.", properties: { singerTag: { type: "STRING", nullable: true, description: "The identified singer/speaker tag (e.g., '[MALE]', '[DUET]', '[John]') found at the beginning of the line, including brackets. Should be null if no such tag is detected at the very start of the line." }, chars: { type: "ARRAY", description: "An array of single characters (Simplified Chinese or original non-Chinese) for the *lyric portion* of the line (excluding the singer tag). Convert Traditional Chinese to Simplified Chinese.", items: { type: "STRING" } }, pinyins: { type: "ARRAY", description: "An array of Hanyu Pinyin strings corresponding to the characters in the 'chars' array. Use null for non-Chinese characters. This array MUST have the same length as the 'chars' array.", items: { type: "STRING", nullable: true } } }, required: ["singerTag", "chars", "pinyins"] } } }, required: ["lines"]
};


// --- API Functions ---

async function searchSongs(query) {
	if (!query) return;
	isLoadingSearch.value = true;
	errorMessage.value = '';
	searchResults.value = [];
	selectedSong.value = null;
	processedLyrics.value = null; // Clear lyrics on new search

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
	errorMessage.value = '';
	try {
		const url = `${LRCLIB_BASE_URL}/api/get/${songId}`;
		const response = await fetch(url);

		if (response.status === 404) {
			console.warn(`Lyrics not found in LRCLIB for ID: ${songId}`);
			return { plainLyrics: null, syncedLyrics: null, instrumental: false };
		}
		if (!response.ok) {
			throw new Error(`LRCLIB get failed: ${response.statusText}`);
		}
		const data = await response.json();
		return data;
	} catch (error) {
		console.error('Error getting lyrics:', error);
		errorMessage.value = `Error fetching lyrics: ${error.message}`;
		return null;
	}
}

// --- Helper function to process a SINGLE BATCH of lyrics via Gemini ---
async function _processLyricsBatch(batchLyricsText, apiKey, schema) {
	// (Simplified Chinese refinement in prompt)
	if (!batchLyricsText || !batchLyricsText.trim()) {
		console.log("Skipping empty batch.");
		return []; // Return empty lines for an empty batch
	}

	let accumulatedJsonText = '';
	// --- Refined Prompt ---
	const prompt = `
    Analyze the following song lyrics line by line. Your output MUST be ONLY the JSON object matching the schema.
    For each line:
    1. Identify Tag: Check if the line starts EXACTLY with a tag enclosed in square brackets (e.g., '[MALE]:', '[DUET]', '[背景]').
    2. Extract Tag: If a starting tag is found, extract it fully (including brackets) into 'singerTag'. The rest of the line is the lyric content.
    3. No Tag: If no starting tag is found, set 'singerTag' to null. The entire line is the lyric content.
    4. Process Lyric Content:
       a. Create 'chars' array: For each character in the lyric content:
          - If it's a Traditional Chinese character, CONVERT it to its Simplified Chinese equivalent.
          - If it's already Simplified Chinese or a non-Chinese character (like English, punctuation, number), keep it as is.
          - Each element MUST be a single character string.
       b. Create 'pinyins' array: Create a parallel array to 'chars'. For each corresponding character in the 'chars' array:
          - If it's a (now Simplified) Chinese character, provide its Hanyu Pinyin with tone marks (e.g., "mā", "mǎ", "ma").
          - If it's a non-Chinese character, use null.
          - This array MUST have the exact same length as the 'chars' array.
    5. Line Structure: Maintain the original line structure. Each input line corresponds to one object in the output 'lines' array. An empty input line should result in an object with singerTag: null, chars: [], pinyins: [].
    6. Strict JSON Output: Respond ONLY with the JSON object conforming to the provided schema. Do not include explanations, markdown formatting (like \`\`\`json), or any text outside the JSON structure.

    Schema: ${JSON.stringify(schema)}

    Lyrics Batch:
    ---
    ${batchLyricsText}
    ---
    `;
	// --- End Refined Prompt ---

	try {
		const requestBody = {
			contents: [{ parts: [{ text: prompt }] }],
			generationConfig: {
				response_mime_type: "application/json",
				response_schema: schema,
				// temperature: 0.2 // Slightly lower temp might improve consistency
			}
		};
		// Ensure API Key is included correctly
		const requestUrl = `${GEMINI_API_URL_STREAMING}?key=${apiKey}&alt=sse`;


		const response = await fetch(requestUrl, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', },
			body: JSON.stringify(requestBody),
		});

		// Improved Error Handling
		if (!response.ok) {
			let errorBodyText = await response.text(); // Read body regardless of type
			console.error("Gemini Fetch Error Response Body:", errorBodyText);
			let errorMessage = `Gemini API error (${response.status} ${response.statusText})`;
			try {
				// Try parsing as JSON, Google errors often are
				const errorJson = JSON.parse(errorBodyText);
				errorMessage += `: ${errorJson.error?.message || 'Unknown error structure'}`;
				if (errorJson.error?.details) {
					console.error("Gemini Error Details:", errorJson.error.details);
				}
			} catch (e) {
				// If not JSON, use the raw text
				errorMessage += ` - ${errorBodyText}`;
			}
			// Check for specific API key errors
			if (response.status === 400 && errorBodyText.includes("API key not valid")) {
				throw new Error(`Invalid Gemini API Key. Please check your key. Server message: ${errorMessage}`);
			}
			if (response.status === 403) {
				throw new Error(`Permission denied. Ensure your API key is enabled for the Gemini API. Server message: ${errorMessage}`);
			}
			throw new Error(errorMessage);
		}


		if (!response.body) throw new Error("Response body is null (Batch)");

		const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
		let done = false;
		let currentBuffer = '';
		let chunkIndex = 0; // Keep track of chunks for debugging

		while (!done) {
			const { value, done: streamDone } = await reader.read();
			done = streamDone;
			if (done) break;

			if (value) {
				// console.log(`Raw Chunk ${chunkIndex}:`, value); // Debug: log raw chunk
				currentBuffer += value;
				let lines = currentBuffer.split('\n');
				let processedLinesCount = 0;

				for (let i = 0; i < lines.length - 1; i++) { // Process all but the last (potentially incomplete) line
					const line = lines[i].trim();
					processedLinesCount++;
					if (line.startsWith('data:')) {
						const jsonDataChunk = line.substring(5).trim();
						// console.log(`SSE Data ${chunkIndex}-${i}:`, jsonDataChunk); // Debug: log SSE data part
						if (!jsonDataChunk) continue; // Skip empty data lines

						try {
							const chunkData = JSON.parse(jsonDataChunk);
							// Accumulate text content from parts
							const textContent = chunkData.candidates?.[0]?.content?.parts?.[0]?.text;
							if (textContent !== undefined && textContent !== null) {
								accumulatedJsonText += textContent;
							} else {
								// Check for errors or finish reasons within the stream data
								const finishReason = chunkData.candidates?.[0]?.finishReason;
								const safetyRatings = chunkData.candidates?.[0]?.safetyRatings;
								const promptFeedback = chunkData.promptFeedback;

								if (promptFeedback?.blockReason) {
									console.error(`Gemini prompt blocked (Batch ${chunkIndex}): ${promptFeedback.blockReason}`, promptFeedback);
									throw new Error(`Gemini blocked the request: ${promptFeedback.blockReason}`);
								}
								if (safetyRatings?.some(r => r.blocked)) {
									console.error(`Gemini response blocked due to safety ratings (Batch ${chunkIndex})`, safetyRatings);
									throw new Error(`Gemini blocked the response due to safety settings.`);
								}
								if (finishReason && finishReason !== 'STOP' && finishReason !== 'MAX_TOKENS') {
									console.warn(`Chunk ${chunkIndex}, Line ${i} (Batch): Non-STOP finish reason: ${finishReason}`);
								}
								if (finishReason === 'MAX_TOKENS') {
									console.warn(`!!! MAX_TOKENS hit within batch (Chunk ${chunkIndex}, Line ${i}). Response might be truncated. Consider reducing BATCH_SIZE. !!!`);
									// Let it finish accumulating, final parse might still work partially
								}
							}
						} catch (parseError) {
							// More context on parsing errors
							console.error(`!!! Failed to parse JSON chunk (Batch ${chunkIndex}, Line ${i}) !!!`, parseError);
							console.error("Chunk Text that failed:", jsonDataChunk);
							console.error("Current Accumulated Text:", accumulatedJsonText);
							// Attempt to continue, maybe the next chunk is valid
						}
					}
				}
				// Keep the last incomplete line in the buffer
				if (processedLinesCount > 0) {
					currentBuffer = lines[lines.length - 1];
				}
				chunkIndex++;
			}
		} // end while

		// --- Batch Stream Finished ---
		// console.log("Final Accumulated Text (Pre-Trim/Clean):", `"${accumulatedJsonText}"`); // Debug

		// Clean potential markdown/extra chars ONLY if necessary
		accumulatedJsonText = accumulatedJsonText.trim();
		if (accumulatedJsonText.startsWith('```json')) {
			console.warn("Detected ```json prefix, removing.");
			accumulatedJsonText = accumulatedJsonText.substring(7);
		}
		if (accumulatedJsonText.endsWith('```')) {
			console.warn("Detected ``` suffix, removing.");
			accumulatedJsonText = accumulatedJsonText.substring(0, accumulatedJsonText.length - 3);
		}
		accumulatedJsonText = accumulatedJsonText.trim();


		if (!accumulatedJsonText) {
			console.warn("Accumulated text for batch is empty after streaming. Returning empty lines for batch.");
			return []; // Return empty array if nothing was accumulated
		}

		let parsedResult;
		try {
			parsedResult = JSON.parse(accumulatedJsonText);
			// console.log(`Batch ${chunkIndex-1} Parsed Result:`, parsedResult); // Debug: log successful parse
		} catch (parseError) {
			console.error("!!! Failed to parse FINAL accumulated JSON (Batch) !!!", parseError);
			console.error("Final Accumulated Text for Batch:", `"${accumulatedJsonText}"`); // Log the problematic text
			throw new Error(`Failed to parse final Gemini response for batch. Check console for details. Error: ${parseError.message}`);
		}

		// Add extra validation based on schema
		if (!parsedResult || typeof parsedResult !== 'object' || !Array.isArray(parsedResult.lines)) {
			console.error("Accumulated Gemini JSON for batch did not match expected schema (missing 'lines' array or not an object). Response:", parsedResult);
			throw new Error("Gemini batch response did not match expected schema (missing 'lines' array).");
		}

		// Return the raw 'lines' array from this batch
		return parsedResult.lines;

	} catch (error) {
		// Log and re-throw errors originating from fetch or stream processing
		console.error('!!! Error in _processLyricsBatch Execution !!!:', error);
		throw error; // Re-throw to be caught by convertChineseLyrics
	}
}


// --- Main function using BATCHING and INCREMENTAL UPDATES ---
async function convertChineseLyrics(plainLyrics) {
	// 1. Initial Checks
	if (!geminiApiKey.value) {
		errorMessage.value = "Please enter your Gemini API Key to process Chinese lyrics.";
		// Set processedLyrics to a non-Chinese structure immediately
		processedLyrics.value = {
			isChinese: false,
			lines: plainLyrics ? plainLyrics.split('\n').map(line => ({ items: [], singerTag: null, originalText: line })) : []
		};
		return; // Stop processing
	}

	// Assume Chinese if regex matches, prepare for processing
	if (plainLyrics && CHINESE_REGEX.test(plainLyrics)) {
		isLoadingConversion.value = true;
		errorMessage.value = '';
		conversionProgress.value = '(Initializing...)';

		// --- Initialize processedLyrics for incremental updates ---
		processedLyrics.value = { isChinese: true, lines: [] };
		// ---

		const allLines = plainLyrics.split('\n');
		const totalBatches = Math.ceil(allLines.length / LYRICS_BATCH_SIZE);

		console.log(`--- Starting convertChineseLyrics (Incremental) --- Total lines: ${allLines.length}, Batch size: ${LYRICS_BATCH_SIZE}, Batches: ${totalBatches}`);

		try {
			// 3. Process in Batches
			for (let i = 0; i < allLines.length; i += LYRICS_BATCH_SIZE) {
				const batchNum = Math.floor(i / LYRICS_BATCH_SIZE) + 1;
				conversionProgress.value = `(Processing batch ${batchNum} of ${totalBatches}...)`;
				console.log(`Processing Batch ${batchNum}/${totalBatches} (lines ${i + 1} - ${Math.min(i + LYRICS_BATCH_SIZE, allLines.length)})`);

				const batchLines = allLines.slice(i, i + LYRICS_BATCH_SIZE);
				const batchText = batchLines.join('\n');

				// Skip API call if batch is effectively empty
				if (!batchText.trim()) {
					console.log(`Batch ${batchNum} is empty/whitespace, adding empty line objects.`);
					const emptyLineObjects = batchLines.map(() => ({ items: [], singerTag: null }));
					// --- Append empty lines to reactive variable ---
					processedLyrics.value.lines = processedLyrics.value.lines.concat(emptyLineObjects);
					continue; // Move to the next batch
				}

				try {
					// Call helper for the current batch
					const batchResultLines = await _processLyricsBatch(batchText, geminiApiKey.value, GEMINI_LYRICS_SCHEMA);

					// --- Transform and Append Results Immediately ---
					if (Array.isArray(batchResultLines)) {
						console.log(`Batch ${batchNum} received ${batchResultLines.length} raw lines. Transforming...`);
						const transformedBatchLines = batchResultLines.map((lineData, lineIndex) => {
							// Reuse the robust transformation logic from previous version
							if (!lineData || typeof lineData !== 'object' || !Array.isArray(lineData.chars) || !Array.isArray(lineData.pinyins) || typeof lineData.singerTag === 'undefined') {
								console.warn(`Invalid line structure in batch ${batchNum}, line index ${lineIndex}:`, lineData, `Original line approx: "${batchLines[lineIndex]}"`);
								return { items: [{ char: '?', pinyin: null }], singerTag: null };
							}
							const singerTag = lineData.singerTag === "" ? null : lineData.singerTag;
							if (lineData.chars.length !== lineData.pinyins.length) {
								console.warn(`Mismatched lengths in batch ${batchNum}, line index ${lineIndex}. Chars: ${lineData.chars.length}, Pinyins: ${lineData.pinyins.length}. Padding/truncating.`);
								const maxLength = Math.max(lineData.chars.length, lineData.pinyins.length);
								const chars = lineData.chars.concat(Array(Math.max(0, maxLength - lineData.chars.length)).fill('?')).slice(0, maxLength);
								const pinyins = lineData.pinyins.concat(Array(Math.max(0, maxLength - lineData.pinyins.length)).fill(null)).slice(0, maxLength);
								return { items: chars.map((char, charIndex) => ({ char: typeof char === 'string' ? char : '?', pinyin: (pinyins[charIndex] === null || typeof pinyins[charIndex] === 'string') ? pinyins[charIndex] : null })), singerTag: singerTag };
							}
							return { items: lineData.chars.map((char, charIndex) => ({ char: typeof char === 'string' ? char : '?', pinyin: (lineData.pinyins[charIndex] === null || typeof lineData.pinyins[charIndex] === 'string') ? lineData.pinyins[charIndex] : null })), singerTag: singerTag };
						});

						// Use concat to trigger reactivity reliably
						processedLyrics.value.lines = processedLyrics.value.lines.concat(transformedBatchLines);
						console.log(`Batch ${batchNum} appended. Total UI lines: ${processedLyrics.value.lines.length}`);
						// Optional: Force UI update if needed, though Vue usually handles it
						// await nextTick();

					} else {
						// This case should ideally be caught by error handling in _processLyricsBatch
						throw new Error(`Batch ${batchNum} processing returned non-array result.`);
					}
					// --- End Transform and Append ---

				} catch (batchError) {
					// If _processLyricsBatch throws an error, catch it here
					console.error(`Error processing Batch ${batchNum}:`, batchError);
					errorMessage.value = `Error during lyric conversion on Batch ${batchNum}: ${batchError.message}. Processing stopped. Partial results may be shown.`;
					// Stop processing further batches on error
					isLoadingConversion.value = false; // Stop loading indicator
					conversionProgress.value = `(Failed on Batch ${batchNum})`;
					return; // Exit the function
				}
			} // End of batch loop

			// 4. All Batches Processed Successfully
			conversionProgress.value = '(Conversion complete)';
			console.log("All batches processed successfully. Final UI lines:", processedLyrics.value.lines.length);
			// Optional: small delay to show "complete" message
			// await new Promise(resolve => setTimeout(resolve, 500));


		} catch (error) {
			// Catch unexpected errors outside the batch loop
			console.error('!!! Unexpected error in convertChineseLyrics !!!:', error);
			errorMessage.value = `An unexpected error occurred during conversion: ${error.message}`;
			// Fallback: Keep partial results if any, or revert to plain text if needed
			// If processedLyrics was initialized but something else failed:
			if (!processedLyrics.value || !processedLyrics.value.lines || processedLyrics.value.lines.length === 0) {
				processedLyrics.value = {
					isChinese: false,
					lines: plainLyrics.split('\n').map(line => ({ items: [], singerTag: null, originalText: line }))
				};
			}
		} finally {
			// 5. Cleanup
			isLoadingConversion.value = false;
			// Keep the final progress message or clear it after a delay
			// setTimeout(() => { conversionProgress.value = ''; }, 2000); // Clear after 2s
			console.log("--- Exiting convertChineseLyrics (Incremental) ---");
		}
	} else {
		// Handle non-Chinese lyrics (or empty lyrics)
		console.log("Lyrics are not Chinese or are empty. Displaying as plain text.");
		processedLyrics.value = {
			isChinese: false,
			lines: plainLyrics ? plainLyrics.split('\n').map(line => ({ items: [], singerTag: null, originalText: line })) : []
		};
	}
}


// --- Event Handlers ---
function handleSearch() {
	searchResults.value = [];
	// Reset state before new search
	selectedSong.value = null;
	processedLyrics.value = null;
	errorMessage.value = '';
	searchSongs(searchQuery.value);
}

async function selectSong(songResult) {
	// Prevent re-selecting the same song while processing
	if (isLoadingLyrics.value || isLoadingConversion.value || selectedSong.value?.id === songResult.id) {
		// If already selected, maybe just clear search results?
		if (selectedSong.value?.id === songResult.id) searchResults.value = [];
		return;
	}

	// Reset state for the new song
	selectedSong.value = { ...songResult, instrumental: false }; // Assume not instrumental initially
	searchResults.value = [];
	processedLyrics.value = null; // Clear previous lyrics *before* loading starts
	errorMessage.value = '';
	isLoadingLyrics.value = true;
	isLoadingConversion.value = false; // Reset conversion state
	conversionProgress.value = '';

	try {
		const lyricsData = await getLyrics(songResult.id);
		isLoadingLyrics.value = false; // Finished fetching from LRCLib

		if (lyricsData) {
			selectedSong.value.instrumental = lyricsData.instrumental; // Update instrumental status

			if (lyricsData.instrumental) {
				console.log("Track is instrumental:", songResult.trackName);
				processedLyrics.value = null; // Ensure no lyrics are displayed
			} else if (lyricsData.plainLyrics) {
				// --- Call the updated conversion function ---
				// It will now handle setting isLoadingConversion and updating processedLyrics incrementally
				await convertChineseLyrics(lyricsData.plainLyrics);
				// isLoadingConversion is handled internally by convertChineseLyrics
			} else {
				console.log("No plain lyrics found for:", songResult.trackName);
				// Ensure processedLyrics is null or an empty state
				processedLyrics.value = null;
				errorMessage.value = 'Lyrics text not found for this song.';
			}
		} else {
			// Handle case where getLyrics returned null (e.g., fetch error)
			processedLyrics.value = null;
			if (!errorMessage.value) { // Only set error if not already set by getLyrics
				errorMessage.value = 'Could not retrieve lyrics data.';
			}
		}

		// Add to history only AFTER processing (or determining instrumental)
		addToHistory(selectedSong.value, processedLyrics.value, selectedSong.value.instrumental);

	} catch (error) {
		console.error("Error during song selection processing:", error);
		errorMessage.value = `An error occurred selecting the song: ${error.message}`;
		isLoadingLyrics.value = false;
		// Ensure conversion state is reset on error
		isLoadingConversion.value = false;
		conversionProgress.value = '';
		processedLyrics.value = null; // Clear lyrics on error
		// Reset instrumental flag just in case
		if (selectedSong.value) selectedSong.value.instrumental = false;
	}
}


function goBackToSearch() {
	selectedSong.value = null;
	processedLyrics.value = null;
	errorMessage.value = '';
	// Optionally clear search query?
	// searchQuery.value = '';
}

function selectFromHistory(historyItem) {
	if (isLoadingLyrics.value || isLoadingConversion.value || isLoadingSearch.value) {
		return; // Prevent selection during loading states
	}

	console.log("Selecting from history:", historyItem.trackName);

	// Set basic song info
	selectedSong.value = {
		id: historyItem.id,
		trackName: historyItem.trackName,
		artistName: historyItem.artistName,
		albumName: historyItem.albumName,
		duration: historyItem.duration,
		instrumental: historyItem.isInstrumental // Use stored instrumental status
	};

	// Deep clone the stored lyrics data
	try {
		processedLyrics.value = historyItem.processedLyricsData
			? structuredClone(historyItem.processedLyricsData)
			: null;
		// Log structure for debugging
		// console.log("Loaded lyrics from history:", JSON.stringify(processedLyrics.value, null, 2));
	} catch (e) {
		console.warn("structuredClone failed for history, using JSON fallback.", e);
		try {
			processedLyrics.value = historyItem.processedLyricsData
				? JSON.parse(JSON.stringify(historyItem.processedLyricsData))
				: null;
		} catch (jsonError) {
			console.error("Failed to deep copy history lyrics via JSON.", jsonError);
			processedLyrics.value = null; // Fallback to null if copy fails
			errorMessage.value = "Failed to load lyrics from history.";
		}
	}

	searchResults.value = []; // Clear any active search results
	errorMessage.value = ''; // Clear any previous errors

	// Move selected item to top of history (visual feedback)
	const index = searchHistory.value.findIndex(item => item.id === historyItem.id);
	if (index > -1) {
		const itemToMove = searchHistory.value.splice(index, 1)[0];
		searchHistory.value.unshift(itemToMove);
		// Persist the reordered history
		// Watcher automatically handles this
	}
}

function clearHistory() {
	searchHistory.value = [];
	// Watcher automatically handles saving the empty history
}


// --- Helper Functions ---
function formatDuration(seconds) {
	if (typeof seconds !== 'number' || isNaN(seconds) || seconds < 0) return '0:00';
	const minutes = Math.floor(seconds / 60);
	const remainingSeconds = Math.floor(seconds % 60);
	return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
}

function addToHistory(song, processedData, isInstrumental) {
	if (!song || song.id === undefined || song.id === null) {
		console.warn("Attempted to add invalid song to history:", song);
		return;
	}

	const existingIndex = searchHistory.value.findIndex(item => item.id === song.id);
	if (existingIndex > -1) {
		searchHistory.value.splice(existingIndex, 1); // Remove existing entry
	}

	let historyProcessedDataCopy = null;
	// Create a deep copy of the processed data for history storage
	if (processedData) {
		try {
			historyProcessedDataCopy = structuredClone(processedData);
		} catch (e) {
			console.warn("structuredClone failed for history storage, using JSON fallback.", e);
			try {
				historyProcessedDataCopy = JSON.parse(JSON.stringify(processedData));
			} catch (jsonError) {
				console.error("Failed to deep copy processed lyrics for history via JSON.", jsonError);
				historyProcessedDataCopy = null; // Store null if copy fails
			}
		}
	}

	const historyEntry = {
		id: song.id,
		trackName: song.trackName,
		artistName: song.artistName,
		albumName: song.albumName,
		duration: song.duration,
		processedLyricsData: historyProcessedDataCopy, // Store the deep copy
		isInstrumental: isInstrumental // Store instrumental status
	};

	searchHistory.value.unshift(historyEntry); // Add to the beginning

	// Enforce history limit
	if (searchHistory.value.length > MAX_HISTORY) {
		searchHistory.value.pop(); // Remove the oldest entry
	}
	// Watcher handles persisting to localStorage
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
			const parsedHistory = JSON.parse(storedHistory);
			if (Array.isArray(parsedHistory)) {
				// Keep the robust validation from before
				searchHistory.value = parsedHistory.filter(item =>
					item && item.id !== undefined && item.id !== null &&
					typeof item.trackName === 'string' && typeof item.artistName === 'string' &&
					(item.albumName === null || typeof item.albumName === 'string') &&
					typeof item.duration === 'number' && typeof item.isInstrumental === 'boolean' &&
					(item.processedLyricsData === null || (
						typeof item.processedLyricsData === 'object' &&
						processedLyrics.value !== null && // Check outer object first
						typeof item.processedLyricsData.isChinese === 'boolean' &&
						Array.isArray(item.processedLyricsData.lines) &&
						// Optionally add deeper validation for line structure if needed
						item.processedLyricsData.lines.every(line =>
							typeof line === 'object' && line !== null &&
							(line.singerTag === null || typeof line.singerTag === 'string') &&
							Array.isArray(line.items)
							// Further checks on items array elements if necessary
						)
					))
				).slice(0, MAX_HISTORY); // Ensure limit
			} else {
				console.warn("Stored history is not an array. Resetting.");
				localStorage.removeItem('karaokeSearchHistory');
			}
		} catch (e) {
			console.error("Failed to parse search history from localStorage:", e);
			localStorage.removeItem('karaokeSearchHistory'); // Clear corrupted data
		}
	}
});

// Watchers for persistence
watch(geminiApiKey, (newKey) => {
	localStorage.setItem('geminiApiKey', newKey);
});

watch(searchHistory, (newHistory) => {
	try {
		localStorage.setItem('karaokeSearchHistory', JSON.stringify(newHistory));
	} catch (e) {
		console.error("Failed to save search history to localStorage:", e);
		errorMessage.value = "Could not save search history (storage might be full).";
	}
}, { deep: true }); // Deep watch is crucial for arrays of objects

</script>

<style>
/* Styles remain exactly the same as before */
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
	line-height: 1.8;
	font-size: 1.25em;
	/* Slightly larger lyrics */
	background: #fff;
	padding: 20px;
	/* More padding */
	border-radius: 4px;
	box-shadow: 0 2px 4px rgba(0, 0, 0, 0.08);
	min-height: 100px;
	/* Give it some minimum height while loading */
}

.lyrics-plain {
	white-space: pre-wrap;
	/* Apply only to plain text */
	text-align: left;
	/* Align plain text left by default */
}

.lyrics-plain p {
	margin-bottom: 0.6em;
	text-align: left;
	/* Ensure paragraphs are left-aligned */
}

/* Chinese Lyrics Specific Styles */
.lyrics-chinese {
	text-align: left;
	/* Ensure the block of lines is left-aligned */
}

.lyrics-chinese .lyrics-line {
	margin-bottom: 1.8em;
	/* Space between lines */
	display: flex;
	/* Use flexbox for layout */
	flex-wrap: wrap;
	/* Allow characters to wrap to the next line */
	align-items: flex-start;
	/* Align tag and chars to the top */
	/* Removed min-height to allow natural height */
	text-align: left;
	/* Default text alignment within the line */
	padding-bottom: 0.2em;
	/* Add slight padding for wrapped lines */
}

.singer-tag {
	display: inline-block;
	/* Part of the flex flow */
	flex-shrink: 0;
	/* Prevent the tag from shrinking */
	text-align: right;
	/* Align tag text right within its box */
	padding-right: 0.5em;
	/* Space within the tag's box */
	margin-right: 0.5em;
	/* Space AFTER the tag, before the first char */
	font-weight: bold;
	color: #888;
	font-size: 0.75em;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
	line-height: 1.2;
	/* Approximate alignment */
	padding-top: 0.3em;
	/* Nudge down slightly for better baseline alignment */
	box-sizing: border-box;
	/* Include padding in width calculation */
	vertical-align: top;
	/* Align with the top of the char pairs */
	/* Ensure it stays on one line if possible, but less critical now */
	align-self: flex-start;
	/* Ensure tag stays at the start vertically */

}


.char-pinyin-pair {
	display: inline-flex;
	/* Stack pinyin over char */
	flex-direction: column;
	align-items: center;
	/* Center pinyin over char */
	margin: 0 0.3em 0.6em 0;
	/* Spacing around the pair */
	min-width: 1.3em;
	/* Consistent width for spacing */
	text-align: center;
	/* Center pinyin/char text */
	vertical-align: top;
	/* Align pair to the top of the line */
	position: relative;
	/* For potential absolute positioning inside if needed */
	padding-top: 1.1em;
	/* Reserve space for pinyin */
}

.pinyin {
	position: absolute;
	/* Position pinyin above char */
	top: 0;
	left: 0;
	right: 0;
	/* Center it */
	text-align: center;
	/* Ensure text inside is centered */
	font-size: 0.6em;
	color: #555;
	height: 1.1em;
	/* Reserve space even if empty */
	line-height: 1;
	display: block;
	font-family: inherit;
	/* margin-bottom: 2px; */
	/* Removed as absolute positioned */
	white-space: nowrap;
	/* Prevent pinyin wrapping */
	min-width: 1px;
	/* Prevent collapse */
	/* Ensure it doesn't overflow the pair's bounds */
	overflow: hidden;
	text-overflow: clip;
	/* Or ellipsis if preferred */
}

.char {
	font-size: 1em;
	line-height: 1.2;
	display: block;
	color: #111;
	min-width: 1px;
	/* Prevent collapse */
	/* Character is now the base element */
}

/* Style for instrumental/no lyrics messages */
/* Make this more specific to avoid affecting other p tags */
.lyrics-display>div>p>i {
	display: block;
	text-align: center;
	/* Center these specific messages */
	font-size: 1.1em;
	color: #666;
	margin-top: 25px;
}

/* Ensure empty lines with only spaces render correctly */
.lyrics-chinese .lyrics-line .char-pinyin-pair .char:empty::before,
.lyrics-chinese .lyrics-line .char-pinyin-pair .pinyin:empty::before {
	content: '\00a0';
	/* Non-breaking space to ensure height */
}
</style>
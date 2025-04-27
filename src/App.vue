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
			<label for="gemini-key">Gemini API Key (Optional Fallback):</label>
			<input id="gemini-key" type="password" v-model="geminiApiKey"
				placeholder="Enter key for cloud fallback/complex cases" />
			<p class="api-key-notice">
				Attempts local processing first. API key used only if needed (complex lyrics, errors) or configured.
				Stored locally, sent only to Google Gemini.
			</p>
		</div>

		<!-- Search Section -->
		<div class="search-section">
			<input type="text" v-model="searchQuery" @keyup.enter="handleSearch"
				placeholder="Search song (e.g., 月亮代表我的心 Teresa Teng)" />
			<button @click="handleSearch" :disabled="isLoadingSearch || !searchQuery">
				{{ isLoadingSearch ? 'Searching...' : 'Search' }}
			</button>
		</div>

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
		<div
			v-if="selectedSong && ((processedLyrics && processedLyrics.lines) || selectedSong.instrumental || isLoadingConversion || isLoadingLyrics)"
			class="lyrics-display">
			<div class="song-header">
				<button @click="goBackToSearch" class="back-button">← Back</button>
				<button @click="refreshLyrics" class="refresh-button" :disabled="isLoadingLyrics || isLoadingConversion">
					↻ Refresh
				</button>
			</div>
			<h2>{{ selectedSong.trackName }}</h2>
			<h3>{{ selectedSong.artistName }}</h3>
			<p><em>{{ selectedSong.albumName }} ({{ formatDuration(selectedSong.duration) }})</em></p>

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
					<button @click="selectFromHistory(item)" :disabled="isLoadingLyrics || isLoadingConversion || isLoadingSearch"
						class="history-select-button">
						{{ item.trackName }} - {{ item.artistName }}
					</button>
					<button @click="removeHistoryItem(index)" title="Remove from history"
						:disabled="isLoadingLyrics || isLoadingConversion || isLoadingSearch" class="history-remove-button">
						✕
					</button>
				</li>
			</ul>
			<button @click="clearHistory" v-if="searchHistory.length > 0" class="clear-history-button">Clear History</button>
		</div>


		<!-- Status Message Area -->
		<div class="status-messages">
			<div v-if="isLoadingSearch" class="loading">Searching...</div>
			<div v-if="isLoadingLyrics" class="loading">Loading lyrics...</div>
			<div v-if="isLoadingConversion" class="loading">
				Processing lyrics... {{ conversionProgress }}
			</div>
			<div v-if="errorMessage" class="error">{{ errorMessage }}</div>
		</div>

	</div> <!-- End .karaoke-app -->
</template>

<script setup>
import { ref, onMounted, watch, nextTick } from 'vue';
import * as OpenCC from 'opencc-js'; // Ensure OpenCC is installed: npm install opencc-js
import pinyin from 'tiny-pinyin';   // Ensure tiny-pinyin is installed: npm install tiny-pinyin

// --- Reactive State ---
const geminiApiKey = ref('');
const searchQuery = ref('');
const searchResults = ref([]);
const selectedSong = ref(null);
const processedLyrics = ref(null); // Structure: { isChinese: bool, lines: [{ singerTag: string|null, items: [{char: string, pinyin: string|null}], originalText: string }] }
const searchHistory = ref([]);
const showApiKeyInput = ref(false);

const isLoadingSearch = ref(false);
const isLoadingLyrics = ref(false);
const isLoadingConversion = ref(false);
const conversionProgress = ref(''); // More detailed progress/status
const errorMessage = ref('');

// --- Abort Controller ---
const currentAbortController = ref(null);

// --- Constants ---
const LRCLIB_BASE_URL = 'https://lrclib.net';
const GEMINI_API_URL_STREAMING = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:streamGenerateContent';
const CHINESE_REGEX = /[\u4E00-\u9FFF\u3400-\u4DBF]/; // Basic check for any CJK Unified Ideograph
const SINGER_TAG_REGEX = /^(\[[^\]]+?\]:?\s*)/; // Regex to find tag at start: [TAG] or [TAG]: potentially followed by space
const MAX_HISTORY = 20;
const API_INPUT_CHUNK_SIZE = 20; // For Gemini chunking

// --- Local Conversion ---
let openccConverter = null; // Lazy initialized OpenCC converter

// Gemini Schema (remains the same for fallback)
const GEMINI_LYRICS_SCHEMA = { type: "OBJECT", properties: { lines: { type: "ARRAY", description: "An array where each element represents a line from the original lyrics chunk.", items: { type: "OBJECT", description: "Represents a single line with its singer tag (if any), characters, and corresponding pinyin.", properties: { singerTag: { type: "STRING", nullable: true, description: "The identified singer/speaker tag (e.g., '[MALE]', '[DUET]', '[John]:') found EXACTLY at the beginning of the line, including brackets and any trailing colon. Should be null if no such tag is detected at the very start." }, chars: { type: "ARRAY", description: "An array of single characters (Simplified Chinese or original non-Chinese) for the *lyric portion* of the line (excluding the singer tag). Preserve original case for non-Chinese. Each element must be a single character string.", items: { type: "STRING" } }, pinyins: { type: "ARRAY", description: "An array of Hanyu Pinyin strings (with tone marks) corresponding to the characters in the 'chars' array. Use null for non-Chinese characters or punctuation/symbols. This array MUST have the same length as the 'chars' array.", items: { type: "STRING", nullable: true } } }, required: ["singerTag", "chars", "pinyins"] } } }, required: ["lines"] };


// --- Utility Functions ---

function abortCurrentOperation(reason = 'User initiated abort') {
	if (currentAbortController.value) {
		console.log(`Aborting previous operation: ${reason}`);
		currentAbortController.value.abort(reason);
		currentAbortController.value = null;
	}
	isLoadingSearch.value = false;
	isLoadingLyrics.value = false;
	isLoadingConversion.value = false;
	conversionProgress.value = '';
	// Keep errorMessage visible if it was set before abort unless cleared elsewhere
}


// --- Local Conversion Function ---

async function tryLocalConversion(plainLyrics) {
	console.log("Attempting local conversion...");
	if (!pinyin.isSupported()) {
		console.warn("Tiny-pinyin not supported in this environment.");
		return null; // Signal failure: Can't do pinyin locally
	}

	// Initialize OpenCC converter if not already done (lazy loading)
	// Using tw2sp for better Taiwan->Mainland conversion including phrases
	if (!openccConverter) {
		try {
			conversionProgress.value = '(Initializing converter...)';
			await nextTick(); // Allow UI update
			// A common conversion: Traditional Chinese (Taiwan standard, incl phrases) to Simplified Chinese (Mainland standard, incl phrases)
			openccConverter = await OpenCC.Converter({ from: 'tw', to: 'cn' });
			console.log("OpenCC converter initialized (tw -> cn).");
		} catch (err) {
			console.error("Failed to initialize OpenCC:", err);
			errorMessage.value = "Failed to initialize local text converter.";
			return null; // Signal failure: Can't simplify locally
		}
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
			const line = lines[i];
			let currentLineText = line;
			let singerTag = null;

			// Extract singer tag using regex
			const tagMatch = currentLineText.match(SINGER_TAG_REGEX);
			if (tagMatch) {
				singerTag = tagMatch[1].trim(); // Extract the tag, remove trailing space if any
				currentLineText = currentLineText.substring(tagMatch[0].length); // Get text after tag
			}

			const items = [];
			for (const char of currentLineText) {
				let pinyinResult = null;
				// Use regex to test if it's a CJK character likely handled by pinyin
				if (CHINESE_REGEX.test(char)) {
					const result = pinyin.convertToPinyin(char, { toneType: 'symbol', type: 'string' });
					// tiny-pinyin returns the original char if it can't convert
					if (result !== char) {
						pinyinResult = result;
					} else {
						// console.warn(`Tiny-pinyin couldn't convert character: '${char}'`);
						// Keep original char, pinyinResult remains null
					}
				}
				// Push character and its pinyin (or null)
				items.push({ char: char, pinyin: pinyinResult });
			}

			// Store the processed line data
			processedLines.push({
				items,
				singerTag,
				originalText: currentLineText // Store the lyric part of the original simplified line
			});

			// Update progress indicator periodically
			if ((i + 1) % 10 === 0 || i === totalLines - 1) {
				conversionProgress.value = `(Processing Pinyin ${i + 1}/${totalLines} lines...)`;
				await nextTick(); // Allow UI to update during processing
			}
		}

		console.log("Local conversion successful.");
		return { isChinese: true, lines: processedLines };

	} catch (error) {
		console.error("Local conversion process failed:", error);
		errorMessage.value = `Local conversion failed: ${error.message}`;
		return null; // Signal failure
	}
}

// --- API Functions (LRCLIB & Gemini Fallback) ---

async function searchSongs(query) {
	// ... (same as original, uses abortCurrentOperation)
	if (!query) return;
	abortCurrentOperation('New search started'); // Abort any ongoing operations
	isLoadingSearch.value = true;
	errorMessage.value = '';
	searchResults.value = [];
	selectedSong.value = null;
	processedLyrics.value = null;

	let controller = null;

	try {
		controller = new AbortController();
		currentAbortController.value = controller;

		const url = `${LRCLIB_BASE_URL}/api/search?q=${encodeURIComponent(query)}`;
		const response = await fetch(url, { signal: controller.signal });

		if (!response.ok) {
			throw new Error(`LRCLIB search failed: ${response.statusText} (Status: ${response.status})`);
		}
		const data = await response.json();

		if (!controller.signal.aborted) {
			searchResults.value = data || [];
			if (searchResults.value.length === 0) {
				errorMessage.value = `No results found for "${query}". Try different keywords.`;
			}
		} else {
			console.log("Search aborted before processing results.");
		}
	} catch (error) {
		if (error.name === 'AbortError') {
			console.log('Search fetch aborted successfully.');
		} else {
			console.error('Error searching songs:', error);
			errorMessage.value = `Error searching songs: ${error.message}`;
		}
	} finally {
		if (currentAbortController.value && controller && currentAbortController.value.signal === controller.signal) {
			currentAbortController.value = null;
		}
		isLoadingSearch.value = false;
	}
}

async function getLyrics(songId, signal) {
	// ... (same as original, uses signal)
	errorMessage.value = '';
	try {
		const url = `${LRCLIB_BASE_URL}/api/get/${songId}`;
		const response = await fetch(url, { signal }); // Pass signal

		if (response.status === 404) {
			console.warn(`Lyrics not found in LRCLIB for ID: ${songId}`);
			return { plainLyrics: null, syncedLyrics: null, instrumental: false }; // Indicate not found clearly
		}
		if (!response.ok) {
			throw new Error(`LRCLIB get failed: ${response.statusText} (Status: ${response.status})`);
		}
		const data = await response.json();
		return data; // Contains plainLyrics, syncedLyrics, instrumental etc.
	} catch (error) {
		if (error.name === 'AbortError') {
			console.log('Get lyrics fetch aborted successfully.');
			return { aborted: true }; // Specific indicator for abort
		} else {
			console.error('Error getting lyrics:', error);
			errorMessage.value = `Error fetching lyrics: ${error.message}`;
			return null; // Indicate general failure
		}
	}
}

// --- Gemini Streaming / Fallback Conversion ---
// transformRawLineData remains the same
function transformRawLineData(lineData, originalLineText = "??") {
	if (!lineData || typeof lineData !== 'object' || !Array.isArray(lineData.chars) || !Array.isArray(lineData.pinyins) || typeof lineData.singerTag === 'undefined') {
		console.warn(`Invalid line structure received from API:`, lineData, `Original line approx: "${originalLineText}"`);
		// Return a structure that can be rendered, indicating error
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

	// Reconstruct original text *from the API's perspective* for debugging/consistency
	// The originalText field will now hold this reconstructed version if Gemini was used.
	const reconstructedOriginal = lineData.chars.join('');

	// Handle genuinely empty lines from API
	if (!singerTag && items.length === 0 && reconstructedOriginal.trim() === "") {
		return { items: [], singerTag: null, originalText: "" };
	}

	return { items, singerTag, originalText: reconstructedOriginal };
}


// streamProcessLyricsChunk remains mostly the same, uses GEMINI_LYRICS_SCHEMA and transformRawLineData
async function streamProcessLyricsChunk(lyricsChunkText, apiKey, schema, abortSignal, onLinesReceived, onError, onComplete) {
	if (!lyricsChunkText || !lyricsChunkText.trim()) {
		// console.log("Skipping empty lyrics chunk for streaming.");
		onComplete();
		return;
	}
	if (abortSignal.aborted) {
		console.log("Skipping chunk processing as operation was already aborted.");
		onError(new DOMException('Operation aborted before chunk processing', 'AbortError'));
		onComplete();
		return;
	}

	let accumulatedJsonText = '';
	let lastProcessedLineIndex = -1;
	let fullResponseReceived = false;
	let finalError = null;
	let processedLineCount = 0;

	// NOTE: Prompt explicitly asks for Simplified Chinese output in chars array now.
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
          - If it's a Chinese character, provide its Hanyu Pinyin with tone marks (e.g., "mā", "mǎ", "ma").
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
			},
			safetySettings: [ // Keep permissive safety settings
				{ category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_NONE" },
				{ category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_NONE" },
				{ category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold: "BLOCK_NONE" },
				{ category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_NONE" },
			]
		};
		const requestUrl = `${GEMINI_API_URL_STREAMING}?key=${apiKey}&alt=sse`;

		const response = await fetch(requestUrl, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', },
			body: JSON.stringify(requestBody),
			signal: abortSignal // Pass the signal to fetch
		});

		// Error handling for fetch response (status codes, etc.)
		if (!response.ok) {
			let errorBodyText = await response.text();
			console.error("Gemini Fetch Error Response Body:", errorBodyText);
			let errorJson = {};
			try { errorJson = JSON.parse(errorBodyText); } catch (e) { /* ignore */ }
			const geminiMessage = errorJson.error?.message || 'Unknown error';
			let friendlyMessage = `Gemini API error (${response.status} ${response.statusText}). ${geminiMessage}`;

			if (response.status === 400 && errorBodyText.includes("API_KEY_INVALID")) {
				friendlyMessage = `Invalid Gemini API Key. Please check and re-enter.`;
			} else if (response.status === 403) {
				friendlyMessage = `Permission denied. Ensure the Gemini API is enabled for your key/project.`;
			} else if (response.status === 429) {
				friendlyMessage = `Rate limit exceeded (Too many requests). Please wait and try again.`;
			} else if (response.status === 400) {
				friendlyMessage = `Gemini API Bad Request (${response.status}): ${geminiMessage}`;
				if (errorBodyText.includes("schema")) friendlyMessage += " (Check schema/prompt)";
			} else if (response.status >= 500) {
				friendlyMessage = `Gemini server error (${response.status}). Please try again later.`;
			}
			throw new Error(friendlyMessage);
		}

		if (!response.body) throw new Error("Response body is null (Streaming)");

		// Process SSE stream
		const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
		let done = false;
		let currentBuffer = '';

		while (!done) {
			if (abortSignal.aborted) {
				reader.cancel('Operation aborted by user');
				throw new DOMException('Operation aborted during streaming', 'AbortError');
			}

			const { value, done: streamDone } = await reader.read();
			done = streamDone;

			if (value) {
				currentBuffer += value;
				let lines = currentBuffer.split('\n');
				let processedSSELinesCount = 0;

				for (let i = 0; i < lines.length - 1; i++) {
					if (abortSignal.aborted) break;

					const line = lines[i].trim();
					processedSSELinesCount++;
					if (line.startsWith('data:')) {
						const jsonDataChunk = line.substring(5).trim();
						if (!jsonDataChunk) continue;

						try {
							const chunkData = JSON.parse(jsonDataChunk);
							const textContent = chunkData.candidates?.[0]?.content?.parts?.[0]?.text;

							if (textContent !== undefined && textContent !== null) {
								accumulatedJsonText += textContent;

								// Attempt incremental parsing to update UI faster
								try {
									let potentialJsonString = accumulatedJsonText.trim();
									if (potentialJsonString.startsWith('```json')) potentialJsonString = potentialJsonString.substring(7).trimStart();
									if (potentialJsonString.endsWith('```')) potentialJsonString = potentialJsonString.substring(0, potentialJsonString.length - 3).trimEnd();

									// Try parsing the current text as if it's the full lines array
									// We only care about parsing out complete line objects
									const linesMatch = potentialJsonString.match(/"lines"\s*:\s*(\[.*)/s);
									if (linesMatch && linesMatch[1]) {
										let linesArrayString = linesMatch[1];
										let currentParsedObjects = [];
										// Regex to find non-nested JSON objects {...}
										const objectRegex = /\{(?![^{}]*\{)[^{}]*?\}/g;
										let match;
										let parseableSegment = '[';
										let objectsFoundCount = 0;
										let lastIndex = 0;

										// Greedily try to parse all valid complete objects found so far
										while ((match = objectRegex.exec(linesArrayString)) !== null) {
											if (match.index >= lastIndex) {
												try {
													const tempParsed = JSON.parse(match[0]);
													// Basic validation: check if it looks like our line object
													if (tempParsed && typeof tempParsed === 'object' && tempParsed.chars && tempParsed.pinyins) {
														if (objectsFoundCount > 0) parseableSegment += ',';
														parseableSegment += match[0];
														objectsFoundCount++;
														lastIndex = match.index + match[0].length;
													} else {
														// Invalid object structure, stop parsing this segment
														break;
													}
												} catch (objParseError) {
													// Incomplete object, stop parsing this segment
													break;
												}
											}
										}
										parseableSegment += ']';

										// If we found any objects, try parsing the reconstructed segment
										if (objectsFoundCount > 0) {
											try {
												currentParsedObjects = JSON.parse(parseableSegment);
											} catch (segmentParseError) {
												// Failed to parse segment, likely incomplete JSON overall
												currentParsedObjects = [];
											}
										}

										// If we successfully parsed more lines than last time
										if (Array.isArray(currentParsedObjects) && currentParsedObjects.length > lastProcessedLineIndex + 1) {
											const newRawLines = currentParsedObjects.slice(lastProcessedLineIndex + 1);
											const originalChunkLines = lyricsChunkText.split('\n'); // For context in transform
											const transformedNewLines = newRawLines.map((rawLine, idx) => {
												const originalIndexInChunk = lastProcessedLineIndex + 1 + idx;
												const originalText = originalChunkLines[originalIndexInChunk] ?? `[Line ${originalIndexInChunk} not found]`;
												return transformRawLineData(rawLine, originalText); // Use the helper
											});

											if (transformedNewLines.length > 0) {
												onLinesReceived(transformedNewLines); // Send processed lines upstream
												lastProcessedLineIndex += transformedNewLines.length;
												processedLineCount += transformedNewLines.length;
											}
										}
									}
								} catch (incrementalParseError) {
									// Ignore intermediate parse errors, wait for more data
								}

							} else { // Handle non-text parts: finishReason, safetyRatings etc.
								const finishReason = chunkData.candidates?.[0]?.finishReason;
								const safetyRatings = chunkData.candidates?.[0]?.safetyRatings;
								const promptFeedback = chunkData.promptFeedback;

								if (promptFeedback?.blockReason) {
									console.error(`Gemini prompt blocked: ${promptFeedback.blockReason}`, promptFeedback);
									throw new Error(`Gemini blocked the request: ${promptFeedback.blockReason}`);
								}
								if (safetyRatings?.some(r => r.blocked)) {
									const blockedReason = safetyRatings.find(r => r.blocked)?.category || 'Unknown Safety Category';
									console.error(`Gemini response blocked due to safety ratings: ${blockedReason}`, safetyRatings);
									throw new Error(`Gemini blocked the response due to safety settings (${blockedReason}).`);
								}
								if (finishReason && finishReason !== 'STOP') {
									console.warn(`Stream for chunk finished with reason: ${finishReason}`);
									// Set specific error based on reason
									if (finishReason === 'MAX_TOKENS') finalError = new Error("Processing stopped on chunk: Maximum response length reached.");
									else if (finishReason === 'SAFETY') finalError = new Error(`Processing stopped on chunk due to safety settings.`);
									else finalError = new Error(`Processing chunk stopped unexpectedly: ${finishReason}`);
								}
								if (finishReason === 'STOP') {
									fullResponseReceived = true; // Mark that the stream finished normally
								}
							}
						} catch (parseError) {
							console.error(`Error parsing SSE data chunk:`, parseError, `Chunk: "${jsonDataChunk}"`);
							if (!finalError) finalError = new Error(`Error parsing streaming data: ${parseError.message}`);
						}
					}
				}
				if (abortSignal.aborted) break; // Check after processing SSE lines

				// Keep the last (potentially incomplete) line in the buffer
				if (processedSSELinesCount > 0) {
					currentBuffer = lines[lines.length - 1];
				}
			}

			if (done) break;
		} // End while(!done)

		// Final processing after stream ends or is aborted
		let finalParsedLines = [];
		if (!finalError && accumulatedJsonText && !abortSignal.aborted) { // Only parse if no error and not aborted
			// Clean up potential markdown fences
			accumulatedJsonText = accumulatedJsonText.trim();
			if (accumulatedJsonText.startsWith('```json')) accumulatedJsonText = accumulatedJsonText.substring(7).trimStart();
			if (accumulatedJsonText.endsWith('```')) accumulatedJsonText = accumulatedJsonText.substring(0, accumulatedJsonText.length - 3).trimEnd();

			if (accumulatedJsonText) {
				try {
					const finalResult = JSON.parse(accumulatedJsonText);
					if (finalResult && finalResult.lines && Array.isArray(finalResult.lines)) {
						finalParsedLines = finalResult.lines; // Get the final array
					} else {
						console.error("Final JSON structure incorrect for chunk:", finalResult);
						if (!finalError) finalError = new Error("Received invalid final JSON structure from API for chunk.");
					}
				} catch (finalParseError) {
					console.error("!!! Failed to parse FINAL accumulated JSON for chunk !!!", finalParseError);
					console.error("Final Accumulated Text for chunk:", `"${accumulatedJsonText}"`);
					if (!finalError) finalError = new Error(`Failed to parse final API response for chunk: ${finalParseError.message}`);
				}
			}
		}

		// Send any remaining lines parsed from the final blob if successful and not aborted
		if (!finalError && !abortSignal.aborted && finalParsedLines.length > lastProcessedLineIndex + 1) {
			const newRawLines = finalParsedLines.slice(lastProcessedLineIndex + 1);
			const originalChunkLines = lyricsChunkText.split('\n'); // For context
			const transformedNewLines = newRawLines.map((rawLine, idx) => {
				const originalIndexInChunk = lastProcessedLineIndex + 1 + idx;
				const originalText = originalChunkLines[originalIndexInChunk] ?? `[Line ${originalIndexInChunk} not found]`;
				return transformRawLineData(rawLine, originalText); // Use helper
			});
			if (transformedNewLines.length > 0) {
				onLinesReceived(transformedNewLines); // Send final lines
				lastProcessedLineIndex += transformedNewLines.length;
				processedLineCount += transformedNewLines.length;
			}
		}

		// Check line count consistency (optional warning)
		const inputChunkLineCount = lyricsChunkText.split('\n').length;
		if (!finalError && !abortSignal.aborted && (processedLineCount < inputChunkLineCount) && fullResponseReceived) {
			// This might happen if API omits trailing empty lines, usually benign
			// console.warn(`Processed ${processedLineCount} lines via API, but input chunk had ${inputChunkLineCount}. Potential minor truncation or parsing issue in chunk.`);
		}

	} catch (error) {
		// Catch fetch errors, including AbortError from fetch or thrown during streaming
		if (error.name === 'AbortError') {
			console.log('Stream processing aborted for chunk.');
			if (!finalError) finalError = error; // Store the abort error
		} else {
			console.error('!!! Error in streamProcessLyricsChunk Execution !!!:', error);
			if (!finalError) finalError = error; // Store other errors
		}
	} finally {
		if (finalError) {
			onError(finalError); // Report final error (could be AbortError or other)
		}
		onComplete(); // Always call complete
	}
}


// Gemini Fallback Conversion - called ONLY if local fails or API key is forced
async function convertChineseLyricsViaGemini(plainLyrics) {
	// Check for API key *before* proceeding
	if (!geminiApiKey.value) {
		errorMessage.value = "Local processing failed. Please enter your Gemini API Key for cloud conversion fallback.";
		// Keep existing processedLyrics (likely null or showing plain text if local failed early)
		showApiKeyInput.value = true;
		isLoadingConversion.value = false; // Stop loading indicator
		conversionProgress.value = '(API Key Required)';
		return; // Stop processing
	}

	// Abort check should happen *before* calling this function, but double check
	if (currentAbortController.value?.signal?.aborted) {
		console.log("Gemini conversion aborted before starting.");
		return;
	}

	// This function assumes it's needed, so set loading states
	isLoadingConversion.value = true; // This might already be true
	errorMessage.value = ''; // Clear previous errors (like local conversion failure)
	conversionProgress.value = '(Starting cloud conversion...)';

	// Reset processedLyrics to ensure we're adding fresh data from Gemini
	processedLyrics.value = { isChinese: true, lines: [] };
	let totalLinesProcessed = 0;
	const linesArray = plainLyrics.split('\n');
	const totalInputLines = linesArray.length;
	const numChunks = Math.ceil(totalInputLines / API_INPUT_CHUNK_SIZE);
	let overallError = null;

	// Use the *existing* AbortController signal passed down from the caller
	const signal = currentAbortController.value?.signal;
	if (!signal) {
		console.error("!!! AbortController signal missing in convertChineseLyricsViaGemini !!!");
		// Create a temporary one, but this indicates a logic error upstream
		const tempController = new AbortController();
		signal = tempController.signal;
	}


	try {
		for (let chunkIndex = 0; chunkIndex < numChunks; chunkIndex++) {
			if (overallError || signal.aborted) break; // Stop if error or aborted

			const startIndex = chunkIndex * API_INPUT_CHUNK_SIZE;
			const endIndex = startIndex + API_INPUT_CHUNK_SIZE;
			const currentChunkLines = linesArray.slice(startIndex, endIndex);
			const chunkText = currentChunkLines.join('\n');

			// Skip API call for chunks that are entirely empty lines or whitespace
			if (!chunkText.trim()) {
				if (currentChunkLines.every(l => l.trim() === '')) {
					const emptyLineObjects = currentChunkLines.map(() => ({ items: [], singerTag: null, originalText: "" }));
					if (processedLyrics.value?.lines) {
						processedLyrics.value.lines = processedLyrics.value.lines.concat(emptyLineObjects);
						totalLinesProcessed += emptyLineObjects.length;
						// Update progress even for empty lines chunk
						conversionProgress.value = `(Cloud chunk ${chunkIndex + 1}/${numChunks}, Line ${totalLinesProcessed}/${totalInputLines}...)`;
						await nextTick();
					}
				}
				continue; // Move to next chunk
			}

			// Update progress before starting the async chunk processing
			conversionProgress.value = `(Cloud chunk ${chunkIndex + 1}/${numChunks}, Line ${totalLinesProcessed}/${totalInputLines}...)`;
			await nextTick();


			// Process chunk using streaming API
			await new Promise((resolve, reject) => {
				const handleNewLines = (newLines) => {
					if (signal.aborted) return; // Don't process if aborted

					if (processedLyrics.value?.lines) {
						processedLyrics.value.lines = processedLyrics.value.lines.concat(newLines);
						totalLinesProcessed += newLines.length;
						// Update progress immediately as lines are received
						conversionProgress.value = `(Cloud chunk ${chunkIndex + 1}/${numChunks}, Line ${totalLinesProcessed}/${totalInputLines}...)`;
						nextTick(); // Schedule UI update
					} else {
						console.error("processedLyrics state is invalid when receiving lines from Gemini.");
						// Attempt recovery - this shouldn't happen if initialized correctly
						processedLyrics.value = { isChinese: true, lines: newLines };
						totalLinesProcessed = newLines.length;
					}
				};

				const handleStreamError = (error) => {
					if (error.name !== 'AbortError') {
						console.error(`Error during Gemini conversion (Chunk ${chunkIndex + 1}):`, error);
						// Display more specific Gemini errors if available
						errorMessage.value = `Gemini error: ${error.message}. Partial results may be shown.`;
						overallError = error; // Store the first non-abort error
						conversionProgress.value = `(Error in Cloud Chunk ${chunkIndex + 1})`;
					} else {
						console.log(`Gemini Chunk ${chunkIndex + 1} aborted.`);
						overallError = error; // Store abort error to stop loop
					}
					reject(error); // Reject the promise to potentially stop chunk processing early if desired
				};

				const handleStreamComplete = () => {
					resolve(); // Resolve the promise for this chunk when streaming finishes
				};

				// Call the streaming function for the chunk
				streamProcessLyricsChunk(
					chunkText,
					geminiApiKey.value,
					GEMINI_LYRICS_SCHEMA,
					signal, // Pass the signal from the caller
					handleNewLines,
					handleStreamError,
					handleStreamComplete
				).catch(setupError => {
					// Catch potential errors *before* streaming starts (e.g., fetch setup)
					handleStreamError(new Error(`Setup error for Gemini chunk ${chunkIndex + 1}: ${setupError.message}`));
				});
			}); // End of Promise for chunk processing

		} // End for loop (chunks)

	} catch (error) {
		// Catch errors from the Promise chain (e.g., rejected promises from chunks)
		if (error.name !== 'AbortError') {
			console.error('!!! Overall error during Gemini chunked conversion !!!:', error);
			if (!errorMessage.value) { // Don't overwrite specific chunk error message
				errorMessage.value = `An unexpected error occurred during cloud conversion: ${error.message}`;
			}
			overallError = error;
		} else {
			console.log("Overall Gemini conversion process aborted.");
			if (!errorMessage.value) {
				// errorMessage.value = "Cloud conversion cancelled."; // Optional feedback
			}
			overallError = error;
		}
	} finally {
		// NOTE: AbortController clearing is handled by the *caller* (selectSong/refreshLyrics)
		isLoadingConversion.value = false; // Ensure loading state is cleared

		// Update final progress message based on outcome
		if (overallError && overallError.name === 'AbortError') {
			conversionProgress.value = '(Cloud conversion Cancelled)';
		} else if (overallError) {
			conversionProgress.value = `(Cloud conversion finished with error)`;
		} else {
			conversionProgress.value = `(Cloud conversion Complete - ${totalLinesProcessed} lines processed)`;
		}

		// Fade out progress message after a delay, unless it's an error/cancel message and an error is shown
		setTimeout(() => {
			const isErrorOrCancel = overallError || conversionProgress.value?.includes('Cancelled') || conversionProgress.value?.includes('error');
			if (!isErrorOrCancel || !errorMessage.value) {
				conversionProgress.value = '';
			}
		}, 5000);

		// Fallback if Gemini failed badly and produced no lines
		if (overallError && overallError.name !== 'AbortError' && (!processedLyrics.value || !processedLyrics.value.lines || processedLyrics.value.lines.length === 0)) {
			console.warn("Gemini conversion failed, falling back to plain text display.");
			errorMessage.value = `Cloud conversion failed. Displaying raw lyrics. Error: ${overallError.message}`;
			processedLyrics.value = {
				isChinese: false, // Treat as plain text now
				lines: plainLyrics.split('\n').map(line => ({ items: [], singerTag: null, originalText: line }))
			};
		} else if (!overallError && totalLinesProcessed < totalInputLines) {
			// Check for potential truncation (less critical than error)
			const nonEmptyInputLines = linesArray.filter(line => line.trim() !== '').length;
			if (totalLinesProcessed < nonEmptyInputLines) {
				console.warn(`Potential Issue: Gemini processed lines (${totalLinesProcessed}) less than non-empty input lines (${nonEmptyInputLines}).`);
			}
		}
	}
}


// --- Event Handlers ---
function handleSearch() {
	searchResults.value = [];
	selectedSong.value = null;
	processedLyrics.value = null;
	errorMessage.value = '';
	searchSongs(searchQuery.value); // Handles its own abort
}

async function selectSong(songResult) {
	if (isLoadingLyrics.value || isLoadingConversion.value || isLoadingSearch.value || selectedSong.value?.id === songResult.id) {
		if (selectedSong.value?.id === songResult.id) searchResults.value = []; // Hide results if re-selecting current
		return;
	}

	abortCurrentOperation('New song selected'); // Abort previous actions

	selectedSong.value = { ...songResult, instrumental: false }; // Assume not instrumental initially
	searchResults.value = [];
	processedLyrics.value = null;
	errorMessage.value = '';
	isLoadingLyrics.value = true; // Start lyric fetching indicator
	isLoadingConversion.value = false;
	conversionProgress.value = '';

	// Create a single AbortController for the entire process (fetch + convert)
	const controller = new AbortController();
	currentAbortController.value = controller;
	const signal = controller.signal;

	try {
		const lyricsData = await getLyrics(songResult.id, signal);

		if (signal.aborted || lyricsData?.aborted) {
			console.log("Song selection aborted during lyrics fetch.");
			selectedSong.value = null; // Revert selection on abort
			isLoadingLyrics.value = false;
			if (currentAbortController.value && currentAbortController.value.signal === signal) {
				currentAbortController.value = null; // Clean up controller
			}
			return; // Stop processing
		}

		isLoadingLyrics.value = false; // Lyrics fetch complete

		if (lyricsData === null) { // General fetch error
			throw new Error(errorMessage.value || "Failed to retrieve lyrics data.");
		}

		// Update selected song's instrumental status from fetched data
		selectedSong.value.instrumental = lyricsData.instrumental || false;

		// Decide how to proceed based on lyrics content
		if (selectedSong.value.instrumental) {
			console.log("Track is instrumental:", selectedSong.value.trackName);
			processedLyrics.value = null; // No lyrics to process
			addToHistory(selectedSong.value, true); // Add to history as instrumental
			if (currentAbortController.value && currentAbortController.value.signal === signal) {
				currentAbortController.value = null; // Clean up controller
			}

		} else if (lyricsData.plainLyrics) {
			const plainLyrics = lyricsData.plainLyrics;
			const isChinese = CHINESE_REGEX.test(plainLyrics);

			if (isChinese) {
				// --- Try Local Conversion First ---
				isLoadingConversion.value = true;
				conversionProgress.value = '(Attempting local conversion...)';
				errorMessage.value = ''; // Clear previous errors
				await nextTick();

				let localResult = null;
				try {
					localResult = await tryLocalConversion(plainLyrics);
				} catch (localErr) {
					console.error("Unexpected error during local conversion attempt:", localErr);
					localResult = null; // Treat as failure
					errorMessage.value = `Error during local processing: ${localErr.message}`;
				}

				if (signal.aborted) { // Check abort *after* local attempt
					console.log("Song selection aborted during/after local conversion.");
					isLoadingConversion.value = false;
					conversionProgress.value = '(Cancelled)';
					// Keep selected song, but clear lyrics/loading
					processedLyrics.value = null;
				} else if (localResult) {
					// --- Local Conversion Succeeded ---
					console.log("Using successfully processed local lyrics.");
					processedLyrics.value = localResult;
					isLoadingConversion.value = false;
					conversionProgress.value = '(Local processing complete)';
					addToHistory(selectedSong.value, false, processedLyrics.value); // Add with local lyrics

				} else {
					// --- Local Conversion Failed: Fallback to Gemini ---
					console.log("Local conversion failed or not possible, falling back to Gemini API.");
					conversionProgress.value = '(Using cloud conversion...)';
					await nextTick();
					// convertChineseLyricsViaGemini uses the *same* signal and handles its own states
					await convertChineseLyricsViaGemini(plainLyrics);
					// History will be updated by the watcher after Gemini finishes (or fails)
				}

			} else {
				// --- Not Chinese Lyrics ---
				console.log("Lyrics detected as non-Chinese.");
				processedLyrics.value = {
					isChinese: false,
					lines: plainLyrics.split('\n').map(line => ({ items: [], singerTag: null, originalText: line }))
				};
				addToHistory(selectedSong.value, false, processedLyrics.value); // Add with plain lyrics
			}

		} else {
			// --- No Plain Lyrics Found ---
			console.log("No plain lyrics text found for:", selectedSong.value.trackName);
			processedLyrics.value = null;
			errorMessage.value = 'Lyrics text not found for this song.';
			addToHistory(selectedSong.value, false); // Add to history, indicating no lyrics found
		}

	} catch (error) {
		// Catch errors from getLyrics or logic errors within this function
		if (error.name !== 'AbortError') {
			console.error("Error during song selection processing:", error);
			errorMessage.value = `Error selecting song: ${error.message}`;
			// Add to history even on error, but without lyrics
			if (selectedSong.value) {
				addToHistory(selectedSong.value, selectedSong.value?.instrumental ?? false);
			}
			selectedSong.value = null; // Clear selection on error
		}
		// Ensure loading states are reset on any error exit
		isLoadingLyrics.value = false;
		isLoadingConversion.value = false;
		conversionProgress.value = '';
		processedLyrics.value = null;

	} finally {
		// Ensure the controller is always cleaned up unless handled by Gemini fallback
		// Gemini fallback clears it in its own finally block
		// Need careful checks here
		const geminiFallbackWasCalled = isLoadingConversion.value; // Crude check, might need refinement

		if (currentAbortController.value && currentAbortController.value.signal === signal && !geminiFallbackWasCalled) {
			// Only clear here if Gemini wasn't invoked (or finished instantly - unlikely)
			// This logic might be tricky. Let the watcher handle history update on conversion end.
			// Maybe just clear the controller always if it matches?
			// console.log("Clearing controller in selectSong finally block.");
			// currentAbortController.value = null;
			// Let the specific functions (local, gemini) manage clearing more reliably
		}
		// Final check on loading states
		isLoadingLyrics.value = false;
		// isLoadingConversion is managed by the conversion functions themselves
	}
}


async function refreshLyrics() {
	if (!selectedSong.value || isLoadingLyrics.value || isLoadingConversion.value) {
		return;
	}

	abortCurrentOperation('Refreshing lyrics'); // Abort any previous action

	console.log("Refreshing lyrics for:", selectedSong.value.trackName);
	const songToRefresh = { ...selectedSong.value }; // Copy data before async ops

	// Reset display state for refresh
	processedLyrics.value = null;
	errorMessage.value = '';
	isLoadingLyrics.value = true; // Start loading lyrics
	isLoadingConversion.value = false;
	conversionProgress.value = '';

	// Create AbortController for this refresh operation
	const controller = new AbortController();
	currentAbortController.value = controller;
	const signal = controller.signal;

	try {
		const lyricsData = await getLyrics(songToRefresh.id, signal);

		if (signal.aborted || lyricsData?.aborted) {
			console.log("Refresh aborted during lyrics fetch.");
			isLoadingLyrics.value = false; // Stop loading
			// Don't revert selected song, just stop processing
			if (currentAbortController.value && currentAbortController.value.signal === signal) {
				currentAbortController.value = null;
			}
			return;
		}

		isLoadingLyrics.value = false; // Lyrics fetch done

		if (lyricsData === null) {
			throw new Error(errorMessage.value || "Failed to retrieve refreshed lyrics data.");
		}

		// --- Process Refreshed Lyrics ---
		// Update instrumental status ONLY if the song currently selected is the one we refreshed
		let refreshedIsInstrumental = lyricsData.instrumental || false;
		if (selectedSong.value && selectedSong.value.id === songToRefresh.id) {
			selectedSong.value.instrumental = refreshedIsInstrumental;
		}

		// Remove old history entry before potentially adding updated one
		const oldHistoryIndex = searchHistory.value.findIndex(item => item.id === songToRefresh.id);
		if (oldHistoryIndex > -1) {
			searchHistory.value.splice(oldHistoryIndex, 1);
		}

		if (refreshedIsInstrumental) {
			console.log("Track is now instrumental after refresh:", songToRefresh.trackName);
			processedLyrics.value = null;
			addToHistory(songToRefresh, true); // Add updated instrumental status to history

		} else if (lyricsData.plainLyrics) {
			const plainLyrics = lyricsData.plainLyrics;
			const isChinese = CHINESE_REGEX.test(plainLyrics);

			if (isChinese) {
				// --- Try Local Conversion First ---
				isLoadingConversion.value = true;
				conversionProgress.value = '(Attempting local conversion...)';
				errorMessage.value = '';
				await nextTick();

				let localResult = null;
				try {
					localResult = await tryLocalConversion(plainLyrics);
				} catch (localErr) {
					console.error("Unexpected error during local conversion on refresh:", localErr);
					localResult = null;
					errorMessage.value = `Error during local processing: ${localErr.message}`;
				}

				if (signal.aborted) {
					console.log("Refresh aborted during/after local conversion.");
					isLoadingConversion.value = false;
					conversionProgress.value = '(Cancelled)';
					processedLyrics.value = null;
				} else if (localResult) {
					// --- Local Conversion Succeeded ---
					console.log("Using successfully processed local lyrics after refresh.");
					processedLyrics.value = localResult;
					isLoadingConversion.value = false;
					conversionProgress.value = '(Local processing complete)';
					addToHistory(songToRefresh, false, processedLyrics.value); // Add updated lyrics

				} else {
					// --- Local Failed: Fallback to Gemini ---
					console.log("Local conversion failed on refresh, falling back to Gemini API.");
					conversionProgress.value = '(Using cloud conversion...)';
					await nextTick();
					await convertChineseLyricsViaGemini(plainLyrics); // Uses same signal
					// History updated by watcher after Gemini finishes
				}

			} else {
				// --- Not Chinese ---
				console.log("Refreshed lyrics detected as non-Chinese.");
				processedLyrics.value = {
					isChinese: false,
					lines: plainLyrics.split('\n').map(line => ({ items: [], singerTag: null, originalText: line }))
				};
				addToHistory(songToRefresh, false, processedLyrics.value); // Add plain lyrics
			}

		} else {
			// --- No Plain Lyrics Found on Refresh ---
			console.log("No plain lyrics text found on refresh for:", songToRefresh.trackName);
			processedLyrics.value = null;
			errorMessage.value = 'Lyrics text not found for this song (refresh).';
			addToHistory(songToRefresh, false); // Add history entry indicating no lyrics
		}

	} catch (error) {
		if (error.name !== 'AbortError') {
			console.error("Error during lyrics refresh process:", error);
			errorMessage.value = `Error refreshing lyrics: ${error.message}`;
			// Add to history as error state? Or rely on old entry? Let's add simple entry.
			addToHistory(songToRefresh, songToRefresh.instrumental ?? false); // Add original instrumental status
		}
		isLoadingLyrics.value = false;
		isLoadingConversion.value = false;
		conversionProgress.value = '';
		processedLyrics.value = null;

	} finally {
		// Ensure controller is cleaned up for refresh operation
		if (currentAbortController.value && currentAbortController.value.signal === signal) {
			currentAbortController.value = null;
		}
		// Final check on loading states
		isLoadingLyrics.value = false;
		// isLoadingConversion managed by conversion functions
	}
}


function goBackToSearch() {
	abortCurrentOperation('Navigating back to search');
	selectedSong.value = null;
	processedLyrics.value = null;
	errorMessage.value = '';
	searchResults.value = [];
	// Ensure all loading states are reset
	isLoadingSearch.value = false;
	isLoadingLyrics.value = false;
	isLoadingConversion.value = false;
	conversionProgress.value = '';
}

function selectFromHistory(historyItem) {
	if (isLoadingLyrics.value || isLoadingConversion.value || isLoadingSearch.value) {
		return;
	}
	abortCurrentOperation('Selecting from history'); // Abort any ongoing task

	console.log("Selecting from history:", historyItem.trackName);
	// Create the selectedSong object from history data
	selectedSong.value = {
		id: historyItem.id,
		trackName: historyItem.trackName,
		artistName: historyItem.artistName,
		albumName: historyItem.albumName,
		duration: historyItem.duration,
		instrumental: historyItem.isInstrumental // Use stored instrumental status
	};

	// Attempt to deep copy lyrics data from history
	try {
		// Use structuredClone if available, fallback to JSON parse/stringify
		processedLyrics.value = historyItem.processedLyricsData
			? structuredClone(historyItem.processedLyricsData)
			: null;
	} catch (e) {
		console.warn("structuredClone failed for history item, using JSON fallback.", e);
		try {
			processedLyrics.value = historyItem.processedLyricsData
				? JSON.parse(JSON.stringify(historyItem.processedLyricsData))
				: null;
		} catch (jsonError) {
			console.error("Failed to deep copy history lyrics via JSON.", jsonError);
			processedLyrics.value = null; // Fail safe
			errorMessage.value = "Failed to load lyrics from history.";
		}
	}

	searchResults.value = []; // Clear search results
	errorMessage.value = ''; // Clear any previous errors

	// Move the selected item to the top of the history list for MRU
	const index = searchHistory.value.findIndex(item => item.id === historyItem.id);
	if (index > -1) {
		const itemToMove = searchHistory.value.splice(index, 1)[0];
		searchHistory.value.unshift(itemToMove);
		// No need to save history here, the watcher will handle it
	}
}


function removeHistoryItem(index) {
	if (index >= 0 && index < searchHistory.value.length) {
		searchHistory.value.splice(index, 1);
	}
}

function clearHistory() {
	abortCurrentOperation('Clearing history'); // Stop anything if history is cleared
	searchHistory.value = [];
}


// --- Helper Functions ---
function formatDuration(seconds) {
	if (typeof seconds !== 'number' || isNaN(seconds) || seconds < 0) return '0:00';
	const minutes = Math.floor(seconds / 60);
	const remainingSeconds = Math.floor(seconds % 60);
	return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
}

// Modified addToHistory to accept optional lyrics data immediately
function addToHistory(songData, isInstrumental, lyrics = null) {
	if (!songData || songData.id === undefined || songData.id === null) {
		console.warn("Attempted to add invalid song stub to history:", songData);
		return;
	}

	// Remove existing entry if it exists
	const existingIndex = searchHistory.value.findIndex(item => item.id === songData.id);
	if (existingIndex > -1) {
		searchHistory.value.splice(existingIndex, 1);
	}

	// Prepare lyrics data for storage (attempt deep clone)
	let lyricsToStore = null;
	if (lyrics && !isInstrumental) {
		try {
			lyricsToStore = structuredClone(lyrics);
		} catch (e) {
			console.warn("structuredClone failed for immediate history add, using JSON fallback.", e);
			try {
				lyricsToStore = JSON.parse(JSON.stringify(lyrics));
			} catch (jsonError) {
				console.error("Failed to clone lyrics for history via JSON:", jsonError);
				lyricsToStore = null; // Store null if cloning fails
			}
		}
	}

	// Create the new history entry
	const entryData = {
		id: songData.id,
		trackName: songData.trackName,
		artistName: songData.artistName,
		albumName: songData.albumName || null, // Ensure albumName exists
		duration: songData.duration,
		isInstrumental: isInstrumental, // Store the definitive instrumental status
		processedLyricsData: lyricsToStore // Store the cloned lyrics (or null)
	};

	// Add to the beginning of the array
	searchHistory.value.unshift(entryData);

	// Limit history size
	if (searchHistory.value.length > MAX_HISTORY) {
		searchHistory.value.pop();
	}
	// Watcher will save the updated history to localStorage
}


// --- Lifecycle & Persistence ---
onMounted(() => {
	// Load API Key (URL param first, then localStorage)
	const urlParams = new URLSearchParams(window.location.search);
	const keyFromUrl = urlParams.get('gemini_key');
	let keyLoaded = false;

	if (keyFromUrl) {
		console.log("Found Gemini key in URL parameter.");
		geminiApiKey.value = keyFromUrl;
		showApiKeyInput.value = true; // Show input if key came from URL
		keyLoaded = true;
		// Clean the key from the URL
		try {
			const nextURL = new URL(window.location);
			nextURL.searchParams.delete('gemini_key');
			history.replaceState(null, '', nextURL.toString());
		} catch (e) { console.warn("Could not remove key from URL history.", e); }
	}

	if (!keyLoaded) {
		const storedKey = localStorage.getItem('geminiApiKey');
		if (storedKey) {
			geminiApiKey.value = storedKey;
			keyLoaded = true;
		}
	}
	// Decide whether to show input initially based on whether a key is loaded
	// showApiKeyInput.value = !keyLoaded; // Option: Show if no key found initially

	// Load Search History
	const storedHistory = localStorage.getItem('karaokeSearchHistory');
	if (storedHistory) {
		try {
			const parsedHistory = JSON.parse(storedHistory);
			// Basic validation of history items
			if (Array.isArray(parsedHistory)) {
				searchHistory.value = parsedHistory.filter(item =>
					item && typeof item.id === 'number' &&
					typeof item.trackName === 'string' && item.trackName &&
					typeof item.artistName === 'string' && item.artistName &&
					(item.albumName === null || typeof item.albumName === 'string') && // Allow null album
					typeof item.duration === 'number' && item.duration >= 0 &&
					typeof item.isInstrumental === 'boolean' &&
					(item.processedLyricsData === null || (typeof item.processedLyricsData === 'object' && typeof item.processedLyricsData.isChinese === 'boolean' && Array.isArray(item.processedLyricsData.lines)))
				).slice(0, MAX_HISTORY); // Limit loaded history size
			} else {
				console.warn("Stored history is not an array, clearing.");
				localStorage.removeItem('karaokeSearchHistory');
			}
		} catch (e) {
			console.error("Failed to parse search history from localStorage:", e);
			localStorage.removeItem('karaokeSearchHistory'); // Clear corrupted history
		}
	}

	// Check if tiny-pinyin is supported (optional, for debugging)
	if (!pinyin.isSupported()) {
		console.warn("Warning: Tiny-pinyin library may not be supported in this browser environment. Local pinyin conversion might fail.");
		// Optionally show a persistent warning to the user?
	}
});

// Watchers for persistence
watch(geminiApiKey, (newKey) => {
	if (newKey) {
		localStorage.setItem('geminiApiKey', newKey);
	} else {
		localStorage.removeItem('geminiApiKey');
	}
});

watch(searchHistory, (newHistory) => {
	try {
		// Throttle saving? For now, save on every change.
		localStorage.setItem('karaokeSearchHistory', JSON.stringify(newHistory));
	} catch (e) {
		console.error("Failed to save search history to localStorage:", e);
		// Maybe alert user if storage is full?
	}
}, { deep: true }); // Deep watch needed for changes within history items


// Watcher to Update History Entry AFTER Gemini Conversion Finishes
// This is needed because Gemini conversion is async and might finish after the initial addToHistory call
watch([isLoadingConversion, errorMessage, processedLyrics], ([loading, errorMsg, lyrics], [prevLoading, prevErrorMsg, prevLyrics]) => {
	// Trigger condition: Conversion *finished* (was loading, now isn't) AND a song is selected
	if (prevLoading && !loading && selectedSong.value) {

		// Determine if the conversion that just finished was likely the Gemini fallback
		// Heuristic: Check if progress message indicates cloud use OR if an error occurred AFTER local attempt message
		const likelyGeminiUsed = conversionProgress.value?.includes('Cloud') ||
			conversionProgress.value?.includes('Gemini') ||
			(errorMessage.value && errorMessage.value.includes('Gemini')); // Add check for Gemini error message

		// Only update history from this watcher if Gemini was likely used.
		// Local conversions update history immediately via addToHistory.
		if (!likelyGeminiUsed) {
			// console.log("Skipping history update watcher: Likely local conversion or not applicable.");
			return;
		}

		// Check for cancellation/abort signals
		const wasAborted = errorMsg?.toLowerCase().includes('cancel') ||
			errorMsg?.toLowerCase().includes('abort') ||
			conversionProgress.value?.toLowerCase().includes('(cancelled)');

		if (wasAborted) {
			console.log("Skipping history lyrics update from watcher due to cancellation/abort.");
			// Remove potentially incomplete entry added earlier? Or leave it without lyrics?
			// Let's find and update the existing entry to ensure instrumental status is correct, but clear lyrics.
			const historyIndex = searchHistory.value.findIndex(item => item.id === selectedSong.value.id);
			if (historyIndex > -1) {
				const currentIsInstrumental = selectedSong.value.instrumental; // Get current status
				const updatedEntry = {
					...searchHistory.value[historyIndex],
					processedLyricsData: null, // Clear lyrics on abort
					isInstrumental: currentIsInstrumental
				};
				if (JSON.stringify(searchHistory.value[historyIndex]) !== JSON.stringify(updatedEntry)) {
					searchHistory.value.splice(historyIndex, 1, updatedEntry);
				}
			}
			return; // Stop processing for abort
		}

		// Find the existing history entry for the current song
		const historyIndex = searchHistory.value.findIndex(item => item.id === selectedSong.value.id);
		if (historyIndex > -1) {
			let lyricsToStore = null;
			let success = false;
			const currentIsInstrumental = selectedSong.value.instrumental; // Final instrumental status

			// Only store lyrics if NOT instrumental and lyrics are present and conversion didn't end with a critical error
			const criticalErrorOccurred = (errorMsg && (
				errorMsg.toLowerCase().includes("error during conversion") ||
				errorMsg.toLowerCase().includes("gemini api error") ||
				errorMsg.toLowerCase().includes("failed to parse") ||
				errorMsg.toLowerCase().includes("blocked")
			)) || conversionProgress.value?.toLowerCase().includes('(error');


			if (!currentIsInstrumental && lyrics && lyrics.lines && lyrics.lines.length > 0 && !criticalErrorOccurred) {
				try {
					lyricsToStore = structuredClone(lyrics);
					success = true;
				} catch (cloneError) {
					console.warn("structuredClone failed for history watcher update, trying JSON fallback.", cloneError);
					try {
						lyricsToStore = JSON.parse(JSON.stringify(lyrics));
						success = true;
					} catch (jsonError) {
						console.error("Failed to clone final Gemini lyrics for history via JSON:", jsonError);
					}
				}
			}

			// Create the updated entry with potentially new lyrics and confirmed instrumental status
			const updatedEntry = {
				...searchHistory.value[historyIndex],
				processedLyricsData: lyricsToStore,
				isInstrumental: currentIsInstrumental // Ensure history matches final state
			};

			// Only update if something actually changed (lyrics added/removed or instrumental flag changed)
			const originalEntry = searchHistory.value[historyIndex];
			// Use JSON.stringify for a reasonable deep comparison, sufficient here.
			if (JSON.stringify(updatedEntry) !== JSON.stringify(originalEntry)) {
				searchHistory.value.splice(historyIndex, 1, updatedEntry);
				console.log(`History updated via watcher for ${selectedSong.value.trackName}. Lyrics stored: ${success}, Instrumental: ${currentIsInstrumental}`);
			} else {
				// console.log(`History unchanged via watcher for ${selectedSong.value.trackName}.`);
			}

		} else {
			// This case should be less likely now as addToHistory runs earlier,
			// but handle it just in case.
			console.warn("Watcher tried to update history on Gemini conversion end, but song not found in history array:", selectedSong.value?.trackName);
			// Attempt to add fresh entry if missing
			addToHistory(selectedSong.value, selectedSong.value.instrumental, processedLyrics.value);
		}
	}
});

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
	--status-message-min-height: 48px;
	/* Min height for status area */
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
	/* Added Noto Sans SC */
	font-size: var(--font-size-base);
	line-height: 1.6;
	color: var(--text-color);
	background-color: #e9eef2;
	/* Slightly off-white background for body */
	margin: 0;
	padding: 0;
	-webkit-font-smoothing: antialiased;
	-moz-osx-font-smoothing: grayscale;
}

.karaoke-app {
	width: 90svw;
	max-width: 800px;
	/* Max width on larger screens */
	margin: 10px auto;
	/* Reduced margin */
	padding: 15px;
	/* Reduced padding */
	border: 1px solid var(--medium-gray);
	border-radius: 8px;
	background-color: var(--bg-color);
	box-shadow: 0 2px 10px rgba(0, 0, 0, 0.1);
	display: flex;
	/* Use flexbox for layout */
	flex-direction: column;
	/* Stack children vertically */
	min-height: calc(100svh - 20px);
	/* Try to fill viewport height */
}

h1,
h2,
h3 {
	text-align: center;
	color: var(--text-color);
	margin-top: 0;
	/* Remove default top margin */
}

h1 {
	font-size: var(--font-size-xxl);
	margin-bottom: 0.7em;
}

h2 {
	font-size: var(--font-size-xl);
	margin-bottom: 0.6em;
}

h3 {
	font-size: var(--font-size-large);
	margin-bottom: 0.5em;
	font-weight: normal;
	color: var(--text-muted);
}


/* API Key Toggle & Section */
.api-key-toggle {
	text-align: right;
	/* Align to the right */
	margin-bottom: 10px;
	/* Reduced margin */
}

.toggle-api-key-button {
	/* Subtle Link Style */
	background: none;
	border: none;
	color: var(--text-muted);
	padding: 2px 4px;
	/* Minimal padding */
	font-size: var(--font-size-smaller);
	/* Smaller font */
	text-decoration: underline;
	cursor: pointer;
	transition: color 0.2s;
}

.toggle-api-key-button:hover {
	color: var(--primary-color);
	/* Change color on hover */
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
	/* Space below label */
	font-weight: bold;
	display: block;
	/* Ensure label is on its own line */
	font-size: var(--font-size-small);
	/* Slightly smaller label */
}

.api-key-section input {
	padding: 10px;
	/* Slightly larger padding for easier tap */
	border: 1px solid var(--medium-gray);
	border-radius: 4px;
	width: 100%;
	/* Full width */
	font-size: 1rem;
	/* Match base font size */
}

.api-key-notice {
	font-size: var(--font-size-smaller);
	color: var(--text-muted);
	margin-top: 10px;
	/* Increased margin */
	line-height: 1.4;
}

/* Search Section */
.search-section {
	display: flex;
	flex-direction: column;
	/* Stack vertically by default */
	margin-bottom: 20px;
	/* Increased margin after search */
}

.search-section input {
	padding: 12px;
	/* Larger padding */
	border: 1px solid var(--medium-gray);
	border-radius: 4px;
	/* Rounded corners */
	font-size: 1rem;
	margin-bottom: 10px;
	/* Space between input and button */
	width: 100%;
	/* Full width */
	-webkit-appearance: none;
	/* Prevent iOS styling */
}

.search-section button {
	padding: 12px 15px;
	/* Matching padding */
	border: 1px solid var(--primary-color);
	background-color: var(--primary-color);
	color: white;
	border-radius: 4px;
	/* Rounded corners */
	cursor: pointer;
	transition: background-color 0.2s;
	font-size: 1rem;
	width: 100%;
	/* Full width */
}

.search-section button:hover:not(:disabled) {
	background-color: var(--primary-hover-color);
}

.search-section button:disabled {
	background-color: #aaa;
	border-color: var(--dark-gray);
	cursor: not-allowed;
}

/* Status Message Area (MOVED & ADJUSTED) */
.status-messages {
	min-height: var(--status-message-min-height);
	/* Reserve space */
	padding: 5px 0;
	/* Add a little vertical padding */
	margin-top: auto;
	/* Pushes this element to the bottom */
	margin-bottom: 0;
	/* Removed bottom margin */
	display: flex;
	flex-direction: column;
	/* Stack messages vertically if multiple appear */
	gap: 5px;
	/* Add gap between multiple messages */
	align-items: stretch;
	/* Stretch children to full width */
	justify-content: center;
	/* Center content if only one message */
	width: 100%;
}


/* Loading / Error Messages (within status area) */
.loading,
.error {
	text-align: center;
	padding: 10px 15px;
	/* Adjust padding */
	border-radius: 4px;
	margin: 0;
	/* Remove margin, handled by parent */
	font-size: var(--font-size-base);
	width: 100%;
	/* Take full width of container */
	box-sizing: border-box;
	/* Include padding in width */
}

.loading {
	color: var(--text-muted);
	background-color: var(--loading-bg);
	border: 1px solid #d6e4f0;
	/* Subtle border for loading */
}

.error {
	color: var(--error-text);
	background-color: var(--error-bg);
	border: 1px solid var(--error-border);
	white-space: pre-wrap;
	/* Preserve line breaks */
}

/* Search Results / History */
.search-results,
.search-history {
	margin-top: 25px;
	margin-bottom: 20px;
	border-top: 1px solid var(--light-gray);
	padding-top: 20px;
}

.search-results h2,
.search-history h2 {
	margin-bottom: 15px;
	text-align: left;
	/* Align left on mobile */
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
	/* Increased spacing */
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
	/* Remove underline for cleaner look */
	cursor: pointer;
	padding: 8px 5px;
	/* Increased padding for tap area */
	text-align: left;
	font-size: 1rem;
	/* Match base font size */
	border-radius: 3px;
	flex-grow: 1;
	line-height: 1.4;
	/* Improve readability */
	display: block;
	/* Ensure it takes width */
	width: calc(100% - 45px);
	/* Adjust width to leave space for remove btn */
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
	/* Adjusted padding */
	font-size: 1.3em;
	/* Larger 'X' */
	font-weight: normal;
	line-height: 1;
	margin-left: 10px;
	border-radius: 50%;
	flex-shrink: 0;
	transition: background-color 0.2s, border-color 0.2s, color 0.2s;
	width: 35px;
	/* Fixed width */
	height: 35px;
	/* Fixed height */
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
	margin-top: 25px;
	margin-bottom: 20px;
	/* Space before status */
	border-top: 1px solid var(--light-gray);
	padding-top: 15px;
	/* Reduced padding */
	position: relative;
	/* Needed for potential absolute positioning inside */
	flex-grow: 1;
	/* Allow lyrics display to take up space */
	display: flex;
	flex-direction: column;
}


.song-header {
	display: flex;
	justify-content: space-between;
	align-items: center;
	margin-bottom: 15px;
	flex-shrink: 0;
	/* Prevent header from shrinking */
}

.lyrics-display h2,
.lyrics-display h3,
.lyrics-display p em {
	text-align: left;
	margin-right: 0;
	margin-left: 0;
	flex-shrink: 0;
	/* Prevent text from shrinking */
}

.lyrics-display h2 {
	margin-bottom: 0.2em;
	font-size: var(--font-size-xl);
	line-height: 1.3;
}

.lyrics-display h3 {
	margin-top: 0;
	margin-bottom: 0.5em;
	color: var(--text-muted);
	font-weight: normal;
	font-size: var(--font-size-large);
}

.lyrics-display p em {
	color: var(--text-light);
	font-size: var(--font-size-small);
	display: block;
	margin-bottom: 15px;
}

.back-button,
.refresh-button {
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
.refresh-button:hover:not(:disabled) {
	background: #ddd;
	border-color: #bbb;
}

.back-button:disabled,
.refresh-button:disabled {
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
	min-height: 100px;
	overflow-wrap: break-word;
	overflow-y: auto;
	/* Allow vertical scrolling for long lyrics */
	flex-grow: 1;
	/* Allow content to expand */
	-webkit-overflow-scrolling: touch;
	/* Smooth scrolling on iOS */
	/* Add max-height if needed, e.g., max-height: calc(100svh - 300px); */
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
	/* Slightly larger for plain lyrics */
}

.lyrics-plain p:empty::before {
	content: '\00a0';
	/* Non-breaking space */
	display: inline-block;
}

/* Chinese Lyrics Specific Styles */
.lyrics-chinese {
	text-align: left;
}

.lyrics-chinese .lyrics-line {
	margin-bottom: 1em;
	padding-bottom: 0.25em;
	/* Spacing below line */
	display: flex;
	/* Use flex for layout */
	flex-wrap: wrap;
	/* Allow items (tag, char-pairs) to wrap */
	align-items: flex-start;
	/* Align tag and char-pairs to top */
	text-align: left;
	/* Optional: Add subtle separator */
	/* border-bottom: 1px dotted var(--light-gray); */
	min-height: 3.4em;
	/* Adjust based on char+pinyin size + spacing */
	position: relative;
	/* For potential absolute positioning if needed */
}


.lyrics-chinese .lyrics-line:last-child {
	margin-bottom: 0;
	border-bottom: none;
	/* No border on last line */
}

.singer-tag {
	flex: 0 0 auto;
	/* Don't grow or shrink, fixed width */
	/* width: 60px; Allow width to be natural, up to max */
	max-width: 100px;
	/* Limit tag width */
	padding-right: 0.6em;
	margin-right: 0.4em;
	/* Space between tag and first character */
	font-weight: bold;
	color: var(--text-light);
	font-size: var(--font-size-smaller);
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
	line-height: 1.4;
	/* Match pinyin line height for alignment */
	padding-top: 0.1em;
	/* Fine-tune vertical alignment with pinyin */
	/* vertical-align: top; Not needed with flex align-items */
}

.char-pinyin-pair {
	display: inline-flex;
	/* Treat as inline block with flex capabilities */
	flex-direction: column;
	/* Stack pinyin above char */
	align-items: center;
	/* Center pinyin/char horizontally */
	margin: 0 0.1em 0.8em 0;
	/* Adjust margins: top right bottom left - more bottom */
	min-width: 1.8em;
	/* Ensure minimum width for readability */
	text-align: center;
	vertical-align: top;
	/* Align pairs to the top of the flex line */
	position: relative;
	/* Needed for absolute pinyin */
	padding-top: 1.4em;
	/* Reserve space for pinyin */
}


.pinyin {
	position: absolute;
	/* Position above char */
	top: 0;
	left: 0;
	right: 0;
	text-align: center;
	font-size: 0.7em;
	/* Pinyin size relative to char */
	color: var(--text-muted);
	height: 1.4em;
	/* Height of the pinyin line */
	line-height: 1.2;
	/* Line height within the pinyin span */
	display: block;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: clip;
	/* Clip pinyin that's too long */
	font-family: inherit;
	/* Use main font */
	min-width: 1px;
	padding: 0 1px;
	/* Prevent clipping at edges */
	user-select: none;
	/* Optional: Prevent selecting pinyin easily */
}

.pinyin:empty::before {
	content: '\00a0';
	/* Use non-breaking space for empty pinyin */
}

.char {
	font-size: 1.3rem;
	/* Character size (e.g., 20.8px) */
	line-height: 1.3;
	/* Line height for the character */
	display: block;
	color: #111;
	/* Darker character color */
	min-width: 1px;
	/* Specify Chinese fonts first */
	font-family: 'Noto Sans SC', 'Microsoft YaHei', system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
}


.lyrics-chinese .lyrics-line .char-pinyin-pair .char:empty::before {
	content: '\00a0';
	/* Non-breaking space for empty char placeholder if needed */
}

/* Style for instrumental/no lyrics messages */
.lyrics-display>div>p>i {
	/* Target the italicized text */
	display: block;
	text-align: center;
	font-size: var(--font-size-large);
	color: var(--text-muted);
	margin-top: 25px;
	/* Space above message */
	padding: 20px;
	/* Add padding around message */
	flex-grow: 1;
	/* Allow message to take space */
	display: flex;
	align-items: center;
	justify-content: center;
}

/* --- Media Queries for Responsiveness --- */

/* Larger Phones / Tablets (Example: 768px) */
@media (min-width: 768px) {
	.karaoke-app {
		padding: 20px;
		/* Restore some padding */
		margin: 20px auto;
		min-height: calc(100svh - 40px);
	}

	h1 {
		font-size: 2rem;
	}

	/* 32px */
	.search-section {
		flex-direction: row;
		/* Side-by-side layout */
	}

	.search-section input {
		flex-grow: 1;
		margin-bottom: 0;
		/* Remove bottom margin */
		margin-right: -1px;
		/* Overlap border */
		border-radius: 4px 0 0 4px;
		/* Adjust border radius */
		width: auto;
		/* Reset width */
	}

	.search-section button {
		border-radius: 0 4px 4px 0;
		/* Adjust border radius */
		width: auto;
		/* Reset width */
		flex-shrink: 0;
		/* Prevent button shrinking */
	}

	.api-key-section {
		flex-direction: row;
		/* Layout horizontally */
		align-items: center;
	}

	.api-key-section label {
		margin-bottom: 0;
		margin-right: 10px;
		display: inline-block;
		/* Inline label */
	}

	.api-key-section input {
		width: auto;
		/* Auto width */
		min-width: 300px;
		/* Minimum width */
		margin-right: 10px;
		flex-grow: 1;
		/* Allow input to grow */
	}

	.api-key-notice {
		margin-top: 0;
		flex-shrink: 0;
		/* Prevent notice shrinking */
		max-width: 300px;
		/* Limit notice width */
		text-align: left;
	}

	.lyrics-content {
		padding: 20px;
		/* Restore padding */
	}

	.char {
		font-size: 1.4rem;
		/* Larger chars on desktop */
	}

	.pinyin {
		font-size: 0.65em;
		/* Adjust pinyin size relative to larger char */
	}

	.status-messages {
		justify-content: flex-start;
		/* Align status messages left on larger screens */
		flex-direction: row;
		/* Side-by-side messages on larger screens */
		gap: 10px;
		/* Increase gap */
		align-items: center;
		/* Align items vertically */
	}

	.status-messages .loading,
	.status-messages .error {
		width: auto;
		/* Allow messages to size naturally */
		flex-grow: 1;
		/* Allow messages to share space */
	}
}

/* Smaller phone specific adjustments (Example: 400px) */
@media (max-width: 400px) {
	h1 {
		font-size: var(--font-size-xl);
	}

	/* Further reduce H1 */
	.lyrics-display h2 {
		font-size: var(--font-size-large);
	}

	/* Reduce song title size */
	.lyrics-display h3 {
		font-size: var(--font-size-base);
	}

	/* Reduce artist size */
	.char {
		font-size: 1.1rem;
		/* Slightly smaller chars on tiny screens */
	}

	.pinyin {
		font-size: 0.7em;
		/* Adjust pinyin size relative to char */
	}

	.char-pinyin-pair {
		min-width: 1.7em;
		/* Slightly reduce min-width */
		margin-bottom: 0.6em;
		/* Adjust spacing */
		padding-top: 1.3em;
		/* Adjust pinyin space */
	}

	.lyrics-chinese .lyrics-line {
		min-height: 3.0em;
		/* Adjust line height */
	}

	.back-button,
	.refresh-button {
		padding: 6px 10px;
		/* Slightly smaller buttons */
	}

	.search-results button,
	.search-history button.history-select-button {
		font-size: 0.9rem;
		/* Slightly smaller result text */
		width: calc(100% - 42px);
		/* Adjust for smaller remove button */
	}

	button.history-remove-button {
		font-size: 1.2em;
		width: 32px;
		height: 32px;
		margin-left: 5px;
		/* Reduce space */
	}
}
</style>